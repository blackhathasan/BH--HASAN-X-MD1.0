import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { getContextInfo, normalizeJid, unwrapMessage } from "../lib/message-utils.js";

const MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024;

function toNumber(value) {
  if (value && typeof value.toNumber === "function") return value.toNumber();
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function hasViewOnce(message) {
  let current = message;
  for (let depth = 0; current && depth < 8; depth += 1) {
    if (Object.keys(current).some(key => /viewOnceMessage/i.test(key))) return true;
    current = current.ephemeralMessage?.message || current.documentWithCaptionMessage?.message;
  }
  return false;
}

function isImageBuffer(buffer) {
  return buffer.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ||
    (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
    (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP");
}

async function getImageSource(ctx) {
  const message = ctx.msg?.message;
  if (hasViewOnce(message)) throw new Error("View-once images are not accepted.");
  const current = unwrapMessage(message);
  if (current?.imageMessage) return { wrapped: ctx.msg, image: current.imageMessage };

  const info = getContextInfo(message);
  if (!info?.stanzaId || !info?.quotedMessage || hasViewOnce(info.quotedMessage)) {
    throw new Error("Send a regular image with .setpp as its caption, or reply to a regular image with .setpp.");
  }
  const image = unwrapMessage(info.quotedMessage)?.imageMessage;
  if (!image) throw new Error("Reply to a regular image to change the bot profile picture.");
  const participant = normalizeJid(info.participant || "");
  const selfIds = [ctx.sock?.user?.id, ctx.sock?.user?.lid].map(normalizeJid).filter(Boolean);
  const key = {
    remoteJid: String(ctx.jid || ctx.msg?.key?.remoteJid || ""),
    id: String(info.stanzaId),
    fromMe: Boolean(participant && selfIds.includes(participant)),
    ...(participant ? { participant } : {})
  };
  return { wrapped: { key, message: info.quotedMessage }, image };
}

export default [
  {
    name: "settings",
    aliases: ["botsettings"],
    category: "Owner",
    description: "Show safe bot settings such as its name, prefix, mode and command count.",
    run: async ctx => {
      if (!ctx.owner) {
        await ctx.reply("⛔ Only the configured bot owner can view these settings.");
        return;
      }
      const commands = (ctx.commands || []).filter(command => !command.hidden);
      await ctx.reply([
        "⚙️ *BLACK HAT HASAN SETTINGS*",
        "Name: " + ctx.config.name,
        "Owner: " + ctx.config.ownerName,
        "Prefix: " + ctx.config.prefix,
        "Mode: " + String(ctx.mode || ctx.config.defaultMode || "public").toUpperCase(),
        "Version: " + ctx.config.version,
        "Commands: " + commands.length
      ].join("\n"));
    }
  },
  {
    name: "setpp",
    aliases: ["setbotpp"],
    category: "Owner",
    description: "Set the bot account profile picture from a regular image.",
    run: async ctx => {
      if (!ctx.owner) {
        await ctx.reply("⛔ Only the configured bot owner can change the bot profile picture.");
        return;
      }
      if (typeof ctx.sock.updateProfilePicture !== "function") {
        await ctx.reply("This WhatsApp connection does not support profile picture updates.");
        return;
      }

      const { wrapped, image } = await getImageSource(ctx);
      const declaredSize = toNumber(image.fileLength);
      if (declaredSize > MAX_PROFILE_IMAGE_BYTES) throw new Error("The image must be smaller than 5 MB.");
      const mimetype = String(image.mimetype || "").toLowerCase();
      if (!/^image\/(png|jpeg|webp)$/.test(mimetype)) {
        throw new Error("Use a PNG, JPEG or WebP image.");
      }

      let buffer;
      try {
        buffer = await downloadMediaMessage(wrapped, "buffer", {}, {
          reuploadRequest: ctx.sock.updateMediaMessage
        });
      } catch {
        throw new Error("Could not download the image. Try again in a moment.");
      }
      if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_PROFILE_IMAGE_BYTES || !isImageBuffer(buffer)) {
        throw new Error("The downloaded file is not a supported image or is too large.");
      }
      const self = normalizeJid(ctx.sock.user?.id || ctx.sock.user?.lid);
      if (!self) throw new Error("Could not determine the bot account JID.");
      await ctx.sock.updateProfilePicture(self, buffer);
      await ctx.reply("✅ BLACK HAT HASAN profile picture updated.");
    }
  }
];
