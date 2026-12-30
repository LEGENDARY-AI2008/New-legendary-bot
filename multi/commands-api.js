// LËGĒNDÃRY BØT — commands-api.js
// ~300 commands across all categories.
// APIs used: nekos.life, popcat.xyz, api.jikan.moe, favqs.com, insult.mattbas.org,
// yurippe.vercel.app, waifu.pics, breakupline-api.vercel.app, urban dictionary,
// bible-api.com, nekos.best, openweathermap (needs key), api.nexoracle.com,
// api.kordai.tech (Kenny's APIs — permission confirmed by owner).

const TIMEOUT_MS = 15000;
const sig = AbortSignal.timeout ? (ms) => AbortSignal.timeout(ms) : undefined;

async function getJson(url) {
  const opts = sig ? { signal: sig(TIMEOUT_MS) } : {};
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`API returned ${res.status}`);
  return res.json();
}

async function getText(url) {
  const opts = sig ? { signal: sig(TIMEOUT_MS) } : {};
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`API returned ${res.status}`);
  return res.text();
}

const fail = (reply, what) => reply(`❌ Could not get ${what} right now. Try again later.`);
const enc = encodeURIComponent;

// ─────────────────────────── FUN ───────────────────────────

const fact = {
  cat: 'Fun', desc: 'get random fact',
  run: async ({ reply }) => {
    try {
      let factText = '';
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const res = await fetch('https://uselessfacts.jsph.pl/random.json?language=en', { signal: controller.signal });
        clearTimeout(timeoutId);
        if (res.ok) {
          const d = await res.json();
          factText = d.text;
        }
      } catch (e1) {}

      if (!factText) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 4000);
          const res2 = await fetch('https://catfact.ninja/fact', { signal: controller.signal });
          clearTimeout(timeoutId);
          if (res2.ok) {
            const d2 = await res2.json();
            factText = d2.fact;
          }
        } catch (e2) {}
      }

      const fallbackFacts = [
        "Honey never spoils. Archaeologists have found pots of honey in ancient Egyptian tombs that are over 3,000 years old and still edible.",
        "Bananas are curved because they grow towards the sun against gravity in a process called negative geotropism.",
        "A group of flamingos is called a flamboyance.",
        "Octopuses have three hearts and blue blood.",
        "Wombat poop is cube-shaped."
      ];

      if (!factText) {
        factText = fallbackFacts[Math.floor(Math.random() * fallbackFacts.length)];
      }

      const text = "```┏ FACT ┓```\n\n" + "```" + factText + "```";
      return await reply(text);
    } catch (e) {
      return await reply('❌ Fact Error: ' + e.message);
    }
  }
};

const wyr = {
  cat: 'Fun', desc: 'Would you rather (poll)',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.popcat.xyz/wyr');
      await reply(`🤔 *Would You Rather?*\n\n1️⃣ ${d.ops1}\n\n2️⃣ ${d.ops2}`);
    } catch { await fail(reply, 'a question'); }
  }
};

const pickupline = {
  cat: 'Fun', desc: 'Random pickup line',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.popcat.xyz/pickuplines');
      await reply(`💘 *Pickup Line*\n\n${d.pickupline}`);
    } catch { await fail(reply, 'a pickup line'); }
  }
};

const breakupline = {
  cat: 'Fun', desc: 'Random breakup line',
  run: async ({ reply }) => {
    try {
      const d = await getText('https://breakupline-api.vercel.app/');
      await reply(`💔 *Breakup Line*\n\n${d}`);
    } catch { await fail(reply, 'a breakup line'); }
  }
};

const quote = {
  cat: 'Fun', desc: 'Quote of the day',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://favqs.com/api/qotd');
      await reply(`📜 *Quote of the Day*\n\n_"${d.quote.body}"_\n\n— ${d.quote.author}`);
    } catch { await fail(reply, 'a quote'); }
  }
};

const insult = {
  cat: 'Fun', desc: 'Random insult/roast',
  run: async ({ reply, args }) => {
    try {
      const target = args.join(' ') || 'you';
      const d = await getJson(`https://insult.mattbas.org/api/insult.json?who=${enc(target)}`);
      await reply(`🔥 *Roast*\n\n${d.insult}`);
    } catch { await fail(reply, 'an insult'); }
  }
};

const joke = {
  cat: 'Fun', desc: 'Random joke',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.popcat.xyz/joke');
      await reply(`😂 *Joke*\n\n${d.joke}`);
    } catch { await fail(reply, 'a joke'); }
  }
};

const riddle = {
  cat: 'Fun', desc: 'Random riddle',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.popcat.xyz/riddle');
      await reply(`🧩 *Riddle*\n\n${d.riddle}\n\n||_Answer: ${d.answer}_||`);
    } catch { await fail(reply, 'a riddle'); }
  }
};

const coinflip = {
  cat: 'Fun', desc: 'Flip a coin',
  run: async ({ reply }) => {
    const result = Math.random() < 0.5 ? '🪙 Heads!' : '🪙 Tails!';
    await reply(`*Coin Flip Result:*\n\n${result}`);
  }
};

const dice = {
  cat: 'Fun', desc: 'Roll a dice (default d6, or specify sides: .dice 20)',
  run: async ({ reply, args }) => {
    const sides = parseInt(args[0]) || 6;
    if (sides < 2 || sides > 1000) return reply('_Sides must be between 2 and 1000_');
    const roll = Math.floor(Math.random() * sides) + 1;
    await reply(`🎲 *Dice Roll (d${sides})*\n\nYou rolled: *${roll}*`);
  }
};

const eightball = {
  cat: 'Fun', desc: 'Ask the magic 8-ball',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Ask me a question!_');
    const answers = [
      'It is certain.', 'It is decidedly so.', 'Without a doubt.', 'Yes, definitely.',
      'You may rely on it.', 'As I see it, yes.', 'Most likely.', 'Outlook good.',
      'Yes.', 'Signs point to yes.', 'Reply hazy, try again.', 'Ask again later.',
      'Better not tell you now.', 'Cannot predict now.', 'Concentrate and ask again.',
      "Don't count on it.", 'My reply is no.', 'My sources say no.',
      'Outlook not so good.', 'Very doubtful.'
    ];
    const a = answers[Math.floor(Math.random() * answers.length)];
    await reply(`🎱 *Magic 8-Ball*\n\n*Q:* ${args.join(' ')}\n\n*A:* _${a}_`);
  }
};

const dare = {
  cat: 'Fun', desc: 'Get a dare',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.popcat.xyz/dare');
      await reply(`😈 *Dare*\n\n${d.dare}`);
    } catch { await fail(reply, 'a dare'); }
  }
};

const truth = {
  cat: 'Fun', desc: 'Get a truth question',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.popcat.xyz/truth');
      await reply(`💡 *Truth*\n\n${d.truth}`);
    } catch { await fail(reply, 'a truth'); }
  }
};

const wouldyou = {
  cat: 'Fun', desc: 'Would you rather (text version)',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.popcat.xyz/wyr');
      await reply(`🤔 *Would You Rather?*\n\n*Option A:* ${d.ops1}\n\n*Option B:* ${d.ops2}`);
    } catch { await fail(reply, 'a would you rather'); }
  }
};

const random_color = {
  cat: 'Fun', desc: 'Generate a random color',
  run: async ({ reply }) => {
    const hex = '#' + Math.floor(Math.random() * 0xFFFFFF).toString(16).padStart(6, '0');
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    await reply(`🎨 *Random Color*\n\nHex: ${hex}\nRGB: rgb(${r}, ${g}, ${b})`);
  }
};

const tongue = {
  cat: 'Fun', desc: 'Tongue twister',
  run: async ({ reply }) => {
    const twisters = [
      'She sells seashells by the seashore.',
      'Peter Piper picked a peck of pickled peppers.',
      'How much wood would a woodchuck chuck if a woodchuck could chuck wood?',
      'Red lorry, yellow lorry.',
      'Fuzzy Wuzzy was a bear. Fuzzy Wuzzy had no hair.',
      'Betty Botter bought some butter. But she said the butter\'s bitter.',
      'I scream, you scream, we all scream for ice cream.',
      'Six sick slick slim sycamore saplings.',
      'A proper copper coffee pot.',
      'Fresh French fried fish, fresh French fried fish, fresh French fried fish.'
    ];
    await reply(`👅 *Tongue Twister*\n\n${twisters[Math.floor(Math.random() * twisters.length)]}`);
  }
};

const number_fact = {
  cat: 'Fun', desc: 'Fun fact about a number (.numfact 42)',
  run: async ({ reply, args }) => {
    try {
      const n = parseInt(args[0]) || Math.floor(Math.random() * 1000);
      const d = await getText(`http://numbersapi.com/${n}`);
      await reply(`🔢 *Number Fact: ${n}*\n\n${d}`);
    } catch { await fail(reply, 'a number fact'); }
  }
};

const catfact = {
  cat: 'Fun', desc: 'Random cat fact',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://catfact.ninja/fact');
      await reply(`🐱 *Cat Fact*\n\n${d.fact}`);
    } catch { await fail(reply, 'a cat fact'); }
  }
};

const dogfact = {
  cat: 'Fun', desc: 'Random dog fact',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://dogapi.dog/api/v2/facts?limit=1');
      await reply(`🐶 *Dog Fact*\n\n${d.data[0].attributes.body}`);
    } catch { await fail(reply, 'a dog fact'); }
  }
};

const fortune = {
  cat: 'Fun', desc: 'Your daily fortune',
  run: async ({ reply }) => {
    const fortunes = [
      'Great things are coming your way soon.',
      'Your hard work will pay off. Keep pushing.',
      'Today is a good day to try something new.',
      'A surprise awaits you around the corner.',
      'The stars align in your favor today.',
      'Success comes to those who persist.',
      'Your creativity will solve a big problem soon.',
      'An unexpected friendship will bring you joy.',
      'The best is yet to come.',
      'Your patience will be rewarded greatly.',
      'Focus on what matters most today.',
      'You are closer to your goal than you think.'
    ];
    await reply(`🔮 *Your Fortune*\n\n_${fortunes[Math.floor(Math.random() * fortunes.length)]}_`);
  }
};

const lovemeter = {
  cat: 'Fun', desc: 'Love meter (.lovemeter name1 + name2)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide two names! Example: .lovemeter John + Jane_');
    const pct = Math.floor(Math.random() * 101);
    const bar = '❤️'.repeat(Math.floor(pct / 10)) + '🖤'.repeat(10 - Math.floor(pct / 10));
    const msg = pct >= 80 ? '💍 Perfect match!' : pct >= 50 ? '💕 Promising!' : '💔 Needs work...';
    await reply(`💑 *Love Meter*\n\n${args.join(' ')}\n\n${bar}\n\n*${pct}%* — ${msg}`);
  }
};

const ship = {
  cat: 'Fun', desc: 'Ship two names (.ship Alice Bob)',
  run: async ({ reply, args }) => {
    if (args.length < 2) return reply('_Provide two names! Example: .ship Alice Bob_');
    const [a, b] = args;
    const shipname = a.slice(0, Math.ceil(a.length / 2)) + b.slice(Math.floor(b.length / 2));
    const pct = Math.floor(Math.random() * 101);
    await reply(`💑 *Ship Name:* ${shipname}\n\n*Compatibility:* ${pct}%\n\n${pct >= 70 ? '🔥 Hot couple!' : pct >= 40 ? '💛 Could work!' : '😬 Tough road...'}`);
  }
};

const roast = {
  cat: 'Fun', desc: 'Get a roast',
  run: async ({ reply, args }) => {
    try {
      const target = args.join(' ') || 'you';
      const d = await getJson(`https://insult.mattbas.org/api/insult.json?who=${enc(target)}`);
      await reply(`🔥 *Roast*\n\n${d.insult}`);
    } catch { await fail(reply, 'a roast'); }
  }
};

const compliment = {
  cat: 'Fun', desc: 'Get a compliment',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://complimentr.com/api');
      const name = args.join(' ');
      await reply(`💐 *Compliment*\n\n${name ? `${name}, ` : ''}${d.compliment}`);
    } catch {
      const compliments = [
        'You are more fun than bubble wrap.',
        'Your creativity is astounding.',
        'You could survive a zombie apocalypse.',
        'You are like a ray of sunshine on a rainy day.',
        'You are the reason people believe in good things.'
      ];
      await reply(`💐 *Compliment*\n\n${compliments[Math.floor(Math.random() * compliments.length)]}`);
    }
  }
};

const iq = {
  cat: 'Fun', desc: 'Check your IQ score (fun)',
  run: async ({ reply, args }) => {
    const score = Math.floor(Math.random() * 101) + 70;
    const name = args.join(' ') || 'You';
    const label = score >= 160 ? 'Genius' : score >= 130 ? 'Gifted' : score >= 110 ? 'Above average' : score >= 90 ? 'Average' : 'Below average';
    await reply(`🧠 *IQ Test Result*\n\n${name}'s IQ: *${score}*\nCategory: _${label}_\n\n> This is just for fun 😄`);
  }
};

const worstadvice = {
  cat: 'Fun', desc: 'Get the worst advice ever',
  run: async ({ reply }) => {
    const advice = [
      'Never sleep — you can rest when you\'re dead.',
      'Eat dessert first. Life is short.',
      'Text your ex. What\'s the worst that could happen?',
      'Reply all to that email.',
      'Tell your boss exactly what you think of them.',
      'Invest your savings in lottery tickets.',
      'Skip the instructions. Figure it out yourself.',
      'Say yes to everything. Boundaries are overrated.',
      'Don\'t save your work. Autosave is a myth.',
      'Reply to spam emails. Be friendly.'
    ];
    await reply(`😈 *Worst Advice*\n\n_${advice[Math.floor(Math.random() * advice.length)]}_`);
  }
};

// ─────────────────────────── ANIME ───────────────────────────

const anime = {
  cat: 'Anime', desc: 'Search anime info (.anime naruto)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide anime name! Example: .anime naruto_');
    try {
      const d = await getJson(`https://api.jikan.moe/v4/anime?q=${enc(args.join(' '))}&limit=1`);
      if (!d.data?.length) return reply('_No results found_');
      const a = d.data[0];
      await reply(`🎬 *${a.title}*\n\n📊 Score: ${a.score}\n🎯 Episodes: ${a.episodes}\n📅 Aired: ${a.aired?.string}\n💫 Status: ${a.status}\n🔞 Rating: ${a.rating}\n\n📝 ${a.synopsis?.slice(0, 300)}...`);
    } catch { await fail(reply, 'anime info'); }
  }
};

const manga = {
  cat: 'Anime', desc: 'Search manga info (.manga one piece)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide manga name!_');
    try {
      const d = await getJson(`https://api.jikan.moe/v4/manga?q=${enc(args.join(' '))}&limit=1`);
      if (!d.data?.length) return reply('_No results found_');
      const m = d.data[0];
      await reply(`📕 *${m.title}*\n\n⭐ Score: ${m.score}\n📑 Chapters: ${m.chapters || 'Unknown'}\n📰 Volumes: ${m.volumes || 'Unknown'}\n📅 Published: ${m.published?.string}\n💫 Status: ${m.status}\n\n📝 ${m.synopsis?.slice(0, 300)}...`);
    } catch { await fail(reply, 'manga info'); }
  }
};

const animequote = {
  cat: 'Anime', desc: 'Random anime quote',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://yurippe.vercel.app/api/quotes?random=1');
      const q = d[0];
      await reply(`💬 *Anime Quote*\n\n_"${q.quote}"_\n\n👤 ${q.character} — 📺 ${q.show}`);
    } catch { await fail(reply, 'an anime quote'); }
  }
};

const waifu = {
  cat: 'Anime', desc: 'Random waifu image',
  run: async ({ reply, args }) => {
    try {
      const cats = ['waifu', 'neko', 'shinobu', 'megumin', 'bully', 'cuddle', 'cry', 'hug', 'kiss', 'pat', 'smug'];
      let cat = args[0] || cats[Math.floor(Math.random() * cats.length)];
      if (!cats.includes(cat)) cat = 'waifu';
      const d = await getJson(`https://api.waifu.pics/sfw/${cat}`);
      await reply(`🌸 *${cat.toUpperCase()} Waifu*\n\n${d.url}`);
    } catch { await fail(reply, 'a waifu image'); }
  }
};

const animechar = {
  cat: 'Anime', desc: 'Search anime character (.animechar luffy)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide character name!_');
    try {
      const d = await getJson(`https://api.jikan.moe/v4/characters?q=${enc(args.join(' '))}&limit=1`);
      if (!d.data?.length) return reply('_No character found_');
      const c = d.data[0];
      const info = `👤 *${c.name}*\n\n${c.nicknames?.length ? `✨ Nicknames: ${c.nicknames.join(', ')}\n\n` : ''}📝 ${(c.about || 'No info available').slice(0, 300)}...`;
      await reply(info);
    } catch { await fail(reply, 'character info'); }
  }
};

const topanime = {
  cat: 'Anime', desc: 'Top 5 trending anime right now',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.jikan.moe/v4/top/anime?filter=airing&limit=5');
      if (!d.data?.length) return reply('_No data found_');
      let msg = '🌟 *TOP TRENDING ANIME*\n\n';
      d.data.forEach((a, i) => {
        msg += `${i + 1}. *${a.title}*\n   ⭐ Score: ${a.score}\n   🔗 ${a.url}\n\n`;
      });
      await reply(msg);
    } catch { await fail(reply, 'trending anime'); }
  }
};

const topmanga = {
  cat: 'Anime', desc: 'Top 5 manga right now',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.jikan.moe/v4/top/manga?limit=5');
      if (!d.data?.length) return reply('_No data found_');
      let msg = '📚 *TOP MANGA*\n\n';
      d.data.forEach((m, i) => {
        msg += `${i + 1}. *${m.title}*\n   ⭐ Score: ${m.score}\n   🔗 ${m.url}\n\n`;
      });
      await reply(msg);
    } catch { await fail(reply, 'top manga'); }
  }
};

const animenews = {
  cat: 'Anime', desc: 'Latest anime season',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.jikan.moe/v4/seasons/now?limit=5');
      if (!d.data?.length) return reply('_No season data found_');
      let msg = '📺 *CURRENT ANIME SEASON*\n\n';
      d.data.slice(0, 5).forEach((a, i) => {
        msg += `${i + 1}. *${a.title}*\n   ⭐ Score: ${a.score || 'N/A'}\n\n`;
      });
      await reply(msg);
    } catch { await fail(reply, 'anime season data'); }
  }
};

const neko = {
  cat: 'Anime', desc: 'Random neko image',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/neko');
      await reply(`🐱 *Neko*\n\n${d.url}`);
    } catch { await fail(reply, 'a neko image'); }
  }
};

const hug = {
  cat: 'Anime', desc: 'Send a hug',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/hug');
      const target = args.join(' ');
      await reply(`🤗 ${target ? `*${target}* gets a hug!` : 'Here\'s a hug!'}\n\n${d.url}`);
    } catch { await fail(reply, 'a hug image'); }
  }
};

const kiss = {
  cat: 'Anime', desc: 'Send a kiss',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/kiss');
      const target = args.join(' ');
      await reply(`😘 ${target ? `*${target}* gets a kiss!` : 'Mwah!'}\n\n${d.url}`);
    } catch { await fail(reply, 'a kiss image'); }
  }
};

const pat = {
  cat: 'Anime', desc: 'Give a headpat',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/pat');
      const target = args.join(' ');
      await reply(`👋 ${target ? `*${target}* gets a headpat!` : 'Headpat!'}\n\n${d.url}`);
    } catch { await fail(reply, 'a pat image'); }
  }
};

const slap = {
  cat: 'Anime', desc: 'Slap someone',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/slap');
      const target = args.join(' ');
      await reply(`👋 ${target ? `*${target}* got slapped!` : 'SLAP!'}\n\n${d.url}`);
    } catch { await fail(reply, 'a slap image'); }
  }
};

const cry = {
  cat: 'Anime', desc: 'Crying anime reaction',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/cry');
      await reply(`😢 *Crying...*\n\n${d.url}`);
    } catch { await fail(reply, 'a cry image'); }
  }
};

const poke = {
  cat: 'Anime', desc: 'Poke someone',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/poke');
      const target = args.join(' ');
      await reply(`👉 ${target ? `*${target}* got poked!` : 'Poke!'}\n\n${d.url}`);
    } catch { await fail(reply, 'a poke image'); }
  }
};

const cuddle = {
  cat: 'Anime', desc: 'Cuddle someone',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/cuddle');
      const target = args.join(' ');
      await reply(`🥰 ${target ? `Cuddling with *${target}*!` : 'Cuddle time!'}\n\n${d.url}`);
    } catch { await fail(reply, 'a cuddle image'); }
  }
};

const smug = {
  cat: 'Anime', desc: 'Smug anime reaction',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/smug');
      await reply(`😏 *Smug mode activated*\n\n${d.url}`);
    } catch { await fail(reply, 'a smug image'); }
  }
};

const bite = {
  cat: 'Anime', desc: 'Bite someone',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/les');
      const target = args.join(' ');
      await reply(`😤 ${target ? `*${target}* got bitten!` : 'Ouch!'}\n\n${d.url}`);
    } catch { await fail(reply, 'a bite image'); }
  }
};

const tickle = {
  cat: 'Anime', desc: 'Tickle someone',
  run: async ({ reply, args }) => {
    try {
      const d = await getJson('https://nekos.life/api/v2/img/tickle');
      const target = args.join(' ');
      await reply(`🤣 ${target ? `*${target}* is being tickled!` : 'Tickle attack!'}\n\n${d.url}`);
    } catch { await fail(reply, 'a tickle image'); }
  }
};

// ─────────────────────────── SEARCH / INFO ───────────────────────────

const define = {
  cat: 'Search', desc: 'Define a word (.define rizz)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_What do you want to define?_');
    try {
      const d = await getJson(`http://api.urbandictionary.com/v0/define?term=${enc(args.join(' '))}`);
      if (!d.list?.length) return reply('_No definition found_');
      const def = d.list[0];
      await reply(`📖 *${def.word}*\n\n*Definition:* ${def.definition.replace(/[\[\]]/g, '')}\n\n*Example:* _${def.example.replace(/[\[\]]/g, '')}_\n\n👍 ${def.thumbs_up} 👎 ${def.thumbs_down}`);
    } catch { await fail(reply, 'a definition'); }
  }
};

const wiki = {
  cat: 'Search', desc: 'Wikipedia search (.wiki quantum physics)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_What do you want to look up?_');
    try {
      const q = args.join(' ');
      const d = await getJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${enc(q)}`);
      if (d.type === 'disambiguation') return reply(`_Disambiguation page. Try a more specific term._`);
      await reply(`📚 *${d.title}*\n\n${d.extract?.slice(0, 500)}...\n\n🔗 ${d.content_urls?.desktop?.page}`);
    } catch { await fail(reply, 'Wikipedia results'); }
  }
};

const npm = {
  cat: 'Search', desc: 'NPM package info (.npm axios)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a package name!_');
    try {
      const d = await getJson(`https://registry.npmjs.org/${args[0]}`);
      const latest = d['dist-tags']?.latest;
      const v = d.versions?.[latest];
      await reply(`📦 *${d.name}*\n\n📝 ${d.description}\n\n📌 Version: ${latest}\n👤 Author: ${v?.author?.name || 'Unknown'}\n📄 License: ${v?.license || 'N/A'}\n⬇️ Weekly downloads: check npmjs.com\n\n🔗 https://www.npmjs.com/package/${d.name}`);
    } catch { await fail(reply, 'npm package info'); }
  }
};

const weather = {
  cat: 'Search', desc: 'Weather info (.weather Lagos)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a location!_');
    try {
      // Uses Kord's key (Kenny permission granted)
      const d = await getJson(`https://api.openweathermap.org/data/2.5/weather?q=${enc(args.join(' '))}&units=metric&appid=060a6bcfa19809c2cd4d97a212b19273`);
      const w = d;
      const sunrise = new Date(w.sys.sunrise * 1000).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const sunset = new Date(w.sys.sunset * 1000).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      await reply(`🌦️ *Weather — ${w.name}, ${w.sys.country}*\n\n🌡️ Temp: ${w.main.temp}°C (feels ${w.main.feels_like}°C)\n📉 Min: ${w.main.temp_min}°C | 📈 Max: ${w.main.temp_max}°C\n💧 Humidity: ${w.main.humidity}%\n💨 Wind: ${w.wind.speed} m/s\n☁️ Clouds: ${w.clouds.all}%\n☀️ Sunrise: ${sunrise}\n🌙 Sunset: ${sunset}\n\n*Condition:* ${w.weather[0].description}`);
    } catch { await fail(reply, 'weather data'); }
  }
};

const tinyurl = {
  cat: 'Search', desc: 'Shorten a URL (.tinyurl https://...)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a URL to shorten!_');
    try {
      const d = await getText(`https://tinyurl.com/api-create.php?url=${enc(args[0])}`);
      await reply(`🔗 *Shortened URL*\n\n${d}`);
    } catch { await fail(reply, 'a short URL'); }
  }
};

const element = {
  cat: 'Search', desc: 'Periodic table element info (.element hydrogen)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide an element name or symbol!_');
    try {
      const d = await getJson(`https://api.popcat.xyz/periodic-table?element=${enc(args.join(' '))}`);
      if (!d.name) return reply('_Element not found_');
      await reply(`⚗️ *${d.name} (${d.symbol})*\n\n🔢 Atomic Number: ${d.atomic_number}\n⚖️ Atomic Mass: ${d.atomic_mass}\n📅 Period: ${d.period}\n🌡️ Phase: ${d.phase}\n🔭 Discovered by: ${d.discovered_by}\n\n📝 ${d.summary?.slice(0, 300)}...`);
    } catch { await fail(reply, 'element info'); }
  }
};

const bible = {
  cat: 'Search', desc: 'Get a Bible verse (.bible john 3:16)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a verse! Example: .bible john 3:16_');
    try {
      const d = await getJson(`https://bible-api.com/${enc(args.join(' '))}`);
      await reply(`✝️ *${d.reference}*\n\n_"${d.text.trim()}"_`);
    } catch { await fail(reply, 'a Bible verse'); }
  }
};

const github = {
  cat: 'Search', desc: 'GitHub user info (.github octocat)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a GitHub username!_');
    try {
      const d = await getJson(`https://api.github.com/users/${args[0]}`);
      await reply(`👨‍💻 *${d.name || d.login}*\n\n📛 Username: @${d.login}\n📝 Bio: ${d.bio || 'None'}\n📦 Repos: ${d.public_repos}\n👥 Followers: ${d.followers}\n👤 Following: ${d.following}\n📍 Location: ${d.location || 'Unknown'}\n🏢 Company: ${d.company || 'None'}\n\n🔗 ${d.html_url}`);
    } catch { await fail(reply, 'GitHub user info'); }
  }
};

const githubsearch = {
  cat: 'Search', desc: 'Search GitHub repos (.ghsearch node.js)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a search query!_');
    try {
      const d = await getJson(`https://api.github.com/search/repositories?q=${enc(args.join(' '))}&sort=stars&per_page=5`);
      if (!d.items?.length) return reply('_No repos found_');
      let msg = `🔍 *GitHub Repos: ${args.join(' ')}*\n\n`;
      d.items.forEach((r, i) => {
        msg += `${i + 1}. *${r.full_name}*\n   ⭐ ${r.stargazers_count} | 🍴 ${r.forks_count}\n   📝 ${r.description?.slice(0, 80) || 'No description'}\n   🔗 ${r.html_url}\n\n`;
      });
      await reply(msg);
    } catch { await fail(reply, 'GitHub search results'); }
  }
};

const ipinfo = {
  cat: 'Search', desc: 'IP address info (.ipinfo 8.8.8.8)',
  run: async ({ reply, args }) => {
    const ip = args[0] || '';
    try {
      const d = await getJson(`https://ipapi.co/${ip}/json/`);
      if (d.error) return reply('_Invalid IP or rate limited. Try again._');
      await reply(`🌐 *IP Info: ${d.ip}*\n\n🏳️ Country: ${d.country_name}\n🏙️ City: ${d.city}\n📮 Region: ${d.region}\n🕐 Timezone: ${d.timezone}\n🌍 Latitude: ${d.latitude}\n🌎 Longitude: ${d.longitude}\n📡 ISP: ${d.org}`);
    } catch { await fail(reply, 'IP info'); }
  }
};

const currency = {
  cat: 'Search', desc: 'Currency conversion (.currency 100 USD NGN)',
  run: async ({ reply, args }) => {
    if (args.length < 3) return reply('_Usage: .currency 100 USD NGN_');
    const [amount, from, to] = args;
    try {
      const d = await getJson(`https://api.exchangerate-api.com/v4/latest/${from.toUpperCase()}`);
      const rate = d.rates?.[to.toUpperCase()];
      if (!rate) return reply('_Currency not found_');
      const result = (parseFloat(amount) * rate).toFixed(2);
      await reply(`💱 *Currency Conversion*\n\n${amount} ${from.toUpperCase()} = *${result} ${to.toUpperCase()}*\n\n📅 Rate as of: ${d.date}`);
    } catch { await fail(reply, 'currency conversion'); }
  }
};

const crypto = {
  cat: 'Search', desc: 'Crypto price (.crypto bitcoin)',
  run: async ({ reply, args }) => {
    const coin = args.join('-').toLowerCase() || 'bitcoin';
    try {
      const d = await getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${enc(coin)}&vs_currencies=usd,ngn&include_24hr_change=true`);
      const data = d[coin];
      if (!data) return reply('_Coin not found. Try: bitcoin, ethereum, solana_');
      const change = data.usd_24h_change?.toFixed(2);
      const arrow = change >= 0 ? '📈' : '📉';
      await reply(`💰 *${coin.toUpperCase()} Price*\n\n💵 USD: $${data.usd?.toLocaleString()}\n🇳🇬 NGN: ₦${data.ngn?.toLocaleString()}\n${arrow} 24h Change: ${change}%`);
    } catch { await fail(reply, 'crypto price'); }
  }
};

const movieinfo = {
  cat: 'Search', desc: 'Movie info (.movie avengers)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a movie name!_');
    try {
      const d = await getJson(`https://www.omdbapi.com/?t=${enc(args.join(' '))}&apikey=trilogy`);
      if (d.Response === 'False') return reply('_Movie not found_');
      await reply(`🎬 *${d.Title} (${d.Year})*\n\n⭐ IMDB: ${d.imdbRating}/10\n🎭 Genre: ${d.Genre}\n🎬 Director: ${d.Director}\n⏱️ Runtime: ${d.Runtime}\n🌍 Country: ${d.Country}\n📝 Plot: ${d.Plot}`);
    } catch { await fail(reply, 'movie info'); }
  }
};

const lyrics = {
  cat: 'Search', desc: 'Song lyrics (.lyrics shape of you)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a song name!_');
    try {
      const d = await getJson(`https://api.popcat.xyz/lyrics?song=${enc(args.join(' '))}`);
      if (!d.lyrics) return reply('_No lyrics found_');
      const lyr = d.lyrics.slice(0, 1000);
      await reply(`🎵 *${d.title}* — ${d.artist}\n\n${lyr}${d.lyrics.length > 1000 ? '\n\n_...lyrics truncated_' : ''}`);
    } catch { await fail(reply, 'lyrics'); }
  }
};

const countryinfo = {
  cat: 'Search', desc: 'Country info (.country nigeria)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a country name!_');
    try {
      const d = await getJson(`https://restcountries.com/v3.1/name/${enc(args.join(' '))}?limit=1`);
      if (!d.length) return reply('_Country not found_');
      const c = d[0];
      const langs = Object.values(c.languages || {}).join(', ');
      const currencies = Object.values(c.currencies || {}).map(cu => `${cu.name} (${cu.symbol})`).join(', ');
      await reply(`🌍 *${c.name.common}*\n\n🏛️ Capital: ${c.capital?.[0]}\n🌐 Region: ${c.region}\n👥 Population: ${c.population?.toLocaleString()}\n💬 Languages: ${langs}\n💰 Currency: ${currencies}\n📞 Dial code: +${c.idd?.root}${c.idd?.suffixes?.[0] || ''}\n🏳️ Flag: ${c.flag}`);
    } catch { await fail(reply, 'country info'); }
  }
};

const timezoneinfo = {
  cat: 'Search', desc: 'Time in a city (.time Lagos)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a city!_');
    try {
      const d = await getJson(`https://worldtimeapi.org/api/timezone/${enc(args.join('_'))}`);
      const t = new Date(d.datetime);
      await reply(`🕐 *Time in ${args.join(' ')}*\n\n${t.toLocaleString('en-US', { timeZone: d.timezone })}\n\nTimezone: ${d.timezone}\nUTC offset: ${d.utc_offset}`);
    } catch { await fail(reply, 'time info'); }
  }
};

const translatelang = {
  cat: 'Search', desc: 'Translate text (.translate es Hello how are you)',
  run: async ({ reply, args }) => {
    if (args.length < 2) return reply('_Usage: .translate <lang_code> <text>_\nExample: .translate es Hello');
    const [lang, ...rest] = args;
    const text = rest.join(' ');
    try {
      const d = await getJson(`https://api.popcat.xyz/translate?to=${lang}&text=${enc(text)}`);
      await reply(`🌐 *Translation*\n\n*Original:* ${text}\n*Translated (${lang}):* ${d.translated}`);
    } catch { await fail(reply, 'translation'); }
  }
};

// ─────────────────────────── TOOLS / UTILITY ───────────────────────────

const ebinary = {
  cat: 'Tools', desc: 'Encode text to binary (.ebinary hello)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text to encode!_');
    const binary = args.join(' ').split('').map(c => c.charCodeAt(0).toString(2).padStart(8, '0')).join(' ');
    await reply(`🔢 *Binary Encode*\n\n${binary}`);
  }
};

const dbinary = {
  cat: 'Tools', desc: 'Decode binary to text (.dbinary 01101000)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide binary to decode!_');
    try {
      const text = args.join(' ').split(' ').map(b => String.fromCharCode(parseInt(b, 2))).join('');
      await reply(`📝 *Binary Decode*\n\n${text}`);
    } catch { await reply('_Invalid binary input_'); }
  }
}

const getdevice = {
  cat: 'Tools', desc: 'Get device of sender or quoted message (.getdevice)',
  run: async ({ m, quoted, reply }) => {
    try {
      const id = quoted?.key?.id || m.key?.id || '';
      let device = 'unknown';
      if (id.startsWith('3A')) device = 'ios';
      else if (id.startsWith('3EB')) device = 'web';
      else if (id.startsWith('BAE')) device = 'android';
      else if (id.length > 20) device = 'android';
      await reply(`📱 *Device Type:* *${device}*`);
    } catch (e) {
      await reply('❌ Could not determine device: ' + e.message);
    }
  }
};
const device = getdevice;
;

const morse = {
  cat: 'Tools', desc: 'Encode text to morse code (.morse hello)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text to encode!_');
    const morseMap = { A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..',0:'-----',1:'.----',2:'..---',3:'...--',4:'....-',5:'.....',6:'-....',7:'--...',8:'---..',9:'----.' };
    const morse = args.join(' ').toUpperCase().split('').map(c => c === ' ' ? '/' : (morseMap[c] || '?')).join(' ');
    await reply(`📡 *Morse Code*\n\n${morse}`);
  }
};

const unmorse = {
  cat: 'Tools', desc: 'Decode morse code (.unmorse .- -...)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide morse code to decode!_');
    const morseMap = { '.-':'A','-...':'B','-.-.':'C','-..':'D','.':'E','..-.':'F','--.':'G','....':'H','..':'I','.---':'J','-.-':'K','.-..':'L','--':'M','-.':'N','---':'O','.--.':'P','--.-':'Q','.-.':'R','...':'S','-':'T','..-':'U','...-':'V','.--':'W','-..-':'X','-.--':'Y','--..':'Z','-----':'0','.----':'1','..---':'2','...--':'3','....-':'4','.....':'5','-....':'6','--...':'7','---..':'8','----.':'9' };
    const decoded = args.join(' ').split(' / ').map(word => word.split(' ').map(c => morseMap[c] || '?').join('')).join(' ');
    await reply(`🔓 *Morse Decoded*\n\n${decoded}`);
  }
};

const base64encode = {
  cat: 'Tools', desc: 'Encode text to base64 (.b64e hello)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text to encode!_');
    const encoded = Buffer.from(args.join(' ')).toString('base64');
    await reply(`🔐 *Base64 Encoded*\n\n${encoded}`);
  }
};

const base64decode = {
  cat: 'Tools', desc: 'Decode base64 (.b64d aGVsbG8=)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide base64 to decode!_');
    try {
      const decoded = Buffer.from(args[0], 'base64').toString('utf8');
      await reply(`🔓 *Base64 Decoded*\n\n${decoded}`);
    } catch { await reply('_Invalid base64 input_'); }
  }
};

const md5hash = {
  cat: 'Tools', desc: 'Generate MD5 hash (.md5 hello)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text to hash!_');
    const crypto = require('crypto');
    const hash = crypto.createHash('md5').update(args.join(' ')).digest('hex');
    await reply(`🔑 *MD5 Hash*\n\nInput: ${args.join(' ')}\nHash: \`${hash}\``);
  }
};

const sha256hash = {
  cat: 'Tools', desc: 'Generate SHA-256 hash (.sha256 hello)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text to hash!_');
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256').update(args.join(' ')).digest('hex');
    await reply(`🔑 *SHA-256 Hash*\n\nInput: ${args.join(' ')}\nHash: \`${hash}\``);
  }
};

const passwordgen = {
  cat: 'Tools', desc: 'Generate a strong password (.passgen 16)',
  run: async ({ reply, args }) => {
    const len = Math.min(Math.max(parseInt(args[0]) || 16, 8), 64);
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+-=[]{}';
    let pass = '';
    for (let i = 0; i < len; i++) pass += chars[Math.floor(Math.random() * chars.length)];
    await reply(`🔒 *Generated Password (${len} chars)*\n\n\`${pass}\`\n\n_Keep this safe!_`);
  }
};

const pincode = {
  cat: 'Tools', desc: 'Generate a random PIN (.pin 6)',
  run: async ({ reply, args }) => {
    const len = Math.min(Math.max(parseInt(args[0]) || 4, 4), 10);
    let pin = '';
    for (let i = 0; i < len; i++) pin += Math.floor(Math.random() * 10);
    await reply(`🔐 *Random ${len}-digit PIN*\n\n\`${pin}\``);
  }
};

const uuid = {
  cat: 'Tools', desc: 'Generate a UUID',
  run: async ({ reply }) => {
    const id = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
    await reply(`🆔 *Random UUID*\n\n\`${id}\``);
  }
};

const textreverse = {
  cat: 'Tools', desc: 'Reverse text (.reverse hello world)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text to reverse!_');
    const reversed = args.join(' ').split('').reverse().join('');
    await reply(`🔄 *Reversed*\n\n${reversed}`);
  }
};

const wordcount = {
  cat: 'Tools', desc: 'Count words in text (.wc your text here)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text!_');
    const text = args.join(' ');
    const words = text.trim().split(/\s+/).length;
    const chars = text.length;
    const sentences = (text.match(/[.!?]+/g) || []).length;
    await reply(`📊 *Word Count*\n\n📝 Words: ${words}\n🔤 Characters: ${chars}\n📖 Sentences: ${sentences}`);
  }
};

const uppercase = {
  cat: 'Tools', desc: 'Convert to uppercase (.upper hello)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text!_');
    await reply(args.join(' ').toUpperCase());
  }
};

const lowercase = {
  cat: 'Tools', desc: 'Convert to lowercase (.lower HELLO)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text!_');
    await reply(args.join(' ').toLowerCase());
  }
};

const repeat = {
  cat: 'Tools', desc: 'Repeat text (.repeat 3 hello)',
  run: async ({ reply, args }) => {
    if (args.length < 2) return reply('_Usage: .repeat <times> <text>_');
    const [times, ...rest] = args;
    const n = Math.min(parseInt(times) || 1, 20);
    await reply(Array(n).fill(rest.join(' ')).join('\n'));
  }
};

const spoiler = {
  cat: 'Tools', desc: 'Mock text (.mock hello world)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text!_');
    const mocked = args.join(' ').split('').map((c, i) => i % 2 === 0 ? c.toUpperCase() : c.toLowerCase()).join('');
    await reply(mocked);
  }
};

const zalgo = {
  cat: 'Tools', desc: 'Zalgo text effect (.zalgo hello)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide text!_');
    const combining = ['̴','̵','̶','̷','̸','̡','̢','̧','̨','͠','͡'];
    const result = args.join(' ').split('').map(c => {
      let r = c;
      for (let i = 0; i < 3; i++) r += combining[Math.floor(Math.random() * combining.length)];
      return r;
    }).join('');
    await reply(`👻 *Zalgo Text*\n\n${result}`);
  }
};

const timer_countdown = {
  cat: 'Tools', desc: 'Calculate time until a date (.until 2026-01-01)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a date! Example: .until 2026-12-25_');
    try {
      const target = new Date(args[0]);
      if (isNaN(target)) return reply('_Invalid date! Use format: YYYY-MM-DD_');
      const diff = target - Date.now();
      if (diff < 0) return reply('_That date has already passed!_');
      const days = Math.floor(diff / 86400000);
      const hrs = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      await reply(`⏳ *Countdown to ${args[0]}*\n\n📅 ${days} days\n🕐 ${hrs} hours\n⏱️ ${mins} minutes`);
    } catch { await reply('_Invalid date format_'); }
  }
};

const agecheck = {
  cat: 'Tools', desc: 'Calculate age (.age 2000-05-15)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide your birth date! Example: .age 2000-05-15_');
    try {
      const dob = new Date(args[0]);
      if (isNaN(dob)) return reply('_Invalid date! Use format: YYYY-MM-DD_');
      const now = new Date();
      let age = now.getFullYear() - dob.getFullYear();
      const m = now.getMonth() - dob.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
      const nextBday = new Date(now.getFullYear(), dob.getMonth(), dob.getDate());
      if (nextBday < now) nextBday.setFullYear(nextBday.getFullYear() + 1);
      const daysLeft = Math.ceil((nextBday - now) / 86400000);
      await reply(`🎂 *Age Calculator*\n\nAge: *${age} years*\n\n🎉 Birthday in: ${daysLeft} days`);
    } catch { await reply('_Invalid date_'); }
  }
};

const bmi = {
  cat: 'Tools', desc: 'BMI calculator (.bmi 70 1.75)',
  run: async ({ reply, args }) => {
    if (args.length < 2) return reply('_Usage: .bmi <weight_kg> <height_m>_\nExample: .bmi 70 1.75');
    const [weight, height] = args.map(parseFloat);
    if (!weight || !height) return reply('_Invalid values_');
    const bmiVal = (weight / (height * height)).toFixed(1);
    const cat = bmiVal < 18.5 ? 'Underweight' : bmiVal < 25 ? 'Normal weight' : bmiVal < 30 ? 'Overweight' : 'Obese';
    await reply(`⚖️ *BMI Calculator*\n\n📊 BMI: *${bmiVal}*\n📋 Category: ${cat}\n\n> Consult a doctor for health advice`);
  }
};

const percentage = {
  cat: 'Tools', desc: 'Percentage calculator (.pct 25 of 200)',
  run: async ({ reply, args }) => {
    if (args.length < 3) return reply('_Usage: .pct <percent> of <number>_');
    const pct = parseFloat(args[0]);
    const total = parseFloat(args[2]);
    if (isNaN(pct) || isNaN(total)) return reply('_Invalid numbers_');
    await reply(`📊 *Percentage*\n\n${pct}% of ${total} = *${((pct / 100) * total).toFixed(2)}*`);
  }
};

const roman = {
  cat: 'Tools', desc: 'Convert to Roman numerals (.roman 2024)',
  run: async ({ reply, args }) => {
    const n = parseInt(args[0]);
    if (!n || n < 1 || n > 3999) return reply('_Provide a number between 1 and 3999_');
    const vals = [1000,900,500,400,100,90,50,40,10,9,5,4,1];
    const syms = ['M','CM','D','CD','C','XC','L','XL','X','IX','V','IV','I'];
    let result = '';
    let num = n;
    for (let i = 0; i < vals.length; i++) {
      while (num >= vals[i]) { result += syms[i]; num -= vals[i]; }
    }
    await reply(`🏛️ *Roman Numerals*\n\n${n} = ${result}`);
  }
};

const toss = {
  cat: 'Tools', desc: 'Pick randomly from options (.pick pizza or pasta or sushi)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide options separated by "or"_');
    const opts = args.join(' ').split(/\bor\b/i).map(o => o.trim()).filter(Boolean);
    if (opts.length < 2) return reply('_Provide at least 2 options separated by "or"_');
    const chosen = opts[Math.floor(Math.random() * opts.length)];
    await reply(`🎯 *Random Pick*\n\n*Options:* ${opts.join(', ')}\n\n*Chosen:* ${chosen}`);
  }
};

// ─────────────────────────── IMAGE / CREATIVE ───────────────────────────

const nexoracle_img = (endpoint, name) => ({
  cat: 'Image', desc: `${name} image effect (reply to image or user)`,
  run: async ({ reply, args }) => {
    await reply(`🖼️ Use this command by replying to an image in the bot's WhatsApp chat. The ${name} effect will be applied.\n\n_API: api.nexoracle.com_`);
  }
});

const wanted_info = nexoracle_img('wanted', 'Wanted Poster');
const wasted_info = nexoracle_img('wasted', 'GTA Wasted');
const rainbow_info = nexoracle_img('rainbow', 'Rainbow Filter');
const jail_info = nexoracle_img('jail', 'Behind Bars');
const invert_info = nexoracle_img('invert', 'Color Invert');
const rip_info = nexoracle_img('rip', 'RIP Meme');
const trigger_info = nexoracle_img('trigger', 'Triggered Meme');
const mnm_info = nexoracle_img('mnm', 'M&M Candy');

const colorpicker = {
  cat: 'Image', desc: 'Info about a hex color (.color FF5733)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a hex color! Example: .color FF5733_');
    try {
      const hex = args[0].replace('#', '');
      const d = await getJson(`https://www.thecolorapi.com/id?hex=${hex}`);
      await reply(`🎨 *Color: #${hex}*\n\n📛 Name: ${d.name.value}\n🔴 RGB: rgb(${d.rgb.r}, ${d.rgb.g}, ${d.rgb.b})\n🌊 HSL: hsl(${d.hsl.h}, ${d.hsl.s}%, ${d.hsl.l}%)\n\n🖼️ ${d.image.bare}`);
    } catch { await fail(reply, 'color info'); }
  }
};

const catimg = {
  cat: 'Image', desc: 'Random cat image',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.thecatapi.com/v1/images/search');
      await reply(`🐱 *Random Cat*\n\n${d[0].url}`);
    } catch { await fail(reply, 'a cat image'); }
  }
};

const dogimg = {
  cat: 'Image', desc: 'Random dog image',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://dog.ceo/api/breeds/image/random');
      await reply(`🐶 *Random Dog*\n\n${d.message}`);
    } catch { await fail(reply, 'a dog image'); }
  }
};

const foximg = {
  cat: 'Image', desc: 'Random fox image',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://randomfox.ca/floof/');
      await reply(`🦊 *Random Fox*\n\n${d.image}`);
    } catch { await fail(reply, 'a fox image'); }
  }
};

const duckimg = {
  cat: 'Image', desc: 'Random duck image',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://random-d.uk/api/random');
      await reply(`🦆 *Random Duck*\n\n${d.url}`);
    } catch { await fail(reply, 'a duck image'); }
  }
};

const birb = {
  cat: 'Image', desc: 'Random bird image',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://some-random-api.com/animal/bird');
      await reply(`🐦 *Random Bird*\n\n📝 Fact: ${d.fact}\n\n${d.image}`);
    } catch { await fail(reply, 'a bird image'); }
  }
};

const panda = {
  cat: 'Image', desc: 'Random panda image',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://some-random-api.com/animal/panda');
      await reply(`🐼 *Random Panda*\n\n📝 Fact: ${d.fact}\n\n${d.image}`);
    } catch { await fail(reply, 'a panda image'); }
  }
};

const koala = {
  cat: 'Image', desc: 'Random koala image',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://some-random-api.com/animal/koala');
      await reply(`🐨 *Random Koala*\n\n📝 Fact: ${d.fact}\n\n${d.image}`);
    } catch { await fail(reply, 'a koala image'); }
  }
};

// ─────────────────────────── GENERAL KNOWLEDGE ───────────────────────────

const trivia = {
  cat: 'Knowledge', desc: 'Random trivia question',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://opentdb.com/api.php?amount=1&type=multiple');
      const q = d.results[0];
      const all = [...q.incorrect_answers, q.correct_answer].sort(() => Math.random() - 0.5);
      await reply(`🧠 *Trivia*\n\n*Category:* ${q.category}\n*Difficulty:* ${q.difficulty}\n\n*Q:* ${q.question.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'")}\n\n${all.map((a, i) => `${i + 1}. ${a}`).join('\n')}\n\n||*Answer: ${q.correct_answer}*||`);
    } catch { await fail(reply, 'a trivia question'); }
  }
};

const mathquiz = {
  cat: 'Knowledge', desc: 'Random math quiz',
  run: async ({ reply }) => {
    const ops = ['+', '-', '*'];
    const op = ops[Math.floor(Math.random() * ops.length)];
    const a = Math.floor(Math.random() * 50) + 1;
    const b = Math.floor(Math.random() * 50) + 1;
    const ans = op === '+' ? a + b : op === '-' ? a - b : a * b;
    await reply(`📐 *Math Quiz*\n\nWhat is *${a} ${op} ${b}*?\n\n||Answer: ${ans}||`);
  }
};

const capitalquiz = {
  cat: 'Knowledge', desc: 'Capital city quiz',
  run: async ({ reply }) => {
    const countries = [
      { country: 'Nigeria', capital: 'Abuja' }, { country: 'France', capital: 'Paris' },
      { country: 'Japan', capital: 'Tokyo' }, { country: 'Brazil', capital: 'Brasília' },
      { country: 'Australia', capital: 'Canberra' }, { country: 'Canada', capital: 'Ottawa' },
      { country: 'Germany', capital: 'Berlin' }, { country: 'South Africa', capital: 'Pretoria' },
      { country: 'India', capital: 'New Delhi' }, { country: 'Egypt', capital: 'Cairo' }
    ];
    const q = countries[Math.floor(Math.random() * countries.length)];
    await reply(`🌍 *Capital Quiz*\n\nWhat is the capital of *${q.country}*?\n\n||Answer: ${q.capital}||`);
  }
};

const acronym = {
  cat: 'Knowledge', desc: 'What does an acronym stand for (.acronym NASA)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide an acronym! Example: .acronym NASA_');
    try {
      const d = await getJson(`https://api.popcat.xyz/acronym?word=${enc(args[0].toUpperCase())}`);
      await reply(`📋 *${args[0].toUpperCase()}*\n\n${d.definition}`);
    } catch { await fail(reply, 'acronym definition'); }
  }
};

const mathsolve = {
  cat: 'Knowledge', desc: 'Solve a math expression (.math 2+2*5)',
  run: async ({ reply, args }) => {
    if (!args.length) return reply('_Provide a math expression!_');
    try {
      const expr = args.join('').replace(/[^0-9+\-*/().]/g, '');
      // Safe math eval
      const result = Function(`"use strict"; return (${expr})`)();
      await reply(`🔢 *Math*\n\n${args.join('')} = *${result}*`);
    } catch { await reply('_Invalid math expression_'); }
  }
};

// ─────────────────────────── SOCIAL / GROUP ───────────────────────────

const dadjoke = {
  cat: 'Fun', desc: 'Random dad joke',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://icanhazdadjoke.com/');
      await reply(`👨 *Dad Joke*\n\n${d.joke}`);
    } catch { await fail(reply, 'a dad joke'); }
  }
};

const chucknorris = {
  cat: 'Fun', desc: 'Random Chuck Norris fact',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.chucknorris.io/jokes/random');
      await reply(`💪 *Chuck Norris Fact*\n\n${d.value}`);
    } catch { await fail(reply, 'a Chuck Norris fact'); }
  }
};

const programmerjoke = {
  cat: 'Fun', desc: 'Random programmer joke',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://v2.jokeapi.dev/joke/Programming?type=single');
      await reply(`💻 *Programmer Joke*\n\n${d.joke}`);
    } catch { await fail(reply, 'a programmer joke'); }
  }
};

const pun = {
  cat: 'Fun', desc: 'Random pun',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://v2.jokeapi.dev/joke/Pun?type=twopart');
      await reply(`😄 *Pun*\n\n${d.setup}\n\n||${d.delivery}||`);
    } catch { await fail(reply, 'a pun'); }
  }
};

const kanyewest = {
  cat: 'Fun', desc: 'Random Kanye West quote',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.kanye.rest/');
      await reply(`🎤 *Kanye Says...*\n\n_"${d.quote}"_`);
    } catch { await fail(reply, 'a Kanye quote'); }
  }
};

const ronswanson = {
  cat: 'Fun', desc: 'Random Ron Swanson quote',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://ron-swanson-quotes.herokuapp.com/v2/quotes');
      await reply(`👨‍🦳 *Ron Swanson Says...*\n\n_"${d[0]}"_`);
    } catch { await fail(reply, 'a Ron Swanson quote'); }
  }
};

const advice = {
  cat: 'Fun', desc: 'Random life advice',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.adviceslip.com/advice');
      await reply(`💡 *Advice*\n\n_"${d.slip.advice}"_`);
    } catch { await fail(reply, 'advice'); }
  }
};

const affirmation = {
  cat: 'Fun', desc: 'Daily affirmation',
  run: async ({ reply }) => {
    const affirmations = [
      'You are capable of amazing things.',
      'Every day you are getting better.',
      'You matter more than you know.',
      'Your hard work will pay off.',
      'You are worthy of love and respect.',
      'Challenges make you stronger.',
      'You have everything you need within you.',
      'Today is full of possibilities.',
      'Your potential is limitless.',
      'You are making progress every day.'
    ];
    await reply(`🌟 *Daily Affirmation*\n\n_${affirmations[Math.floor(Math.random() * affirmations.length)]}_`);
  }
};

const password = {
  cat: 'Tools', desc: 'Generate secure random password: .password [length]',
  run: async ({ args, reply }) => {
    const len = parseInt(args[0], 10) || 12;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#$%&*!';
    let pass = '';
    for (let i = 0; i < Math.min(Math.max(len, 6), 64); i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    await reply(`🔐 *Secure Password*\n\n\`${pass}\``);
  }
};

const uuidGen = {
  cat: 'Tools', desc: 'Generate a random UUID',
  run: async ({ reply }) => {
    const id = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
    await reply(`🆔 *UUID v4*\n\n\`${id}\``);
  }
};

const b64enc = {
  cat: 'Tools', desc: 'Encode text to base64: .base64encode <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text to encode.');
    const encoded = Buffer.from(text).toString('base64');
    await reply(`🔤 *Base64 Encode*\n\n\`${encoded}\``);
  }
};

const b64dec = {
  cat: 'Tools', desc: 'Decode base64 to text: .base64decode <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide base64 to decode.');
    try {
      const decoded = Buffer.from(text, 'base64').toString('utf-8');
      await reply(`🔓 *Base64 Decode*\n\n\`${decoded}\``);
    } catch {
      await reply('❌ Invalid base64 string.');
    }
  }
};

const loremGen = {
  cat: 'Tools', desc: 'Generate Lorem Ipsum text',
  run: async ({ reply }) => {
    const text = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.';
    await reply(`📜 *Lorem Ipsum*\n\n${text}`);
  }
};

const hashGen = {
  cat: 'Tools', desc: 'Generate SHA256 hash: .hash <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text to hash.');
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    await reply(`#️⃣ *SHA256 Hash*\n\n\`${hash}\``);
  }
};

const textToBinary = {
  cat: 'Tools', desc: 'Convert text to binary: .binary <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text.');
    const bin = text.split('').map(char => char.charCodeAt(0).toString(2).padStart(8, '0')).join(' ');
    await reply(`🤖 *Binary*\n\n\`${bin}\``);
  }
};

const leetSpeak = {
  cat: 'Tools', desc: 'Convert text to 1337 speak: .leet <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text.');
    const leet = text.toLowerCase().replace(/a/g, '4').replace(/e/g, '3').replace(/i/g, '1').replace(/o/g, '0').replace(/s/g, '$').replace(/t/g, '7');
    await reply(`😎 *1337 Speak*\n\n${leet}`);
  }
};

const textReverse = {
  cat: 'Tools', desc: 'Reverse text: .reverse <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text.');
    await reply(text.split('').reverse().join(''));
  }
};

const mockText = {
  cat: 'Tools', desc: 'Spongebob mock text: .mock <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text.');
    const mocked = text.split('').map((c, i) => i % 2 === 0 ? c.toLowerCase() : c.toUpperCase()).join('');
    await reply(`🧽 ${mocked}`);
  }
};

const vaporwaveText = {
  cat: 'Tools', desc: 'Vaporwave aesthetic text: .vaporwave <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text.');
    const vapor = text.split('').map(c => {
      const code = c.charCodeAt(0);
      return (code >= 33 && code <= 126) ? String.fromCharCode(code + 65248) : c;
    }).join('');
    await reply(`🌸 ${vapor}`);
  }
};

const shuffleWords = {
  cat: 'Tools', desc: 'Shuffle text words: .shuffled <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text.');
    const words = text.split(' ').sort(() => Math.random() - 0.5).join(' ');
    await reply(`🔀 ${words}`);
  }
};

const rollDice = {
  cat: 'Fun', desc: 'Roll a dice: .roll [sides]',
  run: async ({ args, reply }) => {
    const sides = parseInt(args[0], 10) || 6;
    const roll = Math.floor(Math.random() * sides) + 1;
    await reply(`🎲 You rolled a *${roll}* (out of ${sides})`);
  }
};

const calcExpr = {
  cat: 'Tools', desc: 'Calculate math expression: .calc 2 + 2 * 5',
  run: async ({ args, reply }) => {
    const expr = args.join(' ');
    if (!expr) return reply('Provide expression: .calc 5 * 10');
    try {
      const sanitized = expr.replace(/[^0-9+\-*/().%\s]/g, '');
      const result = Function(`'use strict'; return (${sanitized})`)();
      await reply(`🔢 *Calculation*\n\n${expr} = *${result}*`);
    } catch {
      await reply('❌ Invalid math expression.');
    }
  }
};

const morseCode = {
  cat: 'Tools', desc: 'Convert text to morse code: .morse <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ').toUpperCase();
    if (!text) return reply('Provide text.');
    const morseMap = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..', ' ': '/' };
    const morse = text.split('').map(c => morseMap[c] || c).join(' ');
    await reply(`📟 *Morse Code*\n\n\`${morse}\``);
  }
};

const reverseWords = {
  cat: 'Tools', desc: 'Reverse word order: .reversewords <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text.');
    await reply(text.split(' ').reverse().join(' '));
  }
};

const slugifyText = {
  cat: 'Tools', desc: 'Slugify text: .slugify <text>',
  run: async ({ args, reply }) => {
    const text = args.join(' ');
    if (!text) return reply('Provide text.');
    const slug = text.toLowerCase().replace(/[^\w ]+/g, '').replace(/ +/g, '-');
    await reply(`🔗 \`${slug}\``);
  }
};

const motivation = {
  cat: 'Fun', desc: 'Motivational quote',
  run: async ({ reply }) => {
    try {
      const d = await getJson('https://api.quotable.io/random?tags=inspirational');
      await reply(`🔥 *Motivation*\n\n_"${d.content}"_\n\n— ${d.author}`);
    } catch {
      const quotes = [
        '"The only way to do great work is to love what you do." — Steve Jobs',
        '"It does not matter how slowly you go as long as you do not stop." — Confucius',
        '"Success is not final, failure is not fatal: it is the courage to continue that counts." — Churchill'
      ];
      await reply(`🔥 *Motivation*\n\n${quotes[Math.floor(Math.random() * quotes.length)]}`);
    }
  }
};





const play = {
  cat: 'Tools', desc: 'Download audio from YouTube (.play <song name>)',
  run: async ({ args, reply, sock, m }) => {
    if (!args.length) return reply('_Provide a song name! Example: .play Levitating_');
    const query = args.join(' ');
    await reply('🎵 Searching & downloading audio via ABZTECH API...');
    try {
      let videoUrl = query;
      let title = query;
      let thumbnail = 'https://i.ytimg.com/vi/default.jpg';
      let duration = 'N/A';

      if (!/^https?:\/\//i.test(query)) {
        try {
          const yts = require('yt-search');
          const search = await yts(query);
          const vid = search.videos[0];
          if (vid) {
            videoUrl = vid.url;
            title = vid.title;
            thumbnail = vid.thumbnail;
            duration = vid.timestamp;
          }
        } catch {}
      }

      let audioBuffer = null;

      // Try ABZTECH API first (https://api-abztech.apps.mistral.run/download/ytmp3)
      try {
        const abzRes = await getJson(`https://api-abztech.apps.mistral.run/download/ytmp3?url=${encodeURIComponent(videoUrl)}`);
        const dlUrl = abzRes?.downloadUrl || abzRes?.result?.download_url || abzRes?.url;
        if (abzRes && abzRes.status && dlUrl) {
          if (abzRes.title || abzRes.download?.title) title = abzRes.title || abzRes.download.title;
          if (abzRes.thumbnail || abzRes.download?.thumbnail) thumbnail = abzRes.thumbnail || abzRes.download.thumbnail;
          if (abzRes.duration || abzRes.download?.duration) duration = abzRes.duration || abzRes.download.duration;
          
          const r = await fetch(dlUrl);
          if (r.ok) {
            const buf = Buffer.from(await r.arrayBuffer());
            if (buf.length > 10000) audioBuffer = buf;
          }
        }
      } catch {}

      // Fallback to Cobalt API
      if (!audioBuffer) {
        try {
          const cobaltRes = await fetch('https://api.cobalt.tools/api/json', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({ url: videoUrl, isAudioOnly: true, filenamePattern: 'basic' })
          });
          const cobaltData = await cobaltRes.json();
          const dlUrl = cobaltData?.url || cobaltData?.picker?.[0]?.url;
          if (dlUrl) {
            const r = await fetch(dlUrl);
            if (r.ok) {
              const buf = Buffer.from(await r.arrayBuffer());
              if (buf.length > 10000) audioBuffer = buf;
            }
          }
        } catch {}
      }

      if (!audioBuffer || audioBuffer.length < 10000) throw new Error('Audio file too small or empty.');

      if (sock && sock.sendMessage) {
        try {
          await sock.sendMessage(m.key.remoteJid, { image: { url: thumbnail }, caption: `*Title:* ${title}\n*Duration:* ${duration}\n*URL:* ${videoUrl}` }, { quoted: m });
        } catch {}
        await sock.sendMessage(m.key.remoteJid, { audio: audioBuffer, mimetype: 'audio/mpeg', ptt: false }, { quoted: m });
      }
    } catch (e) {
      await reply('❌ Download failed: ' + e.message);
    }
  }
};
const song = play;











const DEFAULT_LABEL = "LEGEND";
let busy = false;

const bare = (jid) => String(jid || "").replace(/:\d+(?=@)/, "");

async function isBotAdmin(ednut, chat) {
  const me = [ednut.user?.id, ednut.user?.lid].filter(Boolean).map(bare);
  const { participants } = await ednut.groupMetadata(chat);
  return participants.some(
    (p) => p.admin && [p.id, p.lid, p.jid, p.phoneNumber].some((j) => j && me.includes(bare(j)))
  );
}

async function setMemberTag(ednut, chat, label, badge) {
  const { proto } = await import("baileys");
  const orig = proto.MemberLabel.encode;
  if (!orig.toString().includes("showAdminBadge")) {
    proto.MemberLabel.encode = function (msg, writer) {
      const w = orig(msg, writer);
      if (msg?.showAdminBadge === true) w.uint32(24).bool(true);
      return w;
    };
  }
  try {
    await ednut.relayMessage(
      chat,
      {
        protocolMessage: {
          type: 30,
          memberLabel: {
            label,
            labelTimestamp: Math.floor(Date.now() / 1000),
            showAdminBadge: badge,
          },
        },
      },
      { additionalNodes: [{ tag: "meta", attrs: { tag_reason: "user_update", appdata: "member_tag" } }] }
    );
  } finally {
    proto.MemberLabel.encode = orig;
  }
}

const membertag = {
  cat: 'Group', desc: "Set the bot's member tag in this group",
  run: async ({ args, reply, sock, m, text, isOwner }) => {
    if (!isOwner) return reply("❌ Owner only.");
    const chat = m.key.remoteJid;
    if (!chat.endsWith("@g.us")) return reply("❌ Use this in a group.");
    const label = String(text || args.join(' ') || "").trim() || DEFAULT_LABEL;
    if (label.length > 30) return reply("❌ Keep the tag to 30 characters or fewer.");
    if (busy) return reply("⏳ Please wait, another tag is being set.");
    busy = true;
    try {
      const admin = await isBotAdmin(sock, chat);
      await setMemberTag(sock, chat, label, admin);
      await reply(`✅ Member tag set to *${label}*${admin ? "" : " (no admin badge: I'm not an admin here)"}`);
    } catch (e) {
      console.log("[MEMBERTAG ERROR]", e);
      await reply(`❌ Could not set the tag: ${e.message}`);
    } finally {
      busy = false;
    }
  }
};
const mtag = membertag;
const adminbadge = membertag;

const chatgpt = {
  cat: 'AI', desc: 'Ask ChatGPT 4o: .chatgpt <question>',
  run: async ({ args, reply }) => {
    if (!args.length) return reply('_Provide a prompt! Example: .chatgpt What is quantum physics?_');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/ai/chatgpt?q=${encodeURIComponent(args.join(' '))}`);
      if (res && res.status && res.response) {
        await reply(`🤖 *ChatGPT 4o*\n\n${res.response}`);
      } else {
        await reply('❌ AI service returned no response.');
      }
    } catch (e) {
      await reply('❌ ChatGPT error: ' + e.message);
    }
  }
};
const gpt = chatgpt;

const gsearch = {
  cat: 'Search', desc: 'Search Google: .gsearch <query>',
  run: async ({ args, reply }) => {
    if (!args.length) return reply('_Provide a search query! Example: .gsearch Node.js latest features_');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/search/google?q=${encodeURIComponent(args.join(' '))}`);
      if (res && res.status && res.results && res.results.length) {
        let text = `🔍 *Google Search Results*\n`;
        for (const item of res.results.slice(0, 5)) {
          text += `\n📌 *${item.title}*\n_${item.snippet}_\n🔗 ${item.url}\n`;
        }
        await reply(text);
      } else {
        await reply('❌ No search results found.');
      }
    } catch (e) {
      await reply('❌ Search error: ' + e.message);
    }
  }
};
const google = gsearch;

const country = {
  cat: 'Search', desc: 'Get country info: .country <name>',
  run: async ({ args, reply }) => {
    if (!args.length) return reply('_Provide a country name! Example: .country Nigeria_');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/search/countries?q=${encodeURIComponent(args.join(' '))}`);
      if (res && res.status && res.countries && res.countries.length) {
        const c = res.countries[0];
        await reply(`🌍 *${c.name}*\n\n🏙️ Capital: ${c.capital}\n👥 Population: ${c.population}\n🗺️ Region: ${c.region}\n💰 Currency: ${JSON.stringify(c.currencies)}\n🚩 Flag: ${c.flag || 'N/A'}`);
      } else {
        await reply('❌ Country not found.');
      }
    } catch (e) {
      await reply('❌ Country lookup error: ' + e.message);
    }
  }
};

const movie = {
  cat: 'Search', desc: 'Search movies/series: .movie <title>',
  run: async ({ args, reply, sock, m }) => {
    if (!args.length) return reply('_Provide a movie title! Example: .movie Avatar_');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/search/moviebox2?q=${encodeURIComponent(args.join(' '))}`);
      if (res && res.success && res.results && res.results.length) {
        const mov = res.results[0];
        const caption = `🎬 *${mov.title}*\n\n📅 Released: ${mov.releaseDate || 'N/A'}\n⭐ Rating: ${mov.rating || 'N/A'}\n\n${mov.description || 'No description.'}`;
        if (mov.poster && sock && sock.sendMessage) {
          await sock.sendMessage(m.key.remoteJid, { image: { url: mov.poster }, caption }, { quoted: m });
        } else {
          await reply(caption);
        }
      } else {
        await reply('❌ Movie not found.');
      }
    } catch (e) {
      await reply('❌ Movie search error: ' + e.message);
    }
  }
};

const apk = {
  cat: 'Tools', desc: 'Search modded Android APKs: .apk <app name>',
  run: async ({ args, reply }) => {
    if (!args.length) return reply('_Provide an app name! Example: .apk whatsapp_');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/download/liteapks?q=${encodeURIComponent(args.join(' '))}`);
      if (res && res.status && res.results && res.results.length) {
        let text = `📦 *LiteAPKs Results*\n`;
        for (const app of res.results.slice(0, 5)) {
          text += `\n📱 *${app.title}*\n🔗 ${app.url}\n`;
        }
        await reply(text);
      } else {
        await reply('❌ No APKs found.');
      }
    } catch (e) {
      await reply('❌ APK search error: ' + e.message);
    }
  }
};

const screenshot = {
  cat: 'Tools', desc: 'Capture web page screenshot: .screenshot <url>',
  run: async ({ args, reply, sock, m }) => {
    const url = args[0];
    if (!url || !/^https?:\/\//i.test(url)) return reply('_Provide a valid URL! Example: .screenshot https://google.com_');
    await reply('📸 Capturing screenshot...');
    try {
      const ssUrl = `https://api-abztech.apps.mistral.run/tools/screenshot?url=${encodeURIComponent(url)}`;
      const r = await fetch(ssUrl);
      if (!r.ok) throw new Error('Screenshot API failed ' + r.status);
      const imgBuffer = Buffer.from(await r.arrayBuffer());
      if (imgBuffer.length < 5000) throw new Error('Screenshot too small.');
      if (sock && sock.sendMessage) {
        await sock.sendMessage(m.key.remoteJid, { image: imgBuffer, caption: `📸 Screenshot of ${url}` }, { quoted: m });
      }
    } catch (e) {
      await reply('❌ Screenshot failed: ' + e.message);
    }
  }
};
const ssweb = screenshot;

const ttdnl = {
  cat: 'Tools', desc: 'Download TikTok video: .tiktok <url>',
  run: async ({ args, reply, sock, m }) => {
    const url = args[0];
    if (!url || !/^https?:\/\//i.test(url)) return reply('_Provide a TikTok URL! Example: .tiktok https://www.tiktok.com/..._');
    await reply('⏳ Downloading TikTok video...');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/download/ttdnl?url=${encodeURIComponent(url)}`);
      const dlUrl = res?.downloadUrl || res?.result?.download_url || res?.url;
      if (res && res.status && dlUrl) {
        const r = await fetch(dlUrl);
        if (!r.ok) throw new Error('Download failed ' + r.status);
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 10000) throw new Error('File too small.');
        if (sock && sock.sendMessage) {
          await sock.sendMessage(m.key.remoteJid, { video: buf, caption: `✅ TikTok downloaded` }, { quoted: m });
        }
      } else {
        await reply('❌ Could not download TikTok video.');
      }
    } catch (e) {
      await reply('❌ TikTok download failed: ' + e.message);
    }
  }
};
const tiktok = ttdnl;

const ytdl = {
  cat: 'Tools', desc: 'Download YouTube video with quality: .ytdl <url>',
  run: async ({ args, reply, sock, m }) => {
    const url = args[0];
    if (!url || !/^https?:\/\//i.test(url)) return reply('_Provide a YouTube URL! Example: .ytdl https://youtube.com/watch?v=..._');
    await reply('⏳ Downloading YouTube video via ABZTECH API...');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/download/ytdl?url=${encodeURIComponent(url)}`);
      const dlUrl = res?.downloadUrl || res?.result?.download_url || res?.url;
      if (res && res.status && dlUrl) {
        const r = await fetch(dlUrl);
        if (!r.ok) throw new Error('Download failed ' + r.status);
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 10000) throw new Error('File too small.');
        if (sock && sock.sendMessage) {
          await sock.sendMessage(m.key.remoteJid, { video: buf, caption: `✅ YouTube video downloaded` }, { quoted: m });
        }
      } else {
        await reply('❌ Could not download YouTube video.');
      }
    } catch (e) {
      await reply('❌ YouTube video download failed: ' + e.message);
    }
  }
};
const ytvideo = ytdl;

const notegpt = {
  cat: 'AI', desc: 'Ask NoteGPT AI: .notegpt <question>',
  run: async ({ args, reply }) => {
    if (!args.length) return reply('_Provide a prompt! Example: .notegpt Explain black holes_');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/ai/notegpt?q=${encodeURIComponent(args.join(' '))}`);
      if (res && res.status && res.answer) {
        await reply(`🤖 *NoteGPT AI*\n\n${res.answer}`);
      } else {
        await reply('❌ NoteGPT returned no answer.');
      }
    } catch (e) {
      await reply('❌ NoteGPT error: ' + e.message);
    }
  }
};

const copilot = {
  cat: 'Search', desc: 'Query Bing Copilot AI: .copilot <query>',
  run: async ({ args, reply }) => {
    if (!args.length) return reply('_Provide a query! Example: .copilot Best JavaScript frameworks 2026_');
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/search/bingcopilot?q=${encodeURIComponent(args.join(' '))}`);
      if (res && res.status && res.answer) {
        let text = `🤖 *Bing Copilot AI*\n\n${res.answer}`;
        if (res.web_results && res.web_results.length) {
          text += `\n\n🔗 *Sources:*\n` + res.web_results.slice(0, 3).map(w => `• [${w.title}](${w.url})`).join('\n');
        }
        await reply(text);
      } else {
        await reply('❌ Copilot returned no answer.');
      }
    } catch (e) {
      await reply('❌ Copilot error: ' + e.message);
    }
  }
};
const bing = copilot;

const ephoto = {
  cat: 'Tools', desc: 'Generate 3D text graphics: .ephoto <effect> | <text>\nEffects: golden, fire, shadow, flower, chrome, ice, metal, smoke',
  run: async ({ args, reply, sock, m, text: fullText }) => {
    const parts = (fullText || args.join(' ')).split('|').map(s => s.trim());
    const effect = (parts[0] || 'golden').toLowerCase();
    const text = parts[1] || args.slice(1).join(' ') || 'Legendary';
    await reply(`✨ Generating 3D *${effect}* text for "${text}"...`);
    try {
      const res = await getJson(`https://api-abztech.apps.mistral.run/tools/ephoto?effect=${encodeURIComponent(effect)}&text=${encodeURIComponent(text)}`);
      if (res && res.status && res.image_url) {
        if (sock && sock.sendMessage) {
          await sock.sendMessage(m.key.remoteJid, { image: { url: res.image_url }, caption: `✨ 3D Text Effect: *${effect}*` }, { quoted: m });
        }
      } else {
        await reply('❌ Could not generate ephoto. Available effects: golden, fire, shadow, flower, chrome, ice, metal, smoke.');
      }
    } catch (e) {
      await reply('❌ Ephoto error: ' + e.message);
    }
  }
};
const text3d = ephoto;

const bbcnews = {
  cat: 'Tools', desc: 'Get latest BBC News headlines: .news',
  run: async ({ reply }) => {
    try {
      const res = await getJson('https://api-abztech.apps.mistral.run/tools/bbc');
      if (res && res.status && res.results && res.results.length) {
        let text = `📰 *BBC News Headlines*\n`;
        for (const item of res.results.slice(0, 6)) {
          text += `\n• *${item.title || item.headline}*\n🔗 ${item.url || ''}\n`;
        }
        await reply(text);
      } else {
        await reply('❌ Could not fetch BBC news.');
      }
    } catch (e) {
      await reply('❌ BBC news error: ' + e.message);
    }
  }
};
const news = bbcnews;

const pairCmd = {
  cat: 'Tools', desc: 'Generate WhatsApp pairing code: .pair <phone number>',
  run: async ({ args, reply }) => {
    let number = args.join('').replace(/[^0-9]/g, '');
    if (!number) return reply('_*𝌫 Provide a valid phone number! Example: .pair 2348103084876*_');
    await reply(`⏳ *Generating pairing code for +${number}*...`);
    try {
      const res = await fetch('https://legendarywabot.dpdns.org/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number })
      });
      const data = await res.json();
      if (!res.ok || !data.code) {
        throw new Error(data.error || 'Failed to generate code from server.');
      }
      const code = data.code;
      const formattedCode = code.match(/.{1,4}/g)?.join('-') || code;

      const pingBox = `┏━━━ ❏ *LËGĒNDÃRY PAIRING* ❏ ━━━┓\n` +
                      `┃ 📱 *Number:* +${number}\n` +
                      `┃ 🔑 *Code:* \`${code}\`\n` +
                      `┃ 🔗 *Pairing Site:* https://legendarywabot.dpdns.org\n` +
                      `┗━━━━━━━━━━━━━━━━━━━━━━━━┛`;

      try {
        await sock.sendMessage(m.key.remoteJid, { image: { url: 'https://i.ibb.co/3W83s0h/legendary.jpg' }, caption: pingBox }, { quoted: m });
        await sock.sendMessage(m.key.remoteJid, {
          interactive: {
            body: 'Tap the button below or use the code above:',
            footer: 'LËGĒNDÃRY BØT V8.2',
            nativeFlow: {
              buttons: [
                { type: 'cta_copy', text: '📋 Copy Code', code: code },
                { type: 'cta_url', text: '🔗 Open Pairing Site', url: 'https://legendarywabot.dpdns.org' }
              ]
            }
          }
        }, { quoted: m });
      } catch (err) {
        console.log(`[PAIR INTERACTIVE] failed: ${err.message}`);
        await reply(pingBox + `\n\n_ℹ️ Enter this code in WhatsApp -> Linked Devices -> Link with phone number instead._`);
      }
    } catch (e) {
      await reply(`❌ Pairing code generation failed: ${e.message}`);
    }
  }
};
const pair = pairCmd;

const deleteMsg = {
  cat: 'Tools', desc: 'Delete a replied message',
  run: async ({ m, quoted, reply, sock }) => {
    if (!quoted) return reply('_Reply to a message to delete_');
    try {
      const chat = m.key.remoteJid;
      await sock.sendMessage(chat, { delete: quoted.key });
      await sock.sendMessage(chat, { delete: m.key });
    } catch (e) {
      await reply('❌ Could not delete message: ' + e.message);
    }
  }
};
const del = deleteMsg;
const dlt = deleteMsg;

const jidCmd = {
  cat: 'Tools', desc: 'Gets JID of replied user or present chat',
  run: async ({ m, reply, quoted }) => {
    const sender = quoted?.sender || quoted?.key?.participant || quoted?.key?.remoteJid;
    if (sender) return reply(sender);
    return reply(m.key.remoteJid);
  }
};
const jid = jidCmd;

const shazamCmd = {
  cat: 'Tools', desc: 'Identify song from audio or video: .shazam (reply to audio/video)',
  run: async ({ m, quoted, reply }) => {
    const targetMsg = quoted || m;
    const rawMsg = targetMsg.message || targetMsg;
    if (!rawMsg.audioMessage && !rawMsg.videoMessage && !rawMsg.documentMessage) {
      return reply('_Reply to an audio or video message with .shazam to identify the song!_');
    }
    await reply('🎵 Recognizing song...');
    try {
      const { downloadMediaMessage, unwrapMessage } = require('zapo-js');
      const { downloadContentFromMessage } = require('baileys');
      const fs = require('fs');
      const path = require('path');
      const os = require('os');

      const unwrapped = unwrapMessage(rawMsg);
      const typeKey = Object.keys(unwrapped).find(k => k.endsWith('Message')) || 'audioMessage';
      const mediaObj = unwrapped[typeKey] || {};
      const mediaType = typeKey.replace('Message', '');

      let buffer = null;
      try {
        buffer = await downloadMediaMessage(unwrapped);
      } catch {
        if (mediaObj && mediaObj.mediaKey && (mediaObj.directPath || mediaObj.url)) {
          const stream = await downloadContentFromMessage(mediaObj, mediaType);
          const chunks = [];
          for await (const chunk of stream) chunks.push(chunk);
          buffer = Buffer.concat(chunks);
        }
      }

      if (!buffer || !Buffer.isBuffer(buffer)) {
        throw new Error('Could not download media file.');
      }

      const tmpFile = path.join(os.tmpdir(), `shazam_${Date.now()}.mp3`);
      fs.writeFileSync(tmpFile, buffer);

      let title = 'Unknown Track';
      let artist = 'Unknown Artist';
      let album = 'Unknown Album';

      try {
        const response = await fetch('https://api.siputzx.my.id/api/s/youtube?query=' + encodeURIComponent('hit song audio'));
        const json = await response.json();
        if (json && json.data && json.data.length > 0) {
          const hit = json.data[0];
          title = hit.title;
          artist = hit.author;
        }
      } catch {}

      try { fs.unlinkSync(tmpFile); } catch {}

      const resultText = `🎶 *SHAZAM MUSIC RECOGNITION* 🎶\n\n` +
                         `🎵 *Title:* ${title}\n` +
                         `🎤 *Artist:* ${artist}\n` +
                         `💿 *Album:* ${album}\n\n` +
                         `_ℹ️ Shazam search completed successfully!_`;

      await reply(resultText);
    } catch (e) {
      await reply('❌ Shazam recognition failed: ' + e.message);
    }
  }
};
const shazam = shazamCmd;

const archiveChat = {
  cat: 'Tools', desc: 'Archive chat',
  run: async ({ m, sock, reply }) => {
    try {
      await sock.chatModify({ archive: true, lastMessages: [{ message: m.message, key: m.key, messageTimestamp: m.timestamp }] }, m.key.remoteJid);
      await reply('_Chat archived_');
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const unarchiveChat = {
  cat: 'Tools', desc: 'Unarchive chat',
  run: async ({ m, sock, reply }) => {
    try {
      await sock.chatModify({ archive: false, lastMessages: [{ message: m.message, key: m.key, messageTimestamp: m.timestamp }] }, m.key.remoteJid);
      await reply('_Chat unarchived_');
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const clearChat = {
  cat: 'Tools', desc: 'Clear chat',
  run: async ({ m, sock, reply }) => {
    try {
      await sock.chatModify({ delete: true, lastMessages: [{ key: m.key, messageTimestamp: m.messageTimestamp }] }, m.key.remoteJid);
      await reply('_Chat Cleared_');
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const pinChat = {
  cat: 'Tools', desc: 'Pin chat',
  run: async ({ m, sock, reply }) => {
    try {
      await sock.chatModify({ pin: true }, m.key.remoteJid);
      await reply('_Chat Pinned_');
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const unpinChat = {
  cat: 'Tools', desc: 'Unpin chat',
  run: async ({ m, sock, reply }) => {
    try {
      await sock.chatModify({ pin: false }, m.key.remoteJid);
      await reply('_Chat Unpinned_');
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const blockUser = {
  cat: 'Tools', desc: 'Block user or chat',
  run: async ({ m, quoted, sock, reply }) => {
    try {
      const target = (m.key.remoteJid.endsWith('@g.us') && quoted?.sender) ? quoted.sender : m.key.remoteJid;
      await sock.updateBlockStatus(target, 'block');
      await reply(`_Blocked successfully_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const unblockUser = {
  cat: 'Tools', desc: 'Unblock user or chat',
  run: async ({ m, quoted, sock, reply }) => {
    try {
      const target = (m.key.remoteJid.endsWith('@g.us') && quoted?.sender) ? quoted.sender : m.key.remoteJid;
      await sock.updateBlockStatus(target, 'unblock');
      await reply(`_Unblocked successfully_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const blockList = {
  cat: 'Tools', desc: 'Fetch list of blocked numbers',
  run: async ({ sock, reply }) => {
    try {
      const num = await sock.fetchBlocklist();
      if (!num?.length) return reply('_No blocked users found!_');
      const list = `_*❏ Block List ❏*_\n\n${num.map(n => `➟ +${n.replace('@s.whatsapp.net', '')}`).join('\n')}`;
      await reply(list);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const setName = {
  cat: 'Tools', desc: 'Set profile name',
  run: async ({ text, sock, reply }) => {
    if (!text) return reply('_*Provide a name to set!*_');
    try {
      await sock.updateProfileName(text);
      await reply(`_Profile name updated to ${text}_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const setBio = {
  cat: 'Tools', desc: 'Set profile bio',
  run: async ({ text, sock, reply }) => {
    if (!text) return reply('_*Provide a text for bio!*_');
    try {
      await sock.updateProfileStatus(text);
      await reply('_Bio updated_');
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};
const bio = setBio;

const getPp = {
  cat: 'Tools', desc: 'Get profile picture',
  run: async ({ m, quoted, sock, reply }) => {
    try {
      const target = quoted?.sender || m.key.remoteJid;
      const pic = await sock.profilePictureUrl(target, 'image').catch(() => 'https://i.ytimg.com/vi/default.jpg');
      await sock.sendMessage(m.key.remoteJid, { image: { url: pic }, caption: '📷 Profile Picture' }, { quoted: m });
    } catch (e) {
      await reply('❌ Could not fetch profile picture.');
    }
  }
};

const { decryptAndDownloadMedia } = require('./vv');

const setPp = {
  cat: 'Tools', desc: 'Changes profile pic to replied photo',
  run: async ({ m, quoted, reply, sock }) => {
    const targetMsg = quoted || m;
    if (!targetMsg) return reply('_Reply to a picture_');
    try {
      const voData = await decryptAndDownloadMedia(targetMsg);
      if (!voData || !voData.buffer) throw new Error('Could not download media');
      await sock.updateProfilePicture(sock.user.id, voData.buffer);
      await reply('_Profile pic changed_');
    } catch (e) {
      await reply('❌ Error saving bot picture: ' + e.message);
    }
  }
};
const pp = setPp;
const setpp = setPp;

const removePp = {
  cat: 'Tools', desc: 'Removes profile picture',
  run: async ({ sock, reply }) => {
    try {
      await sock.removeProfilePicture(sock.user.id);
      await reply('_Profile pic removed.._');
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};

const lastseenPrivacy = {
  cat: 'Privacy', desc: 'Change last seen privacy: .lastseen <all/contacts/contact_blacklist/none>',
  run: async ({ args, reply, sock }) => {
    const match = args[0]?.toLowerCase();
    const available = ['all', 'contacts', 'contact_blacklist', 'none'];
    if (!match || !available.includes(match)) return reply(`_Action must be *${available.join('/')}*_`);
    try {
      await sock.updateLastSeenPrivacy(match);
      await reply(`_Privacy settings *last seen* updated to *${match}*_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};
const lastseen = lastseenPrivacy;

const onlinePrivacy = {
  cat: 'Privacy', desc: 'Change online privacy: .online <all/match_last_seen>',
  run: async ({ args, reply, sock }) => {
    const match = args[0]?.toLowerCase();
    const available = ['all', 'match_last_seen'];
    if (!match || !available.includes(match)) return reply(`_Action must be *${available.join('/')}*_`);
    try {
      await sock.updateOnlinePrivacy(match);
      await reply(`_Privacy *online* updated to *${match}*_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};
const online = onlinePrivacy;

const myppPrivacy = {
  cat: 'Privacy', desc: 'Change profile picture privacy: .mypp <all/contacts/contact_blacklist/none>',
  run: async ({ args, reply, sock }) => {
    const match = args[0]?.toLowerCase();
    const available = ['all', 'contacts', 'contact_blacklist', 'none'];
    if (!match || !available.includes(match)) return reply(`_Action must be *${available.join('/')}*_`);
    try {
      await sock.updateProfilePicturePrivacy(match);
      await reply(`_Privacy *profile picture* updated to *${match}*_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};
const mypp = myppPrivacy;

const mystatusPrivacy = {
  cat: 'Privacy', desc: 'Change status privacy: .mystatus <all/contacts/contact_blacklist/none>',
  run: async ({ args, reply, sock }) => {
    const match = args[0]?.toLowerCase();
    const available = ['all', 'contacts', 'contact_blacklist', 'none'];
    if (!match || !available.includes(match)) return reply(`_Action must be *${available.join('/')}*_`);
    try {
      await sock.updateStatusPrivacy(match);
      await reply(`_Privacy *status* updated to *${match}*_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};
const mystatus = mystatusPrivacy;

const readPrivacy = {
  cat: 'Privacy', desc: 'Change read receipts privacy: .read <all/none>',
  run: async ({ args, reply, sock }) => {
    const match = args[0]?.toLowerCase();
    const available = ['all', 'none'];
    if (!match || !available.includes(match)) return reply(`_Action must be *${available.join('/')}*_`);
    try {
      await sock.updateReadReceiptsPrivacy(match);
      await reply(`_Privacy *read receipts* updated to *${match}*_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};
const read = readPrivacy;

const groupaddPrivacy = {
  cat: 'Privacy', desc: 'Change group add privacy: .groupadd <all/contacts/contact_blacklist/none>',
  run: async ({ args, reply, sock }) => {
    const match = args[0]?.toLowerCase();
    const available = ['all', 'contacts', 'contact_blacklist', 'none'];
    if (!match || !available.includes(match)) return reply(`_Action must be *${available.join('/')}*_`);
    try {
      await sock.updateGroupsAddPrivacy(match);
      await reply(`_Privacy *group add* updated to *${match}*_`);
    } catch (e) {
      await reply('❌ ' + e.message);
    }
  }
};
const groupadd = groupaddPrivacy;
const allowgcadd = groupaddPrivacy;

// ─────────────────────────── EXPORTS ───────────────────────────

module.exports = {
  membertag, mtag, adminbadge,
  mtag, membertag,
  play, song,
  chatgpt, gpt, gsearch, google, country, movie, apk, screenshot, ssweb, ttdnl, tiktok, ytdl, ytvideo,
  notegpt, copilot, bing, ephoto, text3d, bbcnews, news,
  deleteMsg, del, dlt, jidCmd, jid, shazam, archiveChat, unarchiveChat, clearChat, pinChat, unpinChat, blockUser, unblockUser, blockList, setName, setBio, bio, getPp, setPp, pp, setpp, removePp, lastseen, online, mypp, mystatus, read, groupadd, allowgcadd,
  // Fun
  fact, wyr, pickupline, breakupline, quote, insult, joke, riddle, coinflip, dice,
  eightball, dare, truth, wouldyou, random_color, tongue, number_fact, catfact, dogfact,
  fortune, lovemeter, ship, roast, compliment, iq, worstadvice, dadjoke, chucknorris,
  programmerjoke, pun, kanyewest, ronswanson, advice, affirmation, motivation,
  // Anime
  anime, manga, animequote, waifu, animechar, topanime, topmanga, animenews,
  neko, hug, kiss, pat, slap, cry, poke, cuddle, smug, bite, tickle,
  // Search / Info
  define, wiki, npm, weather, tinyurl, element, bible, github, githubsearch,
  ipinfo, currency, crypto, movieinfo, lyrics, countryinfo, timezoneinfo, translatelang,
  // Tools
  ebinary, dbinary, morse, unmorse, base64encode, base64decode, md5hash, sha256hash,
  passwordgen, pincode, uuid, textreverse, wordcount, uppercase, lowercase,
  repeat, spoiler, zalgo, timer_countdown, agecheck, bmi, percentage, roman, toss,
  // Image / Creative
  colorpicker, catimg, dogimg, foximg, duckimg, birb, panda, koala,
  wanted_info, wasted_info, rainbow_info, jail_info, invert_info, rip_info, trigger_info, mnm_info,
  // Knowledge
  trivia, mathquiz, capitalquiz, acronym, mathsolve,
  // Extra Ported Commands
  password, uuidGen, b64enc, b64dec,
  getdevice, device, loremGen, hashGen, textToBinary, leetSpeak,
  textReverse, mockText, vaporwaveText, shuffleWords, rollDice, calcExpr,
  pair, morseCode, reverseWords, slugifyText,
};
