const { downloadMediaMessage } = require('baileys');

module.exports = {
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('Reply to any view-once message with .vv or .viewonce');
      }

      const targetMsg = quoted;
      const msgObj = {
        key: targetMsg.key || m.key,
        message: targetMsg.message || targetMsg
      };

      try {
        const buffer = await downloadMediaMessage(
          msgObj,
          'buffer',
          {},
          { logger: sock.logger }
        );

        if (!buffer) return reply('Could not download media.');

        const inner = targetMsg.message?.viewOnceMessage?.message 
          || targetMsg.message?.viewOnceMessageV2?.message 
          || targetMsg.message?.viewOnceMessageV2Extension?.message
          || targetMsg.message?.ephemeralMessage?.message?.viewOnceMessage?.message
          || targetMsg.message?.ephemeralMessage?.message?.viewOnceMessageV2?.message
          || targetMsg.message 
          || targetMsg;

        const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner[k] || targetMsg[k]);
        const media = inner[key] || targetMsg[key];
        const type = key ? key.replace('Message', '') : 'image';

        await sock.sendMessage(m.key.remoteJid, {
          [type]: buffer,
          mimetype: media?.mimetype || (type === 'image' ? 'image/jpeg' : type === 'video' ? 'video/mp4' : 'audio/mp4'),
          caption: media?.caption || ''
        }, { quoted: m });
      } catch (e) {
        console.error('vv error:', e.message);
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
