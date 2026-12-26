const { WaClient, createStore } = require('zapo-js');
const path = require('path');
const fs = require('fs');

async function startZapoBot() {
  console.log('🚀 Initializing LËGĒNDÃRY BØT on Zapo Engine...');
  const store = createStore();
  
  const client = new WaClient({
    store,
    sessionId: 'legendary-zapo',
    browser: ['Ubuntu', 'Chrome', '22.0.04'] // Pair as Ubuntu, reconnect as Android
  });

  client.on('connection', ({ status }) => {
    if (status === 'open') {
      console.log('✅ Connected to WhatsApp via Zapo Engine!');
    }
  });

  client.on('message', async (m) => {
    console.log('Incoming message on Zapo Engine:', m?.text || m?.body);
  });

  try {
    await client.connect();
  } catch (e) {
    console.error('Zapo connection error:', e);
  }
}

module.exports = { startZapoBot };
