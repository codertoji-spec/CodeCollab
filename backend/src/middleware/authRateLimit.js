const { createHash } = require('node:crypto');
const { isIP } = require('node:net');

const MAX_BUCKETS = 10_000;

function authRateLimit({ windowMs, perIp, perEmail = 0, proxyHops = process.env.AUTH_PROXY_HOPS || '0' }) {
  if (!/^[0-9]$/.test(proxyHops)) throw new Error('AUTH_PROXY_HOPS must be an integer from 0 to 9');
  const hops = Number(proxyHops);
  // shortcut: counters are local to one backend instance, use a shared store before scaling horizontally
  const buckets = new Map();
  let nextSweep = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextSweep) {
      for (const [key, entry] of buckets) {
        if (entry.expires <= now) buckets.delete(key);
      }
      nextSweep = now + Math.min(windowMs, 60_000);
    }

    const forwarded = req.headers['x-forwarded-for'];
    const visitor = hops && typeof forwarded === 'string' ? forwarded.split(',').at(-hops)?.trim() : undefined;
    const address = visitor && isIP(visitor) ? visitor : req.socket.remoteAddress;
    const keys = [[`ip:${address}`, perIp]];
    const email = req.body?.email;
    if (perEmail && typeof email === 'string' && email.length <= 255 && email.trim()) {
      const digest = createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
      keys.push([`email:${digest}`, perEmail]);
    }

    let blockedUntil = 0;
    let newBuckets = 0;
    for (const [key, limit] of keys) {
      const entry = buckets.get(key);
      if (!entry) newBuckets++;
      else if (entry.expires > now && entry.count >= limit) blockedUntil = Math.max(blockedUntil, entry.expires);
    }
    if (!blockedUntil && buckets.size + newBuckets > MAX_BUCKETS) blockedUntil = nextSweep;
    if (blockedUntil) {
      res.set('Retry-After', String(Math.ceil((blockedUntil - now) / 1000)));
      return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
    }

    for (const [key] of keys) {
      const entry = buckets.get(key);
      if (entry && entry.expires > now) entry.count++;
      else buckets.set(key, { count: 1, expires: now + windowMs });
    }
    next();
  };
}

module.exports = { authRateLimit };
