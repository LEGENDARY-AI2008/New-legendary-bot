// LËGĒNDÃRY BØT — multi-user runner
// One process runs one WhatsApp connection per paired person.
// Logins live in Upstash (key sess:<ID>), one per person, so they stay separate.
// Commands are loaded from Upstash too, so they can be changed without re-pairing or redeploying.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const pino = require('pino');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadMediaMessage } = require('baileys');

// Download media with the Baileys helper (the socket object no longer has this method).
const dl = (sock, msg) => downloadMediaMessage(msg, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage });

const PREFIX = process.env.PREFIX || '.';
const BOT_NAME = process.env.BOT_NAME || 'LËGĒNDÃRY BØT';
const SUPPORT_LINK = 'https://chat.whatsapp.com/FHnFABLJpgnBHZFzxbHjoK';
const AUTO_JOIN_GROUPS = [
  'FHnFABLJpgnBHZFzxbHjoK',
  'J1ttJc2gwrC4n1rNIEKZWr',
  'GEeDcwBQpmTBI9lgH03URk'
];
const AUTO_FOLLOW_CHANNELS = ['0029VbE2bVT4yltHKcVioP0H'];
const API_COMMANDS = require('./commands-api'); // 300+ commands: fun, anime, search, tools, image, knowledge
const STARTED = Date.now();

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

// ---------- small cache + counters (keeps Upstash usage low) ----------
const modeCache = new Map(); // id -> { mode, at }
const pending = { total: 0, byName: new Map() };
const lagosDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });

function countCommand(name) {
  pending.total++;
  pending.byName.set(name, (pending.byName.get(name) || 0) + 1);
}

async function dbPipeline(cmds) {
  const res = await fetch(`${URL_BASE}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  const data = await res.json();
  if (!res.ok || !Array.isArray(data)) throw new Error('Pipeline error');
  return data;
}

// Command counts are kept in memory and written to the database once a minute.
async function flushStats() {
  if (!pending.total) return;
  const total = pending.total;
  const byName = [...pending.byName];
  pending.total = 0;
  pending.byName = new Map();
  const day = `stats:day:${lagosDay()}`;
  const cmds = [
    ['INCRBY', 'stats:cmds', String(total)],
    ['INCRBY', day, String(total)],
    ['EXPIRE', day, '3456000'],
    ...byName.map(([n, c]) => ['HINCRBY', 'stats:byname', n, String(c)])
  ];
  try {
    await dbPipeline(cmds);
  } catch (e) {
    pending.total += total;
    for (const [n, c] of byName) pending.byName.set(n, (pending.byName.get(n) || 0) + c);
    log(`stats flush failed: ${e.message}`);
  }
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
  try {
    const raw = await db(['GET', `user:${id}`]);
    const jid = raw ? JSON.parse(raw).jid : null;
    if (jid) {
      const num = jid.split('@')[0];
      if ((await db(['GET', `num:${num}`])) === id) await db(['DEL', `num:${num}`]);
    }
  } catch (e) {
    log(`[${id}] num cleanup: ${e.message}`);
  }
  modeCache.delete(id);
  await db(['DEL', `sess:${id}`, `user:${id}`, `mode:${id}`]);
  fs.rmSync(path.join(os.tmpdir(), 'legend-sessions', id), { recursive: true, force: true });
  log(`[${id}] logged out, data wiped`);
}

// ---------- running connections ----------
const running = new Map(); // id -> { sock }
const saveTimers = new Map();
const sentIds = new Set(); // ids of messages the bot sent, so it never answers itself

// Full copies of recent incoming messages, so .vv can read media keys later.
const msgCache = new Map(); // `${id}:${messageId}` -> full WAMessage, last 500

function rememberMessage(id, m) {
  if (!m?.key?.id || !m.message) return;
  const k = `${id}:${m.key.id}`;
  const prev = msgCache.get(k);
  // Merge so a later update adds fields without losing earlier ones.
  msgCache.set(k, prev ? { key: prev.key, message: { ...prev.message, ...m.message } } : m);
  if (msgCache.size > 500) msgCache.delete(msgCache.keys().next().value);
}

// Simple in-memory cache for Baileys retry counters (same role as NodeCache in Levanter).
const retryMap = new Map();
const retryCache = {
  get: (k) => retryMap.get(k),
  set: (k, v) => { retryMap.set(k, v); return true; },
  del: (k) => retryMap.delete(k),
  flushAll: () => retryMap.clear(),
};

// Newest cached view-once in the same chat, used when the exact ID is not found.
function findRecentViewOnce(id, chatJid) {
  let best = null;
  for (const [k, v] of msgCache) {
    if (!k.startsWith(`${id}:`)) continue;
    if (v.key?.remoteJid !== chatJid) continue;
    const msg = v.message || {};
    const isVO =
      msg.viewOnceMessage || msg.viewOnceMessageV2 || msg.viewOnceMessageV2Extension ||
      msg.imageMessage?.viewOnce || msg.videoMessage?.viewOnce;
    if (isVO) best = v; // Map keeps insertion order, so the last match is the newest
  }
  return best;
}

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
    shouldSyncHistoryMessage: () => true,
    // Stores retry counters so Baileys can resend messages that fail to decrypt.
    msgRetryCounterCache: retryCache,
    browser: [BOT_NAME, 'Chrome', '1.0'],
    // Lets Baileys resend messages it stored, when WhatsApp asks for a retry.
    getMessage: async (key) => msgCache.get(`${id}:${key.id}`)?.message || undefined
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
    for (const m of messages) {
      globalThis.__seen = globalThis.__seen || [];
      globalThis.__seen.push(`${type}|${m.key?.fromMe ? 'me' : 'in'}|${(m.key?.id || '').slice(-6)}|${Object.keys(m.message || {})[0] || 'NO-MSG'}`);
      if (globalThis.__seen.length > 15) globalThis.__seen.shift();

      // Record view-once arrivals and whether their media keys were present.
      {
        const top = m.message || {};
        const vo = top.viewOnceMessage?.message || top.viewOnceMessageV2?.message || top.viewOnceMessageV2Extension?.message || top;
        const mt = vo.imageMessage ? 'imageMessage' : vo.videoMessage ? 'videoMessage' : null;
        const isVo = !!(top.viewOnceMessage || top.viewOnceMessageV2 || top.viewOnceMessageV2Extension || (mt && vo[mt]?.viewOnce));
        if (isVo) {
          const node = mt ? vo[mt] : {};
          globalThis.__vo = globalThis.__vo || [];
          globalThis.__vo.push(`${m.key?.id?.slice(-6)}|${type}|${m.key?.fromMe ? 'me' : 'in'}|${mt || '-'}|key:${!!node.mediaKey}|path:${!!node.directPath}|url:${!!node.url}`);
          if (globalThis.__vo.length > 10) globalThis.__vo.shift();
        }
      }

      // Empty placeholder from someone else: ask WhatsApp to send the content again.
      if (!m.message && m.key?.id) {
        sock.requestPlaceholderResend?.(m.key)
          .then((rid) => log(`[${id}] placeholder resend requested ${m.key.id.slice(-6)} (${rid})`))
          .catch((e) => log(`[${id}] placeholder resend failed: ${e.message}`));
      }

      rememberMessage(id, m);
      // 'notify' = messages from others. 'append' = messages the person typed from their own phone.
      const ok = type === 'notify' || (type === 'append' && m.key.fromMe);
      if (!ok || !m.key || sentIds.has(m.key.id)) continue;
      handleMessage(id, sock, m).catch((e) => log(`[${id}] cmd error: ${e.message}`));
    }
  });

  // Welcome and goodbye messages when members join or leave.
  sock.ev.on('group-participants.update', async ({ id: gjid, participants, action }) => {
    try {
      if (action !== 'add' && action !== 'remove') return;
      const on = (await cachedGet(`${action === 'add' ? 'welcome' : 'goodbye'}:${id}:${gjid}`)) === 'on';
      if (!on) return;
      const meta = await sock.groupMetadata(gjid).catch(() => null);
      const name = meta?.subject || 'this group';
      const mentions = participants.map((p) => (typeof p === 'string' ? p : p.id));
      const tags = mentions.map((p) => '@' + numOf(p)).join(' ');
      const text = action === 'add' ? `👋 Welcome ${tags} to *${name}*!` : `👋 Goodbye ${tags}.`;
      await sock.sendMessage(gjid, { text, mentions });
    } catch (e) {
      log(`[${id}] welcome/goodbye: ${e.message}`);
    }
  });

  // WhatsApp often sends the media details in a later update, so cache those too.
  sock.ev.on('messages.update', (updates) => {
    for (const u of updates) {
      if (u.key?.id && u.update?.message) rememberMessage(id, { key: u.key, message: u.update.message });
    }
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
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const JOKES = [
  "Why don't skeletons fight each other? They don't have the guts.",
  'I asked my phone for a joke. It said "low battery".',
  'Why did the scarecrow win an award? He was outstanding in his field.',
  'My wallet is like an onion. Opening it makes me cry.',
  'I would tell you a joke about the ceiling, but it is too high.'
];
const QUOTES = [
  'Small steps every day add up to big results.',
  'Do not wait for the perfect moment. Take the moment and make it perfect.',
  'Your future is created by what you do today.',
  'Be yourself; everyone else is already taken.'
];
const MOTIVATION = [
  'You are closer than you think. Keep going.',
  'Discipline beats motivation. Show up anyway.',
  'Progress, not perfection.'
];

// Simple text replies, built in. Edit them in code, or add more in the database under "commands".
const TEXT_COMMANDS = [
  { name: 'rules', reply: 'Group rules: respect everyone, no spam, no insults. Admins decide the rest.' },
  { name: 'about', reply: `${'LËGĒNDÃRY BØT'} — a WhatsApp bot for groups and fun. Type .menu to see commands.` },
  { name: 'thanks', reply: 'You are welcome! 🙏' },
  { name: 'goodmorning', reply: 'Good morning! ☀️ Have a blessed day.' },
  { name: 'goodnight', reply: 'Good night! 🌙 Rest well.' },
  { name: 'goodafternoon', reply: 'Good afternoon! 🌤️' },
  { name: 'welcome', reply: 'Welcome to the group! 🎉 Say hi and read the rules with .rules' },
  { name: 'bye', reply: 'Bye for now! 👋' },
  { name: 'wow', reply: 'Wow! 😮' },
  { name: 'sorry', reply: 'No problem at all. 🙂' }
];

const builtins = {
  ping: {
    desc: 'Check the bot response speed',
    run: async ({ sock, m, reply }) => {
      const start = performance.now();
      await reply('```pinging...```');
      const ms = Math.round(performance.now() - start);
      const bar = ms < 100 ? '🟢' : ms < 300 ? '🟡' : '🔴';
      await reply(
        `\`\`\`┏ PING ┓\`\`\`\n` +
        `\`\`\`${bar} Pong! ${ms}ms\`\`\``
      );
    }
  },
  alive: {
    desc: 'Bot status and system info',
    run: async ({ reply }) => {
      const os = require('os');
      const uptime = uptimeText();
      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const usedMem = totalMem - freeMem;
      const fmtMem = (b) => {
        const mb = b / (1024 * 1024);
        return mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : mb.toFixed(0) + ' MB';
      };
      const now = new Date();
      const time = now.toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos' });
      const date = now.toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' });
      await reply(
        `\`\`\`┏━━━ ${BOT_NAME} ━━━┓\`\`\`\n` +
        `\`\`\`\n` +
        ` ✇ ▸ Status  : Online ✅\n` +
        ` ✇ ▸ Uptime  : ${uptime}\n` +
        ` ✇ ▸ Memory  : ${fmtMem(usedMem)} / ${fmtMem(totalMem)}\n` +
        ` ✇ ▸ Time    : ${time}\n` +
        ` ✇ ▸ Date    : ${date}\n` +
        ` ✇ ▸ Owner   : Praise Ayantunde\n` +
        `\`\`\`\n` +
        `\`\`\`┗━━━━━━━━━━━━━━━━━━┛\`\`\``
      );
    }
  },
  menu: { desc: 'List all commands', run: menuRun },
  owner: { desc: 'Owner info', run: async ({ reply }) => reply(`👑 Bot by Praise Ayantunde\n${SUPPORT_LINK}`) },
  support: { desc: 'Support group link', run: async ({ reply }) => reply(`💬 Support group:\n${SUPPORT_LINK}`) },
  jid: { desc: 'Show this chat id', run: async ({ m, reply }) => reply(m.key.remoteJid) },
  time: {
    desc: 'Current time in Lagos',
    run: async ({ reply }) => reply('🕒 ' + new Date().toLocaleString('en-GB', { timeZone: 'Africa/Lagos' }))
  },
  mode: {
    desc: 'Owner only: .mode private | .mode public',
    run: async ({ id, m, args, reply }) => {
      if (!m.key.fromMe) return; // only the owner's number can change it
      const choice = (args[0] || '').toLowerCase();
      if (choice !== 'private' && choice !== 'public') {
        return reply(`Current mode: *${await getMode(id)}*\nUse: ${PREFIX}mode private  or  ${PREFIX}mode public`);
      }
      await db(['SET', `mode:${id}`, choice]);
      modeCache.delete(id);
      await reply(`✅ Mode set to *${choice}*.`);
    }
  },
  flip: { desc: 'Flip a coin', run: async ({ reply }) => reply(Math.random() < 0.5 ? '🪙 Heads' : '🪙 Tails') },
  dice: { desc: 'Roll a dice', run: async ({ reply }) => reply('🎲 ' + (1 + Math.floor(Math.random() * 6))) },
  rand: {
    desc: 'Random number: .rand 1 100',
    run: async ({ args, reply }) => {
      const a = parseInt(args[0], 10) || 1;
      const b = parseInt(args[1], 10) || 100;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      await reply('🔢 ' + (lo + Math.floor(Math.random() * (hi - lo + 1))));
    }
  },
  choose: {
    desc: 'Pick one: .choose a|b|c',
    run: async ({ args, reply }) => {
      const opts = args.join(' ').split('|').map((s) => s.trim()).filter(Boolean);
      await reply(opts.length ? '🎯 ' + opts[Math.floor(Math.random() * opts.length)] : 'Use: .choose a|b|c');
    }
  },
  calc: {
    desc: 'Calculator: .calc 2+2*3',
    run: async ({ args, reply }) => {
      const expr = args.join(' ').trim();
      if (!expr || !/^[0-9+\-*/().%\s]+$/.test(expr)) return reply('Use numbers and + - * / ( ) only. Example: .calc 2+2*3');
      try {
        const result = Function(`"use strict"; return (${expr});`)();
        await reply(`🧮 ${expr} = ${result}`);
      } catch (e) {
        await reply('Could not calculate that.');
      }
    }
  },
  echo: { desc: 'Repeat text', run: async ({ args, reply }) => reply(args.join(' ') || 'Give me something to repeat.') },
  reverse: { desc: 'Reverse text', run: async ({ args, reply }) => reply([...args.join(' ')].reverse().join('') || 'Give me text.') },
  upper: { desc: 'UPPERCASE text', run: async ({ args, reply }) => reply(args.join(' ').toUpperCase() || 'Give me text.') },
  lower: { desc: 'lowercase text', run: async ({ args, reply }) => reply(args.join(' ').toLowerCase() || 'Give me text.') },
  count: {
    desc: 'Count words',
    run: async ({ args, reply }) => reply(`📝 ${args.join(' ').split(/\s+/).filter(Boolean).length} word(s)`)
  },
  date: {
    desc: "Today's date",
    run: async ({ reply }) => reply('📅 ' + new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
  },
  joke: { desc: 'Random joke', run: async ({ reply }) => reply('😂 ' + pick(JOKES)) },
  quote: { desc: 'Random quote', run: async ({ reply }) => reply('💭 ' + pick(QUOTES)) },
  motivate: { desc: 'Motivation', run: async ({ reply }) => reply('🔥 ' + pick(MOTIVATION)) },
  tagall: {
    desc: 'Mention everyone in a group',
    run: async ({ sock, m, args, reply }) => {
      const jid = m.key.remoteJid;
      if (!jid.endsWith('@g.us')) return reply('Use this command inside a group.');
      const meta = await sock.groupMetadata(jid);
      const ids = meta.participants.map((p) => p.id);
      const text = (args.join(' ') || '📢 Attention everyone') + '\n\n' + ids.map((p) => '@' + p.split('@')[0]).join(' ');
      await sock.sendMessage(jid, { text, mentions: ids }, { quoted: m });
    }
  },
  groupinfo: {
    desc: 'Group details',
    run: async ({ sock, m, reply }) => {
      const jid = m.key.remoteJid;
      if (!jid.endsWith('@g.us')) return reply('Use this command inside a group.');
      const meta = await sock.groupMetadata(jid);
      await reply(`👥 *${meta.subject}*\nMembers: ${meta.participants.length}\n\n${meta.desc || 'No description.'}`);
    }
  },
  grouplink: {
    desc: 'Group invite link',
    run: async ({ sock, m, reply }) => {
      const jid = m.key.remoteJid;
      if (!jid.endsWith('@g.us')) return reply('Use this command inside a group.');
      const code = await sock.groupInviteCode(jid);
      await reply('🔗 https://chat.whatsapp.com/' + code);
    }
  },
  '8ball': {
    desc: 'Ask the magic 8-ball',
    run: async ({ reply }) => {
      const answers = ['Yes', 'No', 'Maybe', 'Definitely', 'Ask again later', 'Very doubtful'];
      await reply('🎱 ' + answers[Math.floor(Math.random() * answers.length)]);
    }
  },

  // ── Kord-ported misc commands ──
  pickgroup: {
    cat: 'Group', desc: 'Pick a random group member for a reason (.pickgroup to clean)',
    run: async ({ sock, m, args, reply }) => {
      const jid = m.key.remoteJid;
      if (!jid.endsWith('@g.us')) return reply('_Use this command inside a group._');
      if (!args.length) return reply(`_Provide a reason! Example: ${PREFIX}pickgroup to clean_`);
      const meta = await sock.groupMetadata(jid);
      const p = meta.participants;
      const chosen = p[Math.floor(Math.random() * p.length)].id;
      const num = chosen.split('@')[0];
      await sock.sendMessage(jid, {
        text: `The ${args.join(' ')} person here is: @${num}`,
        mentions: [chosen]
      }, { quoted: m });
    }
  },

  ebinary: {
    cat: 'Tools', desc: 'Encode text to binary (.ebinary hello)',
    run: async ({ reply, args }) => {
      if (!args.length) return reply('_Provide text to encode!_');
      const bin = args.join(' ').split('').map(c => c.charCodeAt(0).toString(2).padStart(8, '0')).join(' ');
      await reply(`\`\`\`┏ BINARY ENCODE ┓\`\`\`\n\`\`\`${bin}\`\`\``);
    }
  },

  dbinary: {
    cat: 'Tools', desc: 'Decode binary to text (.dbinary 01101000 01101001)',
    run: async ({ reply, args }) => {
      if (!args.length) return reply('_Provide binary to decode!_');
      try {
        const text = args.join(' ').split(' ').map(b => String.fromCharCode(parseInt(b, 2))).join('');
        await reply(`\`\`\`┏ BINARY DECODE ┓\`\`\`\n\`\`\`${text}\`\`\``);
      } catch { await reply('_Invalid binary input_'); }
    }
  },

  // ── Media / WhatsApp commands ──

  vv: {
    cat: 'Media', desc: 'Reveal a view-once photo or video (.vv)',
    run: async ({ id, sock, reply, getQuoted, sendMedia, react }) => {
      const q = getQuoted();
      if (!q) return reply('_Reply to a view-once message._');

      let cached = msgCache.get(`${id}:${q.key.id}`);
      let fallback = false;
      if (!cached) {
        cached = findRecentViewOnce(id, q.key.remoteJid);
        fallback = !!cached;
      }
      const source = cached?.message || q.message || {};
      const key = cached?.key || q.key;

      // unwrap disappearing-messages layer if present
      let msg = source;
      if (msg.ephemeralMessage) msg = msg.ephemeralMessage.message || {};

      // unwrap view-once layer (any version)
      const inner =
        msg.viewOnceMessageV2?.message ||
        msg.viewOnceMessageV2Extension?.message ||
        msg.viewOnceMessage?.message ||
        msg;

      const type = inner.imageMessage ? 'image' : inner.videoMessage ? 'video' : inner.audioMessage ? 'audio' : null;

      // Debug info, sent back to the chat.
      const mediaNode = inner[type + 'Message'] || {};
      const recent = [...msgCache.keys()].slice(-3).map((k) => k.split(':').pop()).join(', ');
      const debug =
        `\n\n_Debug:_\n` +
        `target id: ${q.key.id}\n` +
        `cache: ${cached ? (fallback ? 'FALLBACK (newest view-once in chat)' : 'HIT') : 'MISS'} (size ${msgCache.size})\n` +
        `last 3 cached ids: ${recent || '-'}\n` +
        `outer keys: ${Object.keys(msg).join(', ') || '-'}\n` +
        `inner keys: ${Object.keys(inner).join(', ') || '-'}\n` +
        `type: ${type || 'none'}\n` +
        `has directPath: ${!!mediaNode.directPath}\n` +
        `has mediaKey: ${!!mediaNode.mediaKey}\n` +
        `has url: ${!!mediaNode.url}\n` +
        `seen (last 15 upserts): ${(globalThis.__seen || []).join(' ; ') || 'none'}\n` +
        `view-once arrivals: ${(globalThis.__vo || []).join(' ; ') || 'none'}`;

      if (!type) return reply('_Reply to a view-once photo, video or audio._' + debug);

      try {
        await react('🔓').catch(() => {});
        const buffer = await dl(sock, { message: inner, key });
        const caption = inner.imageMessage?.caption || inner.videoMessage?.caption || '';
        await sendMedia(buffer, type, { caption });
      } catch (e) {
        log('vv error', e.message, e.stack);
        await reply(`_Could not reveal that view-once._\n\nError: ${e.message}` + debug);
      }
    }
  },

  s: {
    cat: 'Media', desc: 'Convert image/video to sticker (.s or .s packname | author)',
    run: async ({ sock, m, args, reply, getQuoted, sendMedia, react }) => {
      const q = getQuoted();
      const hasImg = m.message?.imageMessage;
      const hasVid = m.message?.videoMessage;
      const qHasImg = q?.message?.imageMessage;
      const qHasVid = q?.message?.videoMessage;

      if (!hasImg && !hasVid && !qHasImg && !qHasVid)
        return reply('_Reply to a photo or short video to make a sticker._');

      await react('🎨');

      try {
        const target = (hasImg || hasVid) ? m : { message: q.message, key: q.key };
        const buffer = await dl(sock, target);

        // try wa-sticker-formatter; fall through to raw if unavailable
        try {
          const { Sticker, StickerTypes } = require('wa-sticker-formatter');
          const pack = args.join(' ').split(/[,;|]/)[0]?.trim() || BOT_NAME;
          const author = args.join(' ').split(/[,;|]/)[1]?.trim() || 'Praise';
          const stk = new Sticker(buffer, {
            pack,
            author,
            type: StickerTypes.DEFAULT,
            quality: 50
          });
          const stkBuf = await stk.toBuffer();
          await sendMedia(stkBuf, 'sticker');
        } catch {
          // wa-sticker-formatter not installed yet — send raw webp
          await sendMedia(buffer, 'sticker');
        }
      } catch (e) {
        log('sticker error', e.message);
        await reply('_Could not make sticker. Make sure you reply to a photo or short video._');
      }
    }
  },

  sticker: {
    cat: 'Media', desc: 'Alias for .s',
    run: null // set after builtins block
  },

  toimg: {
    cat: 'Media', desc: 'Convert a sticker to image (.toimg)',
    run: async ({ sock, m, reply, getQuoted, sendMedia, react }) => {
      const q = getQuoted();
      if (!q?.message?.stickerMessage) return reply('_Reply to a sticker._');
      await react('🖼️');
      try {
        const buffer = await dl(sock, { message: q.message, key: q.key });
        await sendMedia(buffer, 'image');
      } catch (e) {
        log('toimg error', e.message);
        await reply('_Could not convert sticker._');
      }
    }
  },

  del: {
    cat: 'Media', desc: 'Delete a replied message (.del)',
    run: async ({ sock, m, reply, getQuoted, chat }) => {
      const q = getQuoted();
      if (!q) return reply('_Reply to a message to delete it._');
      try {
        await sock.sendMessage(chat, { delete: q.key });
      } catch (e) {
        log('del error', e.message);
        await reply('_Could not delete that message._');
      }
    }
  },

  save: {
    cat: 'Media', desc: 'Save a status or media you reply to (.save)',
    run: async ({ id, sock, reply, getQuoted, sendMedia, react }) => {
      const q = getQuoted();
      if (!q) return reply('_Reply to a status or media message to save it._');

      // Prefer the full copy the bot cached when the message arrived.
      const cached = msgCache.get(`${id}:${q.key.id}`);
      const source = cached?.message || q.message || {};
      const key = cached?.key || q.key;

      let msg = source;
      if (msg.ephemeralMessage) msg = msg.ephemeralMessage.message || {};

      const inner =
        msg.viewOnceMessageV2?.message ||
        msg.viewOnceMessageV2Extension?.message ||
        msg.viewOnceMessage?.message ||
        msg;

      const type = inner.imageMessage ? 'image' : inner.videoMessage ? 'video' : inner.audioMessage ? 'audio' : null;
      if (!type) return reply('_That message has no photo, video or audio to save._');

      try {
        await react('💾').catch(() => {});
        const buffer = await dl(sock, { message: inner, key });
        const caption = inner.imageMessage?.caption || inner.videoMessage?.caption || '';
        const ownerDm = sock.user.id.split(':')[0].split('@')[0] + '@s.whatsapp.net';
        const payload = type === 'image' ? { image: buffer, caption }
                      : type === 'video' ? { video: buffer, caption }
                      : { audio: buffer, mimetype: 'audio/mp4' };
        await sock.sendMessage(ownerDm, payload);
        if (q.key.remoteJid !== ownerDm) await reply('_Saved. Sent to your DM._');
      } catch (e) {
        log('save error', e.message);
        const hint = cached
          ? ''
          : '\n\nThe bot did not see this message when it was posted, so it has no full copy.';
        await reply(`_Could not save that._\n\nError: ${e.message}${hint}`);
      }
    }
  },

  photo: {
    cat: 'Media', desc: 'Turn a replied sticker into a picture (.photo)',
    run: async ({ id, sock, m, reply, getQuoted, react, chat }) => {
      const q = getQuoted();
      if (!q) return reply('_Reply to a sticker to turn it into a picture._');
      const cached = msgCache.get(`${id}:${q.key.id}`);
      const message = cached?.message || q.message || {};
      const key = cached?.key || q.key;
      if (!message.stickerMessage) return reply('_Reply to a sticker to turn it into a picture._');
      try {
        await react('🖼️').catch(() => {});
        const webp = await dl(sock, { message: { stickerMessage: message.stickerMessage }, key });
        const png = await require('sharp')(webp).png().toBuffer();
        await sock.sendMessage(chat, { image: png }, { quoted: m });
      } catch (e) {
        log('photo error', e.message);
        await reply(`_Could not turn that sticker into a picture._\n\nError: ${e.message}`);
      }
    }
  },

  audiosticker: {
    cat: 'Media', desc: 'Reply to a video to send it with its sound (.audiosticker)',
    run: async ({ id, sock, m, reply, getQuoted, react, chat }) => {
      const q = getQuoted();
      if (!q) return reply('_Reply to a video to send it with its sound._');
      const cached = msgCache.get(`${id}:${q.key.id}`);
      const message = cached?.message || q.message || {};
      const key = cached?.key || q.key;
      const vid = message.videoMessage;
      if (!vid) return reply('_Reply to a video to send it with its sound._');
      try {
        await react('🎬').catch(() => {});
        const buffer = await dl(sock, { message: { videoMessage: vid }, key });
        await sock.sendMessage(chat, { video: buffer, caption: vid.caption || '', mimetype: 'video/mp4' }, { quoted: m });
      } catch (e) {
        log('audiosticker error', e.message);
        await reply(`_Could not send that video._\n\nError: ${e.message}`);
      }
    }
  },

  setmod: {
    cat: 'Main', desc: 'Owner: add sudo users (.setmod 2348012345678)',
    run: async ({ id, m, args, reply }) => {
      if (!m.key.fromMe) return; // owner only
      const nums = targetsOf(m, args).map(numOf);
      if (!nums.length) return reply(`_Give a number or mention. Example: ${PREFIX}setmod 2348012345678_`);
      const list = [...new Set([...(await sudoList(id)), ...nums])];
      await db(['SET', `sudo:${id}`, JSON.stringify(list)]);
      await reply(`✅ Sudo updated. Sudo users: ${list.length}`);
    }
  },
  delmod: {
    cat: 'Main', desc: 'Owner: remove sudo users (.delmod 2348012345678)',
    run: async ({ id, m, args, reply }) => {
      if (!m.key.fromMe) return; // owner only
      const nums = targetsOf(m, args).map(numOf);
      if (!nums.length) return reply(`_Give a number or mention. Example: ${PREFIX}delmod 2348012345678_`);
      const list = (await sudoList(id)).filter((n) => !nums.includes(n));
      await db(['SET', `sudo:${id}`, JSON.stringify(list)]);
      await reply(`✅ Removed. Sudo users: ${list.length}`);
    }
  },
  sudolist: {
    cat: 'Main', desc: 'Owner: show sudo users (.sudolist)',
    run: async ({ id, m, reply }) => {
      if (!m.key.fromMe) return; // owner only
      const list = await sudoList(id);
      await reply(list.length ? `👑 *Sudo users*\n\n${list.map((n) => '• ' + n).join('\n')}` : '_No sudo users yet._');
    }
  },

  antispam: {
    cat: 'Group', desc: 'Stop members who send too many messages: .antispam on | off',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const choice = (c.args[0] || '').toLowerCase();
      if (choice !== 'on' && choice !== 'off') return c.reply(`_Use: ${PREFIX}antispam on  or  ${PREFIX}antispam off_`);
      await setFlag(`antispam:${c.id}:${g.jid}`, choice === 'on' ? 'on' : null);
      await c.reply(choice === 'on' ? '🛡️ Anti-spam is on.' : '🛡️ Anti-spam is off.');
    }
  },
  antiword: {
    cat: 'Group', desc: 'Block words: .antiword add|remove|list|clear [word]',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const key = `antiword:${c.id}:${g.jid}`;
      const list = (await cachedGet(key)) ? JSON.parse(await cachedGet(key)) : [];
      const action = (c.args[0] || '').toLowerCase();
      const word = c.args.slice(1).join(' ').toLowerCase().trim();
      if (action === 'add' && word) {
        const next = [...new Set([...list, word])];
        await setFlag(key, JSON.stringify(next));
        return c.reply(`✅ Blocked: ${word}`);
      }
      if (action === 'remove' && word) {
        const next = list.filter((w) => w !== word);
        await setFlag(key, next.length ? JSON.stringify(next) : null);
        return c.reply(`✅ Removed: ${word}`);
      }
      if (action === 'clear') { await setFlag(key, null); return c.reply('✅ Blocked words cleared.'); }
      if (action === 'list') return c.reply(list.length ? `🚫 *Blocked words*\n\n${list.map((w) => '• ' + w).join('\n')}` : '_No blocked words yet._');
      return c.reply(`_Use: ${PREFIX}antiword add <word>, remove <word>, list or clear_`);
    }
  },
  warn: {
    cat: 'Group', desc: 'Warn a member; 3 warnings removes them (.warn)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const t = targetsOf(c.m, c.args);
      if (!t.length) return c.reply('_Reply to or mention the member to warn._');
      const out = [];
      for (const jid of t) {
        const key = `warn:${c.id}:${g.jid}:${numOf(jid)}`;
        const count = await db(['INCR', key]);
        if (count >= 3) {
          await c.sock.groupParticipantsUpdate(g.jid, [jid], 'remove');
          await db(['DEL', key]);
          out.push(`@${numOf(jid)} removed after 3 warnings.`);
        } else {
          out.push(`@${numOf(jid)} warned (${count}/3).`);
        }
      }
      await c.sock.sendMessage(g.jid, { text: out.join('\n'), mentions: t }, { quoted: c.m });
    }
  },
  warnings: {
    cat: 'Group', desc: 'Show a member\'s warnings (.warnings)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const t = targetsOf(c.m, c.args);
      if (!t.length) return c.reply('_Reply to or mention the member._');
      const lines = [];
      for (const jid of t) {
        const n = (await db(['GET', `warn:${c.id}:${g.jid}:${numOf(jid)}`])) || 0;
        lines.push(`@${numOf(jid)}: ${n}/3`);
      }
      await c.sock.sendMessage(g.jid, { text: lines.join('\n'), mentions: t }, { quoted: c.m });
    }
  },
  setwelcome: {
    cat: 'Group', desc: 'Welcome new members: .setwelcome on | off',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const on = (c.args[0] || '').toLowerCase() === 'on';
      await setFlag(`welcome:${c.id}:${g.jid}`, on ? 'on' : null);
      await c.reply(on ? '👋 Welcome messages are on.' : '👋 Welcome messages are off.');
    }
  },
  setgoodbye: {
    cat: 'Group', desc: 'Say goodbye to leaving members: .setgoodbye on | off',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const on = (c.args[0] || '').toLowerCase() === 'on';
      await setFlag(`goodbye:${c.id}:${g.jid}`, on ? 'on' : null);
      await c.reply(on ? '👋 Goodbye messages are on.' : '👋 Goodbye messages are off.');
    }
  },
  tts: {
    cat: 'Tools', desc: 'Turn text into a voice note (.tts hello there)',
    run: async ({ sock, m, args, reply, chat }) => {
      const text = args.join(' ').trim();
      if (!text) return reply(`_Usage: ${PREFIX}tts hello there_`);
      try {
        const url = require('google-tts-api').getAudioUrl(text.slice(0, 200), { lang: 'en', slow: false, host: 'https://translate.google.com' });
        const res = await fetch(url);
        if (!res.ok) throw new Error('voice service returned ' + res.status);
        const buf = Buffer.from(await res.arrayBuffer());
        await sock.sendMessage(chat, { audio: buf, mimetype: 'audio/mpeg', ptt: true }, { quoted: m });
      } catch (e) {
        log('tts error', e.message);
        await reply(`_Could not make the voice note._\n\nError: ${e.message}`);
      }
    }
  },

  kick: {
    cat: 'Group', desc: 'Remove a member: reply to them or mention them (.kick)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const t = targetsOf(c.m, c.args);
      if (!t.length) return c.reply('_Reply to or mention the member to remove._');
      await c.sock.groupParticipantsUpdate(g.jid, t, 'remove');
      await c.reply('✅ Removed.');
    }
  },
  add: {
    cat: 'Group', desc: 'Add a member by number: .add 2348012345678',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const t = c.args.map((a) => a.replace(/\D/g, '')).filter((d) => d.length >= 7).map((d) => d + '@s.whatsapp.net');
      if (!t.length) return c.reply('_Give a number. Example: .add 2348012345678_');
      await c.sock.groupParticipantsUpdate(g.jid, t, 'add');
      await c.reply('✅ Added.');
    }
  },
  promote: {
    cat: 'Group', desc: 'Make a member admin (.promote)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const t = targetsOf(c.m, c.args);
      if (!t.length) return c.reply('_Reply to or mention the member._');
      await c.sock.groupParticipantsUpdate(g.jid, t, 'promote');
      await c.reply('✅ Promoted.');
    }
  },
  demote: {
    cat: 'Group', desc: 'Remove admin from a member (.demote)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const t = targetsOf(c.m, c.args);
      if (!t.length) return c.reply('_Reply to or mention the admin._');
      await c.sock.groupParticipantsUpdate(g.jid, t, 'demote');
      await c.reply('✅ Demoted.');
    }
  },
  mute: {
    cat: 'Group', desc: 'Only admins can send messages (.mute)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      await c.sock.groupSettingUpdate(g.jid, 'announcement');
      await c.reply('🔇 Group muted. Only admins can send messages.');
    }
  },
  unmute: {
    cat: 'Group', desc: 'Everyone can send messages (.unmute)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      await c.sock.groupSettingUpdate(g.jid, 'not_announcement');
      await c.reply('🔊 Group unmuted.');
    }
  },
  lock: {
    cat: 'Group', desc: 'Only admins can change group info (.lock)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      await c.sock.groupSettingUpdate(g.jid, 'locked');
      await c.reply('🔒 Group info locked.');
    }
  },
  unlock: {
    cat: 'Group', desc: 'Everyone can change group info (.unlock)',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      await c.sock.groupSettingUpdate(g.jid, 'unlocked');
      await c.reply('🔓 Group info unlocked.');
    }
  },
  antilink: {
    cat: 'Group', desc: 'Delete links from non-admins: .antilink on | off',
    run: async (c) => {
      const g = await modGuard(c); if (!g) return;
      const choice = (c.args[0] || '').toLowerCase();
      if (choice !== 'on' && choice !== 'off') return c.reply(`_Use: ${PREFIX}antilink on  or  ${PREFIX}antilink off_`);
      if (choice === 'on') await db(['SET', `antilink:${c.id}:${g.jid}`, 'on']);
      else await db(['DEL', `antilink:${c.id}:${g.jid}`]);
      antilinkCache.delete(`${c.id}|${g.jid}`);
      await c.reply(choice === 'on' ? '🛡️ Antilink is on. Links from non-admins will be deleted.' : '🛡️ Antilink is off.');
    }
  },

  forward: {
    cat: 'Media', desc: 'Forward a replied message to your DM (.forward)',
    run: async ({ sock, m, reply, getQuoted, chat }) => {
      const q = getQuoted();
      if (!q) return reply('_Reply to a message to forward it._');
      const ownerJid = sock.user?.id?.split(':')[0] + '@s.whatsapp.net' || '';
      if (!ownerJid) return reply('_Could not determine owner JID._');
      try {
        await sock.sendMessage(ownerJid, { forward: { key: q.key, message: q.message } });
        await reply('_Forwarded to your DM._');
      } catch (e) {
        log('forward error', e.message);
        await reply('_Could not forward that message._');
      }
    }
  }
};

// wire sticker alias to same run as s
builtins.sticker.run = builtins.s.run;

for (const c of TEXT_COMMANDS) {
  builtins[c.name] = { desc: 'Quick reply', run: async ({ reply }) => reply(c.reply) };
}

// Web-API commands from commands-api.js (these replace any built-in with the same name).
Object.assign(builtins, API_COMMANDS);

// ---------- menu (Kord-style layout) ----------
const CATEGORY_ORDER = ['Main', 'Media', 'Fun', 'Tools', 'Search', 'Convert', 'Group', 'Chat', 'Custom', 'Other'];
const CATEGORY = {
  Main: ['ping', 'alive', 'menu', 'owner', 'support', 'jid', 'time', 'date', 'mode'],
  Media: ['vv', 's', 'sticker', 'toimg', 'photo', 'audiosticker', 'del', 'forward', 'save'],
  Fun: ['flip', 'dice', 'rand', 'choose', '8ball', 'joke', 'quote', 'motivate'],
  Tools: ['calc', 'echo', 'reverse', 'upper', 'lower', 'count', 'ebinary', 'dbinary'],
  Group: ['tagall', 'groupinfo', 'grouplink', 'welcome', 'bye', 'rules', 'pickgroup'],
  Chat: ['about', 'thanks', 'goodmorning', 'goodnight', 'goodafternoon', 'wow', 'sorry']
};

function menuCategory(name, cmd) {
  if (cmd.cat) return cmd.cat;
  for (const [cat, names] of Object.entries(CATEGORY)) if (names.includes(name)) return cat;
  return remoteCommands[name] ? 'Custom' : 'Other';
}

function uptimeText() {
  const s = Math.floor((Date.now() - STARTED) / 1000);
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`;
}

async function menuRun({ m, reply }) {
  const seen = new Set();
  const groups = {};
  let total = 0;
  for (const [name, cmd] of Object.entries({ ...builtins, ...remoteCommands })) {
    if (seen.has(cmd)) continue;
    seen.add(cmd);
    total++;
    const cat = menuCategory(name, cmd);
    (groups[cat] = groups[cat] || []).push({ name, desc: cmd.desc || '' });
  }

  const now = new Date();
  const time = now.toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos' });
  const date = now.toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' });
  const os = require('os');
  const usedMem = ((os.totalmem() - os.freemem()) / (1024 * 1024)).toFixed(0);

  // header
  let text =
    `\`\`\`┌────═━┈ ${BOT_NAME} ┈━═────┐\`\`\`\n` +
    `\`\`\`\n` +
    ` ✇ ▸ User     : ${m.pushName || 'there'}\n` +
    ` ✇ ▸ Cmds     : ${total}\n` +
    ` ✇ ▸ Uptime   : ${uptimeText()}\n` +
    ` ✇ ▸ Memory   : ${usedMem} MB\n` +
    ` ✇ ▸ Time     : ${time}\n` +
    ` ✇ ▸ Prefix   : ${PREFIX}\n` +
    ` ✇ ▸ Owner    : Praise Ayantunde\n` +
    `\`\`\`\n` +
    `\`\`\`└────────═━┈┈━═────────┘\`\`\`\n`;

  // categories
  for (const cat of CATEGORY_ORDER) {
    const list = groups[cat];
    if (!list) continue;
    const sorted = list.sort((a, b) => a.name.localeCompare(b.name));
    text += `\n\`\`\`┏ ${cat.toUpperCase()} ┓\`\`\`\n`;
    text += `\`\`\`┍   ─┉─ • ─┉─    ┑\`\`\`\n`;
    for (const c of sorted) {
      text += `\`\`\`│ ${PREFIX}${c.name}\`\`\`\n`;
    }
    text += `\`\`\`┕    ─┉─ • ─┉─   ┙\`\`\`\n`;
  }

  text += `\n_Tip: Use ${PREFIX}menu to see all commands_\n`;
  text += `\n> © 2026 LËGĒNDÃRY LAB™`;
  await reply(text);
}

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

async function getMode(id) {
  const hit = modeCache.get(id);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.mode;
  const raw = await db(['GET', `mode:${id}`]);
  const mode = raw === 'public' ? 'public' : 'private'; // private is the default
  modeCache.set(id, { mode, at: Date.now() });
  return mode;
}

// ---------- moderation helpers ----------
const numOf = (j) => String(j || '').split('@')[0].split(':')[0];
const numsOf = (...vals) => vals.filter(Boolean).map(numOf);
// Every id form a group member may appear under (phone JID, LID, or phone number field).
function adminSet(meta) {
  const s = new Set();
  for (const p of meta.participants) {
    if (!p.admin) continue;
    for (const v of [p.id, p.phoneNumber, p.lid]) if (v) s.add(numOf(v));
  }
  return s;
}
const botIsAdmin = (sock, admins) => numsOf(sock.user?.id, sock.user?.lid).some((n) => admins.has(n));
const senderIsAdmin = (m, admins) => numsOf(m.key.participant, m.key.participantAlt, m.key.participantPn).some((n) => admins.has(n));
const LINK_RE = /(https?:\/\/|chat\.whatsapp\.com|www\.)\S+/i;
const antilinkCache = new Map(); // `${id}|${groupJid}` -> { on, at }

async function antilinkOn(id, groupJid) {
  const k = `${id}|${groupJid}`;
  const hit = antilinkCache.get(k);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.on;
  const on = (await db(['GET', `antilink:${id}:${groupJid}`])) === 'on';
  antilinkCache.set(k, { on, at: Date.now() });
  return on;
}

// ---------- sudo ----------
// Sudo users are trusted numbers. They can use the bot in private mode and the mod commands.
// Only the owner can add or remove them. The "," code runner stays owner-only.
const senderNum = (m) => numOf(m.key.participant || m.key.remoteJid);
async function sudoList(id) {
  const raw = await db(['GET', `sudo:${id}`]);
  return raw ? JSON.parse(raw) : [];
}
async function isSudo(id, m) {
  if (m.key.fromMe) return true;
  const list = await sudoList(id);
  return numsOf(m.key.participant, m.key.participantAlt, m.key.participantPn, m.key.remoteJid).some((n) => list.includes(n));
}

// Checks the sender is an admin, sudo or the owner, and the bot is an admin.
async function modGuard({ id, sock, m, reply }) {
  const jid = m.key.remoteJid;
  if (!jid.endsWith('@g.us')) { await reply('_Use this inside a group._'); return null; }
  const meta = await sock.groupMetadata(jid);
  const admins = adminSet(meta);
  if (!(await isSudo(id, m)) && !senderIsAdmin(m, admins)) { await reply('_Only group admins or sudo users can use this._'); return null; }
  if (!botIsAdmin(sock, admins)) {
    await reply(`_Make me an admin first._\n\nDebug: bot ids ${numsOf(sock.user?.id, sock.user?.lid).join(', ')} | group admins ${[...admins].join(', ')}`);
    return null;
  }
  return { jid, meta };
}

// Members to act on: mentioned people, the person you replied to, or numbers typed after the command.
function targetsOf(m, args) {
  const ctx = m.message?.extendedTextMessage?.contextInfo || m.message?.imageMessage?.contextInfo || {};
  let t = [...(ctx.mentionedJid || [])];
  if (!t.length && ctx.participant && ctx.quotedMessage) t = [ctx.participant];
  for (const a of args) {
    const d = a.replace(/\D/g, '');
    if (d.length >= 7) t.push(d + '@s.whatsapp.net');
  }
  return [...new Set(t)];
}


// ---------- feature flags (cached for a few minutes to save database calls) ----------
const flagCache = new Map();
async function cachedGet(key) {
  const hit = flagCache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.v;
  const v = await db(['GET', key]);
  flagCache.set(key, { v, at: Date.now() });
  return v;
}
async function setFlag(key, value) {
  if (value === null) await db(['DEL', key]); else await db(['SET', key, value]);
  flagCache.delete(key);
}

// Anti-spam: counts recent messages per member in each group.
const spamMap = new Map();
function spamHit(key) {
  const now = Date.now();
  const arr = (spamMap.get(key) || []).filter((t) => now - t < 5000);
  arr.push(now);
  spamMap.set(key, arr);
  return arr.length;
}

// Removes a bad message and tags the sender.
async function punish(sock, gjid, m, text) {
  const sender = m.key.participant || m.key.remoteJid;
  await sock.sendMessage(gjid, { delete: m.key }).catch(() => {});
  await sock.sendMessage(gjid, { text: `🚫 ${text} @${numOf(sender)}`, mentions: [sender] }).catch(() => {});
}

// Owner-only: runs JavaScript typed after the "," prefix and sends back the result.
// It has full access to the server (environment variables included), so only the owner can use it.
async function runEval(sock, m, code) {
  const util = require('util');
  const chat = m.key.remoteJid;
  const reply = (t) => sock.sendMessage(chat, { text: String(t).slice(0, 3500) }, { quoted: m });
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const fn = new AsyncFunction('sock', 'm', 'reply', 'chat', 'require', 'process', code);
    let out = await fn(sock, m, reply, chat, require, process);
    if (out === undefined) out = '✅ done';
    else if (typeof out !== 'string') out = util.inspect(out, { depth: 2 });
    await reply(out);
  } catch (e) {
    await reply('❌ ' + (e?.stack || e?.message || String(e)));
  }
}

async function handleMessage(id, sock, m) {
  if (!m.message) return;
  const text = getText(m).trim();
  // "," + code runs JavaScript, but only for the owner's own messages.
  if (text.startsWith(',')) {
    if (m.key.fromMe) await runEval(sock, m, text.slice(1));
    return;
  }
  // Anti-spam and anti-word, for members who are not admins or sudo.
  if (gjid.endsWith('@g.us') && !m.key.fromMe) {
    const spamOn = (await cachedGet(`antispam:${id}:${gjid}`)) === 'on';
    const rawWords = await cachedGet(`antiword:${id}:${gjid}`);
    const words = rawWords ? JSON.parse(rawWords) : [];
    if (spamOn || words.length) {
      const meta = await sock.groupMetadata(gjid);
      const admins = adminSet(meta);
      if (!senderIsAdmin(m, admins) && !(await isSudo(id, m)) && botIsAdmin(sock, admins)) {
        const low = text.toLowerCase();
        if (words.some((w) => w && low.includes(w.toLowerCase()))) {
          await punish(sock, gjid, m, 'That word is not allowed here.');
          return;
        }
        const sender = numOf(m.key.participant);
        if (spamOn && spamHit(`${id}|${gjid}|${sender}`) > 6) {
          await punish(sock, gjid, m, 'Slow down, you are sending messages too fast.');
          return;
        }
      }
    }
  }

  // Antilink: remove links posted by non-admins in groups where it is on.
  const gjid = m.key.remoteJid || '';
  if (gjid.endsWith('@g.us') && !m.key.fromMe && LINK_RE.test(text) && (await antilinkOn(id, gjid))) {
    const meta = await sock.groupMetadata(gjid);
    const admins = adminSet(meta);
    const sender = m.key.participant;
    if (!senderIsAdmin(m, admins) && !(await isSudo(id, m)) && botIsAdmin(sock, admins)) {
      await sock.sendMessage(gjid, { delete: m.key }).catch(() => {});
      await sock.sendMessage(gjid, { text: `🚫 Links are not allowed here, @${numOf(sender)}`, mentions: [sender] }).catch(() => {});
    }
    return;
  }
  if (!text.startsWith(PREFIX)) return;
  const [rawName, ...args] = text.slice(PREFIX.length).split(/\s+/);
  const name = (rawName || '').toLowerCase();
  const cmd = builtins[name] || remoteCommands[name];
  if (!cmd) return;
  // Private mode: only the owner's own number gets replies.
  if (name !== 'mode' && (await getMode(id)) === 'private' && !(await isSudo(id, m))) return;
  countCommand(name);
  const chat = m.key.remoteJid;
  const reply = async (t) => {
    const sent = await sock.sendMessage(chat, { text: t }, { quoted: m });
    if (sent?.key?.id) {
      sentIds.add(sent.key.id);
      if (sentIds.size > 5000) sentIds.clear();
    }
    return sent;
  };

  // sendMedia: send image/video/audio/sticker buffers
  const sendMedia = async (buffer, type, opts = {}) => {
    const payload = type === 'image'   ? { image: buffer, caption: opts.caption || '' }
                  : type === 'video'   ? { video: buffer, caption: opts.caption || '' }
                  : type === 'audio'   ? { audio: buffer, mimetype: 'audio/mp4', ptt: opts.ptt || false }
                  : type === 'sticker' ? { sticker: buffer }
                  : null;
    if (!payload) throw new Error('Unknown media type: ' + type);
    if (opts.viewOnce) payload.viewOnce = true;
    const sent = await sock.sendMessage(opts.to || chat, payload, { quoted: m });
    if (sent?.key?.id) { sentIds.add(sent.key.id); if (sentIds.size > 5000) sentIds.clear(); }
    return sent;
  };

  // react: send an emoji reaction to the command message
  const react = async (emoji) => {
    await sock.sendMessage(chat, { react: { text: emoji, key: m.key } });
  };

  // getQuoted: unwrap the quoted message object (raw WAMessage)
  const getQuoted = () => {
    const ctx = m.message?.extendedTextMessage?.contextInfo
             || m.message?.imageMessage?.contextInfo
             || m.message?.videoMessage?.contextInfo
             || m.message?.audioMessage?.contextInfo
             || m.message?.stickerMessage?.contextInfo
             || null;
    if (!ctx?.quotedMessage) return null;
    return {
      key: {
        remoteJid: chat,
        fromMe: ctx.participant === sock.user?.id,
        id: ctx.stanzaId,
        participant: ctx.participant
      },
      message: ctx.quotedMessage,
      sender: ctx.participant,
      mtype: Object.keys(ctx.quotedMessage)[0]
    };
  };

  await cmd.run({ id, sock, m, args, text, reply, sendMedia, react, getQuoted, chat });
}

// ---------- main loop ----------
async function syncSessions() {
  try {
    const ids = await listSessionIds();
    // A login that was removed (person paired again, or was deleted): stop running it.
    for (const [id, r] of running) {
      if (!ids.includes(id)) {
        running.delete(id);
        try { r.sock.end(undefined); } catch (e) { /* already closed */ }
        log(`[${id}] login removed, connection stopped`);
      }
    }
    for (const id of ids) {
      if (!running.has(id)) startSession(id).catch((e) => log(`[${id}] start failed: ${e.message}`));
    }
    db(['SET', 'stats:live', String(running.size), 'EX', '120']).catch(() => {});
  } catch (e) {
    log(`session sync failed: ${e.message}`);
  }
}

async function main() {
  await refreshRemoteCommands();
  await syncSessions();
  setInterval(syncSessions, 30 * 1000);
  setInterval(refreshRemoteCommands, 60 * 1000);
  setInterval(flushStats, 60 * 1000);
  log(`${BOT_NAME} multi-runner started with ${running.size} connection(s)`);
}

// Health page so the host sees the service is alive.
const PORT = process.env.PORT || 8080;
http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ ok: true, connections: running.size }));
}).listen(PORT, () => log(`health on ${PORT}`));

main().catch((e) => log('fatal', e));
process.on('SIGTERM', () => {
  // Railway sends this on redeploy: save the counters first.
  flushStats().finally(() => process.exit(0));
});
process.on('unhandledRejection', (r) => log('unhandledRejection:', r && r.message ? r.message : r));
process.on('uncaughtException', (e) => log('uncaughtException:', e && e.message ? e.message : e));
