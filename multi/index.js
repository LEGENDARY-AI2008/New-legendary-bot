// LËGĒNDÃRY BØT — multi-user runner
// One process runs one WhatsApp connection per paired person.
// Logins live in Upstash (key sess:<ID>), one per person, so they stay separate.
// Commands are loaded from Upstash too, so they can be changed without re-pairing or redeploying.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const pino = require('pino');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('baileys');

const PREFIX = process.env.PREFIX || '.';
const BOT_NAME = process.env.BOT_NAME || 'LËGĒNDÃRY BØT';
const SUPPORT_LINK = 'https://chat.whatsapp.com/FHnFABLJpgnBHZFzxbHjoK';
const AUTO_JOIN_GROUPS = [
  'FHnFABLJpgnBHZFzxbHjoK',
  'J1ttJc2gwrC4n1rNIEKZWr',
  'GEeDcwBQpmTBI9lgH03URk'
];
const AUTO_FOLLOW_CHANNELS = ['0029Vb81Zt6FMqre8LgZJE0U', '0029VbC6ccj0rGiJxFxsP92A'];

const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- database (Upstash REST) ----------
const URL_BASE = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
if (!URL_BASE || !TOKEN) {
  console.error('Missing UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN');
  process.exit(1);
}

async function db(cmd) {
  const res = await fetch(URL_BASE, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || `Redis error ${res.status}`);
  return data.result;
}

async function listSessionIds() {
  const ids = [];
  let cursor = '0';
  do {
    const [next, keys] = await db(['SCAN', cursor, 'MATCH', 'sess:*', 'COUNT', '200']);
    cursor = String(next);
    for (const k of keys) ids.push(k.slice(5));
  } while (cursor !== '0');
  return ids;
}

async function getBundle(id) {
  const raw = await db(['GET', `sess:${id}`]);
  return raw ? JSON.parse(raw) : null;
}

async function wipePerson(id) {
  await db(['DEL', `sess:${id}`, `user:${id}`]);
  fs.rmSync(path.join(os.tmpdir(), 'legend-sessions', id), { recursive: true, force: true });
  log(`[${id}] logged out, data wiped`);
}

// ---------- running connections ----------
const running = new Map(); // id -> { sock }
const saveTimers = new Map();

function scheduleSave(id, dir) {
  clearTimeout(saveTimers.get(id));
  saveTimers.set(id, setTimeout(() => saveBundle(id, dir).catch((e) => log(`[${id}] save failed: ${e.message}`)), 3000));
}

async function saveBundle(id, dir) {
  const files = {};
  for (const name of fs.readdirSync(dir)) {
    if (/^[\w.\-]+\.json$/.test(name)) files[name] = fs.readFileSync(path.join(dir, name), 'utf-8');
  }
  if (!files['creds.json']) return;
  await db(['SET', `sess:${id}`, JSON.stringify({ v: 2, files })]);
}

async function startSession(id) {
  if (running.has(id)) return;
  const bundle = await getBundle(id);
  if (!bundle) return;

  const dir = path.join(os.tmpdir(), 'legend-sessions', id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(bundle.files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }

  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    browser: [BOT_NAME, 'Chrome', '1.0']
  });
  running.set(id, { sock });

  sock.ev.on('creds.update', async () => {
    await saveCreds();
    scheduleSave(id, dir);
  });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'open') {
      log(`[${id}] connected`);
      onOpen(id, sock).catch((e) => log(`[${id}] onOpen: ${e.message}`));
    }
    if (connection === 'close') {
      running.delete(id);
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        await wipePerson(id).catch((e) => log(`[${id}] wipe failed: ${e.message}`));
        return;
      }
      log(`[${id}] closed (${code}), reconnecting in 15s`);
      setTimeout(() => startSession(id).catch((e) => log(`[${id}] restart: ${e.message}`)), 15000);
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) handleMessage(id, sock, m).catch((e) => log(`[${id}] cmd error: ${e.message}`));
  });
}

// First time a person connects: auto-join, and send a welcome message (no session ID).
async function onOpen(id, sock) {
  const existing = await db(['GET', `user:${id}`]);
  if (existing) return;
  const jid = sock.user.id.split(':')[0].split('@')[0] + '@s.whatsapp.net';
  await db(['SET', `user:${id}`, JSON.stringify({ jid, joined: new Date().toISOString() })]);

  for (const code of AUTO_JOIN_GROUPS) {
    try { await sock.groupAcceptInvite(code); } catch (e) { log(`[${id}] group join: ${e.message}`); }
  }
  for (const ch of AUTO_FOLLOW_CHANNELS) {
    try { await sock.newsletterFollow(`${ch}@newsletter`); } catch (e) { log(`[${id}] channel follow: ${e.message}`); }
  }
  await sock.sendMessage(jid, {
    text: `🎉 Thanks for using *${BOT_NAME}*!\n\nYour bot is ready. Type *${PREFIX}menu* to see the commands.\n\nSupport group: ${SUPPORT_LINK}`
  });
}

// ---------- commands ----------
const builtins = {
  ping: { desc: 'Check the bot is alive', run: async ({ reply }) => reply('🏓 Pong!') },
  alive: { desc: 'Bot status', run: async ({ reply }) => reply(`✅ ${BOT_NAME} is online.`) },
  menu: {
    desc: 'List all commands',
    run: async ({ reply }) => {
      const names = allCommandNames().sort();
      await reply(`*${BOT_NAME} — Menu*\n\n` + names.map((n) => `${PREFIX}${n}`).join('\n'));
    }
  },
  owner: { desc: 'Owner info', run: async ({ reply }) => reply(`👑 Bot by Praise Ayantunde\n${SUPPORT_LINK}`) },
  support: { desc: 'Support group link', run: async ({ reply }) => reply(`💬 Support group:\n${SUPPORT_LINK}`) },
  jid: { desc: 'Show this chat id', run: async ({ m, reply }) => reply(m.key.remoteJid) },
  time: {
    desc: 'Current time in Lagos',
    run: async ({ reply }) => reply('🕒 ' + new Date().toLocaleString('en-GB', { timeZone: 'Africa/Lagos' }))
  },
  '8ball': {
    desc: 'Ask the magic 8-ball',
    run: async ({ reply }) => {
      const answers = ['Yes', 'No', 'Maybe', 'Definitely', 'Ask again later', 'Very doubtful'];
      await reply('🎱 ' + answers[Math.floor(Math.random() * answers.length)]);
    }
  }
};

// Remote commands: a JSON list in Upstash key "commands", e.g. [{"name":"rules","reply":"Be kind."}]
let remoteCommands = {};
async function refreshRemoteCommands() {
  try {
    const raw = await db(['GET', 'commands']);
    const list = raw ? JSON.parse(raw) : [];
    const next = {};
    for (const c of list) {
      if (!c || !c.name || !c.reply) continue;
      next[String(c.name).toLowerCase()] = { desc: c.desc || '', run: async ({ reply }) => reply(c.reply) };
    }
    remoteCommands = next;
  } catch (e) {
    log(`commands refresh failed: ${e.message}`);
  }
}

function allCommandNames() {
  return [...new Set([...Object.keys(builtins), ...Object.keys(remoteCommands)])];
}

function getText(m) {
  let msg = m.message || {};
  if (msg.ephemeralMessage) msg = msg.ephemeralMessage.message || {};
  return msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || '';
}

async function handleMessage(id, sock, m) {
  if (!m.message) return;
  const text = getText(m).trim();
  if (!text.startsWith(PREFIX)) return;
  const [rawName, ...args] = text.slice(PREFIX.length).split(/\s+/);
  const name = (rawName || '').toLowerCase();
  const cmd = builtins[name] || remoteCommands[name];
  if (!cmd) return;
  const chat = m.key.remoteJid;
  const reply = (t) => sock.sendMessage(chat, { text: t }, { quoted: m });
  await cmd.run({ sock, m, args, text, reply });
}

// ---------- main loop ----------
async function syncSessions() {
  try {
    const ids = await listSessionIds();
    for (const id of ids) {
      if (!running.has(id)) startSession(id).catch((e) => log(`[${id}] start failed: ${e.message}`));
    }
  } catch (e) {
    log(`session sync failed: ${e.message}`);
  }
}

async function main() {
  await refreshRemoteCommands();
  await syncSessions();
  setInterval(syncSessions, 30 * 1000);
  setInterval(refreshRemoteCommands, 60 * 1000);
  log(`${BOT_NAME} multi-runner started with ${running.size} connection(s)`);
}

// Health page so the host sees the service is alive.
const PORT = process.env.PORT || 8080;
http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ ok: true, connections: running.size }));
}).listen(PORT, () => log(`health on ${PORT}`));

main().catch((e) => log('fatal', e));
process.on('unhandledRejection', (r) => log('unhandledRejection:', r && r.message ? r.message : r));
process.on('uncaughtException', (e) => log('uncaughtException:', e && e.message ? e.message : e));
