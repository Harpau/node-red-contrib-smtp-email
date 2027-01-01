"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");

const { MAX_CONNECTIONS, requestSendSlot } = require("../lib/send-slots");

// Records which requests may connect, in the order in which they were allowed to.
function createRequests(account, count, started = []) {
  return Array.from({ length: count }, (_, index) => {
    const slot = requestSendSlot(account);

    slot.ready.then(() => started.push(index), () => {});

    return slot;
  });
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("an account allows three connections, as many as Microsoft 365 accepts", () => {
  assert.equal(MAX_CONNECTIONS, 3);
});

test("send slots start waiting messages one by one in their order", async () => {
  const started = [];
  const slots = createRequests({}, 6, started);

  await settle();
  assert.deepEqual(started, [0, 1, 2]);

  slots[1].release();
  await settle();
  assert.deepEqual(started, [0, 1, 2, 3]);

  // A second release must not open a further connection.
  slots[1].release();
  await settle();
  assert.deepEqual(started, [0, 1, 2, 3]);

  slots[0].release();
  slots[2].release();
  await settle();
  assert.deepEqual(started, [0, 1, 2, 3, 4, 5]);
});

test("released send slots can be used again", async () => {
  const account = {};

  for (const slot of createRequests(account, 5)) {
    slot.release();
  }

  const started = [];
  createRequests(account, 4, started);
  await settle();

  assert.deepEqual(started, [0, 1, 2]);
});

test("accounts do not share send slots", async () => {
  const started = [];

  createRequests({}, 3);
  createRequests({}, 3, started);
  await settle();

  assert.deepEqual(started, [0, 1, 2]);
});

test("a canceled message leaves the queue, a running one cannot be canceled", async () => {
  const started = [];
  const slots = createRequests({}, 6, started);
  const error = new Error("stopped");

  await settle();
  assert.equal(slots[0].cancel(error), false);
  assert.equal(slots[0].canceled, false);

  assert.equal(slots[3].cancel(error), true);
  assert.equal(slots[3].canceled, true);
  assert.equal(slots[3].cancel(error), false);
  await assert.rejects(slots[3].ready, error);

  // Releasing a canceled message must not give away a connection it never had.
  slots[3].release();
  await settle();
  assert.deepEqual(started, [0, 1, 2]);

  slots[0].release();
  slots[1].release();
  await settle();
  assert.deepEqual(started, [0, 1, 2, 4, 5]);
});
