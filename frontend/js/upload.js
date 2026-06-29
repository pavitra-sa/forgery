// upload.js — DocForge Upload Page Logic

const API_BASE = 'http://localhost:3000';

const fileInput    = document.getElementById('fileInput');
const dropZone     = document.getElementById('dropZone');
const filePreview  = document.getElementById('filePreview');
const previewName  = document.getElementById('previewName');
const previewMeta  = document.getElementById('previewMeta');
const previewIcon  = document.getElementById('previewIcon');
const removeBtn    = document.getElementById('removeFile');
const analyzeBtn   = document.getElementById('analyzeBtn');
const errorMsg     = document.getElementById('errorMsg');
const progressOverlay = document.getElementById('progressOverlay');
const progressBar  = document.getElementById('progressBar');
const progressPct  = document.getElementById('progressPct');

let selectedFile = null;

// ── File Selection ──────────────────────────────────────────

fileInput.addEventListener('change', (e) => {
  if (e.target.files[0]) handleFileSelect(e.target.files[0]);
});

dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) handleFileSelect(file);
});

function handleFileSelect(file) {
  const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
  if (!allowed.includes(file.type)) {
    showError('Only PDF, JPG, and PNG files are supported.');
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    showError('File size must be under 20MB.');
    return;
  }
  selectedFile = file;
  hideError();

  // Update preview
  const icons = { 'application/pdf': '📄', 'image/jpeg': '🖼', 'image/png': '🖼' };
  previewIcon.textContent = icons[file.type] || '📄';
  previewName.textContent = file.name;
  previewMeta.textContent = `${(file.size / 1024).toFixed(1)} KB · ${file.type.split('/')[1].toUpperCase()}`;

  document.getElementById('uploadCard').querySelector('.upload-drop-zone').style.display = 'none';
  filePreview.style.display = 'flex';
  analyzeBtn.disabled = false;
}

removeBtn.addEventListener('click', () => {
  selectedFile = null;
  fileInput.value = '';
  filePreview.style.display = 'none';
  document.getElementById('uploadCard').querySelector('.upload-drop-zone').style.display = 'block';
  analyzeBtn.disabled = true;
});

// ── Analyze ─────────────────────────────────────────────────

analyzeBtn.addEventListener('click', async () => {
  if (!selectedFile) return;
  startAnalysis();
});

async function startAnalysis() {
  showProgress();
  updateProgress(0, 'upload');

  try {
    // Step 1: Upload
    const formData = new FormData();
    formData.append('document', selectedFile);

    await tick(500);
    const uploadRes = await fetch(`${API_BASE}/upload`, {
      method: 'POST', body: formData
    });
    if (!uploadRes.ok) throw new Error('Upload failed: ' + uploadRes.statusText);
    const uploadData = await uploadRes.json();
    const fileId = uploadData.file_id;

    updateProgress(20, 'convert');
    await tick(600);

    // Step 2: Trigger analysis
    updateProgress(35, 'ela');
    await tick(400);

    const analyzeRes = await fetch(`${API_BASE}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_id: fileId })
    });
    if (!analyzeRes.ok) throw new Error('Analysis failed: ' + analyzeRes.statusText);

    updateProgress(60, 'ocr');
    await tick(600);
    updateProgress(75, 'layout');
    await tick(400);
    updateProgress(88, 'rules');
    await tick(400);
    updateProgress(96, 'score');
    await tick(500);
    updateProgress(100, 'done');
    await tick(600);

    // Step 3: Get results
    const resultsRes = await fetch(`${API_BASE}/results/${fileId}`);
    if (!resultsRes.ok) throw new Error('Could not fetch results.');
    const results = await resultsRes.json();

    // Store and redirect
    sessionStorage.setItem('forgery_results', JSON.stringify(results));
    sessionStorage.setItem('forgery_file_id', fileId);
    const ext = selectedFile.name.split('.').pop().toLowerCase();
    sessionStorage.setItem('forgery_file_ext', ext);
    window.location.href = 'results.html';

  } catch (err) {
    hideProgress();
    showError(err.message || 'An unexpected error occurred.');
    resetAnalyzeBtn();
  }
}

// ── Progress ────────────────────────────────────────────────

const stepOrder = ['upload','convert','ela','ocr','layout','rules','score'];

function showProgress() {
  progressOverlay.style.display = 'flex';
  document.querySelector('.btn-text').style.display = 'none';
  document.querySelector('.btn-loader').style.display = 'flex';
  analyzeBtn.disabled = true;
}

function hideProgress() {
  progressOverlay.style.display = 'none';
}

function updateProgress(pct, stepKey) {
  progressBar.style.width = pct + '%';
  progressPct.textContent = pct + '%';

  const steps = document.querySelectorAll('.prog-step');
  steps.forEach(s => s.classList.remove('active'));

  const idx = stepOrder.indexOf(stepKey);
  steps.forEach((s, i) => {
    if (i < idx) s.classList.add('done');
    else if (i === idx) s.classList.add('active');
  });

  // Animate pipeline steps
  const pipeSteps = document.querySelectorAll('.pipe-step');
  pipeSteps.forEach((s, i) => {
    s.classList.toggle('active', i === Math.min(idx, pipeSteps.length - 1));
  });
}

function resetAnalyzeBtn() {
  document.querySelector('.btn-text').style.display = 'flex';
  document.querySelector('.btn-loader').style.display = 'none';
  analyzeBtn.disabled = false;
}

// ── Helpers ──────────────────────────────────────────────────

function showError(msg) {
  errorMsg.textContent = '⚠ ' + msg;
  errorMsg.style.display = 'block';
}
function hideError() { errorMsg.style.display = 'none'; }
function tick(ms) { return new Promise(r => setTimeout(r, ms)); }