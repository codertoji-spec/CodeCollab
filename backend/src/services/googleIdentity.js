/**
 * googleIdentity.js — Google sign-in shared by the web redirect flow and the
 * Android app, which sends an ID token from the system account picker.
 */
const { createPublicKey, randomBytes } = require('node:crypto');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const KEY_TTL = 60 * 60_000;
const MIN_REFRESH = 60_000;
let keys = new Map();
let fetchedAt = 0;

async function signingKey(kid) {
  const age = Date.now() - fetchedAt;
  // Google rotates keys, so an unknown id refreshes early but at most once a minute.
  if (age > KEY_TTL || (!keys.has(kid) && age > MIN_REFRESH)) {
    const { data } = await axios.get(CERTS_URL, { timeout: 10_000 });
    keys = new Map(data.keys.map(key => [key.kid, createPublicKey({ key, format: 'jwk' })]));
    fetchedAt = Date.now();
  }
  return keys.get(kid);
}

/** Returns the verified profile, or null if the token is not valid for this app. */
async function verifyGoogleIdToken(idToken) {
  const audience = process.env.GOOGLE_CLIENT_ID;
  if (!audience || typeof idToken !== 'string' || idToken.length > 8192) return null;
  const header = jwt.decode(idToken, { complete: true })?.header;
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const key = await signingKey(header.kid);
  if (!key) return null;
  let claims;
  try {
    claims = jwt.verify(idToken, key, {
      algorithms: ['RS256'], audience, issuer: ['https://accounts.google.com', 'accounts.google.com'],
    });
  } catch {
    return null;
  }
  if (!claims.sub || !claims.email || claims.email_verified !== true || !claims.exp) return null;
  return { googleId: claims.sub, email: claims.email, displayName: claims.name, avatarUrl: claims.picture };
}

/** Returns { user } or { reason: 'unverified' | 'claimed' }. */
async function findOrCreateGoogleUser({ googleId, email, displayName, avatarUrl }) {
  const existing = await pool.query('SELECT * FROM users WHERE google_id = $1', [googleId]);
  if (existing.rows[0]) {
    return existing.rows[0].is_verified === true ? { user: existing.rows[0] } : { reason: 'unverified' };
  }
  // A matching address alone does not authorize linking a second credential.
  const claimed = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
  if (claimed.rowCount) return { reason: 'claimed' };
  const name = displayName || email.split('@')[0];
  const username = name.replace(/\s+/g, '_').toLowerCase() + '_' + randomBytes(2).toString('hex');
  const created = await pool.query(
    'INSERT INTO users (username, email, google_id, avatar_url, is_verified) VALUES ($1, $2, $3, $4, true) RETURNING *',
    [username, email, googleId, avatarUrl]
  );
  const user = created.rows[0];
  user.isNewGoogleUser = true;
  return { user };
}

module.exports = { verifyGoogleIdToken, findOrCreateGoogleUser };
