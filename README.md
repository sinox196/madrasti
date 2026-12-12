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

Nothing is tied to one school, and **a new install starts empty**: no classes, no students, no
accounts. The administration sets up everything from the app:

1. **Paramètres → Établissement**: the school's name, city and school year (shown in the menu,
   on the sign-in screen, on receipts and on documents).
2. **Classes et élèves**: create the classes, set each class's monthly fee, enrol the students.
   The timetable of each class is edited from **Emploi du temps → Modifier**.
3. **Comptes**: create an account for each person.

## Accounts and sign-in

| Profile | Linked to |
| --- | --- |
| Parent | one or more children (students already enrolled) |
| Élève | one student record (an existing one, or a new one created with the account) |
| Professeur | a subject and the classes they teach |
| Administration | the whole school |

When an account is created the app shows its **username and a temporary password**; share them
privately. At first sign-in the person must choose their own password. From **Comptes** the
administration can edit links, issue a new temporary password (signs the person out) or delete
an account (the school data such as grades and messages is kept). On the sign-in screen the
person picks their profile, then types their own username and password.

The server takes the account from the session token, never from the app, and checks what each
profile may do (a parent only acts for their own children, a teacher only in their own classes…).

**First administrator.** Either:

- **Developer login:** with `DEV_LOGIN=1`, username `admin` / password `admin` signs in as the
  administration ("Développeur", no password change). It is on by default when running locally
  without a database. Anyone can guess it on a public server: create a real Administration
  account, then remove `DEV_LOGIN` (or set it to `0`), which also ends developer sessions.
- **Without the developer login:** if no administration account exists, the server creates
  `directeur` with `ADMIN_PASSWORD` (8+ characters) or a random password printed once in the logs
  (`initial password: …`), to be changed at first sign-in.

Passwords are hashed with scrypt; sessions last 30 days and are stored hashed. Changing a password
signs that account out of its other devices. Sign-in attempts are rate-limited.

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
On start the server migrates the database; data from the old demo version is removed so the school
starts empty.
