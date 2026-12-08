const { dorkGuard, noStore } = require('../middleware/dorkGuard');

const mockRes = () => {
  const headers = {};
  const res = {
    setHeader: (k, v) => { headers[k] = v; },
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    headers,
  };
  return res;
};

describe('Google Dork & Scanner Probe Guard (dorkGuard)', () => {
  test.each([
    '/.env',
    '/.env.production',
    '/backend/.env',
    '/.git/config',
    '/schema.sql',
    '/docker-compose.yml',
    '/assets/index.js.map',
    '/debug.log',
    '/backup.bak',
    '/private.pem',
    '/wp-admin/install.php',
    '/phpinfo',
  ])('returns uniform 404 for dork probe path %s', (probePath) => {
    const res = mockRes();
    const next = jest.fn();
    dorkGuard({ path: probePath }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: 'Not Found' });
  });

  test.each([
    '/api/health',
    '/api/auth/login',
    '/api/rooms/list',
    '/api/security/pq',
    '/.well-known/security.txt',
    '/robots.txt',
  ])('allows legitimate path %s', (validPath) => {
    const res = mockRes();
    const next = jest.fn();
    dorkGuard({ path: validPath }, res, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('noStore sets Cache-Control: no-store header', () => {
    const res = mockRes();
    const next = jest.fn();
    noStore({}, res, next);
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(next).toHaveBeenCalledTimes(1);
  });
});
