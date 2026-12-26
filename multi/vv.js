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

function getQ(q) {
  if (q?.mtype === 'viewOnceMessageV2') {
    if (q?.message?.imageMessage) return 'image';
    if (q?.message?.videoMessage) return 'video';
    if (q?.message?.audioMessage) return 'audio';
  }
  if (q?.mtype === 'imageMessage') return 'image';
  if (q?.mtype === 'videoMessage') return 'video';  
  if (q?.mtype === 'audioMessage') return 'audio';

  const msg = q?.message || q;
  if (msg?.imageMessage) return 'image';
  if (msg?.videoMessage) return 'video';
  if (msg?.audioMessage) return 'audio';
  return null;
}

module.exports = {
  viewOnceCache: new Map(),
  vv: {
    desc: 'resend a viewonce media as a normal media (Kord-Ai engine)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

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

        const type = getQ(quoted) || 'image';
        const typeKey = type === 'image' ? 'imageMessage' : type === 'video' ? 'videoMessage' : 'audioMessage';
        const mediaObj = unwrapped[typeKey] || unwrapped.imageMessage || unwrapped.videoMessage || unwrapped.audioMessage || {};
        if (mediaObj && mediaObj.viewOnce) delete mediaObj.viewOnce;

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
