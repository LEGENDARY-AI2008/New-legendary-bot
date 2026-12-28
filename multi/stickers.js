// LËGĒNDÃRY BØT — stickers.js
// .sticker      — image (direct or replied) -> webp sticker
// .toimg        — sticker (replied) -> png image
// .ttp          — text -> webp sticker
// .audiosticker — video (direct or replied) -> WhatsApp sound sticker (webp + ogg opus)

let cachedFfmpegPath = null;
function getOrInstallFfmpeg() {
  if (cachedFfmpegPath && require('fs').existsSync(cachedFfmpegPath)) return cachedFfmpegPath;
  try {
    const staticPath = require('ffmpeg-static');
    if (staticPath && require('fs').existsSync(staticPath)) {
      cachedFfmpegPath = staticPath;
      return staticPath;
    }
  } catch {}

  const { execSync } = require('child_process');
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' });
    cachedFfmpegPath = 'ffmpeg';
    return 'ffmpeg';
  } catch {}

  return 'ffmpeg';
}

const ffmpegPath = getOrInstallFfmpeg();

async function bufferFromMessage(node, type, downloadContent) {
  const stream = await downloadContent(node, type);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function escapeXml(s) {
  return String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

function wrapLines(text, maxChars) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars) {
      if (cur) lines.push(cur.trim());
      cur = w;
    } else {
      cur = (cur + ' ' + w).trim();
    }
  }
  if (cur) lines.push(cur.trim());
  return lines.length ? lines : [''];
}

// Standard WebP EXIF block carrying the WhatsApp sticker-pack JSON payload.
function buildExif(packName, author) {
  const json = {
    'sticker-pack-id': 'legendary-bot',
    'sticker-pack-name': packName,
    'sticker-pack-publisher': author,
    emojis: ['✨']
  };
  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00
  ]);
  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf-8');
  const exif = Buffer.concat([exifAttr, jsonBuffer]);
  exif.writeUIntLE(jsonBuffer.length, 14, 4);
  return exif;
}

// Adds pack/author branding to a webp sticker. Cosmetic only — if it fails for any reason,
// the plain webp still ships fine as a sticker.
async function brandSticker(webpBuffer) {
  try {
    const webpmux = require('node-webpmux');
    const img = new webpmux.Image();
    await img.load(webpBuffer);
    img.exif = buildExif('LËGĒNDÃRY LAB', 'LËGĒNDÃRY BØT');
    return await img.save(null);
  } catch (e) {
    return webpBuffer;
  }
}

const sticker = {
  cat: 'Sticker',
  desc: 'Image → sticker: send an image with .sticker as caption, or reply to one with .sticker',
  run: async ({ m, quoted, reply, downloadContent, sock }) => {
    const sharp = require('sharp');
    const node = m.message?.imageMessage || quoted?.message?.imageMessage;
    if (!node) return reply('Send an image with caption .sticker, or reply to an image with .sticker');
    try {
      const buffer = await bufferFromMessage(node, 'image', downloadContent);
      const webp = await sharp(buffer)
        .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 80 })
        .toBuffer();
      const branded = await brandSticker(webp);
      await sock.sendMessage(m.key.remoteJid, { sticker: branded }, { quoted: m });
    } catch (e) {
      await reply(`❌ Could not make that sticker: ${e.message}`);
    }
  }
};

const toimg = {
  cat: 'Sticker',
  desc: 'Sticker → image: reply to a sticker with .toimg',
  run: async ({ m, quoted, reply, downloadContent, sock }) => {
    const sharp = require('sharp');
    const node = m.message?.stickerMessage || quoted?.message?.stickerMessage;
    if (!node) return reply('Reply to a sticker with .toimg');
    try {
      const buffer = await bufferFromMessage(node, 'sticker', downloadContent);
      const png = await sharp(buffer).png().toBuffer();
      await sock.sendMessage(m.key.remoteJid, { image: png, caption: '📷' }, { quoted: m });
    } catch (e) {
      await reply(`❌ Could not convert that sticker: ${e.message}`);
    }
  }
};

const ttp = {
  cat: 'Sticker',
  desc: 'Text → sticker: .ttp Your text here',
  run: async ({ args, reply, m, sock }) => {
    const sharp = require('sharp');
    const text = args.join(' ').trim().slice(0, 120);
    if (!text) return reply('Give me text: .ttp Hello world');

    const lines = wrapLines(text, 14).slice(0, 6);
    const fontSize = lines.length > 3 ? 42 : 60;
    const lineHeight = fontSize * 1.2;
    const startY = 256 - ((lines.length - 1) * lineHeight) / 2 + fontSize / 3;
    const tspans = lines.map((line, i) => `<tspan x="256" y="${startY + i * lineHeight}">${escapeXml(line)}</tspan>`).join('');
    const svg = `<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg">
  <text text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="${fontSize}"
        fill="#ffffff" stroke="#000000" stroke-width="3" paint-order="stroke">${tspans}</text>
</svg>`;

    try {
      const webp = await sharp(Buffer.from(svg)).resize(512, 512).webp({ quality: 90 }).toBuffer();
      const branded = await brandSticker(webp);
      await sock.sendMessage(m.key.remoteJid, { sticker: branded }, { quoted: m });
    } catch (e) {
      await reply(`❌ Could not make that sticker: ${e.message}`);
    }
  }
};

const audiosticker = {
  cat: 'Sticker',
  desc: 'Video → audio sticker: send or reply to a video with .audiosticker',
  run: async ({ m, quoted, reply, downloadContent, sock }) => {
    const fs = require('fs');
    const path = require('path');
    const os = require('os');
    const crypto = require('crypto');
    const { execFile } = require('child_process');
    const util = require('util');
    const execFileAsync = util.promisify(execFile);

    const node = m.message?.videoMessage || quoted?.message?.videoMessage;
    if (!node) return reply('Send a video with caption .audiosticker, or reply to a video with .audiosticker');

    const tmpId = crypto.randomBytes(8).toString('hex');
    const inputPath = path.join(os.tmpdir(), `input_${tmpId}.mp4`);
    const webpPath = path.join(os.tmpdir(), `sticker_${tmpId}.webp`);
    const audioPath = path.join(os.tmpdir(), `audio_${tmpId}.ogg`);

    try {
      await reply('⏳ Processing audio sticker...');
      const buffer = await bufferFromMessage(node, 'video', downloadContent);
      fs.writeFileSync(inputPath, buffer);

      // Generate animated WebP sticker asynchronously
      await execFileAsync(ffmpegPath, [
        '-y', '-i', inputPath,
        '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
        '-loop', '0', '-an', '-vcodec', 'libwebp', '-lossless', '0', '-q:v', '70', '-preset', 'default',
        webpPath
      ], { timeout: 30000, maxBuffer: 10 * 1024 * 1024 });

      // Generate Ogg Opus audio track (optional if video has audio)
      let audioBuffer = null;
      try {
        await execFileAsync(ffmpegPath, [
          '-y', '-i', inputPath,
          '-vn', '-c:a', 'libopus', '-b:a', '32k', '-ac', '1', '-t', '30',
          audioPath
        ], { timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
        if (fs.existsSync(audioPath)) {
          const stats = fs.statSync(audioPath);
          if (stats.size > 0) audioBuffer = fs.readFileSync(audioPath);
        }
      } catch {}

      const webpBuffer = fs.readFileSync(webpPath);
      const branded = await brandSticker(webpBuffer);

      await sock.sendMessage(
        m.key.remoteJid,
        {
          sticker: branded,
          ...(audioBuffer ? { sound: audioBuffer } : {})
        },
        { quoted: m }
      );
    } catch (e) {
      await reply(`❌ Could not create audio sticker: ${e.message}`);
    } finally {
      try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch {}
      try { if (fs.existsSync(webpPath)) fs.unlinkSync(webpPath); } catch {}
      try { if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath); } catch {}
    }
  }
};

const tovv = {
  cat: 'Tools',
  desc: 'Convert image or video to View-Once: send or reply to media with .tovv',
  run: async ({ m, quoted, reply, downloadContent, sock, args }) => {
    const node = m.message?.imageMessage || m.message?.videoMessage || quoted?.message?.imageMessage || quoted?.message?.videoMessage;
    if (!node) return reply('❌ Reply to an image or video with .tovv');
    try {
      const type = (m.message?.imageMessage || quoted?.message?.imageMessage) ? 'image' : 'video';
      const buffer = await bufferFromMessage(node, type, downloadContent);
      const caption = args.join(' ') || node.caption || '';
      
      await sock.sendMessage(m.key.remoteJid, {
        [type]: buffer,
        caption,
        viewOnce: true
      }, { quoted: m });
    } catch (e) {
      await reply(`❌ Could not convert to view-once: ${e.message}`);
    }
  }
};
const toviewonce = tovv;

module.exports = { sticker, toimg, ttp, audiosticker, tovv, toviewonce };
