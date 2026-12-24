module.exports = {
  vv: {
    desc: 'Open any view-once message (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) {
        return reply('Reply to any view-once message with .vv or .viewonce');
      }

      try {
        let msgToForward = JSON.parse(JSON.stringify(quoted));
        let mContent = msgToForward.message || msgToForward;
        if (mContent.ephemeralMessage) mContent = mContent.ephemeralMessage.message;

        const vo = mContent?.viewOnceMessage?.message || mContent?.viewOnceMessageV2?.message || mContent?.viewOnceMessageV2Extension?.message;
        if (vo) {
          const innerKey = Object.keys(vo)[0];
          if (vo[innerKey] && typeof vo[innerKey] === 'object') {
            delete vo[innerKey].viewOnce;
          }
          if (msgToForward.message?.ephemeralMessage?.message) {
            msgToForward.message.ephemeralMessage.message = vo;
          } else {
            msgToForward.message = vo;
          }
        }

        await sock.sendMessage(m.key.remoteJid, { forward: msgToForward }, { readViewOnce: true, quoted: m });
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
