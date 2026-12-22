// LËGĒNDÃRY BØT — ai.js
// .ai <prompt> — same two-provider setup as the Telegram bot (Legendary AI):
// OpenRouter first, api.hcnsec.cn as a free fallback if OpenRouter fails or has no key set.
// Both are called as OpenAI-style /chat/completions endpoints.
//
// Env vars (all optional except noted):
//   OPENROUTER_API_KEY   — required for the primary provider to be tried at all
//   OPENROUTER_MODEL      — default: 'meta-llama/llama-3.1-8b-instruct:free'
//   HCNSEC_API_URL        — default: 'https://api.hcnsec.cn/v1/chat/completions'
//   HCNSEC_API_KEY         — only if your hcnsec relay needs one
//   HCNSEC_MODEL           — leave unset to let hcnsec auto-detect, matching the Telegram bot
//   AI_SYSTEM_PROMPT       — default: a short, generic assistant prompt
//
// If your actual OpenRouter model / hcnsec model differ from the defaults below, change the
// env vars on Railway rather than editing this file — same pattern as prompt.txt on the Telegram bot.

const TIMEOUT_MS = 30000;
const sig = AbortSignal.timeout ? (ms) => AbortSignal.timeout(ms) : undefined;

const DEFAULT_SYSTEM_PROMPT =
  process.env.AI_SYSTEM_PROMPT ||
  'You are Legendary AI, a helpful WhatsApp assistant built by LËGĒNDÃRY LAB. Keep replies concise and clear.';

const HISTORY_TURNS = 6; // 6 user+assistant pairs kept per chat
const HISTORY_TTL_SEC = 60 * 60 * 6; // forget context after 6h of silence

async function chatComplete(url, { apiKey, model, messages }) {
  const opts = sig ? { signal: sig(TIMEOUT_MS) } : {};
  const res = await fetch(url, {
    ...opts,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
    },
    body: JSON.stringify({
      ...(model ? { model } : {}),
      messages,
      temperature: 0.7
    })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(`HTTP ${res.status}`);
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('empty response');
  return text.trim();
}

async function askProviders(messages) {
  const orKey = process.env.OPENROUTER_API_KEY;
  if (orKey) {
    try {
      return await chatComplete('https://openrouter.ai/api/v1/chat/completions', {
        apiKey: orKey,
        model: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
        messages
      });
    } catch (e) {
      // fall through to hcnsec
    }
  }
  const hcUrl = process.env.HCNSEC_API_URL || 'https://api.hcnsec.cn/v1/chat/completions';
  return chatComplete(hcUrl, {
    apiKey: process.env.HCNSEC_API_KEY,
    model: process.env.HCNSEC_MODEL, // omitted -> relay auto-detects, matching the Telegram bot
    messages
  });
}

async function loadHistory(db, chatId) {
  const raw = await db(['GET', `ai:hist:${chatId}`]);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function saveHistory(db, chatId, history) {
  const trimmed = history.slice(-HISTORY_TURNS * 2);
  await db(['SET', `ai:hist:${chatId}`, JSON.stringify(trimmed), 'EX', String(HISTORY_TTL_SEC)]);
}

const ai = {
  cat: 'AI',
  desc: 'Chat with the AI: .ai <message>',
  run: async ({ m, args, reply, db }) => {
    const prompt = args.join(' ').trim();
    if (!prompt) return reply('Ask it something: .ai what is the capital of Nigeria?');

    const chatId = m.key.remoteJid;
    const history = await loadHistory(db, chatId);
    const messages = [{ role: 'system', content: DEFAULT_SYSTEM_PROMPT }, ...history, { role: 'user', content: prompt }];

    try {
      const answer = await askProviders(messages);
      history.push({ role: 'user', content: prompt }, { role: 'assistant', content: answer });
      await saveHistory(db, chatId, history);
      await reply(`🤖 ${answer}`);
    } catch (e) {
      await reply(`❌ AI is not responding right now (${e.message}). Try again shortly.`);
    }
  }
};

const aireset = {
  cat: 'AI',
  desc: 'Clear your AI conversation memory for this chat',
  run: async ({ m, reply, db }) => {
    await db(['DEL', `ai:hist:${m.key.remoteJid}`]);
    await reply('🧹 AI memory cleared for this chat.');
  }
};

module.exports = { ai, aireset };
