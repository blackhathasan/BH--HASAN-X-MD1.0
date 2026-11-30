const digits = value => String(value || "").replace(/\D/g, "");

const configuredOwnerNumber = digits(process.env.OWNER_NUMBER);
const ownerNumber = configuredOwnerNumber || "+8801310471603";
// Termux uses PREFIX for its installation path, so prefer the bot-specific
// FEI_PREFIX and ignore path-shaped values from the shell environment.
const configuredPrefix = process.env.FEI_PREFIX ?? process.env.PREFIX;
const prefixValue = String(configuredPrefix || "");
const prefix = prefixValue && !/[\\/]/.test(prefixValue) ? prefixValue : ".";

const channel = Object.freeze({
  name: "BLACK HAT HASAN",
  jid: "120363430518511561@newsletter"
});

export default Object.freeze({
  name: String(process.env.BOT_NAME || "BLACK HAT HASAN").trim() || "BLACK HAT HASAN",
  version: String(process.env.BOT_VERSION || "1.0.0").trim() || "1.0.0",
  prefix,
  menuUserName: String(process.env.MENU_USER_NAME || "BH- HASAN X-MD").trim() || "BH- HASAN X-MD",
  ownerName: String(process.env.OWNER_NAME || "Ew,R HasaN").trim() || "Ew,R HasaN",
  ownerNumber,
  ownerNumbers: Object.freeze([ownerNumber]),
  defaultMode: String(process.env.BOT_MODE || "public").toLowerCase() === "private" ? "private" : "public",
  sessionDirectory: String(process.env.FEI_SESSION_DIR || "./auth_info_baileys").trim() || "./auth_info_baileys",
  dataDirectory: String(process.env.FEI_DATA_DIR || "./data").trim() || "./data",
  logLevel: String(process.env.LOG_LEVEL || "info").trim().toLowerCase(),
  browser: "Chrome",
  channel,
  imageUrl: String(
    process.env.BOT_IMAGE_URL ||
    "https://res.cloudinary.com/dqqyvozdw/image/upload/v1795829119/eftr8wgruze6endemuag.png"
  ).trim(),
  botUrl: String(process.env.BOT_URL || "").trim()
});
