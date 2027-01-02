# Changelog

## 4.3.0 (2027-01-02)

Check your flows before upgrading: a message without a sender address now fails
on output 2. Set **From** in the SMTP account or in the send node.

### Changed

- All send nodes with the same account together send at most three messages at
  the same time. Further messages wait for their turn. Until now a burst of 50
  messages opened 50 connections at once, and many servers refuse that.
- A send fails if the connection is not ready after 30 seconds or if the server
  does not answer for 5 minutes. Until now the limits were 2 and 10 minutes.
- A send node that is stopped by a deploy or a shutdown first finishes its
  messages, for at most 10 seconds. Messages still waiting after that fail on
  output 2, and their number appears in the Node-RED log. Until now a shutdown
  cut off running sends.
- A message fails on output 2 with `Missing sender address` if neither the send
  node nor the account has a sender. Until now it went out without a From header
  and with an empty return path.
- Nodemailer `^11.4.1`, Node.js `>=22.0.0` and Node-RED `>=4.0.0` remain
  required.

### Fixed

- After a deploy, a send of the previous node instance no longer overwrites the
  status of the new one.
- Numbers in `subject`, `text` and `html`, such as a sensor reading in
  `msg.payload`, are sent. Until now they were left out without a notice.
- The port of an account can be an environment variable such as `${SMTP_PORT}`.
  Until now opening and saving the account in the editor cleared it. The editor
  also marks ports outside 1 to 65535 as invalid.
- If a host with several addresses, such as `localhost`, cannot be reached, the
  error names the reason, for example `SMTP email send failed (ECONNREFUSED)`.

## 4.2.0 (2027-01-01)

### Changed

- Replies to a forwarded email go to its original sender if it has no Reply-To
  header. With the default `replyTo` setting the node then uses
  `msg.email.from`. Until now nothing in the forwarded message named the
  original sender, and replies went to the forwarding account. This also applies
  to existing send nodes with the default setting. To keep the previous
  behavior, clear the value of **Reply-To**; a Reply-To header of the received
  email is then not used either. Other `replyTo` settings are not affected.
- A message that has attachments but no text or HTML, such as an email from a
  scanner, is sent. Until now it failed on output 2 with
  `No email content to send`. A message without text, HTML and attachments still
  fails.
- Nodemailer `^11.4.1`, Node.js `>=22.0.0` and Node-RED `>=4.0.0` remain
  required.

### Documentation

- README and node help now state that a `complete` node also triggers after a
  failed send. An `imap email ack` behind it can delete emails that were never
  sent; wire it to output 1. A `catch` node does not receive failed sends. This
  behavior is unchanged.

## 4.1.0 (2026-12-28)

Check your flows before upgrading: some messages that were reported as sent
although a recipient or the content of an attachment was missing now fail on
output 2.

### Changed

- An attachment entry without `content`, `raw`, `path` and `href` fails the
  message on output 2 with `Attachment 1: content is missing`. The same applies
  to a `data:` URI without a comma or with more than 52,428,800 characters.
  Until now such an attachment went out as an empty file and the send succeeded
  on output 1, where an IMAP acknowledgement can delete the original email. An
  empty string or Buffer in `content` is still sent as an empty file.
- A value in `to`, `cc`, `bcc` or `from` that cannot hold an address, such as a
  number or an object without `address`, fails the message on output 2. Until
  now it was left out without a notice: the other recipients received the
  message, `msg.smtpEmail.rejected` stayed empty, and an unusable `from` was
  replaced by the default sender of the account.
- A `msg` path with brackets that the node cannot read, such as
  `payload.to[msg.index]`, fails the message on output 2. Until now the field
  was treated as empty.
- Nodemailer `^11.4.1`, Node.js `>=22.0.0` and Node-RED `>=4.0.0` remain
  required.

### Fixed

- Recipients given as an object such as
  `{ "name": "Jane Doe", "address": "jane@example.invalid" }` receive the
  message. Until now they were left out without a notice. This applies to all
  address fields, alone or in a list.
- `msg` paths with brackets such as `payload.to[0]` or
  `payload["mail address"]` work in every field. Until now they found nothing,
  so copies, subjects or attachments could be missing from an email that was
  reported as sent.
- Each entry of a list of addresses is read on its own. An unclosed quote or
  comment in one entry no longer makes the entries behind it unusable. A list
  that was made by splitting `Doe, Jane <jane@example.invalid>` at the comma now
  lists `Doe` in `msg.smtpEmail.rejected`; Jane still receives the message.

## 4.0.0 (2026-12-27)

### Breaking

- An entry in `to`, `cc` or `bcc` must be one address as a whole. An entry with
  text behind the address (`jane@example.invalid Jane`), with an address as an
  unquoted name (`one@example.invalid <two@example.invalid>`), in quotes
  (`"jane@example.invalid"`) or with a comment that is never closed no longer
  receives the message. Until now Nodemailer read an address out of it. The
  other recipients still receive the message, so the send can succeed on
  output 1 and trigger an IMAP acknowledgement. `msg.smtpEmail.rejected` lists
  the entry. If no recipient is left, the send fails on output 2.
- A sender that is not a valid address fails the send on output 2, for example
  `Forwarder` or `forwarder@example.invalid Forwarder`. Until now such a
  message went out with an address read out of the value, with the `replyTo`
  address as return path, or with an empty return path. Before upgrading check
  `from` in your send nodes and the default sender of your accounts. Put a name
  in front of the address: `Forwarder <forwarder@example.invalid>`.
- On a send node that allows **URLs**, an attachment whose URL redirects from
  `https` to `http` fails the message on output 2. Until now the content was
  fetched over the unencrypted connection. Use the final URL instead.

### Security

- Update Nodemailer from `^10.6.11` to `^11.4.1` (GHSA-6jq5-7362-344c). With an
  account that has a username and password, an SMTP server could block the
  Node-RED process for seconds or longer with a single crafted reply during
  CRAM-MD5 login. The send and the connection check at start were affected.
  This closes the known limitation of 3.0.2, which all earlier versions of this
  package share.
- `msg.smtpEmail.error` could show a part of the password, the username or the
  SMTP host. These values were redacted one after the other, so a password that
  contains the username kept its remaining characters: for the username `alice`
  the password `alice2026!` appeared as `[redacted]2026!`. All earlier versions
  are affected when an error message repeats such a value. They are now redacted
  together, the longest first.
- Nodemailer 11 quotes an invalid sender in the error message and escapes a
  backslash or a quote in it. A username such as `DOMAIN\user` that is used as
  the sender is redacted in this form too.

### Changed

- `msg.smtpEmail.rejected` also lists entries of `to`, `cc` and `bcc` that are
  not a valid address, as they were written. Until now they were left out
  without a notice. The list can therefore hold text that is not an address.
- An entry in `replyTo` that is not a valid address is left out of the message.
  Until now an address was read out of some of these entries.
- When no entry names a recipient, `msg.smtpEmail.error` is
  `Can't send mail - none of the recipients is a valid address` instead of
  `No recipients defined`.
- A binary attachment without a filename is named `attachment-1.bin` instead of
  `attachment-1.*`. The name of an attachment from a URL no longer contains
  parts of the query.
- Cookies are no longer kept when an attachment URL redirects.
- Node.js `>=22.0.0` and Node-RED `>=4.0.0` remain required.

## 3.0.2 (2026-12-27)

### Security

- Update Nodemailer from `^10.6.7` to `^10.6.11` (GHSA-ppgq-hq5v-jvjg,
  GHSA-88gx-fmgj-xx9h, GHSA-x4pp-6hmm-9gm8, GHSA-wwx8-gmvg-m95h,
  GHSA-f2c2-38w6-2hm2). With Nodemailer up to 10.6.10 a crafted address in
  `to`, `cc` or `bcc` could still be delivered to a different domain than a
  check of that address expects. `<user@other.example(@allowed.example` and
  `Name <user@other.example> <second@allowed.example>` went to
  `user@other.example`. `user@allowed.example"".other.example` went to
  `user@allowed.example.other.example`. Recipient fields may be read from
  `msg` paths, including headers of received email, so this matters for flows
  that check such a value, for example its domain, before it reaches the send
  node. A fixed recipient in the node configuration is not affected.
- Known limitation: with an account that has a username and password, an SMTP
  server can block the Node-RED process for seconds or longer with a single
  crafted reply during CRAM-MD5 login (GHSA-6jq5-7362-344c). The send and the
  connection check at start are affected, also in earlier versions of this
  package. Nodemailer fixes this only in 11.2.0, a new major version that this
  release does not include. Until then use accounts with a login only for SMTP
  servers you trust, and keep certificate validation enabled.

### Changed

- An entry in `to`, `cc` or `bcc` that holds two different addresses, such as
  `Name <a@one.example> <b@two.example>`, or a second `@`, such as
  `a@one.example@two.example`, now names no recipient. Until now the message
  went to one of the two domains. Other entries of the field still receive the
  message. When no recipient is left, the send fails on output 2 with
  `No recipients defined`.
- No runtime code of this package changed. Node.js `>=22.0.0` and Node-RED
  `>=4.0.0` remain required.

## 3.0.1 (2026-12-14)

### Security

- Update Nodemailer from `^10.6.5` to `^10.6.7` (GHSA-2rr7-3r8j-j22f,
  GHSA-7j7x-qp4q-rwj3). With Nodemailer up to 10.6.6 a crafted address in
  `to`, `cc` or `bcc` could be delivered to a different mailbox than a check
  of that address expects. `user@other.example @allowed.example` went to
  `user@other.example`, although the value ends in the allowed domain.
  `victim . attacker@corp.example` went to `attacker@corp.example`, while a
  lenient reader of that address joins it to `victim.attacker@corp.example`.
  Recipient fields may be read from `msg` paths, including headers of
  received email, so this matters for flows that check such a value, for
  example its domain, before it reaches the send node.
- At release time both advisories were published in the Nodemailer repository
  but not yet in the GitHub Advisory Database, so `npm audit` did not report
  them for older Nodemailer versions.

### Changed

- An entry in `to`, `cc` or `bcc` that holds a second `@` after the mailbox,
  or two addresses with only a space between them, now names no recipient.
  Until now the message went to the first address. Other entries of the
  field still receive the message. When no recipient is left, the send fails
  on output 2 with `No recipients defined`. Separate several recipients with
  commas.
- No runtime code of this package changed. Node.js `>=22.0.0` and Node-RED
  `>=4.0.0` remain required.

## 3.0.0 (2026-12-09)

### Breaking

- An account with a username and password sends only over an encrypted
  connection and after a successful login. Without **TLS from connection
  start** (`secure`) the server must offer STARTTLS, and the upgrade must
  succeed before the login. Until now a send logged in over plaintext when
  the server offered no STARTTLS, and went out without login when the server
  offered no AUTH. Such a send now fails on output 2, and the connection
  check shows `TLS error` or `auth failed`. This applies to accounts saved by
  earlier versions; see "Upgrading an existing account" in the README.
- An account needs both a username and a password, or neither. With only one
  of them a send fails on output 2 before the node connects. Until now only
  the connection check reported `invalid account`, and the send went out
  without login. For an anonymous relay, clear both fields.
- A TLS setting of an account that is not a boolean, for example a text other
  than `true` or `false` in an imported flow, makes the account invalid
  instead of counting as enabled.

### Security

- An account with login values logged in without encryption when the server
  did not offer STARTTLS, so anyone able to remove that offer on the network
  path could read the login. The rules above close this for the connection
  check and for every send.
- Update Nodemailer from `^10.6.4` to `^10.6.5` (GHSA-qmf5-h269-h7pm). On a
  send node that allows **URLs**, the `httpHeaders` of an attachment went
  along when the URL redirected to another host, except `Authorization`,
  `Cookie` and `Proxy-Authorization`. A key in a custom header such as
  `x-api-key` therefore reached the redirect target. With Nodemailer 10.6.5
  the headers stay with the origin they were set for.

### Added

- **Require STARTTLS** (`requireTLS`) on the account makes the upgrade
  mandatory for a relay without login. Without it, the node upgrades such a
  connection when the relay offers STARTTLS.

### Fixed

- Opening and saving a send node could enable file or URL access. When an
  imported flow stored `allowFileAccess` or `allowUrlAccess` as text, the
  editor showed the switch ticked, also for `"false"`, and saving stored it
  as enabled. The editor now reads these values the way the runtime does:
  enabled only for `true` or `"true"`.
- The account editor shows TLS settings stored as text the way the runtime
  reads them, and keeps a value it does not recognize until a state is
  chosen.

### Changed

- The IMAP forwarding example fetches on manual request, includes attachment
  content, and leaves deletion to the acknowledgement after SMTP acceptance.
  Its SMTP account requires STARTTLS.
- Node.js `>=22.0.0` and Node-RED `>=4.0.0` remain required.

## 2.0.0 (2026-12-07)

### Breaking

- Attachments no longer read files or fetch URLs unless the send node allows
  it. An entry with `path` or `href` fails on output 2 until **Files**
  (`allowFileAccess`) or **URLs** (`allowUrlAccess`) is enabled on that node
  and the flow is deployed. Send nodes saved by earlier versions have both
  disabled. Inline `content` and `data:` URIs are not affected, so forwarding
  from `imap email in` needs no change.
- Attachment entries are checked before the node connects. An entry that is
  not an object, or a value of the wrong type, fails on output 2 with a
  message such as `Attachment 2: filename must be a string`. `content` and
  `raw` no longer accept objects that name a file or URL, `headers` accepts
  strings and arrays of strings only, and Nodemailer's `tls` option is
  rejected.

### Security

- Attachment entries taken from untrusted data, for example a request body,
  could make the Node-RED host send any file it can read, or request URLs
  that only it can reach and send the responses. Both now need the options
  above. While an option is off, the transport also sets Nodemailer's
  `disableFileAccess` or `disableUrlAccess`.
- A null byte in an attachment `path` ended the Node.js process, and with it
  Node-RED, with Nodemailer 10.2.1, 10.6.3 and 10.6.4. Such a path now fails
  on output 2.

### Changed

- The node passes checked copies of the supported attachment keys to
  Nodemailer. Other keys are dropped and the entries in `msg` stay unchanged.
- Nodemailer `^10.6.4`, Node.js `>=22.0.0` and Node-RED `>=4.0.0` remain
  required.

## 1.0.3 (2026-12-07)

### Security

- Update Nodemailer from `^10.2.1` to `^10.6.4`. Nodemailer versions before
  10.4.1 contain further address handling defects (GHSA-3q53-mvfw-q9v8,
  GHSA-2g53-87p2-4qq8) where a crafted address in `to`, `cc` or `bcc` could
  be delivered to a different domain than a standards-based reader of that
  address derives. Recipient fields may be read from `msg` paths, including
  headers of received email.
- Nodemailer versions before 10.6.2 could end the Node.js process, and with
  it Node-RED, when an attachment entry held a value that cannot be converted
  to text, for example an object as `contentTransferEncoding`. This affects
  flows that build the attachment array from untrusted structured data such
  as parsed JSON. Such a message now fails on output 2.
- The new range also includes the fix for GHSA-w5r8-mmxv-957g (Nodemailer
  10.6.3), which concerns the `attachDataUrls` option that this package does
  not set.
- At release time these advisories were published in the Nodemailer
  repository but not yet in the GitHub Advisory Database, so `npm audit` did
  not report them for older Nodemailer versions.
- No runtime code of this package changed. Node.js `>=22.0.0` and Node-RED
  `>=4.0.0` remain required.

## 1.0.2 (2026-10-25)

### Security

- Update Nodemailer from `^10.0.10` to `^10.2.1`. Nodemailer versions before
  10.1.4 contain address parser defects (GHSA-85x2-q946-cp5h,
  GHSA-m943-m63m-w62w, GHSA-8c8m-p3m8-cjg8) where crafted addresses in
  `to`, `cc` or `bcc` could resolve to a recipient domain the header does
  not name. Because recipient fields may be read from `msg` paths, including
  headers of received email, the dependency range now excludes affected
  versions.
- No runtime code of this package changed. Node.js `>=22.0.0` and Node-RED
  `>=4.0.0` remain required.

## 1.0.1 (2026-09-16)

### Changed

- Update Nodemailer from `^9.1.1` to `^10.0.10` so the dependency range includes
  its current major version and satisfies the Node-RED dependency scorecard.
- Node.js `>=22.0.0` and Node-RED `>=4.0.0` remain required.

## 1.0.0 (2026-09-15)

### Added

- Check SMTP connectivity, TLS and configured authentication when a send node
  starts after a deploy or Node-RED restart, without sending an email.
- Show `connecting`, `connected` or a sanitized connection error below the node.
  Checks have a 15-second status deadline and separate network timeouts.
- Share concurrent checks for send nodes using the same account. Discard stale
  results after redeploy and keep late checks from replacing send status.
- Add the MIT license and declare Node-RED `>=4.0.0` in the Node-RED package
  metadata. Node.js `>=22.0.0` remains required.

### Changed

- Update Nodemailer to `^9.1.1` for security fixes.
- Document the existing partial recipient acceptance behavior: a successful
  SMTP send uses output 1 when at least one recipient is accepted, even if
  others are rejected. A downstream IMAP acknowledgement may therefore
  complete the original email; `msg.smtpEmail.rejected` identifies rejected
  recipients.
- Document that a successful connection check is not a persistent connection
  or a guarantee of final delivery. Failed checks do not block later sends.

## 0.1.0

- Initial SMTP account and send nodes with configurable field sources,
  attachments, send metadata and separate success and failure outputs.
- Support forwarding the documented `msg.email` structure while preserving
  `msg.imap.ackToken` for downstream IMAP acknowledgement.
