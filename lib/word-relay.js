const games = new Map();
const GAME_TTL_MS = 30 * 60 * 1000;
const WORD_PATTERN = /^[a-z]{2,24}$/;

function parseWord(value) {
  const word = String(value || "").trim().toLowerCase();
  return WORD_PATTERN.test(word) ? word : "";
}

function getActiveGame(groupJid, now = Date.now()) {
  const game = games.get(String(groupJid || ""));
  if (!game) return null;
  if (now - game.updatedAt > GAME_TTL_MS) {
    games.delete(String(groupJid));
    return null;
  }
  return game;
}

export function startWordRelay(groupJid, firstWord, now = Date.now()) {
  const jid = String(groupJid || "");
  if (!jid.endsWith("@g.us")) throw new Error("Start Word Relay inside a group.");
  const word = parseWord(firstWord);
  if (!word) throw new Error("Use one English word containing 2–24 letters as the starting word.");
  games.set(jid, { lastWord: word, used: new Set([word]), turns: 0, updatedAt: now });
  return { lastWord: word, nextLetter: word.at(-1), turns: 0 };
}

export function stopWordRelay(groupJid) {
  return games.delete(String(groupJid || ""));
}

export function getWordRelayStatus(groupJid, now = Date.now()) {
  const game = getActiveGame(groupJid, now);
  return game ? {
    lastWord: game.lastWord,
    nextLetter: game.lastWord.at(-1),
    turns: game.turns
  } : null;
}

export async function handleWordRelayMessage({ sock, msg, text, prefix = ".", now = Date.now() } = {}) {
  const groupJid = String(msg?.key?.remoteJid || "");
  if (!groupJid.endsWith("@g.us") || msg?.key?.fromMe) return false;
  const body = String(text || "").trim();
  if (!body || (prefix && body.startsWith(prefix))) return false;

  const game = getActiveGame(groupJid, now);
  if (!game) return false;
  if (!/^\p{L}{2,24}$/u.test(body)) {
    await sock.sendMessage(groupJid, {
      text: "🔤 Word Relay: send one word (2–24 letters). Next word starts with *" + game.lastWord.at(-1).toUpperCase() + "*."
    }, { quoted: msg });
    return true;
  }

  const word = parseWord(body);
  if (!word) {
    await sock.sendMessage(groupJid, { text: "🔤 Use an English word with 2–24 letters." }, { quoted: msg });
    return true;
  }
  if (game.used.has(word)) {
    await sock.sendMessage(groupJid, { text: "🔁 *" + word + "* was already used. Try another word starting with *" + game.lastWord.at(-1).toUpperCase() + "*." }, { quoted: msg });
    return true;
  }
  const requiredLetter = game.lastWord.at(-1);
  if (!word.startsWith(requiredLetter)) {
    await sock.sendMessage(groupJid, { text: "❌ *" + word + "* must start with *" + requiredLetter.toUpperCase() + "*." }, { quoted: msg });
    return true;
  }

  game.lastWord = word;
  game.used.add(word);
  game.turns += 1;
  game.updatedAt = now;
  await sock.sendMessage(groupJid, {
    text: "✅ *" + word + "* accepted! Next word starts with *" + word.at(-1).toUpperCase() + "*. Turns: " + game.turns + "."
  }, { quoted: msg });
  return true;
}
