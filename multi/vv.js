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
      let targetMsg = quoted;
      if (qId && db) {
        try {
          const raw = await db(['GET', `msg:${qId}`]);
          if (raw) {
            targetMsg = JSON.parse(raw, bufferReviver);
          }
        } catch {}
      }

      try {
        let msg = targetMsg.message || targetMsg;
        if (msg.ephemeralMessage?.message) msg = msg.ephemeralMessage.message;
        
        const vo = msg.viewOnceMessage?.message || msg.viewOnceMessageV2?.message || msg.viewOnceMessageV2Extension?.message;
        let forwardMsg = msg;
        if (vo) {
          forwardMsg = { ...vo };
          const t = Object.keys(forwardMsg)[0];
          if (forwardMsg[t]) {
            forwardMsg[t] = { ...forwardMsg[t], viewOnce: false };
          }
        } else {
          for (const k of ['imageMessage', 'videoMessage', 'audioMessage']) {
            if (forwardMsg[k] && forwardMsg[k].viewOnce) {
              forwardMsg[k] = { ...forwardMsg[k], viewOnce: false };
            }
          }
        }

        ensureCtx(forwardMsg);

        await sock.sendMessage(
          m.key.remoteJid,
          { forward: { key: targetMsg.key || quoted.key || m.key, message: forwardMsg } },
          { readViewOnce: true, quoted: m }
        );
        return;
      } catch (err) {
        console.error('Kord forward error:', err);
        return reply(`❌ *VV Debug Error*:\n\`${err?.message || err}\``);
      }
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
