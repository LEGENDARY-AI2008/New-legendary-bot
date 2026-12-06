// LËGĒNDÃRY BØT — pairing backend (shared multi-user version)
// A person pairs their WhatsApp here. Their login is saved to the database (Upstash),
// the multi-user bot (multi/) picks it up within ~30 seconds, sends the welcome message
// with the support link, and the bot starts working. No session ID is shown or sent.
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');
const pino = require('pino');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('baileys');

const { readAuthBundle } = require('./lib/sessionId');
const store = require('./lib/sessionStore');

// Baileys sometimes rejects a promise after a socket closes. Log it and keep running.
process.on('unhandledRejection', (r) => console.log('⚠️ unhandledRejection:', (r && r.message) || r));
process.on('uncaughtException', (e) => console.log('⚠️ uncaughtException:', (e && e.message) || e));

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const TMP_ROOT = path.join(__dirname, 'tmp-sessions');
fs.mkdirSync(TMP_ROOT, { recursive: true });

// requestId -> { status: 'waiting'|'connected'|'error', error?, authDir, sock, createdAt, number? }
const sessions = new Map();

const newRequestId = () => crypto.randomBytes(8).toString('hex');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function cleanupSession(requestId, delayMs = 1500) {
    setTimeout(() => {
        const entry = sessions.get(requestId);
        if (!entry) return;
        try { entry.sock?.end(undefined); } catch {}
        try { fs.rmSync(entry.authDir, { recursive: true, force: true }); } catch {}
        // keep the entry a little longer so the page can read the final status
        setTimeout(() => sessions.delete(requestId), 2 * 60 * 1000).unref();
    }, delayMs);
}

// Sweep anything abandoned (started pairing, never finished) after 10 minutes.
setInterval(() => {
    const now = Date.now();
    for (const [id, entry] of sessions) {
        if (entry.status === 'waiting' && now - entry.createdAt > 10 * 60 * 1000) cleanupSession(id, 0);
    }
}, 60 * 1000).unref();

// Save the login for this person. If the same number pairs again, the old login is replaced.
async function saveLogin(entry, sock, authDir) {
    if (!store.configured()) throw new Error('Database is not set up on the server.');
    const bundle = readAuthBundle(authDir);
    if (!bundle) throw new Error('Paired, but could not read the login files.');

    const number = sock.user.id.split(':')[0].split('@')[0];
    const oldId = await store.redis(['GET', `num:${number}`]);
    const id = await store.saveSession(bundle);
    await store.redis(['SET', `num:${number}`, id]);
    if (oldId && oldId !== id) {
        // Same number paired again: remove the previous login so only one bot runs for it.
        await store.redis(['DEL', `sess:${oldId}`, `user:${oldId}`, `mode:${oldId}`]);
    }
    await store.redis(['INCR', 'stats:pairs']).catch(() => {});
    console.log(`💾 [${entry.requestId}] login saved for ${number} (${Math.round(bundle.length / 1024)} KB)`);
}

/**
 * Creates (or re-creates) the socket for one pairing request.
 * WhatsApp always drops the connection with code 515 (restartRequired) right after the
 * code is entered. The fix is to open a new socket on the same auth folder.
 */
async function startSocket(requestId, authDir) {
    const entry = sessions.get(requestId);
    if (!entry) return null;

    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        syncFullHistory: false,
        shouldSyncHistoryMessage: () => false,
        markOnlineOnConnect: false
    });
    entry.sock = sock;
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;
        const current = sessions.get(requestId);
        if (!current || current.sock !== sock) return; // stale socket, ignore

        if (qr && current.onQr) current.onQr(qr);

        if (connection === 'open') {
            if (current.status !== 'waiting') return;
            console.log(`🔌 [${requestId}] connection open`);
            try {
                await delay(2500); // let the login and keys settle before saving
                await saveLogin(current, sock, authDir);
                current.status = 'connected';
                console.log(`✅ Paired — request ${requestId}`);
            } catch (e) {
                console.log(`❌ [${requestId}] pairing failed: ${e.message}`);
                current.status = 'error';
                current.error = e.message;
            }
            // Close this temporary connection right away so the shared bot can take over cleanly.
            cleanupSession(requestId);
        }

        if (connection === 'close' && current.status === 'waiting') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            console.log(`🔁 [${requestId}] connection closed (code ${statusCode}), restart #${(current.restarts || 0) + 1}`);
            const canRetry = [
                DisconnectReason.restartRequired,
                DisconnectReason.connectionClosed,
                DisconnectReason.connectionLost,
                DisconnectReason.timedOut
            ].includes(statusCode);

            current.restarts = (current.restarts || 0) + 1;
            if (canRetry && current.restarts <= 6) {
                try { await startSocket(requestId, authDir); } catch (e) {
                    current.status = 'error';
                    current.error = e.message;
                    cleanupSession(requestId, 0);
                }
            } else {
                current.status = 'error';
                current.error = 'Connection closed before pairing completed. Try again.';
                cleanupSession(requestId, 0);
            }
        }
    });

    return sock;
}

app.post('/pair', async (req, res) => {
    try {
        const number = (req.body.number || '').replace(/[^0-9]/g, '');
        if (!number) return res.status(400).json({ error: 'A valid phone number is required.' });

        const requestId = newRequestId();
        const authDir = path.join(TMP_ROOT, requestId);
        fs.mkdirSync(authDir, { recursive: true });

        sessions.set(requestId, { requestId, status: 'waiting', authDir, sock: null, createdAt: Date.now(), number });
        const sock = await startSocket(requestId, authDir);

        await delay(2500); // socket must be connecting before a code can be requested
        const code = await sock.requestPairingCode(number);
        res.json({ requestId, code });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// The page polls this to know when pairing is done. No session ID is ever returned.
function statusOf(req, res) {
    const entry = sessions.get(req.params.requestId);
    if (!entry) return res.json({ status: 'error', error: 'Session expired or not found.' });
    res.json({ status: entry.status, error: entry.error });
}
app.get('/status/:requestId', statusOf);
app.get('/qr/status/:requestId', statusOf);

app.get('/qr', async (req, res) => {
    try {
        const requestId = newRequestId();
        const authDir = path.join(TMP_ROOT, requestId);
        fs.mkdirSync(authDir, { recursive: true });

        let resolved = false;
        const entry = { requestId, status: 'waiting', authDir, sock: null, createdAt: Date.now() };
        entry.onQr = async (qr) => {
            if (resolved) return;
            resolved = true;
            const dataUrl = await QRCode.toDataURL(qr);
            res.json({ requestId, qr: dataUrl });
        };
        sessions.set(requestId, entry);
        await startSocket(requestId, authDir);

        setTimeout(() => {
            if (!resolved) {
                resolved = true;
                res.status(500).json({ error: 'QR generation timed out — try again.' });
                cleanupSession(requestId, 0);
            }
        }, 20000);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

require('./lib/admin')(app); // admin page at /admin (needs ADMIN_PASSWORD)

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🔗 Pairing site running on port ${PORT}`));
