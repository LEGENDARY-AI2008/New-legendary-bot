const { downloadMediaMessage } = require('baileys');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const viewOnceCache = new Map(); // id -> { buffer, type, mimetype, caption }

module.exports = {
  viewOnceCache,
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply, db }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      const qId = quoted.key?.id;
      let cached = qId ? viewOnceCache.get(qId) : null;
      if (!cached && qId && db) {
        try {
          const rawVo = await db(['GET', `vo_buf:${qId}`]);
          if (rawVo) {
            const parsed = JSON.parse(rawVo);
            cached = {
              buffer: Buffer.from(parsed.buffer, 'base64'),
              type: parsed.type,
              mimetype: parsed.mimetype,
              caption: parsed.caption
            };
            viewOnceCache.set(qId, cached);
          }
        } catch {}
      }

      if (cached) {
        let tmpCacheFile = null;
        try {
          const ext = cached.type === 'image' ? 'jpg' : cached.type === 'video' ? 'mp4' : 'ogg';
          tmpCacheFile = path.join(os.tmpdir(), `vv_cache_${crypto.randomBytes(8).toString('hex')}.${ext}`);
          fs.writeFileSync(tmpCacheFile, cached.buffer);

          await sock.sendMessage(m.key.remoteJid, {
            [cached.type]: { url: tmpCacheFile },
            caption: cached.caption || ''
          }, { quoted: m });

          setTimeout(() => { try { if (fs.existsSync(tmpCacheFile)) fs.unlinkSync(tmpCacheFile); } catch {} }, 5000);
          return;
        } catch (e) {
          console.error('cached vv send error:', e);
        }
      }

      // 1. Try Kord-Ai native forward with readViewOnce: true
      try {
        let msg = quoted.message || quoted;
        if (msg.ephemeralMessage?.message) msg = msg.ephemeralMessage.message;
        const vo = msg.viewOnceMessage?.message || msg.viewOnceMessageV2?.message || msg.viewOnceMessageV2Extension?.message;

        let forwardMsg = msg;
        if (vo) {
          forwardMsg = { ...vo };
          const t = Object.keys(forwardMsg)[0];
          if (forwardMsg[t]) {
            forwardMsg[t] = { ...forwardMsg[t], viewOnce: false };
          }
        }

        await sock.sendMessage(m.key.remoteJid, { forward: { key: quoted.key || m.key, message: forwardMsg } }, { readViewOnce: true, quoted: m });
        return;
      } catch (kordErr) {
        console.log('Kord native forward vv fallback triggered:', kordErr?.message);
      }

      let tmpFile = null;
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
        const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : 'ogg';

        tmpFile = path.join(os.tmpdir(), `vv_${crypto.randomBytes(8).toString('hex')}.${ext}`);
        fs.writeFileSync(tmpFile, buffer);

        const msgContent = {
          [type]: { url: tmpFile },
          caption: media?.caption || ''
        };

        await sock.sendMessage(m.key.remoteJid, msgContent, { quoted: m });
      } catch (err) {
        console.error('vv error:', err);
        if (/no downloadable media/i.test(err?.message || ''))
          return reply('_*𝌫 Viewonce not available on this device*_');
        return reply('_*𝌫 Couldn\'t fetch that viewonce*_');
      } finally {
        if (tmpFile) {
          setTimeout(() => { try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {} }, 5000);
        }
      }
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
