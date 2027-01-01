"use strict";

const { MAIL_FIELDS, buildMailOptions } = require("../lib/mail-options");
const { requestSendSlot } = require("../lib/send-slots");
const { createSmtpTransport, sanitizeErrorMessage, verifySmtpAccount } = require("../lib/smtp-transport");

const STATUS = Object.freeze({
  connecting: Object.freeze({ fill: "yellow", shape: "ring", text: "connecting" }),
  failed: Object.freeze({ fill: "red", shape: "ring", text: "failed" }),
  missingAccount: Object.freeze({ fill: "red", shape: "ring", text: "missing account" }),
  sending: Object.freeze({ fill: "blue", shape: "dot", text: "sending" }),
  sent: Object.freeze({ fill: "green", shape: "dot", text: "sent" }),
});

// Node-RED gives a node 15 seconds to close. Stay below that, so that a deploy
// neither hangs on a slow mail server nor reports an error.
const CLOSE_WAIT_MS = 10000;
const STOPPED_MESSAGE = "The node was stopped before the message was sent";

const VERIFICATION_STATUS_TEXTS = new Set([
  "connected",
  "auth failed",
  "host not found",
  "connection failed",
  "TLS error",
  "timeout",
  "invalid account",
]);

function getErrorSecrets(account) {
  if (!account || typeof account !== "object") {
    return [];
  }

  const credentials = account.credentials || {};

  return [
    account.host,
    credentials.username,
    credentials.password,
  ];
}

function buildSmtpEmailMetadata(info = {}) {
  return {
    messageId: info.messageId,
    accepted: info.accepted,
    rejected: info.rejected,
    response: info.response,
  };
}

function closeTransport(transport) {
  if (transport && typeof transport.close === "function") {
    try {
      transport.close();
    } catch {
      // Closing errors must not change the already selected success/failure output.
    }
  }
}

function setStatus(node, statusName) {
  if (typeof node.status === "function") {
    node.status({ ...STATUS[statusName] });
  }
}

function buildCountStatusText(node, statusName) {
  const parts = [];

  if (node.sentCount > 0) {
    parts.push(`sent ${node.sentCount}`);
  }

  if (node.failedCount > 0) {
    parts.push(`failed ${node.failedCount}`);
  }

  return parts.length > 0 ? parts.join(", ") : STATUS[statusName].text;
}

function setCountStatus(node, statusName) {
  if (typeof node.status === "function") {
    node.status({
      fill: STATUS[statusName].fill,
      shape: STATUS[statusName].shape,
      text: buildCountStatusText(node, statusName),
    });
  }
}

function warn(node, text) {
  if (typeof node.warn === "function") {
    node.warn(text);
  }
}

function getFieldConfig(config) {
  return MAIL_FIELDS.reduce((fieldConfig, field) => {
    fieldConfig[`${field}Source`] = config[`${field}Source`];
    fieldConfig[`${field}Value`] = config[`${field}Value`];
    return fieldConfig;
  }, {});
}

function isEnabled(value) {
  return value === true || value === "true";
}

function getAttachmentAccess(config) {
  // Nodes saved before these options existed have no value and stay closed.
  return Object.freeze({
    allowFileAccess: isEnabled(config.allowFileAccess),
    allowUrlAccess: isEnabled(config.allowUrlAccess),
  });
}

module.exports = function registerSmtpEmailSendNode(RED, runtimeOptions = {}) {
  function SmtpEmailSendNode(config) {
    RED.nodes.createNode(this, config);

    const node = this;

    this.name = config.name;
    this.account = config.account;
    this.fieldConfig = getFieldConfig(config);
    this.attachmentAccess = getAttachmentAccess(config);
    this.buildMailOptions = buildMailOptions;
    this.sentCount = 0;
    this.failedCount = 0;
    const openSlots = new Set();
    let closed = false;
    let receivedInput = false;
    let finishClose;

    // A node that is being replaced must not overwrite the status of its
    // successor, which has the same id.
    function showStatus(setter, statusName) {
      if (!closed) {
        setter(node, statusName);
      }
    }

    this.on("input", async function handleInput(msg, send, done) {
      receivedInput = true;
      const nodeSend = typeof send === "function" ? send : node.send.bind(node);
      let accountNode;
      let transport;
      let slot;
      let statusName = "failed";

      try {
        accountNode = RED.nodes.getNode(node.account);

        if (!accountNode) {
          statusName = "missingAccount";
          throw new Error("SMTP account is not configured");
        }

        const mailOptions = buildMailOptions({
          msg,
          account: accountNode,
          fieldConfig: node.fieldConfig,
          attachmentAccess: node.attachmentAccess,
        });
        transport = createSmtpTransport({
          account: accountNode,
          attachmentAccess: node.attachmentAccess,
          transportFactory: runtimeOptions.transportFactory,
        });
        showStatus(setStatus, "sending");

        slot = requestSendSlot(accountNode);
        openSlots.add(slot);
        await slot.ready;

        const info = await transport.sendMail(mailOptions);

        msg.smtpEmail = buildSmtpEmailMetadata(info);
        node.sentCount += 1;
        showStatus(setCountStatus, "sent");
        nodeSend([msg, null]);
      } catch (error) {
        msg.smtpEmail = {
          error: sanitizeErrorMessage(error, getErrorSecrets(accountNode)),
        };
        if (statusName === "failed") {
          node.failedCount += 1;
          showStatus(setCountStatus, statusName);
        } else {
          showStatus(setStatus, statusName);
        }
        // Node-RED may have stopped the node behind output 2 already. The error
        // stays out of the log, since a server reply can name addresses.
        if (closed && !slot?.canceled) {
          warn(node, "An email failed while the node was being stopped");
        }
        nodeSend([null, msg]);
      } finally {
        closeTransport(transport);
        slot?.release();
        openSlots.delete(slot);
      }

      if (typeof done === "function") {
        done();
      }

      if (openSlots.size === 0) {
        finishClose?.();
      }
    });

    this.on("close", function handleClose(removed, done) {
      closed = true;

      // Let running sends end, so that the next instance does not send next to
      // them and a shutdown does not cut them off.
      const timer = setTimeout(() => {
        const canceled = [...openSlots].filter((slot) => slot.cancel(new Error(STOPPED_MESSAGE)));

        if (canceled.length > 0) {
          warn(node, `Waiting emails not sent because the node was stopped: ${canceled.length}`);
        }
        finishClose();
      }, runtimeOptions.closeWaitMs ?? CLOSE_WAIT_MS);

      finishClose = () => {
        clearTimeout(timer);
        finishClose = undefined;

        if (typeof done === "function") {
          done();
        }
      };

      if (openSlots.size === 0) {
        finishClose();
      }
    });

    async function verifyOnStart() {
      const accountNode = RED.nodes.getNode(node.account);

      if (!accountNode) {
        setStatus(node, "missingAccount");
        return;
      }

      setStatus(node, "connecting");
      let result;

      try {
        const verifyAccount = runtimeOptions.verifyAccount || verifySmtpAccount;
        result = await verifyAccount({
          account: accountNode,
          transportFactory: runtimeOptions.transportFactory,
        });
      } catch {
        result = "connection failed";
      }

      // A deploy probe must never replace a send result or update a closed node.
      if (closed || receivedInput || typeof node.status !== "function") {
        return;
      }

      const text = VERIFICATION_STATUS_TEXTS.has(result) ? result : "connection failed";
      node.status({
        fill: text === "connected" ? "green" : "red",
        shape: text === "connected" ? "dot" : "ring",
        text,
      });
    }

    void verifyOnStart();
  }

  RED.nodes.registerType("smtp-email send", SmtpEmailSendNode);
};
