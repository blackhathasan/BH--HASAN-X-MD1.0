
export default {
  name: "example",
  category: "general",
  aliases: ["ex"],
  description: "Example command",
  async run({ sock, msg, args }) {
    await sock.sendMessage(msg.key.remoteJid, {
      text: "BLACK HAT HASAN BOT ONLINE!"
    }, { quoted: msg });
  }
};
