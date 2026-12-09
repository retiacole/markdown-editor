import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../src/lan-peer.js', import.meta.url), 'utf8');

function loadProbe({ offer = async () => 'invitation', transformReply = data => data } = {}) {
  const window = {};
  runInNewContext(source, { window, Uint8Array, setTimeout, clearTimeout });
  const callbacks = [];
  const closed = [];
  window.createLanPeer = handlers => {
    const index = callbacks.push(handlers) - 1;
    return {
      offer,
      async answer(invitation) {
        assert.equal(invitation, 'invitation');
        return 'reply';
      },
      async connect(reply) {
        assert.equal(reply, 'reply');
        handlers.onOpen();
      },
      send(data) {
        callbacks[1 - index].onMessage(index === 0 ? data : transformReply(data));
      },
      close() { closed.push(index); },
    };
  };
  return { check: window.checkLanConnection, closed };
}

test('connection check passes only after the sample makes a round trip', async () => {
  const { check, closed } = loadProbe();
  await check(new AbortController().signal);
  assert.deepEqual(closed, [1, 0]);

  const invalid = loadProbe({ transformReply: () => Uint8Array.of(2) });
  await assert.rejects(invalid.check(new AbortController().signal), { code: 'protocol-error' });
  assert.deepEqual(invalid.closed, [1, 0]);
});

test('connection check closes both peers on failure and cancellation', async () => {
  const unavailable = loadProbe({ offer: async () => { throw new Error('unavailable'); } });
  await assert.rejects(unavailable.check(new AbortController().signal), /unavailable/);
  assert.deepEqual(unavailable.closed, [1, 0]);

  const controller = new AbortController();
  const pending = loadProbe({ offer: () => new Promise(() => {}) });
  const checking = pending.check(controller.signal);
  controller.abort();
  await assert.rejects(checking, { code: 'closed' });
  assert.deepEqual(pending.closed, [1, 0]);
});
