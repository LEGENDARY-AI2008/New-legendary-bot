const { jidNormalizedUser } = require('baileys');

module.exports = {
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply, downloadContent }) => {
      const targetMsg = quoted?.message || quoted;
      if (!quoted || !targetMsg) {
        return reply('Reply to any view-once message with .vv or .viewonce');
      }

      const inner = targetMsg.viewOnceMessage?.message 
        || targetMsg.viewOnceMessageV2?.message 
        || targetMsg.viewOnceMessageV2Extension?.message 
        || targetMsg.ephemeralMessage?.message?.viewOnceMessage?.message
        || targetMsg.ephemeralMessage?.message?.viewOnceMessageV2?.message
        || targetMsg.message?.viewOnceMessage?.message
        || targetMsg.message?.viewOnceMessageV2?.message
        || targetMsg.message?.viewOnceMessageV2Extension?.message
        || targetMsg.message?.ephemeralMessage?.message?.viewOnceMessage?.message
        || targetMsg.message;

      const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner?.[k] || targetMsg?.[k] || quoted?.message?.[k]);
      const media = inner?.[key] || targetMsg?.[key] || quoted?.message?.[key];

      if (!media) {
        return reply('That is not a view-once media message (or media key unavailable).');
      }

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
