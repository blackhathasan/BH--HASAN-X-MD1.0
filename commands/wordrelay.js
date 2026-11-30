import { getWordRelayStatus, startWordRelay, stopWordRelay } from "../lib/word-relay.js";

export default {
  name: "wordrelay",
  category: "Games",
  description: "Play a group word-chain game where each word starts with the previous word's last letter.",
  run: async ctx => {
    if (!String(ctx.jid || "").endsWith("@g.us")) {
      await ctx.reply("Word Relay works in groups. Use " + ctx.config.prefix + "wordrelay start <word> there.");
      return;
    }

    const [action = "help", firstWord = ""] = String(ctx.args || "").trim().split(/\s+/, 2);
    if (action.toLowerCase() === "start") {
      const game = startWordRelay(ctx.jid, firstWord);
      await ctx.reply("🔤 *WORD RELAY STARTED*\nFirst word: *" + game.lastWord + "*\nNext word must start with *" + game.nextLetter.toUpperCase() + "*. Send one word in the group. Use " + ctx.config.prefix + "wordrelay stop to end.");
      return;
    }
    if (action.toLowerCase() === "stop") {
      const stopped = stopWordRelay(ctx.jid);
      await ctx.reply(stopped ? "🛑 Word Relay stopped." : "There is no active Word Relay game in this group.");
      return;
    }
    if (action.toLowerCase() === "status") {
      const game = getWordRelayStatus(ctx.jid);
      await ctx.reply(game
        ? "🔤 Word Relay is active. Last word: *" + game.lastWord + "*. Next letter: *" + game.nextLetter.toUpperCase() + "*. Turns: " + game.turns + "."
        : "There is no active Word Relay game in this group.");
      return;
    }
    await ctx.reply("Usage:\n" + ctx.config.prefix + "wordrelay start apple\n" + ctx.config.prefix + "wordrelay status\n" + ctx.config.prefix + "wordrelay stop");
  }
};
