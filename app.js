import {
  LocalStore, FirebaseStore, syncConfigured, initFirebase, onUserChanged, signIn, signOut,
} from './store.js';
import { initFocus, render as renderFocus, focusOnTask } from './focus.js';
import { initBoard, renderBoard } from './board.js';
import { initFiles, renderFiles, openSharedFile, closeFile, isFileOpen } from './files.js';

/* =========================================================
   Icons (inline SVG, stroke = currentColor)
   ========================================================= */
const P = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  inbox: '<path d="M3 13l2.5-7.5A2 2 0 0 1 7.4 4h9.2a2 2 0 0 1 1.9 1.5L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  note: '<path d="M5 4h14v16H5z"/><path d="M9 9h6M9 13h6M9 17h3"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.5 2M9.5 2.5h5M19 6l1.5-1.5"/>',
  skip: '<path d="M6 5l9 7-9 7z"/><path d="M18 5v14"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>',
  board: '<rect x="3" y="4" width="18" height="12.5" rx="2.5"/><path d="M12 16.5V21M8 21h8M7 12.5l3.2-3.2 2.3 2.3 4-4"/>',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

/* =========================================================
   Small helpers
   ========================================================= */
const $ = (s) => document.querySelector(s);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const now = () => Date.now();
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYMD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const todayStr = () => ymd(new Date());
const tomorrowStr = () => ymd(addDays(startOfToday(), 1));
const isMobile = () => matchMedia('(max-width: 900px)').matches;

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmtDate = (s) => {
  const d = parseYMD(s);
  const diff = Math.round((d - startOfToday()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
};
const fmtTime = (t) => {
  if (!t) return '';
  const [hh, mm] = t.split(':').map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

/* =========================================================
   State
   ========================================================= */
const INBOX = { id: 'inbox', name: 'Inbox', color: '#98a1b2', order: -1 };
const COLORS = ['#7c5cff', '#4f8cff', '#2ec5d3', '#3ccf8e', '#ffb547', '#ff8a4c', '#ff5d6c', '#e66bd6'];

const state = {
  tasks: [],
  lists: [],
  view: localStorageGet('todo.view') || 'today',
  selected: null,
  search: '',
  showDone: false,
  user: null,
  syncMode: 'local', // local | connecting | synced | signed-out | error
  pending: false,
};
let store = null;
let unsub = null;
let reminderTimer = null;

function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }

const taskById = (id) => state.tasks.find((t) => t.id === id);
// Sorted lists + id lookup, rebuilt only when the lists change (not on every call).
let listCache = { src: null, len: -1, sorted: [INBOX], byId: new Map([[INBOX.id, INBOX]]) };
function allLists() {
  if (listCache.src !== state.lists || listCache.len !== state.lists.length) {
    const sorted = [INBOX, ...[...state.lists].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name))];
    listCache = { src: state.lists, len: state.lists.length, sorted, byId: new Map(sorted.map((l) => [l.id, l])) };
  }
  return listCache.sorted;
}
const listById = (id) => { allLists(); return listCache.byId.get(id) || INBOX; };

function useStore(s) {
  if (unsub) unsub();
  if (store && store.close) store.close();
  store = s;
  store.onError = (e) => {
    console.error(e);
    state.syncMode = 'error';
    renderSync();
    toast(e.code === 'permission-denied' ? 'Sync blocked: check your Firestore rules' : 'Sync problem — changes are kept on this device');
  };
  unsub = store.subscribe(({ tasks, lists, pending }) => {
    state.tasks = tasks;
    state.lists = lists;
    state.pending = !!pending;
    render();
    clearTimeout(reminderTimer);
    reminderTimer = setTimeout(scheduleReminders, 400);
    openWantedTask();
  });
}

/* =========================================================
   Saving
   ========================================================= */
function saveTask(t) {
  t.updatedAt = now();
  // Apply locally right away so the UI never waits.
  const i = state.tasks.findIndex((x) => x.id === t.id);
  if (i >= 0) state.tasks[i] = t; else state.tasks.push(t);
  store.put('tasks', t);
}
function patchTask(id, patch) {
  const t = taskById(id);
  if (!t) return;
  saveTask({ ...t, ...patch });
}
function deleteTask(id) {
  state.tasks = state.tasks.filter((t) => t.id !== id);
  store.del('tasks', id);
}

function newTask(fields) {
  const t = {
    id: uid(), title: '', notes: '', listId: 'inbox', priority: 0,
    dueDate: null, dueTime: null, remind: null, repeat: null,
    subtasks: [], done: false, completedAt: null,
    createdAt: now(), updatedAt: now(),
    ...fields,
  };
  saveTask(t);
  return t;
}

/* =========================================================
   Repeating tasks
   ========================================================= */
function stepDate(d, r) {
  const every = Math.max(1, Number(r.every) || 1);
  if (r.freq === 'daily') return addDays(d, every);
  if (r.freq === 'weekly') {
    if (r.days && r.days.length) {
      for (let i = 1; i <= 7; i++) {
        const x = addDays(d, i);
        if (r.days.includes(x.getDay())) return x;
      }
    }
    return addDays(d, 7 * every);
  }
  if (r.freq === 'monthly' || r.freq === 'yearly') {
    const months = r.freq === 'monthly' ? every : 12 * every;
    const day = r.anchorDay || d.getDate();
    const x = new Date(d.getFullYear(), d.getMonth() + months, 1);
    const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
    x.setDate(Math.min(day, last));
    return x;
  }
  return addDays(d, 1);
}
function nextDue(t) {
  let d = t.dueDate ? parseYMD(t.dueDate) : startOfToday();
  const today = startOfToday();
  let guard = 0;
  do { d = stepDate(d, t.repeat); } while (d <= today && guard++ < 1000);
  return ymd(d);
}
function repeatLabel(r) {
  if (!r) return '';
  const e = Number(r.every) || 1;
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.freq];
  if (r.freq === 'weekly' && r.days && r.days.length) {
    const d = [...r.days].sort();
    if (d.join() === '1,2,3,4,5') return 'Weekdays';
    if (d.length === 7) return 'Every day';
    return d.map((i) => WEEKDAYS[i]).join(', ');
  }
  return e === 1 ? { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }[r.freq] : `Every ${e} ${unit}s`;
}

const CHEERS = ['Done ✅', 'Ate that 💅', 'One down 🔥', 'Nice work ⚡', 'Crushed it 💪', 'W 🏆'];

/* =========================================================
   Complete / uncomplete
   ========================================================= */
function toggleDone(id) {
  const t = taskById(id);
  if (!t) return;
  if (!t.done && t.repeat) {
    // Keep a record of this completion, then move the task to its next date.
    const record = { ...t, id: uid(), repeat: null, remind: null, done: true, completedAt: now(), createdAt: now() };
    saveTask(record);
    const next = nextDue(t);
    saveTask({ ...t, dueDate: next, subtasks: (t.subtasks || []).map((s) => ({ ...s, done: false })) });
    render();
    toast(`Done ✅ Next one: ${fmtDate(next)}`, () => {
      deleteTask(record.id);
      saveTask({ ...t });
      render();
    });
    return;
  }
  const done = !t.done;
  saveTask({ ...t, done, completedAt: done ? now() : null });
  render();
  if (done) toast(CHEERS[Math.floor(Math.random() * CHEERS.length)], () => { saveTask({ ...t }); render(); });
}

/* =========================================================
   Quick add parsing:  "Call mom tomorrow at 6pm !high #Family"
   ========================================================= */
const DAY_WORDS = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };

function parseQuick(text, view) {
  let s = ` ${text} `;
  const out = { priority: 0, listName: null, dueDate: null, dueTime: null };

  s = s.replace(/\s!(high|hi|h|3|medium|med|m|2|low|lo|l|1)(?=\s)/i, (_, p) => {
    p = p.toLowerCase();
    out.priority = /^(high|hi|h|3)$/.test(p) ? 3 : /^(medium|med|m|2)$/.test(p) ? 2 : 1;
    return ' ';
  });
  s = s.replace(/\s#([\p{L}\p{N}_-]+)(?=\s)/u, (_, n) => { out.listName = n; return ' '; });
  s = s.replace(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s)/i, (_, hh, mm, ap) => {
    let hr = Number(hh) % 12;
    if (ap.toLowerCase() === 'pm') hr += 12;
    out.dueTime = `${pad(hr)}:${mm || '00'}`;
    return ' ';
  });
  s = s.replace(/\sat\s+([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i, (_, hh, mm) => { out.dueTime = `${pad(hh)}:${mm}`; return ' '; });
  s = s.replace(/\s(today|tod|tonight)(?=\s)/i, () => { out.dueDate = todayStr(); return ' '; });
  s = s.replace(/\s(tomorrow|tmrw|tmr|tom)(?=\s)/i, () => { out.dueDate = tomorrowStr(); return ' '; });
  s = s.replace(/\snext\s+week(?=\s)/i, () => { out.dueDate = ymd(addDays(startOfToday(), 7)); return ' '; });
  s = s.replace(/\s(?:on\s+)?(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)(?=\s)/i, (_, w) => {
    const target = DAY_WORDS[w.toLowerCase()];
    let d = addDays(startOfToday(), 1);
    while (d.getDay() !== target) d = addDays(d, 1);
    out.dueDate = ymd(d);
    return ' ';
  });

  out.title = s.replace(/\s+/g, ' ').trim();
  if (out.dueTime && !out.dueDate) {
    const [hh, mm] = out.dueTime.split(':').map(Number);
    const t = new Date(); t.setHours(hh, mm, 0, 0);
    out.dueDate = t > new Date() ? todayStr() : tomorrowStr();
  }
  if (!out.dueDate && view === 'today') out.dueDate = todayStr();
  if (!out.dueDate && view === 'upcoming') out.dueDate = tomorrowStr();
  return out;
}

/* =========================================================
   Views
   ========================================================= */
const VIEWS = [
  { id: 'today', name: 'Today', icon: 'sun' },
  { id: 'upcoming', name: 'Upcoming', icon: 'calendar' },
  { id: 'focus', name: 'Focus', icon: 'timer' },
  { id: 'board', name: 'Board', icon: 'board' },
  { id: 'files', name: 'Files', icon: 'folder' },
  { id: 'all', name: 'All tasks', icon: 'layers' },
  { id: 'done', name: 'Completed', icon: 'checkCircle' },
];

const dueKey = (t) => (t.dueDate ? `${t.dueDate}T${t.dueTime || '99:99'}` : '9999');
const byDefault = (a, b) => dueKey(a).localeCompare(dueKey(b)) || (b.priority || 0) - (a.priority || 0) || a.createdAt - b.createdAt;

function viewTasks() {
  const today = todayStr();
  const active = state.tasks.filter((t) => !t.done);
  const q = state.search.trim().toLowerCase();
  if (q) {
    const hits = state.tasks.filter((t) => `${t.title} ${t.notes} ${(t.subtasks || []).map((s) => s.title).join(' ')}`.toLowerCase().includes(q));
    return [{ title: `Results for “${state.search.trim()}”`, tasks: hits.sort(byDefault) }];
  }
  const v = state.view;
  if (v === 'today') {
    const overdue = active.filter((t) => t.dueDate && t.dueDate < today).sort(byDefault);
    const tod = active.filter((t) => t.dueDate === today).sort(byDefault);
    const groups = [];
    if (overdue.length) groups.push({ title: 'Overdue', cls: 'overdue', tasks: overdue });
    groups.push({ title: overdue.length ? 'Today' : null, tasks: tod });
    return groups;
  }
  if (v === 'upcoming') {
    const fut = active.filter((t) => t.dueDate && t.dueDate > today).sort(byDefault);
    const groups = [];
    for (const t of fut) {
      const last = groups[groups.length - 1];
      if (last && last.key === t.dueDate) last.tasks.push(t);
      else groups.push({ key: t.dueDate, title: fmtDate(t.dueDate), tasks: [t] });
    }
    return groups;
  }
  if (v === 'all') {
    return allLists()
      .map((l) => ({ title: l.name, color: l.color, tasks: active.filter((t) => (listById(t.listId).id === l.id)).sort(byDefault) }))
      .filter((g) => g.tasks.length);
  }
  if (v === 'done') {
    const done = state.tasks.filter((t) => t.done).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    return [{ title: null, tasks: done.slice(0, 300) }];
  }
  if (v.startsWith('list:')) {
    const id = v.slice(5);
    const inList = state.tasks.filter((t) => listById(t.listId).id === id);
    const groups = [{ title: null, tasks: inList.filter((t) => !t.done).sort(byDefault) }];
    const done = inList.filter((t) => t.done).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    if (done.length) groups.push({ toggle: true, title: `Completed`, tasks: done });
    return groups;
  }
  return [];
}

function viewInfo() {
  if (state.search.trim()) return { title: 'Search', icon: 'search' };
  const v = VIEWS.find((x) => x.id === state.view);
  if (v) return { title: v.name };
  if (state.view.startsWith('list:')) return { title: listById(state.view.slice(5)).name, list: true };
  return { title: 'Today' };
}

/* =========================================================
   Rendering
   ========================================================= */
// Many changes can call render() in one go (save + store update); draw once per frame.
let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderNow(); });
}
function renderNow() {
  if (state.view.startsWith('list:') && !allLists().some((l) => `list:${l.id}` === state.view)) state.view = 'today';
  renderNav();
  renderMain();
  if (state.selected) {
    const t = taskById(state.selected);
    if (!t) closeDetail(); else fillDetail(t, true);
  }
  renderSync();
}

function countFor(id) {
  const today = todayStr();
  const active = state.tasks.filter((t) => !t.done);
  if (id === 'today') return active.filter((t) => t.dueDate && t.dueDate <= today).length;
  if (id === 'upcoming') return active.filter((t) => t.dueDate && t.dueDate > today).length;
  if (id === 'all') return active.length;
  if (id === 'done' || id === 'focus' || id === 'board' || id === 'files') return 0;
  return active.filter((t) => listById(t.listId).id === id).length;
}

function renderNav() {
  const today = todayStr();
  const overdue = state.tasks.some((t) => !t.done && t.dueDate && t.dueDate < today);
  $('#nav').replaceChildren(...VIEWS.map((v) => {
    const n = countFor(v.id);
    return h('button', { class: `nav-item${state.view === v.id && !state.search ? ' active' : ''}`, onclick: () => setView(v.id) },
      h('span', { html: icon(v.icon) }), h('span', { class: 'label' }, v.name),
      n ? h('span', { class: `count${v.id === 'today' && overdue ? ' alert' : ''}` }, n) : null);
  }));
  $('#lists').replaceChildren(...allLists().map((l) => {
    const n = countFor(l.id);
    return h('button', { class: `nav-item${state.view === `list:${l.id}` && !state.search ? ' active' : ''}`, onclick: () => setView(`list:${l.id}`) },
      h('span', { class: 'list-dot', style: `background:${l.color}` }),
      h('span', { class: 'label' }, l.name), n ? h('span', { class: 'count' }, n) : null);
  }));
  for (const b of $('#tabbar').children) b.classList.toggle('active', b.dataset.view === state.view && !state.search);
}

function renderMain() {
  const info = viewInfo();
  $('#viewTitle').textContent = info.title;
  const sub = state.view === 'today' && !state.search
    ? `${greeting()} · ${new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}` : '';
  $('#viewSub').textContent = sub;
  $('#editListBtn').hidden = !(info.list && state.view !== 'list:inbox');
  document.title = `${info.title} · My Tasks`;
  const tool = state.search.trim() ? null : ['focus', 'board', 'files'].find((v) => v === state.view) || null;
  $('#focusView').hidden = tool !== 'focus';
  $('#boardView').hidden = tool !== 'board';
  $('#filesView').hidden = tool !== 'files';
  // Board is full screen; the phone's Back button closes it.
  if (tool === 'board' && !overlayStack.includes('board')) pushOverlay('board');
  $('#taskList').hidden = !!tool;
  $('#quickAdd').hidden = !!tool || (state.view === 'done' && !state.search);
  $('.hint').hidden = $('#quickAdd').hidden;
  if (tool === 'focus') { renderFocus(); return; }
  if (tool === 'board') { renderBoard(); return; }
  if (tool === 'files') { renderFiles(); return; }

  const groups = viewTasks();
  const box = $('#taskList');
  const nodes = [];
  // Slide in only cards that weren't on screen before (not every card on every save).
  const viewKey = `${state.view}|${state.search.trim() ? 'search' : ''}`;
  const fresh = viewKey !== shown.key;
  const seen = shown.ids;
  shown = { key: viewKey, ids: new Set() };
  let enterN = 0;
  const row = (t) => {
    const el = taskRow(t, showListName);
    shown.ids.add(t.id);
    if (fresh ? enterN < 12 : !seen.has(t.id)) {
      el.classList.add('enter');
      if (fresh) el.style.animationDelay = `${enterN * 25}ms`;
      enterN++;
    }
    return el;
  };
  const card = state.view === 'today' && !state.search.trim() ? progressCard() : null;
  if (card) nodes.push(card);
  const total = groups.reduce((n, g) => n + g.tasks.length, 0);
  const showListName = !state.view.startsWith('list:') && state.view !== 'all';

  for (const g of groups) {
    if (g.toggle) {
      nodes.push(h('button', { class: `group-toggle${state.showDone ? ' open' : ''}`, onclick: () => { state.showDone = !state.showDone; renderMain(); } },
        h('span', { html: icon('chevron') }), `${g.title} (${g.tasks.length})`));
      if (!state.showDone) continue;
    } else if (g.title && g.tasks.length) {
      nodes.push(h('div', { class: `group-head ${g.cls || ''}` },
        g.color ? h('span', { class: 'list-dot', style: `background:${g.color};margin:0` }) : null,
        g.title, h('span', { class: 'n' }, g.tasks.length)));
    }
    for (const t of g.tasks) nodes.push(row(t));
  }

  const hasActive = groups.some((g) => !g.toggle && g.tasks.length);
  if (!hasActive && !card) nodes.unshift(emptyState(total));
  box.replaceChildren(...nodes);
}

let shown = { key: '', ids: new Set() };

function greeting() {
  const hr = new Date().getHours();
  if (hr < 5) return 'Up late 🌙';
  if (hr < 12) return 'Good morning ☀️';
  if (hr < 17) return 'Good afternoon ✌️';
  if (hr < 22) return 'Good evening ✨';
  return 'Winding down 🌙';
}

// Days in a row with at least one task finished (today still counts if not done yet).
function streak() {
  const days = new Set();
  for (const t of state.tasks) if (t.done && t.completedAt) days.add(ymd(new Date(t.completedAt)));
  let d = startOfToday();
  if (!days.has(ymd(d))) d = addDays(d, -1);
  let n = 0;
  while (days.has(ymd(d))) { n++; d = addDays(d, -1); }
  return n;
}

function progressCard() {
  const today = todayStr();
  const since = startOfToday().getTime();
  let doneToday = 0;
  let left = 0;
  for (const t of state.tasks) {
    if (t.done) { if (t.completedAt >= since) doneToday++; } else if (t.dueDate && t.dueDate <= today) left++;
  }
  const total = doneToday + left;
  if (!total) return null;
  const pct = doneToday / total;
  const [msg, sub] = pct >= 1 ? ['All clear. Go touch grass 🌱', 'Everything for today is done']
    : pct >= 0.5 ? ['On a roll ⚡', `${left} more to go`]
      : doneToday ? ['Warming up 🔥', `${left} left today`]
        : ['Let’s get it 🚀', `${left} task${left > 1 ? 's' : ''} today`];
  const st = streak();
  return h('div', { class: 'progress-card' },
    h('div', { class: 'pc-top' },
      h('div', { class: 'pc-num' }, String(doneToday), h('small', {}, `/${total}`)),
      h('div', { class: 'pc-msg' }, msg, h('span', {}, sub)),
      st > 1 ? h('div', { class: 'streak', title: 'Days in a row with a finished task' }, `🔥 ${st}`) : null),
    h('div', { class: 'pc-bar' }, h('i', { style: `transform:scaleX(${pct.toFixed(3)})` })));
}

function emptyState(total) {
  if (state.search.trim()) return h('div', { class: 'empty' }, h('b', {}, 'No matching tasks'));
  const msgs = {
    today: ['😎', 'Nothing due today', 'Free day. Add something above or just vibe.'],
    upcoming: ['🗓️', 'Nothing scheduled', 'Tasks with future dates land here.'],
    all: ['✨', 'Clean slate', 'Drop your first task above.'],
    done: ['🏆', 'No wins yet', 'Finished tasks show up here.'],
  };
  const m = msgs[state.view] || (total ? ['🎉', 'List cleared', 'Every task here is done. Big W.'] : ['📝', 'This list is empty', 'Add a task above.']);
  return h('div', { class: 'empty' }, h('div', { class: 'big' }, m[0]), h('b', {}, m[1]), m[2]);
}

function taskRow(t, showList) {
  const today = todayStr();
  const meta = [];
  if (t.priority && !t.done) meta.push(h('span', { class: `prio p${t.priority}` }, ['', 'Low', 'Med', '🔥 High'][t.priority]));
  if (t.dueDate) {
    const cls = !t.done && t.dueDate < today ? 'late' : t.dueDate === today ? 'today' : '';
    meta.push(h('span', { class: cls, html: icon('calendar') }, `${fmtDate(t.dueDate)}${t.dueTime ? `, ${fmtTime(t.dueTime)}` : ''}`));
  }
  if (t.repeat) meta.push(h('span', { html: icon('repeat') }, repeatLabel(t.repeat)));
  if (t.remind != null && t.remind !== '' && !t.done) meta.push(h('span', { html: icon('bell'), title: 'Reminder' }));
  const subs = t.subtasks || [];
  if (subs.length) meta.push(h('span', { html: icon('list') }, `${subs.filter((s) => s.done).length}/${subs.length}`));
  if (t.notes && t.notes.trim()) meta.push(h('span', { html: icon('note'), title: 'Has notes' }));
  if (showList && t.listId && t.listId !== 'inbox') {
    const l = listById(t.listId);
    meta.push(h('span', {}, h('span', { class: 'list-dot', style: `background:${l.color};margin:0;width:8px;height:8px` }), l.name));
  }
  const row = h('div', {
    class: `task pr${t.priority || 0}${t.done ? ' done' : ''}${state.selected === t.id ? ' selected' : ''}`,
    'data-id': t.id, role: 'button', tabindex: '0',
  },
  h('button', { class: `check${t.done ? ' on' : ''}`, 'data-act': 'check', 'aria-label': t.done ? 'Mark not done' : 'Mark done', html: icon('check') }),
  h('div', { class: 't-body' }, h('div', { class: 't-title' }, t.title || 'Untitled'), meta.length ? h('div', { class: 't-meta' }, meta) : null));
  return row;
}

/* ---------- task list interactions (event delegation) ---------- */
$('#taskList').addEventListener('click', (e) => {
  const row = e.target.closest('.task');
  if (!row) return;
  const id = row.dataset.id;
  if (e.target.closest('[data-act="check"]')) {
    e.stopPropagation();
    const t = taskById(id);
    if (t && !t.done) {
      const c = e.target.closest('.check');
      c.classList.add('on');
      const r = c.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2);
      try { navigator.vibrate && navigator.vibrate(12); } catch { /* ignore */ }
      setTimeout(() => row.classList.add('leaving'), 120);
      setTimeout(() => toggleDone(id), 320);
    }
    else toggleDone(id);
    return;
  }
  openDetail(id);
});
$('#taskList').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.classList.contains('task')) openDetail(e.target.dataset.id);
});

// A little confetti pop from the tick. Only transforms/opacity, so it stays smooth.
const BURST_COLORS = ['#c6ff3d', '#ff4fd8', '#3de2ff', '#8b5cff', '#ffc53d'];
function burst(x, y) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = h('div', { class: 'burst', style: `left:${x}px;top:${y}px` });
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12 + Math.random() * 0.5;
    const d = 26 + Math.random() * 26;
    box.append(h('i', { style: `background:${BURST_COLORS[i % BURST_COLORS.length]};--dx:${(Math.cos(a) * d).toFixed(1)}px;--dy:${(Math.sin(a) * d).toFixed(1)}px;--r:${Math.round(Math.random() * 360)}deg` }));
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 700);
}

/* =========================================================
   Navigation
   ========================================================= */
/* ---------- Full-screen layers and the phone's Back button ----------
   The task sheet (phone), the Board and an open file each add a history
   step, so Back closes the top one instead of leaving the app. */
const overlayStack = [];
let ignorePops = 0;      // Back steps we triggered ourselves
let pendingPushes = [];  // pushes waiting for those steps to finish
function pushOverlay(name) {
  if (ignorePops) { pendingPushes.push(name); return; }
  overlayStack.push(name);
  history.pushState({ overlay: name }, '');
}
function hideOverlay(name) {
  if (name === 'detail') hideDetail();
  else if (name === 'board') leaveBoard();
  else if (name === 'file') closeFile();
}
// Close a layer from a button: hide it now, then drop its history step.
function closeOverlay(name) {
  const i = overlayStack.lastIndexOf(name);
  if (i !== -1) {
    const wasTop = i === overlayStack.length - 1;
    overlayStack.splice(i, 1);
    if (wasTop) { ignorePops++; history.back(); }
  }
  hideOverlay(name);
}
window.addEventListener('popstate', () => {
  if (ignorePops) {
    ignorePops--;
    if (!ignorePops && pendingPushes.length) { const p = pendingPushes; pendingPushes = []; p.forEach(pushOverlay); }
    return;
  }
  const name = overlayStack.pop();
  if (name) hideOverlay(name);
});

let boardReturn = 'today';
function leaveBoard() {
  if (state.view === 'board') setView(boardReturn && boardReturn !== 'board' ? boardReturn : 'today');
}
$('#bExit').addEventListener('click', () => closeOverlay('board'));

function setView(v) {
  if (v === 'board' && state.view !== 'board') boardReturn = state.view;
  state.view = v;
  state.search = '';
  state.showDone = false;
  $('#searchInput').value = '';
  $('#searchWrap').hidden = true;
  localStorageSet('todo.view', v);
  closeDrawer();
  render();
  $('.main').scrollTop = 0;
}

function openDrawer() { $('#sidebar').classList.add('open'); $('#scrim').hidden = false; }
function closeDrawer() { $('#sidebar').classList.remove('open'); $('#scrim').hidden = true; }
$('#menuBtn').addEventListener('click', openDrawer);
$('#tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('.tab');
  if (!b) return;
  if (b.dataset.view === 'more') { openDrawer(); return; }
  if (state.selected) closeDetail();
  if (b.dataset.view === state.view && !state.search) { $('.main').scrollTo({ top: 0, behavior: 'smooth' }); return; }
  setView(b.dataset.view);
});
$('#scrim').addEventListener('click', closeDrawer);

$('#searchBtn').addEventListener('click', () => {
  const w = $('#searchWrap');
  w.hidden = !w.hidden;
  if (!w.hidden) $('#searchInput').focus();
  else { state.search = ''; $('#searchInput').value = ''; render(); }
});
$('#searchInput').addEventListener('input', (e) => { state.search = e.target.value; renderMain(); renderNav(); });

/* ---------- quick add ---------- */
$('#quickAdd').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#quickInput');
  const raw = input.value.trim();
  if (!raw) return;
  const p = parseQuick(raw, state.view);
  if (!p.title) return;
  let listId = state.view.startsWith('list:') ? state.view.slice(5) : 'inbox';
  if (p.listName) {
    const found = allLists().find((l) => l.name.toLowerCase() === p.listName.toLowerCase());
    if (found) listId = found.id;
    else {
      const l = { id: uid(), name: p.listName, color: COLORS[state.lists.length % COLORS.length], order: state.lists.length, createdAt: now() };
      state.lists.push(l);
      store.put('lists', l);
      listId = l.id;
    }
  }
  newTask({ title: p.title, priority: p.priority, dueDate: p.dueDate, dueTime: p.dueTime, remind: p.dueTime ? 0 : null, listId });
  if (p.dueTime) askNotificationPermission();
  input.value = '';
  render();
  const shown = viewTasks().some((g) => g.tasks.some((t) => t.title === p.title));
  if (!shown) toast(p.dueDate ? `Added for ${fmtDate(p.dueDate)}` : `Added to ${listById(listId).name}`);
});

/* =========================================================
   Detail panel
   ========================================================= */
function openDetail(id) {
  const t = taskById(id);
  if (!t) return;
  state.selected = id;
  $('#detail').hidden = false;
  fillDetail(t, false);
  renderMain();
  if (isMobile() && !overlayStack.includes('detail')) pushOverlay('detail');
  if (!t.title) $('#dTitle').focus();
}
function closeDetail() { closeOverlay('detail'); }
function hideDetail() {
  if ($('#detail').hidden && !state.selected) return;
  state.selected = null;
  $('#detail').hidden = true;
  renderMain();
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (!$('#detail').hidden) closeDetail();
  else if (isFileOpen() && !e.target.closest('textarea, input')) closeOverlay('file');
});
$('#detailClose').addEventListener('click', () => closeDetail());
$('#dFocus').addEventListener('click', () => {
  const id = state.selected;
  if (!id) return;
  focusOnTask(id);
  closeDetail();
  setView('focus');
});
$('#detailDelete').addEventListener('click', () => {
  const t = taskById(state.selected);
  if (!t) return;
  closeDetail();
  deleteTask(t.id);
  render();
  toast('Task deleted', () => { saveTask({ ...t }); render(); });
});

function setVal(el, v, keepFocused) {
  if (keepFocused && document.activeElement === el) return;
  if (el.value !== v) el.value = v;
}

function fillDetail(t, keepFocused) {
  const dTitle = $('#dTitle');
  setVal(dTitle, t.title || '', keepFocused);
  autoGrow(dTitle);
  $('#dDone').className = `check big${t.done ? ' on' : ''}`;
  $('#dDone').innerHTML = icon('check');

  const sel = $('#dList');
  sel.replaceChildren(...allLists().map((l) => h('option', { value: l.id }, l.name)));
  sel.value = listById(t.listId).id;

  for (const b of $('#dPriority').children) b.classList.toggle('on', Number(b.dataset.p) === (t.priority || 0));
  setVal($('#dDate'), t.dueDate || '', keepFocused);
  setVal($('#dTime'), t.dueTime || '', keepFocused);
  $('#dTime').disabled = !t.dueDate;
  $('#dRemind').value = t.remind == null ? '' : String(t.remind);
  $('#dRemind').disabled = !t.dueDate;
  updateRemindNote(t);

  const r = t.repeat;
  $('#dRepeat').value = r ? r.freq : '';
  $('#dEveryWrap').hidden = !r;
  if (r) {
    setVal($('#dEvery'), String(r.every || 1), keepFocused);
    $('#dEveryUnit').textContent = { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' }[r.freq] + '';
  }
  $('#dDays').hidden = !(r && r.freq === 'weekly');
  $('#dEvery').disabled = !!(r && r.freq === 'weekly' && r.days && r.days.length);
  if (r && r.freq === 'weekly') {
    $('#dDays').replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map((d) =>
      h('button', { class: (r.days || []).includes(d) ? 'on' : '', 'data-d': d, type: 'button' }, WEEKDAYS[d][0] + WEEKDAYS[d][1])));
  }

  renderSubtasks(t, keepFocused);
  setVal($('#dNotes'), t.notes || '', keepFocused);
  $('#dCalendar').href = calendarLink(t);
  $('#dCalendar').hidden = !t.dueDate;
  const created = new Date(t.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  $('#dMeta').textContent = t.done && t.completedAt
    ? `Completed ${new Date(t.completedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
    : `Created ${created}`;
}

function renderSubtasks(t, keepFocused) {
  const box = $('#dSubs');
  if (keepFocused && box.contains(document.activeElement)) return;
  const subs = t.subtasks || [];
  $('#dSubCount').textContent = subs.length ? `${subs.filter((s) => s.done).length}/${subs.length}` : '';
  box.replaceChildren(...subs.map((s) => h('div', { class: `sub${s.done ? ' done' : ''}`, 'data-sid': s.id },
    h('button', { class: `check${s.done ? ' on' : ''}`, 'data-act': 'sub-check', html: icon('check'), 'aria-label': 'Toggle step' }),
    h('input', { value: s.title, 'data-act': 'sub-title', 'aria-label': 'Step' }),
    h('button', { class: 'icon-btn', 'data-act': 'sub-del', html: icon('close'), 'aria-label': 'Remove step' }))));
}

function autoGrow(el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }

const cur = () => taskById(state.selected);
const debounce = (fn, ms) => { let tm; return (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; };

const saveTitle = debounce(() => { const t = cur(); if (t) { saveTask({ ...t, title: $('#dTitle').value.trim() }); renderMain(); } }, 300);
$('#dTitle').addEventListener('input', (e) => { autoGrow(e.target); saveTitle(); });
$('#dTitle').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
$('#dTitle').addEventListener('blur', () => {
  const t = cur();
  if (t && !$('#dTitle').value.trim()) { saveTask({ ...t, title: t.title || 'Untitled' }); render(); }
});
const saveNotes = debounce(() => { const t = cur(); if (t) { saveTask({ ...t, notes: $('#dNotes').value }); renderMain(); } }, 400);
$('#dNotes').addEventListener('input', saveNotes);

$('#dDone').addEventListener('click', () => { const t = cur(); if (t) { toggleDone(t.id); } });
$('#dList').addEventListener('change', (e) => { patchTask(state.selected, { listId: e.target.value }); render(); });
$('#dPriority').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) { patchTask(state.selected, { priority: Number(b.dataset.p) }); render(); }
});
$('#dDate').addEventListener('change', (e) => {
  const v = e.target.value || null;
  const t = cur();
  if (!t) return;
  saveTask({ ...t, dueDate: v, ...(v ? {} : { dueTime: null, remind: null, repeat: null }) });
  render();
});
$('#dTime').addEventListener('change', (e) => {
  const t = cur();
  if (!t) return;
  const v = e.target.value || null;
  const remind = v && (t.remind == null) ? 0 : t.remind;
  saveTask({ ...t, dueTime: v, remind });
  if (v) askNotificationPermission();
  render();
});
$('#dQuickDates').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  const t = cur();
  if (!b || !t) return;
  const map = { today: todayStr(), tomorrow: tomorrowStr(), week: ymd(addDays(startOfToday(), 7)), clear: null };
  const v = map[b.dataset.q];
  saveTask({ ...t, dueDate: v, ...(v ? {} : { dueTime: null, remind: null, repeat: null }) });
  render();
});
$('#dRemind').addEventListener('change', (e) => {
  const v = e.target.value === '' ? null : Number(e.target.value);
  patchTask(state.selected, { remind: v });
  if (v != null) askNotificationPermission();
  render();
});
$('#dRepeat').addEventListener('change', (e) => {
  const t = cur();
  if (!t) return;
  const freq = e.target.value;
  if (!freq) { saveTask({ ...t, repeat: null }); render(); return; }
  const due = t.dueDate || todayStr();
  const d = parseYMD(due);
  const repeat = { freq, every: (t.repeat && t.repeat.every) || 1 };
  if (freq === 'weekly') repeat.days = [d.getDay()];
  if (freq === 'monthly' || freq === 'yearly') repeat.anchorDay = d.getDate();
  saveTask({ ...t, dueDate: due, repeat });
  render();
});
$('#dEvery').addEventListener('change', (e) => {
  const t = cur();
  if (!t || !t.repeat) return;
  const every = Math.min(99, Math.max(1, parseInt(e.target.value, 10) || 1));
  saveTask({ ...t, repeat: { ...t.repeat, every } });
  render();
});
$('#dDays').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  const t = cur();
  if (!b || !t || !t.repeat) return;
  const d = Number(b.dataset.d);
  let days = new Set(t.repeat.days || []);
  if (days.has(d)) days.delete(d); else days.add(d);
  days = [...days];
  saveTask({ ...t, repeat: { ...t.repeat, days, every: days.length ? 1 : t.repeat.every } });
  render();
});

// Subtasks
$('#dSubForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#dSubInput');
  const title = input.value.trim();
  const t = cur();
  if (!title || !t) return;
  saveTask({ ...t, subtasks: [...(t.subtasks || []), { id: uid(), title, done: false }] });
  input.value = '';
  renderSubtasks(cur(), false);
  renderMain();
});
$('#dSubs').addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]');
  const row = e.target.closest('.sub');
  const t = cur();
  if (!act || !row || !t) return;
  const sid = row.dataset.sid;
  if (act.dataset.act === 'sub-check') {
    saveTask({ ...t, subtasks: t.subtasks.map((s) => (s.id === sid ? { ...s, done: !s.done } : s)) });
  } else if (act.dataset.act === 'sub-del') {
    saveTask({ ...t, subtasks: t.subtasks.filter((s) => s.id !== sid) });
  } else return;
  renderSubtasks(cur(), false);
  renderMain();
});
$('#dSubs').addEventListener('change', (e) => {
  if (e.target.dataset.act !== 'sub-title') return;
  const sid = e.target.closest('.sub').dataset.sid;
  const t = cur();
  if (!t) return;
  const title = e.target.value.trim();
  saveTask({ ...t, subtasks: title ? t.subtasks.map((s) => (s.id === sid ? { ...s, title } : s)) : t.subtasks.filter((s) => s.id !== sid) });
  renderSubtasks(cur(), false);
});
$('#dSubs').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.act === 'sub-title') e.target.blur(); });

/* ---------- Google Calendar link (for guaranteed alerts) ---------- */
function calendarLink(t) {
  if (!t.dueDate) return '#';
  const base = 'https://calendar.google.com/calendar/render?action=TEMPLATE';
  const d = t.dueDate.replace(/-/g, '');
  let dates;
  if (t.dueTime) {
    const [hh, mm] = t.dueTime.split(':').map(Number);
    const end = new Date(2000, 0, 1, hh, mm + 30);
    const endDay = end.getDate() === 1 ? d : ymd(addDays(parseYMD(t.dueDate), 1)).replace(/-/g, '');
    dates = `${d}T${pad(hh)}${pad(mm)}00/${endDay}T${pad(end.getHours())}${pad(end.getMinutes())}00`;
  } else {
    dates = `${d}/${ymd(addDays(parseYMD(t.dueDate), 1)).replace(/-/g, '')}`;
  }
  const params = new URLSearchParams({ text: t.title || 'Task', dates, details: t.notes || '' });
  try { params.set('ctz', Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* ignore */ }
  if (t.repeat) {
    const r = t.repeat;
    let rule = `RRULE:FREQ=${r.freq.toUpperCase()};INTERVAL=${r.every || 1}`;
    if (r.freq === 'weekly' && r.days && r.days.length) rule += `;BYDAY=${r.days.map((i) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][i]).join(',')}`;
    params.set('recur', rule);
  }
  return `${base}&${params.toString()}`;
}

/* =========================================================
   Lists dialog
   ========================================================= */
let editingList = null;
let pickedColor = COLORS[0];
function openListDialog(list) {
  editingList = list || null;
  pickedColor = list ? list.color : COLORS[state.lists.length % COLORS.length];
  $('#listDialogTitle').textContent = list ? 'Edit list' : 'New list';
  $('#listName').value = list ? list.name : '';
  $('#listDelete').hidden = !list;
  renderColors();
  $('#listDialog').showModal();
  setTimeout(() => $('#listName').focus(), 50);
}
function renderColors() {
  $('#listColors').replaceChildren(...COLORS.map((c) => h('button', {
    type: 'button', class: c === pickedColor ? 'on' : '', style: `background:${c}`, 'aria-label': `Colour ${c}`,
    onclick: () => { pickedColor = c; renderColors(); },
  })));
}
$('#addListBtn').innerHTML = icon('plus');
$('#addListBtn').addEventListener('click', () => { closeDrawer(); openListDialog(null); });
$('#editListBtn').addEventListener('click', () => {
  const l = state.lists.find((x) => `list:${x.id}` === state.view);
  if (l) openListDialog(l);
});
$('#listCancel').addEventListener('click', () => $('#listDialog').close());
$('#listForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#listName').value.trim();
  if (!name) return;
  if (editingList) {
    const l = { ...editingList, name, color: pickedColor };
    state.lists = state.lists.map((x) => (x.id === l.id ? l : x));
    store.put('lists', l);
  } else {
    const l = { id: uid(), name, color: pickedColor, order: state.lists.length, createdAt: now() };
    state.lists.push(l);
    store.put('lists', l);
    state.view = `list:${l.id}`;
    localStorageSet('todo.view', state.view);
  }
  $('#listDialog').close();
  render();
});
$('#listDelete').addEventListener('click', () => {
  const l = editingList;
  if (!l) return;
  const n = state.tasks.filter((t) => t.listId === l.id).length;
  if (!confirm(`Delete “${l.name}”?${n ? ` Its ${n} task${n > 1 ? 's' : ''} will move to Inbox.` : ''}`)) return;
  for (const t of state.tasks.filter((x) => x.listId === l.id)) saveTask({ ...t, listId: 'inbox' });
  state.lists = state.lists.filter((x) => x.id !== l.id);
  store.del('lists', l.id);
  $('#listDialog').close();
  setView('list:inbox');
});

/* =========================================================
   Reminders (notifications while the app has been opened)
   ========================================================= */
const timers = new Map();
const FIRED_KEY = 'todo.fired';
const firedSet = () => { try { return new Set(JSON.parse(localStorage.getItem(FIRED_KEY)) || []); } catch { return new Set(); } };
const markFired = (key) => {
  const s = firedSet(); s.add(key);
  localStorageSet(FIRED_KEY, JSON.stringify([...s].slice(-300)));
};

function reminderAt(t) {
  if (t.done || !t.dueDate || t.remind == null || t.remind === '') return null;
  const d = parseYMD(t.dueDate);
  if (t.dueTime) { const [hh, mm] = t.dueTime.split(':').map(Number); d.setHours(hh, mm, 0, 0); }
  else d.setHours(9, 0, 0, 0);
  return d.getTime() - Number(t.remind) * 60000;
}

function scheduleReminders() {
  timers.forEach((tm) => clearTimeout(tm));
  timers.clear();
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const fired = firedSet();
  const n = Date.now();
  for (const t of state.tasks) {
    const at = reminderAt(t);
    if (at == null) continue;
    const key = `${t.id}@${at}`;
    if (fired.has(key)) continue;
    if (at <= n) {
      if (n - at < 12 * 3600 * 1000) notify(t, key, true); // missed while closed, within 12h
    } else if (at - n < 48 * 3600 * 1000) {
      timers.set(key, setTimeout(() => notify(t, key, false), at - n));
    }
  }
}

async function notify(t, key, late) {
  markFired(key);
  const body = [
    t.dueTime ? `Due ${fmtDate(t.dueDate)} at ${fmtTime(t.dueTime)}` : `Due ${fmtDate(t.dueDate)}`,
    late ? '(missed while the app was closed)' : '',
  ].filter(Boolean).join(' ');
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(t.title || 'Task reminder', {
      body, tag: t.id, renotify: true, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png',
      data: { taskId: t.id }, vibrate: [120, 60, 120],
    });
  } catch (e) { console.warn('Notification failed', e); }
}

async function showNote(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, { body, tag: 'focus-timer', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', vibrate: [200, 100, 200] });
  } catch (e) { console.warn('Notification failed', e); }
}

async function askNotificationPermission() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* ignore */ }
    scheduleReminders();
    renderSettings();
    if (state.selected) updateRemindNote(cur());
  }
}

function updateRemindNote(t) {
  const note = $('#dRemindNote');
  if (!t || t.remind == null || !t.dueDate) { note.hidden = true; return; }
  let msg = '';
  if (!('Notification' in window)) msg = 'This browser can’t show notifications. Use “Add to Google Calendar” for an alert.';
  else if (Notification.permission === 'denied') msg = 'Notifications are blocked for this app. Allow them in Chrome site settings.';
  else if (Notification.permission === 'default') msg = 'Allow notifications so the reminder can pop up.';
  note.textContent = msg;
  note.hidden = !msg;
}

setInterval(scheduleReminders, 15 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { scheduleReminders(); renderMain(); } });

/* =========================================================
   Settings: sync, notifications, backup
   ========================================================= */
function renderSync() {
  const dot = $('#syncDot');
  const label = $('#syncLabel');
  dot.className = 'dot';
  if (state.syncMode === 'synced') { dot.classList.add(state.pending ? 'warn' : 'on'); label.textContent = state.pending ? 'Syncing…' : 'Synced'; }
  else if (state.syncMode === 'signed-out') { dot.classList.add('warn'); label.textContent = 'Sign in to sync'; }
  else if (state.syncMode === 'error') { dot.classList.add('warn'); label.textContent = 'Sync problem'; }
  else if (state.syncMode === 'connecting') label.textContent = 'Connecting…';
  else label.textContent = 'Settings';
  if ($('#settingsDialog').open) renderSettings();
}

function renderSettings() {
  const txt = $('#syncText');
  const btn = $('#syncBtn');
  btn.hidden = true;
  if (!syncConfigured) {
    txt.textContent = 'Sync isn’t set up yet, so tasks are saved on this device only. Follow the steps in the README to connect Firebase.';
  } else if (state.user) {
    txt.textContent = `Signed in as ${state.user.email || state.user.displayName}. Your tasks sync across all your devices.`;
    btn.hidden = false; btn.textContent = 'Sign out'; btn.className = 'btn ghost';
  } else if (state.syncMode === 'error' && !state.user) {
    txt.textContent = 'Couldn’t reach the sync service. Tasks are saved on this device for now.';
    btn.hidden = false; btn.textContent = 'Try again'; btn.className = 'btn primary';
  } else {
    txt.textContent = 'Sign in with Google to keep your tasks in sync between your phone and tablet.';
    btn.hidden = false; btn.textContent = 'Sign in with Google'; btn.className = 'btn primary';
  }

  const nt = $('#notifText');
  $('#notifBtn').hidden = true;
  $('#notifTest').hidden = true;
  if (!('Notification' in window)) nt.textContent = 'This browser doesn’t support notifications.';
  else if (Notification.permission === 'granted') {
    nt.textContent = 'On. Reminders pop up when the app has been opened recently. For alerts that never miss, also use “Add to Google Calendar” on a task.';
    $('#notifTest').hidden = false;
  } else if (Notification.permission === 'denied') nt.textContent = 'Blocked. Allow notifications for this site in Chrome settings → Site settings → Notifications.';
  else { nt.textContent = 'Allow notifications so reminders can pop up.'; $('#notifBtn').hidden = false; }
}

$('#settingsBtn').addEventListener('click', () => { closeDrawer(); renderSettings(); $('#settingsDialog').showModal(); });
$('#settingsClose').addEventListener('click', () => $('#settingsDialog').close());
$('#notifBtn').addEventListener('click', askNotificationPermission);
$('#notifTest').addEventListener('click', () => notify({ id: 'test', title: 'Reminders work! 🎉', dueDate: todayStr(), dueTime: null }, `test@${Date.now()}`, false));
$('#syncBtn').addEventListener('click', async () => {
  try {
    if (state.user) {
      if (confirm('Sign out? Your tasks stay safe in your account.')) { await signOut(); }
    } else if (state.syncMode === 'error') {
      location.reload();
    } else {
      await signIn();
    }
  } catch (e) {
    console.error(e);
    toast(e.code === 'auth/unauthorized-domain' ? 'This web address isn’t allowed in Firebase yet (see README)' : 'Sign-in failed. Please try again.');
  }
});

$('#exportBtn').addEventListener('click', () => {
  const data = { app: 'my-tasks', version: 1, exportedAt: new Date().toISOString(), tasks: state.tasks, lists: state.lists };
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: `my-tasks-${todayStr()}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
$('#importInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.tasks) || !Array.isArray(data.lists)) throw new Error('bad file');
    if (!confirm(`Import ${data.tasks.length} tasks and ${data.lists.length} lists? Tasks with the same ID will be replaced.`)) return;
    for (const l of data.lists) if (l && l.id && l.name) store.put('lists', l);
    for (const t of data.tasks) if (t && t.id) store.put('tasks', { ...t, updatedAt: now() });
    toast('Import complete');
  } catch { toast('That file isn’t a valid backup'); }
});

/* =========================================================
   Theme: dark / light / auto (follows the phone)
   ========================================================= */
const THEME_KEY = 'todo.theme';
const lightMQ = matchMedia('(prefers-color-scheme: light)');
function applyTheme() {
  const raw = localStorageGet(THEME_KEY);
  const pref = raw === 'light' || raw === 'auto' ? raw : 'dark';
  const eff = pref === 'auto' ? (lightMQ.matches ? 'light' : 'dark') : pref;
  document.documentElement.setAttribute('data-theme', eff);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', eff === 'light' ? '#f5f5f8' : '#09090d');
  for (const b of $('#themeSeg').children) b.classList.toggle('on', b.dataset.th === pref);
}
$('#themeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  localStorageSet(THEME_KEY, b.dataset.th);
  applyTheme();
});
if (lightMQ.addEventListener) lightMQ.addEventListener('change', applyTheme);
window.addEventListener('storage', (e) => { if (e.key === THEME_KEY) applyTheme(); });
applyTheme();

/* =========================================================
   Toast
   ========================================================= */
let toastTimer;
function toast(msg, undo, label = 'Undo') {
  const el = $('#toast');
  $('#toastText').textContent = msg;
  const btn = $('#toastUndo');
  btn.hidden = !undo;
  btn.textContent = label;
  btn.onclick = () => { el.hidden = true; undo && undo(); };
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, undo ? 5000 : 2800);
}

/* =========================================================
   Static icons
   ========================================================= */
$('#menuBtn').innerHTML = icon('menu');
$('#searchBtn').innerHTML = icon('search');
$('#editListBtn').innerHTML = icon('edit');
$('#detailClose').innerHTML = icon('close');
$('#detailDelete').innerHTML = icon('trash');
$('.qa-plus').innerHTML = icon('plus');
$('#quickBtn').innerHTML = icon('check').replace('M5 12.5l4.5 4.5L19 7.5', 'M5 12h14M13 6l6 6-6 6');
for (const el of document.querySelectorAll('#tabbar [data-icon]')) el.innerHTML = icon(el.dataset.icon);
$('#fReset').innerHTML = icon('reset');
$('#fSkip').innerHTML = icon('skip');

/* =========================================================
   Start-up
   ========================================================= */
const localStore = new LocalStore();

initFocus({
  getTasks: () => state.tasks,
  completeTask: (id) => toggleDone(id),
  openTask: (id) => openDetail(id),
  notify: (title, body) => showNote(title, body),
  toast: (msg) => toast(msg),
  currentView: () => state.view,
  goFocus: () => setView('focus'),
  onTitleReset: () => { document.title = `${viewInfo().title} · My Tasks`; },
});
$('#fStart').addEventListener('click', () => askNotificationPermission());
initBoard({ toast: (msg, undo, label) => toast(msg, undo, label) });
initFiles({
  toast: (msg, undo, label) => toast(msg, undo, label),
  onOpen: () => { if (!overlayStack.includes('file')) pushOverlay('file'); },
  requestClose: () => closeOverlay('file'),
});

async function start() {
  if (!syncConfigured) {
    state.syncMode = 'local';
    useStore(localStore);
    return;
  }
  state.syncMode = 'connecting';
  useStore(localStore); // show local data instantly while connecting
  try {
    await initFirebase();
  } catch (e) {
    console.warn('Firebase failed to load', e);
    state.syncMode = 'error';
    renderSync();
    return;
  }
  onUserChanged(async (user) => {
    state.user = user;
    if (user) {
      const remote = new FirebaseStore(user.uid);
      const localCount = localStore.count();
      if (localCount && confirm(`Move ${localCount} task${localCount > 1 ? 's' : ''} saved on this device into your synced account?`)) {
        for (const l of Object.values(localStore.data.lists)) remote.put('lists', l);
        for (const t of Object.values(localStore.data.tasks)) remote.put('tasks', t);
        localStore.clear();
      }
      state.syncMode = 'synced';
      useStore(remote);
    } else {
      state.syncMode = 'signed-out';
      useStore(localStore);
    }
    renderSync();
  });
}

// Open a task from a notification tap (?task=ID)
const params = new URLSearchParams(location.search);
let wantTask = params.get('task');
// A file shared to the app from another app (Share → My Tasks).
if (params.get('shared')) openSharedFile();
// Opened from a home-screen shortcut (?view=board / ?view=files).
if (['board', 'files', 'focus'].includes(params.get('view'))) state.view = params.get('view');
if (wantTask || params.get('shared') || params.get('view')) history.replaceState(null, '', location.pathname);
function openWantedTask() {
  if (wantTask && taskById(wantTask)) { const id = wantTask; wantTask = null; openDetail(id); }
}
if (navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.openTask) { wantTask = e.data.openTask; openWantedTask(); }
  });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
  // The app opens instantly from the saved copy; when a new version has been
  // downloaded in the background, offer to switch to it.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('New version ready ✨', () => location.reload(), 'Refresh');
  });
}

start();
