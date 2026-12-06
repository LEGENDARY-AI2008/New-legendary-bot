// Saves each paired login in Upstash Redis under sess:<ID>.
// The multi-user bot (multi/) reads the same keys, so a new pairing starts working by itself.
const crypto = require('crypto');

const URL_BASE = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';

// 32 characters, no 0/O/1/I. Used only as an internal key, never shown to people.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ID_LENGTH = 10;

const configured = () => Boolean(URL_BASE && TOKEN);

function newId() {
    let id = '';
    for (let i = 0; i < ID_LENGTH; i++) id += ALPHABET[crypto.randomInt(ALPHABET.length)];
    return id;
}

async function redis(command) {
    const res = await fetch(URL_BASE, {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(command)
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || `Redis error ${res.status}`);
    return data.result;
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

module.exports = { configured, saveSession, redis };
