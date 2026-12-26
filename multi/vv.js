module.exports = {
  viewOnceCache: new Map(),
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply, db }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      try {
        const qId = quoted.key?.id;
        let targetMsg = quoted;
        if (qId && db) {
          try {
            const raw = await db(['GET', `msg:${qId}`]);
            if (raw) {
              targetMsg = JSON.parse(raw);
            }
          } catch {}
        }

        const msgContent = JSON.parse(JSON.stringify(targetMsg.message || targetMsg));
        
        // Ensure contextInfo exists on all media messages to prevent Baileys setting crash
        const ensureCtx = (obj) => {
          if (!obj) return;
          for (const k of ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage']) {
            if (obj[k] && !obj[k].contextInfo) obj[k].contextInfo = {};
          }
          if (obj.viewOnceMessage?.message) ensureCtx(obj.viewOnceMessage.message);
          if (obj.viewOnceMessageV2?.message) ensureCtx(obj.viewOnceMessageV2.message);
          if (obj.viewOnceMessageV2Extension?.message) ensureCtx(obj.viewOnceMessageV2Extension.message);
          if (obj.ephemeralMessage?.message) ensureCtx(obj.ephemeralMessage.message);
        };
        ensureCtx(msgContent);

        const finalMsg = {
          key: targetMsg.key || quoted.key || m.key,
          message: msgContent
        };

        await sock.sendMessage(
          m.key.remoteJid,
          { forward: finalMsg },
          { readViewOnce: true, quoted: m }
        );
      } catch (err) {
        console.error('Kord vv error:', err);
        return reply(`❌ *VV Error*:\n\`${err?.message || err}\``);
      }
    }
  },
  viewonce: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
