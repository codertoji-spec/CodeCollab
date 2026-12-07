const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Existing deployments may predate these two columns. Avoid taking DDL locks
// on ordinary connections once the schema has been upgraded.
pool.ensureSchema = async () => {
  try {
    await pool.query('SELECT token_version, otp_attempts FROM users LIMIT 0; SELECT role FROM room_participants LIMIT 0');
  } catch (err) {
    if (err.code !== '42703') throw err;
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT DEFAULT 1;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_attempts INT NOT NULL DEFAULT 0;
      ALTER TABLE room_participants ADD COLUMN IF NOT EXISTS role VARCHAR(10) DEFAULT 'viewer'`);
  }
};

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

module.exports = pool;
