const yts = require('yt-search');
const { kord } = require('../core');

kord({
    pattern: 'play | song',
    desc: 'Download audio from YouTube',
    category: 'tools',
    use: '<query>'
}, async (m, text) => {
    if (!text) return m.reply('❌ Please provide a song name! Example: .play Levitating');
    
    await m.reply('🎵 Searching for your song...');
    try {
        let search = await yts(text);
        let vid = search.videos[0];
        if (!vid) return m.reply('❌ Song not found!');

        let { title, thumbnail, timestamp, url } = vid;
        let caption = `*Title:* ${title}\n*Duration:* ${timestamp}\n*URL:* ${url}\n\n📥 Downloading audio...`;
        
        let sock = m.client || m.sock;
        if (sock && sock.sendMessage) {
            await sock.sendMessage(m.chat, { image: { url: thumbnail }, caption: caption }, { quoted: m.msg || m });
            await sock.sendMessage(m.chat, { audio: { url: url }, mimetype: 'audio/mp4', ptt: false }, { quoted: m.msg || m });
        } else {
            await m.reply(`*Title:* ${title}\n*URL:* ${url}`);
        }
    } catch (e) {
        console.error(e);
        m.reply('❌ An error occurred while processing your request.');
    }
});
