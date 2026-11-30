import { normalizeJid } from "../lib/message-utils.js";
import { isOwnerNumber } from "../lib/owner-utils.js";
import { groupModeration } from "../lib/group-moderation.js";

function isAdmin(participant) {
  return participant?.admin === "admin" || participant?.admin === "superadmin" || participant?.isAdmin === true;
}

function participantIds(participant) {
  return [participant?.id, participant?.jid, participant?.lid, participant?.pn, participant?.phoneNumber]
    .map(normalizeJid).filter(Boolean);
}

async function requireGroupAdmin(ctx, requireBotAdmin = false) {
  if (!String(ctx.jid || "").endsWith("@g.us")) {
    await ctx.reply("Use this anti command inside a WhatsApp group.");
    return null;
  }
  let metadata;
  try {
    metadata = await ctx.sock.groupMetadata(ctx.jid);
  } catch {
    await ctx.reply("Could not load this group's admin list.");
    return null;
  }
  const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
  const senderIds = [ctx.senderJid, ctx.msg?.key?.participantPn, ctx.msg?.key?.participant]
    .map(normalizeJid).filter(Boolean);
  const botIds = [ctx.sock.user?.id, ctx.sock.user?.lid].map(normalizeJid).filter(Boolean);
  const sender = participants.find(item => participantIds(item).some(id => senderIds.includes(id)));
  const bot = participants.find(item => participantIds(item).some(id => botIds.includes(id)));
  if (!isOwnerNumber(ctx.config, ctx.msg?.key?.participantPn || ctx.senderJid) && !isAdmin(sender)) {
    await ctx.reply("Only a group admin or the configured bot owner can change this setting.");
    return null;
  }
  const botIsAdmin = isAdmin(bot);
  if (requireBotAdmin && !botIsAdmin) {
    await ctx.reply("Make the bot a group admin first so it can delete messages and remove members.");
    return null;
  }
  return { metadata, botIsAdmin };
}

async function runAntiMode(ctx, feature, title, detail, actionOverride) {
  const action = actionOverride || String(ctx.args || "").trim().toLowerCase();
  const group = await requireGroupAdmin(ctx, action === "on" || action === "delete");
  if (!group) return;
  if (!["on", "delete", "off"].includes(action)) {
    const current = await groupModeration.getMode(ctx.jid, feature);
    await ctx.reply("🛡️ *" + title.toUpperCase() + "*\nMode: " + current.toUpperCase() +
      "\n" + ctx.config.prefix + feature + " on — delete the message and remove its sender" +
      "\n" + ctx.config.prefix + feature + " delete — delete the message only" +
      "\n" + ctx.config.prefix + feature + " off — disable");
    return;
  }

  const mode = action === "on" ? "kick" : action;
  await groupModeration.setMode(ctx.jid, feature, mode);
  await ctx.reply(mode === "kick"
    ? "✅ " + title + " ON: " + detail + " The message is deleted and the sender is removed."
    : mode === "delete"
      ? "✅ " + title + " DELETE: " + detail + " The message is deleted; the sender stays."
      : "🔕 " + title + " is OFF.");
}

async function runAntiBadword(ctx) {
  const raw = String(ctx.args || "").trim();
  const match = raw.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  const action = String(match?.[1] || "").toLowerCase();
  const value = String(match?.[2] || "").trim().replace(/^(["'])(.*)\1$/s, "$2");

  if (["on", "delete", "off"].includes(action)) {
    await runAntiMode(ctx, "antibadword", "Anti-badword", "Messages containing a configured word or phrase are blocked.", action);
    return;
  }

  const group = await requireGroupAdmin(ctx, false);
  if (!group) return;
  const prefix = ctx.config.prefix;
  if (!action || action === "list" || action === "status") {
    const words = await groupModeration.getBlockedWords(ctx.jid);
    const mode = await groupModeration.getMode(ctx.jid, "antibadword");
    await ctx.reply([
      "🛡️ *ANTIBADWORD*",
      "Mode: " + (mode === "kick" ? "ON (delete + kick)" : mode.toUpperCase()),
      "Blocked words: " + (words.length ? words.join(", ") : "none"),
      "Add: " + prefix + "antibadword add <word or phrase>",
      "Remove: " + prefix + "antibadword remove <word or phrase>",
      "Enable kick: " + prefix + "antibadword on",
      "Delete only: " + prefix + "antibadword delete",
      "Disable: " + prefix + "antibadword off"
    ].join("\n"));
    return;
  }

  if (!["add", "remove"].includes(action) || !value || [...value].length > 60 || /[\u0000-\u001f]/.test(value)) {
    await ctx.reply("Usage: " + prefix + "antibadword add/remove <word or phrase>");
    return;
  }

  const words = await groupModeration.getBlockedWords(ctx.jid);
  const normalized = value.normalize("NFKC").toLocaleLowerCase();
  if (action === "add") {
    if (words.includes(normalized)) {
      await ctx.reply("That word or phrase is already blocked.");
      return;
    }
    if (words.length >= 50) {
      await ctx.reply("This group already has the maximum of 50 blocked words or phrases.");
      return;
    }
    await groupModeration.setBlockedWords(ctx.jid, [...words, normalized]);
    await ctx.reply("✅ Added to this group's blocked word list.");
    return;
  }

  if (!words.includes(normalized)) {
    await ctx.reply("That word or phrase is not on the blocked list.");
    return;
  }
  await groupModeration.setBlockedWords(ctx.jid, words.filter(word => word !== normalized));
  await ctx.reply("✅ Removed from this group's blocked word list.");
}

export default [
  {
    name: "antispam",
    category: "Group",
    description: "Delete repeated spam, or remove the sender.",
    run: ctx => runAntiMode(ctx, "antispam", "Anti-spam", "Three identical messages within 10 seconds count as spam.")
  },
  {
    name: "antimention",
    aliases: ["antitag"],
    category: "Group",
    description: "Delete messages that mention five or more members, or remove the sender.",
    run: ctx => runAntiMode(ctx, "antimention", "Anti-mention", "Messages mentioning five or more members are blocked.")
  },
  {
    name: "antiemoji",
    category: "Group",
    description: "Delete emoji floods, or remove the sender.",
    run: ctx => runAntiMode(ctx, "antiemoji", "Anti-emoji", "Messages with eight or more emoji are blocked.")
  },
  {
    name: "antibadword",
    aliases: ["antibadwords"],
    category: "Group",
    description: "Manage blocked words and delete matching group messages, with optional member removal.",
    run: runAntiBadword
  }
];
