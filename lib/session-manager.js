import path from "node:path";
import { EventEmitter } from "node:events";
import { createWhatsAppRuntime } from "./whatsapp-runtime.js";
import { createJsonStateStore } from "./state-store.js";

function normalizeSessionId(value) {
  const id = String(value || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    throw new Error("Session ID must contain 1–64 letters, numbers, underscores or hyphens.");
  }
  return id;
}

export function createSessionManager({
  config,
  theme,
  commands = [],
  lookup = new Map(),
  dataDirectory = config?.dataDirectory || "./data",
  maxSessions = 5,
  runtimeFactory = createWhatsAppRuntime
} = {}) {
  if (!config) throw new TypeError("Bot configuration is required.");

  const sessions = new Map();
  const root = path.resolve(String(dataDirectory));
  const events = new EventEmitter();
  const registry = createJsonStateStore({
    filePath: path.join(root, "linked-sessions.json"),
    defaults: { ids: [] }
  });
  let manager;

  async function rememberSession(id) {
    await registry.update(state => {
      state.ids = Array.isArray(state.ids) ? state.ids : [];
      if (!state.ids.includes(id)) state.ids.push(id);
    });
  }

  async function forgetSession(id) {
    await registry.update(state => {
      state.ids = (Array.isArray(state.ids) ? state.ids : []).filter(value => value !== id);
    });
  }

  async function createSession(sessionId, options = {}) {
    const id = normalizeSessionId(sessionId);
    if (sessions.has(id)) return sessions.get(id);
    if (Number(maxSessions) > 0 && sessions.size >= Number(maxSessions)) {
      throw new Error("The configured session limit has been reached.");
    }

    const sessionDirectory = path.resolve(
      options.sessionDirectory || path.join(root, "sessions", id, "auth_info_baileys")
    );
    const runtime = runtimeFactory({
      config,
      theme,
      commands,
      lookup,
      sessionDirectory,
      sessionId: id,
      sessionManager: manager
    });
    sessions.set(id, runtime);
    runtime.on("connected", status => {
      if (status.paired) void rememberSession(id).catch(error => events.emit("runtimeError", error));
      events.emit("connected", { id, status });
    });
    for (const event of ["reconnecting", "loggedOut", "runtimeError"]) {
      runtime.on(event, info => events.emit(event, { id, info }));
    }

    try {
      await runtime.start();
      return runtime;
    } catch (error) {
      sessions.delete(id);
      await runtime.stop().catch(() => {});
      throw error;
    }
  }

  async function stopSession(sessionId) {
    const id = normalizeSessionId(sessionId);
    const runtime = sessions.get(id);
    if (!runtime) return false;
    sessions.delete(id);
    await runtime.stop();
    await forgetSession(id);
    return true;
  }

  async function stop() {
    const active = [...sessions.entries()];
    sessions.clear();
    await Promise.allSettled(active.map(([, runtime]) => runtime.stop()));
  }

  function getSession(sessionId) {
    return sessions.get(normalizeSessionId(sessionId)) || null;
  }

  function getStatus() {
    return [...sessions.entries()].map(([id, runtime]) => ({
      id,
      ...runtime.getStatus()
    }));
  }

  async function restore() {
    const ids = await registry.get("ids");
    const valid = [...new Set((Array.isArray(ids) ? ids : []).map(normalizeSessionId))];
    const results = await Promise.allSettled(valid.map(id => createSession(id)));
    return results.filter(result => result.status === "fulfilled").length;
  }

  manager = {
    createSession,
    stopSession,
    getSession,
    getStatus,
    stop,
    restore,
    on: (event, listener) => {
      events.on(event, listener);
      return () => events.off(event, listener);
    },
    get size() {
      return sessions.size;
    }
  };
  return manager;
}
