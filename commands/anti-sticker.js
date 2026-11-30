import { getContextInfo, normalizeJid } from "../lib/message-utils.js";
import { isOwnerNumber } from "../lib/owner-utils.js";
import { groupModeration } from "../lib/group-moderation.js";

function admin(participant) {
  return participant?.admin === "admin" || participant?.admin === "superadmin" || participant?.isAdmin === true;
}

function participantIds(value) {
  return [value?.id, value?.jid, value?.lid, value?.pn, value?.phoneNumber].map(normalizeJid).filter(Boolean);
}

async function getGroupAccess(ctx) {
  if (!ctx.jid.endsWith("@g.us")) {
    await ctx.reply("Use this command inside a WhatsApp group.");
    return null;
  }
  let metadata;
  try {
    metadata = await ctx.sock.groupMetadata(ctx.jid);
  } catch {
    await ctx.reply("I could not read this group's admin list.");
    return null;
  }
  const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
  const senderIds = [ctx.senderJid, ctx.msg?.key?.participantPn, ctx.msg?.key?.participant].map(normalizeJid).filter(Boolean);
  const botIds = [ctx.sock.user?.id, ctx.sock.user?.lid].map(normalizeJid).filter(Boolean);
  const sender = participants.find(item => participantIds(item).some(id => senderIds.includes(id)));
  const bot = participants.find(item => participantIds(item).some(id => botIds.includes(id)));
  const owner = isOwnerNumber(ctx.config, ctx.msg?.key?.participantPn || ctx.senderJid);
  if (!owner && !admin(sender)) {
    await ctx.reply("Only a group admin or the configured bot owner can use this command.");
    return null;
  }
  return { botIsAdmin: admin(bot) };
}

export default {
  name: "antisticker",
  category: "Group",
  description: "Auto-delete non-admin stickers or remove a replied-to sticker.",
  run: async ctx => {
    const action = String(ctx.args || "").trim().toLowerCase();
    const access = await getGroupAccess(ctx);
    if (!access) return;

    if (["on", "delete", "off"].includes(action)) {
      if (action !== "off" && !access.botIsAdmin) {
        await ctx.reply("Make the bot a group admin first so it can remove stickers.");
        return;
      }
      const mode = action === "on" ? "kick" : action;
      await groupModeration.setMode(ctx.jid, "antisticker", mode);
      await ctx.reply(mode === "kick"
        ? "✅ Anti-sticker ON: non-admin stickers are deleted and the sender is removed."
        : mode === "delete"
          ? "✅ Anti-sticker DELETE: non-admin stickers are deleted; the sender stays in the group."
          : "🔕 Anti-sticker is OFF.");
      return;
    }

    if (action === "remove") {
      if (!access.botIsAdmin) {
        await ctx.reply("Make the bot a group admin first so it can delete another member's sticker.");
        return;
      }
      const quoted = getContextInfo(ctx.msg?.message);
      if (!quoted?.stanzaId || !quoted?.quotedMessage?.stickerMessage) {
        await ctx.reply("Reply to a sticker with " + ctx.config.prefix + "antisticker remove.");
        return;
      }
      await ctx.sock.sendMessage(ctx.jid, {
        delete: {
          remoteJid: ctx.jid,
          id: quoted.stanzaId,
          fromMe: false,
          ...(quoted.participant ? { participant: quoted.participant } : {})
        }
      });
      await ctx.reply("🗑️ Replied-to sticker deleted.");
      return;
    }

    await ctx.reply([
      "*ANTISTICKER*",
      "Kick for stickers: " + ctx.config.prefix + "antisticker on",
      "Delete stickers only: " + ctx.config.prefix + "antisticker delete",
      "Disable: " + ctx.config.prefix + "antisticker off",
      "Remove a replied-to sticker: " + ctx.config.prefix + "antisticker remove"
    ].join("\n"));
  }
};
