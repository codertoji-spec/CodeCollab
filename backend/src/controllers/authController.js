const { randomInt } = require('node:crypto');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const axios = require('axios');
const pqCrypto = require('../services/pqCrypto');
const { verifyGoogleIdToken, findOrCreateGoogleUser } = require('../services/googleIdentity');

const { invalidateUserTokens } = require('../middleware/auth');

const generateToken = (userId, tokenVersion = 1) => {
  return pqCrypto.signSessionToken({ userId, tokenVersion }, '7d');
};

const resetSecret = (passwordHash) => {
  if (!process.env.JWT_SECRET) throw new Error('Missing JWT signing secret');
  return process.env.JWT_SECRET + passwordHash;
};

function publicProfile({ id, username, email, avatar_url, created_at, is_verified }) {
  return { id, username, email, avatar_url, created_at, is_verified };
}

const register = async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'All fields required' });
  }
  try {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1 OR username = $2', [email, username]);
    if (existing.rows[0]) {
      return res.status(409).json({ error: 'Email or username already exists' });
    }
    const hash = await pqCrypto.hashPassword(password);
    
    // Generate 6 digit OTP
    const otp = randomInt(100000, 1000000).toString();
    const otp_expires_at = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    const result = await pool.query(
      'INSERT INTO users (username, email, password_hash, is_verified, otp, otp_expires_at) VALUES ($1, $2, $3, false, $4, $5) RETURNING id, username, email, avatar_url, created_at',
      [username, email, hash, otp, otp_expires_at]
    );
    const user = result.rows[0];

    // Send OTP via Brevo
    try {
      await axios.post(
        'https://api.brevo.com/v3/smtp/email',
        {
          sender: { 
            email: process.env.EMAIL_USER || 'codecollab.noreply@gmail.com', 
            name: 'CodeCollab' 
          },
          to: [{ email }],
          subject: 'Verify your CodeCollab Account',
          htmlContent: `<p>Hello,</p><p>Your verification code is: <strong>${otp}</strong></p><p>This code will expire in 10 minutes.</p>`
        },
        {
          headers: {
            'api-key': process.env.BREVO_API_KEY,
            'Content-Type': 'application/json'
          }
        }
      );
    } catch (error) {
      console.error('Brevo error sending OTP:', error.response?.data || error.message);
      return res.status(503).json({ error: 'Account created. Email delivery failed. Request another verification code.', requireOtp: true });
    }

    res.status(201).json({ message: 'OTP sent to email', requireOtp: true, email: user.email });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const login = async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' });
  }
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });
    if (!user.password_hash) return res.status(401).json({ error: 'Please use Google sign-in' });
    const valid = await pqCrypto.verifyPassword(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid email or password' });
    
    if (user.is_verified !== true) {
       return res.status(403).json({ error: 'Account not verified', requireOtp: true, email: user.email });
    }

    if (pqCrypto.needsPasswordUpgrade(user.password_hash)) {
      const upgradedHash = await pqCrypto.hashPassword(password);
      await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [upgradedHash, user.id]).catch(() => {});
    }

    const token = generateToken(user.id, user.token_version || 1);
    res.json({ token, user: publicProfile(user) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const verifyOtp = async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res.status(400).json({ error: 'Email and OTP required' });
  }

  try {
    if (typeof email !== 'string' || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Enter a six-digit verification code' });
    }
    // PostgreSQL rechecks the predicate after a concurrent update commits.
    const result = await pool.query(
      `UPDATE users SET otp_attempts = otp_attempts + 1, is_verified = (otp = $2),
         otp_expires_at = CASE WHEN otp = $2 THEN NULL ELSE otp_expires_at END,
         otp = CASE WHEN otp = $2 THEN NULL ELSE otp END
       WHERE email = $1 AND is_verified IS NOT TRUE AND otp IS NOT NULL
         AND otp_expires_at > NOW() AND otp_attempts < 5
       RETURNING id, username, email, avatar_url, created_at, is_verified, token_version`,
      [email, otp]
    );
    const user = result.rows[0];
    if (!user?.is_verified) return res.status(400).json({ error: 'Invalid or expired code. Request a new code if needed.' });
    const { token_version, ...safeUser } = user;
    const token = generateToken(user.id, token_version || 1);
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error('Verify OTP error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const resendOtp = async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Email required' });
  }

  try {
    const result = await pool.query('SELECT id, username, is_verified FROM users WHERE email = $1', [email]);
    const user = result.rows[0];

    if (!user) {
      return res.status(400).json({ error: 'User not found' });
    }
    
    if (user.is_verified) {
      return res.status(400).json({ error: 'Account already verified' });
    }

    const otp = randomInt(100000, 1000000).toString();
    const otp_expires_at = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    const issued = await pool.query(
      `UPDATE users SET otp = $1, otp_expires_at = $2, otp_attempts = 0 WHERE email = $3
       AND is_verified IS NOT TRUE AND (otp_expires_at IS NULL OR otp_expires_at <= NOW() + interval '9 minutes')`,
      [otp, otp_expires_at, email]
    );

    if (!issued.rowCount) return res.status(429).json({ error: 'Wait a minute before requesting another code.' });

    // Send OTP via Brevo
    try {
      await axios.post(
        'https://api.brevo.com/v3/smtp/email',
        {
          sender: { 
            email: process.env.EMAIL_USER || 'codecollab.noreply@gmail.com', 
            name: 'CodeCollab' 
          },
          to: [{ email }],
          subject: 'Your new verification code',
          htmlContent: `<p>Hello,</p><p>Your new verification code is: <strong>${otp}</strong></p><p>This code will expire in 10 minutes.</p>`
        },
        {
          headers: {
            'api-key': process.env.BREVO_API_KEY,
            'Content-Type': 'application/json'
          }
        }
      );
    } catch (error) {
      console.error('Brevo error sending OTP:', error.response?.data || error.message);
      return res.status(500).json({ error: 'Failed to send OTP email' });
    }

    res.json({ message: 'OTP resent successfully' });
  } catch (err) {
    console.error('Resend OTP error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const getMe = async (req, res) => {
  res.json({ user: publicProfile(req.user) });
};

const googleCallback = (req, res) => {
  const token = generateToken(req.user.id, req.user.token_version || 1);
  const isNew = req.user.isNewGoogleUser ? '&isNew=true' : '';
  res.redirect(`${process.env.CLIENT_URL}/auth/google/success#token=${token}${isNew}`);
};

/** Android sign-in: exchanges a Google ID token for a CodeCollab session. */
const googleToken = async (req, res) => {
  try {
    const profile = await verifyGoogleIdToken(req.body?.idToken);
    if (!profile) return res.status(401).json({ error: 'Google sign-in could not be verified. Try again.' });
    const { user, reason } = await findOrCreateGoogleUser(profile);
    if (reason === 'claimed') return res.status(409).json({ error: 'This email already has a password account. Sign in with your password.' });
    if (!user) return res.status(403).json({ error: 'This account is not verified.' });
    res.json({
      token: generateToken(user.id, user.token_version || 1),
      user: publicProfile(user),
      isNew: user.isNewGoogleUser === true,
    });
  } catch (err) {
    console.error('Google token sign-in error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
};

const setUsername = async (req, res) => {
  const { username } = req.body;
  if (!username) {
    return res.status(400).json({ error: 'Username is required' });
  }
  try {
    const existing = await pool.query('SELECT id FROM users WHERE username = $1 AND id != $2', [username, req.user.id]);
    if (existing.rows[0]) {
      return res.status(409).json({ error: 'Username already exists' });
    }
    await pool.query('UPDATE users SET username = $1 WHERE id = $2', [username, req.user.id]);
    res.json({ message: 'Username updated successfully' });
  } catch (err) {
    console.error('Set username error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};


const forgotPassword = async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }
  
  try {
    const result = await pool.query('SELECT id, password_hash FROM users WHERE email = $1', [email]);
    if (!result.rows[0]) {
      return res.status(200).json({ message: 'If an account exists, a reset link has been sent.' });
    }
    
    const user = result.rows[0];
    const secret = resetSecret(user.password_hash);
    const resetToken = jwt.sign({ userId: user.id }, secret, { algorithm: 'HS512', expiresIn: '15m' });
    const resetLink = `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset-password?token=${resetToken}`;
    
    try {
      await axios.post(
        'https://api.brevo.com/v3/smtp/email',
        {
          sender: { 
            email: process.env.EMAIL_USER || 'codecollab.noreply@gmail.com', 
            name: 'CodeCollab' 
          },
          to: [{ email }],
          subject: 'Reset your CodeCollab Password',
          htmlContent: `<p>Hello,</p><p>You requested a password reset. Click the link below to reset your password:</p><p><a href="${resetLink}">Reset Password</a></p><p>If you didn't request this, you can safely ignore this email.</p>`
        },
        {
          headers: {
            'api-key': process.env.BREVO_API_KEY,
            'Content-Type': 'application/json'
          }
        }
      );
    } catch (error) {
      console.error('Brevo error:', error.response?.data || error.message);
      return res.status(500).json({ error: 'Failed to send reset email' });
    }
    
    res.status(200).json({ message: 'Reset link sent to your email.' });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const resetPassword = async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) {
    return res.status(400).json({ error: 'Token and new password required' });
  }
  
  try {
    const unverifiedPayload = jwt.decode(token);
    if (!unverifiedPayload || !unverifiedPayload.userId) {
      return res.status(400).json({ error: 'Invalid reset token' });
    }

    const userResult = await pool.query('SELECT password_hash FROM users WHERE id = $1', [unverifiedPayload.userId]);
    const user = userResult.rows[0];
    if (!user) {
      return res.status(400).json({ error: 'Invalid reset token' });
    }

    const secret = resetSecret(user.password_hash);
    const decoded = jwt.verify(token, secret, { algorithms: ['HS512', 'HS256'] });
    
    const hash = await pqCrypto.hashPassword(newPassword);
    
    // Increment token_version to invalidate all existing 7-day JWT sessions
    const changed = await pool.query(
      'UPDATE users SET password_hash = $1, token_version = COALESCE(token_version, 1) + 1 WHERE id = $2 AND password_hash = $3 RETURNING token_version',
      [hash, decoded.userId, user.password_hash]
    );
    if (!changed.rowCount) return res.status(400).json({ error: 'Reset link has already been used' });
    
    // Clear any currently cached tokens for this user
    invalidateUserTokens(decoded.userId);
    req.app.emit('sessions-revoked', decoded.userId, changed.rows[0].token_version);
    
    res.status(200).json({ message: 'Password updated successfully' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(400).json({ error: 'Invalid, expired, or already used reset token' });
  }
};

module.exports = { register, login, verifyOtp, resendOtp, getMe, googleCallback, googleToken, setUsername, forgotPassword, resetPassword };
