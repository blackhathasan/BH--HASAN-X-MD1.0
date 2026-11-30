function duration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return (days ? days + "d " : "") + hours + "h " + minutes + "m " + rest + "s";
}

export default {
  name: "runtime",
  category: "Owner",
  description: "Show a read-only BLACK HAT HASAN process uptime summary.",
  run: async ctx => {
    if (!ctx.owner) {
      await ctx.reply("⛔ Only the configured bot owner can view runtime details.");
      return;
    }
    const sessions = ctx.sessionManager?.getStatus?.() || [];
    const sessionSummary = sessions.length
      ? sessions.map(item => "• " + item.id + ": " + item.status).join("\n")
      : "No additional linked sessions";
    await ctx.reply(
      "⏱️ *BLACK HAT HASAN RUNTIME*\n" +
      "Uptime: " + duration(process.uptime()) + "\n" +
      "Primary WhatsApp: " + (ctx.connectionOpen ? "Connected" : "Not connected") + "\n" +
      "Linked sessions: " + sessions.length + "\n" + sessionSummary
    );
  }
};
