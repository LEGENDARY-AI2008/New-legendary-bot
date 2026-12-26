const { unwrapMessage } = require('zapo-js');

module.exports = {
  viewOnceCache: new Map(),
  vv: {
    desc: 'Download/view any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('_*𝌫 Reply To A Viewonce Message*_');
      }

      try {
        const rawMsg = quoted.message || quoted;
        const unwrapped = unwrapMessage(rawMsg);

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
      } catch (err) {
        console.error('Zapo forward error:', err);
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
