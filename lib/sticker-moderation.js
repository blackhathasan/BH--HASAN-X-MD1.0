import { isOwnerNumber } from "./owner-utils.js";
import { groupModeration } from "./group-moderation.js";
import { normalizeJid, unwrapMessage } from "./message-utils.js";

function isAdmin(participant) {
  return participant?.admin === "admin" || participant?.admin === "superadmin" || participant?.isAdmin === true;
}

function ids(participant) {
  return [participant?.id, participant?.jid, participant?.lid, participant?.pn, participant?.phoneNumber]
    .map(normalizeJid).filter(Boolean);
}

function participantJid(participant) {
  return [participant?.id, participant?.jid, participant?.pn, participant?.phoneNumber]
    .map(normalizeJid).find(Boolean) || "";
}

export async function handleGroupStickerMessage({ sock, msg, config } = {}) {
  const groupJid = String(msg?.key?.remoteJid || "");
  if (!groupJid.endsWith("@g.us") || msg?.key?.fromMe) return false;
  if (!unwrapMessage(msg.message)?.stickerMessage) return false;
  const mode = await groupModeration.getMode(groupJid, "antisticker");
  if (mode === "off") return false;

  try {
    const metadata = await sock.groupMetadata(groupJid);
    const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
    const senderIds = [msg.key.participant, msg.key.participantPn].map(normalizeJid).filter(Boolean);
    const sender = participants.find(item => ids(item).some(id => senderIds.includes(id)));
    if (isAdmin(sender) || isOwnerNumber(config || {}, msg.key.participantPn || msg.key.participant)) return false;

    const ownIds = [sock.user?.id, sock.user?.lid].map(normalizeJid).filter(Boolean);
    const bot = participants.find(item => ids(item).some(id => ownIds.includes(id)));
    if (!isAdmin(bot)) return false;

    await sock.sendMessage(groupJid, { delete: msg.key });
    if (mode === "kick") {
      // Baileys expects participant JID strings here, not the participant
      // metadata object. Passing the object can fail after the sticker delete.
      const senderJid = participantJid(sender) || normalizeJid(msg.key.participantPn || msg.key.participant);
      if (!senderJid) return true;
      await sock.groupParticipantsUpdate(groupJid, [senderJid], "remove");
    }
    return true;
  } catch (error) {
    console.warn("Anti-sticker could not remove a group sticker:", error?.message || error);
    return false;
  }
}
