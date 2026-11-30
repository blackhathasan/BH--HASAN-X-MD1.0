import test from "node:test";
import assert from "node:assert/strict";
import {
  getWordRelayStatus,
  handleWordRelayMessage,
  startWordRelay,
  stopWordRelay
} from "../lib/word-relay.js";

const groupJid = "120363999999999999@g.us";

test("Word Relay starts, validates chained words, rejects repeats and stops", async () => {
  const initial = startWordRelay(groupJid, "apple");
  assert.equal(initial.nextLetter, "e");
  assert.equal(getWordRelayStatus(groupJid).turns, 0);

  const replies = [];
  const sock = { sendMessage: async (_jid, payload) => replies.push(payload.text) };
  const makeMsg = (id, fromMe = false) => ({
    key: { remoteJid: groupJid, id, fromMe }
  });

  assert.equal(await handleWordRelayMessage({ sock, msg: makeMsg("1"), text: "banana" }), true);
  assert.match(replies.at(-1), /must start with \*E\*/);
  assert.equal(getWordRelayStatus(groupJid).turns, 0);

  assert.equal(await handleWordRelayMessage({ sock, msg: makeMsg("2"), text: "elephant" }), true);
  assert.equal(getWordRelayStatus(groupJid).nextLetter, "t");
  assert.equal(getWordRelayStatus(groupJid).turns, 1);

  assert.equal(await handleWordRelayMessage({ sock, msg: makeMsg("3"), text: "elephant" }), true);
  assert.match(replies.at(-1), /already used/);
  assert.equal(getWordRelayStatus(groupJid).turns, 1);

  assert.equal(await handleWordRelayMessage({ sock, msg: makeMsg("4"), text: ".wordrelay stop" }), false);
  assert.equal(await handleWordRelayMessage({ sock, msg: makeMsg("5", true), text: "tiger" }), false);
  assert.equal(stopWordRelay(groupJid), true);
  assert.equal(getWordRelayStatus(groupJid), null);
});

test("Word Relay rejects private chats and malformed starting words", async () => {
  assert.throws(() => startWordRelay("123@s.whatsapp.net", "apple"), /inside a group/);
  assert.throws(() => startWordRelay(groupJid, "too long word"), /one English word/);
  const replies = [];
  const handled = await handleWordRelayMessage({
    sock: { sendMessage: async (_jid, payload) => replies.push(payload.text) },
    msg: { key: { remoteJid: "123@s.whatsapp.net", fromMe: false } },
    text: "elephant"
  });
  assert.equal(handled, false);
});
