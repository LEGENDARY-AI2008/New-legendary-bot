const { jidNormalizedUser } = require('baileys');

module.exports = {
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, reply, downloadContent }) => {
      const msg = m.message.ephemeralMessage?.message || m.message;
      const ctx = msg.extendedTextMessage?.contextInfo;
      const q = ctx?.quotedMessage;
      if (!q) return reply('Reply to any view-once message with .vv or .viewonce');

      const inner = (q.viewOnceMessage || q.viewOnceMessageV2 || q.viewOnceMessageV2Extension)?.message || q;
      const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner[k]);
      const media = inner[key];
      if (!media?.viewOnce) return reply('That is not a view-once message.');

      try {
        const type = key.replace('Message', '');
        const chunks = [];
        for await (const c of await downloadContent(media, type)) chunks.push(c);
        await sock.sendMessage(m.key.remoteJid, {
          [type]: Buffer.concat(chunks),
          mimetype: media.mimetype,
          caption: media.caption || ''
        }, { quoted: m });
      } catch (e) {
        console.error('vv:', e.message);
        await reply('Could not download it. The media may be unavailable or expired.');
      }
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
