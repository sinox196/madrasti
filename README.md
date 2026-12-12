# Madrasti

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
server/   Node API: accounts, sessions, state, actions, live updates (SSE), serves app/dist
shared/   Data model and reducer used by both the app and the server
test/     Reducer and API tests (node --test)
```

## How data flows

Every change (homework, grades, attendance, messages…) is an **action** run by `shared/reducer.js`.
The app applies it at once (works offline, changes are queued) and sends it to `POST /api/actions`;
the server runs the same reducer inside a Postgres transaction, then notifies every connected
device through `GET /api/events`. A parent's phone sees the teacher's new homework within a second.

## Your school

Nothing is tied to one school. The administration sets the school's **name, city and school
year** in **Paramètres → Établissement**. They appear in the menu, on the sign-in screen, on
receipts and on documents. A new install starts as "Mon école". The demo students, classes and
timetable are sample data that the school replaces with its own.

## Accounts and sign-in

Each profile has its own account. The server takes the profile from the session token, never
from the app, and checks which profile may run which action.

| Profile | Username |
| --- | --- |
| Parent | `amel.trabelsi` |
| Élève | `youssef.trabelsi` |
| Professeur | `ines.mansour` |
| Administration | `sami.benali` |

1. **Administration:** on first start the server gives `sami.benali` a password: `ADMIN_PASSWORD`
   if that variable is set (8+ characters), otherwise a random one printed once in the server logs
   (`initial password: …`). A random password must be changed at first sign-in.
2. The administration opens **Paramètres → Comptes des profils** and gives each profile a
   temporary password (shared privately).
3. Each person signs in and must choose their own password before continuing.
   Anyone can change it later in **Paramètres → Mot de passe**.

**Developer login:** with `DEV_LOGIN=1`, username `admin` / password `admin` signs in as the
administration (shown as "Développeur", no forced password change). It is on by default when
running locally without a database. On a public server anyone can guess it: remove `DEV_LOGIN`
(or set it to `0`) before real users join; that also ends existing developer sessions.

Passwords are hashed with scrypt; sessions last 30 days and are stored hashed. Changing or resetting
a password signs that profile out of its other devices. Sign-in attempts are rate-limited.
Only the administration can reset the demo data (the school identity is kept).

## Run locally

```bash
npm install && npm --prefix app install
npm --prefix app run build && ADMIN_PASSWORD=change-me-now npm start   # http://localhost:3000, in-memory
```

For live reload, run `npm run dev` and `npm --prefix app run dev` (Vite proxies `/api`).
Set `DATABASE_URL` to use Postgres. `npm test` runs the reducer and API tests.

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
