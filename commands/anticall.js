import { getAntiCallEnabled, setAntiCallEnabled } from "../lib/anti-call.js";

export default {
  name: "anticall",
  category: "Owner",
  description: "Automatically reject incoming one-to-one calls, except calls from the configured owner.",
  run: async ctx => {
    if (!ctx.owner) {
      await ctx.reply("⛔ Only the configured bot owner can manage anti-call.");
      return;
    }

    const action = String(ctx.args || "").trim().toLowerCase();
    if (!["on", "off", "status"].includes(action)) {
      const enabled = await getAntiCallEnabled();
      await ctx.reply("📵 *ANTICALL*\nStatus: " + (enabled ? "ON ✅" : "OFF 🔕") +
        "\nEnable: " + ctx.config.prefix + "anticall on" +
        "\nDisable: " + ctx.config.prefix + "anticall off" +
        "\nStatus: " + ctx.config.prefix + "anticall status");
      return;
    }

    if (action === "status") {
      const enabled = await getAntiCallEnabled();
      await ctx.reply("📵 Anti-call is " + (enabled ? "ON ✅" : "OFF 🔕") + ".");
      return;
    }

    await setAntiCallEnabled(action === "on");
    await ctx.reply(action === "on"
      ? "✅ Anti-call enabled. Incoming one-to-one calls will be rejected; the configured owner is exempt."
      : "🔕 Anti-call disabled.");
  }
};
