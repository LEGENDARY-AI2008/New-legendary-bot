// LËGĒNDÃRY BØT — Anime & Fun Plugin
// Adapted from Kord-Ai anime commands snippet

const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const os = require('os');

async function anilistSearch(text, type) {
    const query = `query($s:String){Media(search:$s,type:${type}){title{romaji english} format averageScore episodes chapters volumes status startDate{year month day} endDate{year month day} description(asHtml:false) coverImage{extraLarge large} isAdult}}`;
    const res = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query, variables: { s: text } })
    });
    const json = await res.json();
    return json.data?.Media || null;
}
const fmtDate = d => d?.year ? `${d.year}-${String(d.month || 1).padStart(2, "0")}-${String(d.day || 1).padStart(2, "0")}` : "?";
const cleanDesc = s => (s || "No synopsis.").replace(/<[^>]+>/g, "").slice(0, 900);

async function fetchWaifu(category) {
    try {
        const res = await fetch(`https://api.waifu.pics/sfw/${category}`);
        const json = await res.json();
        if (json.url) {
            const buffRes = await fetch(json.url);
            const buff = await buffRes.buffer();
            return { buff, gif: json.url.endsWith('.gif') };
        }
    } catch {}
    try {
        const res = await fetch(`https://nekos.best/api/v2/${category}`);
        const json = await res.json();
        const item = json.results?.[0];
        if (item?.url) {
            const buffRes = await fetch(item.url);
            const buff = await buffRes.buffer();
            return { buff, gif: item.url.endsWith('.gif') };
        }
    } catch {}
    throw new Error('Failed to fetch media');
}

async function wrapM(sock, m, reply, quoted) {
    const wrapped = Object.create(m);
    wrapped.quoted = quoted;
    wrapped.mentionedJid = m.message?.extendedTextMessage?.contextInfo?.mentionedJid || m.message?.messageContextInfo?.mentionedJid || [];
    wrapped.client = {
        dlandsave: async (q) => {
            const { downloadMediaMessage } = require('baileys');
            const buffer = await downloadMediaMessage(q);
            const tmp = path.join(os.tmpdir(), `anime_${Date.now()}.jpg`);
            await fs.promises.writeFile(tmp, buffer);
            return tmp;
        }
    };
    wrapped.upload = async (filePath) => {
        const FormData = require('form-data');
        const form = new FormData();
        form.append('file', fs.createReadStream(filePath));
        const res = await fetch('https://telegra.ph/upload', { method: 'POST', body: form });
        const json = await res.json();
        if (json[0]?.src) return 'https://telegra.ph' + json[0].src;
        throw new Error('Upload failed');
    };
    wrapped.send = async (content, opts = {}, type = 'text') => {
        const chat = m.key.remoteJid;
        const msgOptions = { quoted: m, ...opts };
        if (opts.mentions) {
            msgOptions.mentions = opts.mentions;
            delete opts.mentions;
        }
        if (type === 'image' || (typeof content === 'string' && /^https?:\/\//i.test(content) && !content.endsWith('.mp4') && !type.includes('video'))) {
            const media = typeof content === 'string' ? { url: content } : content;
            return await sock.sendMessage(chat, { image: media, ...opts }, msgOptions);
        } else if (type === 'video' || (typeof content === 'string' && (content.endsWith('.mp4') || opts.gifPlayback))) {
            const media = typeof content === 'string' ? { url: content } : content;
            return await sock.sendMessage(chat, { video: media, ...opts }, msgOptions);
        } else {
            const text = typeof content === 'string' ? content : content.toString();
            return await reply(text);
        }
    };
    wrapped.sendErr = async (e) => {
        return await reply(`❌ Error: ${e?.message || e}`);
    };
    wrapped.react = async (emoji) => {
        try {
            await sock.sendMessage(m.key.remoteJid, { react: { text: emoji, key: m.key } });
        } catch {}
    };
    return wrapped;
}

const sendMedia = async (m, pic, caption, target) => {
    const mentions = target ? [m.sender, target] : [];
    if (pic.gif) {
        return await m.send(pic.buff, { caption, gifPlayback: true, mentions }, "video");
    }
    return await m.send(pic.buff, { caption, mentions }, "image");
};

const anime = {
    cat: 'Anime',
    desc: 'Search for anime info from AniList',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            if(!text) return wm.send("_*provide anime name to search!*_");
            wm.react("⏳");
            const anm = await anilistSearch(text, "ANIME");
            if(!anm) return wm.send("_*no results found!*_");
            let caption = `🎬 *${anm.title.english || anm.title.romaji}*\n`;
            caption += `🔖 *Type:* ${anm.format}\n`;
            caption += `📊 *Score:* ${anm.averageScore ? anm.averageScore / 10 : "?"}\n`;
            caption += `🎯 *Episodes:* ${anm.episodes || "?"}\n`;
            caption += `📅 *Aired:* ${fmtDate(anm.startDate)} to ${fmtDate(anm.endDate)}\n`;
            caption += `🔞 *Rated:* ${anm.isAdult ? "18+" : "All ages"}\n`;
            caption += `💫 *Status:* ${anm.status}\n\n`;
            caption += `📝 *Synopsis:* ${cleanDesc(anm.description)}`;

            return wm.send(anm.coverImage.extraLarge || anm.coverImage.large, {caption}, "image");
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const waifu = {
    cat: 'Anime',
    desc: 'Send random anime girl image or category (.waifu <category>)',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            wm.react("💕");
            const categories = ["waifu", "neko", "shinobu", "megumin", "bully", "cuddle", "cry", "hug", "kiss", "pat", "smug", "highfive"];
            let category = text || categories[Math.floor(Math.random() * categories.length)];
            if(!categories.includes(category)) category = "waifu";
            
            const res = await fetch(`https://api.waifu.pics/sfw/${category}`);
            const json = await res.json();
            return wm.send(json.url, {caption: `> here's your ${category} waifu`}, "image");
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const animegirl = waifu;

const manga = {
    cat: 'Anime',
    desc: 'Search for manga information from AniList',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            if(!text) return wm.send("_*provide manga name to search!*_");
            wm.react("🔎");

            const mng = await anilistSearch(text, "MANGA");
            if(!mng) return wm.send("_*no manga found with that name!*_");

            let txt = `📕 *${mng.title.english || mng.title.romaji}*\n`;
            txt += `🔖 *Type:* ${mng.format}\n`;
            txt += `⭐ *Score:* ${mng.averageScore ? mng.averageScore / 10 : "?"}\n`;
            txt += `📑 *Chapters:* ${mng.chapters || "Unknown"}\n`;
            txt += `📰 *Volumes:* ${mng.volumes || "Unknown"}\n`;
            txt += `📅 *Published:* ${fmtDate(mng.startDate)} to ${fmtDate(mng.endDate)}\n`;
            txt += `💫 *Status:* ${mng.status}\n\n`;
            txt += `📝 *Synopsis:* ${cleanDesc(mng.description)}`;

            return wm.send(mng.coverImage.extraLarge || mng.coverImage.large, {caption: txt}, "image");
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const animequote = {
    cat: 'Anime',
    desc: 'Get random anime quote',
    run: async ({ sock, m, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            wm.react("💭");
            const res = await fetch("https://yurippe.vercel.app/api/quotes?random=1");
            const quot = await res.json();
            const quote = quot[0];
            const msg = `💬 *Quote:* ${quote.quote}\n\n`
                    + `👤 *Character:* ${quote.character}\n`
                    + `📺 *Show:* ${quote.show}`;

            return wm.send(msg);
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const animenews = {
    cat: 'Anime',
    desc: 'Latest trending anime from MyAnimeList',
    run: async ({ sock, m, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            wm.react("🔄");
            const res = await fetch("https://api.jikan.moe/v4/top/anime?filter=airing&limit=5");
            const data = await res.json();
            if(!data.data || data.data.length < 1) return wm.send("_*no trending anime found!*_");

            let msg = "🌟 *TOP TRENDING ANIME RIGHT NOW* 🌟\n\n";
            for(const anime of data.data) {
                msg += `📺 *${anime.title}*\n`;
                msg += `⭐ *Score:* ${anime.score}\n`;
                msg += `🔗 *Link:* ${anime.url}\n\n`;
            }

            return wm.send(msg);
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const character = {
    cat: 'Anime',
    desc: 'Search for anime character info',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            if(!text) return wm.send("_*provide character name to search!*_");
            wm.react("🔍");
            const res = await fetch(`https://api.jikan.moe/v4/characters?q=${encodeURIComponent(text)}&limit=1`);
            const json = await res.json();

            if(json.data.length < 1) return wm.send("_*no character found with that name!*_");
            const char = json.data[0];

            let info = `👤 *${char.name}*\n\n`;
            if(char.nicknames.length > 0) {
                info += `✨ *Nicknames:* ${char.nicknames.join(", ")}\n\n`;
            }
            info += `📝 *About:* ${char.about || "No information available"}`;

            return wm.send(char.images.jpg.image_url, {caption: info}, "image");
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const animechar = character;

const animesearch = {
    cat: 'Anime',
    desc: 'Search anime by image (reply to image)',
    run: async ({ sock, m, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            if(!wm.quoted || !wm.quoted.message) return wm.send("_*reply to anime image to search*_");
            wm.react("⏳");
            const pth = await wm.client.dlandsave(wm.quoted);
            const url = await wm.upload(pth);
            const trace = await fetch(`https://api.trace.moe/search?url=${encodeURIComponent(url)}`);
            const result = await trace.json();

            if(!result.result || result.result.length < 1) return wm.send("_*couldn't identify anime from image*_");

            const match = result.result[0];
            const preview = await fetch(`https://media.trace.moe/video/${match.anilist}/${encodeURIComponent(match.filename)}?t=${match.from}&token=${match.video}`);
            const buffer = await preview.buffer();

            let text = `🎯 *Found match!*\n\n`;
            text += `📺 *Title:* ${match.filename}\n`;
            text += `⏰ *Timestamp:* ${formatTime(match.from)} - ${formatTime(match.to)}\n`;
            text += `🔍 *Similarity:* ${(match.similarity * 100).toFixed(2)}%\n`;
            text += `🎬 *Episode:* ${match.episode || "Unknown"}`;

            await wm.send(buffer, {caption: text, gifPlayback: true}, "video");
            await fs.promises.unlink(pth);
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }

        function formatTime(seconds) {
            const min = Math.floor(seconds / 60);
            const sec = Math.floor(seconds % 60);
            return `${min.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
        }
    }
};

const animeinfo = animesearch;

const animewatch = {
    cat: 'Anime',
    desc: 'Track anime you are currently watching',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        const watchlistFile = path.join(__dirname, "../data/watchlist.json");
        let watchlist = {};

        try {
            const dataDir = path.dirname(watchlistFile);
            if(!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

            if(fs.existsSync(watchlistFile)) {
                watchlist = JSON.parse(fs.readFileSync(watchlistFile));
            }

            if(!watchlist[m.sender]) watchlist[m.sender] = [];

            if(!text) {
                if(watchlist[m.sender].length === 0) return wm.send("_*your watchlist is empty*_\nAdd anime with .animewatch <anime name> | <episode>");
                let list = "📺 *YOUR ANIME WATCHLIST* 📺\n\n";
                watchlist[m.sender].forEach((anime, i) => {
                    list += `${i+1}. *${anime.title}*\n`;
                    list += `   Episode: ${anime.episode}\n`;
                });
                return wm.send(list);
            }

            if(text.toLowerCase() === "clear") {
                watchlist[m.sender] = [];
                fs.writeFileSync(watchlistFile, JSON.stringify(watchlist, null, 2));
                return wm.send("_*successfully cleared your watchlist*_ ✅");
            }

            const parts = text.split("|").map(p => p.trim());
            if(parts.length < 2) return wm.send("_*format:*_ .animewatch <anime name> | <episode>");

            const animeName = parts[0];
            const episode = parts[1];

            const existingIndex = watchlist[m.sender].findIndex(a => a.title.toLowerCase() === animeName.toLowerCase());
            if(existingIndex !== -1) {
                watchlist[m.sender][existingIndex].episode = episode;
                fs.writeFileSync(watchlistFile, JSON.stringify(watchlist, null, 2));
                return wm.send(`_*updated ${animeName} to episode ${episode}*_ ✅`);
            } else {
                watchlist[m.sender].push({title: animeName, episode: episode});
                fs.writeFileSync(watchlistFile, JSON.stringify(watchlist, null, 2));
                return wm.send(`_*added ${animeName} (episode ${episode}) to watchlist*_ ✅`);
            }
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const watching = animewatch;

const animegif = {
    cat: 'Anime',
    desc: 'Sends random anime gif based on category',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            wm.react("⏳");
            const categories = ["happy", "sad", "angry", "dance", "hug", "kiss", "punch", "slap"];
            let category = (text || "").toLowerCase();
            if(!text || !categories.includes(category)) category = categories[Math.floor(Math.random() * categories.length)];

            const res = await fetch(`https://nekos.best/api/v2/${category}`);
            const json = await res.json();
            if(!json.results || json.results.length < 1) return wm.send("_*no gif found*_ 😔");

            return wm.send(json.results[0].url, {caption: `> ${category} anime gif`, gifPlayback: true}, "video");
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const animatedgif = animegif;

const season = {
    cat: 'Anime',
    desc: 'Get anime from specific season',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            if(!text) return wm.send("_*provide season info:*_ .season <year> <season>\nSeasons: winter, spring, summer, fall");
            wm.react("🔍");

            const args = text.split(" ");
            if(args.length < 2) return wm.send("_*format:*_ .season <year> <season>");

            const year = args[0];
            const seasonName = args[1].toLowerCase();
            const validSeasons = ["winter", "spring", "summer", "fall"];

            if(!validSeasons.includes(seasonName)) return wm.send("_*invalid season! Choose:*_ winter, spring, summer, fall");
            if(isNaN(year) || year < 1990 || year > 2030) return wm.send("_*provide valid year between 1990-2030*_");

            const res = await fetch(`https://api.jikan.moe/v4/seasons/${year}/${seasonName}?limit=10`);
            const json = await res.json();

            if(!json.data || json.data.length < 1) return wm.send(`_*no anime found for ${seasonName} ${year}*_`);

            let msg = `📺 *ANIME FROM ${seasonName.toUpperCase()} ${year}* 📺\n\n`;
            for(let i = 0; i < json.data.length; i++) {
                const anm = json.data[i];
                msg += `${i+1}. *${anm.title}*\n`;
                msg += `   Type: ${anm.type} | Score: ${anm.score || "N/A"}\n`;
                if(i < 9) msg += "\n";
            }

            return wm.send(msg);
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const animeseason = season;

const animerec = {
    cat: 'Anime',
    desc: 'Get anime recommendations',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            wm.react("⏳");
            let url = "https://api.jikan.moe/v4/recommendations/anime";
            let limit = 5;

            if(text) {
                const res = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(text)}&limit=1`);
                const json = await res.json();
                if(json.data && json.data.length > 0) {
                    url = `https://api.jikan.moe/v4/anime/${json.data[0].mal_id}/recommendations`;
                    limit = 5;
                }
            }

            const res = await fetch(url);
            const json = await res.json();

            if(!json.data || json.data.length < 1) return wm.send("_*no recommendations found*_ 😔");

            let msg = text ? `🎬 *BECAUSE YOU LIKE ${text.toUpperCase()}* 🎬\n\n` : "🎬 *ANIME RECOMMENDATIONS* 🎬\n\n";
            for(let i = 0; i < Math.min(json.data.length, limit); i++) {
                const rec = text ? json.data[i].entry : json.data[i].entry[0];
                msg += `${i+1}. *${rec.title}*\n`;
                if(text) {
                    msg += `   Votes: ${json.data[i].votes}\n`;
                }
                if(i < Math.min(json.data.length, limit)-1) msg += "\n";
            }

            return wm.send(msg);
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }
    }
};

const recommend = animerec;

const airing = {
    cat: 'Anime',
    desc: 'Check when next episode airs',
    run: async ({ sock, m, text, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            if(!text) return wm.send("_*provide anime name to check airing status*_");
            wm.react("🕒");

            const res = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(text)}&status=airing&limit=1`);
            const json = await res.json();

            if(!json.data || json.data.length < 1) return wm.send(`_*couldn't find airing info for ${text}*_`);

            const anm = json.data[0];
            if(anm.status !== "Currently Airing") return wm.send(`_*${anm.title} is not currently airing*_`);

            const schedule = await fetch(`https://api.jikan.moe/v4/anime/${anm.mal_id}/schedule`);
            const scheduleJson = await schedule.json();

            if(!scheduleJson.data || Object.keys(scheduleJson.data).length === 0) 
                return wm.send(`_*no schedule information available for ${anm.title}*_`);

            const now = new Date();
            let nextEp = null;
            let nextDate = null;

            for(const day in scheduleJson.data) {
                if(scheduleJson.data[day]?.length > 0) {
                    const epDate = new Date(scheduleJson.data[day][0].aired);
                    if(epDate > now) {
                        if(!nextDate || epDate < nextDate) {
                            nextDate = epDate;
                            nextEp = scheduleJson.data[day][0];
                        }
                    }
                }
            }

            if(!nextEp) return wm.send(`_*no upcoming episodes found for ${anm.title}*_`);

            const timeUntil = timeDifference(now, nextDate);
            const msg = `📺 *${anm.title}*\n\n`
                    + `⏰ Episode ${nextEp.episode} airs in: ${timeUntil}\n`
                    + `📅 Date: ${nextDate.toDateString()}\n`
                    + `🕒 Time: ${nextDate.toTimeString().split(' ')[0]}`;

            return wm.send(msg);
        } catch(e) {
            console.log("cmd error", e);
            return await wm.sendErr(e);
        }

        function timeDifference(current, future) {
            const diff = future - current;
            const days = Math.floor(diff / (1000 * 60 * 60 * 24));
            const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            
            let result = "";
            if(days > 0) result += `${days} day${days > 1 ? 's' : ''} `;
            if(hours > 0) result += `${hours} hour${hours > 1 ? 's' : ''} `;
            result += `${minutes} minute${minutes > 1 ? 's' : ''}`;
            
            return result;
        }
    }
};

const nextep = airing;

// Fun interaction commands
const makeFunCmd = (action, desc) => ({
    cat: 'Fun',
    desc,
    run: async ({ sock, m, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            let target = wm.mentionedJid[0] || wm.quoted?.sender;
            let pic = await fetchWaifu(action);
            let caption = target ? `@${m.sender.split("@")[0]} ${action}ed @${target.split("@")[0]}` : "";
            if(action === 'hug') caption = target ? `@${m.sender.split("@")[0]} hugged @${target.split("@")[0]}` : "";
            if(action === 'kiss') caption = target ? `@${m.sender.split("@")[0]} kissed @${target.split("@")[0]}` : "";
            if(action === 'pat') caption = target ? `@${m.sender.split("@")[0]} patted @${target.split("@")[0]}` : "";
            if(action === 'cuddle') caption = target ? `@${m.sender.split("@")[0]} cuddled with @${target.split("@")[0]}` : "";
            if(action === 'tickle') caption = target ? `@${m.sender.split("@")[0]} tickled @${target.split("@")[0]}` : "";
            if(action === 'spank') caption = target ? `@${m.sender.split("@")[0]} spanked @${target.split("@")[0]}` : "";
            if(action === 'feed') caption = target ? `@${m.sender.split("@")[0]} fed @${target.split("@")[0]}` : "";
            if(action === 'smug') caption = target ? `@${m.sender.split("@")[0]} gave @${target.split("@")[0]} a smug look` : "";
            if(action === 'meow') caption = target ? `@${m.sender.split("@")[0]} meowed at @${target.split("@")[0]}` : "";
            return await sendMedia(wm, pic, caption, target);
        } catch(e) {
            return await wm.sendErr(e);
        }
    }
});

const makeSimpleWaifuCmd = (action, desc) => ({
    cat: 'Fun',
    desc,
    run: async ({ sock, m, reply, quoted }) => {
        const wm = await wrapM(sock, m, reply, quoted);
        try {
            let pic = await fetchWaifu(action);
            return await sendMedia(wm, pic, "", null);
        } catch(e) {
            return await wm.sendErr(e);
        }
    }
});

module.exports = {
    anime, waifu, animegirl, manga, animequote, animenews, character, animechar,
    animesearch, animeinfo, animewatch, watching, animegif, animatedgif, season,
    animeseason, animerec, recommend, airing, nextep,
    slap: makeFunCmd('slap', 'Slap someone'),
    hug: makeFunCmd('hug', 'Hug someone'),
    kiss: makeFunCmd('kiss', 'Kiss someone'),
    pat: makeFunCmd('pat', 'Pat someone'),
    cuddle: makeFunCmd('cuddle', 'Cuddle someone'),
    tickle: makeFunCmd('tickle', 'Tickle someone'),
    spank: makeFunCmd('spank', 'Spank someone'),
    feed: makeFunCmd('feed', 'Feed someone'),
    smug: makeFunCmd('smug', 'Send a smug face'),
    neko: makeSimpleWaifuCmd('neko', 'Send a neko image'),
    meow: makeFunCmd('meow', 'Meow at someone'),
    woof: makeSimpleWaifuCmd('woof', 'Send a woof image'),
    goose: makeSimpleWaifuCmd('goose', 'Send a goose image'),
    lizard: makeSimpleWaifuCmd('lizard', 'Send a lizard image'),
    foxgirl: makeSimpleWaifuCmd('fox_girl', 'Send a fox girl image'),
    wallpaper: makeSimpleWaifuCmd('wallpaper', 'Send an anime wallpaper'),
    ngif: makeSimpleWaifuCmd('ngif', 'Send a random neko gif')
};
