# Command modules

The public release includes General, AI, AI Media, News, Group, Downloads, Fun, Canvas, Media, Privacy, Status and Owner sections.

Anime commands and anime menu sections are intentionally absent.

## Combined menu

Send `.menu` to receive the bot photo with bot information and the complete command list in the same WhatsApp media caption.

## View-once media

- `.vv` — owner-only recovery of a replied view-once photo, video or audio
- `.vv2` — owner-only recovery with a result caption

## Example command module

```javascript
export default {
  name: "example",
  aliases: ["ex"],
  category: "General",
  description: "A short description shown in the menu.",
  async run(ctx) {
    await ctx.reply("Example response.");
  }
};
```

The runtime context provides:

- `ctx.sock` — active WhiskeySockets Baileys socket
- `ctx.msg` — original message
- `ctx.jid` and `ctx.senderJid`
- `ctx.args` and `ctx.commandName`
- `ctx.commands`, `ctx.config`, `ctx.theme`
- `ctx.owner`, `ctx.sessionOwner`
- `ctx.buildMenu()`
- `ctx.reply()` and `ctx.send()`
