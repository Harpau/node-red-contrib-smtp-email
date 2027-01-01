# node-red-contrib-smtp-email

SMTP email send nodes for Node-RED.

This package provides a Node-RED SMTP sender. It does not receive mail and it
does not manage IMAP acknowledgements.

## Package

- npm package: `@compeso/node-red-contrib-smtp-email`
- Node-RED types:
  - `smtp-email account`
  - `smtp-email send`
- Palette labels:
  - `smtp email account`
  - `smtp email send`

## Requirements

- Node.js `>=22.0.0`
- Node-RED `>=4.0.0`

## Installation

Install the package into your Node-RED user directory:

```bash
npm install @compeso/node-red-contrib-smtp-email
```

Restart Node-RED after installation so the new nodes appear in the palette.

## Nodes

### smtp email account

`smtp email account` is a shared configuration node for SMTP connection
settings:

- SMTP host, for example `smtp.example.invalid`
- SMTP port, a number or an environment variable such as `${SMTP_PORT}`
- TLS from connection start or a STARTTLS upgrade
- certificate validation
- default sender address, for example `forwarder@example.invalid`
- SMTP login values stored as Node-RED credentials

Store the username and password together in the account's Node-RED credentials.
Leave both empty for an anonymous relay. The startup check and every send use
the same connection policy.

| Account settings | Connection policy |
| --- | --- |
| TLS from connection start (`secure`), typically port 465 | TLS begins immediately. |
| Username and password, without implicit TLS, typically port 587 | STARTTLS must succeed before login. Authentication must succeed before sending. |
| Anonymous relay, without implicit TLS | The node upgrades to TLS when offered. Enable **Require STARTTLS** (`requireTLS`) to make the upgrade mandatory. |

Certificate validation is enabled by default for both TLS modes. An account
with only one login field filled fails before connecting.

**Upgrading an existing account:** These rules also apply to saved flows. If
an authenticated relay previously accepted mail over plaintext or skipped
login, configure its TLS and authentication settings before deploying. For an
intentionally anonymous relay, clear both credential fields.

### smtp email send

`smtp email send` sends one email for each incoming message. It has one input
and two outputs:

- output 1: send succeeded
- output 2: send failed

The node writes SMTP delivery metadata to `msg.smtpEmail`.

On success, `msg.smtpEmail` may contain:

- `messageId`
- `accepted`
- `rejected`
- `response`

On failure, `msg.smtpEmail.error` contains a sanitized error message.

### Connection check on deploy

Each send node checks its configured SMTP connection when it starts, including
on Node-RED startup, a full deploy, and a deploy that restarts the node after
changes to its settings or account credentials. A partial deploy checks only
the send nodes that restart. Send nodes using the same account share a check
while it is in progress; later starts perform a new check.

The check verifies the connection, configured TLS settings and, when login
values are configured, authentication. Authentication must succeed even if the
server does not advertise AUTH. Accounts without login values can use SMTP
relays that do not require authentication. The check does not send an email.

Node status during the check:

| Status | Display | Meaning |
| --- | --- | --- |
| `connecting` | yellow ring | connection check is in progress |
| `connected` | green dot | connection and configured authentication succeeded |
| `auth failed` | red ring | configured authentication failed or is unavailable |
| `host not found` | red ring | SMTP hostname could not be resolved |
| `connection failed` | red ring | connection was refused, interrupted or failed |
| `TLS error` | red ring | TLS negotiation or certificate validation failed |
| `timeout` | red ring | the connection check exceeded its time limit |
| `missing account` | red ring | SMTP account configuration is missing |
| `invalid account` | red ring | SMTP account configuration is incomplete or invalid |

`connected` describes the last successful check. The test connection is closed
afterwards; this is not a persistent connection or a guarantee of future
availability, acceptance of a particular email or final delivery. The status
waits at most 15 seconds for the check. Separate network timeouts limit the
underlying connection work; cancellation does not guarantee that an in-flight
connection closes immediately.

The check is asynchronous, produces no output messages and does not change the
send counts. A failed check does not block later send attempts. Results from
closed or redeployed nodes are discarded. Once the node receives its first
message, sending controls the status; a late check result cannot overwrite it.

Node status after a message arrives:

| Status | Meaning |
| --- | --- |
| `sending` | SMTP send is in progress |
| `sent N` | last send succeeded; volatile sent count |
| `failed N` | planning or sending failed; volatile failed count |
| `sent N, failed M` | both counts are shown after mixed outcomes |

The sent and failed counts are kept in memory per node instance and reset on
deploy or restart. Status text does not include SMTP hosts, account values,
recipient addresses or SMTP error details.

### Connections and time limits

Each message uses a connection of its own. All send nodes with the same account
together send at most three messages at the same time, because mail servers limit
the number of connections. Further messages wait for their turn in the order in
which they arrived.

A send fails on output 2:

- after 30 seconds if the connection is not ready by then
- after 5 minutes without an answer from the server

In the second case the server may have accepted the message without confirming
it. The email can then arrive although the node reports a failure, and sending it
again can deliver it twice.

### Deploying during a send

If a deploy or a shutdown of Node-RED stops a send node, the node first finishes
the messages it has accepted, for at most 10 seconds. After that, messages still
waiting for a connection are not sent: they fail on output 2, and their number
appears as a warning in the Node-RED log. A send that is already running
continues, unless Node-RED itself ends.

A full deploy stops the nodes behind the send node as well. Node-RED then drops
the result of a send that ends during the deploy, even if the email was sent. An
`imap email ack` is not reached in this case, and a later fetch can forward the
same email again. Deploying only modified nodes avoids this as long as the nodes
behind the send node are unchanged.

## Field Sources

The send node has no global compose or forward mode. Each outgoing email field
has its own source selector:

- `msg`: read a value from a message path, for example `email.text`
- `string`: use a fixed string from the node configuration

The path value is relative to `msg`, so `email.text` reads `msg.email.text`.
Use brackets for list entries and for names with spaces or dots:
`payload.to[0]`, `payload["mail address"]`. Only a number or a quoted name can
stand in brackets; `payload.to[msg.index]` fails the message on output 2.
Empty optional fields are omitted. If `from` is empty, the account default
sender is used. If that is empty too, the message fails on output 2 with
`Missing sender address`.

`subject`, `text` and `html` take strings, Buffers and numbers. A value of
another type, such as an object or `false`, counts as empty.

Default field mapping:

| Email field | Default source | Default value | Notes |
| --- | --- | --- | --- |
| `to` | `string` | empty | required before sending |
| `cc` | `string` | empty | optional |
| `bcc` | `string` | empty | optional |
| `from` | `string` | empty | falls back to account sender |
| `replyTo` | `msg` | `email.header.reply-to` | falls back to `msg.email.from`, see [Replies](#replies) |
| `subject` | `msg` | `email.topic` | matches `imap email in` subject |
| `text` | `msg` | `email.text` | plain text body |
| `html` | `msg` | `email.html` | HTML body |
| `attachments` | `msg` | `email.attachments` | array of attachment objects, see [Attachments](#attachments) |

At least one recipient is required, and at least one of text, HTML and
attachments. A message without any of these three fails on output 2 with
`No email content to send`. A non-empty fixed string is not accepted for
attachments; use a message path for attachment arrays.

### Replies

With the default setting for `replyTo`, replies to a forwarded email go to the
person who wrote it: to the address in its Reply-To header or, if it has none,
to its sender in `msg.email.from`. The sender of the forwarded message itself
remains the account's address.

This applies only to the default path `email.header.reply-to`. Any other setting
is used as it is. To send without a Reply-To header, so that replies go to the
account, clear the value of the field.

### Valid addresses

Separate several recipients in `to`, `cc` or `bcc` with commas. A `msg` path can
also lead to an address object such as
`{ "name": "Jane Doe", "address": "jane@example.invalid" }`, or to a list of
strings and address objects. Each entry must be one address as a whole, such as
`jane@example.invalid` or `Jane Doe <jane@example.invalid>`.
An entry is not valid if it holds:

- text behind the address, such as `jane@example.invalid Jane`
- two different addresses, such as `one@example.invalid <two@example.invalid>`,
  or a second `@`
- only an address in quotes, such as `"jane@example.invalid"`
- a name without an address

An address can serve as the name if it is quoted:
`"one@example.invalid" <two@example.invalid>` goes to `two@example.invalid`.

| Field | Effect of an entry that is not valid |
| --- | --- |
| `to`, `cc`, `bcc` | It receives nothing and is listed in `msg.smtpEmail.rejected` as it was written. The other recipients still receive the message. If none is left, the send fails on output 2. |
| `from`, including the account's default sender | The send fails on output 2 before the node connects. |
| `replyTo` | It is left out of the message without a notice. If no entry is left, replies go to the sender. |

Any other value, such as a number or an object without `address`, fails the
message on output 2 before the node connects, for example with
`Field cc: entry 2 must be an address string or an object with an address`. In
`replyTo` it is left out. Empty values are skipped.

The top-level fields `msg.to`, `msg.cc`, `msg.bcc`, `msg.from`,
`msg.replyTo`, `msg.subject`, `msg.payload`, `msg.html` and
`msg.attachments` are still usable by configuring the matching path explicitly.
They are not used automatically.

For messages from `imap email in`, the default mapping already reads subject,
body, HTML, reply-to and attachments from the documented `msg.email` structure.
Recipient fields are intentionally empty by default so a flow does not send to
the original recipients by accident.

## Attachments

The attachments path must resolve to an array of objects in
[Nodemailer's attachment format](https://nodemailer.com/message/attachments).
The node checks every entry before it connects and passes on these keys:

| Key | Accepted value |
| --- | --- |
| `content` | string, Buffer or readable stream |
| `filename` | string, or `false` to send no filename |
| `contentType`, `contentDisposition`, `cid`, `encoding` | string |
| `contentTransferEncoding` | string, or `false` to let Nodemailer choose |
| `headers` | object whose values are strings or arrays of strings |
| `raw` | string, Buffer or readable stream |
| `path` | `data:` URI, or a file path or URL if enabled below |
| `href` | `data:` URI, or a URL if enabled below |
| `httpHeaders` | object with string values, sent with a URL request |

Other keys are ignored, so the attachments of `imap email in` can be forwarded
as they are. The node sends checked copies and leaves the entries in `msg`
unchanged.

A message fails on output 2 if an entry is not an object or a listed key has
another type, for example with `Attachment 2: filename must be a string`.
It also fails if an entry has none of `content`, `raw`, `path` and `href`
(`Attachment 1: content is missing`). An empty string or Buffer in `content`
counts as a file that is empty on purpose and is sent.
`content` and `raw` cannot be objects that name a file or URL. Nodemailer's
`tls` option is rejected, so a message cannot switch off certificate validation
for a URL request.

### File and URL access

With `path` or `href`, the Node-RED host reads a file or requests a URL and
sends the result as the attachment. Both are disabled by default. A message
that uses them fails on output 2 with `file paths are not enabled for this node`
or `URLs are not enabled for this node`, before any file is read or request is
made.

| Node option | Flow property | Allows |
| --- | --- | --- |
| **Files** | `allowFileAccess` | a file path in `path` |
| **URLs** | `allowUrlAccess` | an `http` or `https` URL in `href` or `path` |

Enable an option only on a node whose attachment entries are built by the flow
itself. If the entries come from outside, for example from an HTTP request
body, a queue or a database, whoever supplies that data chooses the file or
URL:

- With file access, they can have any file sent that the Node-RED process can
  read, including its settings and credential files.
- With URL access, they can make the host request addresses that only it can
  reach and have the responses sent.

A URL may redirect, but not from `https` to `http`: such a message fails on
output 2.

`data:` URIs carry their own data and need neither option. A message fails on
output 2 if such a URI has no comma or more than 52,428,800 characters, which is
about 39 MB of data in base64. Pass larger files as a Buffer. To attach a file
without enabling file access, read it in the flow, for example with a
`file in` node, and pass the Buffer as `content`.

Send nodes saved before these options existed have both disabled. A flow that
attaches by `path` or `href` needs the matching option enabled and a new
deploy.

## IMAP Forwarding

To run the example, install `@compeso/node-red-contrib-imap-email` in the same
Node-RED user directory and import
[the forwarding flow](examples/imap-forward-to-smtp.json) from the editor's
examples menu. The two packages exchange the Node-RED message object.

```text
Fetch mail (Inject) -> imap email in -> smtp email send -> imap email ack
```

Configure both accounts and the new `To` recipient before deploying. The SMTP
account in the example requires STARTTLS on port 587. Click **Fetch mail** to
read a batch from INBOX. The example enables **Attachments** on `imap email in`
so attachment bytes reach `msg.email.attachments`. Enable this option when
building your own forwarding flow. Without it, attachments are missing from the
forwarded message, and an email that has only an attachment fails on output 2
with `No email content to send`. The IMAP input's **Expunge window** option
is off, and the SMTP send node uses its default field mappings for mail content.

SMTP output 1 passes the original message and its unchanged `msg.imap.ackToken`
to the IMAP acknowledgement, which deletes the source email on a server with
UIDPLUS. Partial recipient acceptance can trigger this deletion. Inspect
`msg.smtpEmail.rejected` before acknowledgement if every recipient must accept
the message. SMTP output 2 goes only to the SMTP error display.

IMAP fetch and acknowledgement errors have their own debug outputs. If SMTP
accepts the email and the acknowledgement fails, or Node-RED restarts between
the two steps, a later fetch can forward the same email again. See
[Delivery Semantics](#delivery-semantics).

## Delivery Semantics

On successful send:

- the original `msg` is sent on output 1
- `msg.imap` is preserved
- `msg.imap.ackToken` is preserved
- `msg.smtpEmail` contains SMTP result metadata

SMTP acceptance is not a guarantee of final delivery. If the SMTP server accepts
at least one recipient and Nodemailer reports a successful send, the node uses
output 1 and increments the sent count, even if other recipients were rejected.
Accepted recipients are listed in `msg.smtpEmail.accepted`; rejected recipients
are listed in `msg.smtpEmail.rejected`. That list also holds entries that are not
[valid addresses](#valid-addresses), which the node never offers to the server.

For example, a result with `accepted: ["recipient@example.invalid"]` and
`rejected: ["other@example.invalid"]` still uses output 1. A downstream
`imap email ack` can therefore delete, move or flag the original email despite
those rejected recipients. This behavior is intentional. Flows that require
acceptance for every recipient can inspect `msg.smtpEmail.rejected` before
acknowledging the original email.

On failed send:

- the original `msg` is sent on output 2
- output 1 is not triggered
- `msg.smtpEmail.error` contains a sanitized error
- the failure path should not be connected to an IMAP acknowledgement node

### Complete and catch nodes

The send node reports a failure on output 2, not as a Node-RED error. For the
two nodes that watch other nodes this means:

- A `complete` node also triggers after a failed send. Do not place
  `imap email ack` behind it: that would delete, move or flag emails that were
  never sent. Use output 1. If another flow needs a `complete` node, check
  `msg.smtpEmail.error` first; it is set only after a failed send.
- A `catch` node does not receive failed sends. Use output 2.

## Examples

The `examples` directory contains importable Node-RED flows. Example values use
reserved placeholder domains such as `smtp.example.invalid` and
`recipient@example.invalid`.

Before using an example flow, replace placeholder accounts and addresses with
values from your own environment inside Node-RED.

## Limits

- No IMAP receive node is included.
- No IMAP acknowledge, delete, move or flag operation is included.
- No direct dependency on `@compeso/node-red-contrib-imap-email`.
- No OAuth2 support yet.
- No attachments from file paths or URLs unless a send node enables them.
- No real credentials, tokens or private endpoints are included in examples.

## Development Checks

The SMTP integration tests use the `openssl` command to generate a temporary
certificate for the local test relay. With OpenSSL available on your PATH, run:

```bash
npm install
npm test
npm audit
npm run pack:check
```

## License and Release Notes

This package is available under the [MIT License](LICENSE).
See [CHANGELOG.md](CHANGELOG.md) for release notes.
