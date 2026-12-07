const { validateEnv } = require('../config/env');
const original = process.env;
beforeEach(() => {
  process.env = { ...original, NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(40), SESSION_SECRET: 'b'.repeat(40) };
});
afterEach(() => { process.env = original; });

test.each([
  ['JWT_SECRET', 'codecollab_super_secret_jwt_key_change_in_production'],
  ['SESSION_SECRET', 'change_this_to_a_different_long_random_string'],
  ['JWT_SECRET', 'short']
])('rejects an example or short production %s', (key, value) => {
  process.env[key] = value;
  expect(validateEnv).toThrow(key);
});

test('accepts independently supplied production secrets', () => {
  expect(validateEnv).not.toThrow();
});
