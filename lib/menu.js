import os from "node:os";

const boldRanges = [
  [0x41, 0x5a, 0x1d5d4],
  [0x61, 0x7a, 0x1d5ee],
  [0x30, 0x39, 0x1d7ec]
];

export function stylize(value) {
  return [...String(value)].map(char => {
    const code = char.codePointAt(0);
    const range = boldRanges.find(([start, end]) => code >= start && code <= end);
    return range ? String.fromCodePoint(range[2] + code - range[0]) : char;
  }).join("");
}

function duration(seconds) {
  let value = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(value / 86400);
  value %= 86400;
  const hours = Math.floor(value / 3600);
  value %= 3600;
  const minutes = Math.floor(value / 60);
  const secs = value % 60;
  return [days && days + "d", hours && hours + "h", minutes && minutes + "m", secs + "s"].filter(Boolean).join(" ");
}

function clean(value, max = 48) {
  return String(value || "").replace(/[\r\n`]/g, " ").trim().slice(0, max) || "Unknown";
}

export function getSectionCommands(section, commands = []) {
  const visible = commands.filter(command => !command.hidden);
  if (Array.isArray(section.commandNames)) {
    const selected = new Set(section.commandNames.map(value => String(value).toLowerCase()));
    return visible.filter(command => selected.has(String(command.name).toLowerCase()));
  }
  const categories = Array.isArray(section.categories) && section.categories.length
    ? section.categories
    : [section.key];
  const excluded = new Set(section.excludeNames || []);
  return visible.filter(command =>
    categories.includes(command.category) && !excluded.has(command.name)
  );
}

export function buildMenuStatus({ commands = [], config = {}, userName = "User", connected = true, mode } = {}) {
  const prefix = String(config.prefix || ".");
  const safeName = clean(config.name || "BLACK HAT HASAN", 40);
  const visible = commands.filter(command => !command.hidden);
  const used = new Set();
  const memory = process.memoryUsage().rss / 1024 / 1024;
  const totalMemory = os.totalmem() / 1024 / 1024;
  const date = new Intl.DateTimeFormat("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Dhaka"
  }).format(new Date());
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true, timeZone: "Asia/Dhaka"
  }).format(new Date());
  return [
    "╭━〔⚡`" + stylize(safeName) + "`⚡〕⊷",
    "┃ 👤 𝗨𝘀𝗲𝗿: _`" + stylize(clean(userName, 32)) + "`_",
    "┃ 👑 𝗢𝘄𝗻𝗲𝗿: `" + stylize(clean(config.ownerName, 32)) + "`",
    "┃ 🟢 𝗦𝘁𝗮𝘁𝘂𝘀: " + stylize(connected ? "Connected 🟢" : "Connecting 🟡"),
    "┃ ⚙️ 𝗦𝘆𝘀𝘁𝗲𝗺: 𝗔𝗰𝘁𝗶𝘃𝗲 ⚡",
    "┃ 🌐 𝗦𝗲𝗿𝘃𝗲𝗿: 𝗥𝘂𝗻𝗻𝗶𝗻𝗴 🚀",
    "┃ 🔥 𝗠𝗼𝗱𝘂𝗹𝗲𝘀: " + stylize(visible.length ? "Active 🔥" : "Inactive"),
    "┃ 📱 𝗕𝗮𝗶𝗹𝗲𝘆𝘀: _Multi-Device_",
    "┃ 📅 𝗗𝗮𝘁𝗲: _" + date + "_",
    "┃ 🕒 𝗧𝗶𝗺𝗲: _" + time + "_",
    "┃ ⏳ 𝗨𝗽𝘁𝗶𝗺𝗲: _" + duration(process.uptime()) + "_",
    "┃ 🔑 𝗣𝗿𝗲𝗳𝗶𝘅: [ " + prefix + " ]",
    "┃ 🛡️ 𝗠𝗼𝗱𝗲: _" + stylize(String(mode || config.defaultMode || "public").toUpperCase()) + "_",
    "┃ 📊 𝗥𝗔𝗠: _" + (memory / 1024).toFixed(2) + "/" + (totalMemory / 1024).toFixed(2) + " GB_",
    "┃ 📂 𝗧𝗼𝘁𝗮𝗹 𝗖𝗼𝗺𝗺𝗮𝗻𝗱𝘀: " + stylize(String(visible.length)),
    "┃ 📦 𝗩𝗲𝗿𝘀𝗶𝗼𝗻: _" + clean(config.version || "1.0.0", 20) + "_",
    "╰━━━━━━━━━━━━━━━━━━┈⊷"
  ].join("\n");
}

export function buildMenu({ commands = [], config = {}, theme = {} } = {}) {
  const sections = Array.isArray(theme.sections) ? theme.sections : [];
  const prefix = String(config.prefix || ".");
  const visible = commands.filter(command => !command.hidden);
  const used = new Set();
  const lines = [
    "➤ " + prefix + stylize("menu") + " _type korun commands-er jonno_",
    ""
  ];

  for (const section of sections) {
    const members = getSectionCommands(section, visible).filter(command => !used.has(command.name));
    if (!members.length) continue;
    lines.push("┌───⭓ ⚡ " + stylize(String(section.key || section.title).toUpperCase()) + " ⭓───");
    for (const command of members) {
      used.add(command.name);
      lines.push("│ ⬡ " + prefix + stylize(command.name));
    }
    lines.push("└───────────────────⭓", "");
  }

  const ungrouped = visible.filter(command => !used.has(command.name));
  if (ungrouped.length) {
    lines.push("┌───⭓ ⚡ 𝗢𝗧𝗛𝗘𝗥 ⭓───");
    for (const command of ungrouped) lines.push("│ ⬡ " + prefix + stylize(command.name));
    lines.push("└───────────────────⭓");
  }

  return lines.join("\n");
}
