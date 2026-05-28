# Circular Habit Tracker — Design Spec
Date: 2026-05-28

## Overview

A mobile app (iOS + Android) for daily habit tracking with a circular ring visualization. Each habit is represented as a concentric arc ring at a unique radius. All rings compose into one unified circle. Each ring is divided into equal segments — one per day in the current month (e.g. 31 segments for May). Filled segments = completed days. Habits can be binary (done/not done) or quantified (numeric goal with selectable unit). Users tap today's segment on a ring to log it.

---

## Architecture

```
Expo App (iOS + Android)
  React Native + TypeScript
  react-native-svg          — circular visualization
  react-native-reanimated   — ring fill animations
  expo-notifications        — push token registration
        │
        │ HTTPS / REST
        ▼
n8n (backend)
  Webhook workflows = REST endpoints
  JWT auth logic in workflow nodes
  Cron workflow = daily push notification trigger
        │
        │ SQL
        ▼
PostgreSQL (Railway or Neon)
  users · habits · completions
```

### n8n API Endpoints (each = one webhook workflow)

| Method | Path | Description |
|--------|------|-------------|
| POST | /auth/register | Hash password, insert user, return JWT |
| POST | /auth/login | Verify credentials, return JWT |
| GET | /habits | Fetch authenticated user's habits |
| POST | /habits | Create a habit |
| PUT | /habits/:id | Update a habit |
| DELETE | /habits/:id | Delete a habit |
| GET | /completions?date= | Fetch all completions for a given date |
| POST | /completions | Log or upsert a completion |
| GET | /history?start=&end= | Fetch completions across a date range |

All authenticated endpoints verify the JWT from the `Authorization: Bearer <token>` header inside the n8n workflow.

---

## Data Model

```sql
users
  id                   UUID        PRIMARY KEY
  email                TEXT        UNIQUE NOT NULL
  password_hash        TEXT        NOT NULL
  push_token           TEXT        -- Expo push token, nullable
  notifications_enabled BOOLEAN    DEFAULT true
  notification_time    TIME        DEFAULT '09:00' -- user's preferred daily reminder time
  created_at           TIMESTAMP   DEFAULT now()

habits
  id            UUID        PRIMARY KEY
  user_id       UUID        REFERENCES users(id)
  name          TEXT        NOT NULL
  type          TEXT        CHECK (type IN ('binary', 'quantified'))
  unit          TEXT        -- nullable, e.g. "glasses", "km", "min"
  goal          FLOAT       -- nullable, target value for quantified habits
  color         TEXT        -- hex color for the ring
  ring_order    INT         -- 1 = innermost ring, increments outward
  created_at    TIMESTAMP   DEFAULT now()

completions
  id            UUID        PRIMARY KEY
  habit_id      UUID        REFERENCES habits(id)
  user_id       UUID        REFERENCES users(id)
  date          DATE        NOT NULL   -- YYYY-MM-DD
  value         FLOAT       NOT NULL   -- 1.0 for binary done; actual value for quantified
  created_at    TIMESTAMP   DEFAULT now()
  UNIQUE (habit_id, date)              -- one entry per habit per day (upsert)
```

**Key rules:**
- `ring_order` determines radius. Drag-to-reorder on the Habits screen updates this value.
- Binary completion: `value = 1.0`. No row = not done.
- Quantified completion: `value / goal` = fill percentage (capped at 100%).
- Re-tapping a quantified habit replaces the existing completion row (upsert).

---

## Circular Visualization

Rendered with `react-native-svg` as a stack of concentric rings, all centered on the same point. Each ring displays the **full current month** — divided into N equal arc segments where N = number of days in the month (28–31).

**Ring geometry:**
- Base radius: 60px (innermost habit)
- Radius step: 28px per additional habit
- Arc stroke width: 18px
- Gap between rings: 10px (step − stroke = breathing room)

**Segment geometry:**
- Full circle (360°) divided equally by days in month: `segmentAngle = 360° / daysInMonth`
- Small inter-segment gap: 1.5° subtracted from each segment's sweep for visual separation
- Segments drawn clockwise from 12 o'clock; day 1 = top, day N = just before top again

**Segment rendering per day:**
- Past day, completed: filled with habit color at full opacity
- Past day, not completed: faded track color (20% opacity)
- Today: filled or unfilled + slightly brighter outline to indicate it's the active day
- Future day: very faint (8% opacity) — shows the shape of the remaining month
- For quantified habits: fill opacity scales with `value / goal` (e.g. 50% goal = 50% opacity fill), not binary on/off

**Interaction:**
- Only today's segment is tappable (no retroactive logging in v1)
- Tap identifies the correct ring by hit-testing the arc stroke area
- Binary habit: tap toggles today's segment complete/incomplete instantly
- Quantified habit: tap opens a bottom sheet with a numeric input pre-filled with current value and unit label; confirm fills today's segment proportionally
- Segment fill animates with `react-native-reanimated` on completion

**Visual states:**
- Month just started: ring is mostly faint future segments, day 1 filled or empty
- Mid-month: a mix of filled/unfilled past segments + today + faint future arc
- End of month: nearly full ring of filled/unfilled history
- All habits complete for today: brief celebratory pulse animation on outermost ring

---

## Screens & Navigation

```
Stack Navigator
├── Auth Stack (unauthenticated)
│   ├── Login Screen
│   └── Register Screen
│
└── Main Tab Navigator (authenticated)
    ├── Home        — circle view (default tab)
    ├── History     — calendar view
    ├── Habits      — habit management
    └── Settings
```

### Home Screen
- Full-screen centered circle visualization showing the **current month**
- Month label at top: "May 2026" with today's date highlighted (e.g. "· 28 ·")
- Habit legend below circle: color dot + name + today's completion status/value per habit
- FAB (+) navigates to Add Habit
- Loads the current month's completions on mount via `GET /history?start=&end=`

### History Screen
- Shows **past months** as full circle views (same visualization as Home but read-only)
- Swipe left/right to navigate between months
- Month label updates as user swipes
- Tapping a segment in a past month shows a tooltip with that day's completion detail
- No logging allowed from History — read-only

### Habits Screen
- List of habits: color swatch, name, type badge, unit/goal
- Drag-to-reorder (updates `ring_order`)
- Swipe left to delete (with confirmation)
- Tap to edit
- Add Habit form fields: name, type toggle (binary/quantified), unit (if quantified), goal (if quantified), color picker

### Settings Screen
- Push notification toggle + time picker (sets cron time in n8n)
- Account email display
- Logout button

---

## Key Libraries

| Library | Purpose |
|---------|---------|
| `expo` | Managed React Native workflow, iOS + Android builds |
| `react-native-svg` | SVG-based circular ring rendering |
| `react-native-reanimated` | Smooth animated arc fill transitions |
| `expo-notifications` | Push token registration + local notification support |
| `@react-navigation/native` | Stack + tab navigation |
| `zustand` | Lightweight global state (auth token, habits, today's completions) |
| `react-native-draggable-flatlist` | Drag-to-reorder habit list |

---

## n8n Notification Cron

A scheduled n8n workflow runs every minute. Each run:
1. Queries users where `notifications_enabled = true`, `push_token IS NOT NULL`, and `notification_time` matches the current time (truncated to the minute)
2. For each matched user, checks if they have any incomplete habits for today
3. If yes, calls the Expo Push API with a reminder message

This approach supports per-user notification times without needing a separate cron per user. The Settings screen posts the user's chosen time to a `PUT /settings` endpoint which updates `notification_time` on the users row.

---

## Out of Scope (v1)

- Custom habit frequencies (non-daily) — architecture supports it via a `frequency` field later
- Social features, habit sharing
- Apple/Google SSO
- Offline-first sync
- Widgets
