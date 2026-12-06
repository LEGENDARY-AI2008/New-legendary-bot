// Commands that call public web APIs. Ported from the readable Kord-Ai command files,
// rewritten for this bot (Node's built-in fetch, no Kord core needed).

const TIMEOUT_MS = 15000;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`API returned ${res.status}`);
  return res.json();
}

async function getText(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`API returned ${res.status}`);
  return res.text();
}

const fail = (reply, what) => reply(`❌ Could not get ${what} right now. Try again later.`);

const fact = {
  cat: 'Fun',
  desc: 'Random fact',
  run: async ({ reply }) => {
    try {
      const data = await getJson('https://nekos.life/api/v2/fact');
      await reply(`🧠 *Random fact*\n\n${data.fact}`);
    } catch (e) { await fail(reply, 'a fact'); }
  }
};

const wyr = {
  cat: 'Fun',
  desc: 'Would you rather',
  run: async ({ reply }) => {
    try {
      const data = await getJson('https://api.popcat.xyz/wyr');
      await reply(`🤔 *Would you rather*\n\n1️⃣ ${data.ops1}\n\n2️⃣ ${data.ops2}`);
    } catch (e) { await fail(reply, 'a question'); }
  }
};

const pickupline = {
  cat: 'Fun',
  desc: 'Random pickup line',
  run: async ({ reply }) => {
    try {
      const data = await getJson('https://api.popcat.xyz/pickuplines');
      await reply(`💘 *Pickup line*\n\n${data.pickupline}`);
    } catch (e) { await fail(reply, 'a pickup line'); }
  }
};

const define = {
  cat: 'Search',
  desc: 'Urban Dictionary: .define word',
  run: async ({ args, reply }) => {
    const term = args.join(' ').trim();
    if (!term) return reply('What do you want to define? Example: .define rizz');
    try {
      const data = await getJson(`https://api.urbandictionary.com/v0/define?term=${encodeURIComponent(term)}`);
      const top = data.list && data.list[0];
      if (!top) return reply('No definition found.');
      const clean = (s) => (s || '').replace(/[\[\]]/g, '');
      await reply(`📃 *Word:* ${term}\n📜 *Definition:* ${clean(top.definition)}\n🔹 *Example:* ${clean(top.example)}`);
    } catch (e) { await fail(reply, 'that definition'); }
  }
};

const wiki = {
  cat: 'Search',
  desc: 'Wikipedia summary: .wiki topic',
  run: async ({ args, reply }) => {
    const term = args.join(' ').trim();
    if (!term) return reply('Give me a topic. Example: .wiki Lagos');
    try {
      const data = await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(term)}`);
      if (!data.extract) return reply('No results found.');
      await reply(`📚 *${data.title}*\n\n${data.extract}`);
    } catch (e) { await fail(reply, 'that summary'); }
  }
};

const npm = {
  cat: 'Search',
  desc: 'npm package info: .npm package-name',
  run: async ({ args, reply }) => {
    const name = args.join(' ').trim();
    if (!name) return reply('Give me a package name. Example: .npm axios');
    try {
      const d = await getJson(`https://api.popcat.xyz/npm?q=${encodeURIComponent(name)}`);
      if (!d.name) return reply('No package found with that name.');
      await reply(
        `📦 *${d.name}*\n` +
        `Version: ${d.version}\n` +
        `Description: ${d.description}\n` +
        `Author: ${d.author || 'Unknown'}\n` +
        `Last published: ${d.last_published}\n` +
        `Downloads this year: ${d.downloads_this_year}\n` +
        `Repository: ${d.repository || 'None'}`
      );
    } catch (e) { await fail(reply, 'that package'); }
  }
};

const tinyurl = {
  cat: 'Convert',
  desc: 'Shorten a link: .tinyurl https://...',
  run: async ({ args, reply }) => {
    const link = (args[0] || '').trim();
    if (!/^https?:\/\//i.test(link)) return reply('Give me a full link that starts with https://');
    try {
      const short = (await getText(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(link)}`)).trim();
      if (!short.startsWith('http')) return reply('Could not shorten that link.');
      await reply(`🔗 ${short}`);
    } catch (e) { await fail(reply, 'a short link'); }
  }
};

const randomword = {
  cat: 'Fun',
  desc: 'Random English word',
  run: async ({ reply }) => {
    try {
      const [word] = await getJson('https://random-word-api.herokuapp.com/word');
      await reply(`🔤 *${word}*`);
    } catch (e) { await fail(reply, 'a word'); }
  }
};

const bible = {
  cat: 'Search',
  desc: 'Bible verse: .bible john 3:16',
  run: async ({ args, reply }) => {
    const ref = args.join(' ').trim();
    if (!ref) return reply('Example: .bible john 3:16');
    try {
      const d = await getJson(`https://bible-api.com/${encodeURIComponent(ref)}`);
      if (!d.text) return reply('Verse not found.');
      await reply(`📖 *${d.reference}*\n\n${d.text.trim()}`);
    } catch (e) { await fail(reply, 'that verse'); }
  }
};

const qr = {
  cat: 'Tools',
  desc: 'QR code: .qr any text',
  run: async ({ args, sock, m, reply }) => {
    const data = args.join(' ').trim();
    if (!data) return reply('Example: .qr hello world');
    try {
      const url = `https://api.qrserver.com/v1/create-qr-code/?size=512x512&data=${encodeURIComponent(data)}`;
      await sock.sendMessage(m.key.remoteJid, { image: { url }, caption: `🔳 QR for: ${data.slice(0, 100)}` }, { quoted: m });
    } catch (e) { await fail(reply, 'the QR code'); }
  }
};

const locate = {
  cat: 'Search',
  desc: 'Find a place: .locate Yaba Lagos',
  run: async ({ args, reply }) => {
    const place = args.join(' ').trim();
    if (!place) return reply('Example: .locate Yaba Lagos');
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(place)}`, {
        headers: { 'User-Agent': 'LegendaryBot/1.0' },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      const [p] = await res.json();
      if (!p) return reply('Place not found.');
      await reply(`📍 *${p.display_name}*\nLatitude: ${p.lat}\nLongitude: ${p.lon}\nhttps://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=15/${p.lat}/${p.lon}`);
    } catch (e) { await fail(reply, 'that place'); }
  }
};

const animechar = {
  cat: 'Search',
  desc: 'Anime character: .animechar Levi',
  run: async ({ args, sock, m, reply }) => {
    const q = args.join(' ').trim();
    if (!q) return reply('Example: .animechar Levi');
    try {
      const d = await getJson(`https://api.jikan.moe/v4/characters?q=${encodeURIComponent(q)}&limit=1`);
      const c = d.data && d.data[0];
      if (!c) return reply('Character not found.');
      const about = (c.about || '').replace(/\s+/g, ' ').slice(0, 600);
      const caption = `🎌 *${c.name}*\n\n${about || 'No description.'}`;
      const img = c.images && c.images.jpg && c.images.jpg.image_url;
      if (img) await sock.sendMessage(m.key.remoteJid, { image: { url: img }, caption }, { quoted: m });
      else await reply(caption);
    } catch (e) { await fail(reply, 'that character'); }
  }
};

// Anime reaction GIFs from waifu.pics. Usage: .hug or .hug @someone
const REACTIONS = {
  hug: 'hugs', kiss: 'kisses', pat: 'pats', cuddle: 'cuddles', bonk: 'bonks', bite: 'bites',
  blush: 'blushes at', cry: 'cries with', smile: 'smiles at', wave: 'waves at', wink: 'winks at',
  poke: 'pokes', slap: 'slaps', kick: 'kicks', bully: 'bullies', cringe: 'cringes at',
  awoo: 'howls with', nom: 'nibbles', dance: 'dances with', happy: 'is happy with',
  highfive: 'high-fives', smug: 'is smug at'
};
const reactions = {};
for (const [name, verb] of Object.entries(REACTIONS)) {
  reactions[name] = {
    cat: 'Fun',
    desc: `Anime ${name} GIF: .${name} @user`,
    run: async ({ m, sock, reply }) => {
      try {
        const d = await getJson(`https://api.waifu.pics/sfw/${name}`);
        const who = m.pushName || 'Someone';
        const target = ((m.message && m.message.extendedTextMessage && m.message.extendedTextMessage.contextInfo) || {}).mentionedJid?.[0];
        const caption = target ? `*${who}* ${verb} @${target.split('@')[0]}` : `*${who}* ${verb} the group`;
        const media = d.url.endsWith('.gif') ? { video: { url: d.url }, gifPlayback: true } : { image: { url: d.url } };
        await sock.sendMessage(m.key.remoteJid, { ...media, caption, mentions: target ? [target] : [] }, { quoted: m });
      } catch (e) { await fail(reply, 'that reaction'); }
    }
  };
}

// Weather needs your own free OpenWeather key, set as the Railway variable OPENWEATHER_API_KEY.
const weather = {
  cat: 'Tools',
  desc: 'Weather: .weather Lagos',
  run: async ({ args, reply }) => {
    const key = process.env.OPENWEATHER_API_KEY;
    if (!key) return reply('Weather is not set up yet. The owner needs to add OPENWEATHER_API_KEY.');
    const place = args.join(' ').trim();
    if (!place) return reply('Example: .weather Lagos');
    try {
      const d = await getJson(`https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(place)}&units=metric&appid=${key}`);
      await reply(
        `🌦 *${d.name}, ${d.sys.country}*\n` +
        `${d.weather[0].description}\n` +
        `🌡 ${Math.round(d.main.temp)}°C (feels like ${Math.round(d.main.feels_like)}°C)\n` +
        `💧 Humidity: ${d.main.humidity}%\n` +
        `💨 Wind: ${d.wind.speed} m/s`
      );
    } catch (e) { await fail(reply, 'the weather'); }
  }
};

// Name -> command. Aliases point to the same command.
module.exports = {
  weather,
  fact,
  wyr,
  wouldyourather: wyr,
  pickupline,
  pline: pickupline,
  define,
  wiki,
  npm,
  tinyurl,
  shorturl: tinyurl,
  word: randomword,
  bible,
  qr,
  locate,
  animechar,
  ...reactions
};
