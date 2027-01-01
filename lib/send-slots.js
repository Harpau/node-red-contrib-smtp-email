"use strict";

// Each message uses a connection of its own. Mail servers limit how many a
// client may have open at the same time and refuse the rest. Microsoft 365
// allows three for each mailbox. A connection that is saying goodbye can overlap
// with the next one, which has not logged in by then.
const MAX_CONNECTIONS = 3;

const accountSlots = new WeakMap();

function getAccountSlots(account) {
  let slots = accountSlots.get(account);

  if (!slots) {
    slots = { used: 0, waiting: [] };
    accountSlots.set(account, slots);
  }

  return slots;
}

// Asks for one of the connections of an account. All send nodes that use the
// account share them, and messages get them in the order in which they asked.
//
// ready resolves when the message may connect. release() gives the connection
// back. cancel() rejects ready if the message is still waiting and returns
// whether it was.
function requestSendSlot(account) {
  const slots = getAccountSlots(account);
  let state = "waiting";
  let start;
  let fail;
  const ready = new Promise((resolve, reject) => {
    start = resolve;
    fail = reject;
  });
  const entry = {
    begin() {
      state = "sending";
      start();
    },
  };

  if (slots.used < MAX_CONNECTIONS) {
    slots.used += 1;
    entry.begin();
  } else {
    slots.waiting.push(entry);
  }

  return {
    ready,
    get canceled() {
      return state === "canceled";
    },
    release() {
      if (state !== "sending") {
        return;
      }

      state = "done";
      const next = slots.waiting.shift();

      // The next message takes over the connection, so the count stays.
      if (next) {
        next.begin();
      } else {
        slots.used -= 1;
      }
    },
    cancel(error) {
      if (state !== "waiting") {
        return false;
      }

      state = "canceled";
      slots.waiting.splice(slots.waiting.indexOf(entry), 1);
      fail(error);
      return true;
    },
  };
}

module.exports = {
  MAX_CONNECTIONS,
  requestSendSlot,
};
