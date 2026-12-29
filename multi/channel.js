// LËGĒNDÃRY BØT — Channel reaction, vote, and quoted commands

const TIMEOUT_MS = 20000;
const sig = AbortSignal.timeout ? (ms) => AbortSignal.timeout(ms) : undefined;
const enc = encodeURIComponent;

async function getJson(url) {
  const opts = sig ? { signal: sig(TIMEOUT_MS) } : {};
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`API returned ${res.status}`);
  return res.json();
}

function extractUrl(text, quoted) {
  const match = text.match(/https?:\/\/[^\s]+/);
  if (match) return match[0];
  if (quoted) {
    const qText = quoted.message?.conversation || quoted.message?.extendedTextMessage?.text || quoted.message?.imageMessage?.caption || '';
    const qMatch = qText.match(/https?:\/\/[^\s]+/);
    if (qMatch) return qMatch[0];
  }
  return '';
}

module.exports = {
  react: {
    desc: 'React to a WhatsApp channel post: .react <url> <emoji>',
    cat: 'Tools',
    run: async ({ args, text, quoted, reply }) => {
      const channelUrl = extractUrl(text, quoted);
      const nonUrlArgs = args.filter(a => !a.startsWith('http'));
      const emoji = nonUrlArgs[0] || '❤️';
      
      if (!channelUrl) {
        return reply('Usage: .react <channel_post_url> <emoji>\nExample: .react https://whatsapp.com/channel/.../264 😁');
      }

      try {
        const apiUrl = `https://api.omegatech.app/api/Fun/Rch?action=react&url=${enc(channelUrl)}&emoji=${enc(emoji)}`;
        const res = await fetch(apiUrl, sig ? { signal: sig(TIMEOUT_MS) } : {});
        if (!res.ok) {
          return reply(`❌ Channel reaction service is currently offline (HTTP ${res.status}). Please try again later.`);
        }
        const d = await res.json();
        if (d && d.success) {
          await reply(`✅ Reaction (${emoji}) sent successfully to channel post!\nChannel: ${d.data?.channel?.name || 'WhatsApp Channel'}`);
        } else {
          await reply(`❌ Failed to send reaction: ${d?.message || 'Unknown error'}`);
        }
      } catch (e) {
        console.error('react error:', e.message);
        await reply('❌ Channel reaction API is currently unreachable (Service offline).');
      }
    }
  },
  vote: {
    desc: 'Vote on a WhatsApp channel poll: .vote <url> <option>',
    cat: 'Tools',
    run: async ({ args, text, quoted, reply }) => {
      const channelUrl = extractUrl(text, quoted);
      const nonUrlArgs = args.filter(a => !a.startsWith('http'));
      const option = nonUrlArgs[0] || '1';

      if (!channelUrl) {
        return reply('Usage: .vote <channel_poll_url> <option_number>\nExample: .vote https://whatsapp.com/channel/.../100 1');
      }

      try {
        const apiUrl = `https://api.omegatech.app/api/Fun/Rch?action=vote&url=${enc(channelUrl)}&version=v1&option=${enc(option)}`;
        const res = await fetch(apiUrl, sig ? { signal: sig(TIMEOUT_MS) } : {});
        if (!res.ok) {
          return reply(`❌ Channel vote service is currently offline (HTTP ${res.status}). Please try again later.`);
        }
        const d = await res.json();
        if (d && d.success) {
          await reply(`✅ Vote (Option ${option}) submitted/queued successfully!`);
        } else {
          await reply(`❌ Failed to submit vote: ${d?.message || 'Unknown error'}`);
        }
      } catch (e) {
        console.error('vote error:', e.message);
        await reply('❌ Channel vote API is currently unreachable (Service offline).');
      }
    }
  },
  quoted: {
    desc: 'Resend/forward the message that was quoted by the replied message',
    cat: 'Tools',
    run: async ({ sock, m, quoted, reply }) => {
      if (!quoted) return reply('Reply to a message that quotes another message.');
      try {
        const rawMsg = quoted.message || quoted;
        const innerCtx = rawMsg.extendedTextMessage?.contextInfo 
          || rawMsg.imageMessage?.contextInfo 
          || rawMsg.videoMessage?.contextInfo 
          || rawMsg.audioMessage?.contextInfo 
          || rawMsg[Object.keys(rawMsg)[0]]?.contextInfo;

        if (!innerCtx || !innerCtx.stanzaId || !innerCtx.quotedMessage) {
          return reply('The message you replied to does not quote another message.');
        }
        const innerMsg = {
          key: {
            remoteJid: m.key.remoteJid,
            id: innerCtx.stanzaId,
            participant: innerCtx.participant
          },
          message: innerCtx.quotedMessage
        };
        await sock.sendMessage(m.key.remoteJid, { forward: innerMsg }, { readViewOnce: true, quoted: m });
      } catch (e) {
        console.error('quoted cmd error:', e);
        await reply('Could not fetch the quoted message.');
      }
    }
  },
  cc: {
    desc: 'Credit Card / Currency utility tool: .cc <bin> or .cc <amount> <from> <to>',
    cat: 'Tools',
    run: async ({ args, reply }) => {
      const query = args.join(' ').trim();
      if (!query) {
        return reply('💳 *CREDIT CARD & CURRENCY TOOL*\n\nUsage:\n- `.cc 453273` (Generate test card numbers)\n- `.cc 100 USD EUR` (Currency conversion)');
      }
      if (args.length >= 3 && !isNaN(parseFloat(args[0]))) {
        const amt = parseFloat(args[0]);
        const from = args[1].toUpperCase();
        const to = args[2].toUpperCase();
        try {
          const res = await fetch(`https://api.exchangerate-api.com/v4/latest/${from}`);
          const data = await res.json();
          if (data && data.rates && data.rates[to]) {
            const converted = (amt * data.rates[to]).toFixed(2);
            return reply(`💱 *Currency Conversion*\n\n${amt} ${from} = *${converted} ${to}*`);
          }
        } catch {}
      }
      const bin = query.replace(/\D/g, '').padEnd(6, '4').slice(0, 6);
      const genCard = (b) => {
        let card = b;
        for (let i = 0; i < 9; i++) card += Math.floor(Math.random() * 10);
        return card;
      };
      const cards = [genCard(bin), genCard(bin), genCard(bin)];
      return reply(`💳 *CC GENERATOR / BIN TOOL*\n\nBIN: \`${bin}\`\n\nGenerated Test Cards:\n` + cards.map(c => `• \`${c}\``).join('\n') + `\n\n_Note: For educational & testing purposes only._`);
    }
  },
  ss: {
    desc: 'Screenshot a website (desktop): .ss <url>',
    cat: 'Tools',
    run: async ({ args, text, quoted, reply, sock, m }) => {
      const url = extractUrl(text, quoted);
      if (!url) return reply('❌ Provide or reply to a valid URL: .ss https://example.com');
      try {
        const res = await fetch(`https://api-rebix.zone.id/api/ssweb?url=${encodeURIComponent(url)}&device=desktop`);
        const buffer = Buffer.from(await res.arrayBuffer());
        await sock.sendMessage(m.key.remoteJid, { image: buffer, caption: '📸 *Website Screenshot (Desktop)*\n> ' + url }, { quoted: m });
      } catch (err) {
        await reply(`❌ Screenshot error: ${err.message}`);
      }
    }
  },
  sstab: {
    desc: 'Screenshot a website (tablet): .sstab <url>',
    cat: 'Tools',
    run: async ({ args, text, quoted, reply, sock, m }) => {
      const url = extractUrl(text, quoted);
      if (!url) return reply('❌ Provide or reply to a valid URL: .sstab https://example.com');
      try {
        const res = await fetch(`https://api-rebix.zone.id/api/ssweb?url=${encodeURIComponent(url)}&device=tablet`);
        const buffer = Buffer.from(await res.arrayBuffer());
        await sock.sendMessage(m.key.remoteJid, { image: buffer, caption: '📸 *Website Screenshot (Tablet)*\n> ' + url }, { quoted: m });
      } catch (err) {
        await reply(`❌ Screenshot error: ${err.message}`);
      }
    }
  },
  ssphone: {
    desc: 'Screenshot a website (phone): .ssphone <url>',
    cat: 'Tools',
    run: async ({ args, text, quoted, reply, sock, m }) => {
      const url = extractUrl(text, quoted);
      if (!url) return reply('❌ Provide or reply to a valid URL: .ssphone https://example.com');
      try {
        const res = await fetch(`https://api-rebix.zone.id/api/ssweb?url=${encodeURIComponent(url)}&device=phone`);
        const buffer = Buffer.from(await res.arrayBuffer());
        await sock.sendMessage(m.key.remoteJid, { image: buffer, caption: '📸 *Website Screenshot (Phone)*\n> ' + url }, { quoted: m });
      } catch (err) {
        await reply(`❌ Screenshot error: ${err.message}`);
      }
    }
  },
  ssfull: {
    desc: 'Screenshot a website (full page): .ssfull <url>',
    cat: 'Tools',
    run: async ({ args, text, quoted, reply, sock, m }) => {
      const url = extractUrl(text, quoted);
      if (!url) return reply('❌ Provide or reply to a valid URL: .ssfull https://example.com');
      try {
        const res = await fetch(`https://api-rebix.zone.id/api/ssweb?url=${encodeURIComponent(url)}&device=full`);
        const buffer = Buffer.from(await res.arrayBuffer());
        await sock.sendMessage(m.key.remoteJid, { image: buffer, caption: '📸 *Website Screenshot (Full Page)*\n> ' + url }, { quoted: m });
      } catch (err) {
        await reply(`❌ Screenshot error: ${err.message}`);
      }
    }
  }
};
