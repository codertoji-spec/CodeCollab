process.env.JWT_SECRET = 'pq_test_master_secret_must_be_at_least_32_bytes_long';

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { ml_kem768 } = require('@noble/post-quantum/ml-kem');
const { ml_dsa65 } = require('@noble/post-quantum/ml-dsa');
const { x25519 } = require('@noble/curves/ed25519');
const pqCrypto = require('../services/pqCrypto');

describe('Post-Quantum Cryptography Service (pqCrypto)', () => {
  beforeEach(() => {
    pqCrypto.resetTestCache();
  });

  test('derives deterministic ML-DSA-65 identity keypair via HKDF-SHA512', () => {
    const kp1 = pqCrypto.getDsaKeypair();
    pqCrypto.resetTestCache();
    const kp2 = pqCrypto.getDsaKeypair();
    expect(Buffer.from(kp1.publicKey).equals(Buffer.from(kp2.publicKey))).toBe(true);
    expect(kp1.publicKey.length).toBe(1952);
  });

  test('signs and verifies 4-part hybrid HS512 + ML-DSA-65 session tokens', () => {
    const token = pqCrypto.signSessionToken({ userId: 'user-pq', tokenVersion: 2 }, '1h');
    const parts = token.split('.');
    expect(parts.length).toBe(4);

    const decoded = pqCrypto.verifySessionToken(token);
    expect(decoded.userId).toBe('user-pq');
    expect(decoded.tokenVersion).toBe(2);

    // Tampering ML-DSA-65 signature must fail even if HS512 part is valid
    const badSig = Buffer.from(parts[3], 'base64url');
    badSig[0] ^= 0xff;
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${badSig.toString('base64url')}`;
    expect(() => pqCrypto.verifySessionToken(tampered)).toThrow(/ML-DSA-65/);
  });

  test('remains backward compatible with legacy 3-part HS256 JWTs', () => {
    const legacy = jwt.sign({ userId: 'legacy-1' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const decoded = pqCrypto.verifySessionToken(legacy);
    expect(decoded.userId).toBe('legacy-1');
  });

  test('hashes and verifies passwords with 512-bit scrypt and upgrades legacy bcrypt', async () => {
    const hash = await pqCrypto.hashPassword('CorrectHorseBatteryStaple!');
    expect(hash.startsWith('$scrypt$')).toBe(true);
    expect(pqCrypto.needsPasswordUpgrade(hash)).toBe(false);
    expect(await pqCrypto.verifyPassword('CorrectHorseBatteryStaple!', hash)).toBe(true);
    expect(await pqCrypto.verifyPassword('wrong-password', hash)).toBe(false);

    const legacyBcrypt = await bcrypt.hash('legacy-pass', 4);
    expect(pqCrypto.needsPasswordUpgrade(legacyBcrypt)).toBe(true);
    expect(await pqCrypto.verifyPassword('legacy-pass', legacyBcrypt)).toBe(true);
    expect(await pqCrypto.verifyPassword('bad', legacyBcrypt)).toBe(false);
  });

  test('completes ML-KEM-768 + X25519 key exchange authenticated by ML-DSA-65 and AES-256-GCM transport', () => {
    const socketId = 'sock-pq-123';
    const challenge = pqCrypto.createKemChallenge(socketId);

    // Client verifies ML-DSA-65 signature over ephemeral hybrid KEM public key + socketId
    const transcript = Buffer.concat([challenge.publicKey, Buffer.from(socketId, 'utf8')]);
    expect(ml_dsa65.verify(challenge.dsaPublicKey, transcript, challenge.signature)).toBe(true);

    // Client runs ML-KEM-768 encapsulation + X25519 ECDH
    const kemServerPk = new Uint8Array(challenge.publicKey.subarray(0, pqCrypto.MLKEM768_PK_LEN));
    const xServerPk = new Uint8Array(challenge.publicKey.subarray(pqCrypto.MLKEM768_PK_LEN));
    const { cipherText: kemCt, sharedSecret: ssKem } = ml_kem768.encapsulate(kemServerPk);
    const xEphSk = x25519.utils.randomPrivateKey();
    const xEphPk = x25519.getPublicKey(xEphSk);
    const ssX25519 = x25519.getSharedSecret(xEphSk, xServerPk);

    const hybridCipherText = Buffer.concat([Buffer.from(kemCt), Buffer.from(xEphPk)]);
    const serverKey = pqCrypto.deriveKemSessionKey(hybridCipherText, challenge, socketId);
    const clientKey = pqCrypto.combineHybridSecret(ssKem, ssX25519, xEphPk, xServerPk, socketId);
    expect(serverKey.equals(clientKey)).toBe(true);

    const aad = 'codecollab-ws:room-1:yjs-update';
    const box = pqCrypto.encryptBox(Buffer.from('const x = 42;'), clientKey, aad);
    expect(box.subarray(0, 6).equals(pqCrypto.PQ_BOX_MAGIC)).toBe(true);
    expect(pqCrypto.decryptBox(box, serverKey, aad).toString()).toBe('const x = 42;');

    // Wrong AAD (e.g. cross-room replay) must fail authentication
    expect(() => pqCrypto.decryptBox(box, serverKey, 'codecollab-ws:room-2:yjs-update')).toThrow();
  });

  test('encrypts and decrypts Yjs binary state and snapshot text at rest with legacy plaintext fallback', () => {
    const raw = Buffer.from([1, 2, 3, 4, 5]);
    const enc = pqCrypto.encryptAtRest(raw);
    expect(enc.subarray(0, 6).equals(pqCrypto.PQ_BOX_MAGIC)).toBe(true);
    expect(pqCrypto.decryptAtRest(enc).equals(raw)).toBe(true);
    expect(pqCrypto.decryptAtRest(raw).equals(raw)).toBe(true);

    const text = 'console.log("quantum safe");';
    const encText = pqCrypto.encryptTextAtRest(text);
    expect(encText.startsWith(pqCrypto.PQ_TEXT_PREFIX)).toBe(true);
    expect(pqCrypto.decryptTextAtRest(encText)).toBe(text);
    expect(pqCrypto.decryptTextAtRest(text)).toBe(text);
  });
});
