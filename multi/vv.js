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

      let lastError = '';

      // Normalize quoted message structure
      let rawMsg = quoted.message || quoted;
      if (rawMsg.ephemeralMessage?.message) rawMsg = rawMsg.ephemeralMessage.message;

      // If it's a raw media message without viewOnceMessage wrapper, wrap it
      if (!rawMsg.viewOnceMessage && !rawMsg.viewOnceMessageV2 && !rawMsg.viewOnceMessageV2Extension) {
        const mediaKey = Object.keys(rawMsg).find(k => k.endsWith('Message'));
        if (mediaKey) {
          rawMsg = {
            viewOnceMessage: {
              message: {
                [mediaKey]: rawMsg[mediaKey]
              }
            }
          };
        }
      }

      const normalizedMsg = {
        key: quoted.key || m.key,
        message: rawMsg
      };

      // Method 1: Native Baileys forward with readViewOnce: true
      try {
        await sock.sendMessage(m.key.remoteJid, { forward: normalizedMsg }, { readViewOnce: true, quoted: m });
        return;
      } catch (err1) {
        lastError = err1?.message || String(err1);
        console.log('Native forward vv error:', lastError);
      }

      // Method 2: downloadMediaMessage fallback
      let tmpFile = null;
      try {
        const buffer = await downloadMediaMessage(
          normalizedMsg,
          'buffer',
          {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
        );

        if (buffer && Buffer.isBuffer(buffer)) {
          let unwrapped = rawMsg.ephemeralMessage?.message || rawMsg.viewOnceMessage?.message || rawMsg.viewOnceMessageV2?.message || rawMsg.viewOnceMessageV2Extension?.message || rawMsg;
          let inner = unwrapped.viewOnceMessage?.message || unwrapped.viewOnceMessageV2?.message || unwrapped.viewOnceMessageV2Extension?.message || unwrapped;
          const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner[k] || rawMsg[k]);
          const media = inner[key] || rawMsg[key];
          const type = key ? key.replace('Message', '') : 'image';
          const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : 'ogg';

          tmpFile = path.join(os.tmpdir(), `vv_${crypto.randomBytes(8).toString('hex')}.${ext}`);
          fs.writeFileSync(tmpFile, buffer);

          await sock.sendMessage(m.key.remoteJid, {
            [type]: { url: tmpFile },
            caption: media?.caption || ''
          }, { quoted: m });
          return;
        } else {
          lastError += ` | DL: buffer invalid`;
        }
      } catch (err2) {
        const dlMsg = err2?.message || String(err2);
        lastError += ` | DL: ${dlMsg}`;
        console.log('downloadMediaMessage vv error:', dlMsg);
      } finally {
        if (tmpFile) {
          setTimeout(() => { try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {} }, 5000);
        }
      }

      return reply(`❌ *VV Debug Error*:\n\`${lastError || 'Unknown error'}\``);
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
