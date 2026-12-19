// Saves each paired login in Railway Redis under sess:<ID>.
// The multi-user bot (multi/) reads the same keys, so a new pairing starts working by itself.
const crypto = require('crypto');
const Redis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL || '';
const client = REDIS_URL ? new Redis(REDIS_URL, { maxRetriesPerRequest: 3 }) : null;
if (client) client.on('error', (e) => console.error('redis client error:', e.message));

// 32 characters, no 0/O/1/I. Used only as an internal key, never shown to people.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ID_LENGTH = 10;

const configured = () => Boolean(REDIS_URL);

function newId() {
    let id = '';
    for (let i = 0; i < ID_LENGTH; i++) id += ALPHABET[crypto.randomInt(ALPHABET.length)];
    return id;
}

// Same call shape as before: redis(['SET', key, val, 'NX']) etc.
async function redis(command) {
    if (!client) throw new Error('Redis is not configured (missing REDIS_URL)');
    const [cmd, ...args] = command;
    return client.call(cmd, ...args);
}

/** Stores the login bundle and returns its internal id. */
async function saveSession(bundleJson) {
    for (let attempt = 0; attempt < 5; attempt++) {
        const id = newId();
        const ok = await redis(['SET', `sess:${id}`, bundleJson, 'NX']); // NX = never overwrite
        if (ok === 'OK') return id;
    }
    throw new Error('Could not allocate a session, try again.');
}

module.exports = { configured, saveSession, redis, client };
