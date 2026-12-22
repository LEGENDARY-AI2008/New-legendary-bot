// LËGĒNDÃRY BØT — ai.js
// .ai <prompt> — OpenRouter free models first, api.hcnsec.cn as fallback.
// Both use OpenAI-style /chat/completions endpoints.
//
// Env vars:
//   OPENROUTER_API_KEY   — required for OpenRouter to be tried
//   OPENROUTER_MODELS    — optional comma-separated list to pin models (tried in order).
//                          If unset, the bot finds every currently free model automatically.
//   OPENROUTER_MAX_TRIES — how many free models to try per message (default 4)
//   HCNSEC_API_URL       — default: 'https://api.hcnsec.cn/v1/chat/completions'
//   HCNSEC_API_KEY       — required if your hcnsec relay needs a key
//   HCNSEC_MODEL         — leave unset to let hcnsec auto-detect
//   AI_SYSTEM_PROMPT     — optional override for the system prompt

const TIMEOUT_MS = 20000;
const sig = AbortSignal.timeout ? (ms) => AbortSignal.timeout(ms) : undefined;
const timeoutOpts = () => (sig ? { signal: sig(TIMEOUT_MS) } : {});

const DEFAULT_SYSTEM_PROMPT =
  process.env.AI_SYSTEM_PROMPT ||
  'You are Legendary AI, a helpful WhatsApp assistant built by LËGĒNDÃRY LAB. Keep replies concise and clear.';

const PINNED_MODELS = (process.env.OPENROUTER_MODELS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const MAX_TRIES = Number(process.env.OPENROUTER_MAX_TRIES) || 4;
const MODEL_CACHE_MS = 60 * 60 * 1000;

const HISTORY_TURNS = 6;
const HISTORY_TTL_SEC = 60 * 60 * 6;

let freeModelCache = { at: 0, ids: [] };

// Asks OpenRouter's public model list (no key needed) for models priced at 0.
async function getFreeModels() {
  if (Date.now() - freeModelCache.at < MODEL_CACHE_MS && freeModelCache.ids.length) {
    return freeModelCache.ids;
  }
  const res = await fetch('https://openrouter.ai/api/v1/models', timeoutOpts());
  if (!res.ok) throw new Error(`model list HTTP ${res.status}`);
  const data = await res.json();

  const ids = (data.data || [])
    .filter((m) => Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0)
    .filter((m) => !m.id.startsWith('openrouter/')) // skip routers, they can pick paid models
    .sort((a, b) => (b.id.endsWith(':free') ? 1 : 0) - (a.id.endsWith(':free') ? 1 : 0))
    .map((m) => m.id);

  if (!ids.length) throw new Error('no free models listed right now');
  freeModelCache = { at: Date.now(), ids };
  return ids;
}

async function chatComplete(url, { apiKey, model, messages }) {
  let res;
  try {
    res = await fetch(url, {
      ...timeoutOpts(),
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
  } catch (e) {
    throw new Error(`network: ${e.message}`);
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data?.error?.message ? ` - ${data.error.message}` : '';
    throw new Error(`HTTP ${res.status}${detail}`);
  }
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('empty response');
  return text.trim();
}

// Returns { answer, provider, model } or throws an error listing every failure.
async function askProviders(messages) {
  const errors = [];

  const orKey = process.env.OPENROUTER_API_KEY;
  if (orKey) {
    let models = PINNED_MODELS;
    if (!models.length) {
      try {
        models = await getFreeModels();
      } catch (e) {
        errors.push(`OpenRouter model list: ${e.message}`);
        console.error('[ai] could not load free models:', e.message);
      }
    }

    for (const model of models.slice(0, MAX_TRIES)) {
      try {
        const answer = await chatComplete('https://openrouter.ai/api/v1/chat/completions', {
          apiKey: orKey,
          model,
          messages
        });
        return { answer, provider: 'openrouter', model };
      } catch (e) {
        errors.push(`OpenRouter ${model}: ${e.message}`);
        console.error(`[ai] OpenRouter ${model} failed:`, e.message);
      }
    }
  } else {
    errors.push('OpenRouter: OPENROUTER_API_KEY not set');
  }

  const hcUrl = process.env.HCNSEC_API_URL || 'https://api.hcnsec.cn/v1/chat/completions';
  try {
    const answer = await chatComplete(hcUrl, {
      apiKey: process.env.HCNSEC_API_KEY,
      model: process.env.HCNSEC_MODEL,
      messages
    });
    return { answer, provider: 'hcnsec', model: process.env.HCNSEC_MODEL || 'auto' };
  } catch (e) {
    errors.push(`hcnsec: ${e.message}`);
    console.error('[ai] hcnsec failed:', e.message);
  }

  throw new Error(errors.join(' | '));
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

    try {
      const history = await loadHistory(db, chatId);
      const messages = [
        { role: 'system', content: DEFAULT_SYSTEM_PROMPT },
        ...history,
        { role: 'user', content: prompt }
      ];

      const { answer } = await askProviders(messages);

      history.push({ role: 'user', content: prompt }, { role: 'assistant', content: answer });
      await saveHistory(db, chatId, history);
      await reply(`🤖 ${answer}`);
    } catch (e) {
      console.error('[ai] .ai failed:', e.message);
      await reply(`❌ AI is not responding right now.\n${e.message}`);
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