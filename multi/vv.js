/* 
 * Copyright © 2025 Kenny & Mirage — LËGĒNDÃRY BØT (Kord-Ai Engine)
 * This file is part of Kord and is licensed under the GNU GPLv3.
 * Licensed for Legend & Praise.
 * -------------------------------------------------------------------------------
 */

const baileys = require('baileys');
const { downloadMediaMessage: zapoDownloadMediaMessage, unwrapMessage } = require('zapo-js');
const { downloadMediaMessage, downloadContentFromMessage } = baileys;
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
      let targetMsg = quoted;
      if (qId && db) {
        try {
          const raw = await db(['GET', `msg:${qId}`]);
          if (raw) {
            targetMsg = JSON.parse(raw, bufferReviver);
          }
        } catch {}
      }

      const forwardMsg = {
        key: {
          remoteJid: targetMsg.key?.remoteJid || quoted.key?.remoteJid || m.key.remoteJid,
          id: qId || targetMsg.key?.id || quoted.key?.id,
          participant: targetMsg.key?.participant || quoted.key?.participant || quoted.participant || m.key.participant
        },
        message: targetMsg.message || targetMsg
      };

      let forwardErrorMsg = '';
      try {
        const forwardMsg = {
          key: {
            remoteJid: targetMsg.key?.remoteJid || quoted.key?.remoteJid || m.key.remoteJid,
            id: qId || targetMsg.key?.id || quoted.key?.id,
            participant: targetMsg.key?.participant || quoted.key?.participant || quoted.participant || m.key.participant
          },
          message: targetMsg.message || targetMsg
        };
        await sock.sendMessage(m.key.remoteJid, {
          forward: forwardMsg
        }, {
          readViewOnce: true,
          quoted: m
        });
        return;
      } catch (forwardErr) {
        forwardErrorMsg = forwardErr.message;
        console.log('Native forward with readViewOnce failed, falling back to buffer decryption:', forwardErr.message);
      }

      let voData = qId ? module.exports.viewOnceCache.get(qId) : null;
      if (!voData && qId && db) {
        try {
          const rawVo = await db(['GET', `vo_buf:${qId}`]);
          if (rawVo) {
            const parsed = JSON.parse(rawVo);
            voData = {
              buffer: Buffer.from(parsed.buffer, 'base64'),
              type: parsed.type,
              mimetype: parsed.mimetype,
              caption: parsed.caption
            };
          }
        } catch {}
      }

      let tmpFile = null;
      try {
        let buffer = voData?.buffer;
        let mediaType = voData?.type || 'image';
        let caption = voData?.caption || '';

        if (!buffer) {
          const msgForDownload = targetMsg.message ? targetMsg : { message: targetMsg, key: quoted.key || m.key };

          if (!buffer && sock && typeof sock.downloadMediaMessage === 'function') {
            try {
              buffer = await sock.downloadMediaMessage(msgForDownload);
            } catch {}
          }

          if (!buffer) {
            try {
              buffer = await downloadMediaMessage(
                msgForDownload,
                'buffer',
                {},
                { logger: sock?.logger || console, reuploadRequest: sock?.updateMediaMessage }
              );
            } catch {}
          }

          if (!buffer) {
            try {
              buffer = await zapoDownloadMediaMessage(msgForDownload);
            } catch {}
          }

          if (!buffer) {
            try {
              const rawMsg = targetMsg.message ? targetMsg.message : targetMsg;
              const unwrapped = unwrapMessage(rawMsg);
              const typeKey = Object.keys(unwrapped).find(k => k.endsWith('Message')) || 'imageMessage';
              const mediaObj = unwrapped[typeKey] || {};
              if (mediaObj && mediaObj.mediaKey && (mediaObj.directPath || mediaObj.url)) {
                let mKey = mediaObj.mediaKey;
                if (typeof mKey === 'string') mKey = Buffer.from(mKey, 'base64');
                const stream = await downloadContentFromMessage({ ...mediaObj, mediaKey: mKey }, typeKey.replace('Message', ''));
                const chunks = [];
                for await (const chunk of stream) chunks.push(chunk);
                buffer = Buffer.concat(chunks);
              }
            } catch {}
          }

          const rawMsg = targetMsg.message ? targetMsg.message : targetMsg;
          const unwrapped = unwrapMessage(rawMsg);
          const typeKey = Object.keys(unwrapped).find(k => k.endsWith('Message')) || 'imageMessage';
          const mediaObj = unwrapped[typeKey] || {};
          if (mediaObj && mediaObj.viewOnce) delete mediaObj.viewOnce;
          mediaType = typeKey.replace('Message', '');
          caption = mediaObj.caption || quoted.caption || '';
        }

        if (!buffer || !Buffer.isBuffer(buffer)) {
          return reply(`_*𝌫 VV DEBUG ERROR:*_\n_Forward error: ${forwardErrorMsg || 'none'}_\n_Buffer is null/invalid._\n_Has quoted: ${!!quoted}, qId: ${qId}, has voData: ${!!voData}_`);
        }

        const ext = mediaType === 'image' ? 'jpg' : mediaType === 'video' ? 'mp4' : 'ogg';
        tmpFile = path.join(os.tmpdir(), `kord_vv_${crypto.randomBytes(8).toString('hex')}.${ext}`);
        fs.writeFileSync(tmpFile, buffer);

        await sock.sendMessage(m.key.remoteJid, {
          [mediaType]: { url: tmpFile },
          caption: caption
        }, { quoted: m });
      } catch (err) {
        console.error('Kord-Ai .vv engine error:', err);
        return reply(`_*𝌫 VV DEBUG ERROR:*_\n_Message: ${err?.message || err}_\n_Stack: ${err?.stack || 'none'}_`);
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
