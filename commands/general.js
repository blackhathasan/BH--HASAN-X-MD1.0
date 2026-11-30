
import { buildMenu, buildMenuStatus } from "../lib/menu.js";
import botConfig from "../config/bot.config.js";

const menuImages = new Map();
const MAX_MENU_IMAGE_BYTES = 8 * 1024 * 1024;

function getMenuImage(url) {
  const source = String(url || "").trim();
  if (!menuImages.has(source)) {
    const request = (async () => {
      const parsed = new URL(source);
      if (parsed.protocol !== "https:") throw new Error("Menu artwork must use HTTPS.");
      const response = await fetch(parsed, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("Menu artwork returned HTTP " + response.status + ".");
      const type = String(response.headers.get("content-type") || "").toLowerCase();
      if (!type.startsWith("image/")) throw new Error("Menu artwork URL did not return an image.");
      const image = Buffer.from(await response.arrayBuffer());
      if (!image.length || image.length > MAX_MENU_IMAGE_BYTES) {
        throw new Error("Menu artwork must be smaller than 8 MB.");
      }
      return { buffer: image, contentType: type.split(";")[0] };
    })();
    menuImages.set(source, request);
    void request.catch(() => {
      if (menuImages.get(source) === request) menuImages.delete(source);
    });
  }
  return menuImages.get(source);
}

// Begin downloading the artwork while the WhatsApp connection is starting.
if (botConfig.imageUrl) void getMenuImage(botConfig.imageUrl).catch(() => {});

function formatDuration(seconds) {
  let remaining = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(remaining / 86400);
  remaining %= 86400;
  const hours = Math.floor(remaining / 3600);
  remaining %= 3600;
  const minutes = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const parts = [];
  if (days) parts.push(days + "d");
  if (hours) parts.push(hours + "h");
  if (minutes) parts.push(minutes + "m");
  if (secs || !parts.length) parts.push(secs + "s");
  return parts.join(" ");
}

function ownerNumber(config) {
  const owners = Array.isArray(config.ownerNumbers) ? config.ownerNumbers : [];
  return String(owners[0] || "").replace(/\D/g, "");
}

const commands = [
  {
    name: "menu",
    aliases: ["helpme"],
    category: "General",
    description: "Show the BLACK HAT HASAN menu and available command sections.",
    run: async ctx => {
      const details = buildMenuStatus({
        commands: ctx.commands,
        config: ctx.config,
        userName: ctx.config.menuUserName || "BH- HASAN X-MD",
        connected: ctx.connectionOpen,
        mode: ctx.mode
      });
      const menu = buildMenu({ commands: ctx.commands, config: ctx.config, theme: ctx.theme });
      if (ctx.config.imageUrl) {
        try {
          const artwork = await getMenuImage(ctx.config.imageUrl);
          await ctx.send({
            image: artwork.buffer,
            caption: details + "\n\n✨ Commands, tools and fun in one place.\n⚡ Powered by BLACK HAT HASAN"
          });
        } catch (error) {
          console.warn("BLACK HAT HASAN menu artwork could not be sent:", error?.message || error);
        }
      }
      await ctx.reply(menu);
    }
  },
  {
    name: "help",
    category: "General",
    description: "List registered commands and their descriptions.",
    run: async ctx => {
      const rows = (ctx.commands || [])
        .filter(command => !command.hidden)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(command => ctx.config.prefix + command.name + (command.description ? " — " + command.description : ""));

      const header = "╔═══〔 ♜ ʙʟᴀᴄᴋ ʜᴀᴛ ʜᴀsᴀɴ ʜᴇʟᴘ 〕═══━\n" +
        "┣ ❖ " + rows.length + " Registered Commands\n\n";

      const chunks = [];
      let current = header;

      for (const row of rows) {
        if (current.length + row.length + 1 > 3300) {
          chunks.push(current.trimEnd());
          current = "╔═══〔 ʜᴇʟᴘ ᴄᴏɴᴛɪɴᴜᴇᴅ 〕═══━\n\n";
        }
        current += "┣ ➤│ " + row + "\n";
      }

      if (current.trim()) chunks.push(current.trimEnd());
      for (const chunk of chunks) await ctx.reply(chunk);
    }
  },
  {
    name: "ping",
    category: "General",
    description: "Check bot responsiveness and estimated message response time.",
    run: async ctx => {
      const processingMs = Number.isFinite(ctx.processingMs) ? Math.max(0, ctx.processingMs) : null;

      await ctx.reply([
        "⚡ *BLACK HAT HASAN*",
        "Status: " + (ctx.connectionOpen ? "Online 🟢" : "Connecting 🟡"),
        "Bot processing: " + (processingMs === null ? "Unavailable" : processingMs + " ms")
      ].join("\n"));
    }
  },
  {
    name: "alive",
    aliases: ["uptime"],
    category: "General",
    description: "Show bot status, mode and uptime.",
    run: async ctx => {
      await ctx.reply(
        "♛ " + ctx.config.name + " is " + (ctx.connectionOpen ? "online." : "connecting.") +
        "\n┣ ❖ Mode: " + String(ctx.mode || "public").toUpperCase() +
        "\n┣ ❖ Uptime: " + formatDuration(process.uptime()) +
        "\n┣ ❖ Powered by " + ctx.config.ownerName
      );
    }
  },
  {
    name: "owner",
    category: "General",
    description: "Show BLACK HAT HASAN owner details.",
    run: async ctx => {
      const number = ownerNumber(ctx.config);
      await ctx.reply(
        "╔═══〔 ♛ ᴏᴡɴᴇʀ ɪɴғᴏ 〕═══━\n" +
        "┣ ❖ Owner: " + ctx.config.ownerName +
        (number ? "\n┣ ❖ Owner number: +" + number : "") +
        "\n╚══════════════════━"
      );
    }
  },
  {
    name: "support",
    category: "General",
    description: "Show support guidance for BLACK HAT HASAN.",
    run: async ctx => {
      await ctx.reply(
        "╔═══〔 🛡️ ʙᴏᴛ sᴜᴘᴘᴏʀᴛ 〕═══━\n" +
        "┣ ❖ " + ctx.config.name + " Support\n" +
        "┣ ❖ Setup help or bug reports: " + ctx.config.ownerName + "\n" +
        "╚══════════════════━"
      );
    }
  },
  {
    name: "time",
    category: "General",
    description: "Show the current server time in Nigeria.",
    run: async ctx => {
      const value = new Intl.DateTimeFormat("en-NG", {
        timeZone: "Africa/Lagos",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
      }).format(new Date());

      await ctx.reply("┣ ❖ 🕒 Nigeria Time: " + value);
    }
  },
  {
    name: "date",
    category: "General",
    description: "Show the current date in Nigeria.",
    run: async ctx => {
      const value = new Intl.DateTimeFormat("en-NG", {
        timeZone: "Africa/Lagos",
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric"
      }).format(new Date());

      await ctx.reply("┣ ❖ 📅 Date in Nigeria: " + value);
    }
  },
  {
    name: "version",
    category: "General",
    description: "Show BLACK HAT HASAN version and connection status.",
    run: async ctx => {
      await ctx.reply(
        "╔═══〔 ⚙️ ʙᴏᴛ ᴠᴇʀsɪᴏɴ 〕═══━\n" +
        "┣ ❖ " + ctx.config.name + " v" + ctx.config.version +
        "\n┣ ❖ Status: " + (ctx.connectionOpen ? "Online 🟢" : "Connecting 🟡") +
        "\n┣ ❖ Mode: " + String(ctx.mode || "public").toUpperCase() +
        "\n┣ ❖ Baileys: official WhiskeySockets npm package" +
        "\n╚══════════════════━"
      );
    }
  },
  {
    name: "jid",
    aliases: ["id"],
    category: "General",
    description: "Show the current chat and message sender IDs.",
    run: async ctx => {
      await ctx.reply(
        "╔═══〔 🆔 ᴄʜᴀᴛ ɪᴅ 〕═══━\n" +
        "┣ ❖ Chat ID: " + ctx.jid +
        "\n┣ ❖ Sender ID: " + (ctx.senderJid || "Unavailable") +
        "\n╚══════════════════━"
      );
    }
  },
  {
    name: "whoami",
    category: "General",
    description: "Show your WhatsApp sender information.",
    run: async ctx => {
      await ctx.reply(
        "╔═══〔 👤 ᴜsᴇʀ ɪɴғᴏ 〕═══━\n" +
        "┣ ❖ Name: " + (ctx.msg?.pushName || "Unknown") +
        "\n┣ ❖ Your ID: " + (ctx.senderJid || "Unavailable") +
        "\n┣ ❖ Owner: " + (ctx.owner ? "Yes ♛" : "No") +
        "\n╚══════════════════━"
      );
    }
  }
];

export default commands;
