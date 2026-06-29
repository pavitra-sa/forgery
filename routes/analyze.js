const express = require('express');
const path    = require('path');
const fs      = require('fs');
const http    = require('http');
const router  = express.Router();

const PYTHON_HOST = '127.0.0.1';
const PYTHON_PORT = 8000;
const UPLOAD_DIR  = path.join(__dirname, '../../uploads');
const RESULTS_DIR = path.join(__dirname, '../../results');

router.post('/', async (req, res) => {
  const { file_id } = req.body;
  if (!file_id) return res.status(400).json({ error: 'file_id is required.' });

  const exts = ['.pdf', '.jpg', '.jpeg', '.png'];
  let filePath = null, extension = null;

  for (const ext of exts) {
    const candidate = path.join(UPLOAD_DIR, file_id + ext);
    if (fs.existsSync(candidate)) { filePath = candidate; extension = ext; break; }
  }

  if (!filePath) return res.status(404).json({ error: `File not found for id: ${file_id}` });

  console.log(`[ANALYZE] Starting analysis for ${file_id}${extension}`);

  const payload = JSON.stringify({
    file_id,
    file_path: filePath.replace(/\\/g, '/'),
    extension
  });

  try {
    const result = await callPython(payload);
    const resultPath = path.join(RESULTS_DIR, `${file_id}.json`);
    fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
    console.log(`[ANALYZE] Completed. Risk: ${result.risk_level}`);
    res.json({ success: true, file_id, risk_level: result.risk_level });
  } catch (err) {
    console.error('[ANALYZE] Error:', err.message);
    res.status(502).json({ error: 'Analysis failed: ' + err.message });
  }
});

function callPython(payload) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: PYTHON_HOST,
      port:     PYTHON_PORT,
      path:     '/process',
      method:   'POST',
      headers:  {
        'Content-Type':   'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    };

    const req = http.request(options, (response) => {
      let data = '';
      response.on('data', chunk => data += chunk);
      response.on('end', () => {
        if (response.statusCode === 200) {
          try { resolve(JSON.parse(data)); }
          catch (e) { reject(new Error('Bad JSON from Python: ' + data.slice(0, 200))); }
        } else {
          reject(new Error(`Python returned ${response.statusCode}: ${data.slice(0, 200)}`));
        }
      });
    });

    req.setTimeout(180000, () => {
      req.destroy();
      reject(new Error('Python service timed out'));
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

module.exports = router;