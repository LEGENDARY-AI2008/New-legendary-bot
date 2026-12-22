// LËGĒNDÃRY BØT — sudo.js
// .addsudo / .delsudo / .sudolist — owner grants trusted numbers owner-level access:
// they pass the private-mode gate and the admin-command gate in moderation.js, without
// WhatsApp needing to make them a real group admin. Only the bot owner (m.key.fromMe)
// can add or remove sudo numbers.
//
// Stored in Redis as `sudo:<id>` -> JSON array of bare phone numbers. "id" is the pairing
// id (same one used everywhere else), so each paired bot has its own sudo list.

function bareNumber(jid) {
  return String(jid || '').replace(/[^0-9]/g, '');
}

async function getSudoSet(db, id) {
  const raw = await db(['GET', `sudo:${id}`]);
  if (!raw) return new Set();
  try {
    return new Set(JSON.parse(raw));
  } catch {
    return new Set();
  }
}

async function isSudo({ db, id, jid }) {
  const num = bareNumber(jid);
  if (!num) return false;
  const set = await getSudoSet(db, id);
  return set.has(num);
}

function resolveTargetNumber({ args, mentioned, quoted }) {
  const target = quoted?.key?.participant || mentioned?.[0] || args[0];
  return bareNumber(target);
}

const addsudo = {
  cat: 'Group',
  desc: 'Owner only: grant sudo (owner-level access): reply/@mention or .addsudo <number>',
  run: async ({ id, m, args, mentioned, quoted, reply, db }) => {
    if (!m.key.fromMe) return reply('Only the bot owner can grant sudo.');
    const num = resolveTargetNumber({ args, mentioned, quoted });
    if (!num) return reply('Reply to them, @mention them, or give a number: .addsudo 234...');
    const set = await getSudoSet(db, id);
    set.add(num);
    await db(['SET', `sudo:${id}`, JSON.stringify([...set])]);
    await reply(`✅ ${num} now has sudo access.`);
  }
};

const delsudo = {
  cat: 'Group',
  desc: 'Owner only: revoke sudo: reply/@mention or .delsudo <number>',
  run: async ({ id, m, args, mentioned, quoted, reply, db }) => {
    if (!m.key.fromMe) return reply('Only the bot owner can revoke sudo.');
    const num = resolveTargetNumber({ args, mentioned, quoted });
    if (!num) return reply('Reply to them, @mention them, or give a number: .delsudo 234...');
    const set = await getSudoSet(db, id);
    set.delete(num);
    await db(['SET', `sudo:${id}`, JSON.stringify([...set])]);
    await reply(`✅ ${num} no longer has sudo access.`);
  }
};

const sudolist = {
  cat: 'Group',
  desc: 'List current sudo numbers',
  run: async ({ id, reply, db }) => {
    const set = await getSudoSet(db, id);
    await reply(set.size ? `👑 *Sudo*\n` + [...set].map((n) => `• ${n}`).join('\n') : 'No sudo numbers set yet.');
  }
};

module.exports = { addsudo, delsudo, sudolist, isSudo, bareNumber };
