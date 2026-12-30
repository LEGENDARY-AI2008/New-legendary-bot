// Anime & Downloader Commands ported to Legend Bot API style
const yts = require('yt-search');

const anilistSearch = async (text, type) => {
    const query = `query($s:String){Media(search:$s,type:${type}){title{romaji english} format averageScore episodes chapters volumes status startDate{year month day} endDate{year month day} description(asHtml:false) coverImage{extraLarge large} isAdult}}`;
    const res = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query, variables: { s: text } })
    });
    const json = await res.json();
    return json.data?.Media || null;
};

const fmtDate = d => d?.year ? `${d.year}-${String(d.month || 1).padStart(2, "0")}-${String(d.day || 1).padStart(2, "0")}` : "?";
const cleanDesc = s => (s || "No synopsis.").replace(/<[^>]+>/g, "").slice(0, 900);

const animeCmd = {
    cat: 'Anime', desc: 'Search for anime info from MyAnimeList (.anime <name>)',
    run: async ({ args, reply, sock, m }) => {
        const text = args.join(' ');
        if(!text) return reply('_*Provide anime name to search!*_');
        await reply('⏳ Searching anime...');
        try {
            const anime = await anilistSearch(text, "ANIME");
            if(!anime) return reply('_*No results found!*_');
            let caption = `🎬 *${anime.title.english || anime.title.romaji}*\n` +
                          `🔖 *Type:* ${anime.format}\n` +
                          `📊 *Score:* ${anime.averageScore ? anime.averageScore / 10 : "?"}\n` +
                          `🎯 *Episodes:* ${anime.episodes || "?"}\n` +
                          `📅 *Aired:* ${fmtDate(anime.startDate)} to ${fmtDate(anime.endDate)}\n` +
                          `🔞 *Rated:* ${anime.isAdult ? "18+" : "All ages"}\n` +
                          `💫 *Status:* ${anime.status}\n\n` +
                          `📝 *Synopsis:* ${cleanDesc(anime.description)}`;
            const imageUrl = anime.coverImage.extraLarge || anime.coverImage.large;
            if (sock && sock.sendMessage) {
                await sock.sendMessage(m.key.remoteJid, { image: { url: imageUrl }, caption }, { quoted: m });
            } else {
                await reply(caption);
            }
        } catch(e) {
            await reply('❌ Error: ' + e.message);
        }
    }
};

const mangaCmd = {
    cat: 'Anime', desc: 'Search for manga information (.manga <name>)',
    run: async ({ args, reply, sock, m }) => {
        const text = args.join(' ');
        if(!text) return reply('_*Provide manga name to search!*_');
        await reply('⏳ Searching manga...');
        try {
            const manga = await anilistSearch(text, "MANGA");
            if(!manga) return reply('_*No manga found with that name!*_');
            let txt = `📕 *${manga.title.english || manga.title.romaji}*\n` +
                      `🔖 *Type:* ${manga.format}\n` +
                      `⭐ *Score:* ${manga.averageScore ? manga.averageScore / 10 : "?"}\n` +
                      `📑 *Chapters:* ${manga.chapters || "Unknown"}\n` +
                      `📰 *Volumes:* ${manga.volumes || "Unknown"}\n` +
                      `📅 *Published:* ${fmtDate(manga.startDate)} to ${fmtDate(manga.endDate)}\n` +
                      `💫 *Status:* ${manga.status}\n\n` +
                      `📝 *Synopsis:* ${cleanDesc(manga.description)}`;
            const imageUrl = manga.coverImage.extraLarge || manga.coverImage.large;
            if (sock && sock.sendMessage) {
                await sock.sendMessage(m.key.remoteJid, { image: { url: imageUrl }, caption: txt }, { quoted: m });
            } else {
                await reply(txt);
            }
        } catch(e) {
            await reply('❌ Error: ' + e.message);
        }
    }
};

const waifuAnimeCmd = {
    cat: 'Anime', desc: 'Send random anime girl image (.waifu or .animegirl)',
    run: async ({ args, reply, sock, m }) => {
        try {
            const categories = ["waifu", "neko", "shinobu", "megumin", "bully", "cuddle", "cry", "hug", "kiss", "pat", "smug", "highfive"];
            let category = args[0] || categories[Math.floor(Math.random() * categories.length)];
            if(!categories.includes(category)) category = "waifu";
            const res = await fetch(`https://api.waifu.pics/sfw/${category}`);
            const json = await res.json();
            if (json.url && sock && sock.sendMessage) {
                await sock.sendMessage(m.key.remoteJid, { image: { url: json.url }, caption: `> Here's your ${category} waifu` }, { quoted: m });
            } else if (json.url) {
                await reply(json.url);
            } else {
                await reply('_*Could not fetch waifu*_');
            }
        } catch(e) {
            await reply('❌ Error: ' + e.message);
        }
    }
};

const animeQuoteCmd = {
    cat: 'Anime', desc: 'Get random anime quote (.animequote)',
    run: async ({ reply }) => {
        try {
            const res = await fetch("https://yurippe.vercel.app/api/quotes?random=1");
            const quot = await res.json();
            const quote = quot[0];
            const msg = `💬 *Quote:* ${quote.quote}\n\n👤 *Character:* ${quote.character}\n📺 *Show:* ${quote.show}`;
            return reply(msg);
        } catch(e) {
            return reply('❌ Error: ' + e.message);
        }
    }
};

const animeNewsCmd = {
    cat: 'Anime', desc: 'Latest trending anime (.animenews)',
    run: async ({ reply }) => {
        try {
            const res = await fetch("https://api.jikan.moe/v4/top/anime?filter=airing&limit=5");
            const data = await res.json();
            if(!data.data || data.data.length < 1) return reply('_*No trending anime found!*_');
            let msg = "🌟 *TOP TRENDING ANIME RIGHT NOW* 🌟\n\n";
            for(const anime of data.data) {
                msg += `📺 *${anime.title}*\n⭐ *Score:* ${anime.score}\n🔗 *Link:* ${anime.url}\n\n`;
            }
            return reply(msg);
        } catch(e) {
            return reply('❌ Error: ' + e.message);
        }
    }
};

const animeCharCmd = {
    cat: 'Anime', desc: 'Search for anime character info (.character <name>)',
    run: async ({ args, reply, sock, m }) => {
        const text = args.join(' ');
        if(!text) return reply('_*Provide character name to search!*_');
        try {
            const res = await fetch(`https://api.jikan.moe/v4/characters?q=${encodeURIComponent(text)}&limit=1`);
            const json = await res.json();
            if(json.data.length < 1) return reply('_*No character found with that name!*_');
            const char = json.data[0];
            let info = `👤 *${char.name}*\n\n`;
            if(char.nicknames?.length > 0) info += `✨ *Nicknames:* ${char.nicknames.join(", ")}\n\n`;
            info += `📝 *About:* ${char.about || "No information available"}`;
            if (char.images?.jpg?.image_url && sock && sock.sendMessage) {
                await sock.sendMessage(m.key.remoteJid, { image: { url: char.images.jpg.image_url }, caption: info }, { quoted: m });
            } else {
                await reply(info);
            }
        } catch(e) {
            await reply('❌ Error: ' + e.message);
        }
    }
};

module.exports = {
    anime: animeCmd,
    manga: mangaCmd,
    waifuAnime: waifuAnimeCmd,
    animequote: animeQuoteCmd,
    animenews: animeNewsCmd,
    animechar: animeCharCmd
};
