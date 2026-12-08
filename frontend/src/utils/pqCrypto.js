import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { gcm } from '@noble/ciphers/aes.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha512 } from '@noble/hashes/sha2.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const MLKEM768_PK_LEN = 1184;
const IV_LENGTH = 12;
const PQ_BOX_MAGIC = new Uint8Array([0x43, 0x43, 0x50, 0x51, 0x31, 0x00]); // 'CCPQ1\x00'
const HYBRID_KEM_LABEL = encoder.encode('codecollab-mlkem768-x25519-v1');

export function toBytes(data) {
  if (!data) return new Uint8Array();
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data.buffer instanceof ArrayBuffer) {
    return new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength ?? data.buffer.byteLength);
  }
  if (Array.isArray(data)) return new Uint8Array(data);
  if (data.type === 'Buffer' && Array.isArray(data.data)) return new Uint8Array(data.data);
  return new Uint8Array();
}

function concatBytes(...arrays) {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export function base64UrlToBytes(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Verify server ML-DSA-65 signature on the ephemeral hybrid KEM keypair,
 * run ML-KEM-768 + X25519 encapsulation, and derive the 256-bit AES-GCM transport key.
 */
export function completeKemHandshake({ publicKey, signature, dsaPublicKey, socketId, expectedDsaKeyB64Url }) {
  const pubBytes = toBytes(publicKey);
  const sigBytes = toBytes(signature);
  const dsaPkBytes = expectedDsaKeyB64Url ? base64UrlToBytes(expectedDsaKeyB64Url) : toBytes(dsaPublicKey);

  if (pubBytes.length !== MLKEM768_PK_LEN + 32) {
    throw new Error('Invalid hybrid KEM public key length');
  }
  if (dsaPkBytes.length > 0 && sigBytes.length > 0) {
    const transcript = concatBytes(pubBytes, encoder.encode(String(socketId || '')));
    const verified = ml_dsa65.verify(dsaPkBytes, transcript, sigBytes);
    if (!verified) {
      throw new Error('Server ML-DSA-65 identity verification failed');
    }
  }

  const kemServerPk = pubBytes.subarray(0, MLKEM768_PK_LEN);
  const xServerPk = pubBytes.subarray(MLKEM768_PK_LEN);

  const { cipherText: kemCt, sharedSecret: ssKem } = ml_kem768.encapsulate(kemServerPk);
  const xEphSk = x25519.utils.randomPrivateKey();
  const xEphPk = x25519.getPublicKey(xEphSk);
  const ssX25519 = x25519.getSharedSecret(xEphSk, xServerPk);

  const ikm = sha512(concatBytes(ssKem, ssX25519, xEphPk, xServerPk, HYBRID_KEM_LABEL));
  const sessionKey = hkdf(
    sha512,
    ikm,
    encoder.encode(`codecollab-ws-kem:${socketId}`),
    encoder.encode('aes-256-gcm-transport-v1'),
    32
  );

  return {
    cipherText: concatBytes(kemCt, xEphPk),
    sessionKey,
  };
}

export function encryptBox(plainBytes, key, aadText = '') {
  const plain = toBytes(plainBytes);
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const aad = aadText ? encoder.encode(aadText) : undefined;
  const ctWithTag = gcm(key, iv, aad).encrypt(plain);
  return concatBytes(PQ_BOX_MAGIC, iv, ctWithTag);
}

export function decryptBox(boxBytes, key, aadText = '') {
  const box = toBytes(boxBytes);
  if (box.length < PQ_BOX_MAGIC.length + IV_LENGTH + 16) {
    throw new Error('Invalid PQ box length');
  }
  for (let i = 0; i < PQ_BOX_MAGIC.length; i++) {
    if (box[i] !== PQ_BOX_MAGIC[i]) throw new Error('Invalid PQ box magic');
  }
  const iv = box.subarray(PQ_BOX_MAGIC.length, PQ_BOX_MAGIC.length + IV_LENGTH);
  const ctWithTag = box.subarray(PQ_BOX_MAGIC.length + IV_LENGTH);
  const aad = aadText ? encoder.encode(aadText) : undefined;
  return gcm(key, iv, aad).decrypt(ctWithTag);
}

export function encryptJsonBox(obj, key, aadText = '') {
  return encryptBox(encoder.encode(JSON.stringify(obj)), key, aadText);
}

export function decryptJsonBox(boxBytes, key, aadText = '') {
  const plain = decryptBox(boxBytes, key, aadText);
  return JSON.parse(decoder.decode(plain));
}
