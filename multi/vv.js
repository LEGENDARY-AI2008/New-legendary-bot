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

module.exports = {
  viewOnceCache: new Map(),
  vv: {
    desc: 'resend a viewonce media as a normal media (Kord-Ai engine)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      // 1. Try Kord-Ai native server-side forward with readViewOnce: true (bypasses device restrictions)
      try {
        let msg = quoted.message || quoted;
        const unwrapped = unwrapMessage(msg);
        
        let forwardMsg = unwrapped;
        const typeKey = Object.keys(forwardMsg).find(k => k.endsWith('Message'));
        if (typeKey && forwardMsg[typeKey]) {
          forwardMsg[typeKey] = { ...forwardMsg[typeKey], viewOnce: false };
        }

        await sock.sendMessage(
          m.key.remoteJid,
          { forward: { key: quoted.key || m.key, message: forwardMsg } },
          { readViewOnce: true, quoted: m }
        );
        return;
      } catch (forwardErr) {
        console.log('Native forward fallback, trying downloadMediaMessage:', forwardErr?.message);
      }

      // 2. Fallback: downloadMediaMessage
      let tmpFile = null;
      try {
        const rawMsg = quoted.message || quoted;
        const unwrapped = unwrapMessage(rawMsg);

        const msgObj = {
          key: quoted.key || m.key,
          message: unwrapped
        };

        const buffer = await downloadMediaMessage(msgObj);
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
