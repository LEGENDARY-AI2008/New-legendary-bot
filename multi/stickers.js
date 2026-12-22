// LËGĒNDÃRY BØT — stickers.js
// .sticker  — image (direct or replied) -> webp sticker
// .toimg    — sticker (replied) -> png image
// .ttp      — text -> webp sticker
//
// Needs "sharp" (image/webp conversion) and "node-webpmux" (pure JS, adds pack/author
// metadata so the sticker shows "LËGĒNDÃRY LAB" as its source). Neither needs ffmpeg.
// Animated stickers from video clips would need ffmpeg too — not covered here yet.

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

module.exports = { sticker, toimg, ttp };
