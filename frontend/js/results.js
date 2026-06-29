// results.js — DocForge Results Page Logic

const API_BASE = 'http://localhost:3000';

// ── Load Results ─────────────────────────────────────────────

let analysisData = null;
let docImageUrl  = null;
let showOverlay  = true;

document.addEventListener('DOMContentLoaded', async () => {
  // Try sessionStorage first, then URL param
  let raw = sessionStorage.getItem('forgery_results');
  const fileId = sessionStorage.getItem('forgery_file_id')
              || new URLSearchParams(location.search).get('id');

  if (!raw && fileId) {
    try {
      const res = await fetch(`${API_BASE}/results/${fileId}`);
      raw = await res.text();
    } catch (e) {
      console.error('Could not load results:', e);
    }
  }

  if (raw) {
    analysisData = JSON.parse(raw);
  } else {
    // Demo/fallback data for testing without a backend
    analysisData = getDemoData();
  }

 if (fileId) {
    const ext = sessionStorage.getItem('forgery_file_ext') || 'jpg';
    docImageUrl = `${API_BASE}/preview/${fileId}.${ext}`;
}

  renderAll();
});

// ── Render All ───────────────────────────────────────────────

function renderAll() {
  renderRiskBanner();
  renderScores();
  renderExplanations();
  renderRegions();
  renderTextResults();
  loadDocumentCanvas();
  setupActions();
}

// ── Risk Banner ──────────────────────────────────────────────

function renderRiskBanner() {
  const { risk_level, scores } = analysisData;
  const banner = document.getElementById('riskBanner');
  const icon   = document.getElementById('riskIcon');
  const text   = document.getElementById('riskLevelText');
  const num    = document.getElementById('riskScoreNum');
  const meta   = document.getElementById('riskMeta');

  const map = {
    HIGH_RISK:   { cls: 'high',       icon: '🔴', label: 'High Risk — Likely Tampered' },
    SUSPICIOUS:  { cls: 'suspicious', icon: '🟡', label: 'Suspicious — Review Needed' },
    SAFE:        { cls: 'safe',       icon: '🟢', label: 'Safe — No Issues Detected' }
  };

  const info = map[risk_level] || map['SUSPICIOUS'];
  banner.classList.add(info.cls);
  icon.textContent = info.icon;
  text.textContent = info.label;
  text.className = 'risk-level-text ' + info.cls;
  num.textContent = (scores.final * 100).toFixed(0) + '%';
  meta.textContent = `Analyzed ${new Date().toLocaleString()}`;
}

// ── Score Bars ───────────────────────────────────────────────

function renderScores() {
  const { scores } = analysisData;
  const animate = (id, valId, val) => {
    setTimeout(() => {
      document.getElementById(id).style.width = (val * 100) + '%';
      document.getElementById(valId).textContent = (val * 100).toFixed(0) + '%';
      // Color based on value
      const bar = document.getElementById(id);
      if (val > 0.7) bar.style.background = 'var(--red)';
      else if (val > 0.4) bar.style.background = 'var(--yellow)';
    }, 300);
  };

  animate('barImage', 'valImage', scores.image || 0);
  animate('barText',  'valText',  scores.text  || 0);
  animate('barRule',  'valRule',  scores.rule  || 0);
  animate('barFinal', 'valFinal', scores.final || 0);
}

// ── Explanations ─────────────────────────────────────────────

function renderExplanations() {
  const list = document.getElementById('explanationsList');
  const { explanations } = analysisData;

  if (!explanations || !explanations.length) {
    list.innerHTML = '<div class="loading-placeholder">No findings detected.</div>';
    return;
  }

  const typeIcons = { image: '🔬', text: '📝', rule: '⚖️', layout: '📐' };
  const severityClass = (conf) => conf > 0.7 ? 'high' : conf > 0.4 ? 'medium' : 'low';

  list.innerHTML = explanations.map(ex => {
    const sev = severityClass(ex.confidence || 0);
    return `
      <div class="explain-item ${sev}">
        <div class="explain-icon">${typeIcons[ex.type] || '⚠️'}</div>
        <div class="explain-body">
          <div class="explain-type">${ex.type || 'finding'}</div>
          <div class="explain-msg">${escHtml(ex.message)}</div>
          <div class="explain-conf">Confidence: ${((ex.confidence || 0) * 100).toFixed(0)}%</div>
        </div>
      </div>
    `;
  }).join('');
}

// ── Suspicious Regions ───────────────────────────────────────

function renderRegions() {
  const list = document.getElementById('regionsList');
  const { suspicious_regions } = analysisData;

  if (!suspicious_regions || !suspicious_regions.length) {
    list.innerHTML = '<div class="loading-placeholder">No suspicious regions found.</div>';
    return;
  }

  list.innerHTML = suspicious_regions.map((r, i) => `
    <div class="region-item ${r.severity || 'low'}" data-idx="${i}" onclick="highlightRegion(${i})">
      <div>
        <div class="region-label">${escHtml(r.label || 'Region ' + (i+1))}</div>
        <div class="region-coords">x:${r.x} y:${r.y} · ${r.w}×${r.h}px</div>
      </div>
      <div class="region-sev ${r.severity || 'low'}">${(r.severity || 'low').toUpperCase()}</div>
    </div>
  `).join('');
}

// ── OCR Text Results ─────────────────────────────────────────

function renderTextResults() {
  const container = document.getElementById('textResults');
  const { extracted_text } = analysisData;

  if (!extracted_text || !extracted_text.length) {
    container.innerHTML = '<div class="loading-placeholder">No text extracted.</div>';
    return;
  }

  container.innerHTML = extracted_text.map(t => `
    <div class="text-item ${t.flag ? 'flagged' : ''}">
      <div class="text-item-text">${escHtml(t.text)}</div>
      ${t.flag ? `<div class="text-item-flag">⚠ ${escHtml(t.flag.replace(/_/g,' '))}</div>` : ''}
      ${(t.x !== undefined) ? `<div class="text-item-pos">Position: (${t.x}, ${t.y})</div>` : ''}
    </div>
  `).join('');
}

// ── Canvas Document Viewer ───────────────────────────────────

function loadDocumentCanvas() {
  const canvas = document.getElementById('docCanvas');
  const ctx    = canvas.getContext('2d');
  const loader = document.getElementById('canvasLoader');

  const img = new Image();
  img.crossOrigin = 'anonymous';

  img.onload = () => {
    canvas.width  = img.naturalWidth;
    canvas.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);
    loader.style.display = 'none';
    if (showOverlay) drawRegions(ctx, canvas);
  };

  img.onerror = () => {
    // Draw placeholder when no real image is available
    loader.style.display = 'none';
    drawPlaceholderDocument(canvas, ctx);
  };

  img.src = docImageUrl || '';
  if (!docImageUrl) img.dispatchEvent(new Event('error'));

  // Toggle overlay
  document.getElementById('btnOverlay').addEventListener('click', () => {
    showOverlay = true;
    document.getElementById('btnOverlay').classList.add('active');
    document.getElementById('btnClean').classList.remove('active');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    drawRegions(ctx, canvas);
  });

  document.getElementById('btnClean').addEventListener('click', () => {
    showOverlay = false;
    document.getElementById('btnClean').classList.add('active');
    document.getElementById('btnOverlay').classList.remove('active');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
  });
}

function drawRegions(ctx, canvas) {
  const { suspicious_regions } = analysisData;
  if (!suspicious_regions) return;

  const scaleX = canvas.width  / (analysisData.doc_width  || canvas.width);
  const scaleY = canvas.height / (analysisData.doc_height || canvas.height);

  const colors = {
    high:   { stroke: '#ff3d5a', fill: 'rgba(255,61,90,0.12)' },
    medium: { stroke: '#ffb300', fill: 'rgba(255,179,0,0.12)' },
    low:    { stroke: '#00d4ff', fill: 'rgba(0,212,255,0.08)' }
  };

  suspicious_regions.forEach((r, i) => {
    const c = colors[r.severity] || colors.low;
    const x = r.x * scaleX, y = r.y * scaleY;
    const w = r.w * scaleX, h = r.h * scaleY;

    // Fill
    ctx.fillStyle = c.fill;
    ctx.fillRect(x, y, w, h);

    // Border
    ctx.strokeStyle = c.stroke;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 3]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);

    // Label
    ctx.fillStyle = c.stroke;
    ctx.font = 'bold 11px DM Mono, monospace';
    const label = (r.label || 'Region ' + (i + 1)).substring(0, 30);
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = c.stroke + 'cc';
    ctx.fillRect(x, y - 18, tw + 10, 18);
    ctx.fillStyle = '#000';
    ctx.fillText(label, x + 5, y - 5);
  });
}

function drawPlaceholderDocument(canvas, ctx) {
  canvas.width  = 600;
  canvas.height = 800;

  // Background
  ctx.fillStyle = '#111820';
  ctx.fillRect(0, 0, 600, 800);

  // Header area
  ctx.fillStyle = '#1e2d3d';
  ctx.fillRect(40, 40, 520, 80);

  // Text lines
  ctx.fillStyle = '#2a4060';
  const lines = [
    [40, 150, 400, 14], [40, 175, 350, 14], [40, 200, 380, 14],
    [40, 240, 520, 18], [40, 270, 480, 14],
    [40, 320, 200, 14], [260, 320, 200, 14],
    [40, 350, 200, 14], [260, 350, 200, 14],
    [40, 380, 200, 14], [260, 380, 80, 14],
    [40, 450, 520, 18], [40, 480, 300, 14], [40, 510, 280, 14],
  ];
  lines.forEach(([x, y, w, h]) => {
    ctx.fillRect(x, y, w, h);
  });

  // "No preview" label
  ctx.fillStyle = '#5a7a9a';
  ctx.font = '14px DM Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('Document preview unavailable', 300, 700);
  ctx.fillText('(Connect backend to see actual document)', 300, 720);
  ctx.textAlign = 'left';

  // Draw demo suspicious regions
  if (analysisData.suspicious_regions) {
    // Scale demo regions to placeholder canvas size
    const fakeData = { ...analysisData, doc_width: 600, doc_height: 800 };
    const origData = analysisData;
    analysisData = fakeData;
    drawRegions(ctx, canvas);
    analysisData = origData;
  }
}

// ── Highlight Region on Click ────────────────────────────────

window.highlightRegion = function(idx) {
  const canvas = document.getElementById('docCanvas');
  const ctx = canvas.getContext('2d');
  const r = analysisData.suspicious_regions[idx];
  if (!r) return;

  // Scroll canvas into view
  canvas.scrollIntoView({ behavior: 'smooth', block: 'center' });

  // Flash the region
  let count = 0;
  const flash = setInterval(() => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (showOverlay) drawRegions(ctx, canvas);
    if (count % 2 === 0) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.setLineDash([]);
      ctx.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
    }
    count++;
    if (count >= 6) clearInterval(flash);
  }, 200);
};

// ── Download Actions ─────────────────────────────────────────

function setupActions() {
  document.getElementById('btnDownloadJSON').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(analysisData, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'forgery_analysis.json'; a.click();
  });

  document.getElementById('btnDownloadReport').addEventListener('click', () => {
    const { risk_level, scores, explanations } = analysisData;
    const lines = [
      'DocForge — Forensic Analysis Report',
      '====================================',
      `Date: ${new Date().toLocaleString()}`,
      `Risk Level: ${risk_level}`,
      `Final Score: ${(scores.final * 100).toFixed(0)}%`,
      '',
      'SCORE BREAKDOWN',
      `  Image Forensics : ${(scores.image * 100).toFixed(0)}%`,
      `  Text Analysis   : ${(scores.text  * 100).toFixed(0)}%`,
      `  Rule Engine     : ${(scores.rule  * 100).toFixed(0)}%`,
      '',
      'FINDINGS',
      ...(explanations || []).map(e =>
        `  [${e.type.toUpperCase()}] ${e.message} (conf: ${(e.confidence*100).toFixed(0)}%)`
      ),
      '',
      'Generated by DocForge v2.1.0'
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'forgery_report.txt'; a.click();
  });
}

// ── Demo Data (fallback) ─────────────────────────────────────

function getDemoData() {
  return {
    risk_level: 'HIGH_RISK',
    doc_width: 600, doc_height: 800,
    scores: { image: 0.82, text: 0.65, rule: 0.90, final: 0.79 },
    suspicious_regions: [
      { x: 200, y: 310, w: 120, h: 50, label: 'ELA anomaly — marks area', severity: 'high' },
      { x: 40,  y: 230, w: 280, h: 20, label: 'Font inconsistency', severity: 'medium' },
      { x: 380, y: 150, w: 160, h: 30, label: 'Compression artifact', severity: 'high' },
      { x: 40,  y: 440, w: 200, h: 20, label: 'Spacing anomaly', severity: 'low' },
    ],
    explanations: [
      { type: 'image',  message: 'High ELA variance in marks region — indicates JPEG re-compression after editing', confidence: 0.87 },
      { type: 'rule',   message: 'Detected marks value "110/100" — impossible score exceeding maximum', confidence: 0.98 },
      { type: 'layout', message: 'Font size inconsistency in header: 12pt vs surrounding 10pt text', confidence: 0.72 },
      { type: 'image',  message: 'Compression block artifacts detected in top-right region', confidence: 0.65 },
      { type: 'text',   message: 'Date format mismatch: "2024/13/01" is not a valid calendar date', confidence: 0.91 },
    ],
    extracted_text: [
      { text: 'Certificate of Achievement', x: 150, y: 60 },
      { text: 'Total Marks: 110/100', x: 200, y: 320, flag: 'invalid_marks' },
      { text: 'Date: 2024/13/01',    x: 40,  y: 230, flag: 'invalid_date' },
      { text: 'Roll No: CS2024-099', x: 40,  y: 170 },
      { text: 'Grade: A+',           x: 40,  y: 350 },
    ]
  };
}

// ── Utility ───────────────────────────────────────────────────

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}