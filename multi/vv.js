module.exports = {
  vv: {
    desc: 'Open any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('Reply to any view-once message with .vv or .viewonce');
      }

      try {
        let msg = quoted.message || quoted;
        const inner = msg.ephemeralMessage?.message || msg;
        const vo = inner.viewOnceMessage?.message || inner.viewOnceMessageV2?.message || inner.viewOnceMessageV2Extension?.message;

        let forwardMsg = msg;
        if (vo) {
          forwardMsg = { ...vo };
          const t = Object.keys(forwardMsg)[0];
          if (forwardMsg[t] && typeof forwardMsg[t] === 'object') {
            delete forwardMsg[t].viewOnce;
          }
        }

        await sock.sendMessage(m.key.remoteJid, {
          forward: {
            key: quoted.key || m.key,
            message: forwardMsg
          }
        }, { readViewOnce: true, quoted: m });
      } catch (e) {
        console.error('vv error:', e);
        await reply(`Could not open view-once message: ${e.message}`);
      }
    }
  },
  viewonce: {
    desc: 'Open any view-once message (reply to it)',
    cat: 'Tools',
    run: async (ctx) => module.exports.vv.run(ctx)
  }
};
