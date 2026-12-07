// Board: a drawing whiteboard with pencil, eraser, sharpener (tip size),
// a movable ruler that draws straight lines, and a small calculator.
// Drawings are kept as strokes (not pixels), so undo is exact and the board
// redraws sharply after the screen is rotated.

const KEY = 'todo.board.v1';
const CM = 37.8; // CSS pixels in one centimetre
const RULER_H = 64;
const SNAP_GAP = 30; // start this close to the ruler edge to draw straight

const COLORS = [
  { id: 'ink', name: 'Ink' },
  { id: '#c6ff3d', name: 'Lime' },
  { id: '#ff4fd8', name: 'Pink' },
  { id: '#3de2ff', name: 'Cyan' },
  { id: '#ffc53d', name: 'Amber' },
  { id: '#ff4f6d', name: 'Red' },
  { id: '#8b5cff', name: 'Violet' },
];
const SIZES = {
  pencil: { min: 1, max: 30, presets: [['Sharp', 2], ['Medium', 4], ['Bold', 8], ['Marker', 16]] },
  eraser: { min: 6, max: 80, presets: [['Small', 12], ['Medium', 24], ['Large', 44], ['Huge', 70]] },
};
// Plain and Grid follow the app's light/dark theme; Dark and White stay fixed.
const BGS = [['auto', 'Plain'], ['grid', 'Grid'], ['dark', 'Dark'], ['light', 'White']];

const I = {
  pencil: '<path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13 7l4 4"/>',
  eraser: '<path d="M9 20h11"/><path d="M4.6 14.6l8.5-8.5a2 2 0 0 1 2.8 0l2.5 2.5a2 2 0 0 1 0 2.8L11 18.8a2 2 0 0 1-1.4.6H8.3a2 2 0 0 1-1.4-.6l-2.3-2.3a2 2 0 0 1 0-2.9z"/><path d="M9.5 9.5l5 5"/>',
  sharpener: '<path d="M4 8h11l3 3.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="10.5" cy="14" r="2.5"/><path d="M21 3l-6 7.5"/>',
  ruler: '<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6.5 8v3M10 8v4.5M13.5 8v3M17 8v4.5"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7.5h7"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01M8.5 18.5h.01M12 18.5h.01M15.5 18.5h.01"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;
const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

let api = null;   // { toast(msg, undo, label) }
let st = null;    // saved settings + strokes
let redoStack = [];
let canvas; let ctx; let board;
let W = 0; let H = 0; let dpr = 1;
const ruler = { x: 0, y: 0, a: 0, len: 900, placed: false };
let pop = null;   // 'size' | 'color' | 'menu' | null
let saveTimer = null;

/* ---------------- saved state ---------------- */
function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch { /* ignore */ }
  d = d || {};
  return {
    // bgV 2: older saves always stored "dark" even if never chosen, so they start on Plain.
    bg: d.bgV === 2 && BGS.some(([id]) => id === d.bg) ? d.bg : 'auto',
    bgV: 2,
    tool: d.tool === 'eraser' ? 'eraser' : 'pencil',
    color: COLORS.some((c) => c.id === d.color) ? d.color : 'ink',
    size: { pencil: 3, eraser: 24, ...(d.size || {}) },
    strokes: Array.isArray(d.strokes) ? d.strokes : [],
    rulerOn: !!d.rulerOn,
    calcOn: !!d.calcOn,
  };
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  // Only what is visible since the last "Clear board" needs keeping.
  const from = lastClear() + 1;
  const data = { ...st, strokes: st.strokes.slice(from) };
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { api.toast('Board is too full to save. Clear some drawings.'); }
}
const lastClear = () => { for (let i = st.strokes.length - 1; i >= 0; i--) if (st.strokes[i].t === 'clear') return i; return -1; };
const appIsLight = () => document.documentElement.getAttribute('data-theme') === 'light';
// The background actually shown: dark | light | grid | light-grid
function effBg() {
  if (st.bg === 'auto') return appIsLight() ? 'light' : 'dark';
  if (st.bg === 'grid') return appIsLight() ? 'light-grid' : 'grid';
  return st.bg;
}
const bgIsLight = () => effBg().startsWith('light');
const ink = () => (bgIsLight() ? '#16161d' : '#f5f5f7');
const colorOf = (c) => (c === 'ink' ? ink() : c);

/* ---------------- drawing ---------------- */
function resize() {
  const r = board.getBoundingClientRect();
  if (!r.width || !r.height) return;
  W = r.width; H = r.height;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ruler.len = Math.ceil((Math.hypot(W, H) * 1.1) / CM) * CM;
  if (!ruler.placed) { ruler.x = W / 2; ruler.y = H * 0.4; ruler.placed = true; }
  keepRulerInside();
  layoutRuler();
  redraw();
}

function setupCtx(s) {
  ctx.globalCompositeOperation = s.t === 'e' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = ctx.fillStyle = s.t === 'e' ? '#000' : colorOf(s.c);
  ctx.lineWidth = s.w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}
function drawStroke(s) {
  const p = s.p;
  setupCtx(s);
  ctx.beginPath();
  if (p.length <= 2) {
    ctx.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length - 2; i += 2) {
    ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
  }
  ctx.lineTo(p[p.length - 2], p[p.length - 1]);
  ctx.stroke();
}
function redraw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let i = lastClear() + 1; i < st.strokes.length; i++) drawStroke(st.strokes[i]);
  ctx.globalCompositeOperation = 'source-over';
  updateUndo();
}

/* ---------------- pointer input on the canvas ---------------- */
let live = null; // stroke being drawn

const r1 = (n) => Math.round(n * 10) / 10;

// If a stroke starts just outside a ruler edge, return how to keep it on that edge.
function rulerSnap(x, y, w) {
  if (!st.rulerOn) return null;
  const a = (ruler.a * Math.PI) / 180;
  const ux = Math.cos(a); const uy = Math.sin(a);
  const nx = -uy; const ny = ux;
  const dx = x - ruler.x; const dy = y - ruler.y;
  const along = dx * ux + dy * uy;
  const across = dx * nx + dy * ny;
  const hh = RULER_H / 2;
  if (Math.abs(along) > ruler.len / 2 || Math.abs(across) < hh - 4 || Math.abs(across) > hh + SNAP_GAP) return null;
  const off = Math.sign(across) * (hh + w / 2 + 1);
  return (px, py) => {
    const t = (px - ruler.x) * ux + (py - ruler.y) * uy;
    return [ruler.x + ux * t + nx * off, ruler.y + uy * t + ny * off];
  };
}

function onDown(e) {
  if (live || (e.pointerType === 'mouse' && e.button !== 0)) return;
  closePop();
  canvas.setPointerCapture(e.pointerId);
  const r = canvas.getBoundingClientRect();
  const x = e.clientX - r.left; const y = e.clientY - r.top;
  const t = st.tool === 'eraser' ? 'e' : 'p';
  const w = st.size[st.tool];
  const snap = rulerSnap(x, y, w);
  const [sx, sy] = snap ? snap(x, y) : [x, y];
  live = { id: e.pointerId, rect: r, snap, stroke: { t, c: st.color, w, p: [r1(sx), r1(sy)] } };
  if (snap) {
    // Straight line: keep a copy of the board and redraw the line on top as it moves.
    live.buffer = document.createElement('canvas');
    live.buffer.width = canvas.width; live.buffer.height = canvas.height;
    live.buffer.getContext('2d').drawImage(canvas, 0, 0);
    drawLiveLine();
  } else {
    drawStroke(live.stroke);
  }
}

function onMove(e) {
  if (!live || e.pointerId !== live.id) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  const p = live.stroke.p;
  for (const ev of (evs.length ? evs : [e])) {
    let x = ev.clientX - live.rect.left; let y = ev.clientY - live.rect.top;
    if (live.snap) {
      [x, y] = live.snap(x, y);
      p.length = 2;
      p.push(r1(x), r1(y));
      continue;
    }
    const lx = p[p.length - 2]; const ly = p[p.length - 1];
    if (Math.abs(x - lx) + Math.abs(y - ly) < 1.5) continue;
    // Draw just the new piece (same curve as a full redraw would make).
    const s = live.stroke;
    setupCtx(s);
    ctx.beginPath();
    if (p.length === 2) { ctx.moveTo(lx, ly); ctx.lineTo((lx + x) / 2, (ly + y) / 2); }
    else {
      const px = p[p.length - 4]; const py = p[p.length - 3];
      ctx.moveTo((px + lx) / 2, (py + ly) / 2);
      ctx.quadraticCurveTo(lx, ly, (lx + x) / 2, (ly + y) / 2);
    }
    ctx.stroke();
    p.push(r1(x), r1(y));
  }
  if (live.snap && !live.frame) live.frame = requestAnimationFrame(drawLiveLine);
}

function drawLiveLine() {
  if (!live) return;
  live.frame = 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(live.buffer, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawStroke(live.stroke);
  ctx.globalCompositeOperation = 'source-over';
}

function onUp(e) {
  if (!live || e.pointerId !== live.id) return;
  const s = live.stroke;
  const p = s.p;
  if (live.frame) cancelAnimationFrame(live.frame);
  if (live.snap) drawLiveLine(); // final position of the straight line
  else if (p.length > 2) {
    // Finish the last half-segment the live drawing leaves out.
    setupCtx(s);
    ctx.beginPath();
    const n = p.length;
    ctx.moveTo(n > 4 ? (p[n - 6] + p[n - 4]) / 2 : p[0], n > 4 ? (p[n - 5] + p[n - 3]) / 2 : p[1]);
    if (n > 4) ctx.quadraticCurveTo(p[n - 4], p[n - 3], (p[n - 4] + p[n - 2]) / 2, (p[n - 3] + p[n - 1]) / 2);
    ctx.lineTo(p[n - 2], p[n - 1]);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  live = null;
  st.strokes.push(s);
  redoStack = [];
  updateUndo();
  save();
}

/* ---------------- undo / clear ---------------- */
function undo() {
  if (!st.strokes.length) return;
  redoStack.push(st.strokes.pop());
  redraw(); save();
}
function redo() {
  if (!redoStack.length) return;
  st.strokes.push(redoStack.pop());
  redraw(); save();
}
function clearBoard() {
  if (st.strokes.length === lastClear() + 1) return;
  st.strokes.push({ t: 'clear' });
  redoStack = [];
  redraw(); save();
  api.toast('Board cleared', () => undo());
}
function updateUndo() {
  $('#bUndo').disabled = !st.strokes.length;
  $('#bRedo').disabled = !redoStack.length;
}

/* ---------------- save as picture ---------------- */
function saveImage() {
  const out = document.createElement('canvas');
  out.width = canvas.width; out.height = canvas.height;
  const o = out.getContext('2d');
  o.fillStyle = bgIsLight() ? '#fafaf7' : '#121218';
  o.fillRect(0, 0, out.width, out.height);
  if (effBg().endsWith('grid')) {
    o.fillStyle = bgIsLight() ? 'rgba(20,20,40,.16)' : 'rgba(255,255,255,.13)';
    const g = 24 * dpr;
    for (let y = g / 2; y < out.height; y += g) for (let x = g / 2; x < out.width; x += g) o.fillRect(x - dpr, y - dpr, 2 * dpr, 2 * dpr);
  }
  o.drawImage(canvas, 0, 0);
  out.toBlob((blob) => {
    if (!blob) return;
    const d = new Date();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `board-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.png`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    api.toast('Saved to your downloads 📸');
  }, 'image/png');
}

/* ---------------- ruler ---------------- */
function buildRuler() {
  const r = $('#bRuler');
  const ticks = r.querySelector('.ruler-ticks');
  const n = Math.ceil(3000 / CM);
  const frag = document.createDocumentFragment();
  for (let i = 0; i <= n; i++) {
    const s = el('span', 'ruler-num', String(i));
    s.style.left = `${i * CM}px`;
    frag.append(s);
  }
  ticks.replaceChildren(frag);
}
function layoutRuler() {
  const r = $('#bRuler');
  r.hidden = !st.rulerOn;
  r.style.width = `${ruler.len}px`;
  r.style.transform = `translate(${ruler.x - ruler.len / 2}px, ${ruler.y - RULER_H / 2}px) rotate(${ruler.a}deg)`;
  const deg = ((Math.round(ruler.a) % 360) + 360) % 360;
  $('#bAngle').textContent = `${deg > 180 ? deg - 360 : deg}°`;
}
function keepRulerInside() {
  ruler.x = Math.min(W - 10, Math.max(10, ruler.x));
  ruler.y = Math.min(H - 10, Math.max(10, ruler.y));
}
function snapAngle(a) {
  const near = Math.round(a / 45) * 45;
  return Math.abs(a - near) < 2.5 ? near : a;
}
function initRulerGestures() {
  const r = $('#bRuler');
  const pts = new Map();
  let base = null;
  const sample = () => {
    const [p1, p2] = [...pts.values()];
    if (!p2) return { x: p1.x, y: p1.y, ang: null };
    return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, ang: (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI };
  };
  const rebase = () => { base = pts.size ? { s: sample(), x: ruler.x, y: ruler.y, a: ruler.rawA ?? ruler.a } : null; };
  r.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#bAngle')) return;
    closePop();
    r.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    rebase();
    r.classList.add('grab');
  });
  r.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !base) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = sample();
    ruler.x = base.x + (s.x - base.s.x);
    ruler.y = base.y + (s.y - base.s.y);
    if (s.ang != null && base.s.ang != null) {
      let d = s.ang - base.s.ang;
      if (d > 180) d -= 360; if (d < -180) d += 360;
      ruler.rawA = base.a + d;
      ruler.a = snapAngle(ruler.rawA);
    }
    keepRulerInside();
    layoutRuler();
  });
  const end = (e) => {
    if (!pts.delete(e.pointerId)) return;
    ruler.rawA = ruler.a;
    rebase();
    if (!pts.size) r.classList.remove('grab');
  };
  r.addEventListener('pointerup', end);
  r.addEventListener('pointercancel', end);
  // Mouse wheel turns it (hold Shift for 15° steps).
  r.addEventListener('wheel', (e) => {
    e.preventDefault();
    const step = e.shiftKey ? 15 : 1;
    ruler.a = Math.round(ruler.a + Math.sign(e.deltaY) * step);
    ruler.rawA = ruler.a;
    layoutRuler();
  }, { passive: false });
  // Tap the angle to jump to the next 45°.
  $('#bAngle').addEventListener('click', () => {
    ruler.a = (Math.floor(ruler.a / 45 + 1e-6) + 1) * 45;
    if (ruler.a >= 180) ruler.a -= 180;
    ruler.rawA = ruler.a;
    layoutRuler();
  });
}

/* ---------------- toolbar + pop-ups ---------------- */
function closePop() { pop = null; renderPop(); }
function togglePop(name) { pop = pop === name ? null : name; renderPop(); }

function renderTools() {
  for (const b of $('#bTools').children) {
    if (b.dataset.tool) b.classList.toggle('on', b.dataset.tool === st.tool);
    if (b.dataset.act === 'ruler') b.classList.toggle('on', st.rulerOn);
    if (b.dataset.act === 'calc') b.classList.toggle('on', st.calcOn);
    if (b.dataset.act === 'size') b.classList.toggle('open', pop === 'size');
    if (b.dataset.act === 'color') b.classList.toggle('open', pop === 'color');
  }
  $('#bSwatch').style.background = colorOf(st.color);
  $('#bSizeDot').style.transform = `scale(${Math.min(1, 0.25 + st.size[st.tool] / (SIZES[st.tool].max * 0.7))})`;
  board.dataset.bg = effBg();
  board.dataset.tool = st.tool;
}

function renderPop() {
  const box = $('#bPop');
  const menu = $('#bMenu');
  box.hidden = pop !== 'size' && pop !== 'color';
  menu.hidden = pop !== 'menu';
  renderTools();
  if (pop === 'size') {
    const cfg = SIZES[st.tool];
    const isE = st.tool === 'eraser';
    const v = st.size[st.tool];
    box.innerHTML = `
      <div class="pop-title">${isE ? 'Eraser size' : 'Sharpener'}<small>${isE ? 'how much it rubs out' : 'sharp = thin line, blunt = thick'}</small></div>
      <div class="size-row">
        <span class="size-end">${isE ? 'S' : 'Sharp'}</span>
        <input id="bSizeRange" type="range" min="${cfg.min}" max="${cfg.max}" value="${v}" aria-label="Size">
        <span class="size-end">${isE ? 'L' : 'Blunt'}</span>
      </div>
      <div class="size-preview"><i style="width:${v}px;height:${v}px;background:${isE ? 'transparent' : colorOf(st.color)}" class="${isE ? 'er' : ''}"></i><b>${v}px</b></div>
      <div class="pop-chips">${cfg.presets.map(([n, s]) => `<button data-size="${s}" class="${s === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  } else if (pop === 'color') {
    box.innerHTML = `
      <div class="pop-title">Colour</div>
      <div class="swatches">${COLORS.map((c) => `<button data-color="${c.id}" aria-label="${c.name}" class="${c.id === st.color ? 'on' : ''}" style="background:${colorOf(c.id)}"></button>`).join('')}</div>`;
  } else if (pop === 'menu') {
    for (const b of menu.querySelectorAll('[data-bg]')) b.classList.toggle('on', b.dataset.bg === st.bg);
  }
}

function setSize(v) {
  const cfg = SIZES[st.tool];
  st.size[st.tool] = Math.min(cfg.max, Math.max(cfg.min, Math.round(v)));
  save();
}

function initToolbar() {
  const tools = $('#bTools');
  tools.innerHTML = `
    <button data-tool="pencil" aria-label="Pencil" title="Pencil">${svg('pencil')}</button>
    <button data-tool="eraser" aria-label="Eraser" title="Eraser">${svg('eraser')}</button>
    <button data-act="size" aria-label="Sharpener (tip size)" title="Sharpener">${svg('sharpener')}<span class="size-dot"><i id="bSizeDot"></i></span></button>
    <button data-act="color" aria-label="Colour" title="Colour"><span id="bSwatch" class="swatch"></span></button>
    <span class="t-sep"></span>
    <button data-act="ruler" aria-label="Scale (ruler)" title="Scale">${svg('ruler')}</button>
    <button data-act="calc" aria-label="Calculator" title="Calculator">${svg('calc')}</button>`;
  tools.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tool) {
      if (st.tool === b.dataset.tool) { togglePop('size'); return; } // tap again to change size
      st.tool = b.dataset.tool; save(); closePop();
    } else if (b.dataset.act === 'size') togglePop('size');
    else if (b.dataset.act === 'color') togglePop('color');
    else if (b.dataset.act === 'ruler') {
      st.rulerOn = !st.rulerOn;
      if (st.rulerOn) { ruler.x = W / 2; ruler.y = H * 0.4; ruler.a = 0; ruler.rawA = 0; api.toast('Draw along the edge for a straight line 📏'); }
      save(); layoutRuler(); closePop();
    } else if (b.dataset.act === 'calc') { st.calcOn = !st.calcOn; save(); renderCalcVisibility(); closePop(); }
    renderTools();
  });

  const box = $('#bPop');
  box.addEventListener('input', (e) => {
    if (e.target.id !== 'bSizeRange') return;
    setSize(Number(e.target.value));
    const v = st.size[st.tool];
    const i = box.querySelector('.size-preview i');
    i.style.width = i.style.height = `${v}px`;
    box.querySelector('.size-preview b').textContent = `${v}px`;
    for (const c of box.querySelectorAll('[data-size]')) c.classList.toggle('on', Number(c.dataset.size) === v);
    renderTools();
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.size) { setSize(Number(b.dataset.size)); renderPop(); }
    if (b.dataset.color) { st.color = b.dataset.color; st.tool = 'pencil'; save(); closePop(); }
  });

  // Top bar: undo, redo, more
  $('#bExit').innerHTML = svg('back');
  $('#bUndo').innerHTML = svg('undo');
  $('#bRedo').innerHTML = svg('redo');
  $('#bMore').innerHTML = svg('more');
  $('#bUndo').addEventListener('click', undo);
  $('#bRedo').addEventListener('click', redo);
  $('#bMore').addEventListener('click', (e) => { e.stopPropagation(); togglePop('menu'); });
  const menu = $('#bMenu');
  menu.innerHTML = `
    <div class="pop-title">Board</div>
    <div class="seg bg-seg">${BGS.map(([id, n]) => `<button data-bg="${id}">${n}</button>`).join('')}</div>
    <button class="menu-item" data-act="save">${svg('download')}Save as picture</button>
    <button class="menu-item danger" data-act="clear">${svg('trash')}Clear board</button>`;
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.bg) { st.bg = b.dataset.bg; save(); redraw(); renderPop(); return; }
    if (b.dataset.act === 'save') { closePop(); saveImage(); }
    if (b.dataset.act === 'clear') { closePop(); clearBoard(); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (pop && !e.target.closest('#bPop, #bMenu, #bTools, #bMore')) closePop();
  });
  document.addEventListener('visibilitychange', () => {
    // A stroke can't finish if the app is left mid-line; keep what was drawn.
    if (document.hidden && live) onUp({ pointerId: live.id });
    // Leaving the app: save right away instead of waiting.
    if (document.hidden && saveTimer) saveNow();
  });
  window.addEventListener('pagehide', () => { if (live) onUp({ pointerId: live.id }); if (saveTimer) saveNow(); });
}

/* ---------------- calculator ---------------- */
const calc = { expr: '', prev: '', done: false, pos: null };
const OPS = '+−×÷';
const isOp = (c) => OPS.includes(c);
const NUM_RE = /-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?|[+−×÷]/g;

function evaluate(expr) {
  let e = expr;
  while (e && isOp(e[e.length - 1])) e = e.slice(0, -1);
  if (!e) return null;
  const toks = e.match(NUM_RE);
  if (!toks || toks.join('') !== e) return NaN;
  // Terms remember if they are a bare percentage, like a phone calculator:
  // 200 + 10% = 220 (10% of 200), but 200 × 10% = 20.
  const term = (t) => ({ v: parseFloat(t) / (t.endsWith('%') ? 100 : 1), pct: t.endsWith('%') });
  // × and ÷ first, then + and −
  const stack = [term(toks[0])];
  for (let i = 1; i < toks.length; i += 2) {
    const op = toks[i]; const n = term(toks[i + 1]);
    if (op === '×') { const a = stack.pop(); stack.push({ v: a.v * n.v, pct: false }); }
    else if (op === '÷') { if (n.v === 0) return Infinity; const a = stack.pop(); stack.push({ v: a.v / n.v, pct: false }); }
    else stack.push(op, n);
  }
  let r = stack[0].v;
  for (let i = 1; i < stack.length; i += 2) {
    const n = stack[i + 1].pct ? r * stack[i + 1].v : stack[i + 1].v;
    r = stack[i] === '+' ? r + n : r - n;
  }
  return r;
}
const fmtNum = (n) => {
  if (!Number.isFinite(n)) return null;
  const r = Number(n.toPrecision(12));
  return Math.abs(r) >= 1e15 || (r !== 0 && Math.abs(r) < 1e-9) ? r.toExponential(6).replace(/\.?0+e/, 'e') : String(r);
};
const pretty = (expr) => (expr.match(NUM_RE) || []).map((t, i) => {
  if (isOp(t)) return ` ${t} `;
  const neg = t.startsWith('-');
  let body = neg ? t.slice(1) : t;
  const pct = body.endsWith('%'); if (pct) body = body.slice(0, -1);
  const [a, b] = body.split('.');
  const grouped = (a || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b !== undefined ? `.${b}` : '') + (pct ? '%' : '');
  return neg ? (i ? `(−${grouped})` : `−${grouped}`) : grouped;
}).join('');

const lastNum = (expr) => { const m = expr.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?$/); return m ? m[0] : ''; };

function press(k) {
  let e = calc.expr;
  if (calc.done && (/[\d.]/.test(k))) { e = ''; calc.prev = ''; }
  calc.done = false;
  const last = e[e.length - 1] || '';
  const cur = lastNum(e);
  if (/\d/.test(k)) {
    if (cur.endsWith('%')) e += '×';
    if (cur === '0' || cur === '-0') e = e.slice(0, -1);
    if (cur.replace(/[-.%]/g, '').length >= 15) return renderCalc();
    e += k;
  } else if (k === '.') {
    if (cur.includes('.') || cur.includes('e')) return renderCalc();
    if (cur.endsWith('%')) e += '×';
    e += (cur && /\d$/.test(cur)) ? '.' : '0.';
  } else if (isOp(k)) {
    if (!e) { if (k === '−') e = '-'; return save2(e); }
    if (e === '-') return renderCalc();
    if (isOp(last)) e = e.slice(0, -1);
    if (last === '.') e = e.slice(0, -1);
    e += k;
  } else if (k === '%') {
    if (cur && /\d$/.test(cur)) e += '%';
  } else if (k === '±') {
    if (cur) {
      const start = e.length - cur.length;
      e = e.slice(0, start) + (cur.startsWith('-') ? cur.slice(1) : `-${cur}`);
    } else if (!e || isOp(last)) e += '-';
  } else if (k === '⌫') {
    e = e.slice(0, -1);
  } else if (k === 'AC') {
    e = ''; calc.prev = '';
  } else if (k === '=') {
    const r = evaluate(e);
    if (r == null) return renderCalc();
    const out = fmtNum(r);
    calc.prev = `${pretty(e)} =`;
    if (out == null) { calc.expr = ''; calc.done = true; renderCalc(r === Infinity || r === -Infinity ? 'Can’t divide by 0' : 'Error'); return; }
    e = out;
    calc.done = true;
  }
  save2(e);
}
function save2(e) { calc.expr = e; renderCalc(); }

function renderCalc(msg) {
  const e = calc.expr;
  if (msg) { $('#cExpr').textContent = calc.prev; $('#cOut').textContent = msg; $('#cOut').classList.add('err'); return; }
  $('#cOut').classList.remove('err');
  const hasOp = /[+−×÷%]/.test(e.slice(1));
  if (calc.done) {
    $('#cExpr').textContent = calc.prev;
    $('#cOut').textContent = pretty(e) || '0';
  } else {
    $('#cExpr').textContent = hasOp ? pretty(e) : (calc.prev || '');
    const r = hasOp ? fmtNum(evaluate(e)) : null;
    $('#cOut').textContent = hasOp ? (r == null ? '…' : `= ${pretty(r)}`) : (pretty(e) || (e === '-' ? '−' : '0'));
  }
  const out = $('#cOut');
  out.style.fontSize = out.textContent.length > 12 ? '22px' : '';
}

function renderCalcVisibility() {
  const c = $('#bCalc');
  c.hidden = !st.calcOn;
  if (st.calcOn) placeCalc();
}
function placeCalc() {
  const c = $('#bCalc');
  const cw = c.offsetWidth || 240; const ch = c.offsetHeight || 360;
  if (!calc.pos) calc.pos = { x: W - cw - 12, y: 70 };
  calc.pos.x = Math.min(Math.max(8, calc.pos.x), Math.max(8, W - cw - 8));
  calc.pos.y = Math.min(Math.max(8, calc.pos.y), Math.max(8, H - ch - 80));
  c.style.transform = `translate(${calc.pos.x}px, ${calc.pos.y}px)`;
}

function initCalc() {
  const keys = ['AC', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '±', '0', '.', '='];
  $('#cKeys').innerHTML = keys.map((k) => {
    const cls = k === '=' ? 'k-eq' : isOp(k) ? 'k-op' : /^(AC|⌫|%|±)$/.test(k) ? 'k-fn' : '';
    return `<button data-k="${k}" class="${cls}" aria-label="${{ '⌫': 'Delete', '±': 'Plus or minus', AC: 'All clear', '−': 'Minus', '×': 'Times', '÷': 'Divide by' }[k] || k}">${k}</button>`;
  }).join('');
  $('#cKeys').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    press(b.dataset.k);
    try { navigator.vibrate && navigator.vibrate(6); } catch { /* ignore */ }
  });
  $('#bCalcClose').innerHTML = svg('close');
  $('#bCalcClose').addEventListener('click', () => { st.calcOn = false; save(); renderCalcVisibility(); renderTools(); });

  // Drag by the top bar
  const head = $('#bCalcHead');
  let drag = null;
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    head.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, px: calc.pos.x, py: calc.pos.y };
  });
  head.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    calc.pos = { x: drag.px + e.clientX - drag.x, y: drag.py + e.clientY - drag.y };
    placeCalc();
  });
  const stop = () => { drag = null; };
  head.addEventListener('pointerup', stop);
  head.addEventListener('pointercancel', stop);
  renderCalc();
}

/* ---------------- keyboard (tablet with keyboard / computer) ---------------- */
function onKey(e) {
  if ($('#boardView').hidden || e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod || !st.calcOn) return;
  const map = { '*': '×', x: '×', '/': '÷', '-': '−', '+': '+', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'AC', '%': '%', '.': '.', ',': '.' };
  const k = /^\d$/.test(e.key) ? e.key : map[e.key];
  if (k) { e.preventDefault(); press(k); }
}

/* ---------------- public ---------------- */
export function renderBoard() {
  if (!st) return;
  resize();
  renderTools();
  renderCalcVisibility();
}

export function initBoard(options) {
  api = options;
  st = load();
  board = $('#board');
  canvas = $('#bCanvas');
  ctx = canvas.getContext('2d');
  buildRuler();
  initToolbar();
  initRulerGestures();
  initCalc();
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  document.addEventListener('keydown', onKey);
  // Redraw when the board changes size (rotation, opening the board).
  // Plain/Grid boards follow the app theme: repaint (ink colour changes too).
  new MutationObserver(() => {
    renderTools();
    if (W) redraw();
    if (pop) renderPop();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new ResizeObserver(() => {
    if ($('#boardView').hidden) return;
    resize();
    if (st.calcOn) placeCalc();
  }).observe(board);
  renderTools();
}
