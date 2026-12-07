// Storage layer. Two backends with the same interface:
//   subscribe(fn)  -> fn({tasks, lists}) on every change; returns unsubscribe
//   put(kind, obj) -> save a task or list ("tasks" | "lists")
//   del(kind, id)  -> delete one
// LocalStore keeps everything on this device. FirebaseStore syncs through
// Cloud Firestore (works offline too, and catches up when back online).

import { firebaseConfig } from './firebase-config.js';

export const syncConfigured = Boolean(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);

const clean = (o) => JSON.parse(JSON.stringify(o)); // Firestore rejects `undefined`

export class LocalStore {
  constructor(key = 'todo.local.v1') {
    this.key = key;
    this.subs = new Set();
    this.data = this.load();
    window.addEventListener('storage', (e) => {
      if (e.key === this.key) { this.data = this.load(); this.emit(); }
    });
  }
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(this.key));
      if (d && d.tasks && d.lists) return d;
    } catch { /* ignore */ }
    return { tasks: {}, lists: {} };
  }
  save() {
    // Several puts in a row (e.g. finishing a repeating task) are written and
    // announced once, right after the current action.
    if (this.saving) return;
    this.saving = true;
    queueMicrotask(() => {
      this.saving = false;
      try { localStorage.setItem(this.key, JSON.stringify(this.data)); }
      catch (e) { console.warn('Could not save', e); }
      this.emit();
    });
  }
  snapshot() {
    return { tasks: Object.values(this.data.tasks), lists: Object.values(this.data.lists) };
  }
  emit() { const s = this.snapshot(); this.subs.forEach((f) => f(s)); }
  subscribe(fn) {
    this.subs.add(fn);
    queueMicrotask(() => fn(this.snapshot()));
    return () => this.subs.delete(fn);
  }
  put(kind, obj) { this.data[kind][obj.id] = clean(obj); this.save(); }
  del(kind, id) { delete this.data[kind][id]; this.save(); }
  count() { return Object.keys(this.data.tasks).length; }
  clear() { this.data = { tasks: {}, lists: {} }; this.save(); }
}

// ---------------- Firebase ----------------
const V = '10.12.2';
const URLS = {
  app: `https://www.gstatic.com/firebasejs/${V}/firebase-app.js`,
  auth: `https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`,
  fs: `https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`,
};

let fb = null;

export async function initFirebase() {
  if (fb) return fb;
  const [appMod, authMod, fsMod] = await Promise.all([import(URLS.app), import(URLS.auth), import(URLS.fs)]);
  const app = appMod.initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  await authMod.setPersistence(auth, authMod.browserLocalPersistence);
  let db;
  try {
    db = fsMod.initializeFirestore(app, {
      localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() }),
    });
  } catch (e) {
    console.warn('Offline cache unavailable, using memory cache', e);
    db = fsMod.getFirestore(app);
  }
  fb = { authMod, fsMod, auth, db };
  // Finish a redirect sign-in if one is in progress (used when popups are blocked).
  authMod.getRedirectResult(auth).catch((e) => console.warn('Redirect sign-in failed', e));
  return fb;
}

export function onUserChanged(cb) {
  return fb.authMod.onAuthStateChanged(fb.auth, cb);
}

export async function signIn() {
  const { authMod, auth } = fb;
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await authMod.signInWithPopup(auth, provider);
  } catch (e) {
    const fallback = [
      'auth/popup-blocked',
      'auth/operation-not-supported-in-this-environment',
      'auth/web-storage-unsupported',
    ];
    if (fallback.includes(e.code)) return authMod.signInWithRedirect(auth, provider);
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    throw e;
  }
}

export function signOut() { return fb.authMod.signOut(fb.auth); }

export class FirebaseStore {
  constructor(uid) {
    this.uid = uid;
    this.subs = new Set();
    this.state = { tasks: null, lists: null };
    this.pending = false;
    this.listeners = [];
    const { fsMod, db } = fb;
    for (const kind of ['tasks', 'lists']) {
      const col = fsMod.collection(db, 'users', uid, kind);
      this.listeners.push(fsMod.onSnapshot(col, { includeMetadataChanges: true }, (snap) => {
        this.state[kind] = snap.docs.map((d) => d.data());
        this.pending = snap.metadata.hasPendingWrites;
        this.emit();
      }, (err) => {
        console.error('Sync error', err);
        this.onError && this.onError(err);
      }));
    }
  }
  emit() {
    if (!this.state.tasks || !this.state.lists) return; // wait for both
    const s = { tasks: this.state.tasks, lists: this.state.lists, pending: this.pending };
    this.subs.forEach((f) => f(s));
  }
  subscribe(fn) {
    this.subs.add(fn);
    queueMicrotask(() => this.emit());
    return () => this.subs.delete(fn);
  }
  ref(kind, id) { return fb.fsMod.doc(fb.db, 'users', this.uid, kind, id); }
  put(kind, obj) {
    // Not awaited: Firestore applies the write locally at once and syncs in the background.
    fb.fsMod.setDoc(this.ref(kind, obj.id), clean(obj)).catch((e) => this.onError && this.onError(e));
  }
  del(kind, id) {
    fb.fsMod.deleteDoc(this.ref(kind, id)).catch((e) => this.onError && this.onError(e));
  }
  close() { this.listeners.forEach((u) => u()); this.subs.clear(); }
}
