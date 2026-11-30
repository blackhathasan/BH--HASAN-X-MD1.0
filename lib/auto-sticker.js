import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { groupModeration } from "./group-moderation.js";
import { unwrapMessage } from "./message-utils.js";

const MAX_STICKER_BYTES = 4 * 1024 * 1024;
const GROUP_COOLDOWN_MS = 30_000;
const lastResponseByGroup = new Map();

export async function handleAutoSticker({ sock, msg } = {}) {
  const groupJid = String(msg?.key?.remoteJid || "");
  if (!groupJid.endsWith("@g.us") || msg?.key?.fromMe) return false;
  const sticker = unwrapMessage(msg?.message)?.stickerMessage;
  if (!sticker) return false;

  let enabled = false;
  try {
    enabled = await groupModeration.getAutoSticker(groupJid);
  } catch (error) {
    console.warn("Could not load auto-sticker settings:", error?.message || error);
    return false;
  }
  if (!enabled) return false;

  const now = Date.now();
  const lastResponse = lastResponseByGroup.get(groupJid) || 0;
  if (now - lastResponse < GROUP_COOLDOWN_MS) return true;
  const size = sticker.fileLength && typeof sticker.fileLength.toNumber === "function"
    ? sticker.fileLength.toNumber()
    : Number(sticker.fileLength || 0);
  if (size > MAX_STICKER_BYTES) return true;

  try {
    const buffer = await downloadMediaMessage(
      msg,
      "buffer",
      {},
      { reuploadRequest: sock.updateMediaMessage }
    );
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_STICKER_BYTES) return true;
    await sock.sendMessage(groupJid, { sticker: buffer }, { quoted: msg });
    lastResponseByGroup.set(groupJid, now);
    if (lastResponseByGroup.size > 1000) {
      const oldestGroup = lastResponseByGroup.keys().next().value;
      lastResponseByGroup.delete(oldestGroup);
    }
    return true;
  } catch (error) {
    console.warn("Auto-sticker response failed:", error?.message || error);
    return false;
  }
}
