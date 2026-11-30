import { setBotMode } from "../lib/bot-mode.js";

export default {
  name: "mode",
  category: "Owner",
  description: "Set bot command access to private or public.",
  run: async ctx => {
    if (!ctx.sessionOwner) {
      await ctx.reply("⛔ Only this linked account's owner can change its mode.");
      return;
    }

    const requested = String(ctx.args || "").trim().toLowerCase();
    if (!["private", "public"].includes(requested)) {
      await ctx.reply("Usage: " + ctx.config.prefix + "mode private\nOr: " + ctx.config.prefix + "mode public");
      return;
    }

    const mode = await setBotMode(requested, ctx.sessionId);
    await ctx.reply(mode === "private"
      ? "🔒 This account's bot is PRIVATE. Only its owner can use regular commands."
      : "🌐 This account's bot is PUBLIC. Everyone can use regular commands; main owner commands remain protected.");
  }
};
