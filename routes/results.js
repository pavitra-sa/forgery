// routes/results.js — GET /results/:id

const express = require('express');
const path    = require('path');
const fs      = require('fs');
const router  = express.Router();

const RESULTS_DIR = path.join(__dirname, '../../results');

router.get('/:id', (req, res) => {
  const { id } = req.params;

  // Sanitize ID to prevent path traversal
  const safeId = id.replace(/[^a-zA-Z0-9\-_]/g, '');
  if (!safeId) return res.status(400).json({ error: 'Invalid id.' });

  const resultPath = path.join(RESULTS_DIR, `${safeId}.json`);

  if (!fs.existsSync(resultPath)) {
    return res.status(404).json({ error: `Results not found for id: ${safeId}` });
  }

  try {
    const data = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: 'Failed to read results file.' });
  }
});

module.exports = router;