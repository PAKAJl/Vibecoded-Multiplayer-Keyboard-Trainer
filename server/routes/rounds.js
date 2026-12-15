const express = require('express');
const { verifyAdmin } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../middleware/errors');
const { validateBody, roundFinishSchema } = require('../validation/http');
const roundService = require('../services/roundService');

// roundManager is injected from app.js
function createRoundsRouter(roundManager) {
  const router = express.Router();

  // POST /api/rounds/start — begin a new session (admin)
  router.post('/start', verifyAdmin, (req, res) => {
    res.json(roundManager.start());
  });

  // POST /api/rounds/finish { label } — finish + autosave snapshot (admin)
  router.post(
    '/finish',
    verifyAdmin,
    validateBody(roundFinishSchema),
    asyncHandler(async (req, res) => {
      const snapshot = roundManager.finish(req.body.label);
      if (!snapshot) {
        throw new AppError(400, 'no_active_round', 'No active session to finish');
      }
      const saved = await roundService.saveRound(snapshot);
      res.json({ ok: true, saved });
    })
  );

  // GET /api/rounds/current — current session state
  router.get('/current', (req, res) => {
    res.json(roundManager.current());
  });

  // GET /api/rounds/archive — list of saved sessions, newest first (admin)
  router.get(
    '/archive',
    verifyAdmin,
    asyncHandler(async (req, res) => {
      res.json(await roundService.listArchive());
    })
  );

  return router;
}

module.exports = createRoundsRouter;
