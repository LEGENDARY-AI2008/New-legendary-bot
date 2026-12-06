// Admin API + page. Protected by the ADMIN_PASSWORD environment variable (set on the server,
// never written in code). The page is at /admin on the pairing server.
const crypto = require('crypto');
const path = require('path');
const store = require('./sessionStore');

const redis = store.redis;
const fails = new Map(); // ip -> { n, resetAt }

function safeEqual(a, b) {
    const ha = crypto.createHash('sha256').update(String(a)).digest();
    const hb = crypto.createHash('sha256').update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
}

function authed(req, res) {
    const pw = process.env.ADMIN_PASSWORD || '';
    if (!pw) {
        res.status(503).json({ error: 'Admin is not set up. Add ADMIN_PASSWORD on the server.' });
        return false;
    }
    const now = Date.now();
    let f = fails.get(req.ip);
    if (!f || now > f.resetAt) { f = { n: 0, resetAt: now + 60 * 60 * 1000 }; fails.set(req.ip, f); }
    if (f.n >= 10) {
        res.status(429).json({ error: 'Too many wrong attempts. Try again in an hour.' });
        return false;
    }
    if (!safeEqual((req.body && req.body.password) || '', pw)) {
        f.n++;
        res.status(401).json({ error: 'Wrong password.' });
        return false;
    }
    return true;
}

async function scan(pattern) {
    const keys = [];
    let cursor = '0';
    do {
        const [next, batch] = await redis(['SCAN', cursor, 'MATCH', pattern, 'COUNT', '500']);
        cursor = String(next);
        keys.push(...batch);
    } while (cursor !== '0');
    return keys;
}

async function pipeline(cmds) {
    if (!cmds.length) return [];
    const base = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
    const res = await fetch(`${base}/pipeline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(cmds)
    });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data)) throw new Error('Database error');
    return data.map((d) => (d.error ? null : d.result));
}

const lagosDay = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
const maskNumber = (n) => (n && n.length > 6 ? `${n.slice(0, 3)}••••${n.slice(-3)}` : n || '');

module.exports = function mountAdmin(app) {
    app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'admin.html')));

    app.post('/admin/api/stats', async (req, res) => {
        if (!authed(req, res)) return;
        try {
            const ids = (await scan('sess:*')).map((k) => k.slice(5));
            const now = Date.now();
            const days = Array.from({ length: 7 }, (_, i) => lagosDay(now - i * 86400000)).reverse();
            const r = await pipeline([
                ['GET', 'stats:live'],
                ['GET', 'stats:pairs'],
                ['GET', 'stats:cmds'],
                ['HGETALL', 'stats:byname'],
                ['DBSIZE'],
                ...days.map((d) => ['GET', `stats:day:${d}`]),
                ...ids.map((id) => ['GET', `user:${id}`])
            ]);

            const flat = Array.isArray(r[3]) ? r[3] : [];
            const top = [];
            for (let i = 0; i + 1 < flat.length; i += 2) top.push({ name: flat[i], count: Number(flat[i + 1]) || 0 });
            top.sort((a, b) => b.count - a.count);

            const users = ids.map((id, i) => {
                let info = {};
                try { info = JSON.parse(r[5 + days.length + i] || '{}'); } catch {}
                const num = (info.jid || '').split('@')[0];
                return { id, number: maskNumber(num), joined: info.joined || null };
            }).sort((a, b) => String(b.joined || '').localeCompare(String(a.joined || '')));

            res.json({
                paired: ids.length,
                live: Number(r[0]) || 0,
                totalPairs: Number(r[1]) || 0,
                commands: Number(r[2]) || 0,
                dbKeys: Number(r[4]) || 0,
                top: top.slice(0, 10),
                days: days.map((d, i) => ({ day: d, count: Number(r[5 + i]) || 0 })),
                users
            });
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    // Remove leftovers that belong to nobody (their login is gone).
    app.post('/admin/api/cleanup', async (req, res) => {
        if (!authed(req, res)) return;
        try {
            const [sessKeys, userKeys, modeKeys, numKeys] = await Promise.all([
                scan('sess:*'), scan('user:*'), scan('mode:*'), scan('num:*')
            ]);
            const alive = new Set(sessKeys.map((k) => k.slice(5)));
            const dead = [...userKeys, ...modeKeys].filter((k) => !alive.has(k.slice(5)));
            const numVals = await pipeline(numKeys.map((k) => ['GET', k]));
            numKeys.forEach((k, i) => { if (!alive.has(numVals[i])) dead.push(k); });
            for (let i = 0; i < dead.length; i += 100) await redis(['DEL', ...dead.slice(i, i + 100)]);
            res.json({ removed: dead.length });
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    // Remove one person completely. Their bot stops within about 30 seconds.
    app.post('/admin/api/remove', async (req, res) => {
        if (!authed(req, res)) return;
        try {
            const id = String((req.body && req.body.id) || '');
            if (!/^[A-Za-z0-9]{6,20}$/.test(id)) return res.status(400).json({ error: 'Bad id.' });
            let num = '';
            try { num = (JSON.parse((await redis(['GET', `user:${id}`])) || '{}').jid || '').split('@')[0]; } catch {}
            if (num && (await redis(['GET', `num:${num}`])) === id) await redis(['DEL', `num:${num}`]);
            await redis(['DEL', `sess:${id}`, `user:${id}`, `mode:${id}`]);
            res.json({ ok: true });
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });
};
