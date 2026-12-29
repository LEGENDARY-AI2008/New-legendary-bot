/* 
 * Copyright © 2025 Kenny & Mirage — LËGĒNDÃRY BØT (Kord-Ai / Xlicon Engine)
 * Licensed for Legend & Praise.
 * -------------------------------------------------------------------------------
 */

const { downloadMediaMessage, unwrapMessage } = require('zapo-js');
const { downloadContentFromMessage } = require('baileys');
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

async function decryptAndDownloadMedia(targetMsg) {
  const rawMsg = targetMsg.message || targetMsg;
  const unwrapped = unwrapMessage(rawMsg);
  
  const typeKey = Object.keys(unwrapped).find(k => k.endsWith('Message')) || 'imageMessage';
  const mediaObj = unwrapped[typeKey] || {};
  const mediaType = typeKey.replace('Message', '');

  let buffer = null;
  let lastError = null;
  try {
    buffer = await downloadMediaMessage(unwrapped);
  } catch (e) {
    lastError = e;
    if (mediaObj && mediaObj.mediaKey && (mediaObj.directPath || mediaObj.url)) {
      try {
        const stream = await downloadContentFromMessage(mediaObj, mediaType);
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        buffer = Buffer.concat(chunks);
      } catch (fallbackErr) {
        lastError = fallbackErr;
      }
    }
  }

  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error(lastError?.message || 'Viewonce not available on this device');
  }

  if (mediaObj && mediaObj.viewOnce) delete mediaObj.viewOnce;

  return {
    buffer,
    type: mediaType,
    mimetype: mediaObj?.mimetype || '',
    caption: mediaObj?.caption || ''
  };
}

module.exports = {
  viewOnceCache: new Map(),
  bufferReviver,
  decryptAndDownloadMedia,
  vv: {
    desc: 'resend a viewonce media as a normal media (Xlicon fallback engine)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply, db }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      const qId = quoted.key?.id;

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
        const voData = await decryptAndDownloadMedia(targetMsg);
        const ext = voData.type === 'image' ? 'jpg' : voData.type === 'video' ? 'mp4' : 'ogg';
        tmpFile = path.join(os.tmpdir(), `legend_vv_${crypto.randomBytes(8).toString('hex')}.${ext}`);
        fs.writeFileSync(tmpFile, voData.buffer);

        await sock.sendMessage(m.key.remoteJid, {
          [voData.type]: { url: tmpFile },
          caption: voData.caption || quoted.caption || ''
        }, { quoted: m });
      } catch (err) {
        console.error('VV engine error:', err);
        return reply(`_*𝌫 VV Error: ${err.message || err}*_`);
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
  },
  vvcmd: {
    desc: 'Configure VV reaction emoji: .vvcmd 💀',
    cat: 'Main',
    run: async ({ id, sock, m, args, reply, db }) => {
      const emoji = args[0];
      if (!emoji) {
        const current = (await db(['GET', `vvcmd_emoji:${id}`])) || 'Not set';
        return reply(`🔓 *VV Reaction Command (.vvcmd)*\nCurrent emoji: *${current}*\n\nUsage:\n• .vvcmd 💀 (Set reaction emoji)\n• .vvcmd off (Disable)`);
      }
      if (emoji.toLowerCase() === 'off') {
        await db(['DEL', `vvcmd_emoji:${id}`]);
        return reply('✅ VV reaction command disabled.');
      }
      await db(['SET', `vvcmd_emoji:${id}`, emoji]);
      await reply(`✅ VV reaction emoji set to: *${emoji}*\n\nReact to any View-Once message with ${emoji} to have it automatically forwarded to your DM!`);
    }
  }
};
