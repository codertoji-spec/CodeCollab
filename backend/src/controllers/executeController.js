/**
 * executeController.js — code execution via JDoodle's hosted API.
 *
 * executionService delegates each run to api.jdoodle.com (free tier: 200
 * requests/day). No sandboxing happens on this server — execution is fully
 * outsourced to JDoodle's infrastructure.
 *
 * A self-hosted, per-language Docker sandbox was scoped (see
 * backend/sandbox/) but is not currently wired up — see backend/sandbox/README.md.
 *
 * Response shape: { output, error, compilerMessage, exitCode, signal }
 * — kept stable so the frontend (Room.jsx) and the Socket.io
 * 'execution-result' relay don't need to change if the execution backend
 * changes again in the future.
 */
const pool = require('../config/db');
const executionService = require('../services/executionService');
const { LANGS, normalizeLang } = require('../services/langConfig');

const executeCode = async (req, res) => {
  const { code, stdin, roomId } = req.body;
  const rawLang = req.body.language;
  const language = normalizeLang(rawLang);
  const runner = req.body.runner === 'web' ? 'web' : 'jdoodle';

  if (!code || !language) {
    return res.status(400).json({ error: 'code and language required' });
  }
  if (typeof code !== 'string' || code.length > 100_000) {
    return res.status(400).json({ error: 'code must be a string up to 100000 chars' });
  }
  if (!Object.hasOwn(LANGS, language)) {
    return res.status(400).json({
      error: `Unsupported language: ${language}`,
      supported: Object.keys(LANGS),
    });
  }
  if (runner === 'web' && !executionService.WEB_RUNNER_LANGS.has(language)) {
    return res.status(400).json({ error: `Run on Web does not support ${language} yet. Use Run (JDoodle) instead.` });
  }

  // If roomId is supplied, verify that the user is an authorized editor of the room
  if (roomId) {
    try {
      const partResult = await pool.query(
        'SELECT role FROM room_participants WHERE room_id = $1 AND user_id = $2',
        [roomId, req.user.id]
      );
      if (!partResult.rows[0]) {
        return res.status(403).json({ error: 'Not a member of this room' });
      }
      if (partResult.rows[0].role !== 'editor') {
        return res.status(403).json({ error: 'Only editors can execute code in this room' });
      }
    } catch (e) {
      console.error('[Execute] Room permission check error:', e.message);
      return res.status(500).json({ error: 'Failed to verify room permissions' });
    }
  }

  if (runner === 'web' && !executionService.webRunnerAvailable()) {
    return res.status(503).json({ error: 'Web Runner is unavailable.' });
  }
  const releaseRun = executionService.reserveRun(req.user.id);
  if (!releaseRun) return res.status(429).json({ error: 'Execution is busy. Try again shortly.' });

  try {
    const result = await executionService.run({
      language,
      code,
      stdin: typeof stdin === 'string' ? stdin.slice(0, 10_000) : '',
      runner,
    });
    return res.json(result);
  } catch (err) {
    console.error('[Execute] internal error:', err.message);
    return res.status(500).json({ error: 'Code execution failed. Try again.' });
  } finally {
    releaseRun();
  }
};

module.exports = { executeCode, normalizeLang, LANGS };
