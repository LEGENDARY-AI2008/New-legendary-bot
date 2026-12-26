const { downloadMediaMessage } = require('baileys');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const viewOnceCache = new Map(); // id -> { buffer, type, mimetype, caption }

function bufferReviver(key, value) {
  if (value && typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)) {
    return Buffer.from(value.data);
  }
  return value;
}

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
            const parsed = JSON.parse(rawVo, bufferReviver);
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

      let targetMsg = quoted;
      if (qId && db) {
        try {
          const raw = await db(['GET', `msg:${qId}`]);
          if (raw) {
            targetMsg = JSON.parse(raw, bufferReviver);
          }
        } catch {}
      }

      let tmpFile = null;
      try {
        let rawMsg = targetMsg.message || targetMsg;
        if (rawMsg.ephemeralMessage?.message) rawMsg = rawMsg.ephemeralMessage.message;
        if (rawMsg.viewOnceMessage?.message) rawMsg = rawMsg.viewOnceMessage.message;
        if (rawMsg.viewOnceMessageV2?.message) rawMsg = rawMsg.viewOnceMessageV2.message;
        if (rawMsg.viewOnceMessageV2Extension?.message) rawMsg = rawMsg.viewOnceMessageV2Extension.message;

        const msgObj = {
          key: targetMsg.key || quoted.key || m.key,
          message: rawMsg
        };

        const buffer = await downloadMediaMessage(
          msgObj,
          'buffer',
          {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
        );

        if (buffer && Buffer.isBuffer(buffer)) {
          const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => rawMsg[k]);
          const media = rawMsg[key] || {};
          const type = key ? key.replace('Message', '') : 'image';
          const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : 'ogg';

          tmpFile = path.join(os.tmpdir(), `vv_${crypto.randomBytes(8).toString('hex')}.${ext}`);
          fs.writeFileSync(tmpFile, buffer);

          await sock.sendMessage(m.key.remoteJid, {
            [type]: { url: tmpFile },
            caption: media.caption || ''
          }, { quoted: m });
          return;
        }
      } catch (err) {
        console.error('vv download error:', err);
        return reply(`❌ *VV Error*:\n\`${err?.message || err}\``);
      } finally {
        if (tmpFile) {
          setTimeout(() => { try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {} }, 5000);
        }
      }

      return reply('❌ *VV Error*: Could not download view-once media. Make sure you replied to a valid view-once message.');
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
