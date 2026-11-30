import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { getContextInfo, unwrapMessage } from "../lib/message-utils.js";

function findViewOnceMessage(ctx) {
  const quoted = getContextInfo(ctx.msg?.message);
  if (quoted?.quotedMessage) {
    const unwrapped = unwrapMessage(quoted.quotedMessage);
    if (unwrapped.imageMessage || unwrapped.videoMessage || unwrapped.audioMessage) return unwrapped;
  }
  const own = unwrapMessage(ctx.msg?.message);
  if (own.imageMessage || own.videoMessage || own.audioMessage) return own;
  return null;
}

function ownerOnly(ctx) {
  if (ctx.owner || ctx.sessionOwner) return true;
  return false;
}

async function recoverViewOnce(ctx, mode) {
  if (!ownerOnly(ctx)) {
    await ctx.reply("⛔ Only the configured bot owner can use " + ctx.commandName + ".");
    return;
  }

  const quotedMessage = findViewOnceMessage(ctx);
  if (!quotedMessage) {
    await ctx.reply("Reply to a view-once photo, video or audio message, then use " + ctx.config.prefix + ctx.commandName + ".");
    return;
  }

  const mediaMessage = quotedMessage.imageMessage
    ? { imageMessage: quotedMessage.imageMessage }
    : quotedMessage.videoMessage
      ? { videoMessage: quotedMessage.videoMessage }
      : { audioMessage: quotedMessage.audioMessage };

  try {
    const buffer = await downloadMediaMessage(mediaMessage, "buffer", {}, {
      reuploadRequest: ctx.sock?.updateMediaMessage,
      logger: undefined
    });

    if (quotedMessage.imageMessage) {
      await ctx.send({ image: buffer, caption: mode === "vv2" ? "✅ View-once photo recovered." : undefined });
    } else if (quotedMessage.videoMessage) {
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
