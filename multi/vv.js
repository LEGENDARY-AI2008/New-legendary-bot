const { downloadMediaMessage } = require('baileys');

module.exports = {
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      try {
        let rawMsg = quoted.message || quoted;
        if (rawMsg.ephemeralMessage?.message) rawMsg = rawMsg.ephemeralMessage.message;
        
        const vo = rawMsg.viewOnceMessage?.message || rawMsg.viewOnceMessageV2?.message || rawMsg.viewOnceMessageV2Extension?.message;
        const mediaContent = vo || rawMsg;

        const msgObj = {
          key: quoted.key || m.key,
          message: mediaContent
        };

        const buffer = await downloadMediaMessage(
          msgObj,
          'buffer',
          {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
        );

        if (!buffer || !Buffer.isBuffer(buffer)) {
          return reply('_*𝌫 Couldn\'t fetch that viewonce*_');
        }

        const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => mediaContent[k]);
        const media = mediaContent[key];
        const type = key ? key.replace('Message', '') : 'image';

        const msgContent = {
          [type]: buffer,
          mimetype: media?.mimetype || (type === 'image' ? 'image/jpeg' : type === 'video' ? 'video/mp4' : 'audio/mp4'),
          caption: media?.caption || ''
        };

        await sock.sendMessage(m.key.remoteJid, msgContent);
      } catch (err) {
        console.error('vv error:', err);
        if (/no downloadable media/i.test(err?.message || ''))
          return reply('_*𝌫 Viewonce not available on this device*_');
        return reply('_*𝌫 Couldn\'t fetch that viewonce*_');
      }
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
