import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import config from "../config/bot.config.js";
import theme from "../config/theme.config.js";
import { loadCommands } from "../handlers/command-loader.js";
import { buildMenu, stylize } from "../lib/menu.js";

const expectedTitles = theme.sections.map(section => "⚡ " + stylize(String(section.key).toUpperCase()));

test("anime commands are removed and core commands load without collisions", async () => {
  const { commands, lookup } = await loadCommands(path.resolve("commands"));
  assert.equal(lookup.has("anime"), false);
  assert.equal(lookup.has("animemenu"), false);
  assert.equal(lookup.has("waifu2"), false);
  assert.equal(lookup.has("angry"), false);
  for (const name of ["menu", "help", "ping", "alive", "owner", "privacy", "vv", "vv2", "runtime"]) {
    assert.ok(lookup.has(name), "missing command " + name);
  }
  assert.equal(commands.some(command => String(command.category).toLowerCase().includes("anime")), false);
});

test("the menu has no anime sections and keeps the owner menu", () => {
  const expectedKeys = ["General", "AI & Chat", "AI Media", "News Desk", "Group Tools", "Downloads", "Fun Games", "Fun Mix", "Canvas Tools", "Media Tools", "Chat Privacy", "Status Tools", "Owner Tools"];
  assert.deepEqual(theme.sections.map(section => section.key), expectedKeys);
  assert.equal(theme.sections.some(section => /anime/i.test(section.key)), false);
});

test("menu artwork and command list are combined into one media caption", async () => {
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
  assert.ok(sent[0].caption.includes("𝗧𝗼𝘁𝗮𝗹 𝗖𝗼𝗺𝗺𝗮𝗻𝗱𝘀"));
  assert.ok(sent[0].caption.includes("⚡ " + stylize("GENERAL")));
  assert.ok(sent[0].caption.includes("⚡ " + stylize("OWNER TOOLS")));
  assert.ok(sent[0].caption.includes("Powered by BLACK HAT HASAN"));
});
