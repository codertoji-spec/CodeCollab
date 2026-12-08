/**
 * dorkGuard.js — Blocks common Google Dork / scanner probes and prevents
 * search-engine indexing or fingerprinting of backend API endpoints.
 */

const DORK_PROBE_PATTERN =
  /(?:^|\/)\.(?!well-known(?:\/|$))|\.(?:env|sql|log|bak|old|orig|swp|yml|yaml|ini|toml|sh|key|pem|map)$|\/(?:wp-admin|wp-login|xmlrpc\.php|phpinfo|phpmyadmin|server-status)(?:\/|$)/i;

const dorkGuard = (req, res, next) => {
  if (DORK_PROBE_PATTERN.test(req.path || '')) {
    return res.status(404).json({ error: 'Not Found' });
  }
  return next();
};

const noStore = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

module.exports = { dorkGuard, noStore, DORK_PROBE_PATTERN };
