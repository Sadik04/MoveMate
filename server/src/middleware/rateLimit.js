// Small in-memory limiter for login/register to slow down password guessing.
// (Good enough for one server; use Redis or express-rate-limit when scaling out.)

function rateLimit({ windowMs = 15 * 60 * 1000, max = 10, keyFn = (req) => req.ip } = {}) {
  const hits = new Map();

  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, windowMs).unref();

  return (req, res, next) => {
    const key = keyFn(req);
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: 'Too Many Requests',
        message: `Too many attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
      });
    }
    return next();
  };
}

module.exports = { rateLimit };
