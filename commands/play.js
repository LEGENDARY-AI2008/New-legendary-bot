const yts = require('yt-search');
const { kord } = require('../core');

kord({
    cmd: 'play|song',
    desc: 'Download audio from YouTube',
    type: 'tools'
}, async (m, text) => {
    if (!text) return m.send('❌ Please provide a song name! Example: .play Levitating');
    
    await m.send('🎵 Searching for your song...');
    try {
        let search = await yts(text);
        let vid = search.videos[0];
        if (!vid) return m.send('❌ Song not found!');

        let { title, thumbnail, timestamp, url } = vid;
        let caption = `*Title:* ${title}\n*Duration:* ${timestamp}\n*URL:* ${url}\n\n📥 Processing audio...`;
        
        await m.send(caption);
        await m.send({ audio: { url: url }, mimetype: 'audio/mp4' });
    } catch (e) {
        console.error(e);
        m.send('❌ An error occurred while processing your request.');
    }
});
