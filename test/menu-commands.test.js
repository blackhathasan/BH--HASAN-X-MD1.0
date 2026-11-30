import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import config from "../config/bot.config.js";
import theme from "../config/theme.config.js";
import { loadCommands } from "../handlers/command-loader.js";

test("anime commands and sections are absent", async () => {
  const { commands, lookup } = await loadCommands(path.resolve("commands"));
  assert.equal(lookup.has("anime"), false);
  assert.equal(lookup.has("animemenu"), false);
  assert.equal(lookup.has("waifu2"), false);
  assert.equal(lookup.has("angry"), false);
  assert.equal(commands.some(command => String(command.category).toLowerCase().includes("anime")), false);
  assert.equal(theme.sections.some(section => /anime/i.test(section.key)), false);
});

test("tagall, tag and core commands remain registered", async () => {
  const { lookup } = await loadCommands(path.resolve("commands"));
  for (const name of ["tagall", "tag", "hidetag", "tagnotadmin", "menu", "vv", "vv2", "privacy"]) {
    assert.ok(lookup.has(name), "missing command " + name);
  }
});

test("tagall output uses the live group name and clean decorative format", async () => {
  const { commands } = await loadCommands(path.resolve("commands"));
  const tagall = commands.find(command => command.name === "tagall");
  const sent = [];
  const participants = [
    { id: "8801310471603@s.whatsapp.net" },
    { id: "8801700000000@s.whatsapp.net" }
  ];
  const ctx = {
    owner: true,
    args: "ATTENTION EVERYONE",
    jid: "120363000000@g.us",
    senderJid: "8801310471603@s.whatsapp.net",
    config,
    sock: {
      user: { id: "8801310471603@s.whatsapp.net" },
      groupMetadata: async () => ({ subject: "Ratul Adda Zone", participants }),
      sendMessage: async (jid, payload) => sent.push({ jid, payload })
    }
  };

  await tagall.run(ctx);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].payload.text.includes("▢ GROUP : Ratul Adda Zone"));
  assert.ok(sent[0].payload.text.includes("▢ MEMBERS : 2"));
  assert.ok(sent[0].payload.text.includes("▢ MESSAGE : ATTENTION EVERYONE"));
  assert.ok(sent[0].payload.text.includes("ɦเ αℓℓ ƒɾเεɳ∂ร"));
  assert.equal(sent[0].payload.text.includes("["), false);
  assert.equal(sent[0].payload.text.includes("]"), false);
  assert.equal(sent[0].payload.text.includes("BH TEST GROUP"), false);
  assert.equal(sent[0].payload.mentions.length, 2);
});

test("owner and branding remain BLACK HAT HASAN", () => {
  assert.equal(config.name, "BLACK HAT HASAN");
  assert.equal(config.ownerName, "Ew,R HasaN");
  assert.equal(config.ownerNumber, "+8801310471603");
  assert.deepEqual(Array.from(config.ownerNumbers), ["+8801310471603"]);
});
