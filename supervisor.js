import { spawn } from "node:child_process";

let child = null;
let restartTimer = null;
let restartDelay = 1000;
let stopping = false;

function launch() {
  if (stopping) return;
  console.log("Starting BLACK HAT HASAN bot process...");
  child = spawn(process.execPath, ["index.js"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit"
  });

  child.once("error", error => {
    console.error("Bot process could not start:", error.message);
    scheduleRestart();
  });
  child.once("exit", (code, signal) => {
    child = null;
    if (stopping) {
      process.exitCode = 0;
      return;
    }
    if (code === 0 && !signal) {
      process.exitCode = 0;
      return;
    }
    console.error("Bot process stopped" + (signal ? " by " + signal : " with exit code " + code) + ".");
    scheduleRestart();
  });
}

function scheduleRestart() {
  if (stopping || restartTimer) return;
  const delay = restartDelay;
  restartDelay = Math.min(30000, restartDelay * 2);
  console.log("Restarting bot in " + delay + " ms...");
  restartTimer = setTimeout(() => {
    restartTimer = null;
    launch();
  }, delay);
}

function stop(signal) {
  if (stopping) return;
  stopping = true;
  if (restartTimer) clearTimeout(restartTimer);
  restartTimer = null;
  if (child && !child.killed) child.kill(signal);
}

process.once("SIGINT", () => stop("SIGINT"));
process.once("SIGTERM", () => stop("SIGTERM"));
launch();
