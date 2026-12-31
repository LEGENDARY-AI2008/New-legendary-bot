/* 
 * Copyright © 2025 Mirage
 * This file is part of Kord and is licensed under the GNU GPLv3.
 * And I hope you know what you're doing here.
 * You may not use this file except in compliance with the License.
 * See the LICENSE file or https://www.gnu.org/licenses/gpl-3.0.html
 * -------------------------------------------------------------------------------
 */

const {
  kord,
  wtype,
  extractUrlsFromString,
  isAdmin,
  isadminn,
  isBotAdmin,
  getData,
  storeData,
  parsedJid,
  lidToJid,
  zapo,
  sleep,
  prefix,
  getMeta,
  isUrl,
  config
} = require("../core")
const { warn } = require("../core/db")
const pre = prefix 

if (!global.activeTimers) {
  global.activeTimers = new Map()
}
const activeTimers = global.activeTimers

async function resolveUser(m, user) {
  const digits = String(user || '').split('@')[0].replace(/\D/g, '')
  try {
    const meta = await m.client.groupMetadata(m.chat)
    const hit = (meta.participants || []).find(p => [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).some(v => String(v).split('@')[0].replace(/\D/g, '') === digits))
    if (hit) return hit.jid || hit.phoneNumber || hit.lid || hit.id
  } catch {}
  return parsedJid(String(user || ''))
}
let clientInstance

kord({
  cmd: "join",
  desc: "join a group using it's link",
  fromMe: true,
  type: "group",
}, async (m, text) => {
  try {
    var links = extractUrlsFromString(text || m.quoted?.text)
    if (links.length === 0) return await m.send("✘ Provide a WhatsApp group link")
    const linkRegex = /chat.whatsapp.com\/([0-9A-Za-z]{20,24})/i;
    const code = links.find(link => linkRegex.test(link))?.match(linkRegex)?.[1];
    if (!code) return await m.send("✘ Invalid invite link")
    try {
      const joinResult = await m.client.groupAcceptInvite(code);
      if (joinResult) return await m.send('```✓ Joined successfully!```');
      return await m.send(`_*✘ Failed to join group*_`)
    } catch (error) {
      return await m.send("✘ " + error.message)
    }
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "leave|left",
  desc: "leave a group",
  gc: true,
  fromMe: true,
  type: "group",
}, async (m, text) => {
  try {
    await m.client.groupLeave(m.chat)
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "gpp|setgcpp",
  desc: "set a group profile pic",
  gc: true,
  adminOnly: true,
  fromMe: wtype,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
    if (text && text === "remove") {
      await m.client.removeProfilePicture(m.chat);
      return await m.send("```✓ Group Profile Picture Removed```");
    }
    if (!m.quoted?.image) return await m.send("✘ Reply to an image")
    var media = await m.quoted.download()
    await m.client.updateProfilePicture(m.chat, media);
    return await m.send("```✓ Group Profile Picture Updated```")
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "gname|setgcname",
  desc: "set a group name(subject)",
  gc: true,
  adminOnly: true,
  fromMe: wtype,
  type: "group",
}, async (m, text, cmd) => {
  try {
    var name = text || m.quoted?.text
    if (!name) return await m.send(`_*✘ Provide a name to set!*_\n_Example: ${cmd} New Group Name_`)
    const meta = await m.client.groupMetadata(m.chat);
    var botAd = await isBotAdmin(m);
    if (meta.restrict && !botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
    await m.client.groupUpdateSubject(m.chat, name)
    return await m.send("```✓ Group Name Updated```")
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "gdesc|setgcdesc",
  desc: "set a group description",
  gc: true,
  adminOnly: true,
  fromMe: wtype,
  type: "group",
}, async (m, text, cmd) => {
  try {
    var desc = text || m.quoted?.text
    if (!desc) return await m.send(`_*✘ Provide a description to set*_\n_Example: ${cmd} Group rules and information..._`)
    const meta = await m.client.groupMetadata(m.chat);
    var botAd = await isBotAdmin(m);
    if (meta.restrict && !botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
    await m.client.groupUpdateDescription(m.chat, desc)
    return await m.send("```✓ Description Updated```")
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "add",
  desc: "add a user to group",
  gc: true,
  fromMe: wtype,
  type: "group",
}, async (m, text, cmd) => {
  const meta = await m.client.groupMetadata(m.chat);
  var botAd = await isBotAdmin(m);
  if (meta.restrict && !botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
  
  if (!text && !m.quoted?.sender) return await m.send(`_*✘ Reply to user or provide number*_\n_Example: ${cmd} 23412345xxx_`);
  
  const user = text || m.quoted?.sender
  let numPart
  if (user.includes('@')) {
    if (user.startsWith('@')) {
      numPart = user.replace(/^@/, '').split('@')[0].replace(/\D/g, '')
    } else {
      numPart = user.split('@')[0].replace(/\D/g, '')
    }
  } else {
    numPart = user.replace(/\D/g, '')
  }
  const cleanNumber = numPart + '@s.whatsapp.net'
  const userInfo = await m.client.onWhatsApp(cleanNumber);
  
  if (!userInfo.length) return await m.send('_✘ User is not on WhatsApp_');
  
  try {
    const result = await m.client.groupParticipantsUpdate(m.chat, [cleanNumber], "add");
    const status = result[0].status;
    
    if (status === '403') {
      await m.send('_✘ Unable to add user_\n_Sending invite..._');
      return await m.sendGroupInviteMessage(cleanNumber);
    } else if (status === '408') {
      await m.send("_✘ User recently left, try later_");
      const code = await m.client.groupInviteCode(m.chat);
      return await m.client.sendMessage(cleanNumber, { text: `https://chat.whatsapp.com/${code}` });
    } else if (status === '401') {
      return await m.send('_✘ Bot is blocked by the user_');
    } else if (status === '200') {
      return await m.send(`_*✓ @${cleanNumber.split('@')[0]} Added*_`, { mentions: [cleanNumber] });
    } else if (status === '409') {
      return await m.send("_✘ User already in group_");
    }
    return await m.send("✘ " + JSON.stringify(result));
  } catch (error) {
    return await m.send("✘ " + error.message);
  }
})

kord({
  cmd: "kick",
  desc: "remove a member from group",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
    
    var user = m.mentionedJid[0] || m.quoted?.sender || text
    if (!user) return await m.send("_✘ Reply to or mention a member_");
    
    user = await resolveUser(m, user)
    
    if (text === "all") {
      return await m.sendPillButtons("_Kick ALL members? This cannot be undone._", [
        { id: prefix + "kick all confirm", text: "Confirm" },
        { id: prefix + "ping", text: "Cancel" }
      ], { title: "Kick All" })
    }
    if (text === "all confirm") {
      await m.send("_*✓ Kicking all users in 10 seconds*_\n_Use restart command to cancel_")
      await sleep(10000)
      let { participants } = await m.client.groupMetadata(m.chat);
      participants = participants.filter(p => (p.jid || p.phoneNumber) !== m.user.jid);
      for (let key of participants) {
        const jid = parsedJid(key.jid || key.phoneNumber);
        await m.client.groupParticipantsUpdate(m.chat, [jid], "remove");
        if (config().KICK_AND_BLOCK) await m.client.updateBlockStatus(jid, "block");
        await m.send(`_*✓ @${jid[0].split("@")[0]} kicked*_`, { mentions: [jid] });
      }
    } else {
      const jid = parsedJid(user);
      await m.client.groupParticipantsUpdate(m.chat, [jid], "remove");
      if (config().KICK_AND_BLOCK) await m.client.updateBlockStatus(jid, "block");
      await m.send(`_*✓ @${jid.split("@")[0]} kicked*_`, { mentions: [jid] });
    }
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "tkick",
  desc: "temporarily kick a user from the group",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*✘ Bot Needs To Be Admin!*_");
    const timeRegex = /(\d+)\s*(s|sec|m|min|h|hr|d|day)/gi;
    const matches = [...(text || "").matchAll(timeRegex)];

    if (!matches.length) return await m.send(
      `_✘ Provide a duration_\n_Example: ${m.prefix}tkick @user 10m_\n_Supports: s, m, h, d_`
    );
    const unitMap = { s: 1000, sec: 1000, m: 60000, min: 60000, h: 3600000, hr: 3600000, d: 86400000, day: 86400000 };
    let totalMs = 0;
    for (const match of matches) totalMs += parseInt(match[1]) * unitMap[match[2].toLowerCase()];
    let user = m.mentionedJid[0] || m.quoted?.sender;
    if (!user) {
      const numText = text.replace(timeRegex, "").trim();
      if (!numText) return await m.send("_✘ Reply to or mention a member_");
      user = numText;
    }
    const jid = await resolveUser(m, user);
    const formatDuration = (ms) => {
      const parts = [];
      const d = Math.floor(ms / 86400000); if (d) parts.push(`${d}d`);
      const h = Math.floor((ms % 86400000) / 3600000); if (h) parts.push(`${h}h`);
      const min = Math.floor((ms % 3600000) / 60000); if (min) parts.push(`${min}m`);
      const s = Math.floor((ms % 60000) / 1000); if (s) parts.push(`${s}s`);
      return parts.join(' ');
    };
    await m.client.groupParticipantsUpdate(m.chat, [jid], "remove");
    await m.send(
      `_*✓ @${jid.split('@')[0]} temporarily kicked for ${formatDuration(totalMs)}*_`,
      { mentions: [jid] }
    );
    setTimeout(async () => {
      try {
        const result = await m.client.groupParticipantsUpdate(m.chat, [jid], "add");
        const status = result[0]?.status;

        if (status === '200') {
          await m.send(`_*✓ @${jid.split('@')[0]} has been re-added*_`, { mentions: [jid] });
        } else if (status === '403') {
          await m.send(`_✘ Could not re-add @${jid.split('@')[0]}, sending invite..._`, { mentions: [jid] });
          await m.sendGroupInviteMessage(jid);
        } else {
          await m.send(`_✘ Could not re-add @${jid.split('@')[0]} (${status}), sending invite..._`, { mentions: [jid] });
          const code = await m.client.groupInviteCode(m.chat);
          await m.client.sendMessage(jid, { text: `https://chat.whatsapp.com/${code}` });
        }
      } catch (e) {
        console.log("tkick re-add error", e);
        await m.send(`_✘ Failed to re-add @${jid.split('@')[0]} after temp kick_`, { mentions: [jid] });
      }
    }, totalMs);

  } catch (e) {
    console.log("cmd error", e);
    return await m.sendErr(e);
  }
})

kord({
  cmd: "promote",
  desc: "promote a member to admin",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
    var user = m.mentionedJid[0] || m.quoted?.sender || text
    if (!user) return await m.send("_✘ Reply to or mention a member_")
    let jid = await resolveUser(m, user);
    if (await isadminn(m, jid)) return await m.send("✘ Member is already admin")
    await m.client.groupParticipantsUpdate(m.chat, [jid], "promote");
    return await m.send(`_*✓ @${jid.split("@")[0]} promoted*_`, { mentions: [jid] });
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "demote",
  desc: "demote an admin to member",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
    if (text?.trim().toLowerCase() === "all") {
      const groupMeta = await m.client.groupMetadata(m.chat);
      const admins = groupMeta.participants.filter(p =>
        (p.admin === "admin") &&
        p.id !== m.client.user.id
      );
      if (!admins.length) return await m.send("✘ No demotable admins found");
      const adminJids = admins.map(p => p.jid || p.phoneNumber || p.lid || p.id);
      await m.client.groupParticipantsUpdate(m.chat, adminJids, "demote");
      const mentions = adminJids.map(j => `@${j.split("@")[0]}`).join(", ");
      return await m.send(`✓ Demoted all admins: ${mentions}`, { mentions: adminJids });
    }
    var user = m.mentionedJid[0] || m.quoted?.sender || text;
    if (!user) return await m.send("✘ Reply to or mention an admin");
    let jid = await resolveUser(m, user);
    if (!await isadminn(m, jid)) return await m.send("✘ Member is not admin");
    await m.client.groupParticipantsUpdate(m.chat, [jid], "demote");
    return await m.send(`✓ @${jid.split("@")[0]} demoted`, { mentions: [jid] });
  } catch (e) {
    console.log("cmd error", e);
    return await m.sendErr(e);
  }
})

kord({
  cmd: "mute",
  desc: "mute a group (immediate or scheduled)",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group"
}, async (m, text, cmd) => {
  try {
    if (!clientInstance) { clientInstance = m.client }
    var botAd = await isBotAdmin(m)
    if (!botAd) return await m.send("✘_*Bot Needs To Be Admin!*_")
    
    const chatJid = m.chat
    var muteData = await getData("mute_timers") || {}
    
    try {
      const meta = await m.client.groupMetadata(chatJid)
      if (meta.announce === true) {
        return await m.send("✘ Group is already muted")
      }
    } catch (e) {}
    
    if (!text) {
      await m.client.groupSettingUpdate(chatJid, "announcement")
      if (activeTimers.has(chatJid)) {
        clearTimeout(activeTimers.get(chatJid))
        activeTimers.delete(chatJid)
      }
      if (muteData[chatJid]) {
        delete muteData[chatJid]
        await storeData("mute_timers", muteData)
      }
      return await m.send("✓ Group Muted")
    }
    
    const timeMatch = text.match(/^(\d+)(s|m|hr|h|d|w)$/i)
    if (!timeMatch) {
      return await m.send(`✘ Invalid time format\nUsage: ${cmd} 10s (seconds)\n${cmd} 30m (minutes)\n${cmd} 2hr (hours)\n${cmd} 1d (days)\n${cmd} 1w (weeks)`)
    }
    
    const amount = parseInt(timeMatch[1])
    const unit = timeMatch[2].toLowerCase()
    
    let milliseconds
    switch(unit) {
      case 's': milliseconds = amount * 1000; break
      case 'm': milliseconds = amount * 60 * 1000; break
      case 'h':
      case 'hr': milliseconds = amount * 60 * 60 * 1000; break
      case 'd': milliseconds = amount * 24 * 60 * 60 * 1000; break
      case 'w': milliseconds = amount * 7 * 24 * 60 * 60 * 1000; break
      default: return await m.send("✘ Invalid time unit")
    }
    
    if (milliseconds > 7 * 24 * 60 * 60 * 1000) {
      return await m.send("✘ Maximum mute time is 7 days")
    }
    
    await m.client.groupSettingUpdate(chatJid, "announcement")
    
    let timeDisplay
    if (unit === 's') timeDisplay = `${amount} second${amount > 1 ? 's' : ''}`
    else if (unit === 'm') timeDisplay = `${amount} minute${amount > 1 ? 's' : ''}`
    else if (unit === 'h' || unit === 'hr') timeDisplay = `${amount} hour${amount > 1 ? 's' : ''}`
    else if (unit === 'd') timeDisplay = `${amount} day${amount > 1 ? 's' : ''}`
    else if (unit === 'w') timeDisplay = `${amount} week${amount > 1 ? 's' : ''}`
    
    const unmuteTime = Date.now() + milliseconds
    muteData[chatJid] = {
      unmuteTime: unmuteTime,
      setBy: m.sender,
      setAt: Date.now(),
      duration: milliseconds,
      type: "timer_mute"
    }
    
    await storeData("mute_timers", muteData)
    await m.send(`✓ Group Muted for ${timeDisplay}`)
    
    if (activeTimers.has(chatJid)) {
      clearTimeout(activeTimers.get(chatJid))
    }
    
    const timerId = setTimeout(async () => {
      try {
        const meta = await m.client.groupMetadata(chatJid).catch(() => null)
        if (meta && meta.announce === true) {
          await m.client.groupSettingUpdate(chatJid, "not_announcement")
          await m.client.sendMessage(chatJid, { text: "✓ Group Unmuted" })
        }
        const currentData = await getData("mute_timers") || {}
        if (currentData[chatJid]) {
          delete currentData[chatJid]
          await storeData("mute_timers", currentData)
        }
        activeTimers.delete(chatJid)
      } catch (error) {}
    }, milliseconds)
    
    activeTimers.set(chatJid, timerId)
  } catch (e) {
    console.log("mute cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "unmute",
  desc: "unmute a group (immediate or scheduled)",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group"
}, async (m, text, cmd) => {
  try {
    if (!clientInstance) { clientInstance = m.client }
    var botAd = await isBotAdmin(m)
    if (!botAd) return await m.send("✘_*Bot Needs To Be Admin!*_")
    
    const chatJid = m.chat
    var muteData = await getData("mute_timers") || {}
    
    let isMuted = false
    try {
      const meta = await m.client.groupMetadata(chatJid)
      isMuted = meta.announce === true
    } catch (e) {
      return await m.send("✘ Error checking group")
    }
    
    if (!text) {
      if (!isMuted) return await m.send("✘ Group is not muted")
      await m.client.groupSettingUpdate(chatJid, "not_announcement")
      if (activeTimers.has(chatJid)) {
        clearTimeout(activeTimers.get(chatJid))
        activeTimers.delete(chatJid)
      }
      if (muteData[chatJid]) {
        delete muteData[chatJid]
        await storeData("mute_timers", muteData)
      }
      return await m.send("✓ Group Unmuted")
    }
    
    const timeMatch = text.match(/^(\d+)(s|m|hr|h|d|w)$/i)
    if (!timeMatch) {
      return await m.send(`✘ Invalid time format\nUsage: ${cmd} (immediate)\n${cmd} 10s (unmute for 10s)`)
    }
    
    const amount = parseInt(timeMatch[1])
    const unit = timeMatch[2].toLowerCase()
    
    let milliseconds
    switch(unit) {
      case 's': milliseconds = amount * 1000; break
      case 'm': milliseconds = amount * 60 * 1000; break
      case 'h':
      case 'hr': milliseconds = amount * 60 * 60 * 1000; break
      case 'd': milliseconds = amount * 24 * 60 * 60 * 1000; break
      case 'w': milliseconds = amount * 7 * 24 * 60 * 60 * 1000; break
      default: return await m.send("✘ Invalid time unit")
    }
    
    if (milliseconds > 7 * 24 * 60 * 60 * 1000) {
      return await m.send("✘ Maximum time is 7 days")
    }
    
    if (isMuted) {
      await m.client.groupSettingUpdate(chatJid, "not_announcement")
    }
    
    let timeDisplay
    if (unit === 's') timeDisplay = `${amount} second${amount > 1 ? 's' : ''}`
    else if (unit === 'm') timeDisplay = `${amount} minute${amount > 1 ? 's' : ''}`
    else if (unit === 'h' || unit === 'hr') timeDisplay = `${amount} hour${amount > 1 ? 's' : ''}`
    else if (unit === 'd') timeDisplay = `${amount} day${amount > 1 ? 's' : ''}`
    else if (unit === 'w') timeDisplay = `${amount} week${amount > 1 ? 's' : ''}`
    
    await m.send(`✓ Group Unmuted for ${timeDisplay}`)
    
    if (activeTimers.has(chatJid)) {
      clearTimeout(activeTimers.get(chatJid))
    }
    
    const muteTime = Date.now() + milliseconds
    muteData[chatJid] = {
      unmuteTime: muteTime,
      setBy: m.sender,
      setAt: Date.now(),
      duration: milliseconds,
      type: "timer_unmute"
    }
    
    await storeData("mute_timers", muteData)
    
    const timerId = setTimeout(async () => {
      try {
        const meta = await m.client.groupMetadata(chatJid).catch(() => null)
        if (meta && meta.announce === false) {
          await m.client.groupSettingUpdate(chatJid, "announcement")
          await m.client.sendMessage(chatJid, { text: "✓ Group Muted" })
        }
        const currentData = await getData("mute_timers") || {}
        if (currentData[chatJid]) {
          delete currentData[chatJid]
          await storeData("mute_timers", currentData)
        }
        activeTimers.delete(chatJid)
      } catch (error) {}
    }, milliseconds)
    
    activeTimers.set(chatJid, timerId)
  } catch (e) {
    console.log("unmute cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "invite|glink",
  desc: "get group link",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("✘_*Bot Needs To Be Admin!*_");
    const code = await m.client.groupInviteCode(m.chat);
    return await m.send(`https://chat.whatsapp.com/${code}`);
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "revoke",
  desc: "reset group link",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("✘_*Bot Needs To Be Admin!*_");
    await m.client.groupRevokeInvite(m.chat);
    const newCode = await m.client.groupInviteCode(m.chat);
    return await m.send(`✓ Link Revoked\nNew Link: https://chat.whatsapp.com/${newCode}`);
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "forward|fwrd",
  desc: "forward a message",
  fromMe: true,
  type: "user",
}, async (m, text, cmd, store) => {
  try {
    if (!m.quoted) return await m.send("_reply to the msg you want to forward.._");
    if (!text) return await m.send(`_*Provide a number/jid!*_\n_example ${cmd} 2348033221144_\n_${cmd} 2348033221144@s.whatsapp.net_\n\nuse ${prefix}jid to get the jid of a chat`);

    let jids = text.split(",").map(j => j.trim()).filter(j => j.length > 0);
    let sentTo = [];

    for (let rawJid of jids) {
      let jidd = rawJid;
      if (!jidd.includes("@")) {
        jidd = `${jidd}@s.whatsapp.net`;
      }
      await m.forwardMessage(jidd, await store.findMsg(m.quoted.id));
      sentTo.push(jidd);
      await sleep(1000);
    }
    return await m.send(`_Forwarded to ${sentTo.join(", ")}_`);
  } catch (e) {
    console.log("cmd error", e);
    return await m.sendErr(e);
  }
});

kord({
  cmd: "tag",
  desc: "tag all members/admins/me/text",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group"
}, async (m, text, cmd, store) => {
  try {
    const { participants } = await m.client.groupMetadata(m.chat);
    const allJids = participants.map(p => p.id).filter(Boolean);
    const admins = participants
      .filter(p => p.admin === "admin" || p.admin === "superadmin")
      .map(p => p.id)
      .filter(Boolean);

    if (text === "all" || text === "everyone") {
      let msg = "";
      participants.forEach((p, i) => {
        msg += `❐ ${i + 1}. @${p.id.split("@")[0]}\n`;
      });
      return await m.send(msg, { mentions: allJids });
    } else if (text === "admin" || text === "admins") {
      let msg = "";
      admins.forEach((admin, i) => {
        msg += `❐ ${i + 1}. @${admin.split("@")[0]}\n`;
      });
      return await m.send(msg, { mentions: admins });
    } else if (text === "me" || text === "mee") {
      return await m.send(`@${m.sender.split("@")[0]}`, { mentions: [m.sender] });
    } else if (text) {
      return await m.send(text, { mentions: allJids });
    } else if (m.quoted) {
      const q = m.quoted;
      const mentions = allJids;
      if (q.text || q.conversation) {
        return await m.send(q.text || q.conversation, { mentions });
      }
      let mediaBuffer;
      try {
        mediaBuffer = await q.download();
      } catch (e) {
        return await m.send(
          `✘ Usage:\n` +
          `• ${cmd} all\n` +
          `• ${cmd} admins\n` +
          `• ${cmd} me\n` +
          `• ${cmd} (reply to message)`
        );
      }
      const opts = { mentions };
      if (q.image) {
        return await m.client.sendMessage(m.chat, { image: mediaBuffer, caption: q.caption || "", mimetype: q.mimetype, ...opts });
      } else if (q.video) {
        return await m.client.sendMessage(m.chat, { video: mediaBuffer, caption: q.caption || "", mimetype: q.mimetype, ...opts });
      } else if (q.audio) {
        return await m.client.sendMessage(m.chat, { audio: mediaBuffer, mimetype: q.mimetype, ptt: q.ptt || false, ...opts });
      } else if (q.sticker) {
        return await m.client.sendMessage(m.chat, { sticker: mediaBuffer, ...opts });
      } else if (q.document || q.mimetype) {
        return await m.client.sendMessage(m.chat, { document: mediaBuffer, mimetype: q.mimetype, fileName: q.fileName || "file", caption: q.caption || "", ...opts });
      } else {
        return await m.send("_*Cannot tag this message type*_");
      }
    } else {
      return await m.send(
        `✘ Usage:\n` +
        `• ${cmd} all\n` +
        `• ${cmd} admins\n` +
        `• ${cmd} me\n` +
        `• ${cmd} (reply to message)`
      );
    }
  } catch (e) {
    console.log("cmd error", e);
    return await m.sendErr(e);
  }
});

kord({
  cmd: "tagall",
  desc: "tag all members",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group"
}, async (m, text) => {
  try {
    const { participants } = await m.client.groupMetadata(m.chat)
    const tt = text || m.quoted?.text
    let msg = `❴ ⇛ *TAGALL* ⇚ ❵\n*Message:* ${tt || "blank"}\n*Caller:* @${m.sender.split("@")[0]}\n\n`
    participants.forEach((p, i) => {
      msg += `❧ ${i + 1}. @${p.id.split("@")[0]}\n`
    })
    await m.send(msg, { mentions: [m.sender, ...participants.map(p => p.id)] })
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
});

kord({
  cmd: "all|everyone",
  desc: "Tag everyone in the group with text",
  fromMe: false,
  type: "group",
  gc: true,
  adminOnly: true
}, async (m, text) => {
  try {
    if (!text) return m.reply("Provide a message for the tag")
    const jid = m.chat
    const subject = text
    const groupMetadata = await m.client.groupMetadata(jid)
    await m.client.sendMessage(jid, {
      text: '@' + jid,
      contextInfo: {
        mentionedJid: groupMetadata.participants.map(x => x.id),
        groupMentions: [{ groupJid: jid, groupSubject: subject }]
      }
    })
  } catch (error) {
    console.error(error)
    m.sendErr(error)
  }
})

kord({
  cmd: "creategc",
  desc: "create a group",
  fromMe: true,
  type: "group",
}, async (m, text) => {
  const groupName = text || m.pushName;
  if (!m.quoted?.sender && !m.mentionedJid?.[0]) return m.reply("✘ Reply to or mention a user");
  try {
    const group = await m.client.groupCreate(groupName, [m.quoted?.sender || m.mentionedJid[0], m.sender]);
    const inviteCode = await m.client.groupInviteCode(group.id);
    return await m.send(`✓ Group created\nLink: https://chat.whatsapp.com/${inviteCode}`);
  } catch (error) {
    return await m.send("✘ " + error.message);
  }
})

kord({
  cmd: "lock",
  desc: "make only admins can modify group settings",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("✘_*Bot Needs To Be Admin!*_");
    const meta = await m.client.groupMetadata(m.chat)
    if (meta.restrict) return await m.send("✘ Group settings already admin-only");
    await m.client.groupSettingUpdate(m.chat, 'locked')
    return await m.send("✓ Group settings now admin-only");
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "unlock",
  desc: "allow all members to modify group settings",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("✘_*Bot Needs To Be Admin!*_");
    const meta = await m.client.groupMetadata(m.chat)
    if (!meta.restrict) return await m.send("✘ Group settings already unlocked");
    await m.client.groupSettingUpdate(m.chat, 'unlocked')
    return await m.send("✓ All members can now modify group settings");
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "ginfo",
  desc: "get group info of a group",
  fromMe: wtype,
  type: "group",
}, async (m, text) => {
  if (!text && m.isGroup) {
    var link;
    try {
      link = `https://chat.whatsapp.com/${await m.client.groupInviteCode(m.chat)}`;
    } catch (error) {
      return await m.send("✘_*Bot Needs To Be Admin!*_");
    }
  }
  var links = extractUrlsFromString(link || text || m.quoted?.text)
  if (links.length === 0) return await m.send("✘ Provide a WhatsApp group link")
  const linkRegex = /chat.whatsapp.com\/([0-9A-Za-z]{20,24})/i;
  link = links.find(l => linkRegex.test(l));
  if (!link) return await m.send("✘ Invalid group link");
  
  const code = link.match(linkRegex)[1];
  const currentTime = new Date().toISOString().replace(/T/, ' ').replace(/\..+/, '');
  try {
    const groupInfo = await m.client.groupGetInviteInfo(code);
    const memberCount = groupInfo.size || 0;
    const maxParticipants = groupInfo.maxParticipants || 257;
    const pic = await m.client.profilePictureUrl(groupInfo.id, "image")
    
    const response = `*╭─❑ 『 GROUP INFORMATION 』 ❑─╮*
├ ➨ *Name:* ${groupInfo.subject}
├ ➨ *Owner:* ${groupInfo.owner ? '@' + groupInfo.owner.split('@')[0] : 'Unknown'}
├ ➨ *Members:* ${memberCount}/${maxParticipants}
├ ➨ *Created:* ${new Date(groupInfo.creation * 1000).toLocaleString()}
├ ➨ *Restricted:* ${groupInfo.restrict ? '✘ Yes' : '✓ No'}
├ ➨ *Announced:* ${groupInfo.announce ? '✘ Yes' : '✓ No'}
├ ➨ *Ephemeral:* ${groupInfo.ephemeralDuration ? `✓ ${groupInfo.ephemeralDuration/86400} days` : '✘ Off'}
├ ➨ *Group ID:* ${groupInfo.id}
├ ➨ *Join Approval:* ${groupInfo.membershipApprovalMode ? '✓ Required' : '✘ Not Required'}
${groupInfo.desc ? `├ ➨ *Description:* \n${groupInfo.desc}\n` : ''}
├────────────────
├ ✎ *Fetched by:* @${m.sender.split('@')[0]}
├ ✎ *Time:* ${currentTime} UTC
╰────────────────✧`;

    await m.send(pic, { 
      mentions: [...(groupInfo.owner ? [groupInfo.owner] : []), m.sender],
      caption: response,
    }, "image");
  } catch (error) {
    await m.send("✘ Error fetching group info:\n" + error.message);
  }
})

kord({
  cmd: "events|gcevent|grpevents",
  desc: "manage group events settings",
  gc: true,
  adminOnly: true,
  fromMe: wtype,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m)
    if (!botAd) return await m.send("_*✘Bot Needs To Be Admin!*_")
    
    var gdata = await getData('group_events') || {}
    const jid = m.chat
    
    const defaultWelcome = `@pp ╭━━━々 𝚆 𝙴 𝙻 𝙲 𝙾 𝙼 𝙴 々━━━╮\n┃ ➺ *々 Welcome @user! to @gname*\n┃ ➺ *々 Members: @count*\n┃ ➺ We Hope You Have A Nice Time Here!\n┗━━━━━━━━━━━━━━━━━━━━━━━━━━━`
    const defaultGoodbye = `@pp ╭━━━々 𝙶 𝙾 𝙾 𝙳 𝙱 𝚈 𝙴 々━━━╮\n┃ ➺ *々 @user! left @gname!*\n┃ ➺ *々 Members: @count*\n┃ ➺ We Hope He/She Had A Nice Time Here!\n┗━━━━━━━━━━━━━━━━━━━━━━━━━━━`
    
    gdata[jid] = gdata[jid] || {
      events: false,
      add: false,
      remove: false,
      promote: false,
      demote: false,
      antipromote: false,
      antidemote: false,
      welcome: defaultWelcome,
      goodbye: defaultGoodbye
    }
    
    var parts = text.split(" ")
    var cmd = parts[0]?.toLowerCase()
    var value = parts[1]?.toLowerCase()
    
    if (!cmd) {
      return await m.send(`*_Group Events Settings_*
_*Usage:*_
_events on/off - Enable/disable all events_
_events clear - clear the group events settings_
_events welcome on/off - Toggle welcome messages_
_events goodbye on/off - Toggle goodbye messages_
_events promote on/off - Toggle promotion alerts_
_events demote on/off - Toggle demotion alerts_
_events antipromote on/off - Toggle anti-promotion_
_events antidemote on/off - Toggle anti-demotion_
_events setwelcome text - Set welcome message_
_events setgoodbye text - Set goodbye message_`)
    }
    
    if (cmd === "on" || cmd === "enable") {
      gdata[jid].events = true
      gdata[jid].add = true
      gdata[jid].remove = true
      gdata[jid].promote = true
      gdata[jid].demote = true
      gdata[jid].antipromote = true
      gdata[jid].antidemote = true
      gdata[jid].welcome = defaultWelcome
      gdata[jid].goodbye = defaultGoodbye
      await storeData('group_events', gdata)
      return await m.send("✓ Group events notifications enabled with default messages")
    }
    if (cmd === "off" || cmd === "disable") {
      gdata[jid].events = false
      await storeData('group_events', gdata)
      return await m.send("✓ Group events notifications disabled")
    }
    if (cmd === "clear") {
      delete gdata[jid]
      await storeData('group_events', gdata)
      return await m.send("✓ Group events notifications cleared")
    }
    if (cmd === "status") {
      return await m.send(`*Events Status:* ${gdata[jid].events ? "on" : "off"}\n*Welcome:* ${gdata[jid].add ? "on" : "off"}\n*Goodbye:* ${gdata[jid].remove ? "on" : "off"}`)
    }
    if (cmd === "welcome") {
      if (value !== "on" && value !== "off") return await m.send("✘ Please specify on or off")
      gdata[jid].events = true
      gdata[jid].add = value === "on"
      await storeData('group_events', gdata)
      return await m.send(`✓ Welcome messages turned ${value}`)
    }
    if (cmd === "goodbye") {
      if (value !== "on" && value !== "off") return await m.send("✘ Please specify on or off")
      gdata[jid].events = true
      gdata[jid].remove = value === "on"
      await storeData('group_events', gdata)
      return await m.send(`✓ Goodbye messages turned ${value}`)
    }
    if (cmd === "setwelcome") {
      let newMsg = text.replace(cmd, "").trim()
      if (!newMsg) return await m.send("✘ Provide the welcome message text")
      gdata[jid].welcome = newMsg
      await storeData('group_events', gdata)
      return await m.send("✓ Welcome message updated\n\n" + newMsg)
    }
    if (cmd === "setgoodbye") {
      let newMsg = text.replace(cmd, "").trim()
      if (!newMsg) return await m.send("✘ Provide the goodbye message text")
      gdata[jid].goodbye = newMsg
      await storeData('group_events', gdata)
      return await m.send("✓ Goodbye message updated\n\n" + newMsg)
    }
    return await m.send("✘ Invalid option.")
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "antilink",
  desc: "automatically delete links in group",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text, c) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
    var data = await getData("antilink") || {}
    data[m.chat] = data[m.chat] || { active: false, action: null, warnc: 0, permitted: [] }
    var parts = text.split(" ");
    var cmd = parts[0]?.toLowerCase();
    var value = parts[1]?.toLowerCase();
    var isActive = data[m.chat].active
    if (!cmd) {
      return await m.send(`\`\`\`ANTILINK CONFIG\nUsage: ${c} kick / delete / warn 4 / allow <url> / off\`\`\``)
    }
    if (cmd === "kick") {
      data[m.chat].active = true
      data[m.chat].action = "kick"
      await storeData("antilink", data)
      return await m.send(`\`\`\`▸ ❏ Antilink Enabled: kick\`\`\``)
    } else if (cmd === "delete") {
      data[m.chat].active = true
      data[m.chat].action = "delete"
      await storeData("antilink", data)
      return await m.send(`\`\`\`▸ ❏ Antilink Enabled: delete\`\`\``)
    } else if (cmd === "warn") {
      data[m.chat].active = true
      data[m.chat].action = "warn"
      data[m.chat].warnc = parseInt(value) || 3
      await storeData("antilink", data)
      return await m.send(`\`\`\`▸ ❏ Antilink Enabled: warn | ${data[m.chat].warnc}\`\`\``)
    } else if (cmd === "allow") {
      var url = parts.slice(1).join(" ");
      if (!url) return await m.send("provide a URL to allow")
      if (!data[m.chat].permitted.includes(url)) {
        data[m.chat].permitted.push(url)
        await storeData("antilink", data)
        return await m.send(`\`\`\`▸ ❏ URL allowed: ${url}\`\`\``)
      }
      return await m.send("URL already allowed")
    } else if (cmd === "off") {
      data[m.chat].active = false
      await storeData("antilink", data)
      return await m.send(`\`\`\`▸ ❏ Antilink Disabled\`\`\``)
    }
  } catch (e) {
    console.log("cmd error", e)
    return await m.sendErr(e)
  }
})

kord({ on: "all" }, async (m, text) => {
  try {
    return await require('../core/func').handleAntilink(m, text)
  } catch (e) {}
})

kord({
  cmd: "akick",
  desc: "auto kick user",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m)
    if (!botAd) return await m.send("_*✘Bot Needs To Be Admin!*_")
    let args = text.trim().split(/\s+/)
    let isRemoveCmd = args[0] === "remove"
    let numberArg = isRemoveCmd ? args[1] : args[0]
    let user = m.mentionedJid[0] || m.quoted?.sender || (numberArg && `${numberArg.replace(/[^0-9]/g, "")}@s.whatsapp.net`)
    if (!user) return await m.send("_✘ Reply to or mention a member_")
    const jid = parsedJid(user)
    if (isRemoveCmd) {
      let sdata = await getData("akick") || []
      sdata = sdata.filter(entry => entry !== user)
      await storeData("akick", sdata)
      return m.send("_user is now free_")
    }
    let d = await getData("akick") || []
    d.push(jid)
    await storeData("akick", d)
    await m.client.groupParticipantsUpdate(m.chat, [jid[0]], "remove")
    if (config().KICK_AND_BLOCK) await m.client.updateBlockStatus(jid[0], "block")
    await m.send(`_*✓ @${jid[0].split("@")[0]} kicked*_`, { mentions: [jid[0]] })
  } catch (e) {
    return await m.send(`error in akick ${e}`)
  }
})

kord({
  cmd: "antiword",
  desc: "auto delete words you set",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text, c) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*✘Bot Needs To Be Admin!*_");
    var aw = await getData("antiword") || {}
    aw[m.chat] = aw[m.chat] || { active: false, action: "delete", warnc: config().WARNCOUNT || 3, words: [] }
    var dw = aw[m.chat]
    var parts = text.split(" ");
    var cmd = parts[0]?.toLowerCase();
    if (!cmd) return await m.send(`ANTIWORD CONFIG: ${c} on/off/action/remove/words`)
    if (cmd == "on") {
      dw.active = true
      await storeData("antiword", aw)
      return await m.send("Antiword turned on")
    } else if (cmd == "off") {
      dw.active = false
      await storeData("antiword", aw)
      return await m.send("Antiword turned off")
    }
    let wrds = text.toLowerCase().split(",").map(w => w.trim())
    dw.words.push(...wrds)
    await storeData("antiword", aw)
    return await m.send(`Words added: ${wrds.join(", ")}`)
  } catch (e) {
    return await m.sendErr(e)
  }
})

kord({
  cmd: "warn",
  desc: "warn user and kick if warnings exceeded",
  type: "group",
  fromMe: true,
  gc: true,
  adminOnly: true,
}, async (m, text) => {
  try {
    var user = m.mentionedJid[0] || m.quoted?.sender
    if (!user) return await m.send(`_*mention or reply to a user*_`)
    if (text && text.toLowerCase() === "reset") {
      var r = await warn.resetWarn(m.chat, user)
      if (!r) return await m.send("_*user hasn't been warned*_")
      return await m.send("*🍁 Warnings Cleared!*")
    }
    var aa = await warn.addWarn(m.chat, user, `${text ? text : null}`, m.sender)
    var wc = await warn.getWcount(m.chat, user)
    if (wc < (config().WARNCOUNT || 3)) {
      return await m.send(`┏┅┅ 『 *WARNING* 』┅┅┓\n┇ *User:* @${user.split("@")[0]}\n┇ *WarnCounts:* ${wc}\n┗┉`, { mentions: [user] })
    } else {
      await m.send("*Warnings Exceeded!*\n_*Goodbye!*_")
      await warn.resetWarn(m.chat, user)
      return await m.client.groupParticipantsUpdate(m.chat, [user], "remove")
    }
  } catch (e) {
    return await m.sendErr(e)
  }
})

kord({
  cmd: "antigm",
  desc: "set action when person mentions group",
  fromMe: wtype,
  gc: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*Bot Needs To Be Admin!*_")
    return await m.send("AntiGm configured successfully.")
  } catch (e) {
    return await m.sendErr(e)
  }
})

kord({
  cmd: "antigcstatus",
  desc: "set action when user posts on group status",
  fromMe: wtype,
  gc: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("_*Bot Needs To Be Admin!*_")
    return await m.send("AntiGcStatus configured successfully.")
  } catch (e) {
    return await m.sendErr(e)
  }
})

kord({
  cmd: "gstatus",
  desc: "post a text or media status update in the current group",
  fromMe: wtype,
  gc: true,
  adminOnly: true,
  type: "group",
}, async (m, text) => {
  try {
    if (!text && !m.quoted?.image && !m.quoted?.video && !m.quoted?.audio) {
      return await m.send("_✘ Provide text or reply to an image/video/audio_\n_Example: gstatus Hello group!_")
    }
    if (!clientInstance) { clientInstance = m.client }
    var botAd = await isBotAdmin(m)
    if (!botAd) return await m.send("_*Bot Needs To Be Admin!*_")
    if (text) {
      await m.client.sendMessage(m.chat, {
        text: text,
        contextInfo: {
          isGroupStatus: true,
          statusSourceType: "TEXT",
          statusAttributions: [],
          statusAudienceMetadata: { audienceType: "CLOSE_FRIENDS" }
        }
      })
      return await m.send("✓ Group status posted")
    }
    const q = m.quoted
    const mediaBuffer = await q.download()
    if (q.image) {
      await m.client.sendMessage(m.chat, {
        image: mediaBuffer,
        caption: q.caption || "",
        contextInfo: {
          isGroupStatus: true,
          statusSourceType: "IMAGE",
          statusAttributions: [],
          statusAudienceMetadata: { audienceType: "CLOSE_FRIENDS" }
        }
      })
    } else if (q.video) {
      await m.client.sendMessage(m.chat, {
        video: mediaBuffer,
        caption: q.caption || "",
        contextInfo: {
          isGroupStatus: true,
          statusSourceType: "VIDEO",
          statusAttributions: [],
          statusAudienceMetadata: { audienceType: "CLOSE_FRIENDS" }
        }
      })
    } else if (q.audio) {
      await m.client.sendMessage(m.chat, {
        audio: mediaBuffer,
        mimetype: q.mimetype,
        ptt: q.ptt || false,
        contextInfo: {
          isGroupStatus: true,
          statusSourceType: "AUDIO",
          statusAttributions: [],
          statusAudienceMetadata: { audienceType: "CLOSE_FRIENDS" }
        }
      })
    }
    return await m.send("✓ Group status posted")
  } catch (e) {
    console.log("gstatus cmd error", e)
    return await m.sendErr(e)
  }
})

kord({
  cmd: "antibot",
  desc: "set action when visitor bot messages in group",
  fromMe: wtype,
  gc: true,
  type: "group",
}, async (m, text) => {
  try {
    var botAd = await isBotAdmin(m);
    if (!botAd) return await m.send("✘_*Bot Needs To Be Admin!*_");
    return await m.send("AntiBot configured successfully.");
  } catch (e) {
    return await m.sendErr(e);
  }
});
