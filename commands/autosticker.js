import { isOwnerNumber } from "../lib/owner-utils.js";
import { normalizeJid } from "../lib/message-utils.js";
import { groupModeration } from "../lib/group-moderation.js";

function isAdmin(participant) {
  return participant?.admin === "admin" || participant?.admin === "superadmin" || participant?.isAdmin === true;
}

function participantIds(value) {
  return [value?.id, value?.jid, value?.lid, value?.pn, value?.phoneNumber]
    .map(normalizeJid).filter(Boolean);
}

export default {
  name: "autosticker",
  category: "Group",
  description: "Toggle a cooldown-limited sticker echo in the current group.",
  run: async ctx => {
    if (!String(ctx.jid || "").endsWith("@g.us")) {
      await ctx.reply("Use " + ctx.config.prefix + "autosticker on or off inside a group.");
      return;
    }
    const action = String(ctx.args || "").trim().toLowerCase();
    if (!["on", "off"].includes(action)) {
      const enabled = await groupModeration.getAutoSticker(ctx.jid);
      await ctx.reply("Auto sticker echo is " + (enabled ? "ON" : "OFF") + ". Use " + ctx.config.prefix + "autosticker on/off. It replies to at most one sticker every 30 seconds.");
      return;
    }

    let metadata;
    try {
      metadata = await ctx.sock.groupMetadata(ctx.jid);
    } catch {
      await ctx.reply("I could not read this group's admin list.");
      return;
    }
    const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
    const senderIds = [ctx.senderJid, ctx.msg?.key?.participantPn, ctx.msg?.key?.participant]
      .map(normalizeJid).filter(Boolean);
    const sender = participants.find(item => participantIds(item).some(id => senderIds.includes(id)));
    const owner = ctx.owner || isOwnerNumber(ctx.config, ctx.msg?.key?.participantPn || ctx.senderJid);
    if (!owner && !isAdmin(sender)) {
      await ctx.reply("Only a group admin or the bot owner can change auto-sticker settings.");
      return;
    }

    const enabled = action === "on";
    await groupModeration.setAutoSticker(ctx.jid, enabled);
    await ctx.reply(enabled
      ? "✅ Auto sticker echo ON. The bot will reply to at most one sticker every 30 seconds."
      : "🔕 Auto sticker echo OFF.");
  }
};
