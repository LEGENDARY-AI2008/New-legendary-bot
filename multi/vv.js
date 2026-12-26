/* 
 * Copyright © 2025 Kenny & Mirage — LËGĒNDÃRY BØT (Kord-Ai Engine)
 * This file is part of Kord and is licensed under the GNU GPLv3.
 * Licensed for Legend & Praise.
 * -------------------------------------------------------------------------------
 */

const { downloadMediaMessage, unwrapMessage } = require('zapo-js');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

function bufferReviver(key, value) {
  if (value && typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)) {
    return Buffer.from(value.data);
  }
  return value;
}

module.exports = {
  viewOnceCache: new Map(),
  vv: {
    desc: 'resend a viewonce media as a normal media (Kord-Ai engine)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply, db }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      const qId = quoted.key?.id;

      // Check Redis store for full original WAMessage object with binary media keys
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
        const rawMsg = targetMsg.message || targetMsg;
        const unwrapped = unwrapMessage(rawMsg);

        const buffer = await downloadMediaMessage(unwrapped);
        if (!buffer || !Buffer.isBuffer(buffer)) {
          return reply('_*𝌫 Couldn\'t fetch that viewonce*_');
        }

        const typeKey = Object.keys(unwrapped).find(k => k.endsWith('Message')) || 'imageMessage';
        const mediaObj = unwrapped[typeKey] || {};
        if (mediaObj && mediaObj.viewOnce) delete mediaObj.viewOnce;

        const type = typeKey.replace('Message', '');
        const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : 'ogg';

        tmpFile = path.join(os.tmpdir(), `kord_vv_${crypto.randomBytes(8).toString('hex')}.${ext}`);
        fs.writeFileSync(tmpFile, buffer);

        await sock.sendMessage(m.key.remoteJid, {
          [type]: { url: tmpFile },
          caption: mediaObj.caption || quoted.caption || ''
        }, { quoted: m });
      } catch (err) {
        console.error('Kord-Ai .vv engine error:', err);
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
    desc: 'resend a viewonce media as a normal media',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
