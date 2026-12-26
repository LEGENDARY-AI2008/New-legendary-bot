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

        await sock.sendMessage(
          m.key.remoteJid,
          { forward: targetMsg },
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
