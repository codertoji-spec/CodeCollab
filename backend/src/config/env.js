/**
 * env.js — Environment variable validation.
 * Fails safely and informs developers when critical configuration is missing.
 */
const requiredEnv = ['JWT_SECRET'];

const validateEnv = () => {
  const missing = requiredEnv.filter(k => !process.env[k]);
  if (missing.length > 0) {
    const errorMsg = `[Config Error] Missing required environment variable(s): ${missing.join(', ')}`;
    console.error(errorMsg);
    if (process.env.NODE_ENV === 'production') {
      throw new Error(errorMsg);
    }
  }
  if (process.env.NODE_ENV === 'production') {
    const publicExamples = new Set([
      'codecollab_super_secret_jwt_key_change_in_production',
      'codecollab_session_secret_change_in_production',
      'change_this_to_a_long_random_string',
      'change_this_to_a_different_long_random_string',
    ]);
    for (const key of ['JWT_SECRET', 'SESSION_SECRET']) {
      const value = process.env[key];
      if (!value || value.length < 32 || publicExamples.has(value)) {
        throw new Error(`[Config Error] Set ${key} to a private random secret of at least 32 characters`);
      }
    }
  }
};

module.exports = { validateEnv };
