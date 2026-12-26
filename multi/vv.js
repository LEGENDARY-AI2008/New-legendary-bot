const { downloadMediaMessage } = require('baileys');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

module.exports = {
  viewOnceCache: new Map(),
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply, db }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      let targetMsg = quoted;
      const qId = quoted.key?.id;
      if (qId && db) {
        try {
          const raw = await db(['GET', `msg:${qId}`]);
          if (raw) {
            targetMsg = JSON.parse(raw);
          }
        } catch {}
      }

      // 1. Try Kord-Ai native forward with readViewOnce: true
      try {
        let msg = targetMsg.message || targetMsg;
        if (msg.ephemeralMessage?.message) msg = msg.ephemeralMessage.message;
        const vo = msg.viewOnceMessage?.message || msg.viewOnceMessageV2?.message || msg.viewOnceMessageV2Extension?.message;

        let forwardMsg = msg;
        if (vo) {
          forwardMsg = { ...vo };
          const t = Object.keys(forwardMsg)[0];
          if (forwardMsg[t]) forwardMsg[t].viewOnce = false;
        }

        await sock.sendMessage(
          m.key.remoteJid,
          { forward: { key: targetMsg.key || quoted.key || m.key, message: forwardMsg } },
          { readViewOnce: true, quoted: m }
        );
        return;
      } catch (kordErr) {
        console.log('Kord forward fallback, trying downloadMediaMessage:', kordErr?.message);
      }

      // 2. Fallback: downloadMediaMessage
      let tmpFile = null;
      try {
        const q = targetMsg.message ? targetMsg : { key: quoted.key || m.key, message: targetMsg };
        
        const buffer = await downloadMediaMessage(
          q,
          'buffer',
          {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }
        );

        if (!buffer || !Buffer.isBuffer(buffer)) {
          return reply('_*𝌫 Couldn\'t fetch that viewonce*_');
        }

        let msg = targetMsg.message || targetMsg;
        if (msg.ephemeralMessage?.message) msg = msg.ephemeralMessage.message;
        if (msg.viewOnceMessage?.message) msg = msg.viewOnceMessage.message;
        if (msg.viewOnceMessageV2?.message) msg = msg.viewOnceMessageV2.message;
        if (msg.viewOnceMessageV2Extension?.message) msg = msg.viewOnceMessageV2Extension.message;

        const typeKey = Object.keys(msg).find(k => k.endsWith('Message')) || 'imageMessage';
        const media = msg[typeKey] || {};
        if (media && media.viewOnce) delete media.viewOnce;

        const type = typeKey.replace('Message', '');
        const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : 'ogg';

        tmpFile = path.join(os.tmpdir(), `vv_${crypto.randomBytes(8).toString('hex')}.${ext}`);
        fs.writeFileSync(tmpFile, buffer);

        await sock.sendMessage(m.key.remoteJid, {
          [type]: { url: tmpFile },
          caption: media.caption || ''
        }, { quoted: m });
      } catch (err) {
        console.error('Kord vv error:', err);
        return reply(`❌ *VV Error*:\n\`${err?.message || err}\``);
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
