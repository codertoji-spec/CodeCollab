const express = require('express');
const router = express.Router();
const { getSnapshot, getInvitations, rotateInvitations, createRoom, joinRoom, listRooms, saveSnapshot, getSnapshots, renameRoom, deleteRoom } = require('../controllers/roomController');
const { authenticateToken } = require('../middleware/auth');
const { requireRoomParticipant, requireEditorRole } = require('../middleware/roomAccess');

router.post('/create', authenticateToken, createRoom);
router.post('/join', authenticateToken, joinRoom);
router.get('/list', authenticateToken, listRooms);
router.get('/:roomId/invitations', authenticateToken, getInvitations);
router.post('/:roomId/invitations', authenticateToken, rotateInvitations);
router.patch('/:roomId', authenticateToken, renameRoom);
router.delete('/:roomId', authenticateToken, deleteRoom);

// Both routes require the user to be a participant of :roomId / body.roomId.
// Saving additionally requires the 'editor' role — viewers are read-only.
router.post('/snapshot', authenticateToken, requireRoomParticipant, requireEditorRole, saveSnapshot);
router.get('/:roomId/snapshots', authenticateToken, requireRoomParticipant, getSnapshots);

router.get('/:roomId/snapshots/:snapshotId', authenticateToken, requireRoomParticipant, getSnapshot);

module.exports = router;
