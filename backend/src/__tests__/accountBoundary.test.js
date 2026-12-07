jest.mock('../config/db', () => ({ query: jest.fn() }));
jest.mock('axios', () => ({ post: jest.fn() }));
const pool = require('../config/db');
const axios = require('axios');
const { register, googleCallback } = require('../controllers/authController');
const passport = require('passport');
process.env.JWT_SECRET = 'account-boundary-fixture';
process.env.CLIENT_URL = 'http://localhost';
process.env.GOOGLE_CLIENT_ID = 'fixture';
process.env.GOOGLE_CLIENT_SECRET = 'fixture';
require('../config/passport');

afterEach(() => jest.resetAllMocks());

test('OAuth redirect keeps the session out of the request URL query', () => {
  const res = { redirect: jest.fn() };
  googleCallback({ user: { id: 'fixture' } }, res);
  const url = new URL(res.redirect.mock.calls[0][0]);
  expect(url.search).toBe('');
  expect(new URLSearchParams(url.hash.slice(1)).get('token')).toBeTruthy();
});

test('an unverified provider email cannot identify a local account', async () => {
  const done = jest.fn();
  await passport._strategy('google')._verify('', '', {
    id: 'fixture', emails: [{ value: 'sample@example.test', verified: false }], photos: []
  }, done);
  expect(pool.query).not.toHaveBeenCalled();
  expect(done).toHaveBeenCalledWith(null, false);
});

test('registration delivery failure offers verification recovery', async () => {
  pool.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ email: 'sample@example.test' }] });
  axios.post.mockRejectedValue(new Error('fixture mail unavailable'));
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await register({ body: { username: 'Sample', email: 'sample@example.test', password: 'sample-password' } }, res);
  expect(res.status).toHaveBeenCalledWith(503);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ requireOtp: true, error: expect.any(String) }));
});

test('matching email cannot silently attach a new Google identity to an existing account', async () => {
  pool.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'local' }] });
  const done = jest.fn();
  await passport._strategy('google')._verify('', '', {
    id: 'new-google-id', emails: [{ value: 'sample@example.test', verified: true }]
  }, done);
  expect(done).toHaveBeenCalledWith(null, false);
  expect(pool.query).toHaveBeenCalledTimes(2);
});
