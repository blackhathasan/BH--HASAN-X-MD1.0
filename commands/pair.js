function normalizePhone(value) {
  return String(value || "").replace(/\D/g, "");
}

export default {
  name: "pair",
  category: "Owner",
  description: "Create a pairing code for an additional WhatsApp account with its owner's consent.",
  run: async ctx => {
    if (!ctx.owner) {
      await ctx.reply("⛔ Only the configured bot owner can create a linked session.");
      return;
    }
    if (String(ctx.jid || "").endsWith("@g.us")) {
      await ctx.reply("For privacy, use " + ctx.config.prefix + "pair in a private chat with the bot owner account.");
      return;
    }

    const phone = normalizePhone(ctx.args);
    if (!/^\d{8,15}$/.test(phone)) {
      await ctx.reply("Usage: " + ctx.config.prefix + "pair <phone number with country code>");
      return;
    }
    if (!ctx.sessionManager) {
      await ctx.reply("The linked-session manager is not available in this runtime.");
      return;
    }

    const sessionId = "linked_" + phone;
    try {
      const runtime = await ctx.sessionManager.createSession(sessionId);
      if (runtime.getStatus().paired) {
        await ctx.reply("That number already has a saved linked session. Check " +
          ctx.config.prefix + "runtime for its status.");
        return;
      }
      const pairing = await runtime.requestPairingCode(phone);
      await ctx.reply(
        "🔐 *WHATSAPP PAIRING CODE*\n\n" +
        "Number: +" + phone + "\n" +
        "Code: *" + pairing.code + "*\n\n" +
        "Only continue if this account's owner agreed to link it. The owner must enter this code on their own phone: " +
        "WhatsApp → Linked devices → Link a device → Link with phone number instead.\n" +
        "Keep the code private and never post it in a group."
      );
    } catch (error) {
      await ctx.reply("⚠️ Pairing failed: " + String(error?.message || "Please try again.").slice(0, 220));
    }
  }
};
