const { authRateLimit } = require('../middleware/authRateLimit');

function attempt(limiter, email, address = '192.0.2.1', forwarded) {
  const req = { body: { email }, headers: { 'x-forwarded-for': forwarded }, socket: { remoteAddress: address } };
  const res = { set: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();
  limiter(req, res, next);
  return { res, next };
}

afterEach(() => jest.restoreAllMocks());

test('limits the same email across clients and opens its bucket after expiry', () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  const limiter = authRateLimit({ windowMs: 60_000, perIp: 10, perEmail: 2, proxyHops: 0 });
  expect(attempt(limiter, 'sample@example.test').next).toHaveBeenCalled();
  expect(attempt(limiter, ' Sample@Example.test ', '192.0.2.2').next).toHaveBeenCalled();

  const blocked = attempt(limiter, 'sample@example.test', '192.0.2.3');
  expect(blocked.next).not.toHaveBeenCalled();
  expect(blocked.res.status).toHaveBeenCalledWith(429);
  expect(blocked.res.set).toHaveBeenCalledWith('Retry-After', '60');
  expect(attempt(limiter, 'other@example.test').next).toHaveBeenCalled();

  now.mockReturnValue(61_000);
  expect(attempt(limiter, 'sample@example.test').next).toHaveBeenCalled();
});

test('uses the direct network peer by default and limits requests without emails', () => {
  const limiter = authRateLimit({ windowMs: 60_000, perIp: 1, proxyHops: 0 });
  expect(attempt(limiter, undefined, '192.0.2.1', '198.51.100.1').next).toHaveBeenCalled();
  expect(attempt(limiter, undefined, '192.0.2.1', '198.51.100.2').res.status).toHaveBeenCalledWith(429);
  expect(attempt(limiter, undefined, '192.0.2.2').next).toHaveBeenCalled();
});

test('uses the configured trusted hop and falls back to the peer if its address is invalid', () => {
  const limiter = authRateLimit({ windowMs: 60_000, perIp: 1, proxyHops: 1 });
  expect(attempt(limiter, undefined, '192.0.2.1', '203.0.113.1, 198.51.100.1').next).toHaveBeenCalled();
  expect(attempt(limiter, undefined, '192.0.2.1', '203.0.113.2, 198.51.100.1').res.status).toHaveBeenCalledWith(429);
  expect(attempt(limiter, undefined, '192.0.2.1', '198.51.100.2').next).toHaveBeenCalled();
  expect(attempt(limiter, undefined, '192.0.2.1', 'invalid').next).toHaveBeenCalled();
  expect(attempt(limiter, undefined, '192.0.2.1').res.status).toHaveBeenCalledWith(429);
});

test('limits email addresses up to the database column width', () => {
  const limiter = authRateLimit({ windowMs: 60_000, perIp: 10, perEmail: 1, proxyHops: 0 });
  const email = 'a'.repeat(242) + '@example.test';
  expect(attempt(limiter, email).next).toHaveBeenCalled();
  expect(attempt(limiter, email, '192.0.2.2').res.status).toHaveBeenCalledWith(429);
});
