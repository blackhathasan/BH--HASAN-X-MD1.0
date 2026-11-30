import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { unwrapMessage } from "../lib/message-utils.js";

function findViewOnceMessage(ctx) {
  const root = ctx.msg?.message;
  if (!root || typeof root !== "object") return null;

  let direct = unwrapMessage(root);
  if (direct.imageMessage || direct.videoMessage || direct.audioMessage) return direct;

  const visit = (value, depth = 0) => {
    if (!value || typeof value !== "object" || depth > 8) return null;
    const unwrapped = unwrapMessage(value);
    if (unwrapped.imageMessage || unwrapped.videoMessage || unwrapped.audioMessage) return unwrapped;

    for (const key of [
      "extendedTextMessage", "imageMessage", "videoMessage", "audioMessage",
      "documentMessage", "buttonsResponseMessage", "listResponseMessage",
      "templateButtonReplyMessage"
    ]) {
      const quoted = unwrapped[key]?.contextInfo?.quotedMessage;
      if (quoted) {
        const media = unwrapMessage(quoted);
        if (media.imageMessage || media.videoMessage || media.audioMessage) return media;
      }
    }

    for (const child of Object.values(value)) {
      const found = visit(child, depth + 1);
      if (found) return found;
    }
    return null;
  };

  return visit(root);
}

function mediaPayload(message) {
  if (message.imageMessage) return { imageMessage: message.imageMessage };
  if (message.videoMessage) return { videoMessage: message.videoMessage };
  if (message.audioMessage) return { audioMessage: message.audioMessage };
  return null;
}

async function recoverViewOnce(ctx, mode) {
  if (!ctx.owner && !ctx.sessionOwner) {
    await ctx.reply("⛔ Only the configured bot owner can use " + ctx.commandName + ".");
    return;
  }

  const media = findViewOnceMessage(ctx);
  if (!media) {
    await ctx.reply("Reply to a view-once photo, video or audio message, then use " + ctx.config.prefix + ctx.commandName + ".");
    return;
  }

  const payload = mediaPayload(media);
  if (!payload) {
    await ctx.reply("That replied message does not contain supported view-once media.");
    return;
  }

  try {
    const buffer = await downloadMediaMessage(payload, "buffer", {}, {
      reuploadRequest: ctx.sock?.updateMediaMessage,
      logger: undefined
    });

    if (media.imageMessage) {
      await ctx.send({ image: buffer, caption: mode === "vv2" ? "✅ View-once photo recovered." : undefined });
    } else if (media.videoMessage) {
      await ctx.send({ video: buffer, caption: mode === "vv2" ? "✅ View-once video recovered." : undefined });
    } else {
      await ctx.send({ audio: buffer, mimetype: "audio/mpeg", ptt: false });
    }
  } catch (error) {
    await ctx.reply("⚠️ Could not recover this media: " + String(error?.message || "unsupported or expired media").slice(0, 180));
  }
}

export default [
  {
    name: "privacy",
    category: "Chat & Privacy",
    description: "Explain the privacy safeguards in this public BLACK HAT HASAN build.",
    run: async ctx => {
      await ctx.reply([
        "🔒 *BLACK HAT HASAN PRIVACY*",
        "",
        "• This public build does not collect group-chat history or produce member activity rankings.",
        "• Anti-delete only caches temporary non-view-once messages.",
        "• Welcome and goodbye greetings are owner-controlled.",
        "• .vv and .vv2 recover replied view-once media for the configured owner only.",
        "• Owner number: +" + String(ctx.config.ownerNumber || "8801310471603").replace(/\D/g, "")
      ].join("\n"));
    }
  },
  {
    name: "vv",
    aliases: ["viewonce"],
    category: "Chat & Privacy",
    description: "Recover replied view-once photo, video or audio media for the owner.",
    run: async ctx => recoverViewOnce(ctx, "vv")
  },
  {
    name: "vv2",
    aliases: ["viewonce2"],
    category: "Chat & Privacy",
    description: "Recover replied view-once media and send a media result with a caption.",
    run: async ctx => recoverViewOnce(ctx, "vv2")
  }
];
