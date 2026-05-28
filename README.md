# Habit Tracker

A cross-platform mobile app (iOS + Android) for daily habit tracking with a circular ring visualization. Each habit is a concentric arc ring divided into daily segments for the current month. Tap today's segment to log a habit.

---

## Architecture

```
mobile/          Expo React Native app (TypeScript)
backend/         PostgreSQL schema + API smoke tests
docs/            Design spec and implementation plan
```

**Data flow:**

```
Mobile app  ──HTTPS──▶  n8n webhooks  ──SQL──▶  PostgreSQL
                              │
                         Cron job ──▶  Expo Push API
```

The mobile app talks exclusively to n8n webhook endpoints over HTTPS with JWT auth. n8n reads and writes PostgreSQL directly. A per-minute n8n cron job fires Expo push notifications to users whose `notification_time` matches the current UTC time.

---

## Prerequisites

- Node.js 18+
- [Expo CLI](https://docs.expo.dev/get-started/installation/) (`npm install -g expo-cli`)
- An [n8n](https://n8n.io) instance (cloud or self-hosted via `npx n8n`)
- A PostgreSQL database — [Railway](https://railway.app) and [Neon](https://neon.tech) both have free tiers
- For device testing: the [Expo Go](https://expo.dev/client) app or a development build

---

## Backend Setup

### 1. Create the database

Create a free PostgreSQL database on [Railway](https://railway.app) or [Neon](https://neon.tech). Copy the connection string (`postgresql://user:pass@host:port/dbname`).

Run the schema:

```bash
psql "postgresql://user:pass@host:port/dbname" -f backend/schema.sql
```

### 2. Configure n8n

In your n8n instance, go to **Settings → Variables** and add:

| Variable | Value |
|----------|-------|
| `JWT_SECRET` | Any random string, 32+ characters |

Then create the following webhook workflows by following the step-by-step instructions in [`docs/superpowers/plans/2026-05-28-circular-habit-tracker.md`](docs/superpowers/plans/2026-05-28-circular-habit-tracker.md) (Tasks 2–4). Each workflow is described with exact node types, SQL queries, and JavaScript code for the Code nodes.

**Workflows to create:**

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/register` | Register a new user, return JWT |
| POST | `/auth/login` | Authenticate, return JWT |
| GET | `/habits` | List user's habits |
| POST | `/habits` | Create a habit |
| PUT | `/habits/:id` | Update a habit |
| DELETE | `/habits/:id` | Delete a habit |
| POST | `/completions` | Log or update a daily completion |
| GET | `/history` | Fetch completions for a date range |
| PUT | `/settings` | Update notification preferences |
| Schedule | every 1 min | Push notification cron |

### 3. Smoke test the API

After activating all workflows:

```bash
BASE_URL=https://your-n8n-instance.com/webhook bash backend/test-api.sh
```

Each section should print a JSON response with no error fields.

---

## Mobile App Setup

### 1. Install dependencies

```bash
cd mobile
npm install
```

### 2. Set the API base URL

Edit `mobile/app.json` and replace the `apiBaseUrl` placeholder:

```json
{
  "expo": {
    "extra": {
      "apiBaseUrl": "https://your-n8n-instance.com/webhook"
    }
  }
}
```

### 3. Run the app

```bash
cd mobile
npx expo start
```

Scan the QR code with Expo Go on your device, or press `i` for iOS simulator / `a` for Android emulator.

---

## Running Tests

```bash
cd mobile
npx jest
```

All 20 tests should pass. The test suite covers:

- `dateUtils` — month length, segment angle, day index, start angle
- `circleUtils` — polar-to-Cartesian conversion, SVG arc path generation (including full-circle edge case)
- `Ring` component — correct segment count per month

---

## Project Structure

```
mobile/
├── App.tsx                          Entry point
├── app.json                         Expo config (set apiBaseUrl here)
├── src/
│   ├── types.ts                     Shared TypeScript interfaces
│   ├── api/
│   │   ├── client.ts                apiFetch wrapper — JWT headers, 401 auto-logout
│   │   ├── auth.ts                  register(), login()
│   │   ├── habits.ts                Habits CRUD
│   │   └── completions.ts          logCompletion(), getMonthCompletions()
│   ├── store/
│   │   └── useAppStore.ts           Zustand — auth token, habits, completions, view month
│   ├── utils/
│   │   ├── dateUtils.ts             Month geometry (segment angles, day index)
│   │   └── circleUtils.ts           SVG arc path math
│   ├── components/
│   │   ├── CircleChart/
│   │   │   ├── Segment.tsx          Single SVG arc segment
│   │   │   ├── Ring.tsx             One habit's monthly ring (N daily segments)
│   │   │   └── CircleChart.tsx      All rings composed into one SVG
│   │   ├── HabitLegend.tsx          Color dot + name + today's status per habit
│   │   └── LogValueSheet.tsx        Bottom sheet for logging quantified habits
│   ├── screens/
│   │   ├── auth/
│   │   │   ├── LoginScreen.tsx
│   │   │   └── RegisterScreen.tsx
│   │   ├── HomeScreen.tsx           Circle view + tap-to-log
│   │   ├── HabitsScreen.tsx         Add / edit / delete / reorder habits
│   │   ├── HistoryScreen.tsx        Past months — read-only circle view
│   │   └── SettingsScreen.tsx       Push notifications + logout
│   └── navigation/
│       └── AppNavigator.tsx         Token-gated stack + bottom tab navigator
└── __tests__/
    ├── utils/                       Unit tests for date and circle utilities
    └── components/                  Ring segment count tests
```

---

## Key Concepts

### Circular Visualization

Each habit maps to a concentric SVG ring. The ring is divided into N equal arc segments where N = days in the month. Segments start at 12 o'clock (−90°) and go clockwise.

- **Past day, completed** → full-opacity colored arc
- **Past day, not done** → 20% opacity
- **Today** → slightly wider stroke, tappable
- **Future day** → 8% opacity (shows shape of remaining month)
- **Quantified habits** → opacity scales with `value / goal` (e.g. 4 of 8 glasses = 50%)

### Authentication

JWTs are generated and verified inside n8n Code nodes using HMAC-SHA256. Passwords are hashed with `pbkdf2Sync`. The mobile app stores the token in Zustand (in-memory only — it clears on app restart; add `expo-secure-store` for persistence).

### Optimistic Updates

Binary habit taps and quantified habit logs apply immediately to the local Zustand store, then fire the API call. If the call fails, the local state is rolled back to the previous value.

---

## Environment Variables

All configuration lives in `mobile/app.json` under `expo.extra`. There are no `.env` files.

| Key | Where | Description |
|-----|-------|-------------|
| `apiBaseUrl` | `app.json` | Base URL of your n8n webhook instance |
| `JWT_SECRET` | n8n Variables | Secret used to sign and verify all JWTs |

---

## Known Limitations (v1)

- **Token not persisted** — logging out of the app (kill + reopen) requires re-login. Add `expo-secure-store` to fix.
- **Daily habits only** — custom frequencies (3x/week, weekdays) are not yet supported.
- **No offline support** — the app requires a network connection.
- **Single timezone** — `notification_time` is stored as `TIME` in UTC. For multi-timezone users, a `timezone` column would be needed.
