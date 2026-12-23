// plugins/EmmyFrosh/theme.js
// SHARED CHAT THEMES — ported from SILENT TECH's shared code into this bot's
// module.exports = [{ command, execute(m, {...}) }] plugin format.
// Original: https://whatsapp.com/channel/0029VbBy7DlGZNCnNNoB0Q12
//
// v2.1 robustness fixes (fixed require module mismatch & brittle anchors):
//  1. Dynamically resolves 'baileys' or '@whiskeysockets/baileys' depending
//     on what is installed in node_modules (preventing MODULE_NOT_FOUND).
//  2. Uses robust regex-based patching for getMediaType in messages-send.js
//     which works across all Baileys versions (regardless of albumMessage/etc.).
//  3. Restart guard in .theme-patch-state.json to prevent infinite restart loops.

let baileys;
for (const pkg of ['baileys', '@whiskeysockets/baileys']) {
    try {
        baileys = require(pkg);
        break;
    } catch { /* try next */ }
}
if (!baileys) throw new Error('Could not load baileys or @whiskeysockets/baileys package.');
const { proto, downloadMediaMessage, encryptedStream } = baileys;

const fs = require('node:fs').promises;
const fsSync = require('node:fs');
const path = require('node:path');

// ── PART 1: colour names -> #RRGGBBAA ─────────────────────────────────────
const _stNormHex = (h) => {
    const COLORS = {
        red: 'FF0000', green: '00FF00', blue: '0000FF', yellow: 'FFFF00',
        orange: 'FF8000', pink: 'FF69B4', purple: '800080', black: '000000',
        white: 'FFFFFF', brown: 'A52A2A', grey: '808080', gray: '808080',
        cyan: '00FFFF', lime: '00FF00', gold: 'FFD700', silver: 'C0C0C0',
        maroon: '800000', navy: '000080', teal: '008080', magenta: 'FF00FF',
        violet: '8A2BE2', indigo: '4B0082', peach: 'FFDAB9', sky: '87CEEB',
        mint: '98FF98', coral: 'FF7F50', lavender: 'E6E6FA', crimson: 'DC143C',
        turquoise: '40E0D0'
    };
    const name = String(h || '').trim().toLowerCase();
    if (COLORS[name]) return '#' + COLORS[name] + 'FF';
    const s = name.replace(/^#/, '').toUpperCase();
    if (/^[0-9A-F]{6}$/.test(s)) return '#' + s + 'FF';
    if (/^[0-9A-F]{8}$/.test(s)) return '#' + s;
    return null;
};

// ── PART 2: hand-write protobuf field 30 (tag 242) on ProtocolMessage ─────
function __stThemePatchProto(p) {
    const M = p && p.Message;
    if (!M || M.__stThemePatched) return;
    const PM = M.ProtocolMessage;
    if (PM) {
        if (PM.Type && PM.Type.CHAT_THEME_SETTING == null) {
            PM.Type.CHAT_THEME_SETTING = 34;
            PM.Type[34] = 'CHAT_THEME_SETTING';
        }
        if (typeof PM.encode === 'function') {
            const prevPMEncode = PM.encode;
            PM.encode = function (message, writer) {
                const cts = message && message.chatThemeSetting;
                if (cts && Object.prototype.hasOwnProperty.call(message, 'chatThemeSetting')) delete message.chatThemeSetting;
                const w = prevPMEncode.call(this, message, writer);
                if (cts) {
                    message.chatThemeSetting = cts;
                    const sub = w.uint32(242).fork();
                    if (cts.settingTimestampMs != null) sub.uint32(8).int64(cts.settingTimestampMs);
                    if (cts.clearTheme) sub.uint32(16).bool(true);
                    if (cts.colorSchemeId) sub.uint32(26).string(cts.colorSchemeId);
                    if (cts.solidColor) {
                        const sc = sub.uint32(90).fork();
                        if (cts.solidColor.backgroundLightArgb != null) sc.uint32(13).fixed32(cts.solidColor.backgroundLightArgb >>> 0);
                        if (cts.solidColor.backgroundDarkArgb != null) sc.uint32(21).fixed32(cts.solidColor.backgroundDarkArgb >>> 0);
                        if (cts.solidColor.isDoodleEnabled != null) sc.uint32(24).bool(!!cts.solidColor.isDoodleEnabled);
                        sc.ldelim();
                    }
                    if (cts.customImage) {
                        const ci = sub.uint32(106).fork();
                        if (cts.customImage.directPath) ci.uint32(10).string(cts.customImage.directPath);
                        if (cts.customImage.mediaKey) ci.uint32(18).bytes(cts.customImage.mediaKey);
                        if (cts.customImage.fileEncSha256) ci.uint32(26).bytes(cts.customImage.fileEncSha256);
                        if (cts.customImage.fileSha256) ci.uint32(34).bytes(cts.customImage.fileSha256);
                        if (cts.customImage.dimLevel != null) ci.uint32(45).float(cts.customImage.dimLevel);
                        ci.ldelim();
                    }
                    sub.ldelim();
                }
                return w;
            };
        }
        if (typeof PM.fromObject === 'function') {
            const prevPMFromObj = PM.fromObject;
            PM.fromObject = function (object) {
                const msg = prevPMFromObj.call(this, object);
                if (object && object.chatThemeSetting) msg.chatThemeSetting = object.chatThemeSetting;
                return msg;
            };
        }
    }
    M.__stThemePatched = true;
}
const __stThemeEnsurePatched = () => { try { __stThemePatchProto(proto); } catch { /* best effort */ } };

// ── PART 3: find + patch every Baileys messages-send.js copy ──────────────
function __stThemeSendFiles() {
    const out = new Set();
    const add = (mainFile) => {
        try {
            const f = path.join(path.dirname(mainFile), 'Socket', 'messages-send.js');
            if (fsSync.existsSync(f)) out.add(f);
        } catch { /* ignore */ }
    };
    for (const name of ['baileys', '@whiskeysockets/baileys']) {
        try { add(require.resolve(name)); } catch { /* ignore */ }
        try { add(require.resolve(name, { paths: [process.cwd(), __dirname] })); } catch { /* ignore */ }
    }
    for (const base of [process.cwd(), path.join(__dirname, '..', '..')]) {
        add(path.join(base, 'node_modules', 'baileys', 'lib', 'index.js'));
        add(path.join(base, 'node_modules', '@whiskeysockets', 'baileys', 'lib', 'index.js'));
    }
    return [...out];
}

function __stThemePatchOneFile(file) {
    let src = fsSync.readFileSync(file, 'utf8');
    if (src.includes("return 'chat_theme';") || src.includes('return "chat_theme";')) return 'present';
    
    // Use robust regex-based insertion for getMediaType across all Baileys formats
    const m = src.match(/(?:const|let|var)\s+getMediaType\s*=\s*(?:\(\s*([A-Za-z_$][\w$]*)\s*\)|([A-Za-z_$][\w$]*))\s*=>\s*\{|function\s+getMediaType\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*\{/);
    if (!m) return 'failed: getMediaType not found in ' + file;
    const param = m[1] || m[2] || m[3] || 'message';
    const branch = " if (" + param + ".protocolMessage && " + param + ".protocolMessage.type === 34) { return 'chat_theme'; }";
    src = src.slice(0, m.index + m[0].length) + branch + src.slice(m.index + m[0].length);

    fsSync.writeFileSync(file, src);
    if (!fsSync.readFileSync(file, 'utf8').includes("return 'chat_theme';")) return 'failed: write did not stick in ' + file;
    return 'patched';
}

function __stThemePatchServerFile() {
    try {
        const files = __stThemeSendFiles();
        if (!files.length) return 'failed: no Baileys messages-send.js found';
        const results = files.map((f) => { try { return __stThemePatchOneFile(f); } catch (e) { return 'failed: ' + (e && e.message ? e.message : String(e)); } });
        if (results.includes('patched')) return 'patched';
        if (results.every((r) => r === 'present')) return 'present';
        return results.find((r) => r.indexOf('failed') === 0) || 'present';
    } catch (e) { return 'failed: ' + (e && e.message ? e.message : String(e)); }
}
globalThis.__stThemeServerPatch = __stThemePatchServerFile();

// Restart-loop guard
const __stThemeStateFile = path.join(__dirname, '.theme-patch-state.json');
function __stThemeRestartCount() {
    try { return JSON.parse(fsSync.readFileSync(__stThemeStateFile, 'utf8')).restarts || 0; } catch { return 0; }
}
function __stThemeBumpRestart() {
    try { fsSync.writeFileSync(__stThemeStateFile, JSON.stringify({ restarts: __stThemeRestartCount() + 1, at: Date.now() })); } catch { /* ignore */ }
}
function __stThemeClearRestart() {
    try { fsSync.unlinkSync(__stThemeStateFile); } catch { /* ignore */ }
}
if (globalThis.__stThemeServerPatch === 'present') __stThemeClearRestart();

// ── PART 4: send ───────────────────────────────────────────────────────────
const __stThemeArgb = (name) => {
    const h = _stNormHex(name);
    if (!h) return null;
    return (0xFF000000 | parseInt(h.slice(1, 7), 16)) >>> 0;
};
const __stThemeRestartSoon = () => { setTimeout(() => { try { process.exit(0); } catch { /* ignore */ } }, 1500); };
const __stThemeNeedRestart = () =>
    globalThis.__stThemeServerPatch === 'patched' && __stThemeRestartCount() < 1;

const __stThemeSend = async (ednut, jid, setting, reply, cmdText) => {
    __stThemeEnsurePatched();
    const sp = globalThis.__stThemeServerPatch;
    if (sp === 'patched' && __stThemeRestartCount() < 1) {
        __stThemeBumpRestart();
        if (reply) await reply('Server patch installed — restarting the bot once to load it. Run ' + (cmdText || 'the command') + ' again in ~20 seconds.');
        __stThemeRestartSoon();
        return 'restart';
    }
    await ednut.relayMessage(jid, {
        protocolMessage: { type: 34, chatThemeSetting: Object.assign({ settingTimestampMs: Date.now() }, setting) }
    }, { additionalAttributes: { type: 'media' }, mediaTypeOverride: 'chat_theme' });
    if (typeof sp === 'string' && sp.indexOf('failed') === 0) return 'sent-unpatched';
    if (sp === 'patched') return 'sent-unpatched';
    return 'sent';
};
const __stThemeDoneReply = (r) => r === 'sent'
    ? '✔️ Successful'
    : '✔️ Sent — if the theme did not change, run .themecheck and send me the output.';

// ── PART 5: wallpaper upload key/path mapping ─────────────────────────────
function __stWallpaperFixMappings() {
    try {
        const hk = baileys.MEDIA_HKDF_KEY_MAPPING;
        const pm = baileys.MEDIA_PATH_MAP;
        if (hk && hk['chat-wallpaper-image'] == null) hk['chat-wallpaper-image'] = 'Chat Wallpaper';
        if (pm && pm['chat-wallpaper-image'] == null) pm['chat-wallpaper-image'] = '/mms/image';
    } catch { /* best effort */ }
}

// ── PART 6: commands ───────────────────────────────────────────────────────
const __stBubbles = {
    blue: 'Default-Blue@Minimal', tonal: 'Default-Blue@Tonal@Minimal', emerald: 'Emerald@Minimal',
    emeraldtonal: 'Emerald@Tonal@Minimal', pink: 'Pink@Minimal', red: 'Red@Minimal',
    royal: 'Royal-Blue@Minimal', purple: 'Tyrian-Purple@Minimal', green: 'WhatsApp-Green@Minimal'
};

const digits = (jid) => String(jid || '').split(':')[0].split('@')[0].replace(/\D/g, '');
const __stIdsOf = (p) => [p && p.id, p && p.jid, p && p.lid, p && p.phoneNumber].filter(Boolean).map(digits);

async function __stIsGroupAdmin(ednut, chat, m) {
    if (!String(chat).endsWith('@g.us')) return false;
    try {
        const md = await ednut.groupMetadata(chat);
        const senderIds = [m.senderAlt, m.sender, m.key?.participantAlt, m.key?.participant, m.key?.remoteJid]
            .filter(Boolean).map(digits);
        const p = (md.participants || []).find((x) => __stIdsOf(x).some((id) => senderIds.includes(id)));
        return !!(p && (p.admin === 'admin' || p.admin === 'superadmin' || p.admin === true));
    } catch { return false; }
}

async function __stThemeAllowed(ednut, chat, m, isOwner) {
    if (isOwner) return true;
    return __stIsGroupAdmin(ednut, chat, m);
}

module.exports = [
    {
        command: ['theme'],
        alias: ['chattheme', 'wallcolor'],
        category: 'owner',
        description: 'Shared chat background colour for everyone in this chat',
        async execute(m, { ednut, args = [], reply, isOwner }) {
            const chat = m.key?.remoteJid || m.chat;
            if (!(await __stThemeAllowed(ednut, chat, m, isOwner))) return reply('Only a group admin can use this command.');
            const sub = (args[0] || '').toLowerCase();
            if (!sub || sub === 'list' || sub === 'help') {
                return reply(
                    '📋 *ᴄʜᴀᴛ ᴛʜᴇᴍᴇ*\n\n' +
                    '▢ .ᴛʜᴇᴍᴇ <ᴄᴏʟᴏᴜʀ>\n' +
                    '▢ .ᴛʜᴇᴍᴇ ᴏꜰꜰ\n\n' +
                    'ʀᴇᴅ, ʙʟᴜᴇ, ɢʀᴇᴇɴ, ʏᴇʟʟᴏᴡ, ᴏʀᴀɴɢᴇ, ᴘɪɴᴋ, ᴘᴜʀᴘʟᴇ, ʙʟᴀᴄᴋ, ᴡʜɪᴛᴇ, ʙʀᴏᴡɴ, ɢʀᴇʏ, ᴄʏᴀɴ, ʟɪᴍᴇ, ɢᴏʟᴅ, ꜱɪʟᴠᴇʀ, ᴍᴀʀᴏᴏɴ, ɴᴀᴠʏ, ᴛᴇᴀʟ, ᴍᴀɢᴇɴᴛᴀ, ᴠɪᴏʟᴇᴛ, ɪɴᴅɪɢᴏ, ᴘᴇᴀᴄʜ, ꜱᴋʏ, ᴍɪɴᴛ, ᴄᴏʀᴀʟ, ʟᴀᴠᴇɴᴅᴇʀ, ᴄʀɪᴍꜱᴏɴ, ᴛᴜʀǫᴜᴏɪꜱᴇ, ᴏʀ ʜᴇx'
                );
            }
            if (sub === 'off' || sub === 'clear' || sub === 'default') {
                const r = await __stThemeSend(ednut, chat, { clearTheme: true }, reply, '.theme off');
                if (r === 'restart') return;
                return reply(r === 'sent' ? '✔️ Successfully cleared' : __stThemeDoneReply(r));
            }
            const argb = __stThemeArgb(sub);
            if (argb == null) return reply(`Unknown colour "${sub}". Use .theme list for the colour names.`);
            const r = await __stThemeSend(ednut, chat, { solidColor: { backgroundLightArgb: argb, backgroundDarkArgb: argb, isDoodleEnabled: false } }, reply, `.theme ${sub}`);
            if (r === 'restart') return;
            return reply(__stThemeDoneReply(r));
        }
    },
    {
        command: ['bubblecolor'],
        alias: ['chatbubble', 'bubblecolour'],
        category: 'owner',
        description: 'Shared chat bubble colour for everyone in this chat',
        async execute(m, { ednut, args = [], reply, isOwner }) {
            const chat = m.key?.remoteJid || m.chat;
            if (!(await __stThemeAllowed(ednut, chat, m, isOwner))) return reply('Only a group admin can use this command.');
            const sub = (args[0] || '').toLowerCase();
            if (!sub || sub === 'list' || sub === 'help') {
                return reply(
                    'BUBBLE COLOUR — chat bubble theme for everyone in this chat\n\n' +
                    '.bubblecolor <name> — set the bubble colour\n\n' +
                    Object.keys(__stBubbles).join(', ')
                );
            }
            const id = __stBubbles[sub];
            if (!id) return reply(`Unknown bubble "${sub}". Use .bubblecolor list for the names.`);
            const r = await __stThemeSend(ednut, chat, { colorSchemeId: id }, reply, `.bubblecolor ${sub}`);
            if (r === 'restart') return;
            return reply(__stThemeDoneReply(r));
        }
    },
    {
        command: ['wallpaper'],
        alias: ['wall', 'setwallpaper', 'chatwallpaper'],
        category: 'owner',
        description: 'Reply to an image (or give a URL) to set it as the shared chat wallpaper',
        async execute(m, { ednut, args = [], reply, isOwner }) {
            const chat = m.key?.remoteJid || m.chat;
            if (!(await __stThemeAllowed(ednut, chat, m, isOwner))) return reply('Only a group admin can use this command.');
            if (__stThemeNeedRestart()) {
                __stThemeBumpRestart();
                __stThemeRestartSoon();
                return reply('Server patch installed — restarting the bot once to load it. Run .wallpaper again in ~20 seconds.');
            }
            try {
                const ctx = m.message?.extendedTextMessage?.contextInfo
                    || m.message?.imageMessage?.contextInfo
                    || m.message?.videoMessage?.contextInfo;
                const qm = ctx?.quotedMessage;
                let media = null;
                if (qm?.imageMessage) {
                    const quoted = {
                        key: {
                            remoteJid: m.key.remoteJid,
                            id: ctx.stanzaId,
                            ...(ctx.participant ? { participant: ctx.participant } : {}),
                            ...(m.key.remoteJidAlt ? { remoteJidAlt: m.key.remoteJidAlt } : {})
                        },
                        message: qm
                    };
                    const buf = await downloadMediaMessage(quoted, 'buffer', {}, { logger: console });
                    if (!Buffer.isBuffer(buf) || buf.length === 0) return reply('Could not download that image. Try again.');
                    media = buf;
                } else if (args[0] && /^https?:\/\//i.test(args[0])) {
                    media = { url: args[0] };
                } else {
                    return reply(
                        'WALLPAPER — custom background image for everyone in this chat\n\n' +
                        'Reply to an image with .wallpaper, or send .wallpaper <image-url>\n\n' +
                        'The image becomes the chat background for everyone. .theme off removes it.'
                    );
                }
                __stWallpaperFixMappings();
                if (typeof encryptedStream !== 'function') return reply('Wallpaper failed: this Baileys version has no encryptedStream.');
                const enc = await encryptedStream(media, 'chat-wallpaper-image', { logger: ednut.logger });
                let directPath = null;
                try {
                    const up = await ednut.waUploadToServer(enc.encFilePath, { mediaType: 'chat-wallpaper-image', fileEncSha256B64: enc.fileEncSha256.toString('base64') });
                    directPath = up?.directPath;
                } finally {
                    await fs.unlink(enc.encFilePath).catch(() => {});
                }
                if (!directPath) return reply('Wallpaper upload failed — the server returned no directPath.');
                const r = await __stThemeSend(ednut, chat, {
                    customImage: { directPath, mediaKey: enc.mediaKey, fileEncSha256: enc.fileEncSha256, fileSha256: enc.fileSha256, dimLevel: 0 }
                }, reply, '.wallpaper');
                if (r === 'restart') return;
                return reply(__stThemeDoneReply(r));
            } catch (e) {
                return reply(`Wallpaper failed: ${e?.message || e}`);
            }
        }
    },
    {
        command: ['themecheck'],
        alias: ['themestatus', 'checktheme'],
        category: 'owner',
        description: 'Diagnostic: patch state, Baileys version, whether the bot is group admin',
        async execute(m, { ednut, reply, isOwner }) {
            const chat = m.key?.remoteJid || m.chat;
            if (!(await __stThemeAllowed(ednut, chat, m, isOwner))) return reply('Only a group admin can use this command.');
            try {
                globalThis.__stThemeServerPatch = __stThemePatchServerFile();
                const files = __stThemeSendFiles();
                let pkgVer = '?';
                try {
                    const main = require.resolve('baileys');
                    pkgVer = JSON.parse(fsSync.readFileSync(path.join(path.dirname(main), 'package.json'), 'utf8')).version || '?';
                } catch {
                    try {
                        const main = require.resolve('@whiskeysockets/baileys');
                        pkgVer = JSON.parse(fsSync.readFileSync(path.join(path.dirname(main), 'package.json'), 'utf8')).version || '?';
                    } catch { /* ignore */ }
                }
                const fileLines = files.map((f) => {
                    let branch = false;
                    try { branch = fsSync.readFileSync(f, 'utf8').includes("return 'chat_theme';"); } catch { /* ignore */ }
                    return '- ' + f + ' | branch: ' + branch;
                }).join('\n') || '- none found';
                let admin = '?';
                try {
                    const md = await ednut.groupMetadata(chat);
                    const meIds = [ednut.user?.id, ednut.user?.lid].filter(Boolean).map(digits);
                    const p = (md.participants || []).find((x) => __stIdsOf(x).some((id) => meIds.includes(id)));
                    admin = p ? String(!!p.admin) : 'bot not in group?';
                } catch { admin = 'n/a (not a group?)'; }
                let msg = `THEME CHECK\n\npatch state: ${globalThis.__stThemeServerPatch}\nBaileys: ${pkgVer}\nrestart attempts: ${__stThemeRestartCount()}\nbot is group admin: ${admin}\nfiles:\n${fileLines}`;
                if (globalThis.__stThemeServerPatch === 'patched' && __stThemeRestartCount() < 1) msg += '\n\nPatch was just applied — run .theme red now, the bot restarts once, then run it again.';
                if (globalThis.__stThemeServerPatch === 'patched' && __stThemeRestartCount() >= 1) msg += '\n\nPatch keeps getting wiped on restart (host reinstalls node_modules). Theme sends are attempted anyway; if it still does not apply, the host must keep node_modules between restarts.';
                return reply(msg);
            } catch (e) {
                return reply(`Theme check failed: ${e?.message || e}`);
            }
        }
    }
];
