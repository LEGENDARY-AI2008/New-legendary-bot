const { downloadMediaMessage } = require('baileys');

const viewOnceCache = new Map(); // id -> { buffer, type, mimetype, caption }

module.exports = {
  viewOnceCache,
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('Reply to any view-once message with .vv or .viewonce');
      }

      const qId = quoted.key?.id;
      if (qId && viewOnceCache.has(qId)) {
        const cached = viewOnceCache.get(qId);
        try {
          await sock.sendMessage(m.key.remoteJid, {
            [cached.type]: cached.buffer,
            mimetype: cached.mimetype,
            caption: cached.caption || ''
          }, { quoted: m });
          return;
        } catch (e) {
          console.error('cached vv send error:', e.message);
        }
      }

      // Fallback: try downloadMediaMessage with robust unwrapping and reupload request
      const rawMsg = quoted.message || quoted;
      const unwrapped = rawMsg.ephemeralMessage?.message 
        || rawMsg.viewOnceMessage?.message 
        || rawMsg.viewOnceMessageV2?.message 
        || rawMsg.viewOnceMessageV2Extension?.message 
        || rawMsg;

      const inner = unwrapped.viewOnceMessage?.message 
        || unwrapped.viewOnceMessageV2?.message 
        || unwrapped.viewOnceMessageV2Extension?.message 
        || unwrapped;

      const msgObj = {
        key: quoted.key || m.key,
        message: rawMsg
      };

      try {
        const buffer = await downloadMediaMessage(
          msgObj,
          'buffer',
          {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
        );

        if (!buffer) {
          return reply('Could not download media. The view-once media may have already expired or been viewed before the bot cached it.');
        }

        const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner[k] || rawMsg[k]);
        const media = inner[key] || rawMsg[key];
        const type = key ? key.replace('Message', '') : 'image';

        await sock.sendMessage(m.key.remoteJid, {
          [type]: buffer,
          mimetype: media?.mimetype || (type === 'image' ? 'image/jpeg' : type === 'video' ? 'video/mp4' : 'audio/mp4'),
          caption: media?.caption || ''
        }, { quoted: m });
      } catch (e) {
        console.error('vv error:', e.message);
        await reply('Could not download it. The media may be unavailable, expired, or missing media keys.');
      }
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
