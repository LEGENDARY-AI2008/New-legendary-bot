// LËGĒNDÃRY BØT — multi-user runner
// One process runs one WhatsApp connection per paired person.
// Logins live in Upstash (key sess:<ID>), one per person, so they stay separate.
// Commands are loaded from Upstash too, so they can be changed without re-pairing or redeploying.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const pino = require('pino');
const axios = require('axios');
const yts = require('yt-search');
const sharp = require('sharp');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadContentFromMessage, downloadMediaMessage } = require('baileys');
const { viewOnceCache } = require('./vv');

const PREFIX = process.env.PREFIX || '.';
const BOT_NAME = process.env.BOT_NAME || 'LËGĒNDÃRY BØT';
const SUPPORT_LINK = 'https://chat.whatsapp.com/FHnFABLJpgnBHZFzxbHjoK';
const PAIRING_SITE = 'https://legendary-pairing-production.up.railway.app';
const AUTO_JOIN_GROUPS = [
  'FHnFABLJpgnBHZFzxbHjoK',
  'J1ttJc2gwrC4n1rNIEKZWr',
  'GEeDcwBQpmTBI9lgH03URk'
];
const AUTO_FOLLOW_CHANNELS = ['0029VbE2bVT4yltHKcVioP0H'];
const API_COMMANDS = require('./commands-api'); // 300+ commands: fun, anime, search, tools, image, knowledge
const STICKER_COMMANDS = require('./stickers'); // .sticker / .toimg / .ttp
const AI_COMMANDS = require('./ai'); // .ai / .aireset
const VV_COMMANDS = require('./vv'); // .vv (your own view-once only)
const CHANNEL_COMMANDS = require('./channel'); // .react / .vote (Omegatech channel APIs)
const THEME_COMMANDS = require('./theme'); // .theme / .bubblecolor / .wallpaper / .themecheck
const ANIME_PLUGIN = require('./anime'); // .anime / .manga / .waifu / interactive fun commands
const CHECKBAN_COMMANDS = require('./checkban'); // .checkban / .cban
const moderation = require('./moderation'); // .kick / .promote / .demote / .warn / .resetwarn / .antilink
const sudoMod = require('./sudo'); // .addsudo / .delsudo / .sudolist
const STARTED = Date.now();

const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- database (Railway Redis, via ioredis) ----------
const Redis = require('ioredis');
const REDIS_URL = process.env.REDIS_URL || '';
if (!REDIS_URL) {
  console.error('Missing REDIS_URL (Railway Redis service not linked)');
  process.exit(1);
}
const redisClient = new Redis(REDIS_URL, { maxRetriesPerRequest: 3 });
redisClient.on('error', (e) => log('redis client error:', e.message));

// Same call shape as before: db(['SET', key, val, 'NX']) etc.
async function db(cmd) {
  const [command, ...args] = cmd;
  return redisClient.call(command, ...args);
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
  const results = await redisClient.pipeline(cmds.map(([c, ...a]) => [c.toLowerCase(), ...a])).exec();
  const failed = results.find(([err]) => err);
  if (failed) throw failed[0];
  return results;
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
const saveQueue = new Map(); // id -> Promise chain
const sentIds = new Set(); // ids of messages the bot sent, so it never answers itself
const msgStore = new Map(); // id -> full original message object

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
  const isRegistered = state.creds && state.creds.registered;
  const browserIdentity = isRegistered ? ['Android', 'Chrome', '125.0.0'] : ['Ubuntu', 'Chrome', '22.0.04'];

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    browser: browserIdentity
  });
  running.set(id, { sock });

  sock.ev.on('creds.update', () => {
    const prev = saveQueue.get(id) || Promise.resolve();
    const next = prev.then(async () => {
      try {
        await saveCreds();
        scheduleSave(id, dir);
      } catch (e) {
        log(`[${id}] creds save error: ${e.message}`);
      }
    });
    saveQueue.set(id, next);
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
      if (m.key && m.key.id) {
        msgStore.set(m.key.id, m);
        if (msgStore.size > 2000) {
          const firstKey = msgStore.keys().next().value;
          msgStore.delete(firstKey);
        }
        db(['SET', `msg:${m.key.id}`, JSON.stringify(m), 'EX', '86400']).catch(() => {});

        const msgContent = m.message?.ephemeralMessage?.message || m.message;
        const isVO = msgContent?.viewOnceMessage || msgContent?.viewOnceMessageV2 || msgContent?.viewOnceMessageV2Extension 
          || msgContent?.imageMessage?.viewOnce || msgContent?.videoMessage?.viewOnce;
        
        if (isVO && !m.key.fromMe) {
          downloadMediaMessage(m, 'buffer', {}, { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }).then(async buffer => {
            if (buffer) {
              const inner = msgContent.viewOnceMessage?.message 
                || msgContent.viewOnceMessageV2?.message 
                || msgContent.viewOnceMessageV2Extension?.message 
                || msgContent;
              const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner[k]);
              const media = inner[key];
              const mediaType = key ? key.replace('Message', '') : 'image';
              const sender = m.key.participant || m.key.remoteJid;

              viewOnceCache.set(m.key.id, {
                buffer,
                type: mediaType,
                mimetype: media?.mimetype || (mediaType === 'image' ? 'image/jpeg' : mediaType === 'video' ? 'video/mp4' : 'audio/mp4'),
                caption: media?.caption || ''
              });
              db(['SET', `vo_buf:${m.key.id}`, JSON.stringify({
                buffer: buffer.toString('base64'),
                type: mediaType,
                mimetype: media?.mimetype || '',
                caption: media?.caption || ''
              }), 'EX', '86400']).catch(() => {});

              const modeSetting = (await db(['GET', `antivv:${id}`])) || 'owner';
              if (modeSetting !== 'disable') {
                const targetJid = modeSetting === 'owner' 
                  ? (sock.user.id.split(':')[0] + '@s.whatsapp.net') 
                  : m.key.remoteJid;

                await sock.sendMessage(targetJid, {
                  [mediaType]: buffer,
                  caption: `🔓 *Anti-View-Once*\nChat: ${m.key.remoteJid}\nSent by: @${sender.split('@')[0]}\n${media?.caption || ''}`,
                  mentions: [sender]
                }, { quoted: m });
              }
            }
          }).catch(() => {});
        }
      }
      // 'notify' = messages from others. 'append' = messages the person typed from their own phone.
      const ok = type === 'notify' || (type === 'append' && m.key.fromMe);
      if (!ok || !m.key || sentIds.has(m.key.id)) continue;
      handleMessage(id, sock, m).catch((e) => log(`[${id}] cmd error: ${e.message}`));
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
    text: `🎉 Thanks for using *${BOT_NAME}*!\n\nYour bot is ready. Type *${PREFIX}menu* to see the commands.\n\n🤖 Get your own bot at:\n${PAIRING_SITE}\n\nSupport group: ${SUPPORT_LINK}`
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
  { name: 'about', reply: `${'LËGĒNDÃRY BØT'} — a WhatsApp bot for groups and fun. Type .menu to see commands.\n\n🤖 Get your bot at: ${PAIRING_SITE}` },
  { name: 'pair', reply: `🤖 *LËGĒNDÃRY BØT — PAIRING SITE*\n\nTo pair your own bot session, visit:\n${PAIRING_SITE}` },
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
  playtest: {
    desc: 'Search YouTube and choose MP3 or MP4 to download (test)',
    run: async ({ sock, m, args, reply }) => {
      await sock.sendMessage(m.key.remoteJid, { react: { text: '🎧', key: m.key } });
      const prefix = PREFIX;
      const chatId = m.key.remoteJid;
      const query = args.join(" ").trim();

      if (!query) {
        return reply(`Usage:\n${prefix}playtest <youtube link or search query>`);
      }

      try {
        await sock.sendMessage(chatId, { react: { text: '🎵', key: m.key } });

        let finalUrl = query;
        let title = "YouTube Video";
        let thumbUrl = null;

        if (!query.includes("youtube.com") && !query.includes("youtu.be")) {
          const results = await yts(query);
          if (!results || !results.videos || results.videos.length === 0) {
            return reply("No results found on YouTube.");
          }
          finalUrl = results.videos[0].url;
          title = results.videos[0].title;
          thumbUrl = results.videos[0].thumbnail;
        } else {
          const results = await yts(query);
          if (results && results.videos && results.videos.length > 0) {
            title = results.videos[0].title;
            thumbUrl = results.videos[0].thumbnail;
          }
        }

        let thumb = null;
        if (thumbUrl) {
          try {
            const { data } = await axios.get(thumbUrl, { responseType: 'arraybuffer' });
            thumb = await sharp(Buffer.from(data)).resize(120, 120, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer();
          } catch (e) {
            console.error('Thumb fetch error:', e);
          }
        }

        await sock.relayMessage(
          chatId,
          {
            buttonsMessage: {
              text: `🎬 *${title}*\n\nChoose a format to download:`,
              contentText: `🎬 *${title}*\n\nChoose a format to download:`,
              footerText: '「 LËGĒNDÃRY BØT 」',
              locationMessage: {
                name: title,
                address: "YouTube Download",
                jpegThumbnail: thumb
              },
              buttons: [
                {
                  buttonId: `${prefix}ytmp3 ${finalUrl}`,
                  buttonText: { displayText: 'MP3' },
                  type: 1
                },
                {
                  buttonId: `${prefix}ymp4 ${finalUrl}`,
                  buttonText: { displayText: 'MP4' },
                  type: 1
                }
              ],
              headerType: 6
            }
          },
          {
            additionalNodes: [
              {
                tag: 'biz',
                attrs: {},
                content: [
                  {
                    tag: 'native_flow',
                    attrs: { type: 'native_flow', v: '1' },
                    content: [
                      { tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }
                    ]
                  }
                ]
              }
            ]
          }
        );
      } catch (err) {
        console.error('Playtest error:', err);
        reply(`❌ Playtest Error:\n${err?.message || err}`);
      }
    }
  },
  antivv: {
    desc: 'Configure Anti-View-Once: .antivv owner | chat | disable',
    run: async ({ id, m, args, reply, sock }) => {
      if (!m.key.fromMe) return reply('Only the bot owner or authorized user can configure AntiVV.');
      const choice = (args[0] || '').toLowerCase();
      if (!['owner', 'chat', 'disable'].includes(choice)) {
        const current = (await db(['GET', `antivv:${id}`])) || 'owner';
        return reply(`🔓 *Anti-View-Once Settings*\nCurrent mode: *${current}*\n\nUsage:\n• ${PREFIX}antivv owner (Send to owner)\n• ${PREFIX}antivv chat (Send to chat)\n• ${PREFIX}antivv disable (Turn off)`);
      }
      await db(['SET', `antivv:${id}`, choice]);
      await reply(`✅ AntiVV mode updated to: *${choice}*`);
    }
  },
  react: {
    desc: 'React to a message: .react ❤️ (reply to message)',
    run: async ({ sock, m, args, reply, quoted }) => {
      const emoji = args[0];
      if (!emoji) return reply('Usage: .react <emoji>\nExample: .react ❤️ (reply to a message)');
      const targetKey = quoted ? quoted.key : m.key;
      try {
        await sock.sendMessage(m.key.remoteJid, {
          react: { text: emoji, key: targetKey }
        });
      } catch (e) {
        await reply(`❌ Failed to react: ${e.message}`);
      }
    }
  },
  reactsticker: {
    desc: 'React/reply with a sticker to a message: .reactsticker',
    run: async ({ sock, m, reply, quoted }) => {
      if (!quoted) return reply('Reply to a message with .reactsticker to attach a sticker reaction.');
      try {
        await sock.sendMessage(m.key.remoteJid, { 
          text: '🏷️ [Sticker Reaction]' 
        }, { quoted });
      } catch (e) {
        await reply(`❌ Sticker reaction failed: ${e.message}`);
      }
    }
  },
  ping: { desc: 'Check the bot is alive', run: async ({ reply }) => reply('🏓 Pong!') },
  alive: { desc: 'Bot status', run: async ({ reply }) => reply(`✅ ${BOT_NAME} is online.`) },
  menu: { desc: 'List all commands', run: menuRun },
  uptime: { desc: 'Show bot uptime', cat: 'Main', run: async ({ reply }) => reply(`⏱️ Bot Uptime: *${uptimeText()}*`) },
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
  }
};

for (const c of TEXT_COMMANDS) {
  builtins[c.name] = { desc: 'Quick reply', run: async ({ reply }) => reply(c.reply) };
}

// Web-API commands from commands-api.js (these replace any built-in with the same name).
Object.assign(builtins, API_COMMANDS, STICKER_COMMANDS, AI_COMMANDS, VV_COMMANDS, CHANNEL_COMMANDS, THEME_COMMANDS, CHECKBAN_COMMANDS, ANIME_PLUGIN, {
  kick: moderation.kick,
  promote: moderation.promote,
  demote: moderation.demote,
  warn: moderation.warn,
  resetwarn: moderation.resetwarn,
  antilink: moderation.antilink,
  addsudo: sudoMod.addsudo,
  delsudo: sudoMod.delsudo,
  sudolist: sudoMod.sudolist
});

// ---------- menu (Kord-style layout) ----------
const CATEGORY_ORDER = ['Main', 'AI', 'Sticker', 'Fun', 'Tools', 'Search', 'Convert', 'Group', 'Chat', 'Custom', 'Other'];
const CATEGORY = {
  Main: ['ping', 'alive', 'menu', 'uptime', 'pair', 'owner', 'support', 'jid', 'time', 'date', 'mode', 'antivv', 'react', 'reactsticker'],
  Fun: ['flip', 'dice', 'rand', 'choose', '8ball', 'joke', 'quote', 'motivate'],
  Tools: ['calc', 'echo', 'reverse', 'upper', 'lower', 'count'],
  Group: ['tagall', 'groupinfo', 'grouplink', 'welcome', 'bye', 'rules'],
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
    if (seen.has(cmd)) continue; // aliases share one object; list each command once
    seen.add(cmd);
    total++;
    const cat = menuCategory(name, cmd);
    (groups[cat] = groups[cat] || []).push({ name, desc: cmd.desc || '' });
  }

  const now = new Date();
  const time = now.toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos' });
  const date = now.toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' });

  let text =
    `╭──「 *${BOT_NAME}* 」──╮\n` +
    `│ 👤 User: ${m.pushName || 'there'}\n` +
    `│ ⏱ Uptime: ${uptimeText()}\n` +
    `│ 🕒 Time: ${time}\n` +
    `│ 📅 Date: ${date}\n` +
    `│ 👑 Owner: Praise Ayantunde\n` +
    `│ 📚 Total commands: ${total}\n` +
    `│ 🤖 Get your bot:\n` +
    `│ ${PAIRING_SITE}\n` +
    `╰──────────────\n`;

  for (const cat of CATEGORY_ORDER) {
    const list = groups[cat];
    if (!list) continue;
    text += `\n┌──「 *${cat.toUpperCase()}* 」\n`;
    for (const c of list.sort((a, b) => a.name.localeCompare(b.name))) {
      text += `│ ❏ ${PREFIX}${c.name}${c.desc ? ' — ' + c.desc : ''}\n`;
    }
    text += `└────\n`;
  }
  text += `\n> 🤖 Get your bot at: ${PAIRING_SITE}\n> © 2026 LËGĒNDÃRY LAB™ · Led and created by Praise Ayantunde`;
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

function bufferReviver(key, value) {
  if (value && typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)) {
    return Buffer.from(value.data);
  }
  return value;
}

async function handleMessage(id, sock, m) {
  if (!m.message) return;
  const text = getText(m).trim();

  // Antilink runs on every group message, command or not — a shared link isn't ".command"-shaped.
  if (text && (await moderation.guardAgainstLinks({ sock, m, text, db }))) return;

  if (!text.startsWith(PREFIX)) return;
  const [rawName, ...args] = text.slice(PREFIX.length).split(/\s+/);
  const name = (rawName || '').toLowerCase();
  const cmd = builtins[name] || remoteCommands[name];
  if (!cmd) return;
  // Private mode: only the owner's own number (or a granted sudo number) gets replies.
  if (name !== 'mode' && !m.key.fromMe && (await getMode(id)) === 'private') {
    const sender = m.key.participant || m.key.remoteJid;
    if (!(await sudoMod.isSudo({ db, id, jid: sender }))) return;
  }
  countCommand(name);
  const chat = m.key.remoteJid;
  const reply = async (t, opts = {}) => {
    const { mentions, ...sendOpts } = opts;
    const content = mentions ? { text: t, mentions } : { text: t };
    const sent = await sock.sendMessage(chat, content, { quoted: m, ...sendOpts });
    if (sent?.key?.id) {
      sentIds.add(sent.key.id);
      if (sentIds.size > 5000) sentIds.clear();
    }
    return sent;
  };
  // Extract quoted message (for commands like .toimg / .kick on a reply) and any @mentions.
  let innerMsg = m.message || {};
  if (innerMsg.ephemeralMessage) innerMsg = innerMsg.ephemeralMessage.message || {};
  const ctxInfo = innerMsg.extendedTextMessage?.contextInfo 
    || innerMsg.imageMessage?.contextInfo 
    || innerMsg.videoMessage?.contextInfo 
    || innerMsg.audioMessage?.contextInfo 
    || innerMsg.documentMessage?.contextInfo 
    || Object.values(innerMsg).find(v => v?.contextInfo)?.contextInfo;
  let stored = ctxInfo?.stanzaId ? msgStore.get(ctxInfo.stanzaId) : null;
  if (!stored && ctxInfo?.stanzaId) {
    try {
      const raw = await db(['GET', `msg:${ctxInfo.stanzaId}`]);
      if (raw) {
        stored = JSON.parse(raw, bufferReviver);
        msgStore.set(ctxInfo.stanzaId, stored);
      }
    } catch {}
  }
  const quotedMsg = ctxInfo?.stanzaId
    ? (stored || { message: ctxInfo.quotedMessage, key: { remoteJid: chat, id: ctxInfo.stanzaId, participant: ctxInfo.participant } })
    : null;
  const mentioned = ctxInfo?.mentionedJid || [];
  const isOwner = m.key.fromMe || (await sudoMod.isSudo({ db, id, jid: m.key.participant || m.key.remoteJid }));
  try {
    await cmd.run({ id, sock, m, args, text, reply, quoted: quotedMsg, mentioned, downloadContent: downloadContentFromMessage, db, isOwner });
  } catch (e) {
    log(`cmd ${name} error:`, e.message);
    await reply('❌ An error occurred while executing this command.');
  }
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
