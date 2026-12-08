/**
 * pqCrypto.js — Post-Quantum Cryptography primitives for CodeCollab.
 *
 * Implements:
 * - NIST FIPS 203 Hybrid KEM: ML-KEM-768 + X25519 (X-Wing style SHA-512 combiner)
 * - NIST FIPS 204 Signatures: ML-DSA-65 + HS512 dual-signed session tokens
 * - Quantum-resistant symmetric encryption: AES-256-GCM with HKDF-SHA512 keys
 * - Memory-hard 512-bit password hashing: scrypt (N=16384, r=8, p=1, dkLen=64)
 *   with transparent verification/upgrade for legacy bcrypt hashes
 */

const crypto = require('node:crypto');
const { promisify } = require('node:util');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { ml_kem768 } = require('@noble/post-quantum/ml-kem');
const { ml_dsa65 } = require('@noble/post-quantum/ml-dsa');
const { x25519 } = require('@noble/curves/ed25519');

const scryptAsync = promisify(crypto.scrypt);

const PQ_BOX_MAGIC = Buffer.from('CCPQ1\x00', 'ascii'); // 6 bytes
const PQ_TEXT_PREFIX = 'CCPQ1:';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

const MLKEM768_PK_LEN = 1184;
const MLKEM768_CT_LEN = 1088;
const X25519_LEN = 32;
const HYBRID_KEM_LABEL = Buffer.from('codecollab-mlkem768-x25519-v1', 'utf8');

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64; // 512-bit derived key for 256-bit post-quantum margin

const SUITE_INFO = Object.freeze({
  status: 'quantum-resistant',
  kem: 'ML-KEM-768 + X25519 (NIST FIPS 203 Hybrid)',
  signature: 'ML-DSA-65 + HS512 (NIST FIPS 204 Hybrid)',
  cipher: 'AES-256-GCM',
  kdf: 'HKDF-SHA512 / scrypt-512',
});

let cachedDsaSecretSource = null;
let cachedDsaKeypair = null;

function getMasterSecret() {
  return process.env.PQ_MASTER_KEY || process.env.JWT_SECRET || null;
}

/**
 * Derive a domain-separated key via HKDF-SHA512.
 * Returns null if no master secret is configured (e.g. isolated unit tests).
 */
function deriveSubkey(info, length = 32, salt = 'codecollab-pqc-v1') {
  const master = getMasterSecret();
  if (!master) return null;
  return Buffer.from(
    crypto.hkdfSync('sha512', Buffer.from(master, 'utf8'), Buffer.from(salt, 'utf8'), Buffer.from(info, 'utf8'), length)
  );
}

/**
 * Deterministic ML-DSA-65 identity keypair derived from the master secret.
 * Persists across restarts and across replicas sharing the same secret.
 */
function getDsaKeypair() {
  const master = getMasterSecret();
  if (!master) return null;
  if (cachedDsaKeypair && cachedDsaSecretSource === master) {
    return cachedDsaKeypair;
  }
  const seed = deriveSubkey('ml-dsa-65-identity-seed', 32);
  cachedDsaKeypair = ml_dsa65.keygen(new Uint8Array(seed));
  cachedDsaSecretSource = master;
  return cachedDsaKeypair;
}

function getDsaPublicKeyBase64Url() {
  const kp = getDsaKeypair();
  return kp ? Buffer.from(kp.publicKey).toString('base64url') : null;
}

/**
 * Sign a session JWT with HS512 and append a NIST FIPS 204 ML-DSA-65 signature.
 * Format: <header>.<payload>.<hs512_sig>.<mldsa65_sig_b64url>
 */
function signSessionToken(payload, expiresIn = '7d') {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('Missing JWT signing secret');

  const hs512Jwt = jwt.sign(payload, secret, { algorithm: 'HS512', expiresIn });
  const kp = getDsaKeypair();
  if (!kp) return hs512Jwt;

  const sig = ml_dsa65.sign(kp.secretKey, new Uint8Array(Buffer.from(hs512Jwt, 'utf8')));
  return `${hs512Jwt}.${Buffer.from(sig).toString('base64url')}`;
}

/**
 * Verify either a 4-part hybrid PQ session token (HS512 + ML-DSA-65)
 * or a legacy 3-part JWT (HS256/HS512) during transition / unit tests.
 */
function verifySessionToken(token) {
  if (typeof token !== 'string' || !token) {
    throw new Error('Missing token');
  }
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('Missing JWT signing secret');

  const parts = token.split('.');
  if (parts.length === 4) {
    const jwtPart = `${parts[0]}.${parts[1]}.${parts[2]}`;
    const decoded = jwt.verify(jwtPart, secret, { algorithms: ['HS512'] });
    const kp = getDsaKeypair();
    if (!kp) throw new Error('ML-DSA keypair unavailable');
    const sigBytes = Buffer.from(parts[3], 'base64url');
    const ok = ml_dsa65.verify(
      kp.publicKey,
      new Uint8Array(Buffer.from(jwtPart, 'utf8')),
      new Uint8Array(sigBytes)
    );
    if (!ok) {
      throw new Error('Invalid ML-DSA-65 token signature');
    }
    return decoded;
  }

  if (parts.length === 3) {
    return jwt.verify(token, secret, { algorithms: ['HS256', 'HS512'] });
  }

  throw new Error('Malformed session token');
}

/**
 * Hash a password using scrypt with a 256-bit salt and 512-bit derived key.
 */
async function hashPassword(password) {
  const salt = crypto.randomBytes(32);
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  return `$scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${Buffer.from(derived).toString('base64')}`;
}

/**
 * Verify a password against either a $scrypt$ hash or a legacy bcrypt hash.
 */
async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string' || !storedHash) {
    return false;
  }
  if (storedHash.startsWith('$scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 7) return false;
    const N = Number(parts[2]);
    const r = Number(parts[3]);
    const p = Number(parts[4]);
    const salt = Buffer.from(parts[5], 'base64');
    const expected = Buffer.from(parts[6], 'base64');
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || expected.length === 0) {
      return false;
    }
    const derived = await scryptAsync(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: 64 * 1024 * 1024,
    });
    const actual = Buffer.from(derived);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }
  return bcrypt.compare(password, storedHash);
}

function needsPasswordUpgrade(storedHash) {
  return typeof storedHash === 'string' && !storedHash.startsWith('$scrypt$');
}

/**
 * Combine ML-KEM-768 and X25519 secrets with SHA-512 + HKDF-SHA512.
 */
function combineHybridSecret(ssKem, ssX25519, x25519EphPk, x25519ServerPk, socketId) {
  const ikm = crypto.createHash('sha512')
    .update(Buffer.from(ssKem))
    .update(Buffer.from(ssX25519))
    .update(Buffer.from(x25519EphPk))
    .update(Buffer.from(x25519ServerPk))
    .update(HYBRID_KEM_LABEL)
    .digest();

  return Buffer.from(
    crypto.hkdfSync(
      'sha512',
      ikm,
      Buffer.from(`codecollab-ws-kem:${socketId}`, 'utf8'),
      Buffer.from('aes-256-gcm-transport-v1', 'utf8'),
      32
    )
  );
}

/**
 * Generate an ephemeral ML-KEM-768 + X25519 keypair and sign it with ML-DSA-65.
 */
function createKemChallenge(socketId) {
  const kemKp = ml_kem768.keygen();
  const xSk = x25519.utils.randomPrivateKey();
  const xPk = x25519.getPublicKey(xSk);

  const publicKeyBuf = Buffer.concat([Buffer.from(kemKp.publicKey), Buffer.from(xPk)]);
  const dsaKp = getDsaKeypair();
  const transcript = Buffer.concat([publicKeyBuf, Buffer.from(String(socketId || ''), 'utf8')]);
  const signature = dsaKp
    ? Buffer.from(ml_dsa65.sign(dsaKp.secretKey, new Uint8Array(transcript)))
    : Buffer.alloc(0);

  return {
    publicKey: publicKeyBuf,
    kemSecretKey: Buffer.from(kemKp.secretKey),
    xSecretKey: Buffer.from(xSk),
    xPublicKey: Buffer.from(xPk),
    signature,
    dsaPublicKey: dsaKp ? Buffer.from(dsaKp.publicKey) : null,
  };
}

/**
 * Complete ML-KEM-768 + X25519 decapsulation and derive a 256-bit AES-GCM session key.
 */
function deriveKemSessionKey(cipherText, challenge, socketId) {
  const ctBuf = Buffer.isBuffer(cipherText) ? cipherText : Buffer.from(cipherText);
  if (ctBuf.length !== MLKEM768_CT_LEN + X25519_LEN) {
    throw new Error('Invalid hybrid KEM ciphertext length');
  }
  const kemCt = new Uint8Array(ctBuf.subarray(0, MLKEM768_CT_LEN));
  const xEphPk = new Uint8Array(ctBuf.subarray(MLKEM768_CT_LEN));

  const ssKem = ml_kem768.decapsulate(kemCt, new Uint8Array(challenge.kemSecretKey));
  const ssX25519 = x25519.getSharedSecret(new Uint8Array(challenge.xSecretKey), xEphPk);

  return combineHybridSecret(ssKem, ssX25519, xEphPk, challenge.xPublicKey, socketId);
}

/**
 * Encrypt bytes with AES-256-GCM: CCPQ1\x00 || iv(12) || ciphertext || tag(16).
 */
function encryptBox(plainBytes, key, aadText = '') {
  const plain = Buffer.isBuffer(plainBytes) ? plainBytes : Buffer.from(plainBytes);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aadText) cipher.setAAD(Buffer.from(aadText, 'utf8'));
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([PQ_BOX_MAGIC, iv, enc, tag]);
}

/**
 * Decrypt a CCPQ1 AES-256-GCM box. Returns null if the magic prefix is absent;
 * throws if the magic prefix is present and authentication/decryption fails.
 */
function decryptBox(boxBytes, key, aadText = '') {
  const box = Buffer.isBuffer(boxBytes) ? boxBytes : Buffer.from(boxBytes);
  if (box.length < PQ_BOX_MAGIC.length || !box.subarray(0, PQ_BOX_MAGIC.length).equals(PQ_BOX_MAGIC)) {
    return null;
  }
  const minLen = PQ_BOX_MAGIC.length + IV_LENGTH + TAG_LENGTH;
  if (box.length < minLen) {
    throw new Error('Corrupt PQ ciphertext box');
  }
  const iv = box.subarray(PQ_BOX_MAGIC.length, PQ_BOX_MAGIC.length + IV_LENGTH);
  const tag = box.subarray(box.length - TAG_LENGTH);
  const ciphertext = box.subarray(PQ_BOX_MAGIC.length + IV_LENGTH, box.length - TAG_LENGTH);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  if (aadText) decipher.setAAD(Buffer.from(aadText, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function getAtRestKey() {
  return deriveSubkey('db-at-rest-aes-256-gcm', 32);
}

function encryptAtRest(plainBuffer, aadText = 'rooms.yjs_state') {
  const key = getAtRestKey();
  if (!key) return Buffer.isBuffer(plainBuffer) ? plainBuffer : Buffer.from(plainBuffer);
  return encryptBox(plainBuffer, key, aadText);
}

function decryptAtRest(storedBuffer, aadText = 'rooms.yjs_state') {
  const buf = Buffer.isBuffer(storedBuffer) ? storedBuffer : Buffer.from(storedBuffer);
  if (buf.length < PQ_BOX_MAGIC.length || !buf.subarray(0, PQ_BOX_MAGIC.length).equals(PQ_BOX_MAGIC)) {
    return buf;
  }
  const key = getAtRestKey();
  if (!key) throw new Error('Missing master secret to decrypt stored PQ state');
  return decryptBox(buf, key, aadText);
}

function encryptTextAtRest(plainText, aadText = 'code_snapshots.code') {
  if (typeof plainText !== 'string') return plainText;
  const key = getAtRestKey();
  if (!key) return plainText;
  const box = encryptBox(Buffer.from(plainText, 'utf8'), key, aadText);
  return `${PQ_TEXT_PREFIX}${box.toString('base64')}`;
}

function decryptTextAtRest(storedText, aadText = 'code_snapshots.code') {
  if (typeof storedText !== 'string' || !storedText.startsWith(PQ_TEXT_PREFIX)) {
    return storedText;
  }
  const key = getAtRestKey();
  if (!key) throw new Error('Missing master secret to decrypt stored snapshot');
  const box = Buffer.from(storedText.slice(PQ_TEXT_PREFIX.length), 'base64');
  const plain = decryptBox(box, key, aadText);
  if (!plain) throw new Error('Invalid encrypted snapshot payload');
  return plain.toString('utf8');
}

function resetTestCache() {
  cachedDsaSecretSource = null;
  cachedDsaKeypair = null;
}

module.exports = {
  SUITE_INFO,
  PQ_BOX_MAGIC,
  PQ_TEXT_PREFIX,
  MLKEM768_PK_LEN,
  MLKEM768_CT_LEN,
  X25519_LEN,
  deriveSubkey,
  getDsaKeypair,
  getDsaPublicKeyBase64Url,
  signSessionToken,
  verifySessionToken,
  hashPassword,
  verifyPassword,
  needsPasswordUpgrade,
  createKemChallenge,
  deriveKemSessionKey,
  combineHybridSecret,
  encryptBox,
  decryptBox,
  encryptAtRest,
  decryptAtRest,
  encryptTextAtRest,
  decryptTextAtRest,
  resetTestCache,
};
