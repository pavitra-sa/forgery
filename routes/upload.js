// routes/upload.js — POST /upload

const express = require('express');
const path    = require('path');
const router  = express.Router();
const upload  = require('../middleware/multer');

router.post('/', upload.single('document'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded or invalid file type.' });
  }

  const ext    = path.extname(req.file.filename);
  const fileId = path.basename(req.file.filename, ext);

  console.log(`[UPLOAD] File received: ${req.file.originalname} → ${req.file.filename}`);

  res.json({
    success:       true,
    file_id:       fileId,
    original_name: req.file.originalname,
    size:          req.file.size,
    mime_type:     req.file.mimetype,
    stored_as:     req.file.filename
  });
});

module.exports = router;