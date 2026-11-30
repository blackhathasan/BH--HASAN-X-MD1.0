import { spawn } from "node:child_process";
import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { getContextInfo, normalizeJid, unwrapMessage } from "../lib/message-utils.js";

const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 3 * 1024 * 1024;
const FFMPEG_TIMEOUT_MS = 15_000;

function hasViewOnceWrapper(message) {
  let current = message;
  for (let depth = 0; current && depth < 10; depth += 1) {
    if (Object.keys(current).some(key => /viewOnceMessage/i.test(key))) return true;
    current = current.ephemeralMessage?.message ||
      current.documentWithCaptionMessage?.message ||
      current.deviceSentMessage?.message;
  }
  return false;
}

function findImageMessage(message) {
  return unwrapMessage(message)?.imageMessage || null;
}

function toNumber(value) {
  if (value && typeof value.toNumber === "function") return value.toNumber();
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function convertImageToSticker(buffer, { ffmpegPath = process.env.FFMPEG_PATH || "ffmpeg", timeoutMs = FFMPEG_TIMEOUT_MS } = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_INPUT_BYTES) {
    return Promise.reject(new Error("The image must be smaller than 8 MB."));
  }

  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(ffmpegPath, [
        "-hide_banner", "-loglevel", "error", "-nostdin",
        "-i", "pipe:0", "-frames:v", "1",
        "-vf", "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=yuva420p",
        "-vcodec", "libwebp", "-lossless", "0", "-q:v", "78", "-compression_level", "4",
        "-an", "-f", "webp", "pipe:1"
      ], { stdio: ["pipe", "pipe", "pipe"] });
    } catch {
      reject(new Error("FFmpeg could not start. Install FFmpeg and try again."));
      return;
    }

    const chunks = [];
    let outputBytes = 0;
    let stderr = "";
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("Sticker conversion timed out. Try a smaller image."));
    }, Math.max(1000, Number(timeoutMs) || FFMPEG_TIMEOUT_MS));

    child.stdout.on("data", chunk => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_OUTPUT_BYTES) {
        child.kill("SIGKILL");
        finish(new Error("The converted sticker is too large."));
        return;
      }
      chunks.push(chunk);
    });
    child.stderr.on("data", chunk => {
      if (stderr.length < 1200) stderr += chunk.toString("utf8").slice(0, 1200 - stderr.length);
    });
    child.once("error", error => {
      finish(new Error(error?.code === "ENOENT"
        ? "FFmpeg is not installed. Install FFmpeg and try again."
        : "FFmpeg could not start."));
    });
    child.once("close", code => {
      if (settled) return;
      const output = Buffer.concat(chunks);
      if (code !== 0 || !output.length) {
        finish(new Error("Could not convert that image to a sticker." + (stderr.trim() ? " " + stderr.trim().slice(0, 180) : "")));
        return;
      }
      finish(null, output);
    });
    child.stdin.once("error", () => {});
    child.stdin.end(buffer);
  });
}

async function getSource(ctx) {
  const currentMessage = ctx.msg?.message;
  if (hasViewOnceWrapper(currentMessage)) {
    throw new Error("View-once images are not supported. Use a regular image you can save.");
  }
  if (findImageMessage(currentMessage)) {
    return { wrapped: ctx.msg, image: findImageMessage(currentMessage) };
  }

  const info = getContextInfo(currentMessage);
  if (!info?.stanzaId || !info?.quotedMessage) {
    throw new Error("Send an image with the .sticker caption, or reply to a regular image with .sticker.");
  }
  if (hasViewOnceWrapper(info.quotedMessage)) {
    throw new Error("View-once images are not supported. Use a regular image you can save.");
  }
  const image = findImageMessage(info.quotedMessage);
  if (!image) throw new Error("Reply to a regular image (not a video, document or sticker) with .sticker.");

  const participant = normalizeJid(info.participant || "");
  const selfIds = [ctx.sock?.user?.id, ctx.sock?.user?.lid].map(normalizeJid).filter(Boolean);
  const key = {
    remoteJid: String(ctx.jid || ctx.msg?.key?.remoteJid || ""),
    id: String(info.stanzaId),
    fromMe: Boolean(participant && selfIds.includes(participant)),
    ...(participant ? { participant } : {})
  };
  return {
    wrapped: { key, message: info.quotedMessage, messageTimestamp: ctx.msg?.messageTimestamp },
    image
  };
}

export default {
  name: "sticker",
  aliases: ["s"],
  category: "Media & Tools",
  description: "Convert a regular image into a WhatsApp sticker.",
  run: async ctx => {
    const { wrapped, image } = await getSource(ctx);
    const declaredSize = toNumber(image.fileLength);
    if (declaredSize > MAX_INPUT_BYTES) throw new Error("The image must be smaller than 8 MB.");
    let buffer;
    try {
      buffer = await downloadMediaMessage(wrapped, "buffer", {}, {
        reuploadRequest: ctx.sock.updateMediaMessage
      });
    } catch {
      throw new Error("Could not download the image. Try again in a moment.");
    }
    const sticker = await convertImageToSticker(buffer);
    await ctx.reply({ sticker });
  }
};
