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
  assert.equal(theme.sections.some(section => /anime/i.test(JSON.stringify(section))), false);
});

test("core commands include VV, privacy and combined menu", async () => {
  const { commands, lookup } = await loadCommands(path.resolve("commands"));
  for (const name of ["menu", "help", "ping", "alive", "owner", "privacy", "vv", "vv2", "runtime"]) {
    assert.ok(lookup.has(name), "missing command " + name);
  }
  assert.equal(commands.find(command => command.name === "menu")?.category, "General");
});

test("owner and branding remain BLACK HAT HASAN", () => {
  assert.equal(config.name, "BLACK HAT HASAN");
  assert.equal(config.ownerName, "Ew,R HasaN");
  assert.equal(config.ownerNumber, "+8801310471603");
  assert.deepEqual(Array.from(config.ownerNumbers), ["+8801310471603"]);
  assert.equal(config.ownerNumbers.length, 1);
});

test("combined menu sends image with details and command list", async () => {
  const { commands } = await loadCommands(path.resolve("commands"));
  const menuCommand = commands.find(command => command.name === "menu");
  const sent = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(Buffer.from("test image"), {
    status: 200,
    headers: { "content-type": "image/png" }
  });
  const ctx = {
    config: { ...config, imageUrl: "https://example.test/black-hat-menu.png" },
    theme,
    commands,
    msg: { pushName: "Offline" },
    connectionOpen: true,
    mode: "public",
    send: async payload => sent.push(payload),
    reply: async payload => sent.push(payload)
  };

  try {
    await menuCommand.run(ctx);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(sent.length, 1);
  assert.ok(Buffer.isBuffer(sent[0].image));
  assert.ok(sent[0].caption.includes("Total Commands"));
  assert.ok(sent[0].caption.includes("GENERAL"));
  assert.ok(sent[0].caption.includes("OWNER"));
  assert.ok(sent[0].caption.includes("Powered by BLACK HAT HASAN"));
});
