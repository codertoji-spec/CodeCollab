require('dotenv').config();
const { validateEnv } = require('./config/env');
validateEnv();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const WebSocket = require('ws');
const cors = require('cors');
const session = require('express-session');
const passport = require('./config/passport');
const jwt = require('jsonwebtoken');
const pool = require('./config/db');
const pqCrypto = require('./services/pqCrypto');
const { dorkGuard, noStore } = require('./middleware/dorkGuard');

const authRoutes = require('./routes/auth');
const roomRoutes = require('./routes/rooms');
const executeRoutes = require('./routes/execute');
const yjsManager = require('./services/yjsManager');
const { WEB_RUNNER_LANGS, webRunnerAvailable, reserveRun } = require('./services/executionService');
const { normalizeLang } = require('./services/langConfig');
const { normalizeChatMessage } = require('./services/chatMessage');

const app = express();
app.disable('x-powered-by');
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

const isProduction = process.env.NODE_ENV === 'production';

// ── Security & anti-indexing headers ──────────────────────────────────────────
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  next();
});

// Block common dork / scanner probes for dotfiles, backups, and config artifacts
app.use(dorkGuard);

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send('User-agent: *\nDisallow: /\n');
});

app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json({ limit: '512kb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || process.env.JWT_SECRET,
  proxy: process.env.SESSION_TRUST_PROXY === 'true',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  }
}));
app.use(passport.initialize());
app.use(passport.session());

app.use('/api/auth', noStore, authRoutes);
app.use('/api/rooms', noStore, roomRoutes);
app.use('/api/execute', noStore, executeRoutes);

app.get('/api/security/pq', (req, res) => {
  res.json({
    ...pqCrypto.SUITE_INFO,
    dsaPublicKey: pqCrypto.getDsaPublicKeyBase64Url(),
  });
});

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'connected', app: 'CodeCollab' });
  } catch (err) {
    console.error('[Health] DB check failed:', err.message);
    res.status(500).json({ status: 'error', db: 'disconnected', app: 'CodeCollab' });
  }
});

// ── Socket.io JWT auth middleware ─────────────────────────────────────────────
// Token passed in socket.auth.token (handshake) — never trust client-sent userId.
let revocationGeneration = 0;
app.on('sessions-revoked', (userId, version) => {
  revocationGeneration++;
  for (const socket of io.sockets.sockets.values()) {
    const user = socket.verifiedUser;
    if (user?.id === userId && user.token_version < version) {
      socket.emit('session-ended');
      socket.disconnect(true);
    }
  }
});
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('AUTH_MISSING'));

  let decoded;
  try {
    decoded = pqCrypto.verifySessionToken(token);
  } catch {
    return next(new Error('AUTH_INVALID'));
  }

  try {
    let generation, result;
    // A reset may commit while the handshake's SELECT is in flight.
    do {
      generation = revocationGeneration;
      result = await pool.query('SELECT id, username, email, token_version FROM users WHERE id = $1 AND is_verified IS TRUE', [decoded.userId]);
    } while (generation !== revocationGeneration);
    socket.expiresAt = decoded.exp * 1000;
    if (!result.rows[0]) return next(new Error('AUTH_USER_NOT_FOUND'));
    if (decoded.tokenVersion !== result.rows[0].token_version) return next(new Error('AUTH_REVOKED'));
    // Attach verified user to socket — cannot be spoofed by client
    socket.verifiedUser = result.rows[0];
    next();
  } catch (err) {
    console.error('[Socket auth] DB error:', err.message);
    next(new Error('AUTH_DB_ERROR'));
  }
});

// ── In-memory room metadata (language + users only — code is in Yjs/PG) ──────
const roomMeta = {};

const getOrCreateMeta = (roomId, language = 'javascript') => {
  if (!roomMeta[roomId]) {
    roomMeta[roomId] = { language, users: new Map() };
  }
  return roomMeta[roomId];
};

// ── Rate limiter for high-frequency socket events (per socket) ────────────────
const socketRateLimits = new Map();
const checkSocketRateLimit = (socketId, eventType, maxPerSecond = 50) => {
  const key = `${socketId}:${eventType}`;
  const now = Date.now();
  let record = socketRateLimits.get(key);
  if (!record || now - record.windowStart > 1000) {
    record = { windowStart: now, count: 1 };
    socketRateLimits.set(key, record);
    return true;
  }
  record.count++;
  return record.count <= maxPerSecond;
};

// Clean up socket rate limit state on disconnect
const clearSocketRateLimits = (socketId) => {
  for (const key of socketRateLimits.keys()) {
    if (key.startsWith(`${socketId}:`)) {
      socketRateLimits.delete(key);
    }
  }
};

// ── Snapshot auto-save helper ─────────────────────────────────────────────────
const AUTO_SNAPSHOT_INTERVAL = 10 * 60 * 1000; // 10 minutes
const autoSnapshotTimers = new Map();

const saveAutoSnapshot = async (roomId, code, label, savedBy = null) => {
  if (!code || !code.trim()) return;
  const encrypted = pqCrypto.encryptTextAtRest(code);
  if (savedBy) {
    await pool.query(
      'INSERT INTO code_snapshots (room_id, code, label, saved_by) VALUES ($1, $2, $3, $4)',
      [roomId, encrypted, label, savedBy]
    );
  } else {
    await pool.query(
      'INSERT INTO code_snapshots (room_id, code, label) VALUES ($1, $2, $3)',
      [roomId, encrypted, label]
    );
  }
};

const emitEncryptedOrPlain = (targetSocket, roomId, eventName, plainPayload, binary = false) => {
  if (targetSocket.pqKey) {
    const raw = binary
      ? (Buffer.isBuffer(plainPayload) ? plainPayload : Buffer.from(plainPayload))
      : Buffer.from(JSON.stringify(plainPayload), 'utf8');
    const box = pqCrypto.encryptBox(raw, targetSocket.pqKey, `codecollab-ws:${roomId}:${eventName}`);
    targetSocket.emit(eventName, { pq: true, box });
    return;
  }
  if (eventName === 'yjs-update') {
    targetSocket.emit(eventName, { update: plainPayload });
  } else {
    targetSocket.emit(eventName, plainPayload);
  }
};

const broadcastToRoom = (roomId, eventName, plainPayload, { excludeSocketId = null, binary = false } = {}) => {
  const members = io.sockets.adapter.rooms.get(roomId);
  if (!members) return;
  for (const sid of members) {
    if (excludeSocketId && sid === excludeSocketId) continue;
    const target = io.sockets.sockets.get(sid);
    if (target) emitEncryptedOrPlain(target, roomId, eventName, plainPayload, binary);
  }
};

const scheduleAutoSnapshot = (roomId) => {
  if (autoSnapshotTimers.has(roomId)) return; // already scheduled
  const timer = setInterval(async () => {
    const meta = roomMeta[roomId];
    if (!meta || meta.users.size === 0) return;
    const code = yjsManager.getText(roomId);
    if (!code.trim()) return;
    try {
      await saveAutoSnapshot(roomId, code, 'Auto-save');
      // Keep max 100 snapshots per room — delete oldest beyond limit
      await pool.query(
        `DELETE FROM code_snapshots
         WHERE id IN (
           SELECT id FROM code_snapshots
           WHERE room_id = $1
           ORDER BY saved_at DESC
           OFFSET 100
         )`,
        [roomId]
      );
      console.log(`[AutoSnapshot] Saved for room ${roomId}`);
    } catch (err) {
      console.error('[AutoSnapshot] Error:', err.message);
    }
  }, AUTO_SNAPSHOT_INTERVAL);
  autoSnapshotTimers.set(roomId, timer);
};

const clearAutoSnapshot = (roomId) => {
  if (autoSnapshotTimers.has(roomId)) {
    clearInterval(autoSnapshotTimers.get(roomId));
    autoSnapshotTimers.delete(roomId);
  }
};

// ── Socket event handlers ─────────────────────────────────────────────────────
io.on('connection', (socket) => {
  const onObjectEvent = (name, handler) => {
    socket.on(name, (payload, reply) => {
      const object = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      handler(object, typeof payload === 'function' ? payload : reply);
    });
  };
  // verifiedUser is guaranteed by middleware — no client spoofing possible
  const { id: userId, username } = socket.verifiedUser;
  const expiryTimer = setTimeout(() => {
    socket.emit('session-ended');
    socket.disconnect(true);
  }, Math.max(0, socket.expiresAt - Date.now()));
  socket.once('disconnect', () => clearTimeout(expiryTimer));
  console.log(`Socket connected: ${socket.id} (user: ${username})`);

  // Initiate NIST FIPS 203 Hybrid KEM (ML-KEM-768 + X25519) signed with ML-DSA-65
  if (process.env.JWT_SECRET) {
    try {
      const challenge = pqCrypto.createKemChallenge(socket.id);
      socket.pqChallenge = challenge;
      socket.emit('pq-kem-init', {
        publicKey: challenge.publicKey,
        signature: challenge.signature,
        dsaPublicKey: challenge.dsaPublicKey,
        suite: pqCrypto.SUITE_INFO,
      });
    } catch (err) {
      console.error('[PQ KEM init] Error:', err.message);
    }
  }

  onObjectEvent('pq-kem-exchange', ({ cipherText }, callback) => {
    const ack = typeof callback === 'function' ? callback : () => {};
    if (!checkSocketRateLimit(socket.id, 'pq-kem-exchange', 5)) return ack('rate_limited');
    if (!socket.pqChallenge || !cipherText) return ack('rejected');
    try {
      socket.pqKey = pqCrypto.deriveKemSessionKey(cipherText, socket.pqChallenge, socket.id);
      socket.pqChallenge = null;
      socket.emit('pq-ready', { active: true, suite: pqCrypto.SUITE_INFO });
      ack('ready');
    } catch (err) {
      console.error('[PQ KEM exchange] Error:', err.message);
      ack('rejected');
    }
  });

  socket.on('join-room', async (payload) => {
    try {
      if (!payload || typeof payload !== 'object') {
        return socket.emit('join-error', { message: 'Invalid payload format.' });
      }

      const { roomId } = payload;
      if (!roomId || typeof roomId !== 'string' || roomId.trim().length === 0) {
        return socket.emit('join-error', { message: 'Valid room ID required.' });
      }
      if (!checkSocketRateLimit(socket.id, 'join-room', 5)) {
        return socket.emit('join-error', { message: 'Too many join requests. Try again shortly.' });
      }

      // 1. Verify that the room actually exists
      const roomCheck = await pool.query('SELECT id, language, name FROM rooms WHERE id = $1', [roomId]);
      if (roomCheck.rows.length === 0) {
        return socket.emit('join-error', { message: 'Room does not exist.' });
      }

      // 2. Verify that the user is an authorized participant
      const partResult = await pool.query(
        'SELECT role FROM room_participants WHERE room_id = $1 AND user_id = $2',
        [roomId, userId]
      );
      if (partResult.rows.length === 0) {
        return socket.emit('join-error', { message: 'Access denied: You are not a member of this room.' });
      }

      await yjsManager.getOrCreateDoc(roomId);
      if (!socket.connected) return;

      const actualRole = partResult.rows[0].role; // 'editor' | 'viewer'

      // 3. Handle previous room cleanup if switching rooms on the same socket
      if (socket.data?.roomId && socket.data.roomId !== roomId) {
        const oldRoomId = socket.data.roomId;
        closeInteractiveRunner();
        socket.leave(oldRoomId);
        const oldMeta = roomMeta[oldRoomId];
        if (oldMeta) {
          oldMeta.users.delete(socket.id);
          yjsManager.persistDoc(oldRoomId).catch(() => {});
          if (oldMeta.users.size === 0) {
            clearAutoSnapshot(oldRoomId);
            const code = yjsManager.getText(oldRoomId);
            saveAutoSnapshot(oldRoomId, code, 'Auto-save on exit', userId)
              .catch(err => console.error('[AutoSnapshot on exit] Error:', err.message));
            delete roomMeta[oldRoomId];
          } else {
            io.to(oldRoomId).emit('users-update', Array.from(oldMeta.users.values()));
            io.to(oldRoomId).emit('user-left', { socketId: socket.id, username });
            io.to(oldRoomId).emit('cursor-remove', { socketId: socket.id });
          }
        }
      }

      // 4. Join room ONLY after verification passes
      socket.join(roomId);

      const roomLang = roomCheck.rows[0].language || 'javascript';
      const meta = getOrCreateMeta(roomId, roomLang);

      meta.users.set(socket.id, { userId, username, role: actualRole, socketId: socket.id });
      Object.assign(socket.data, { roomId, userId, username, role: actualRole });

      // Start auto-snapshot timer for this room
      scheduleAutoSnapshot(roomId);

      const yjsState = yjsManager.encodeState(roomId);

      socket.emit('room-state', {
        name: roomCheck.rows[0].name,
        language: meta.language,
        role: actualRole,
        users: Array.from(meta.users.values()),
      });

      if (yjsState) {
        if (socket.pqKey) {
          const box = pqCrypto.encryptBox(Buffer.from(yjsState), socket.pqKey, `codecollab-ws:${roomId}:yjs-init`);
          socket.emit('yjs-init', { pq: true, box });
        } else {
          socket.emit('yjs-init', Buffer.from(yjsState));
        }
      }

      socket.to(roomId).emit('user-joined', { socketId: socket.id, userId, username, role: actualRole });
      io.to(roomId).emit('users-update', Array.from(meta.users.values()));
    } catch (e) {
      console.error('[Socket join-room] error:', e.message);
      socket.emit('join-error', { message: 'An internal error occurred while joining the room.' });
    }
  });

  onObjectEvent('yjs-update', ({ roomId, update, pq, box }, callback) => {
    const acknowledge = typeof callback === 'function' ? callback : () => {};
    // 1. Verify socket is joined to this room
    if (!roomId || !socket.data?.roomId || socket.data.roomId !== roomId) return acknowledge('rejected');
    if (!checkSocketRateLimit(socket.id, 'yjs-update', 100)) return acknowledge('retry');

    const meta = roomMeta[roomId];
    if (!meta) return acknowledge('rejected');
    const user = meta.users.get(socket.id);

    // 2. Strict authorization: user must be editor AND the verified socket user
    if (!user || user.role !== 'editor' || user.userId !== userId) return acknowledge('rejected');

    try {
      let updateBytes;
      if (pq === true && box) {
        if (!socket.pqKey) return acknowledge('rejected');
        updateBytes = pqCrypto.decryptBox(box, socket.pqKey, `codecollab-ws:${roomId}:yjs-update`);
        if (!updateBytes) return acknowledge('rejected');
      } else {
        if (!update) return acknowledge('rejected');
        updateBytes = Buffer.isBuffer(update) ? update : Buffer.from(update);
      }

      // Prevent oversized single update payload abuse (> 500KB)
      if (updateBytes.length > 500 * 1024) return acknowledge('rejected');

      yjsManager.applyUpdate(roomId, updateBytes, acknowledge);
      broadcastToRoom(roomId, 'yjs-update', updateBytes, { excludeSocketId: socket.id, binary: true });
    } catch (err) {
      acknowledge('rejected');
      console.error(`[Socket yjs-update] Error for room ${roomId}:`, err.message);
    }
  });

  onObjectEvent('language-change', ({ roomId, language }) => {
    // 1. Verify socket is in room
    if (!roomId || !socket.data?.roomId || socket.data.roomId !== roomId) return;
    if (!language || typeof language !== 'string') return;
    if (!checkSocketRateLimit(socket.id, 'language-change', 5)) return;

    const meta = roomMeta[roomId];
    if (!meta) return;
    const user = meta.users.get(socket.id);

    // 2. Editors only
    if (!user || user.role !== 'editor' || user.userId !== userId) return;

    meta.language = language;
    socket.to(roomId).emit('language-update', { language });

    // Auto-snapshot on language change
    const code = yjsManager.getText(roomId);
    saveAutoSnapshot(roomId, code, `Before switch to ${language}`, userId)
      .catch(err => console.error('[Snapshot] language-change error:', err.message));

    pool.query('UPDATE rooms SET language = $1 WHERE id = $2', [language, roomId])
      .catch(err => console.error('[DB] Error updating room language:', err.message));
  });

  onObjectEvent('cursor-move', ({ roomId, position, selection }) => {
    if (!roomId || !socket.data?.roomId || socket.data.roomId !== roomId) return;
    if (!checkSocketRateLimit(socket.id, 'cursor-move', 60)) return;

    // username from verified socket, never client payload
    socket.to(roomId).emit('cursor-update', { socketId: socket.id, username, position, selection });
  });

  socket.on('chat-message', (payload, reply) => {
    const ack = typeof reply === 'function' ? reply : () => {};
    const { roomId, pq, box } = payload || {};
    if (!roomId || socket.data?.roomId !== roomId) return ack('Join the room before sending a message.');
    if (!checkSocketRateLimit(socket.id, 'chat-message', 10)) return ack('Too many messages. Try again shortly.');

    let rawMessage = payload;
    if (pq === true && box) {
      if (!socket.pqKey) return ack('Reconnect to send this message.');
      try {
        const plain = pqCrypto.decryptBox(box, socket.pqKey, `codecollab-ws:${roomId}:chat-message`);
        if (!plain) return ack('Could not read this message.');
        rawMessage = JSON.parse(plain.toString('utf8'));
      } catch {
        return ack('Could not read this message.');
      }
    }

    const message = normalizeChatMessage(rawMessage);
    if (!message) return ack('The message or attachment is invalid.');

    broadcastToRoom(roomId, 'chat-message', {
      socketId: socket.id,
      username,
      ...message,
      timestamp: new Date().toISOString(),
    });
    ack();
  });

  onObjectEvent('typing', ({ roomId, isTyping }) => {
    if (!roomId || !socket.data?.roomId || socket.data.roomId !== roomId) return;
    if (!checkSocketRateLimit(socket.id, 'typing', 20)) return;

    socket.to(roomId).emit('typing-update', { socketId: socket.id, username, isTyping: Boolean(isTyping) });
  });

  onObjectEvent('execution-result', ({ roomId, result }) => {
    // Prevent client-spoofed execution results: only editors joined to this room can broadcast
    if (!roomId || !socket.data?.roomId || socket.data.roomId !== roomId) return;
    if (!checkSocketRateLimit(socket.id, 'execution-result', 5)) return;
    const meta = roomMeta[roomId];
    if (!meta) return;
    const user = meta.users.get(socket.id);
    if (!user || user.role !== 'editor') return;

    // Validate result shape
    if (!result || typeof result !== 'object') return;
    const safeResult = {
      output: typeof result.output === 'string' ? result.output.slice(0, 100_000) : '',
      error: typeof result.error === 'string' ? result.error.slice(0, 10_000) : '',
      compilerMessage: typeof result.compilerMessage === 'string' ? result.compilerMessage.slice(0, 50_000) : '',
      exitCode: Number.isInteger(result.exitCode) ? result.exitCode : null,
      signal: typeof result.signal === 'string' ? result.signal.slice(0, 32) : null,
      runner: result.runner === 'web' ? 'web' : result.runner === 'jdoodle' ? 'jdoodle' : undefined,
    };

    socket.to(roomId).emit('execution-result', safeResult);
  });

  const closeInteractiveRunner = () => {
    const ws = socket.data?.interactiveRunnerWs;
    if (ws) {
      socket.data.interactiveRunnerWs = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'kill' }));
        }
        ws.close();
      } catch {}
    }
  };

  onObjectEvent('interactive-run-start', ({ roomId, language: rawLang, code, stdin = '' }) => {
    if (!roomId || !socket.data?.roomId || socket.data.roomId !== roomId) return;
    const meta = roomMeta[roomId];
    if (!meta) return;
    const user = meta.users.get(socket.id);
    if (!user || user.role !== 'editor') return;

    const language = normalizeLang(rawLang);
    if (!language || !WEB_RUNNER_LANGS.has(language)) {
      socket.emit('interactive-run-event', { type: 'error', error: 'Run on Web does not support this language.' });
      socket.emit('interactive-run-event', { type: 'exit', exitCode: 1 });
      return;
    }
    if (typeof code !== 'string' || !code.trim() || code.length > 100_000) {
      socket.emit('interactive-run-event', { type: 'error', error: 'code must be a non-empty string up to 100000 chars' });
      socket.emit('interactive-run-event', { type: 'exit', exitCode: 1 });
      return;
    }

    if (!webRunnerAvailable()) {
      socket.emit('interactive-run-event', { type: 'error', error: 'Web Runner is unavailable.' });
      socket.emit('interactive-run-event', { type: 'exit', exitCode: 1 });
      return;
    }

    let wsUrl;
    try {
      const parsed = new URL(process.env.CPP_WEB_RUNNER_URL.trim());
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid runner protocol');
      parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}/ws`;
      wsUrl = parsed.toString();
    } catch {
      socket.emit('interactive-run-event', { type: 'error', error: 'Invalid CPP_WEB_RUNNER_URL' });
      socket.emit('interactive-run-event', { type: 'exit', exitCode: 1 });
      return;
    }

    const releaseRun = reserveRun(userId);
    if (!releaseRun) {
      socket.emit('interactive-run-event', { type: 'error', error: 'Execution is busy. Try again shortly.' });
      socket.emit('interactive-run-event', { type: 'exit', exitCode: 1 });
      return;
    }
    let ws;
    try {
      ws = new WebSocket(wsUrl, {
        headers: { 'X-Runner-Secret': process.env.CPP_WEB_RUNNER_SECRET },
        handshakeTimeout: 15_000,
        maxPayload: 512 * 1024,
      });
    } catch {
      releaseRun();
      socket.emit('interactive-run-event', { type: 'error', error: 'Web Runner connection failed.' });
      socket.emit('interactive-run-event', { type: 'exit', exitCode: 1 });
      return;
    }
    socket.data.interactiveRunnerWs = ws;
    let exited = false;
    const deadline = setTimeout(() => ws.terminate(), 90_000);

    ws.on('open', () => {
      if (socket.data.interactiveRunnerWs !== ws) return;
      ws.send(JSON.stringify({
        type: 'start',
        language,
        code,
        stdin: typeof stdin === 'string' ? stdin.slice(0, 10_000) : '',
      }));
    });

    ws.on('message', (raw) => {
      if (socket.data.interactiveRunnerWs !== ws) return;
      try {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg.type === 'exit') {
          exited = true;
          if (ws.stopRequested && msg.signal === 'SIGKILL') msg.stopped = true;
          socket.data.interactiveRunnerWs = null;
          releaseRun();
          ws.close();
        }
        socket.emit('interactive-run-event', msg);
      } catch {}
    });

    ws.on('error', (err) => {
      if (socket.data.interactiveRunnerWs !== ws) return;
      socket.emit('interactive-run-event', { type: 'error', error: `Web Runner is unreachable (${err.message}).` });
      if (!exited) {
        exited = true;
        socket.emit('interactive-run-event', { type: 'exit', exitCode: 1 });
      }
    });

    ws.on('close', () => {
      clearTimeout(deadline);
      releaseRun();
      if (socket.data.interactiveRunnerWs === ws) {
        socket.data.interactiveRunnerWs = null;
        if (!exited) {
          exited = true;
          socket.emit('interactive-run-event', { type: 'exit', exitCode: null });
        }
      }
    });
  });

  onObjectEvent('interactive-run-stdin', ({ data }) => {
    const ws = socket.data?.interactiveRunnerWs;
    if (ws && ws.readyState === WebSocket.OPEN && typeof data === 'string' &&
        ws.bufferedAmount < 64 * 1024 && checkSocketRateLimit(socket.id, 'interactive-run-stdin', 10)) {
      ws.send(JSON.stringify({ type: 'stdin', data: data.slice(0, 10_000) }));
    }
  });

  socket.on('interactive-run-eof', () => {
    const ws = socket.data?.interactiveRunnerWs;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'eof' }));
    }
  });

  socket.on('interactive-run-kill', () => {
    const ws = socket.data?.interactiveRunnerWs;
    if (!ws || ws.stopRequested) return;
    // The current Render runner only listens for kill after compilation.
    if (process.env.CPP_WEB_RUNNER_ISOLATED !== 'true' || ws.readyState === WebSocket.CONNECTING) {
      closeInteractiveRunner();
      socket.emit('interactive-run-event', { type: 'exit', exitCode: null, stopped: true });
      return;
    }
    ws.stopRequested = true;
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'kill' }));
  });

  onObjectEvent('leave-room', async ({ roomId }) => {
    if (!roomId || !socket.data?.roomId || socket.data.roomId !== roomId) return;
    closeInteractiveRunner();
    const meta = roomMeta[roomId];
    if (meta) {
      meta.users.delete(socket.id);
      try {
        await yjsManager.persistDoc(roomId);
      } catch (err) {
        console.error(`[leave-room] Persist error for room ${roomId}:`, err.message);
      }

      if (meta.users.size === 0) {
        clearAutoSnapshot(roomId);
        const code = yjsManager.getText(roomId);
        saveAutoSnapshot(roomId, code, 'Auto-save on exit', userId)
          .catch(err => console.error('[AutoSnapshot on exit] Error:', err.message));
        delete roomMeta[roomId];
      } else {
        io.to(roomId).emit('users-update', Array.from(meta.users.values()));
        io.to(roomId).emit('user-left', { socketId: socket.id, username });
        io.to(roomId).emit('cursor-remove', { socketId: socket.id });
      }
    }
    socket.leave(roomId);
    socket.data.roomId = null;
  });

  socket.on('disconnect', async () => {
    closeInteractiveRunner();
    socket.pqKey = null;
    socket.pqChallenge = null;
    clearSocketRateLimits(socket.id);
    const { roomId } = socket.data || {};
    if (!roomId) return;
    const meta = roomMeta[roomId];
    if (meta) {
      meta.users.delete(socket.id);

      // Always persist state to DB immediately on disconnect
      try {
        await yjsManager.persistDoc(roomId);
      } catch (err) {
        console.error(`[Socket disconnect] Persist error for room ${roomId}:`, err.message);
      }

      if (meta.users.size === 0) {
        clearAutoSnapshot(roomId);
        const code = yjsManager.getText(roomId);
        saveAutoSnapshot(roomId, code, 'Auto-save on exit', userId)
          .catch(err => console.error('[AutoSnapshot on exit] Error:', err.message));
        delete roomMeta[roomId];
      } else {
        io.to(roomId).emit('users-update', Array.from(meta.users.values()));
        io.to(roomId).emit('user-left', { socketId: socket.id, username });
        io.to(roomId).emit('cursor-remove', { socketId: socket.id });
      }
    }
    console.log(`Socket disconnected: ${socket.id} (user: ${username})`);
  });
});

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

// ── Global error handler ──────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  console.error('[Unhandled Error]', err.message);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status === 500 ? 'Internal Server Error' : err.message });
});

// ── Graceful shutdown ─────────────────────────────────────────────────────────
let shuttingDown = false;
const shutdown = async (sig) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${sig} — flushing Yjs state to DB…`);
  for (const timer of autoSnapshotTimers.values()) clearInterval(timer);
  await new Promise(resolve => io.close(resolve));
  for (;;) {
    try {
      await yjsManager.persistAll();
      break;
    } catch (err) {
      console.error('[Shutdown] Flush failed, retrying in 5 seconds:', err.message);
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
  await pool.end();
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

const PORT = process.env.PORT || 5000;
pool.ensureSchema().then(() => {
  server.listen(PORT, process.env.BIND_ADDRESS, () => console.log(`🚀 CodeCollab server running on port ${PORT}`));
}).catch(async err => {
  console.error('[Startup] PostgreSQL schema unavailable:', err.message);
  await pool.end();
  process.exitCode = 1;
});
