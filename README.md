# My Tasks

**Made by Ujjwal Sheoran.**

A personal to-do app for my phone (Oppo Reno 2Z) and tablet. It's a web app you
install from Chrome, so it gets its own icon, opens full-screen and works offline.

**Features:** dark / light / auto theme · Today / Upcoming / All / Completed views · **Board** (whiteboard with pencil, eraser, sharpener, ruler and calculator) · **Files** (open PDF, Word, Excel, PowerPoint, images, video, audio and text without other apps) · daily progress and streak · Focus mode with focus/rest timer (one-tap lengths, −/+ right on the timer) · lists with colours ·
priorities · subtasks · due dates and times · reminders · repeating tasks
(daily, weekly on chosen days, monthly, yearly) · notes · search · undo ·
backup export/import · sync between devices (optional, with Firebase).

Quick add understands: `Call mom tomorrow at 6pm !high #Family`
(`today`, `tomorrow`, `fri`, `next week`, `at 6pm`, `!high` / `!med` / `!low`, `#ListName`).

---

## 1. Put it online (GitHub Pages)

1. On GitHub, open this repository → **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to *Deploy from a branch*.
3. Choose branch **main** and folder **/ (root)**, then **Save**.
4. After a minute the app is live at **https://ujjwal111411.github.io/todo-app/**

## 2. Install it on the phone and tablet

1. Open the link above in **Chrome**.
2. Tap **⋮** → **Install app** (or **Add to Home screen**).
3. Open it from the new **My Tasks** icon.

Without sync, each device keeps its own tasks. Set up sync to share them.

## 3. Turn on sync (Firebase, free)

All of this can be done in Chrome on the phone.

1. Go to **https://console.firebase.google.com** → **Create a project** (e.g. `my-tasks`).
   Google Analytics isn't needed.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable → Save.**
3. In Authentication → **Settings → Authorized domains → Add domain:** `ujjwal111411.github.io`
4. **Build → Firestore Database → Create database** → pick a location near you (e.g. `asia-south1`)
   → start in **production mode**.
5. In Firestore → **Rules**, replace everything with the contents of [`firestore.rules`](firestore.rules)
   and **Publish**.
6. **Project settings (⚙️) → Your apps → Web (`</>`)** → register an app (no hosting needed).
   Copy the `firebaseConfig` values into [`firebase-config.js`](firebase-config.js).
   These values aren't secret; your data is protected by the rules and Google sign-in.
7. Open the app → **Settings → Sign in with Google** on each device.

## Reminders

Reminders appear as phone notifications once you allow them (Settings → Allow notifications).
A web app can only check reminders when it has been opened recently, so if the app hasn't been
used for a while a reminder can be late. For alerts that must never be missed, open the task and
tap **Add to Google Calendar**.

## Opening files from other apps

Once the app is installed, documents can be sent to it from the Files app, WhatsApp or Gmail:
tap **Share** and choose **My Tasks**. Files are only read, never copied or uploaded.

## Updating the app

After changing any file, bump `VERSION` in `sw.js` so installed copies pick up the new version.

## Files

| File | What it does |
|---|---|
| `index.html` | Page layout |
| `styles.css` | Dark theme and phone/tablet layouts |
| `app.js` | All app logic |
| `board.js` | Board: drawing, ruler and calculator |
| `files.js` | Files: document viewer (readers load from cdnjs on first use) |
| `store.js` | Saving: on-device storage, or Firebase sync |
| `firebase-config.js` | Your Firebase project settings |
| `firestore.rules` | Security rules: each person sees only their own tasks |
| `sw.js` | Offline support and notification taps |
| `manifest.webmanifest`, `icons/` | App name and icons for installing |
