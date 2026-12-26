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

function ensureCtx(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const k of ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage']) {
    if (obj[k] && !obj[k].contextInfo) obj[k].contextInfo = {};
  }
  if (obj.viewOnceMessage?.message) ensureCtx(obj.viewOnceMessage.message);
  if (obj.viewOnceMessageV2?.message) ensureCtx(obj.viewOnceMessageV2.message);
  if (obj.viewOnceMessageV2Extension?.message) ensureCtx(obj.viewOnceMessageV2Extension.message);
  if (obj.ephemeralMessage?.message) ensureCtx(obj.ephemeralMessage.message);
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

      // Tier 1: Kord-Ai Native Server-Side Forward with readViewOnce: true
      try {
        ensureCtx(quoted);
        await sock.sendMessage(
          m.key.remoteJid,
          { forward: quoted },
          { readViewOnce: true, quoted: m }
        );
        return;
      } catch (forwardErr) {
        console.log('Tier 1 native forward error:', forwardErr?.message);
        
        // Tier 2: Fetch full stored message from Redis if available and forward
        if (qId && db) {
          try {
            const raw = await db(['GET', `msg:${qId}`]);
            if (raw) {
              const targetMsg = JSON.parse(raw, bufferReviver);
              ensureCtx(targetMsg);
              await sock.sendMessage(
                m.key.remoteJid,
                { forward: targetMsg },
                { readViewOnce: true, quoted: m }
              );
              return;
            }
          } catch (dbErr) {
            console.log('Tier 2 redis forward error:', dbErr?.message);
          }
        }

        return reply(`❌ *VV Debug Error*:\n\`${forwardErr?.message || forwardErr}\``);
      }
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
