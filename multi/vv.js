const { downloadMediaMessage, unwrapMessage } = require('zapo-js');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

module.exports = {
  viewOnceCache: new Map(),
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      let tmpFile = null;
      try {
        const msgToDownload = quoted.message || quoted;
        
        // Use Zapo's native unwrapMessage
        const unwrapped = unwrapMessage(msgToDownload);
        
        const buffer = await downloadMediaMessage(unwrapped);

        if (!buffer || !Buffer.isBuffer(buffer)) {
          return reply('_*𝌫 Couldn\'t fetch that viewonce*_');
        }

        const typeKey = Object.keys(unwrapped).find(k => k.endsWith('Message')) || 'imageMessage';
        const media = unwrapped[typeKey] || {};
        if (media && media.viewOnce) delete media.viewOnce;

        const type = typeKey.replace('Message', '');
        const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : 'ogg';

        tmpFile = path.join(os.tmpdir(), `zapo_vv_${crypto.randomBytes(8).toString('hex')}.${ext}`);
        fs.writeFileSync(tmpFile, buffer);

        await sock.sendMessage(m.key.remoteJid, {
          [type]: { url: tmpFile },
          caption: media.caption || ''
        }, { quoted: m });
      } catch (err) {
        console.error('Zapo .vv error:', err);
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
