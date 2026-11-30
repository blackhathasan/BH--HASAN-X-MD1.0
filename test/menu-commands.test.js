import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import config from "../config/bot.config.js";
import theme from "../config/theme.config.js";
import { loadCommands } from "../handlers/command-loader.js";
import { buildMenu, stylize } from "../lib/menu.js";

const expectedTitles = theme.sections.map(section => "⚡ " + stylize(String(section.key).toUpperCase()));

test("all selected public commands are loaded without collisions", async () => {
  const { commands, lookup } = await loadCommands(path.resolve("commands"));
  const count = category => commands.filter(command => command.category === category).length;

  assert.equal(count("General"), 11);
  assert.equal(count("AI & Chat"), 11);
  assert.equal(count("AI Media"), 7);
  assert.equal(count("News"), 11);
  assert.equal(count("Group"), 31);
  assert.equal(count("Downloads"), 9);
  assert.equal(count("Games"), 10);
  assert.equal(count("Fun"), 17);
  assert.equal(count("Anime Info"), 16);
  assert.equal(count("Anime Rankings"), 11);
  assert.equal(count("Anime Random"), 4);
  assert.equal(count("Anime Tools"), 1);
  assert.equal(count("Anime Images"), 4);
  assert.equal(count("Anime GIFs"), 52);
  assert.equal(count("Canvas"), 2);
  assert.equal(count("Media & Tools"), 4);
  assert.equal(count("Chat & Privacy"), 2);
  assert.equal(count("Status"), 9);
  assert.equal(count("Owner"), 6);
  assert.equal(commands.length, 218);

  for (const name of [
    "menu", "help", "ping", "alive", "owner", "support", "time", "date", "version", "jid", "whoami",
    "ai", "ask", "gpt", "chatgpt", "mathgpt", "deepseek", "translate", "summarize", "fable5", "qwen", "deepseek2",
    "flux", "pollination", "tts", "tts2", "tts3", "tts4", "tts5",
    "news", "aljazeera", "cnn", "bbc", "guardian", "npr", "nytimes", "foxnews", "skynews", "dw", "punchnews",
    "welcome", "goodbye", "groupinfo", "groupjid", "getgcpp", "groupcount", "groupstats", "admins", "tagall", "tag", "hidetag", "tagnotadmin", "link", "groupname", "groupdesc", "close", "mute", "open", "unmute", "revoke", "resetlink", "kick", "remove", "add", "promote", "demote", "leave", "antilink", "antispam", "antimention", "antibadword", "antiemoji", "antisticker", "autosticker", "warn", "warnlist", "gcstatus", "groupstatus", "gcstatusdm", "dmgcstatus", "autostatus", "antistatus", "autoview", "statusreact", "autoreact", "statusreactmode", "statusreactkeys", "antidelete", "antidel", "vv", "vv2", "mode", "pair", "anticall", "settings", "botsettings", "setpp", "setbotpp", "sticker", "wordrelay",
    "aio", "fb", "twitter", "instagram", "ytmp4", "tiktok", "play2", "ytsearch", "video",
    "calc", "poll", "coinflip", "dice", "8ball", "choose", "trivia", "riddle", "activity", "pokemon",
    "joke", "dadjoke", "progjoke", "chuck", "fact2", "catfact", "dog", "cat", "fox", "advice", "quote2", "meme", "numfact", "history", "wiki", "nasa",
    "animemenu", "anime", "manga", "character", "charpic", "staff", "studio", "recommend", "episodes", "animechars", "trailer", "pictures", "streaming", "review", "genres", "genre",
    "topanime", "topmanga", "popular", "favorite", "airing", "upcoming", "trending", "season", "topchars", "schedule", "nextep",
    "randomanime", "randommanga", "randomchar", "animequote", "whatanime", "waifu2", "husbando", "neko", "kitsune",
    "angry", "baka", "bleh", "blowkiss", "blush", "bored", "carry", "clap", "confused", "cry", "cuddle", "dance", "facepalm", "feed", "handhold", "handshake", "happy", "highfive",
    "hug", "kabedon", "kiss", "lappillow", "laugh", "lurk", "nod", "nom", "nope", "nya", "pat", "peck", "poke", "pout", "run", "salute", "shake",
    "shocked", "shrug", "sip", "sleep", "smile", "smug", "spin", "stare", "teehee", "think", "thumbsup", "tickle", "wag", "wave", "wink", "yawn", "yeet",
    "wndwqute", "canvasquote", "lyrics", "privacy", "statusdraft", "statusideas", "runtime"
  ]) {
    assert.ok(lookup.has(name), "missing command " + name);
  }
});

test("sensitive, invasive and channel-specific commands are not registered", async () => {
  const { lookup } = await loadCommands(path.resolve("commands"));
  for (const name of [
    "channel", "onlineusers", "addmeta", "removemeta", "fakemsg",
    "antiedit", "readreceipt", "sendvv", "vvinfo", "tiktokstalk",
    "fakettc", "meme2", "fakeff", "fakeffduo", "ffgirl", "unsend", "edit",
    "block", "unblock", "disappear", "kick2", "bite", "bonk", "shoot", "slap", "tableflip"
  ]) {
    assert.equal(lookup.has(name), false, "excluded command was registered: " + name);
  }
  assert.equal(lookup.get("punch")?.category, "News", "the short Punch Nigeria news alias must remain a news command");
  assert.equal(theme.sections.some(section => section.key === "Channel"), false);
});

test("all 18 section titles appear in the reference order with no Channel section", async () => {
  const { commands } = await loadCommands(path.resolve("commands"));
  const menu = buildMenu({ commands, config, theme });
  const positions = expectedTitles.map(title => menu.indexOf(title));

  assert.equal(theme.sections.length, 18);
  assert.ok(positions.every(position => position >= 0));
  assert.ok(positions.every((position, index) => index === 0 || positions[index - 1] < position));
  assert.equal(menu.includes("📢 ᴄʜᴀɴɴᴇʟ"), false);
  for (const command of ["news", "groupinfo", "aio", "trivia", "joke", "anime", "waifu2", "wave", "wndwqute", "lyrics", "privacy", "statusdraft", "runtime"]) {
    assert.ok(menu.includes(config.prefix + stylize(command)), "menu does not display " + command);
  }
});

test("uses BLACK HAT HASAN branding, artwork, newsletter metadata and one owner", () => {
  assert.equal(config.name, "BLACK HAT HASAN");
  assert.equal(config.ownerName, "Ew,R HasaN");
  assert.equal(config.ownerNumber, "+8801310471603");
  assert.deepEqual(Array.from(config.ownerNumbers), ["+8801310471603"]);
  assert.equal(config.ownerNumbers.length, 1);
  assert.equal(config.channel.name, "BLACK HAT HASAN");
  assert.equal(config.channel.jid, "120363430518511561@newsletter");
  assert.equal(config.imageUrl, "https://res.cloudinary.com/dqqyvozdw/image/upload/v1795829119/eftr8wgruze6endemuag.png");
  assert.equal(config.botUrl, "");
});

test("the menu sends official artwork and still includes the complete text menu", async () => {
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
    send: async payload => sent.push({ type: "media", payload }),
    reply: async payload => sent.push({ type: "text", payload })
  };

  try {
    await menuCommand.run(ctx);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(sent[0].type, "media");
  assert.ok(Buffer.isBuffer(sent[0].payload.image));
  assert.ok(sent[0].payload.caption.includes("Powered by BLACK HAT HASAN"));
  assert.ok(sent[0].payload.caption.includes(stylize(config.menuUserName)));
  assert.ok(sent[0].payload.caption.includes(stylize(config.ownerName)));
  assert.equal(sent[0].payload.caption.includes("Offline"), false);
  assert.equal(sent[0].payload.caption.includes("fei-xmd"), false);
  assert.equal(sent[1].type, "text");
  assert.ok(sent[1].payload.includes("⚡ " + stylize("GENERAL")));
  assert.ok(sent[1].payload.includes("⚡ " + stylize("OWNER TOOLS")));
  assert.equal(sent[1].payload.includes("📢 ᴄʜᴀɴɴᴇʟ"), false);
});
