import path from "node:path";
import { createJsonStateStore } from "./state-store.js";

const dataDirectory = path.resolve(process.env.FEI_DATA_DIR || "./data");
const store = createJsonStateStore({
  filePath: path.join(dataDirectory, "bot-mode.json"),
  defaults: { mode: null }
});

export async function getBotMode(fallback = "public", sessionId = "primary") {
  const state = await store.load();
  const key = String(sessionId || "primary");
  const saved = state.modes?.[key] || (key === "primary" ? state.mode : null);
  return ["private", "public"].includes(saved)
    ? saved
    : (["private", "public"].includes(fallback) ? fallback : "public");
}

export async function setBotMode(mode, sessionId = "primary") {
  const value = String(mode || "").trim().toLowerCase();
  if (!["private", "public"].includes(value)) throw new Error("Mode must be private or public.");
  const key = String(sessionId || "primary");
  await store.update(state => {
    state.modes ||= {};
    state.modes[key] = value;
    if (key === "primary") state.mode = value;
  });
  return value;
}
