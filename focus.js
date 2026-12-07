// Focus mode: a focus / rest timer (Pomodoro style).
// The timer stores its end time, so it stays correct across reloads,
// switching apps and screen-off; when you come back it catches up.

const KEY = 'todo.focus.v1';
const MODES = {
  focus: { label: 'Focus', verb: 'Focus time' },
  short: { label: 'Short rest', verb: 'Short rest' },
  long: { label: 'Long rest', verb: 'Long rest' },
};
// One-tap lengths (minutes) shown under the timer, and the −/+ step.
const PRESETS = { focus: [15, 25, 45, 60], short: [3, 5, 10], long: [10, 15, 30] };
const STEP = { focus: 5, short: 1, long: 5 };
const LIMITS = { focus: [1, 180], short: [1, 60], long: [1, 90] };
const MAX_SESSION = 180 * 60000;

const DEFAULTS = {
  durations: { focus: 25, short: 5, long: 15 },
  longEvery: 4,
  autoStart: false,
  sound: true,
};

const $ = (s) => document.querySelector(s);
const pad = (n) => String(n).padStart(2, '0');
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

let api = null;          // { getTasks, completeTask, openTask, notify, onChange }
let s = null;            // persisted state
let tickTimer = null;
let endTimer = null;
let wakeLock = null;
let audioCtx = null;
let lastOptionsSig = '';
let customOpen = false;  // the "Custom" minutes box under the timer

function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch { /* ignore */ }
  d = d || {};
  const settings = { ...DEFAULTS, ...(d.settings || {}), durations: { ...DEFAULTS.durations, ...((d.settings || {}).durations || {}) } };
  const mode = MODES[d.mode] ? d.mode : 'focus';
  const full = Math.max(1, Number(settings.durations[mode]) || 1) * 60000;
  const remaining = typeof d.remaining === 'number' ? d.remaining : full;
  const st = {
    mode,
    running: !!d.running,
    endAt: d.endAt || null,
    remaining,
    total: Math.max(typeof d.total === 'number' ? d.total : full, remaining), // length of this session
    cycle: d.cycle || 0,
    taskId: d.taskId || null,
    settings,
    stats: d.stats && d.stats.date === todayKey() ? d.stats : { date: todayKey(), sessions: 0, minutes: 0 },
  };
  return st;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }

const duration = (mode) => Math.max(1, Number(s.settings.durations[mode]) || 1) * 60000;
const remainingMs = () => (s.running ? Math.max(0, s.endAt - Date.now()) : s.remaining);
// Not started yet (or reset): the length can be changed as the new default.
const isIdle = () => !s.running && s.remaining >= s.total;
const fmt = (ms) => { const t = Math.ceil(ms / 1000); return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };

/* ---------------- controls ---------------- */
function start() {
  unlockAudio();
  customOpen = false;
  if (remainingMs() <= 0) s.remaining = s.total = duration(s.mode);
  s.endAt = Date.now() + s.remaining;
  s.running = true;
  save();
  arm();
  render();
}
function pause() {
  s.remaining = remainingMs();
  s.running = false;
  s.endAt = null;
  save();
  disarm();
  render();
}
function reset() {
  s.running = false;
  s.endAt = null;
  s.remaining = s.total = duration(s.mode);
  save();
  disarm();
  render();
}
function setMode(mode, keepRunning = false) {
  s.mode = mode;
  customOpen = false;
  s.remaining = s.total = duration(mode);
  s.running = keepRunning;
  s.endAt = keepRunning ? Date.now() + s.remaining : null;
  save();
  if (keepRunning) arm(); else disarm();
  render();
}
function finish(counted) {
  const was = s.mode;
  let next;
  if (was === 'focus') {
    if (counted) {
      const mins = Math.round(s.total / 60000);
      if (s.stats.date !== todayKey()) s.stats = { date: todayKey(), sessions: 0, minutes: 0 };
      s.stats.sessions += 1;
      s.stats.minutes += mins;
    }
    s.cycle += 1;
    next = s.cycle % Math.max(2, s.settings.longEvery) === 0 ? 'long' : 'short';
  } else {
    if (was === 'long') s.cycle = 0;
    next = 'focus';
  }
  if (counted) alertDone(was, next);
  setMode(next, s.settings.autoStart && counted);
}

/* ---------------- changing the length ---------------- */
// Before starting: sets this mode's length (remembered for next time).
function setLength(min) {
  const [lo, hi] = LIMITS[s.mode];
  s.settings.durations[s.mode] = Math.min(hi, Math.max(lo, Math.round(min) || lo));
  s.remaining = s.total = duration(s.mode);
  customOpen = false;
  save();
  render();
}
// −/+ buttons. Idle: change the length. Running or paused: only this session.
function adjust(sign) {
  const stepMs = STEP[s.mode] * 60000;
  if (isIdle()) {
    const cur = s.settings.durations[s.mode];
    // From an odd length like 23, the first step lands on a round number.
    const next = sign > 0 ? Math.floor(cur / STEP[s.mode]) * STEP[s.mode] + STEP[s.mode] : Math.ceil(cur / STEP[s.mode]) * STEP[s.mode] - STEP[s.mode];
    setLength(next);
    return;
  }
  const rem = remainingMs();
  let next = rem + sign * stepMs;
  if (sign < 0) next = Math.max(Math.min(rem, 60000), next); // keep at least a minute
  next = Math.min(MAX_SESSION, next);
  const delta = next - rem;
  if (!delta) return;
  s.total = Math.max(next, s.total + delta);
  if (s.running) { s.endAt += delta; arm(); } else s.remaining = next;
  save();
  render();
}

/* ---------------- timing ---------------- */
function arm() {
  disarm();
  if (!s.running) return;
  endTimer = setTimeout(() => finish(true), Math.max(0, s.endAt - Date.now()));
  tickTimer = setInterval(tick, 500);
  requestWakeLock();
}
function disarm() {
  clearTimeout(endTimer);
  clearInterval(tickTimer);
  endTimer = tickTimer = null;
  releaseWakeLock();
  tick();
}
function tick() {
  const ms = remainingMs();
  const label = MODES[s.mode].label;
  if (s.running) document.title = `${fmt(ms)} · ${label}`;
  else if (api) api.onTitleReset && api.onTitleReset();
  updateRing(ms);
  updatePill(ms);
}
function catchUp() {
  // Back from background / reload: finish once if time ran out meanwhile.
  if (s.running && s.endAt <= Date.now()) finish(true);
  else if (s.running) arm();
  tick();
}

/* ---------------- screen awake ---------------- */
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* not allowed right now */ }
}
function releaseWakeLock() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

/* ---------------- sound / vibration / notification ---------------- */
function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch { /* no audio */ }
}
function chime() {
  if (!s.settings.sound || !audioCtx) return;
  const notes = [659.25, 783.99, 1046.5]; // E5 G5 C6
  const t0 = audioCtx.currentTime + 0.05;
  notes.forEach((f, i) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    const t = t0 + i * 0.22;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + 1);
  });
}
function alertDone(was, next) {
  chime();
  try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch { /* ignore */ }
  const title = was === 'focus' ? 'Focus session done! 🎉' : 'Break’s over';
  const body = was === 'focus' ? `Time for a ${MODES[next].label.toLowerCase()}.` : 'Ready to focus again?';
  if (document.visibilityState !== 'visible' && api && api.notify) api.notify(title, body);
  if (api && api.toast) api.toast(`${title} ${body}`);
}

/* ---------------- rendering ---------------- */
const RING_R = 108;
const RING_C = 2 * Math.PI * RING_R;

function updateRing(ms) {
  const el = $('#fTime');
  if (!el) return;
  el.textContent = fmt(ms);
  const total = s.total || duration(s.mode);
  const frac = Math.min(1, Math.max(0, 1 - ms / total));
  $('#fRing').style.strokeDashoffset = String(RING_C * (1 - frac));
}
function updatePill(ms) {
  const pill = $('#focusPill');
  if (!pill) return;
  const show = s.running && api && api.currentView() !== 'focus';
  pill.hidden = !show;
  if (show) {
    pill.dataset.mode = s.mode;
    $('#focusPillText').textContent = `${fmt(ms)} ${MODES[s.mode].label}`;
  }
}

export function render() {
  const view = $('#focusView');
  if (!view) return;
  view.dataset.mode = s.mode;
  for (const b of $('#fModes').children) b.classList.toggle('on', b.dataset.mode === s.mode);
  const idle = isIdle();
  $('#fLabel').textContent = s.running ? MODES[s.mode].verb : (idle ? MODES[s.mode].verb : 'Paused');
  const main = $('#fStart');
  main.textContent = s.running ? 'Pause' : (idle ? 'Start' : 'Resume');
  main.classList.toggle('running', s.running);

  // −/+ on the timer face
  const step = STEP[s.mode];
  const minus = $('#fMinus');
  const plus = $('#fPlus');
  minus.textContent = `−${step}`;
  plus.textContent = `+${step}`;
  minus.setAttribute('aria-label', `${step} minute${step > 1 ? 's' : ''} less`);
  plus.setAttribute('aria-label', `${step} minute${step > 1 ? 's' : ''} more`);
  if (idle) {
    const [lo, hi] = LIMITS[s.mode];
    minus.disabled = s.settings.durations[s.mode] <= lo;
    plus.disabled = s.settings.durations[s.mode] >= hi;
  } else {
    minus.disabled = remainingMs() <= 60000;
    plus.disabled = remainingMs() >= MAX_SESSION;
  }
  renderPresets(idle);

  // Task picker
  const tasks = api.getTasks().filter((t) => !t.done);
  const sig = tasks.map((t) => `${t.id}:${t.title}`).join('|');
  const sel = $('#fTask');
  if (sig !== lastOptionsSig) {
    lastOptionsSig = sig;
    sel.replaceChildren(new Option('Nothing in particular', ''), ...tasks.map((t) => new Option(t.title || 'Untitled', t.id)));
  }
  // Tasks may not have loaded yet, so don't forget the choice; just show what exists.
  const picked = s.taskId && tasks.some((t) => t.id === s.taskId) ? s.taskId : '';
  sel.value = picked;
  $('#fTaskDone').hidden = !picked;
  $('#fTaskOpen').hidden = !picked;

  // Stats + cycle dots
  if (s.stats.date !== todayKey()) s.stats = { date: todayKey(), sessions: 0, minutes: 0 };
  const m = s.stats.minutes;
  $('#fStats').textContent = s.stats.sessions
    ? `Today: ${s.stats.sessions} session${s.stats.sessions > 1 ? 's' : ''} · ${m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`} focused`
    : 'No focus sessions yet today';
  const every = Math.max(2, s.settings.longEvery);
  const done = s.cycle % every;
  $('#fDots').replaceChildren(...Array.from({ length: every }, (_, i) => {
    const d = document.createElement('span');
    d.className = i < done ? 'on' : '';
    return d;
  }));

  // Settings fields (don't overwrite while typing)
  const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
  set('#fDurFocus', s.settings.durations.focus);
  set('#fDurShort', s.settings.durations.short);
  set('#fDurLong', s.settings.durations.long);
  set('#fEvery', s.settings.longEvery);
  $('#fAuto').checked = !!s.settings.autoStart;
  $('#fSound').checked = !!s.settings.sound;

  tick();
}

function renderPresets(idle) {
  const box = $('#fPresets');
  // Lengths can only be picked before the timer starts; while it runs, use −/+.
  box.hidden = !idle;
  if (!idle) return;
  if (customOpen) {
    if (box.querySelector('.custom-in')) return; // don't rebuild while typing
    const [lo, hi] = LIMITS[s.mode];
    const input = Object.assign(document.createElement('input'), {
      type: 'number', min: lo, max: hi, inputMode: 'numeric', className: 'custom-in',
      placeholder: 'min', value: s.settings.durations[s.mode],
    });
    input.setAttribute('aria-label', 'Minutes');
    input.setAttribute('enterkeyhint', 'done');
    const ok = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Set', className: 'on' });
    const cancel = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel' });
    const apply = () => { const v = parseInt(input.value, 10); if (v) setLength(v); else { customOpen = false; render(); } };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } if (e.key === 'Escape') { customOpen = false; render(); } });
    ok.addEventListener('click', apply);
    cancel.addEventListener('click', () => { customOpen = false; render(); });
    box.replaceChildren(input, ok, cancel);
    input.focus();
    input.select();
    return;
  }
  const cur = s.settings.durations[s.mode];
  const list = PRESETS[s.mode];
  const chips = list.map((m) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.min = m;
    b.textContent = `${m}m`;
    b.className = m === cur ? 'on' : '';
    return b;
  });
  const custom = document.createElement('button');
  custom.type = 'button';
  custom.dataset.custom = '1';
  const isCustom = !list.includes(cur);
  custom.textContent = isCustom ? `${cur}m ✎` : 'Custom';
  custom.className = isCustom ? 'on' : '';
  box.replaceChildren(...chips, custom);
}

/* ---------------- public ---------------- */
export function focusOnTask(id) {
  s.taskId = id;
  if (s.mode !== 'focus' && !s.running) setMode('focus');
  save();
  render();
}
export const isRunning = () => s.running;

export function initFocus(options) {
  api = options;
  s = load();
  const circle = $('#fRing');
  circle.setAttribute('r', RING_R);
  circle.style.strokeDasharray = String(RING_C);
  $('#fTrack').setAttribute('r', RING_R);

  $('#fModes').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.mode === s.mode) return;
    if (s.running && !confirm('Stop the current timer and switch?')) return;
    setMode(b.dataset.mode);
  });
  $('#fStart').addEventListener('click', () => (s.running ? pause() : start()));
  $('#fReset').addEventListener('click', () => { customOpen = false; reset(); });
  $('#fMinus').addEventListener('click', () => adjust(-1));
  $('#fPlus').addEventListener('click', () => adjust(1));
  $('#fPresets').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !isIdle()) return;
    if (b.dataset.min) setLength(Number(b.dataset.min));
    else if (b.dataset.custom) { customOpen = true; render(); }
  });
  $('#fSkip').addEventListener('click', () => finish(false));
  $('#fTask').addEventListener('change', (e) => { s.taskId = e.target.value || null; save(); render(); });
  $('#fTaskDone').addEventListener('click', () => {
    if (!s.taskId) return;
    const id = s.taskId;
    s.taskId = null;
    save();
    api.completeTask(id);
    render();
  });
  $('#fTaskOpen').addEventListener('click', () => s.taskId && api.openTask(s.taskId));

  const num = (id, key, min, max, sub) => $(id).addEventListener('change', (e) => {
    const v = Math.min(max, Math.max(min, parseInt(e.target.value, 10) || min));
    if (sub) s.settings.durations[key] = v; else s.settings[key] = v;
    if (sub && key === s.mode && isIdle()) s.remaining = s.total = duration(s.mode);
    save();
    render();
  });
  num('#fDurFocus', 'focus', 1, 180, true);
  num('#fDurShort', 'short', 1, 60, true);
  num('#fDurLong', 'long', 1, 90, true);
  num('#fEvery', 'longEvery', 2, 12, false);
  $('#fAuto').addEventListener('change', (e) => { s.settings.autoStart = e.target.checked; save(); });
  $('#fSound').addEventListener('change', (e) => { s.settings.sound = e.target.checked; save(); if (e.target.checked) { unlockAudio(); chime(); } });
  $('#focusPill').addEventListener('click', () => api.goFocus());

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { catchUp(); if (s.running) requestWakeLock(); }
  });
  window.addEventListener('storage', (e) => { if (e.key === KEY) { s = load(); catchUp(); render(); } });

  catchUp();
  render();
}
