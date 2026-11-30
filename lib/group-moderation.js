import path from "node:path";
import { createJsonStateStore } from "./state-store.js";
import { isOwnerNumber } from "./owner-utils.js";
import { getContextInfo, messageText, normalizeJid, numberFromJid } from "./message-utils.js";

const dataDirectory = path.resolve(process.env.FEI_DATA_DIR || "./data");
export function createGroupModerationStore({ filePath = path.join(dataDirectory, "group-moderation.json") } = {}) {
  const store = createJsonStateStore({
    filePath,
    defaults: { groups: {}, warnings: {} }
  });

  async function getSettings(groupJid) {
    const state = await store.load();
    const local = state.groups?.[String(groupJid)] || {};
    return {
      antilink: local.antilink === true,
      warnlinks: local.warnlinks === true,
      autoSticker: local.autoSticker === true
    };
  }

  async function getAutoSticker(groupJid) {
    const state = await store.load();
    return state.groups?.[String(groupJid || "")]?.autoSticker === true;
  }

  async function getBlockedWords(groupJid) {
    const state = await store.load();
    const words = state.groups?.[String(groupJid || "")]?.blockedWords;
    return Array.isArray(words)
      ? words.map(value => String(value).trim().toLocaleLowerCase()).filter(Boolean).slice(0, 50)
      : [];
  }

  async function setBlockedWords(groupJid, words) {
    const jid = String(groupJid || "");
    if (!jid.endsWith("@g.us")) throw new Error("A WhatsApp group JID is required.");
    if (!Array.isArray(words) || words.length > 50 || words.some(word =>
      typeof word !== "string" || !word.trim() || [...word].length > 60 || /[\u0000-\u001f]/.test(word)
    )) throw new Error("Provide up to 50 words or phrases, each no longer than 60 characters.");
    const normalized = [...new Set(words.map(word => word.trim().normalize("NFKC").toLocaleLowerCase()))];
    await store.update(state => {
      state.groups ||= {};
      state.groups[jid] ||= {};
      state.groups[jid].blockedWords = normalized;
    });
    return normalized;
  }

  async function setAutoSticker(groupJid, enabled) {
    const jid = String(groupJid || "");
    if (!jid.endsWith("@g.us")) throw new Error("A WhatsApp group JID is required.");
    await store.update(state => {
      state.groups ||= {};
      state.groups[jid] ||= {};
      state.groups[jid].autoSticker = Boolean(enabled);
    });
    return Boolean(enabled);
  }

  async function setSetting(groupJid, key, enabled) {
    if (!["antilink", "warnlinks"].includes(key)) throw new Error("Unsupported group moderation setting.");
    const jid = String(groupJid || "");
    if (!jid.endsWith("@g.us")) throw new Error("A WhatsApp group JID is required.");
    await store.update(state => {
      state.groups ||= {};
      state.groups[jid] ||= {};
      state.groups[jid][key] = Boolean(enabled);
    });
    return getSettings(jid);
  }

  async function getMode(groupJid, feature) {
    const jid = String(groupJid || "");
    if (!jid.endsWith("@g.us")) return "off";
    const state = await store.load();
    const value = state.groups?.[jid]?.modes?.[feature];
    if (["off", "delete", "kick"].includes(value)) return value;
    if (feature === "antilink" && state.groups?.[jid]?.antilink === true) return "delete";
    return "off";
  }

  async function setMode(groupJid, feature, mode) {
    const jid = String(groupJid || "");
    if (!jid.endsWith("@g.us")) throw new Error("A WhatsApp group JID is required.");
    if (!["antilink", "antispam", "antimention", "antisticker", "antiemoji", "antibadword"].includes(feature)) {
      throw new Error("Unsupported anti-moderation feature.");
    }
    if (!["off", "delete", "kick"].includes(mode)) throw new Error("Mode must be off, delete or kick.");
    await store.update(state => {
      state.groups ||= {};
      state.groups[jid] ||= {};
      state.groups[jid].modes ||= {};
      state.groups[jid].modes[feature] = mode;
      if (feature === "antilink") state.groups[jid].antilink = mode !== "off";
    });
    return mode;
  }

  async function addWarning(groupJid, userJid) {
    const group = String(groupJid || "");
    const user = normalizeJid(userJid);
    if (!group.endsWith("@g.us") || !user) throw new Error("A valid group and member JID are required.");
    return store.update(state => {
      state.warnings ||= {};
      state.warnings[group] ||= {};
      const previous = state.warnings[group][user] || {};
      const count = Math.min(100, Math.max(0, Number(previous.count) || 0) + 1);
      state.warnings[group][user] = { count, updatedAt: Date.now() };
      return count;
    });
  }

  async function listWarnings(groupJid) {
    const state = await store.load();
    return Object.entries(state.warnings?.[String(groupJid)] || {})
      .map(([jid, value]) => ({ jid, count: Math.max(0, Number(value?.count) || 0), updatedAt: Number(value?.updatedAt) || 0 }))
      .filter(item => item.count > 0)
      .sort((a, b) => b.count - a.count || b.updatedAt - a.updatedAt);
  }

  return {
    getSettings, setSetting, getMode, setMode, getAutoSticker, setAutoSticker,
    getBlockedWords, setBlockedWords, addWarning, listWarnings, flush: () => store.flush()
  };
}

const moderationStore = createGroupModerationStore();

function participantJids(participant) {
  return [
    participant?.id,
    participant?.jid,
    participant?.lid,
    participant?.phoneNumber,
    participant?.pn,
    participant?.phoneNumberJid
  ].map(normalizeJid).filter(Boolean);
}

function isAdmin(participant) {
  return Boolean(participant && (
    participant.admin === "admin" ||
    participant.admin === "superadmin" ||
    participant.isAdmin
  ));
}

function containsLink(text) {
  return /(?:chat\.whatsapp\.com\/[a-z0-9_-]+|https?:\/\/\S+|www\.\S+)/i.test(String(text || ""));
}

const recentSpam = new Map();

function isRepeatedSpam(groupJid, sender, text, now = Date.now()) {
  const key = groupJid + ":" + sender;
  const value = text.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 300);
  const entries = (recentSpam.get(key) || []).filter(item => now - item.at <= 10000).slice(-19);
  entries.push({ value, at: now });
  recentSpam.set(key, entries);
  if (recentSpam.size > 2000) recentSpam.delete(recentSpam.keys().next().value);
  return entries.filter(item => item.value === value).length >= 3;
}

function antiFeatureMatches(feature, msg, text, prefix, blockedWords = []) {
  if (!text || (prefix && text.startsWith(prefix))) return false;
  if (feature === "antispam") return isRepeatedSpam(
    String(msg.key.remoteJid || ""),
    normalizeJid(msg.key.participantPn || msg.key.participant || ""),
    text
  );
  if (feature === "antimention") return (getContextInfo(msg.message)?.mentionedJid || []).length >= 5;
  if (feature === "antiemoji") return [...text.matchAll(/\p{Extended_Pictographic}/gu)].length >= 8;
  if (feature === "antibadword") {
    const normalizedText = text.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ");
    return blockedWords.some(word => {
      const escaped = word.normalize("NFKC").toLocaleLowerCase()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\s+/g, "\\s+");
      return new RegExp("(?:^|[^\\p{L}\\p{N}_])" + escaped + "(?=$|[^\\p{L}\\p{N}_])", "iu")
        .test(normalizedText);
    });
  }
  return false;
}

export async function handleGroupAntiFeatureMessage({ sock, msg, config, moderation = moderationStore } = {}) {
  const jid = String(msg?.key?.remoteJid || "");
  if (!jid.endsWith("@g.us") || msg?.key?.fromMe) return false;
  const text = messageText(msg.message);
  const modes = ["antispam", "antimention", "antiemoji", "antibadword"];
  let matched = null;
  for (const feature of modes) {
    const mode = await moderation.getMode(jid, feature);
    if (mode === "off") continue;
    const words = feature === "antibadword" && typeof moderation.getBlockedWords === "function"
      ? await moderation.getBlockedWords(jid)
      : [];
    if (antiFeatureMatches(feature, msg, text, String(config?.prefix || "."), words)) {
      matched = { feature, mode };
      break;
    }
  }
  if (!matched) return false;

  try {
    const metadata = await sock.groupMetadata(jid);
    const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
    const sender = normalizeJid(msg.key.participantPn || msg.key.participant || "");
    if (!sender) return false;
    const senderIds = new Set([sender, msg.key.participant, msg.key.participantPn].map(normalizeJid).filter(Boolean));
    const senderEntry = participants.find(item => participantJids(item).some(id => senderIds.has(id)));
    if (isAdmin(senderEntry) || isOwnerNumber(config || {}, sender)) return false;
    const ownIds = new Set([sock.user?.id, sock.user?.lid].map(normalizeJid).filter(Boolean));
    const botEntry = participants.find(item => participantJids(item).some(id => ownIds.has(id)));
    if (!isAdmin(botEntry)) return false;

    await sock.sendMessage(jid, { delete: msg.key });
    let action = "The message was deleted.";
    if (matched.mode === "kick") {
      await sock.groupParticipantsUpdate(jid, [sender], "remove");
      action += " The member was removed.";
    }
    const label = matched.feature === "antispam" ? "repeated spam" :
      matched.feature === "antimention" ? "excessive mentions" : "emoji flood";
    const violation = matched.feature === "antibadword" ? "a blocked word or phrase" : label;
    await sock.sendMessage(jid, {
      text: "🛡️ @" + numberFromJid(sender) + ": " + violation + ". " + action,
      mentions: [sender]
    }).catch(() => {});
    return true;
  } catch (error) {
    console.warn("Group anti-feature action failed:", error?.message || error);
    return false;
  }
}

export async function handleGroupLinkMessage({ sock, msg, text, config, moderation = moderationStore } = {}) {
  const jid = String(msg?.key?.remoteJid || "");
  if (!jid.endsWith("@g.us") || msg?.key?.fromMe || !containsLink(text)) return false;

  const settings = await moderation.getSettings(jid);
  const mode = typeof moderation.getMode === "function"
    ? await moderation.getMode(jid, "antilink")
    : (settings.antilink ? "delete" : "off");
  if (mode === "off" && !settings.warnlinks) return false;

  let metadata;
  try {
    metadata = await sock.groupMetadata(jid);
  } catch (error) {
    console.warn("Could not load group metadata for link moderation:", error?.message || error);
    return false;
  }

  const sender = normalizeJid(msg.key.participantPn || msg.key.participant || "");
  if (!sender) return false;
  const senderNumber = numberFromJid(msg.key.participantPn || sender);
  const senderIds = new Set([
    msg.key.participant,
    msg.key.participantPn,
    sender
  ].map(normalizeJid).filter(Boolean));
  const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
  const senderEntry = participants.find(item =>
    participantJids(item).some(candidate => senderIds.has(candidate))
  );

  if (isAdmin(senderEntry) || isOwnerNumber(config || {}, senderNumber) || isOwnerNumber(config || {}, sender)) {
    return false;
  }

  const selfIds = new Set([sock.user?.id, sock.user?.lid].map(normalizeJid).filter(Boolean));
  const botEntry = participants.find(item =>
    participantJids(item).some(candidate => selfIds.has(candidate))
  );

  let deleted = false;
  try {
    await sock.sendMessage(jid, { delete: msg.key });
    deleted = true;
  } catch (error) {
    console.warn("Could not delete a prohibited group link:", error?.message || error);
  }

  if (mode === "kick") {
    let removal = "";
    if (isAdmin(botEntry)) {
      try {
        await sock.groupParticipantsUpdate(jid, [sender], "remove");
        removal = " Member removed.";
      } catch (error) {
        removal = " Could not remove member: " + String(error?.message || error).slice(0, 120);
      }
    } else {
      removal = " Bot needs group admin permission to remove members.";
    }
    await sock.sendMessage(jid, {
      text: "🔗 @" + senderNumber + ", links are not allowed here." +
        (deleted ? " Link deleted." : " Link could not be deleted.") + removal,
      mentions: [sender]
    }).catch(() => {});
    return true;
  }

  if (!settings.warnlinks) {
    if (deleted) {
      await sock.sendMessage(jid, {
        text: "🔗 @" + senderNumber + ", links are disabled in this group.",
        mentions: [sender]
      }).catch(() => {});
    }
    return true;
  }

  const count = await moderation.addWarning(jid, sender);
  let removal = "";
  if (count === 3) {
    if (!isAdmin(botEntry)) {
      removal = " BLACK HAT HASAN is not a group admin, so removal was not attempted.";
    } else {
      try {
        await sock.groupParticipantsUpdate(jid, [sender], "remove");
        removal = " The third-warning removal request was sent.";
      } catch (error) {
        removal = " Removal failed: " + String(error?.message || error).slice(0, 120);
      }
    }
  }

  let notice = "🔗 @" + senderNumber + ", links are not allowed in this group. Warning: *" + count + "/3*.";
  if (!deleted) notice += " I could not delete the link; please check BLACK HAT HASAN's admin permissions.";
  if (count === 3) notice += "\n⛔ Third warning reached." + removal;
  else if (count > 3) notice += "\n⚠️ The three-warning threshold has already been reached.";
  else notice += "\nOne more violation at warning 3 may result in a removal request.";
  await sock.sendMessage(jid, { text: notice, mentions: [sender] }).catch(() => {});
  return true;
}

export const groupModeration = moderationStore;
