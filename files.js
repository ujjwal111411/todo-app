// Files: open documents right inside the app, without installing other apps.
// PDF, Word (.docx), Excel (.xlsx/.xls/.csv/.ods), PowerPoint (.pptx), images,
// video, audio, text and code. Files are read straight from the phone and are
// never copied or uploaded, so they take no storage. The reader for each
// format is downloaded only the first time you open that kind of file, then
// kept for offline use.

const CDN = 'https://cdnjs.cloudflare.com/ajax/libs';
const LIBS = {
  pdf: `${CDN}/pdf.js/3.11.174/pdf.min.js`,
  pdfWorker: `${CDN}/pdf.js/3.11.174/pdf.worker.min.js`,
  mammoth: `${CDN}/mammoth/1.6.0/mammoth.browser.min.js`,
  xlsx: `${CDN}/xlsx/0.18.5/xlsx.full.min.js`,
  jszip: `${CDN}/jszip/3.10.1/jszip.min.js`,
};

const I = {
  close: '<path d="M15 6l-6 6 6 6"/>',
  open: '<path d="M12 4v12M7 9l5-5 5 5M5 20h14"/>',
  zoomIn: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5M8 11h6M11 8v6"/>',
  zoomOut: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5M8 11h6"/>',
  save: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;
const $ = (s) => document.querySelector(s);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let api = null;
let current = null;   // { file, kind, cleanup[] }
let openToken = 0;    // ignore results from a file that was closed meanwhile

/* ---------------- file types ---------------- */
const TYPES = [
  { kind: 'pdf', label: 'PDF', emoji: '📕', ext: ['pdf'], mime: ['application/pdf'] },
  { kind: 'docx', label: 'Word', emoji: '📘', ext: ['docx', 'docm', 'dotx'], mime: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] },
  { kind: 'sheet', label: 'Excel', emoji: '📗', ext: ['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv'], mime: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv', 'application/vnd.oasis.opendocument.spreadsheet'] },
  { kind: 'pptx', label: 'PowerPoint', emoji: '📙', ext: ['pptx', 'ppsx', 'pptm', 'potx'], mime: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'] },
  { kind: 'image', label: 'Images', emoji: '🖼️', ext: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico', 'heic'], mime: ['image/'] },
  { kind: 'video', label: 'Video', emoji: '🎬', ext: ['mp4', 'webm', 'mkv', 'mov', '3gp', 'm4v'], mime: ['video/'] },
  { kind: 'audio', label: 'Audio', emoji: '🎧', ext: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'amr'], mime: ['audio/'] },
  { kind: 'html', label: 'Web page', emoji: '🌐', ext: ['html', 'htm'], mime: ['text/html'] },
  { kind: 'text', label: 'Text & code', emoji: '📝', ext: ['txt', 'md', 'json', 'xml', 'log', 'js', 'ts', 'css', 'py', 'java', 'c', 'cpp', 'h', 'sql', 'yml', 'yaml', 'ini', 'csv', 'srt', 'vtt', 'kt', 'dart', 'sh', 'rtf'], mime: ['text/', 'application/json', 'application/xml'] },
  { kind: 'old', label: 'Old Office', ext: ['doc', 'ppt', 'pps', 'odt', 'odp', 'pages', 'key', 'numbers'], mime: ['application/msword', 'application/vnd.ms-powerpoint'] },
];
const extOf = (name) => { const m = /\.([a-z0-9]+)$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; };
function kindOf(file) {
  const ext = extOf(file.name);
  const byExt = TYPES.find((t) => t.ext.includes(ext));
  if (byExt) return byExt.kind;
  const type = file.type || '';
  const byMime = TYPES.find((t) => t.mime.some((m) => (m.endsWith('/') ? type.startsWith(m) : type === m)));
  return byMime ? byMime.kind : 'unknown';
}
const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/* ---------------- loading readers ---------------- */
const loaded = new Map();
function loadScript(url) {
  if (!loaded.has(url)) {
    loaded.set(url, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.crossOrigin = 'anonymous';
      s.onload = resolve;
      s.onerror = () => { loaded.delete(url); s.remove(); reject(new Error('reader-download')); };
      document.head.append(s);
    }));
  }
  return loaded.get(url);
}
let pdfReady = null;
function loadPdf() {
  if (!pdfReady) {
    pdfReady = (async () => {
      await loadScript(LIBS.pdf);
      // Load the worker through fetch (so it's cached for offline use) and run it from a blob.
      const res = await fetch(LIBS.pdfWorker, { mode: 'cors' });
      if (!res.ok) throw new Error('reader-download');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(await res.blob());
      return window.pdfjsLib;
    })().catch((e) => { pdfReady = null; throw e; });
  }
  return pdfReady;
}

/* ---------------- home screen ---------------- */
function renderHome() {
  const home = $('#filesHome');
  if (home.childElementCount) return;
  home.innerHTML = `
    <div class="drop" id="dropZone">
      <div class="drop-art" aria-hidden="true"><span>📄</span><span>📊</span><span>🖼️</span></div>
      <h2>Open any file</h2>
      <p>PDFs, Word, Excel, PowerPoint, photos, videos and more. No extra apps needed.</p>
      <button id="pickBtn" class="btn primary big">${svg('open')}Choose a file</button>
      <small class="drop-note">Files open straight from your phone. Nothing is copied or uploaded, so it uses no storage.</small>
    </div>
    <div class="type-grid">${TYPES.filter((t) => t.emoji).map((t) => `<div class="type-chip"><span>${t.emoji}</span>${esc(t.label)}<small>${t.ext.slice(0, 3).map((e) => `.${e}`).join(' ')}</small></div>`).join('')}</div>
    <div class="files-tip"><b>Tip:</b> in your Files app or WhatsApp, tap <b>Share</b> on a document and pick <b>My Tasks</b> to open it here.</div>`;
  $('#pickBtn').addEventListener('click', () => $('#fileInput').click());
  const zone = $('#dropZone');
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    const f = e.dataTransfer.files[0];
    if (f) openFile(f);
  });
}

/* ---------------- viewer ---------------- */
export const isFileOpen = () => !!current;
export function closeFile() {
  openToken++;
  if (current) current.cleanup.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
  current = null;
  $('#vBody').replaceChildren();
  $('#vTools').replaceChildren();
  $('#viewer').hidden = true;
  $('#filesHome').hidden = false;
}

function toolBtn(icon, label, onClick) {
  const b = h('button', 'icon-btn');
  b.innerHTML = svg(icon);
  b.setAttribute('aria-label', label);
  b.title = label;
  b.addEventListener('click', onClick);
  $('#vTools').append(b);
  return b;
}
function message(emoji, title, text) {
  const box = h('div', 'v-msg');
  box.append(h('div', 'big', emoji), h('b', null, title), h('p', null, text));
  $('#vBody').replaceChildren(box);
}
function loading(text) {
  const box = h('div', 'v-msg');
  box.append(h('div', 'spinner'), h('p', null, text));
  $('#vBody').replaceChildren(box);
}
// Documents are shown in a sandbox: they can't run code or reach the app.
function sandboxFrame(html, css) {
  const f = document.createElement('iframe');
  f.className = 'doc-frame';
  f.setAttribute('sandbox', '');
  f.setAttribute('referrerpolicy', 'no-referrer');
  f.srcdoc = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css || ''}</style>${html}`;
  return f;
}

export async function openFile(file) {
  closeFile();
  const token = ++openToken;
  const kind = kindOf(file);
  current = { file, kind, cleanup: [] };
  $('#filesHome').hidden = true;
  $('#viewer').hidden = false;
  if (api.onOpen) api.onOpen();
  $('#vName').textContent = file.name || 'Untitled';
  $('#vInfo').textContent = `${(TYPES.find((t) => t.kind === kind) || { label: 'File' }).label} · ${fmtSize(file.size)}`;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    toolBtn('share', 'Share or open in another app', () => navigator.share({ files: [file], title: file.name }).catch(() => {}));
  }
  const alive = () => token === openToken;
  try {
    if (kind === 'pdf') await showPdf(file, alive);
    else if (kind === 'docx') await showDocx(file, alive);
    else if (kind === 'sheet') await showSheet(file, alive);
    else if (kind === 'pptx') await showPptx(file, alive);
    else if (kind === 'image') showMedia(file, 'img');
    else if (kind === 'video') showMedia(file, 'video');
    else if (kind === 'audio') showMedia(file, 'audio');
    else if (kind === 'html') { const t = await file.text(); if (alive()) $('#vBody').replaceChildren(sandboxFrame(t)); }
    else if (kind === 'text') await showText(file, alive);
    else if (kind === 'old') {
      message('🗂️', 'Old file format', `.${extOf(file.name)} files use an old format that can’t be opened here. Open it once in Google Docs, Slides or Office and save it as .docx / .pptx, then it opens here.`);
    } else if (await looksLikeText(file)) await showText(file, alive);
    else message('🤔', 'Can’t preview this file', 'This kind of file can’t be shown here. Use Share to open it in another app.');
  } catch (e) {
    if (!alive()) return;
    console.warn('Open failed', e);
    if (e && e.message === 'reader-download') message('📶', 'You’re offline', 'The reader for this kind of file downloads the first time you use it. Connect to the internet once and try again.');
    else message('😵', 'Couldn’t open this file', 'It may be damaged or password-protected.');
  }
}

/* ---------------- images, video, audio ---------------- */
function showMedia(file, tag) {
  const url = URL.createObjectURL(file);
  current.cleanup.push(() => URL.revokeObjectURL(url));
  const wrap = h('div', `media-wrap ${tag}`);
  const m = document.createElement(tag);
  m.src = url;
  if (tag === 'img') {
    m.alt = file.name;
    m.onerror = () => message('🖼️', 'Can’t show this image', extOf(file.name) === 'heic' ? 'HEIC photos aren’t supported by this browser. Share it as JPG instead.' : 'The image may be damaged.');
    // Tap to switch between fit-to-screen and full size.
    m.addEventListener('click', () => wrap.classList.toggle('zoomed'));
  } else {
    m.controls = true;
    m.playsInline = true;
    m.onerror = () => message('🎞️', 'Can’t play this file', 'This format isn’t supported by the phone’s browser.');
  }
  wrap.append(m);
  $('#vBody').replaceChildren(wrap);
}

/* ---------------- text ---------------- */
async function looksLikeText(file) {
  const head = new Uint8Array(await file.slice(0, 2048).arrayBuffer());
  return head.length > 0 && !head.includes(0);
}
async function showText(file, alive) {
  const MAX = 3 * 1048576;
  let text = await file.slice(0, MAX).text();
  if (!alive()) return;
  if (extOf(file.name) === 'json') { try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* show as is */ } }
  // Text can be edited and saved as a copy.
  const area = h('textarea', 'text-view');
  area.value = text;
  area.spellcheck = false;
  area.setAttribute('aria-label', 'File contents');
  const wrap = h('div', 'text-wrap');
  if (file.size > MAX) wrap.append(h('div', 'v-note', `Showing the first 3 MB of ${fmtSize(file.size)}.`));
  wrap.append(area);
  $('#vBody').replaceChildren(wrap);
  toolBtn('save', 'Save a copy', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([area.value], { type: 'text/plain' }));
    a.download = file.name || 'note.txt';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    api.toast('Saved to your downloads');
  });
}

/* ---------------- PDF ---------------- */
async function showPdf(file, alive) {
  loading('Opening PDF…');
  const pdfjs = await loadPdf();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, isEvalSupported: false });
  current.cleanup.push(() => task.destroy());
  const doc = await task.promise;
  if (!alive()) return;
  $('#vInfo').textContent += ` · ${doc.numPages} page${doc.numPages > 1 ? 's' : ''}`;
  const body = h('div', 'pdf-pages');
  const scroller = $('#vBody');
  scroller.replaceChildren(body);
  let zoom = 1;
  const first = await doc.getPage(1);
  const base = first.getViewport({ scale: 1 });
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const slot = h('div', 'pdf-page');
    slot.dataset.n = i;
    slot.style.aspectRatio = `${base.width} / ${base.height}`;
    body.append(slot);
    pages.push(slot);
  }
  const counter = h('div', 'page-count', `1 / ${doc.numPages}`);
  scroller.append(counter);

  // Draw pages only when they come near the screen.
  const drawn = new Map();
  const draw = async (slot) => {
    const n = Number(slot.dataset.n);
    const width = slot.clientWidth;
    if (!width || drawn.get(n) === width) return;
    drawn.set(n, width);
    const page = await doc.getPage(n);
    if (!alive()) return;
    const vp1 = page.getViewport({ scale: 1 });
    slot.style.aspectRatio = `${vp1.width} / ${vp1.height}`;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const vp = page.getViewport({ scale: (width / vp1.width) * ratio });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    if (alive()) slot.replaceChildren(c);
  };
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) draw(en.target).catch(() => {});
  }, { root: scroller, rootMargin: '600px 0px' });
  pages.forEach((p) => io.observe(p));
  current.cleanup.push(() => io.disconnect());

  const onScroll = () => {
    const mid = scroller.scrollTop + scroller.clientHeight / 3;
    let n = 1;
    for (const p of pages) { if (p.offsetTop <= mid) n = Number(p.dataset.n); else break; }
    counter.textContent = `${n} / ${doc.numPages}`;
  };
  scroller.addEventListener('scroll', onScroll, { passive: true });
  current.cleanup.push(() => scroller.removeEventListener('scroll', onScroll));

  const setZoom = (z) => {
    const before = scroller.scrollTop / Math.max(1, scroller.scrollHeight);
    zoom = Math.min(3, Math.max(1, z));
    body.style.width = `${zoom * 100}%`;
    scroller.scrollTop = before * scroller.scrollHeight;
    drawn.clear();
    pages.forEach((p) => { io.unobserve(p); io.observe(p); });
  };
  toolBtn('zoomOut', 'Zoom out', () => setZoom(zoom - 0.5));
  toolBtn('zoomIn', 'Zoom in', () => setZoom(zoom + 0.5));
}

/* ---------------- Word ---------------- */
const PAGE_CSS = `
  html { background: #e9e9ee; }
  body { margin: 12px auto; max-width: 820px; background: #fff; color: #1b1b1f; padding: 28px 24px; border-radius: 6px;
    font: 15px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; box-shadow: 0 2px 14px rgba(0,0,0,.12); overflow-wrap: anywhere; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; display: block; overflow-x: auto; }
  td, th { border: 1px solid #ccc; padding: 6px 8px; vertical-align: top; }
  h1, h2, h3 { line-height: 1.25; }
  h1.title { font-size: 2em; margin-top: 0; }
  a { color: #4a3aff; }
  @media (max-width: 600px) { body { margin: 0; border-radius: 0; padding: 20px 16px; } }`;
async function showDocx(file, alive) {
  loading('Opening document…');
  await loadScript(LIBS.mammoth);
  const result = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
    styleMap: ["p[style-name='Title'] => h1.title:fresh", "p[style-name='Subtitle'] => h2.subtitle:fresh"],
  });
  if (!alive()) return;
  $('#vBody').replaceChildren(sandboxFrame(result.value || '<p><i>This document is empty.</i></p>', PAGE_CSS));
}

/* ---------------- Excel / CSV ---------------- */
const SHEET_CSS = `
  html { background: #fff; }
  body { margin: 0; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1b1b1f; }
  table { border-collapse: collapse; }
  td, th { border: 1px solid #d9d9e0; padding: 4px 8px; white-space: nowrap; min-width: 40px; }
  tr:first-child td { background: #f3f3f7; font-weight: 600; position: sticky; top: 0; }
  td:empty { min-width: 24px; }`;
async function showSheet(file, alive) {
  loading('Opening spreadsheet…');
  await loadScript(LIBS.xlsx);
  const XLSX = window.XLSX;
  const ext = extOf(file.name);
  const wb = ext === 'csv' || ext === 'tsv'
    ? XLSX.read(await file.text(), { type: 'string', FS: ext === 'tsv' ? '\t' : undefined })
    : XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true });
  if (!alive()) return;
  const wrap = h('div', 'sheet-wrap');
  const tabs = h('div', 'sheet-tabs');
  const holder = h('div', 'sheet-holder');
  const show = (name) => {
    for (const b of tabs.children) b.classList.toggle('on', b.textContent === name);
    const html = XLSX.utils.sheet_to_html(wb.Sheets[name], { header: '', footer: '' });
    holder.replaceChildren(sandboxFrame(html, SHEET_CSS));
  };
  for (const name of wb.SheetNames) {
    const b = h('button', null, name);
    b.addEventListener('click', () => show(name));
    tabs.append(b);
  }
  if (wb.SheetNames.length > 1) wrap.append(tabs);
  wrap.append(holder);
  $('#vBody').replaceChildren(wrap);
  show(wb.SheetNames[0]);
}

/* ---------------- PowerPoint ---------------- */
// A light-weight slide viewer: places each slide's text boxes, pictures and
// simple shapes where they sit on the slide. Charts and animations aren't shown.
const EMU_PER_PT = 12700;
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const parseXml = (t) => new DOMParser().parseFromString(t, 'application/xml');
const kids = (node, name) => (node ? [...node.children].filter((c) => c.localName === name) : []);
const kid = (node, name) => kids(node, name)[0] || null;
const desc = (node, name) => (node ? node.getElementsByTagNameNS('*', name)[0] || null : null);

function resolvePath(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}
async function readRels(zip, path) {
  const relPath = path.replace(/([^/]+)$/, '_rels/$1.rels');
  const f = zip.file(relPath);
  const map = {};
  if (!f) return map;
  const x = parseXml(await f.async('string'));
  for (const r of x.getElementsByTagName('Relationship')) {
    map[r.getAttribute('Id')] = { type: r.getAttribute('Type') || '', target: resolvePath(path, r.getAttribute('Target') || ''), external: r.getAttribute('TargetMode') === 'External' };
  }
  return map;
}
function xfrmOf(node) {
  const x = desc(node, 'xfrm');
  if (!x) return null;
  const off = kid(x, 'off'); const ext = kid(x, 'ext');
  if (!off || !ext) return null;
  const g = { x: +off.getAttribute('x'), y: +off.getAttribute('y'), w: +ext.getAttribute('cx'), h: +ext.getAttribute('cy') };
  const chOff = kid(x, 'chOff'); const chExt = kid(x, 'chExt');
  if (chOff && chExt) g.ch = { x: +chOff.getAttribute('x'), y: +chOff.getAttribute('y'), w: +chExt.getAttribute('cx') || 1, h: +chExt.getAttribute('cy') || 1 };
  g.rot = +(x.getAttribute('rot') || 0) / 60000;
  return g;
}
const phOf = (node) => { const ph = desc(node, 'ph'); return ph ? { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') } : null; };
function findPh(tree, ph) {
  if (!tree || !ph) return null;
  for (const sp of tree.getElementsByTagNameNS('*', 'sp')) {
    const p = phOf(sp);
    if (!p) continue;
    if ((ph.idx && p.idx === ph.idx) || p.type === ph.type || (ph.type === 'ctrTitle' && p.type === 'title') || (ph.type === 'subTitle' && p.type === 'body')) {
      const g = xfrmOf(sp);
      if (g) return g;
    }
  }
  return null;
}
const srgb = (node) => { const c = node && desc(node, 'srgbClr'); return c ? `#${c.getAttribute('val')}` : null; };
const solidFill = (node) => { const f = node && kid(node, 'solidFill'); return f ? srgb(f) : null; };
const isDark = (hex) => { if (!hex) return false; const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 110; };

async function showPptx(file, alive) {
  loading('Opening slides…');
  await loadScript(LIBS.jszip);
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
  const presPath = 'ppt/presentation.xml';
  const pres = parseXml(await zip.file(presPath).async('string'));
  const sz = desc(pres, 'sldSz');
  const SW = sz ? +sz.getAttribute('cx') : 12192000;
  const SH = sz ? +sz.getAttribute('cy') : 6858000;
  const presRels = await readRels(zip, presPath);
  const ids = [...pres.getElementsByTagNameNS('*', 'sldId')].map((n) => n.getAttributeNS(R, 'id') || n.getAttribute('r:id'));
  const slidePaths = ids.map((id) => presRels[id] && presRels[id].target).filter(Boolean);
  if (!alive()) return;
  $('#vInfo').textContent += ` · ${slidePaths.length} slide${slidePaths.length === 1 ? '' : 's'}`;
  const deck = h('div', 'deck');
  $('#vBody').replaceChildren(deck);
  const urls = [];
  current.cleanup.push(() => urls.forEach((u) => URL.revokeObjectURL(u)));
  const layoutCache = new Map();
  const loadTree = async (path) => {
    if (!layoutCache.has(path)) {
      layoutCache.set(path, (async () => {
        const f = zip.file(path);
        if (!f) return { tree: null, rels: {} };
        return { tree: parseXml(await f.async('string')), rels: await readRels(zip, path) };
      })());
    }
    return layoutCache.get(path);
  };
  const ptW = SW / EMU_PER_PT;

  for (let si = 0; si < slidePaths.length; si++) {
    const path = slidePaths[si];
    const f = zip.file(path);
    if (!f) continue;
    const x = parseXml(await f.async('string'));
    const rels = await readRels(zip, path);
    const layoutRel = Object.values(rels).find((r) => r.type.endsWith('/slideLayout'));
    const layout = layoutRel ? await loadTree(layoutRel.target) : { tree: null, rels: {} };
    const masterRel = Object.values(layout.rels).find((r) => r.type.endsWith('/slideMaster'));
    const master = masterRel ? await loadTree(masterRel.target) : { tree: null };
    if (!alive()) return;

    const bgOf = (tree) => { const bg = tree && desc(tree, 'bgPr'); return bg ? solidFill(bg) : null; };
    const bg = bgOf(x) || bgOf(layout.tree) || bgOf(master.tree) || '#ffffff';
    const slide = h('div', 'slide');
    slide.style.aspectRatio = `${SW} / ${SH}`;
    slide.style.background = bg;
    const defaultColor = isDark(bg) ? '#ffffff' : '#1b1b1f';
    const pct = (v, total) => `${(v / total) * 100}%`;

    const place = async (node, map) => {
      for (const n of node.children) {
        const name = n.localName;
        if (name === 'grpSp') {
          const g = xfrmOf(kid(n, 'grpSpPr'));
          const inner = g && g.ch
            ? (r) => map({ x: g.x + (r.x - g.ch.x) * (g.w / g.ch.w), y: g.y + (r.y - g.ch.y) * (g.h / g.ch.h), w: r.w * (g.w / g.ch.w), h: r.h * (g.h / g.ch.h), rot: r.rot })
            : map;
          await place(n, inner);
          continue;
        }
        if (name !== 'sp' && name !== 'pic' && name !== 'graphicFrame' && name !== 'cxnSp') continue;
        const ph = phOf(n);
        let g = xfrmOf(name === 'graphicFrame' ? n : kid(n, 'spPr'));
        if (!g && ph) g = findPh(layout.tree, ph) || findPh(master.tree, ph);
        if (!g) continue;
        g = map(g);
        const box = h('div', 'shape');
        box.style.left = pct(g.x, SW); box.style.top = pct(g.y, SH);
        box.style.width = pct(g.w, SW); box.style.height = pct(g.h, SH);
        if (g.rot) box.style.transform = `rotate(${g.rot}deg)`;

        if (name === 'pic') {
          const blip = desc(n, 'blip');
          const rid = blip && (blip.getAttributeNS(R, 'embed') || blip.getAttribute('r:embed'));
          const rel = rid && rels[rid];
          const media = rel && !rel.external && zip.file(rel.target);
          if (!media || /\.(emf|wmf)$/i.test(rel.target)) continue;
          const blob = await media.async('blob');
          const u = URL.createObjectURL(blob);
          urls.push(u);
          const img = new Image();
          img.src = u; img.alt = ''; img.loading = 'lazy';
          box.append(img);
          slide.append(box);
          continue;
        }
        const spPr = kid(n, 'spPr');
        const fill = spPr && solidFill(spPr);
        if (fill) box.style.background = fill;
        const geom = spPr && desc(spPr, 'prstGeom');
        if (geom && geom.getAttribute('prst') === 'ellipse') box.style.borderRadius = '50%';
        if (geom && geom.getAttribute('prst') === 'roundRect') box.style.borderRadius = '8%/14%';
        const ln = spPr && kid(spPr, 'ln');
        const lnColor = ln && solidFill(ln);
        if (lnColor) box.style.border = `max(1px, .15cqw) solid ${lnColor}`;

        if (name === 'graphicFrame') {
          const tbl = desc(n, 'tbl');
          if (!tbl) continue;
          const table = h('table', 'slide-table');
          for (const tr of kids(tbl, 'tr')) {
            const row = h('tr');
            for (const tc of kids(tr, 'tc')) {
              const td = h('td', null, [...tc.getElementsByTagNameNS(A, 't')].map((t) => t.textContent).join(' '));
              row.append(td);
            }
            table.append(row);
          }
          box.append(table);
          box.style.color = defaultColor;
          slide.append(box);
          continue;
        }

        const tx = kid(n, 'txBody');
        if (tx) {
          const isTitle = ph && (ph.type === 'title' || ph.type === 'ctrTitle');
          const bodyPr = kid(tx, 'bodyPr');
          const anchor = bodyPr && bodyPr.getAttribute('anchor');
          box.classList.add('has-text');
          box.style.justifyContent = anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : (isTitle ? 'center' : 'flex-start');
          const textColor = isDark(fill) ? '#ffffff' : (fill ? '#1b1b1f' : defaultColor);
          const isBody = ph && (ph.type === 'body' || ph.idx) && !isTitle && ph.type !== 'subTitle';
          for (const p of kids(tx, 'p')) {
            const para = h('p');
            const pPr = kid(p, 'pPr');
            const algn = pPr && pPr.getAttribute('algn');
            if (algn) para.style.textAlign = { ctr: 'center', r: 'right', just: 'justify' }[algn] || 'left';
            else if (ph && (ph.type === 'ctrTitle' || ph.type === 'subTitle')) para.style.textAlign = 'center';
            const lvl = pPr ? +(pPr.getAttribute('lvl') || 0) : 0;
            const noBullet = pPr && kid(pPr, 'buNone');
            let any = false;
            let sizePt = isTitle ? 40 : isBody ? 24 : 18;
            for (const r of p.children) {
              if (r.localName !== 'r' && r.localName !== 'fld' && r.localName !== 'br') continue;
              if (r.localName === 'br') { para.append(document.createElement('br')); continue; }
              const t = kid(r, 't');
              if (!t) continue;
              const span = h('span', null, t.textContent);
              const rPr = kid(r, 'rPr');
              if (rPr) {
                if (rPr.getAttribute('sz')) sizePt = +rPr.getAttribute('sz') / 100;
                if (rPr.getAttribute('b') === '1') span.style.fontWeight = '700';
                if (rPr.getAttribute('i') === '1') span.style.fontStyle = 'italic';
                if (rPr.getAttribute('u') && rPr.getAttribute('u') !== 'none') span.style.textDecoration = 'underline';
                const c = solidFill(rPr);
                if (c) span.style.color = c;
              }
              span.style.fontSize = `${((sizePt / ptW) * 100).toFixed(3)}cqw`;
              para.append(span);
              any = true;
            }
            if (!any) { para.innerHTML = '&nbsp;'; para.style.fontSize = `${((sizePt / ptW) * 100).toFixed(3)}cqw`; }
            else if (isBody && !noBullet) { para.classList.add('bullet'); para.style.paddingLeft = `${(lvl + 1) * 2.2}cqw`; }
            if (isTitle) para.style.fontWeight = '700';
            box.append(para);
          }
          box.style.color = textColor;
        }
        slide.append(box);
      }
    };
    const tree = desc(x, 'spTree');
    if (tree) await place(tree, (g) => g);
    const holder = h('div', 'slide-holder');
    holder.append(h('div', 'slide-num', `${si + 1}`), slide);
    deck.append(holder);
  }
  if (!slidePaths.length) message('📙', 'No slides found', 'This presentation looks empty.');
}

/* ---------------- shared from other apps ---------------- */
export async function openSharedFile() {
  try {
    const cache = await caches.open('share-inbox');
    const res = await cache.match('shared-file');
    if (!res) return;
    await cache.delete('shared-file');
    const name = decodeURIComponent(res.headers.get('x-name') || 'shared-file');
    const blob = await res.blob();
    openFile(new File([blob], name, { type: blob.type }));
  } catch (e) { console.warn('Could not open shared file', e); }
}

/* ---------------- public ---------------- */
export function renderFiles() {
  renderHome();
}

export function initFiles(options) {
  api = options;
  $('#vClose').innerHTML = svg('close');
  $('#vClose').addEventListener('click', () => (api.requestClose ? api.requestClose() : closeFile()));
  $('#fileInput').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) openFile(f);
  });
}
