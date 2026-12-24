const { downloadMediaMessage } = require('baileys');

module.exports = {
  vv: {
    desc: 'Open any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('Reply to any view-once message with .vv or .viewonce');
      }

      try {
        const rawMsg = quoted.message || quoted;
        const msgObj = {
          key: quoted.key || m.key,
          message: rawMsg
        };

        const buffer = await downloadMediaMessage(
          msgObj,
          'buffer',
          {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
        );

        if (!buffer || !Buffer.isBuffer(buffer)) {
          return reply('❌ Could not open view-once message. The media has expired or WhatsApp withheld the decryption keys.');
        }

        const inner = rawMsg.ephemeralMessage?.message?.viewOnceMessage?.message 
          || rawMsg.ephemeralMessage?.message?.viewOnceMessageV2?.message
          || rawMsg.ephemeralMessage?.message?.viewOnceMessageV2Extension?.message
          || rawMsg.viewOnceMessage?.message 
          || rawMsg.viewOnceMessageV2?.message 
          || rawMsg.viewOnceMessageV2Extension?.message
          || rawMsg;

        const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner[k] || rawMsg[k]);
        const media = inner[key] || rawMsg[key];
        const type = key ? key.replace('Message', '') : 'image';

        await sock.sendMessage(m.key.remoteJid, {
          [type]: buffer,
          mimetype: media?.mimetype || (type === 'image' ? 'image/jpeg' : type === 'video' ? 'video/mp4' : 'audio/mp4'),
          caption: media?.caption || ''
        });

      } catch (e) {
        console.error('vv error:', e);
        await reply(`❌ Could not open view-once message: ${e.message || 'Media unavailable or expired.'}`);
      }
    }
  },
  viewonce: {
    desc: 'Open any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
