const pool = require('../config/db');
const { randomInt } = require('node:crypto');
const yjsManager = require('../services/yjsManager');
const pqCrypto = require('../services/pqCrypto');

const SNAPSHOT_LIMIT = 100; // max snapshots per room

const generateCode = (length = 6) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < length; i++) code += chars.charAt(randomInt(chars.length));
  return code;
};

const createRoom = async (req, res) => {
  const { name, language } = req.body;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) return res.status(400).json({ error: 'Room name must contain 1 to 100 characters' });

  try {
    let roomCode, viewCode, exists;
    do {
      roomCode = generateCode(6);
      exists = await pool.query('SELECT id FROM rooms WHERE room_code = $1 OR view_code = $1', [roomCode]);
    } while (exists.rows[0]);

    do {
      viewCode = 'V' + generateCode(6);
      exists = await pool.query('SELECT id FROM rooms WHERE view_code = $1', [viewCode]);
    } while (exists.rows[0]);

    const result = await pool.query(
      `WITH room AS (
         INSERT INTO rooms (name, room_code, view_code, language, created_by)
         VALUES ($1,$2,$3,$4,$5) RETURNING id, name, room_code, view_code, language, created_by, created_at
       ), membership AS (
         INSERT INTO room_participants (room_id, user_id, role)
         SELECT id, created_by, 'editor' FROM room
       ) SELECT * FROM room`,
      [name.trim(), roomCode, viewCode, language || 'javascript', req.user.id]
    );
    const room = result.rows[0];
    res.status(201).json({ room });
  } catch (err) {
    console.error('Create room error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const getInvitations = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT room_code, view_code FROM rooms WHERE id=$1 AND created_by=$2',
      [req.params.roomId, req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Invitations unavailable' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Invitation lookup failed:', err.message);
    res.status(500).json({ error: 'Could not load invitations' });
  }
};

const rotateInvitations = async (req, res) => {
  const { expectedViewCode } = req.body;
  if (typeof expectedViewCode !== 'string') return res.status(400).json({ error: 'Current viewer code required' });
  try {
    const result = await pool.query(
      `UPDATE rooms SET room_code=$1, view_code=$2
       WHERE id=$3 AND created_by=$4 AND view_code=$5 AND room_code<>$1 AND view_code<>$2
       RETURNING room_code, view_code`,
      ['E' + generateCode(8), 'V' + generateCode(8), req.params.roomId, req.user.id, expectedViewCode]
    );
    if (!result.rowCount) return res.status(409).json({ error: 'Only the creator can replace current invitations. Refresh the room and retry.' });
    return res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Code collision. Retry replacement.' });
    console.error('Invitation replacement failed:', err.message);
    return res.status(500).json({ error: 'Could not replace invitations' });
  }
};

const joinRoom = async (req, res) => {
  const { code } = req.body;
  if (typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'Room code required' });

  try {
    const editResult = await pool.query('SELECT id, name, language, created_by, created_at FROM rooms WHERE room_code = $1', [code.toUpperCase()]);
    if (editResult.rows[0]) {
      const room = editResult.rows[0];
      await pool.query(
        `INSERT INTO room_participants (room_id, user_id, role) VALUES ($1, $2, 'editor')
         ON CONFLICT (room_id, user_id) DO UPDATE SET role = 'editor'`,
        [room.id, req.user.id]
      );
      return res.json({ room, role: 'editor' });
    }
    const viewResult = await pool.query('SELECT id, name, language, created_by, created_at FROM rooms WHERE view_code = $1', [code.toUpperCase()]);
    if (viewResult.rows[0]) {
      const room = viewResult.rows[0];
      await pool.query(
        `INSERT INTO room_participants (room_id, user_id, role) VALUES ($1, $2, 'viewer')
         ON CONFLICT (room_id, user_id) DO UPDATE SET role = 'viewer'`,
        [room.id, req.user.id]
      );
      return res.json({ room, role: 'viewer' });
    }
    res.status(404).json({ error: 'Room not found. Check your code and try again.' });
  } catch (err) {
    console.error('Join room error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const listRooms = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT r.id, r.name, r.language, r.created_by, r.created_at, u.username as creator_name
       FROM rooms r LEFT JOIN users u ON r.created_by = u.id
       WHERE r.created_by = $1 ORDER BY r.created_at DESC LIMIT 20`,
      [req.user.id]
    );
    res.json({ rooms: result.rows });
  } catch (err) {
    console.error('List rooms error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

/**
 * Save a code snapshot and enforce SNAPSHOT_LIMIT per room.
 * Returns the new snapshot and the updated total count.
 */
const saveSnapshot = async (req, res) => {
  const { roomId, code, label } = req.body;
  if (!roomId || code === undefined) return res.status(400).json({ error: 'roomId and code required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const encryptedCode = pqCrypto.encryptTextAtRest(code);
    const result = await client.query(
      'INSERT INTO code_snapshots (room_id, code, saved_by, label) VALUES ($1, $2, $3, $4) RETURNING *',
      [roomId, encryptedCode, req.user.id, label?.trim() || null]
    );

    // Enforce limit: delete oldest snapshots beyond SNAPSHOT_LIMIT
    await client.query(
      `DELETE FROM code_snapshots
       WHERE id IN (
         SELECT id FROM code_snapshots
         WHERE room_id = $1
         ORDER BY saved_at DESC
         OFFSET $2
       )`,
      [roomId, SNAPSHOT_LIMIT]
    );

    const countResult = await client.query(
      'SELECT COUNT(*) FROM code_snapshots WHERE room_id = $1',
      [roomId]
    );

    await client.query('COMMIT');

    // Flush current Yjs state to database alongside manual snapshot
    await yjsManager.persistDoc(roomId).catch(err => console.error('[SaveSnapshot] Persist error:', err.message));

    res.json({
      message: 'Snapshot saved',
      snapshot: { ...result.rows[0], code },
      total: parseInt(countResult.rows[0].count, 10),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Save snapshot error:', err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
};

const getSnapshots = async (req, res) => {
  const { roomId } = req.params;
  if (!roomId) return res.status(400).json({ error: 'roomId required' });

  try {
    // Older tabs consume complete snapshots. The current history panel requests
    // metadata and loads a single authorized snapshot when the reader opens it.
    const summaries = req.query.view === 'summary';
    const result = await pool.query(
      `SELECT cs.id, ${summaries ? '' : 'cs.code,'} cs.label, cs.saved_at, u.username AS saved_by
       FROM code_snapshots cs
       LEFT JOIN users u ON cs.saved_by = u.id
       WHERE cs.room_id = $1
       ORDER BY cs.saved_at DESC
       LIMIT $2`,
      [roomId, SNAPSHOT_LIMIT]
    );
    const snapshots = summaries ? result.rows : result.rows.map(row => ({
      ...row, code: pqCrypto.decryptTextAtRest(row.code),
    }));
    res.json({ snapshots });
  } catch (err) {
    console.error('Get snapshots error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const getSnapshot = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT code FROM code_snapshots WHERE id=$1 AND room_id=$2',
      [req.params.snapshotId, req.params.roomId]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Snapshot unavailable' });
    res.json({ code: pqCrypto.decryptTextAtRest(result.rows[0].code) });
  } catch (err) {
    console.error('Snapshot lookup failed:', err.message);
    res.status(500).json({ error: 'Could not load snapshot' });
  }
};

const renameRoom = async (req, res) => {
  const { roomId } = req.params;
  const { name } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Room name is required' });
  }

  const trimmedName = name.trim();
  if (trimmedName.length > 100) {
    return res.status(400).json({ error: 'Room name cannot exceed 100 characters' });
  }

  try {
    const isCreator = await pool.query('SELECT id FROM rooms WHERE id = $1 AND created_by = $2', [roomId, req.user.id]);
    if (isCreator.rows.length === 0) {
      return res.status(403).json({ error: 'Only the room creator can rename this room' });
    }

    const result = await pool.query(
      'UPDATE rooms SET name = $1 WHERE id = $2 RETURNING id, name, language, created_by, created_at',
      [trimmedName, roomId]
    );

    res.json({ message: 'Room renamed successfully', room: result.rows[0] });
  } catch (err) {
    console.error('Rename room error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

const deleteRoom = async (req, res) => {
  const { roomId } = req.params;
  try {
    // Foreign-key cascades remove the room's dependent rows in the same transaction.
    const removed = await pool.query('DELETE FROM rooms WHERE id = $1 AND created_by = $2', [roomId, req.user.id]);
    if (!removed.rowCount) {
      await pool.query('DELETE FROM room_participants WHERE room_id = $1 AND user_id = $2', [roomId, req.user.id]);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Delete room error:', err);
    res.status(500).json({ error: 'Server error' });
  }
};

module.exports = { getSnapshot, getInvitations, rotateInvitations, createRoom, joinRoom, listRooms, saveSnapshot, getSnapshots, renameRoom, deleteRoom };
