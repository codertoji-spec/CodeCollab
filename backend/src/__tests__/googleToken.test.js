jest.mock('../config/db', () => ({ query: jest.fn() }));
jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));
const { generateKeyPairSync } = require('node:crypto');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const pool = require('../config/db');
process.env.JWT_SECRET = 'google-token-fixture';
process.env.GOOGLE_CLIENT_ID = 'web-client';
const { googleToken } = require('../controllers/authController');

const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
const claims = { sub: 'g-1', email: 'sample@example.test', email_verified: true, name: 'Sample User', picture: 'https://example.test/a.png' };

function idToken(changes = {}, { key = google.privateKey, ...options } = {}) {
  return jwt.sign({ ...claims, ...changes }, key, {
    algorithm: 'RS256', keyid: 'k1', audience: 'web-client', issuer: 'https://accounts.google.com', expiresIn: '1h', ...options,
  });
}

async function signIn(token) {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await googleToken({ body: { idToken: token } }, res);
  return { status: res.status.mock.calls[0]?.[0] ?? 200, body: res.json.mock.calls[0][0] };
}

beforeEach(() => {
  jest.resetAllMocks();
  axios.get.mockResolvedValue({ data: { keys: [{ ...google.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }] } });
});

test('signs in an existing Google account', async () => {
  pool.query.mockResolvedValueOnce({ rows: [{ id: 'u1', username: 'sample', is_verified: true, password_hash: 'private' }] });
  const { status, body } = await signIn(idToken());
  expect(status).toBe(200);
  expect(body).toMatchObject({ token: expect.any(String), isNew: false, user: { id: 'u1' } });
  expect(body.user.password_hash).toBeUndefined();
  expect(pool.query.mock.calls[0][1]).toEqual(['g-1']);
});

test('creates a new account', async () => {
  pool.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rowCount: 0, rows: [] }).mockResolvedValueOnce({ rows: [{ id: 'u2' }] });
  const { body } = await signIn(idToken());
  expect(body.isNew).toBe(true);
  expect(pool.query.mock.calls[2][1]).toEqual([expect.stringMatching(/^sample_user_[0-9a-f]{4}$/), claims.email, 'g-1', claims.picture]);
});

test('does not take over a password account with the same email', async () => {
  pool.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'local' }] });
  expect((await signIn(idToken())).status).toBe(409);
  expect(pool.query).toHaveBeenCalledTimes(2);
});

test.each([
  ['another app’s token', () => idToken({}, { audience: 'other-client' })],
  ['another issuer', () => idToken({}, { issuer: 'https://evil.example.test' })],
  ['an expired token', () => idToken({}, { expiresIn: -10 })],
  ['a forged signature', () => idToken({}, { key: stranger.privateKey })],
  ['an unknown key', () => idToken({}, { keyid: 'k2' })],
  ['an unverified email', () => idToken({ email_verified: false })],
  ['a symmetric algorithm', () => jwt.sign(claims, 'secret', { algorithm: 'HS256', keyid: 'k1', audience: 'web-client', issuer: 'https://accounts.google.com' })],
  ['an unsigned token', () => jwt.sign(claims, '', { algorithm: 'none', keyid: 'k1', audience: 'web-client' })],
  ['garbage', () => 'garbage'],
  ['no token', () => undefined],
])('rejects %s', async (_name, make) => {
  expect((await signIn(make())).status).toBe(401);
  expect(pool.query).not.toHaveBeenCalled();
});
