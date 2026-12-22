const { jidNormalizedUser } = require('baileys');

module.exports = {
  vv: {
    desc: 'Reopen your own view-once (reply to it)',
    cat: 'Tools',
    run: async ({ sock, m, reply, downloadContent }) => {
      const msg = m.message.ephemeralMessage?.message || m.message;
      const ctx = msg.extendedTextMessage?.contextInfo;
      const q = ctx?.quotedMessage;
      if (!q) return reply('Reply to your own view-once message with .vv');

      // Only the person who sent the view-once can unlock it
      const mine = m.key.fromMe
        ? [sock.user.id, sock.user.lid]
        : [m.key.participant || m.key.remoteJid, m.key.participantAlt, m.key.remoteJidAlt];
      const owns = ctx.participant && mine.filter(Boolean).map(jidNormalizedUser)
        .includes(jidNormalizedUser(ctx.participant));
      if (!owns) return reply('You can only unlock view-once messages you sent.');

      const inner = (q.viewOnceMessage || q.viewOnceMessageV2 || q.viewOnceMessageV2Extension)?.message || q;
      const key = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner[k]);
      const media = inner[key];
      if (!media?.viewOnce) return reply('That is not a view-once message.');

      try {
        const type = key.replace('Message', '');
        const chunks = [];
        for await (const c of await downloadContent(media, type)) chunks.push(c);
        await sock.sendMessage(m.key.remoteJid, {
          [type]: Buffer.concat(chunks),
          mimetype: media.mimetype,
          caption: media.caption || ''
        }, { quoted: m });
      } catch (e) {
        console.error('vv:', e.message);
        await reply('Could not download it. The media may be unavailable or expired.');
      }
    }
  }
};
