# Madrasti · École Al Amal

School app for **parents, students, teachers and administration**: timetable, homework, grades,
attendance, messaging, announcements, payments, documents, appointments, canteen, clubs…
One codebase ships as:

| Target | How |
| --- | --- |
| **Web / PWA** | served by the API server on Railway |
| **Android** | Capacitor project in `app/android` |
| **iOS** | Capacitor project in `app/ios` (Swift Package Manager, no CocoaPods) |

```
app/      Vite web app + Capacitor native shells (android/, ios/)
server/   Node API: state, actions, live updates (SSE), serves app/dist
shared/   Data model and reducer used by both the app and the server
test/     Reducer tests (node --test)
```

## How data flows

Every change (homework, grades, attendance, messages…) is an **action** run by `shared/reducer.js`.
The app applies it at once (works offline, changes are queued) and sends it to `POST /api/actions`;
the server runs the same reducer inside a Postgres transaction, then notifies every connected
device through `GET /api/events`. A parent's phone sees the teacher's new homework within a second.

The demo keeps the original prototype's **profile switcher** (Parent, Élève, Professeur,
Administration) and the server enforces which profile may run which action. There is no login
yet: anyone with the URL can use the shared demo.

## Run locally

```bash
npm install && npm --prefix app install
npm --prefix app run build && npm start            # http://localhost:3000 (in-memory storage)
```

For live reload, run `npm run dev` and `npm --prefix app run dev` (Vite proxies `/api`).
Set `DATABASE_URL` to use Postgres. `npm test` runs the reducer tests.

## Mobile apps

The native apps call the API at `VITE_API_URL` from `app/.env.native`.

```bash
cd app
npm run build:native   # vite build --mode native && cap sync
npx cap open android   # Android Studio → Run / Build APK
npx cap open ios       # Xcode (macOS) → choose your team → Run / Archive
```

Requirements: Node 24+, Android Studio with JDK 21, Xcode 26 for iOS.
Icons and splash screens come from `app/assets/` (`npm run icons` then `npx capacitor-assets generate`).

CI (`.github/workflows/mobile.yml`) builds a debug **APK** and an iOS **simulator** build on each
push and attaches them as workflow artifacts. Store releases need your own signing keys
(Play Console upload key, Apple Developer team).

## Deploy (Railway)

`Dockerfile` builds the web app and runs the server; `railway.json` sets the health check
(`/api/health`). The service needs a Postgres database: `DATABASE_URL=${{Postgres.DATABASE_URL}}`.
