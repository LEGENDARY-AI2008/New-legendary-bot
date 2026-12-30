// LËGĒNDÃRY BØT — moderation.js
// Group admin tools: kick, promote, demote, warn, antilink.
// All destructive actions require the SENDER to be a group admin, sudo, or the bot owner
// (m.key.fromMe), and the BOT itself to be a group admin (WhatsApp rejects the action otherwise).

const sudo = require('./sudo');

const LINK_RE = /(https?:\/\/|www\.)[^\s]+/i;

function numberToJid(raw) {
  const num = String(raw || '').replace(/[^0-9]/g, '');
  return num ? `${num}@s.whatsapp.net` : null;
}

// Works out who the command is aimed at: a reply, an @mention, or a typed number.
function resolveTarget({ args, quoted, mentioned }) {
  if (quoted?.key?.participant) return quoted.key.participant;
  if (mentioned && mentioned.length) return mentioned[0];
  return numberToJid(args[0]);
}

function bareNumber(jid) {
  return String(jid || '').split('@')[0].split(':')[0];
}

async function getGroupMeta(sock, jid) {
  return sock.groupMetadata(jid);
}

// WhatsApp can list the same account two different ways in group metadata depending on
// whether "phone number privacy" is on for that group: a plain phone-number JID (@s.whatsapp.net)
// or a LID (@lid). sock.user.id is only ONE of those forms, so comparing it against a participant's
// `.id` alone can say "not admin" even when the bot genuinely is — that's the bug: match BOTH
// forms, from BOTH sides, so it doesn't matter which one WhatsApp decided to show.
function participantEntry(meta, jidCandidates) {
  const nums = new Set(jidCandidates.filter(Boolean).map(bareNumber));
  return meta.participants.find((p) => nums.has(bareNumber(p.id)) || (p.lid && nums.has(bareNumber(p.lid))));
}

function isGroupAdmin(meta, jidCandidates) {
  const p = participantEntry(meta, jidCandidates);
  return !!p && (p.admin === 'admin' || p.admin === 'superadmin');
}

// Sender is allowed to run admin commands if they are a group admin, sudo, or the bot owner.
async function senderAllowed({ meta, m, db, id }) {
  if (m.key.fromMe) return true;
  const sender = m.key.participant || m.key.remoteJid;
  if (isGroupAdmin(meta, [sender])) return true;
  return sudo.isSudo({ db, id, jid: sender });
}

async function requireGroupAndPerms({ sock, m, reply, db, id }) {
  const jid = m.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    await reply('This only works inside a group.');
    return null;
  }
  const meta = await getGroupMeta(sock, jid);
  if (!(await senderAllowed({ meta, m, db, id }))) {
    await reply('Only a group admin, sudo, or the bot owner can use this.');
    return null;
  }
  // Check both of the bot's own possible JID forms (see note above) against both
  // possible forms on each participant.
  if (!isGroupAdmin(meta, [sock.user.id, sock.user.lid])) {
    await reply('I need to be a group admin for that to work.');
    return null;
  }
  return { jid, meta };
}

const kick = {
  cat: 'Group',
  desc: 'Remove a member: reply to them, @mention them, or .kick <number>',
  run: async ({ sock, m, args, mentioned, quoted, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    const target = resolveTarget({ args, quoted, mentioned });
    if (!target) return reply('Reply to the person, @mention them, or give a number: .kick 234...');
    const myNums = [bareNumber(sock.user.id), bareNumber(sock.user.lid)];
    if (myNums.includes(bareNumber(target))) return reply("I can't kick myself.");
    try {
      await sock.groupParticipantsUpdate(ctx.jid, [target], 'remove');
      await reply(`✅ Removed @${bareNumber(target)}`, { mentions: [target] });
    } catch (e) {
      await reply(`❌ Could not remove that person: ${e.message}`);
    }
  }
};

const promote = {
  cat: 'Group',
  desc: 'Make a member admin: reply, @mention, or .promote <number>',
  run: async ({ sock, m, args, mentioned, quoted, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    const target = resolveTarget({ args, quoted, mentioned });
    if (!target) return reply('Reply to the person, @mention them, or give a number: .promote 234...');
    try {
      await sock.groupParticipantsUpdate(ctx.jid, [target], 'promote');
      await reply(`⬆️ @${bareNumber(target)} is now admin`, { mentions: [target] });
    } catch (e) {
      await reply(`❌ Could not promote: ${e.message}`);
    }
  }
};

const demote = {
  cat: 'Group',
  desc: 'Remove admin from a member: reply, @mention, or .demote <number>',
  run: async ({ sock, m, args, mentioned, quoted, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    const target = resolveTarget({ args, quoted, mentioned });
    if (!target) return reply('Reply to the person, @mention them, or give a number: .demote 234...');
    try {
      await sock.groupParticipantsUpdate(ctx.jid, [target], 'demote');
      await reply(`⬇️ @${bareNumber(target)} is no longer admin`, { mentions: [target] });
    } catch (e) {
      await reply(`❌ Could not demote: ${e.message}`);
    }
  }
};

// Warnings are kept in Redis: warn:<groupJid>:<number> -> count. 3 warnings = auto-kick.
const WARN_LIMIT = 3;

const warn = {
  cat: 'Group',
  desc: 'Warn a member (3 warnings = auto-kick): reply/@mention + optional reason',
  run: async ({ sock, m, args, mentioned, quoted, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    const target = resolveTarget({ args, quoted, mentioned });
    if (!target) return reply('Reply to the person, @mention them, or give a number: .warn 234... [reason]');
    const reason = (quoted || mentioned?.length ? args : args.slice(1)).join(' ') || 'No reason given';
    
    if (quoted && quoted.key) {
      try {
        await sock.sendMessage(ctx.jid, { delete: quoted.key });
      } catch {}
    }

    const key = `warn:${ctx.jid}:${bareNumber(target)}`;
    const count = await db(['INCR', key]);
    if (count >= WARN_LIMIT) {
      await db(['DEL', key]);
      try {
        await sock.groupParticipantsUpdate(ctx.jid, [target], 'remove');
        return reply(`🚨 @${bareNumber(target)} hit ${WARN_LIMIT} warnings — removed.\nLast reason: ${reason}`, { mentions: [target] });
      } catch (e) {
        return reply(`@${bareNumber(target)} hit ${WARN_LIMIT} warnings but I could not remove them: ${e.message}`, { mentions: [target] });
      }
    }
    await reply(`⚠️ @${bareNumber(target)} warned (${count}/${WARN_LIMIT})\nReason: ${reason}`, { mentions: [target] });
  }
};

const resetwarn = {
  cat: 'Group',
  desc: 'Clear a member\'s warnings: reply/@mention or .resetwarn <number>',
  run: async ({ sock, m, args, mentioned, quoted, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    const target = resolveTarget({ args, quoted, mentioned });
    if (!target) return reply('Reply to the person, @mention them, or give a number: .resetwarn 234...');
    await db(['DEL', `warn:${ctx.jid}:${bareNumber(target)}`]);
    await reply(`✅ Warnings cleared for @${bareNumber(target)}`, { mentions: [target] });
  }
};

const antilink = {
  cat: 'Group',
  desc: 'Toggle auto-delete of WhatsApp invite links: .antilink on | off',
  run: async ({ sock, m, args, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    const choice = (args[0] || '').toLowerCase();
    if (choice !== 'on' && choice !== 'off') {
      const cur = (await db(['GET', `antilink:${ctx.jid}`])) === '1' ? 'on' : 'off';
      return reply(`Antilink is currently *${cur}*.\nUse: .antilink on  or  .antilink off`);
    }
    await db(['SET', `antilink:${ctx.jid}`, choice === 'on' ? '1' : '0']);
    await reply(`✅ Antilink turned *${choice}*.`);
  }
};

// Called from index.js on EVERY group message, before the prefix check, so links get caught
// even when nobody runs a command. Returns true if the message was handled (deleted) here.
async function guardAgainstLinks({ sock, m, text, db }) {
  const jid = m.key.remoteJid;
  if (!jid.endsWith('@g.us')) return false;
  if (m.key.fromMe) return false;
  if (!LINK_RE.test(text)) return false;

  const enabled = (await db(['GET', `antilink:${jid}`])) === '1';
  if (!enabled) return false;

  try {
    const meta = await getGroupMeta(sock, jid);
    const sender = m.key.participant || jid;
    if (isGroupAdmin(meta, [sender])) return false; // admins are exempt
    await sock.sendMessage(jid, { delete: m.key } , {});
    await sock.sendMessage(jid, {
      text: `🔗 Link removed — links aren't allowed here.`,
      mentions: [sender]
    });
  } catch (e) {
    // deletion can fail if the bot isn't actually admin yet; stay quiet rather than loop errors
  }
  return true;
}

const pin = {
  cat: 'Group',
  desc: 'Pin a message in a group: reply to a message with .pin',
  run: async ({ sock, m, args, quoted, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    if (!quoted || !quoted.key) {
      return reply('Reply to the message you want to pin with .pin');
    }
    try {
      const duration = parseInt(args[0]) || 86400 * 7;
      await sock.sendMessage(ctx.jid, {
        pin: quoted.key,
        type: 1,
        time: duration
      });
      await reply('📌 Message pinned successfully!');
    } catch (e) {
      await reply('❌ Could not pin message: ' + e.message);
    }
  }
};

const unpin = {
  cat: 'Group',
  desc: 'Unpin a message in a group: reply to a pinned message with .unpin',
  run: async ({ sock, m, quoted, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    if (!quoted || !quoted.key) {
      return reply('Reply to the message you want to unpin with .unpin');
    }
    try {
      await sock.sendMessage(ctx.jid, {
        pin: quoted.key,
        type: 2
      });
      await reply('📌 Message unpinned successfully!');
    } catch (e) {
      await reply('❌ Could not unpin message: ' + e.message);
    }
  }
};

const mutegroup = {
  cat: 'Group',
  desc: 'Mute group (only admins can send messages): .mutegroup',
  run: async ({ sock, m, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    try {
      await sock.groupSettingUpdate(ctx.jid, 'announcement');
      await reply('🔒 *Group muted!* Only admins can send messages now.');
    } catch (e) {
      await reply('❌ Could not mute group: ' + e.message);
    }
  }
};
const mute = mutegroup;
const lock = mutegroup;

const unmutegroup = {
  cat: 'Group',
  desc: 'Unmute group (everyone can send messages): .unmutegroup',
  run: async ({ sock, m, reply, db, id }) => {
    const ctx = await requireGroupAndPerms({ sock, m, reply, db, id });
    if (!ctx) return;
    try {
      await sock.groupSettingUpdate(ctx.jid, 'not_announcement');
      await reply('🔓 *Group unmuted!* Everyone can send messages now.');
    } catch (e) {
      await reply('❌ Could not unmute group: ' + e.message);
    }
  }
};
const unmute = unmutegroup;
const unlock = unmutegroup;

module.exports = { kick, promote, demote, warn, resetwarn, antilink, pin, unpin, mutegroup, mute, lock, unmutegroup, unmute, unlock, guardAgainstLinks };
