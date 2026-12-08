const { randomBytes } = require('node:crypto');
const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const pqCrypto = require('../services/pqCrypto');
const pool = require('./db');

passport.use(new LocalStrategy(
  { usernameField: 'email' },
  async (email, password, done) => {
    try {
      const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      const user = result.rows[0];
      if (!user) return done(null, false, { message: 'Invalid email or password' });
      if (!user.password_hash) return done(null, false, { message: 'Please use Google sign-in for this account' });
      const valid = await pqCrypto.verifyPassword(password, user.password_hash);
      if (!valid || user.is_verified !== true) return done(null, false, { message: 'Invalid email or password' });
      return done(null, user);
    } catch (err) {
      return done(err);
    }
  }
));

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID !== 'your_google_client_id_here') {
  passport.use(new GoogleStrategy(
    {
      state: true,
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: `${process.env.SERVER_URL}/api/auth/google/callback`,
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const address = profile.emails?.find(entry => entry.verified === true && entry.value);
        if (!address || !profile.id) return done(null, false);
        const email = address.value;
        const avatarUrl = profile.photos?.[0]?.value;
        const existing = await pool.query('SELECT * FROM users WHERE google_id = $1', [profile.id]);
        if (existing.rows[0]) return done(null, existing.rows[0].is_verified === true && existing.rows[0]);
        // A matching address alone does not authorize linking a second credential.
        const claimed = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
        if (claimed.rowCount) return done(null, false);
        const username = profile.displayName.replace(/\s+/g, '_').toLowerCase() + '_' + randomBytes(2).toString('hex');
        const newUser = await pool.query(
          'INSERT INTO users (username, email, google_id, avatar_url, is_verified) VALUES ($1, $2, $3, $4, true) RETURNING *',
          [username, email, profile.id, avatarUrl]
        );
        const user = newUser.rows[0];
        user.isNewGoogleUser = true;
        return done(null, user);
      } catch (err) {
        return done(err);
      }
    }
  ));
}

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
    done(null, result.rows[0]);
  } catch (err) {
    done(err);
  }
});

module.exports = passport;
