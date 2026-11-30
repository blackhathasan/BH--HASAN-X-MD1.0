import path from "node:path";
import { createJsonStateStore } from "./state-store.js";
import { isOwnerNumber } from "./owner-utils.js";

const dataDirectory = path.resolve(process.env.FEI_DATA_DIR || "./data");
const store = createJsonStateStore({
  filePath: path.join(dataDirectory, "anti-call.json"),
  defaults: { enabled: false }
});

export async function getAntiCallEnabled() {
  const state = await store.load();
  return state.enabled === true;
}

export async function setAntiCallEnabled(enabled) {
  await store.set("enabled", Boolean(enabled));
  return Boolean(enabled);
}

export async function handleAntiCallEvents(sock, calls, config) {
  if (!(await getAntiCallEnabled()) || typeof sock?.rejectCall !== "function") return 0;
  let rejected = 0;
  for (const call of Array.isArray(calls) ? calls : []) {
    if (call?.status !== "offer" || call.isGroup || !call.id || !call.from) continue;
    if (isOwnerNumber(config || {}, call.callerPn || call.from)) continue;
    try {
      await sock.rejectCall(String(call.id), String(call.from));
      rejected += 1;
    } catch (error) {
      console.warn("BLACK HAT HASAN could not reject an incoming call:", error?.message || error);
    }
  }
  return rejected;
}
