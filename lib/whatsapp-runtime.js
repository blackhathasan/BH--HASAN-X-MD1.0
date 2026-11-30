import path from "node:path";
import { EventEmitter } from "node:events";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestWaWebVersion,
  useMultiFileAuthState
} from "@whiskeysockets/baileys";
import pino from "pino";

import { resolveCommandInput } from "../handlers/command-loader.js";
import { getMessageSender, messageText, numberFromJid } from "./message-utils.js";
import { isOwnerNumber } from "./owner-utils.js";
import { buildMenu } from "./menu.js";
import { getGroupGreetingSettings } from "./group-greetings.js";
import { getBotMode } from "./bot-mode.js";
import { handleGroupAntiFeatureMessage, handleGroupLinkMessage } from "./group-moderation.js";
import { getStatusAutomationSettings, processIncomingStatus } from "./status-automation.js";
import { createAntiDeleteRuntime } from "./anti-delete.js";
import { handleGroupStickerMessage } from "./sticker-moderation.js";
import { handleAutoSticker } from "./auto-sticker.js";
import { handleWordRelayMessage } from "./word-relay.js";
import { handleAntiCallEvents } from "./anti-call.js";

const MAX_PROCESSED_IDS = 2000;
const VERSION_LOOKUP_TIMEOUT_MS = 8000;
const COMMAND_REACTIONS = Object.freeze({
  menu: "📜", help: "📜", ping: "🏓", alive: "💚", runtime: "⏱️",
  ai: "🤖", ai2: "🤖", chatgpt: "🤖", gemini: "🤖",
  play: "🎵", song: "🎵", audio: "🎧", sticker: "🧩", antisticker: "🛡️",
  pair: "🔗", mode: "⚙️", vv: "👁️", vv2: "👁️", download: "📥"
});

function commandReaction(definition, commandName) {
  const canonicalName = String(definition?.name || commandName || "").toLowerCase();
  if (COMMAND_REACTIONS[commandName]) return COMMAND_REACTIONS[commandName];
  if (COMMAND_REACTIONS[canonicalName]) return COMMAND_REACTIONS[canonicalName];
  const category = String(definition?.category || "").toLowerCase();
  if (category.includes("owner")) return "👑";
  if (category.includes("group")) return "🛡️";
  if (category.includes("ai")) return "🤖";
  if (category.includes("download")) return "📥";
  if (category.includes("search")) return "🔎";
  if (category.includes("anime")) return "🍥";
  if (category.includes("audio")) return "🎧";
  if (category.includes("text")) return "✨";
  return "⚡";
}
const QR_READY_TIMEOUT_MS = 25000;

function isPaired(creds) {
  return Boolean(creds && (creds.registered || creds.account));
}

function statusCodeFrom(error) {
  return Number(error?.output?.statusCode || error?.data?.statusCode || error?.statusCode || 0);
}

function createDeferred() {
  let resolve;
  const promise = new Promise(done => {
    resolve = done;
  });
  return { promise, resolve };
}

export function createWhatsAppRuntime({
  config,
  theme,
  commands = [],
  lookup = new Map(),
  sessionDirectory: requestedSessionDirectory,
  sessionId = "primary",
  sessionManager = null,
  socketFactory = makeWASocket
} = {}) {
  if (!config) throw new TypeError("Bot configuration is required.");

  const events = new EventEmitter();
  const sessionDirectory = path.resolve(String(
    requestedSessionDirectory || config.sessionDirectory || "./auth_info_baileys"
  ));
  const logger = pino({ level: config.logLevel || process.env.LOG_LEVEL || "info" });
  const processedIds = new Set();
  const antiDelete = createAntiDeleteRuntime();

  let authState = null;
  let saveCreds = null;
  let socket = null;
  let status = "idle";
  let connected = false;
  let stopped = false;
  let startPromise = null;
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  let lastError = "";
  let qrSeen = false;
  const qrReady = createDeferred();
  const messageQueues = new Map();

  function getStatus() {
    const self = socket?.user?.id || socket?.user?.lid || authState?.creds?.me?.id || "";
    return {
      id: String(sessionId),
      status,
      paired: isPaired(authState?.creds),
      connected,
      phoneNumber: numberFromJid(self),
      reconnectAttempts,
      lastError
    };
  }

  function rememberProcessed(id) {
    if (!id) return false;
    if (processedIds.has(id)) return true;
    processedIds.add(id);
    if (processedIds.size > MAX_PROCESSED_IDS) {
      const oldest = processedIds.values().next().value;
      processedIds.delete(oldest);
    }
    return false;
  }

  function scheduleReconnect(error) {
    if (stopped || reconnectTimer) return;
    lastError = String(error?.message || error || "Connection closed");
    connected = false;
    status = "reconnecting";
    const delayMs = Math.min(30000, 1000 * (2 ** Math.min(reconnectAttempts, 5)));
    reconnectAttempts += 1;
    events.emit("reconnecting", { delayMs, attempts: reconnectAttempts, error: lastError });
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect().catch(connectError => {
        lastError = String(connectError?.message || connectError);
        events.emit("runtimeError", connectError);
        scheduleReconnect(connectError);
      });
    }, delayMs);
  }

  async function dispatchMessage(msg, activeSocket) {
    const dispatchStartedAt = Date.now();
    if (!msg?.message || !msg?.key?.remoteJid) return;
    const jid = String(msg.key.remoteJid);
    if (jid === "status@broadcast") {
      try {
        const settings = await getStatusAutomationSettings();
        await processIncomingStatus({ sock: activeSocket, msg, settings });
      } catch (error) {
        logger.warn({ err: error }, "Incoming status automation failed");
      }
      return;
    }
    if (jid === "newsletter") return;
    const messageId = String(msg.key.id || "");
    if (messageId && rememberProcessed(jid + ":" + messageId)) return;

    await antiDelete.cacheIncomingMessage(activeSocket, msg);

    try {
      if (await handleGroupStickerMessage({ sock: activeSocket, msg, config })) return;
    } catch (error) {
      logger.warn({ err: error, group: jid }, "Group sticker moderation failed");
    }

    try {
      if (await handleAutoSticker({ sock: activeSocket, msg })) return;
    } catch (error) {
      logger.warn({ err: error, group: jid }, "Automatic sticker response failed");
    }

    try {
      if (await handleGroupAntiFeatureMessage({ sock: activeSocket, msg, config })) return;
    } catch (error) {
      logger.warn({ err: error, group: jid }, "Group anti-feature moderation failed");
    }

    const text = messageText(msg.message);
    const prefix = String(config.prefix || ".");
    try {
      if (await handleWordRelayMessage({ sock: activeSocket, msg, text, prefix })) return;
    } catch (error) {
      logger.warn({ err: error, group: jid }, "Word Relay message handling failed");
    }
    const moderateLinks = async () => {
      try {
        await handleGroupLinkMessage({ sock: activeSocket, msg, text, config });
      } catch (error) {
        logger.warn({ err: error, group: jid }, "Group link moderation failed");
      }
    };

    if (!text || !prefix || !text.startsWith(prefix)) {
      await moderateLinks();
      return;
    }

    const parsed = resolveCommandInput(text.slice(prefix.length).trim(), lookup);
    if (!parsed) {
      await moderateLinks();
      return;
    }

    events.emit("commandReceived", { commandName: parsed.commandName });
    void activeSocket.sendMessage(jid, {
      react: { text: commandReaction(parsed.definition, parsed.commandName), key: msg.key }
    }).catch(() => {});

    const senderJid = getMessageSender(msg, activeSocket);
    const owner = isOwnerNumber(config, msg?.key?.participantPn || senderJid) ||
      (sessionId === "primary" && Boolean(msg?.key?.fromMe));
    const sessionOwner = Boolean(msg?.key?.fromMe) || (sessionId === "primary" && owner);
    const mode = await getBotMode(config.defaultMode || "public", sessionId);
    const ownerCommandAllowed = owner || (parsed.commandName === "mode" && sessionOwner);
    if (String(parsed.definition.category || "").toLowerCase().includes("owner") && !ownerCommandAllowed) {
      await activeSocket.sendMessage(jid, {
        text: "⛔ This is an owner-only command."
      }, { quoted: msg }).catch(() => {});
      return;
    }
    // Each linked account keeps its own access mode. In private mode, only
    // that WhatsApp account's owner can use regular commands.
    if (mode === "private" && !sessionOwner) {
      await activeSocket.sendMessage(jid, {
        text: "🔒 Bot is in private mode. Only the owner can use commands."
      }, { quoted: msg }).catch(() => {});
      return;
    }
    const context = {
      sock: activeSocket,
      msg,
      jid,
      senderJid,
      text: text.slice(prefix.length).trim(),
      commandName: parsed.commandName,
      args: parsed.args,
      config,
      theme,
      sessionId,
      commands,
      sessionManager,
      processingMs: Math.max(0, Date.now() - dispatchStartedAt),
      connectionOpen: connected,
      mode,
      command: parsed.commandName,
      // WhatsApp may expose the linked primary account as a LID instead of a
      // phone-number JID. Trust commands sent by the primary linked account
      // itself, while still honoring the configured owner number for normal
      // incoming chats and group messages.
      owner,
      sessionOwner,
      buildMenu: () => buildMenu({
        commands, config, theme, userName: msg?.pushName, connected, mode
      }),
      send: (content, options = {}) => activeSocket.sendMessage(jid, content, options === false ? {} : options),
      reply: async (content, options = {}) => {
        const payload = typeof content === "string" ? { text: content } : content;
        if (!payload || typeof payload !== "object") {
          throw new TypeError("A reply must be text or a WhatsApp message payload.");
        }
        const replyOptions = options === false ? { quoted: false } : options;
        const { quoted, ...sendOptions } = replyOptions;
        return activeSocket.sendMessage(jid, payload, {
          ...sendOptions,
          ...(quoted === false ? {} : { quoted: quoted || msg })
        });
      }
    };

    void (async () => {
      try {
        await parsed.definition.run(context);
      } catch (error) {
        logger.error({ err: error, command: parsed.commandName, chat: jid }, "Command execution failed");
        events.emit("runtimeError", error);
        const detail = String(error?.message || "Please try again.")
          .replace(/[\r\n\u0000-\u001f]+/g, " ")
          .slice(0, 240);
        await context.reply("⚠️ " + detail).catch(() => {});
      }
    })();
  }

  function queueMessages(upsert, activeSocket) {
    if (upsert && Array.isArray(upsert.messages)) {
      events.emit("messagesUpsert", {
        type: String(upsert.type || "unknown"),
        count: upsert.messages.length
      });
    }
    if (!upsert || !["notify", "append"].includes(upsert.type) || !Array.isArray(upsert.messages)) return;
    for (const msg of upsert.messages) {
      if (upsert.type === "append") {
        // WhatsApp reports messages sent by this linked device as "append".
        // Only accept a fresh, prefixed command from the account itself; this
        // prevents replaying old history or processing ordinary outgoing text.
        if (!msg?.key?.fromMe) continue;
        const rawTimestamp = msg.messageTimestamp;
        const timestamp = rawTimestamp && typeof rawTimestamp.toNumber === "function"
          ? rawTimestamp.toNumber()
          : Number(rawTimestamp);
        const timestampMs = timestamp > 1e12 ? timestamp : timestamp * 1000;
        if (!Number.isFinite(timestampMs) || timestampMs <= 0 || Date.now() - timestampMs > 15000 || timestampMs - Date.now() > 5000) {
          continue;
        }
        const body = messageText(msg.message);
        const prefix = String(config.prefix || ".");
        if (!prefix || !body.startsWith(prefix) || !resolveCommandInput(body.slice(prefix.length).trim(), lookup)) {
          continue;
        }
      }
      const jid = String(msg?.key?.remoteJid || "unknown");
      const previous = messageQueues.get(jid) || Promise.resolve();
      const current = previous.then(async () => {
        if (stopped || socket !== activeSocket) return;
        await dispatchMessage(msg, activeSocket);
      }).catch(error => {
        logger.error({ err: error }, "Incoming message queue failed");
        events.emit("runtimeError", error);
      });
      messageQueues.set(jid, current);
      void current.then(() => {
        if (messageQueues.get(jid) === current) messageQueues.delete(jid);
      });
    }
  }

  async function connect() {
    if (stopped) return null;
    if (!authState || !saveCreds) throw new Error("Baileys authentication state has not been initialized.");

    status = "connecting";
    let version;
    try {
      const versionInfo = await fetchLatestWaWebVersion({
        signal: AbortSignal.timeout(VERSION_LOOKUP_TIMEOUT_MS)
      });
      if (Array.isArray(versionInfo?.version)) version = versionInfo.version;
      if (versionInfo?.isLatest === false) {
        logger.warn({ error: versionInfo.error?.message }, "Using the Baileys bundled WhatsApp Web version");
      }
    } catch (error) {
      logger.warn({ err: error }, "WhatsApp Web version lookup failed; using the Baileys default version");
    }

    if (stopped) return null;

    const nextSocket = socketFactory({
      ...(version ? { version } : {}),
      auth: authState,
      logger,
      browser: Browsers.windows(String(config.browser || "Chrome")),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      connectTimeoutMs: 30000,
      keepAliveIntervalMs: 25000,
      defaultQueryTimeoutMs: 60000
    });

    socket = nextSocket;
    nextSocket.ev.on("creds.update", saveCreds);
    nextSocket.ev.on("messages.upsert", update => queueMessages(update, nextSocket));
    nextSocket.ev.on("call", calls => {
      void handleAntiCallEvents(nextSocket, calls, config).catch(error => {
        logger.warn({ err: error }, "Incoming call protection failed");
      });
    });
    nextSocket.ev.on("messages.update", updates => {
      void (async () => {
        if (!Array.isArray(updates)) return;
        for (const update of updates) {
          await antiDelete.handleDeleteUpdate(nextSocket, update);
        }
      })().catch(error => {
        logger.warn({ err: error }, "Anti-delete update handling failed");
      });
    });
    nextSocket.ev.on("group-participants.update", update => {
      void (async () => {
        if (!update?.id || !Array.isArray(update.participants)) return;
        if (update.action !== "add" && update.action !== "remove") return;
        const settings = await getGroupGreetingSettings(update.id);
        const type = update.action === "add" ? "welcome" : "goodbye";
        const greeting = settings[type];
        if (!greeting?.enabled || !greeting.message) return;

        let groupName = "this group";
        try {
          const metadata = await nextSocket.groupMetadata(update.id);
          groupName = String(metadata?.subject || groupName);
        } catch {}

        for (const participant of update.participants) {
          const candidateIds = [
            participant?.pn,
            participant?.phoneNumber,
            participant?.id,
            participant?.jid,
            participant?.lid,
            participant
          ].map(value => String(value || "").trim()).filter(value => value.includes("@"));
          const participantId = candidateIds.find(value => value.endsWith("@s.whatsapp.net")) ||
            candidateIds[0] || "";
          if (!participantId) continue;

          const numberSource = String(
            participant?.phoneNumber || participant?.pn || participantId
          );
          const number = numberSource.split("@")[0].split(":")[0].replace(/\D/g, "");
          const user = number ? "@" + number : "a group member";
          const text = String(greeting.message)
            .replace(/\{user\}/g, user)
            .replace(/\{number\}/g, number || "unknown")
            .replace(/\{group\}/g, groupName.slice(0, 100))
            .slice(0, 900);

          try {
            await nextSocket.sendMessage(update.id, {
              text,
              mentions: number ? [participantId] : []
            });
          } catch (error) {
            logger.warn({ err: error, group: update.id }, "Could not send group greeting");
          }
        }
      })().catch(error => {
        logger.warn({ err: error }, "Group greeting event failed");
      });
    });

    nextSocket.ev.on("connection.update", update => {
      if (socket !== nextSocket || stopped) return;

      if (update.qr) {
        qrSeen = true;
        qrReady.resolve(update.qr);
        events.emit("qr", update.qr);
      }

      if (update.connection === "connecting") status = "connecting";

      if (update.connection === "open") {
        connected = true;
        status = "connected";
        reconnectAttempts = 0;
        lastError = "";
        events.emit("connected", getStatus());
      }

      if (update.connection === "close") {
        connected = false;
        const error = update.lastDisconnect?.error;
        const code = statusCodeFrom(error);
        lastError = String(error?.message || "WhatsApp connection closed");

        if (code === DisconnectReason.loggedOut) {
          status = "logged_out";
          events.emit("loggedOut", { status: getStatus(), error });
          return;
        }

        status = "reconnecting";
        scheduleReconnect(error || "WhatsApp connection closed");
      }
    });

    events.emit("socketCreated", { sessionId, socket: nextSocket });
    return nextSocket;
  }

  async function start() {
    if (startPromise) return startPromise;
    stopped = false;
    startPromise = (async () => {
      status = "starting";
      const auth = await useMultiFileAuthState(sessionDirectory);
      authState = auth.state;
      saveCreds = auth.saveCreds;
      await connect();
      return getStatus();
    })().catch(error => {
      startPromise = null;
      status = "error";
      lastError = String(error?.message || error);
      throw error;
    });
    return startPromise;
  }

  async function requestPairingCode(phoneNumber) {
    const phone = String(phoneNumber || "").replace(/\D/g, "");
    if (!/^\d{8,15}$/.test(phone)) {
      throw new Error("Enter a valid WhatsApp number with country code (8–15 digits).");
    }
    if (!socket) throw new Error("The WhatsApp socket is not ready. Start the runtime first.");
    if (isPaired(authState?.creds)) throw new Error("This session is already paired.");

    if (!qrSeen) {
      let timeout;
      try {
        await Promise.race([
          qrReady.promise,
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error(
              "WhatsApp did not prepare a pairing request in time. Check the connection and try again."
            )), QR_READY_TIMEOUT_MS);
          })
        ]);
      } finally {
        if (timeout) clearTimeout(timeout);
      }
    }

    if (!socket || stopped) throw new Error("The WhatsApp connection stopped before pairing.");
    const code = await socket.requestPairingCode(phone);
    return { code: String(code), phoneNumber: phone };
  }

  async function stop() {
    stopped = true;
    connected = false;
    status = "stopped";
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;

    antiDelete.clear();
    const activeSocket = socket;
    socket = null;
    if (activeSocket) {
      try {
        activeSocket.end(new Error("BLACK HAT HASAN runtime stopped"));
      } catch (error) {
        logger.debug({ err: error }, "Socket shutdown completed with a warning");
      }
    }
    await Promise.allSettled([...messageQueues.values()]);
    events.emit("stopped", getStatus());
  }

  return {
    start,
    stop,
    getStatus,
    requestPairingCode,
    on: (event, listener) => {
      events.on(event, listener);
      return () => events.off(event, listener);
    },
    get socket() {
      return socket;
    },
    get sessionDirectory() {
      return sessionDirectory;
    }
  };
}
