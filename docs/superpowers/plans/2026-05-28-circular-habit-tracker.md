# Circular Habit Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a cross-platform mobile habit tracker (iOS + Android) with a monthly concentric-ring visualization, backed by n8n webhooks and PostgreSQL.

**Architecture:** Expo (React Native + TypeScript) mobile app communicates with n8n webhook workflows over HTTPS using JWT auth. Each habit is a concentric SVG ring divided into daily segments for the current month. PostgreSQL stores users, habits, and completions; n8n reads/writes it directly.

**Tech Stack:** Expo SDK 51, React Native, TypeScript, react-native-svg, react-native-reanimated, Zustand, n8n (self-hosted or cloud), PostgreSQL (Railway/Neon), Expo Push Notifications

---

## File Structure

```
habit-tracker/
├── backend/
│   ├── schema.sql              -- PostgreSQL DDL
│   └── test-api.sh             -- curl smoke tests for all n8n endpoints
│
└── mobile/
    ├── app.json
    ├── package.json
    ├── tsconfig.json
    ├── babel.config.js
    ├── src/
    │   ├── types.ts             -- shared TypeScript interfaces
    │   ├── api/
    │   │   ├── client.ts        -- fetch wrapper with JWT header injection
    │   │   ├── auth.ts          -- register(), login()
    │   │   ├── habits.ts        -- getHabits(), createHabit(), updateHabit(), deleteHabit()
    │   │   └── completions.ts   -- logCompletion(), getMonthCompletions()
    │   ├── store/
    │   │   └── useAppStore.ts   -- Zustand: auth token, habits, completions, month cursor
    │   ├── utils/
    │   │   ├── dateUtils.ts     -- daysInMonth(), segmentAngle(), dayIndex(), startAngleForDay()
    │   │   └── circleUtils.ts   -- polarToCartesian(), arcPath()
    │   ├── components/
    │   │   ├── CircleChart/
    │   │   │   ├── Segment.tsx      -- single SVG arc segment
    │   │   │   ├── Ring.tsx         -- one habit's ring (N daily segments)
    │   │   │   └── CircleChart.tsx  -- all rings composed
    │   │   ├── HabitLegend.tsx      -- color dot + name + today's status row
    │   │   └── LogValueSheet.tsx    -- bottom sheet for quantified habit input
    │   ├── screens/
    │   │   ├── auth/
    │   │   │   ├── LoginScreen.tsx
    │   │   │   └── RegisterScreen.tsx
    │   │   ├── HomeScreen.tsx
    │   │   ├── HistoryScreen.tsx
    │   │   ├── HabitsScreen.tsx
    │   │   └── SettingsScreen.tsx
    │   └── navigation/
    │       └── AppNavigator.tsx
    └── __tests__/
        ├── utils/
        │   ├── dateUtils.test.ts
        │   └── circleUtils.test.ts
        └── components/
            └── Ring.test.tsx
```

---

## Task 1: PostgreSQL Schema

**Files:**
- Create: `backend/schema.sql`

- [ ] **Step 1: Write schema.sql**

```sql
-- backend/schema.sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE users (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email                 TEXT        UNIQUE NOT NULL,
  password_hash         TEXT        NOT NULL,
  push_token            TEXT,
  notifications_enabled BOOLEAN     DEFAULT true,
  notification_time     TIME        DEFAULT '09:00',
  created_at            TIMESTAMP   DEFAULT now()
);

CREATE TABLE habits (
  id          UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID    REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  type        TEXT    NOT NULL CHECK (type IN ('binary', 'quantified')),
  unit        TEXT,
  goal        FLOAT,
  color       TEXT    NOT NULL DEFAULT '#6C63FF',
  ring_order  INT     NOT NULL DEFAULT 1,
  created_at  TIMESTAMP DEFAULT now()
);

CREATE TABLE completions (
  id         UUID   PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id   UUID   REFERENCES habits(id) ON DELETE CASCADE,
  user_id    UUID   REFERENCES users(id) ON DELETE CASCADE,
  date       DATE   NOT NULL,
  value      FLOAT  NOT NULL,
  created_at TIMESTAMP DEFAULT now(),
  UNIQUE (habit_id, date)
);

CREATE INDEX idx_completions_user_date ON completions (user_id, date);
CREATE INDEX idx_habits_user ON habits (user_id);
```

- [ ] **Step 2: Create a PostgreSQL database**

Go to https://railway.app or https://neon.tech, create a free PostgreSQL database, copy the connection string (format: `postgresql://user:pass@host:port/dbname`).

- [ ] **Step 3: Run the schema**

```bash
psql "postgresql://user:pass@host:port/dbname" -f backend/schema.sql
```

Expected output:
```
CREATE EXTENSION
CREATE TABLE
CREATE TABLE
CREATE TABLE
CREATE INDEX
CREATE INDEX
```

- [ ] **Step 4: Verify tables exist**

```bash
psql "postgresql://user:pass@host:port/dbname" -c "\dt"
```

Expected: lists `users`, `habits`, `completions`.

- [ ] **Step 5: Commit**

```bash
git add backend/schema.sql
git commit -m "feat: add PostgreSQL schema"
```

---

## Task 2: n8n Setup — Environment & Auth Endpoints

**Pre-requisite:** n8n instance running (cloud at https://app.n8n.cloud or self-hosted via `npx n8n`). Set a credential environment variable `JWT_SECRET` = any long random string (32+ chars) in n8n Settings → Variables.

The Code node JavaScript below is reused across multiple workflows. Each n8n Code node has access to `$input`, `$env`, and Node.js built-ins via `require`.

**Shared helper code** (copy into every Code node that needs auth or crypto):

```javascript
const crypto = require('crypto');

function base64url(input) {
  return Buffer.from(input).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function signJWT(payload) {
  const secret = $env.JWT_SECRET;
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000) }));
  const sig = crypto.createHmac('sha256', secret)
    .update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJWT(token) {
  const secret = $env.JWT_SECRET;
  const [header, body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret)
    .update(`${header}.${body}`).digest('base64url');
  if (sig !== expected) throw new Error('Invalid token');
  return JSON.parse(Buffer.from(body, 'base64url').toString());
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const check = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return check === hash;
}
```

- [ ] **Step 1: Create POST /auth/register workflow in n8n**

Nodes (in order):
1. **Webhook** — POST, path `auth/register`, response mode: "Last node"
2. **Code** — extract body:
```javascript
const { email, password } = $input.first().json.body;
if (!email || !password) throw new Error('email and password required');
return [{ json: { email: email.toLowerCase(), password } }];
```
3. **Postgres** (Query) — check existing user:
```sql
SELECT id FROM users WHERE email = '{{ $json.email }}'
```
4. **Code** — check result + hash password:
```javascript
// paste shared helpers above this line
const rows = $input.all();
const { email, password } = $('Code').first().json;
if (rows[0]?.json?.id) {
  throw { httpCode: 409, message: 'Email already registered' };
}
const password_hash = hashPassword(password);
return [{ json: { email, password_hash } }];
```
5. **Postgres** (Query) — insert user:
```sql
INSERT INTO users (email, password_hash)
VALUES ('{{ $json.email }}', '{{ $json.password_hash }}')
RETURNING id, email
```
6. **Code** — sign JWT:
```javascript
// paste shared helpers above this line
const { id, email } = $input.first().json;
const token = signJWT({ sub: id, email });
return [{ json: { token, userId: id } }];
```
7. **Respond to Webhook** — respond with `{{ $json }}`, status 201

- [ ] **Step 2: Create POST /auth/login workflow in n8n**

Nodes:
1. **Webhook** — POST, path `auth/login`
2. **Code** — extract body:
```javascript
const { email, password } = $input.first().json.body;
if (!email || !password) throw new Error('email and password required');
return [{ json: { email: email.toLowerCase(), password } }];
```
3. **Postgres** (Query):
```sql
SELECT id, email, password_hash FROM users WHERE email = '{{ $json.email }}'
```
4. **Code** — verify password + sign token:
```javascript
// paste shared helpers above this line
const row = $input.first().json;
const { password } = $('Code').first().json;
if (!row?.id) throw { httpCode: 401, message: 'Invalid credentials' };
if (!verifyPassword(password, row.password_hash)) {
  throw { httpCode: 401, message: 'Invalid credentials' };
}
const token = signJWT({ sub: row.id, email: row.email });
return [{ json: { token, userId: row.id } }];
```
5. **Respond to Webhook** — `{{ $json }}`, status 200

- [ ] **Step 3: Create a reusable JWT-auth sub-workflow**

Create a workflow named `verify-jwt` with:
1. **Execute Workflow Trigger**
2. **Code** — verifies the token passed as input:
```javascript
// paste shared helpers above this line
const authHeader = $input.first().json.authHeader || '';
const token = authHeader.replace('Bearer ', '');
if (!token) throw { httpCode: 401, message: 'No token' };
const payload = verifyJWT(token);
return [{ json: { userId: payload.sub, email: payload.email } }];
```

In every authenticated workflow, add an **Execute Sub-Workflow** node (calling `verify-jwt`) immediately after the Webhook, passing `{ authHeader: $json.headers.authorization }`.

- [ ] **Step 4: Activate both auth workflows in n8n**

Toggle each workflow to Active. Note the webhook URLs (format: `https://your-n8n-instance.com/webhook/auth/register`).

- [ ] **Step 5: Commit**

```bash
git commit --allow-empty -m "feat: n8n auth workflows configured (register + login)"
```

---

## Task 3: n8n Setup — Habits CRUD Endpoints

Each workflow follows the same pattern: Webhook → verify-jwt sub-workflow → Postgres → Respond.

- [ ] **Step 1: GET /habits**

Nodes:
1. **Webhook** — GET, path `habits`
2. **Execute Sub-Workflow** — `verify-jwt`, pass `{ authHeader: $json.headers.authorization }`
3. **Postgres** (Query):
```sql
SELECT id, name, type, unit, goal, color, ring_order, created_at
FROM habits
WHERE user_id = '{{ $json.userId }}'
ORDER BY ring_order ASC
```
4. **Code** — collect all rows:
```javascript
const habits = $input.all().map(item => item.json);
return [{ json: { habits } }];
```
5. **Respond to Webhook** — `{{ $json }}`, status 200

- [ ] **Step 2: POST /habits**

Nodes:
1. **Webhook** — POST, path `habits`
2. **Execute Sub-Workflow** — `verify-jwt`
3. **Code** — extract + validate body:
```javascript
const { name, type, unit, goal, color, ring_order } = $input.first().json.body;
const userId = $('Execute Sub-Workflow').first().json.userId;
if (!name || !type) throw { httpCode: 400, message: 'name and type required' };
if (!['binary','quantified'].includes(type)) throw { httpCode: 400, message: 'invalid type' };
return [{ json: { name, type, unit: unit || null, goal: goal || null, color: color || '#6C63FF', ring_order: ring_order || 1, userId } }];
```
4. **Postgres** (Query):
```sql
INSERT INTO habits (user_id, name, type, unit, goal, color, ring_order)
VALUES ('{{ $json.userId }}', '{{ $json.name }}', '{{ $json.type }}',
        {{ $json.unit ? `'${$json.unit}'` : 'NULL' }},
        {{ $json.goal ?? 'NULL' }},
        '{{ $json.color }}', {{ $json.ring_order }})
RETURNING *
```
5. **Respond to Webhook** — `{{ $json }}`, status 201

- [ ] **Step 3: PUT /habits/:id**

Nodes:
1. **Webhook** — PUT, path `habits/:id`
2. **Execute Sub-Workflow** — `verify-jwt`
3. **Code** — extract update fields:
```javascript
const { name, unit, goal, color, ring_order } = $input.first().json.body;
const habitId = $input.first().json.params.id;
const userId = $('Execute Sub-Workflow').first().json.userId;
return [{ json: { habitId, userId, name, unit, goal, color, ring_order } }];
```
4. **Postgres** (Query):
```sql
UPDATE habits
SET name = COALESCE('{{ $json.name }}', name),
    unit = COALESCE('{{ $json.unit }}', unit),
    goal = COALESCE({{ $json.goal ?? 'NULL' }}, goal),
    color = COALESCE('{{ $json.color }}', color),
    ring_order = COALESCE({{ $json.ring_order ?? 'NULL' }}, ring_order)
WHERE id = '{{ $json.habitId }}' AND user_id = '{{ $json.userId }}'
RETURNING *
```
5. **Respond to Webhook** — `{{ $json }}`, status 200

- [ ] **Step 4: DELETE /habits/:id**

Nodes:
1. **Webhook** — DELETE, path `habits/:id`
2. **Execute Sub-Workflow** — `verify-jwt`
3. **Postgres** (Query):
```sql
DELETE FROM habits
WHERE id = '{{ $input.first().json.params.id }}'
  AND user_id = '{{ $("Execute Sub-Workflow").first().json.userId }}'
```
4. **Respond to Webhook** — `{ "deleted": true }`, status 200

- [ ] **Step 5: Activate all four habits workflows**

- [ ] **Step 6: Commit**

```bash
git commit --allow-empty -m "feat: n8n habits CRUD workflows configured"
```

---

## Task 4: n8n Setup — Completions Endpoints & Settings

- [ ] **Step 1: POST /completions (log or upsert a completion)**

Nodes:
1. **Webhook** — POST, path `completions`
2. **Execute Sub-Workflow** — `verify-jwt`
3. **Code** — validate:
```javascript
const { habit_id, date, value } = $input.first().json.body;
const userId = $('Execute Sub-Workflow').first().json.userId;
if (!habit_id || !date || value === undefined) throw { httpCode: 400, message: 'habit_id, date, value required' };
return [{ json: { habit_id, date, value: parseFloat(value), userId } }];
```
4. **Postgres** (Query) — upsert:
```sql
INSERT INTO completions (habit_id, user_id, date, value)
VALUES ('{{ $json.habit_id }}', '{{ $json.userId }}', '{{ $json.date }}', {{ $json.value }})
ON CONFLICT (habit_id, date)
DO UPDATE SET value = EXCLUDED.value, created_at = now()
RETURNING *
```
5. **Respond to Webhook** — `{{ $json }}`, status 200

- [ ] **Step 2: GET /history?start=YYYY-MM-DD&end=YYYY-MM-DD**

Nodes:
1. **Webhook** — GET, path `history`
2. **Execute Sub-Workflow** — `verify-jwt`
3. **Code** — extract query params:
```javascript
const { start, end } = $input.first().json.query;
const userId = $('Execute Sub-Workflow').first().json.userId;
if (!start || !end) throw { httpCode: 400, message: 'start and end required' };
return [{ json: { start, end, userId } }];
```
4. **Postgres** (Query):
```sql
SELECT habit_id, date, value
FROM completions
WHERE user_id = '{{ $json.userId }}'
  AND date >= '{{ $json.start }}'
  AND date <= '{{ $json.end }}'
ORDER BY date ASC
```
5. **Code** — reshape into map:
```javascript
const rows = $input.all().map(i => i.json);
// Result: { completions: [{ habit_id, date, value }] }
return [{ json: { completions: rows } }];
```
6. **Respond to Webhook** — `{{ $json }}`, status 200

- [ ] **Step 3: PUT /settings (update notification preferences)**

Nodes:
1. **Webhook** — PUT, path `settings`
2. **Execute Sub-Workflow** — `verify-jwt`
3. **Code** — extract:
```javascript
const { notifications_enabled, notification_time, push_token } = $input.first().json.body;
const userId = $('Execute Sub-Workflow').first().json.userId;
return [{ json: { notifications_enabled, notification_time, push_token, userId } }];
```
4. **Postgres** (Query):
```sql
UPDATE users
SET notifications_enabled = COALESCE({{ $json.notifications_enabled ?? 'NULL' }}, notifications_enabled),
    notification_time = COALESCE({{ $json.notification_time ? `'${$json.notification_time}'` : 'NULL' }}, notification_time),
    push_token = COALESCE({{ $json.push_token ? `'${$json.push_token}'` : 'NULL' }}, push_token)
WHERE id = '{{ $json.userId }}'
RETURNING id, notifications_enabled, notification_time
```
5. **Respond to Webhook** — `{{ $json }}`, status 200

- [ ] **Step 4: Create notification cron workflow**

Nodes:
1. **Schedule Trigger** — every 1 minute
2. **Postgres** (Query) — find users to notify:
```sql
SELECT u.id, u.push_token, u.email
FROM users u
WHERE u.notifications_enabled = true
  AND u.push_token IS NOT NULL
  AND to_char(now() AT TIME ZONE 'UTC', 'HH24:MI') = to_char(u.notification_time, 'HH24:MI')
```
3. **Code** — skip if no users:
```javascript
const users = $input.all().map(i => i.json);
if (users.length === 0) return [];
return users.map(u => ({ json: u }));
```
4. **Postgres** (Query) — for each user, check incomplete habits today:
```sql
SELECT COUNT(*) as incomplete
FROM habits h
LEFT JOIN completions c ON c.habit_id = h.id AND c.date = CURRENT_DATE
WHERE h.user_id = '{{ $json.id }}'
  AND (c.id IS NULL OR (h.type = 'quantified' AND c.value < h.goal))
```
5. **IF** — `{{ $json.incomplete > 0 }}`
6. **HTTP Request** — POST to `https://exp.host/--/api/v2/push/send`:
```json
{
  "to": "{{ $('Postgres2').first().json.push_token }}",
  "title": "Habit Reminder",
  "body": "You have habits to complete today!",
  "sound": "default"
}
```

- [ ] **Step 5: Activate all workflows**

- [ ] **Step 6: Create backend/test-api.sh**

```bash
#!/bin/bash
# backend/test-api.sh
# Usage: BASE_URL=https://your-n8n.com/webhook bash test-api.sh

BASE_URL=${BASE_URL:-http://localhost:5678/webhook}

echo "=== Register ==="
RES=$(curl -s -X POST "$BASE_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"testpass123"}')
echo $RES
TOKEN=$(echo $RES | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

echo ""
echo "=== Login ==="
curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"testpass123"}'

echo ""
echo "=== Create Habit ==="
HABIT=$(curl -s -X POST "$BASE_URL/habits" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"name":"Meditate","type":"binary","color":"#FF6584","ring_order":1}')
echo $HABIT
HABIT_ID=$(echo $HABIT | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")

echo ""
echo "=== Get Habits ==="
curl -s "$BASE_URL/habits" -H "Authorization: Bearer $TOKEN"

echo ""
echo "=== Log Completion ==="
curl -s -X POST "$BASE_URL/completions" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"habit_id\":\"$HABIT_ID\",\"date\":\"$(date +%Y-%m-%d)\",\"value\":1}"

echo ""
echo "=== Get History ==="
curl -s "$BASE_URL/history?start=$(date +%Y-%m-01)&end=$(date +%Y-%m-%d)" \
  -H "Authorization: Bearer $TOKEN"
```

- [ ] **Step 7: Run the test script against your n8n instance**

```bash
chmod +x backend/test-api.sh
BASE_URL=https://your-n8n-instance.com/webhook bash backend/test-api.sh
```

Expected: each section prints a JSON response with no error fields.

- [ ] **Step 8: Commit**

```bash
git add backend/test-api.sh
git commit -m "feat: n8n completions, settings, cron workflows + API smoke tests"
```

---

## Task 5: Expo Project Bootstrap

**Files:**
- Create: `mobile/` (entire directory)

- [ ] **Step 1: Initialize Expo project**

```bash
cd /Users/svetabilokin/Documents/habit_tracker
npx create-expo-app mobile --template blank-typescript
cd mobile
```

- [ ] **Step 2: Install dependencies**

```bash
npx expo install react-native-svg react-native-reanimated expo-notifications
npm install @react-navigation/native @react-navigation/native-stack @react-navigation/bottom-tabs
npx expo install react-native-screens react-native-safe-area-context react-native-gesture-handler
npm install zustand
npm install react-native-draggable-flatlist
npx expo install @react-native-community/datetimepicker
npm install --save-dev jest-expo @testing-library/react-native @testing-library/jest-native @types/jest
```

- [ ] **Step 3: Configure babel.config.js for reanimated**

```javascript
// mobile/babel.config.js
module.exports = function(api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: ['react-native-reanimated/plugin'],
  };
};
```

- [ ] **Step 4: Configure tsconfig.json**

```json
{
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": true,
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"]
    }
  }
}
```

- [ ] **Step 5: Configure Jest in package.json**

Add to `mobile/package.json`:
```json
"jest": {
  "preset": "jest-expo",
  "setupFilesAfterFramework": ["@testing-library/jest-native/extend-expect"],
  "transformIgnorePatterns": [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg)"
  ]
}
```

- [ ] **Step 6: Create src/types.ts**

```typescript
// mobile/src/types.ts
export interface User {
  id: string;
  email: string;
  notificationsEnabled: boolean;
  notificationTime: string; // "HH:MM"
}

export interface Habit {
  id: string;
  name: string;
  type: 'binary' | 'quantified';
  unit?: string;
  goal?: number;
  color: string;
  ring_order: number;
}

export interface Completion {
  habit_id: string;
  date: string; // "YYYY-MM-DD"
  value: number;
}

// habitId -> dateStr -> value
export type CompletionMap = Record<string, Record<string, number>>;
```

- [ ] **Step 7: Set n8n base URL in app.json**

```json
{
  "expo": {
    "name": "HabitTracker",
    "slug": "habit-tracker",
    "version": "1.0.0",
    "extra": {
      "apiBaseUrl": "https://your-n8n-instance.com/webhook"
    },
    "plugins": [
      ["expo-notifications", { "icon": "./assets/icon.png" }]
    ]
  }
}
```

- [ ] **Step 8: Verify project starts**

```bash
npx expo start
```

Expected: Metro bundler starts, QR code displayed, no errors.

- [ ] **Step 9: Commit**

```bash
git add mobile/
git commit -m "feat: bootstrap Expo project with dependencies"
```

---

## Task 6: Utility Functions (TDD)

**Files:**
- Create: `mobile/src/utils/dateUtils.ts`
- Create: `mobile/src/utils/circleUtils.ts`
- Create: `mobile/__tests__/utils/dateUtils.test.ts`
- Create: `mobile/__tests__/utils/circleUtils.test.ts`

- [ ] **Step 1: Write dateUtils tests**

```typescript
// mobile/__tests__/utils/dateUtils.test.ts
import {
  daysInMonth,
  segmentAngle,
  dayIndex,
  startAngleForDay,
} from '../../src/utils/dateUtils';

describe('daysInMonth', () => {
  it('returns 31 for January', () => expect(daysInMonth(2026, 0)).toBe(31));
  it('returns 28 for February non-leap', () => expect(daysInMonth(2025, 1)).toBe(28));
  it('returns 29 for February leap year', () => expect(daysInMonth(2024, 1)).toBe(29));
  it('returns 30 for April', () => expect(daysInMonth(2026, 3)).toBe(30));
  it('returns 31 for May', () => expect(daysInMonth(2026, 4)).toBe(31));
});

describe('segmentAngle', () => {
  it('divides 360 by days in month', () => {
    expect(segmentAngle(2026, 4)).toBeCloseTo(360 / 31, 5); // May
    expect(segmentAngle(2026, 3)).toBeCloseTo(360 / 30, 5); // April
  });
});

describe('dayIndex', () => {
  it('returns 0 for the 1st', () => {
    expect(dayIndex(new Date('2026-05-01'))).toBe(0);
  });
  it('returns 27 for the 28th', () => {
    expect(dayIndex(new Date('2026-05-28'))).toBe(27);
  });
});

describe('startAngleForDay', () => {
  it('day 0 starts at -90 (12 o clock)', () => {
    expect(startAngleForDay(0, 2026, 4)).toBeCloseTo(-90, 5);
  });
  it('day 1 starts at -90 + segmentAngle', () => {
    const angle = segmentAngle(2026, 4);
    expect(startAngleForDay(1, 2026, 4)).toBeCloseTo(-90 + angle, 5);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd mobile && npx jest __tests__/utils/dateUtils.test.ts
```

Expected: FAIL — "Cannot find module '../../src/utils/dateUtils'"

- [ ] **Step 3: Implement dateUtils.ts**

```typescript
// mobile/src/utils/dateUtils.ts
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

export function segmentAngle(year: number, month: number): number {
  return 360 / daysInMonth(year, month);
}

export function dayIndex(date: Date): number {
  return date.getDate() - 1;
}

export function startAngleForDay(index: number, year: number, month: number): number {
  return -90 + index * segmentAngle(year, month);
}
```

- [ ] **Step 4: Run dateUtils tests to verify pass**

```bash
npx jest __tests__/utils/dateUtils.test.ts
```

Expected: PASS — 8 tests.

- [ ] **Step 5: Write circleUtils tests**

```typescript
// mobile/__tests__/utils/circleUtils.test.ts
import { polarToCartesian, arcPath } from '../../src/utils/circleUtils';

describe('polarToCartesian', () => {
  it('returns top of circle at -90 degrees', () => {
    const pt = polarToCartesian(100, 100, 50, -90);
    expect(pt.x).toBeCloseTo(100, 3);
    expect(pt.y).toBeCloseTo(50, 3);
  });
  it('returns right of circle at 0 degrees', () => {
    const pt = polarToCartesian(100, 100, 50, 0);
    expect(pt.x).toBeCloseTo(150, 3);
    expect(pt.y).toBeCloseTo(100, 3);
  });
});

describe('arcPath', () => {
  it('returns a string starting with M', () => {
    const path = arcPath(100, 100, 50, -90, 0);
    expect(path).toMatch(/^M /);
  });
  it('contains A command for arc', () => {
    const path = arcPath(100, 100, 50, -90, 0);
    expect(path).toContain(' A ');
  });
  it('uses large-arc flag 0 for < 180 degrees', () => {
    const path = arcPath(100, 100, 50, 0, 90);
    expect(path).toContain(' 0 1 ');
  });
  it('uses large-arc flag 1 for > 180 degrees', () => {
    const path = arcPath(100, 100, 50, 0, 270);
    expect(path).toContain(' 1 1 ');
  });
});
```

- [ ] **Step 6: Run to verify they fail**

```bash
npx jest __tests__/utils/circleUtils.test.ts
```

Expected: FAIL — "Cannot find module"

- [ ] **Step 7: Implement circleUtils.ts**

```typescript
// mobile/src/utils/circleUtils.ts
export function polarToCartesian(
  cx: number, cy: number, r: number, angleDeg: number
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

export function arcPath(
  cx: number, cy: number, r: number,
  startAngle: number, endAngle: number
): string {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = (endAngle - startAngle + 360) % 360 > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}
```

- [ ] **Step 8: Run all utils tests**

```bash
npx jest __tests__/utils/
```

Expected: PASS — 12 tests, 2 test suites.

- [ ] **Step 9: Commit**

```bash
git add mobile/src/utils/ mobile/__tests__/utils/
git commit -m "feat: date and circle utility functions with tests"
```

---

## Task 7: API Client & Zustand Store

**Files:**
- Create: `mobile/src/api/client.ts`
- Create: `mobile/src/api/auth.ts`
- Create: `mobile/src/api/habits.ts`
- Create: `mobile/src/api/completions.ts`
- Create: `mobile/src/store/useAppStore.ts`

- [ ] **Step 1: Create src/api/client.ts**

```typescript
// mobile/src/api/client.ts
import Constants from 'expo-constants';

const BASE_URL: string = Constants.expoConfig?.extra?.apiBaseUrl ?? '';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, ...rest } = options;
  const res = await fetch(`${BASE_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...rest.headers,
    },
  });
  const data = await res.json();
  if (!res.ok) throw new ApiError(res.status, data.message ?? 'Request failed');
  return data as T;
}
```

- [ ] **Step 2: Create src/api/auth.ts**

```typescript
// mobile/src/api/auth.ts
import { apiFetch } from './client';

export interface AuthResponse {
  token: string;
  userId: string;
}

export function register(email: string, password: string) {
  return apiFetch<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function login(email: string, password: string) {
  return apiFetch<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}
```

- [ ] **Step 3: Create src/api/habits.ts**

```typescript
// mobile/src/api/habits.ts
import { apiFetch } from './client';
import { Habit } from '../types';

export function getHabits(token: string) {
  return apiFetch<{ habits: Habit[] }>('/habits', { token });
}

export function createHabit(token: string, data: Omit<Habit, 'id'>) {
  return apiFetch<Habit>('/habits', { method: 'POST', token, body: JSON.stringify(data) });
}

export function updateHabit(token: string, id: string, data: Partial<Omit<Habit, 'id'>>) {
  return apiFetch<Habit>(`/habits/${id}`, { method: 'PUT', token, body: JSON.stringify(data) });
}

export function deleteHabit(token: string, id: string) {
  return apiFetch<{ deleted: boolean }>(`/habits/${id}`, { method: 'DELETE', token });
}
```

- [ ] **Step 4: Create src/api/completions.ts**

```typescript
// mobile/src/api/completions.ts
import { apiFetch } from './client';
import { Completion, CompletionMap } from '../types';

export interface LogPayload {
  habit_id: string;
  date: string;
  value: number;
}

export async function logCompletion(token: string, payload: LogPayload) {
  return apiFetch<Completion>('/completions', {
    method: 'POST', token, body: JSON.stringify(payload),
  });
}

export async function getMonthCompletions(
  token: string, year: number, month: number
): Promise<CompletionMap> {
  const start = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const end = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const { completions } = await apiFetch<{ completions: Completion[] }>(
    `/history?start=${start}&end=${end}`,
    { token }
  );
  const map: CompletionMap = {};
  for (const c of completions) {
    if (!map[c.habit_id]) map[c.habit_id] = {};
    map[c.habit_id][c.date] = c.value;
  }
  return map;
}
```

- [ ] **Step 5: Create src/store/useAppStore.ts**

```typescript
// mobile/src/store/useAppStore.ts
import { create } from 'zustand';
import { Habit, CompletionMap } from '../types';

interface AppState {
  token: string | null;
  userId: string | null;
  habits: Habit[];
  completions: CompletionMap; // current viewed month
  viewYear: number;
  viewMonth: number; // 0-indexed

  setAuth: (token: string, userId: string) => void;
  clearAuth: () => void;
  setHabits: (habits: Habit[]) => void;
  setCompletions: (map: CompletionMap) => void;
  upsertCompletion: (habitId: string, date: string, value: number) => void;
  setViewMonth: (year: number, month: number) => void;
}

const now = new Date();

export const useAppStore = create<AppState>((set) => ({
  token: null,
  userId: null,
  habits: [],
  completions: {},
  viewYear: now.getFullYear(),
  viewMonth: now.getMonth(),

  setAuth: (token, userId) => set({ token, userId }),
  clearAuth: () => set({ token: null, userId: null, habits: [], completions: {} }),
  setHabits: (habits) => set({ habits }),
  setCompletions: (completions) => set({ completions }),
  upsertCompletion: (habitId, date, value) =>
    set((state) => ({
      completions: {
        ...state.completions,
        [habitId]: { ...(state.completions[habitId] ?? {}), [date]: value },
      },
    })),
  setViewMonth: (viewYear, viewMonth) => set({ viewYear, viewMonth }),
}));
```

- [ ] **Step 6: Commit**

```bash
git add mobile/src/api/ mobile/src/store/ mobile/src/types.ts
git commit -m "feat: API client, typed API functions, Zustand store"
```

---

## Task 8: Navigation Setup

**Files:**
- Create: `mobile/src/navigation/AppNavigator.tsx`
- Modify: `mobile/App.tsx`

- [ ] **Step 1: Create AppNavigator.tsx**

```typescript
// mobile/src/navigation/AppNavigator.tsx
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAppStore } from '../store/useAppStore';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { HabitsScreen } from '../screens/HabitsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MainTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="History" component={HistoryScreen} />
      <Tab.Screen name="Habits" component={HabitsScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const token = useAppStore((s) => s.token);
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {token ? (
          <Stack.Screen name="Main" component={MainTabs} />
        ) : (
          <>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Register" component={RegisterScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
```

- [ ] **Step 2: Create placeholder screen files** (each is a minimal component; will be filled in later tasks)

```typescript
// mobile/src/screens/auth/LoginScreen.tsx
import React from 'react';
import { View, Text } from 'react-native';
export function LoginScreen() { return <View><Text>Login</Text></View>; }

// mobile/src/screens/auth/RegisterScreen.tsx
import React from 'react';
import { View, Text } from 'react-native';
export function RegisterScreen() { return <View><Text>Register</Text></View>; }

// mobile/src/screens/HomeScreen.tsx
import React from 'react';
import { View, Text } from 'react-native';
export function HomeScreen() { return <View><Text>Home</Text></View>; }

// mobile/src/screens/HistoryScreen.tsx
import React from 'react';
import { View, Text } from 'react-native';
export function HistoryScreen() { return <View><Text>History</Text></View>; }

// mobile/src/screens/HabitsScreen.tsx
import React from 'react';
import { View, Text } from 'react-native';
export function HabitsScreen() { return <View><Text>Habits</Text></View>; }

// mobile/src/screens/SettingsScreen.tsx
import React from 'react';
import { View, Text } from 'react-native';
export function SettingsScreen() { return <View><Text>Settings</Text></View>; }
```

- [ ] **Step 3: Update App.tsx**

```typescript
// mobile/App.tsx
import 'react-native-reanimated';
import 'react-native-gesture-handler';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AppNavigator } from './src/navigation/AppNavigator';

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppNavigator />
    </GestureHandlerRootView>
  );
}
```

- [ ] **Step 4: Verify app runs and shows Login screen**

```bash
npx expo start
```

Open on a device/simulator. Expected: "Login" text visible.

- [ ] **Step 5: Commit**

```bash
git add mobile/src/navigation/ mobile/src/screens/ mobile/App.tsx
git commit -m "feat: navigation structure with placeholder screens"
```

---

## Task 9: Auth Screens

**Files:**
- Modify: `mobile/src/screens/auth/LoginScreen.tsx`
- Modify: `mobile/src/screens/auth/RegisterScreen.tsx`

- [ ] **Step 1: Implement LoginScreen.tsx**

```typescript
// mobile/src/screens/auth/LoginScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { login } from '../../api/auth';
import { useAppStore } from '../../store/useAppStore';

type Props = { navigation: NativeStackNavigationProp<any> };

export function LoginScreen({ navigation }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const setAuth = useAppStore((s) => s.setAuth);

  async function handleLogin() {
    if (!email || !password) { Alert.alert('Enter email and password'); return; }
    setLoading(true);
    try {
      const { token, userId } = await login(email.trim().toLowerCase(), password);
      setAuth(token, userId);
    } catch (e: any) {
      Alert.alert('Login failed', e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Text style={s.title}>Habit Tracker</Text>
      <TextInput style={s.input} placeholder="Email" autoCapitalize="none"
        keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={s.input} placeholder="Password" secureTextEntry
        value={password} onChangeText={setPassword} />
      <TouchableOpacity style={s.btn} onPress={handleLogin} disabled={loading}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Log In</Text>}
      </TouchableOpacity>
      <TouchableOpacity onPress={() => navigation.navigate('Register')}>
        <Text style={s.link}>No account? Register</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 32, backgroundColor: '#0d0d0d' },
  title: { fontSize: 28, fontWeight: '700', color: '#fff', marginBottom: 32, textAlign: 'center' },
  input: { backgroundColor: '#1c1c1c', color: '#fff', borderRadius: 12, padding: 16,
    marginBottom: 16, fontSize: 16 },
  btn: { backgroundColor: '#6C63FF', borderRadius: 12, padding: 16, alignItems: 'center',
    marginBottom: 16 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  link: { color: '#6C63FF', textAlign: 'center', fontSize: 14 },
});
```

- [ ] **Step 2: Implement RegisterScreen.tsx**

```typescript
// mobile/src/screens/auth/RegisterScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { register } from '../../api/auth';
import { useAppStore } from '../../store/useAppStore';

type Props = { navigation: NativeStackNavigationProp<any> };

export function RegisterScreen({ navigation }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const setAuth = useAppStore((s) => s.setAuth);

  async function handleRegister() {
    if (!email || !password) { Alert.alert('Enter email and password'); return; }
    if (password.length < 8) { Alert.alert('Password must be at least 8 characters'); return; }
    setLoading(true);
    try {
      const { token, userId } = await register(email.trim().toLowerCase(), password);
      setAuth(token, userId);
    } catch (e: any) {
      Alert.alert('Registration failed', e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Text style={s.title}>Create Account</Text>
      <TextInput style={s.input} placeholder="Email" autoCapitalize="none"
        keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={s.input} placeholder="Password (8+ chars)" secureTextEntry
        value={password} onChangeText={setPassword} />
      <TouchableOpacity style={s.btn} onPress={handleRegister} disabled={loading}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Register</Text>}
      </TouchableOpacity>
      <TouchableOpacity onPress={() => navigation.goBack()}>
        <Text style={s.link}>Already have an account? Log in</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 32, backgroundColor: '#0d0d0d' },
  title: { fontSize: 28, fontWeight: '700', color: '#fff', marginBottom: 32, textAlign: 'center' },
  input: { backgroundColor: '#1c1c1c', color: '#fff', borderRadius: 12, padding: 16,
    marginBottom: 16, fontSize: 16 },
  btn: { backgroundColor: '#6C63FF', borderRadius: 12, padding: 16, alignItems: 'center',
    marginBottom: 16 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  link: { color: '#6C63FF', textAlign: 'center', fontSize: 14 },
});
```

- [ ] **Step 3: Test auth flow on device/simulator**

Open app → Register with a real email → verify redirected to main tabs → kill app → reopen (still on login) → login with same credentials → verify redirected to main tabs.

- [ ] **Step 4: Commit**

```bash
git add mobile/src/screens/auth/
git commit -m "feat: login and register screens"
```

---

## Task 10: Circle Visualization Components

**Files:**
- Create: `mobile/src/components/CircleChart/Segment.tsx`
- Create: `mobile/src/components/CircleChart/Ring.tsx`
- Create: `mobile/src/components/CircleChart/CircleChart.tsx`
- Create: `mobile/__tests__/components/Ring.test.tsx`

- [ ] **Step 1: Implement Segment.tsx**

```typescript
// mobile/src/components/CircleChart/Segment.tsx
import React from 'react';
import { Path } from 'react-native-svg';
import { arcPath } from '../../utils/circleUtils';

interface SegmentProps {
  cx: number;
  cy: number;
  r: number;
  startAngle: number;
  endAngle: number;
  color: string;
  opacity: number;
  strokeWidth: number;
  onPress?: () => void;
}

export function Segment({ cx, cy, r, startAngle, endAngle, color, opacity, strokeWidth, onPress }: SegmentProps) {
  const d = arcPath(cx, cy, r, startAngle, endAngle);
  return (
    <Path
      d={d}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeOpacity={opacity}
      fill="none"
      strokeLinecap="round"
      onPress={onPress}
    />
  );
}
```

- [ ] **Step 2: Write Ring tests**

```typescript
// mobile/__tests__/components/Ring.test.tsx
import React from 'react';
import { render } from '@testing-library/react-native';
import Svg from 'react-native-svg';
import { Ring } from '../../src/components/CircleChart/Ring';

const baseProps = {
  cx: 150, cy: 150, r: 80,
  color: '#FF6584',
  habitType: 'binary' as const,
  completions: {},
  year: 2026,
  month: 4, // May
  onTodayPress: jest.fn(),
};

describe('Ring', () => {
  it('renders 31 segments for May', () => {
    const { UNSAFE_getAllByType } = render(
      <Svg><Ring {...baseProps} /></Svg>
    );
    // Each segment is a Path; May has 31 days
    const { Path } = require('react-native-svg');
    const paths = UNSAFE_getAllByType(Path);
    expect(paths.length).toBe(31);
  });

  it('renders 28 segments for February non-leap', () => {
    const { UNSAFE_getAllByType } = render(
      <Svg><Ring {...baseProps} year={2025} month={1} /></Svg>
    );
    const { Path } = require('react-native-svg');
    expect(UNSAFE_getAllByType(Path).length).toBe(28);
  });
});
```

- [ ] **Step 3: Run Ring tests to verify they fail**

```bash
npx jest __tests__/components/Ring.test.tsx
```

Expected: FAIL — "Cannot find module"

- [ ] **Step 4: Implement Ring.tsx**

```typescript
// mobile/src/components/CircleChart/Ring.tsx
import React from 'react';
import { G } from 'react-native-svg';
import { Segment } from './Segment';
import { daysInMonth, startAngleForDay, segmentAngle } from '../../utils/dateUtils';
import { CompletionMap } from '../../types';

const GAP_DEGREES = 1.5;
const STROKE_WIDTH = 18;
const TODAY_EXTRA_WIDTH = 2;

interface RingProps {
  cx: number;
  cy: number;
  r: number;
  color: string;
  habitType: 'binary' | 'quantified';
  goal?: number;
  completions: Record<string, number>; // dateStr -> value for this habit
  year: number;
  month: number;
  onTodayPress: () => void;
}

export function Ring({ cx, cy, r, color, habitType, goal, completions, year, month, onTodayPress }: RingProps) {
  const now = new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth();
  const todayDay = now.getDate();
  const days = daysInMonth(year, month);
  const segAngle = segmentAngle(year, month);
  const isCurrentMonth = year === todayYear && month === todayMonth;

  return (
    <G>
      {Array.from({ length: days }, (_, i) => {
        const day = i + 1;
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const value = completions[dateStr] ?? 0;
        const startAngle = startAngleForDay(i, year, month);
        const endAngle = startAngle + segAngle - GAP_DEGREES;

        const isToday = isCurrentMonth && day === todayDay;
        const isFuture = isCurrentMonth && day > todayDay;

        let opacity: number;
        if (isFuture) {
          opacity = 0.08;
        } else if (habitType === 'binary') {
          opacity = value >= 1 ? 1.0 : 0.2;
        } else {
          const pct = goal && goal > 0 ? Math.min(value / goal, 1) : 0;
          opacity = pct > 0 ? Math.max(pct, 0.2) : 0.2;
        }

        return (
          <Segment
            key={day}
            cx={cx}
            cy={cy}
            r={r}
            startAngle={startAngle}
            endAngle={endAngle}
            color={color}
            opacity={opacity}
            strokeWidth={isToday ? STROKE_WIDTH + TODAY_EXTRA_WIDTH : STROKE_WIDTH}
            onPress={isToday ? onTodayPress : undefined}
          />
        );
      })}
    </G>
  );
}
```

- [ ] **Step 5: Run Ring tests to verify pass**

```bash
npx jest __tests__/components/Ring.test.tsx
```

Expected: PASS — 2 tests.

- [ ] **Step 6: Implement CircleChart.tsx**

```typescript
// mobile/src/components/CircleChart/CircleChart.tsx
import React from 'react';
import { View } from 'react-native';
import Svg from 'react-native-svg';
import { Ring } from './Ring';
import { Habit, CompletionMap } from '../../types';

const BASE_RADIUS = 60;
const RADIUS_STEP = 28;

interface CircleChartProps {
  habits: Habit[];
  completions: CompletionMap;
  year: number;
  month: number;
  onHabitTodayPress: (habitId: string) => void;
}

export function CircleChart({ habits, completions, year, month, onHabitTodayPress }: CircleChartProps) {
  const sorted = [...habits].sort((a, b) => a.ring_order - b.ring_order);
  const maxRadius = BASE_RADIUS + RADIUS_STEP * Math.max(sorted.length - 1, 0) + 30;
  const size = maxRadius * 2 + 40;
  const cx = size / 2;
  const cy = size / 2;

  return (
    <View>
      <Svg width={size} height={size}>
        {sorted.map((habit, idx) => (
          <Ring
            key={habit.id}
            cx={cx}
            cy={cy}
            r={BASE_RADIUS + idx * RADIUS_STEP}
            color={habit.color}
            habitType={habit.type}
            goal={habit.goal}
            completions={completions[habit.id] ?? {}}
            year={year}
            month={month}
            onTodayPress={() => onHabitTodayPress(habit.id)}
          />
        ))}
      </Svg>
    </View>
  );
}
```

- [ ] **Step 7: Run all tests**

```bash
npx jest
```

Expected: PASS — all test suites.

- [ ] **Step 8: Commit**

```bash
git add mobile/src/components/CircleChart/ mobile/__tests__/components/
git commit -m "feat: Segment, Ring, CircleChart SVG components with tests"
```

---

## Task 11: HabitLegend & LogValueSheet

**Files:**
- Create: `mobile/src/components/HabitLegend.tsx`
- Create: `mobile/src/components/LogValueSheet.tsx`

- [ ] **Step 1: Implement HabitLegend.tsx**

```typescript
// mobile/src/components/HabitLegend.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Habit } from '../types';

interface Props {
  habits: Habit[];
  completions: Record<string, number>; // habitId -> today's value
}

export function HabitLegend({ habits, completions }: Props) {
  return (
    <View style={s.container}>
      {habits.map((h) => {
        const value = completions[h.id] ?? 0;
        const done = h.type === 'binary' ? value >= 1 : h.goal ? value >= h.goal : false;
        const label = h.type === 'binary'
          ? (done ? 'Done' : 'Pending')
          : `${value}${h.unit ? ` ${h.unit}` : ''}${h.goal ? ` / ${h.goal}` : ''}`;
        return (
          <View key={h.id} style={s.row}>
            <View style={[s.dot, { backgroundColor: h.color }]} />
            <Text style={s.name}>{h.name}</Text>
            <Text style={[s.status, done && s.done]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  container: { paddingHorizontal: 24, paddingTop: 16 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  dot: { width: 12, height: 12, borderRadius: 6, marginRight: 10 },
  name: { color: '#fff', fontSize: 14, flex: 1 },
  status: { color: '#888', fontSize: 13 },
  done: { color: '#4ade80' },
});
```

- [ ] **Step 2: Implement LogValueSheet.tsx**

```typescript
// mobile/src/components/LogValueSheet.tsx
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, Modal, KeyboardAvoidingView, Platform
} from 'react-native';
import { Habit } from '../types';

interface Props {
  habit: Habit | null;
  currentValue: number;
  onConfirm: (value: number) => void;
  onClose: () => void;
}

export function LogValueSheet({ habit, currentValue, onConfirm, onClose }: Props) {
  const [input, setInput] = useState(String(currentValue || ''));

  if (!habit) return null;

  function handleConfirm() {
    const val = parseFloat(input);
    if (isNaN(val) || val < 0) return;
    onConfirm(val);
    onClose();
  }

  return (
    <Modal transparent animationType="slide" visible={!!habit} onRequestClose={onClose}>
      <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheet}>
        <Text style={s.title}>{habit.name}</Text>
        <View style={s.row}>
          <TextInput
            style={s.input}
            value={input}
            onChangeText={setInput}
            keyboardType="decimal-pad"
            autoFocus
            placeholder="0"
            placeholderTextColor="#555"
          />
          {habit.unit && <Text style={s.unit}>{habit.unit}</Text>}
        </View>
        {habit.goal && (
          <Text style={s.goal}>Goal: {habit.goal} {habit.unit ?? ''}</Text>
        )}
        <TouchableOpacity style={s.btn} onPress={handleConfirm}>
          <Text style={s.btnText}>Log</Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: '#1c1c1c', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 32, paddingBottom: 48 },
  title: { color: '#fff', fontSize: 20, fontWeight: '700', marginBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  input: { flex: 1, backgroundColor: '#2a2a2a', color: '#fff', borderRadius: 12,
    padding: 16, fontSize: 24, marginRight: 12 },
  unit: { color: '#aaa', fontSize: 18 },
  goal: { color: '#888', fontSize: 14, marginBottom: 20 },
  btn: { backgroundColor: '#6C63FF', borderRadius: 12, padding: 16, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
```

- [ ] **Step 3: Commit**

```bash
git add mobile/src/components/HabitLegend.tsx mobile/src/components/LogValueSheet.tsx
git commit -m "feat: HabitLegend and LogValueSheet components"
```

---

## Task 12: Home Screen

**Files:**
- Modify: `mobile/src/screens/HomeScreen.tsx`

- [ ] **Step 1: Implement HomeScreen.tsx**

```typescript
// mobile/src/screens/HomeScreen.tsx
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  TouchableOpacity, ActivityIndicator
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { getHabits } from '../api/habits';
import { logCompletion, getMonthCompletions } from '../api/completions';
import { CircleChart } from '../components/CircleChart/CircleChart';
import { HabitLegend } from '../components/HabitLegend';
import { LogValueSheet } from '../components/LogValueSheet';
import { Habit } from '../types';

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { token, habits, completions, viewYear, viewMonth, setHabits, setCompletions, upsertCompletion } = useAppStore();
  const [loading, setLoading] = useState(true);
  const [activeHabit, setActiveHabit] = useState<Habit | null>(null);
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;

  const todayCompletions: Record<string, number> = {};
  for (const h of habits) {
    todayCompletions[h.id] = completions[h.id]?.[todayStr] ?? 0;
  }

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [{ habits: fetchedHabits }, fetchedCompletions] = await Promise.all([
        getHabits(token),
        getMonthCompletions(token, viewYear, viewMonth),
      ]);
      setHabits(fetchedHabits);
      setCompletions(fetchedCompletions);
    } finally {
      setLoading(false);
    }
  }, [token, viewYear, viewMonth]);

  useEffect(() => { loadData(); }, [loadData]);

  async function handleHabitPress(habitId: string) {
    const habit = habits.find(h => h.id === habitId);
    if (!habit) return;
    if (habit.type === 'binary') {
      const currentVal = todayCompletions[habitId] ?? 0;
      const newVal = currentVal >= 1 ? 0 : 1;
      upsertCompletion(habitId, todayStr, newVal);
      await logCompletion(token!, { habit_id: habitId, date: todayStr, value: newVal });
    } else {
      setActiveHabit(habit);
    }
  }

  async function handleQuantifiedLog(value: number) {
    if (!activeHabit || !token) return;
    upsertCompletion(activeHabit.id, todayStr, value);
    await logCompletion(token, { habit_id: activeHabit.id, date: todayStr, value });
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <Text style={s.header}>
        {MONTH_NAMES[viewMonth]} {viewYear}
        {'  '}<Text style={s.today}>· {today.getDate()} ·</Text>
      </Text>
      {loading ? (
        <ActivityIndicator style={{ flex: 1 }} color="#6C63FF" size="large" />
      ) : (
        <ScrollView contentContainerStyle={s.scroll}>
          <View style={s.chartWrap}>
            <CircleChart
              habits={habits}
              completions={completions}
              year={viewYear}
              month={viewMonth}
              onHabitTodayPress={handleHabitPress}
            />
          </View>
          <HabitLegend habits={habits} completions={todayCompletions} />
        </ScrollView>
      )}
      <LogValueSheet
        habit={activeHabit}
        currentValue={activeHabit ? (todayCompletions[activeHabit.id] ?? 0) : 0}
        onConfirm={handleQuantifiedLog}
        onClose={() => setActiveHabit(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d' },
  header: { color: '#fff', fontSize: 18, fontWeight: '600', textAlign: 'center', paddingVertical: 16 },
  today: { color: '#6C63FF' },
  scroll: { alignItems: 'center', paddingBottom: 32 },
  chartWrap: { marginVertical: 16 },
});
```

- [ ] **Step 2: Test on device**

Open app, log in. Home screen should show the circle chart for the current month. Tap today's ring → binary toggles, quantified opens the sheet.

- [ ] **Step 3: Commit**

```bash
git add mobile/src/screens/HomeScreen.tsx
git commit -m "feat: home screen with circle chart and tap-to-log"
```

---

## Task 13: Habits Management Screen

**Files:**
- Modify: `mobile/src/screens/HabitsScreen.tsx`

- [ ] **Step 1: Implement HabitsScreen.tsx**

```typescript
// mobile/src/screens/HabitsScreen.tsx
import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, StyleSheet,
  Alert, Modal, ScrollView, Switch
} from 'react-native';
import DraggableFlatList, { RenderItemParams } from 'react-native-draggable-flatlist';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { createHabit, updateHabit, deleteHabit, getHabits } from '../api/habits';
import { Habit } from '../types';

const COLORS = ['#6C63FF','#FF6584','#43BCCD','#F9C74F','#90BE6D','#F8961E','#277DA1'];

function HabitForm({ initial, onSave, onCancel }: {
  initial?: Partial<Habit>;
  onSave: (data: Omit<Habit, 'id'>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [isQuantified, setIsQuantified] = useState(initial?.type === 'quantified');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [goal, setGoal] = useState(String(initial?.goal ?? ''));
  const [color, setColor] = useState(initial?.color ?? COLORS[0]);

  function handleSave() {
    if (!name.trim()) { Alert.alert('Name required'); return; }
    onSave({
      name: name.trim(),
      type: isQuantified ? 'quantified' : 'binary',
      unit: isQuantified ? unit.trim() || undefined : undefined,
      goal: isQuantified && goal ? parseFloat(goal) : undefined,
      color,
      ring_order: initial?.ring_order ?? 1,
    });
  }

  return (
    <ScrollView style={f.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={f.label}>Name</Text>
      <TextInput style={f.input} value={name} onChangeText={setName} placeholder="Habit name"
        placeholderTextColor="#555" />
      <View style={f.row}>
        <Text style={f.label}>Quantified</Text>
        <Switch value={isQuantified} onValueChange={setIsQuantified} trackColor={{ true: '#6C63FF' }} />
      </View>
      {isQuantified && <>
        <Text style={f.label}>Unit (optional)</Text>
        <TextInput style={f.input} value={unit} onChangeText={setUnit} placeholder="e.g. glasses, km"
          placeholderTextColor="#555" />
        <Text style={f.label}>Daily Goal (optional)</Text>
        <TextInput style={f.input} value={goal} onChangeText={setGoal}
          keyboardType="decimal-pad" placeholder="e.g. 8" placeholderTextColor="#555" />
      </>}
      <Text style={f.label}>Color</Text>
      <View style={f.colors}>
        {COLORS.map(c => (
          <TouchableOpacity key={c} style={[f.swatch, { backgroundColor: c },
            color === c && f.swatchSelected]} onPress={() => setColor(c)} />
        ))}
      </View>
      <TouchableOpacity style={f.btn} onPress={handleSave}>
        <Text style={f.btnText}>Save</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onCancel}><Text style={f.cancel}>Cancel</Text></TouchableOpacity>
    </ScrollView>
  );
}

export function HabitsScreen() {
  const insets = useSafeAreaInsets();
  const { token, habits, setHabits } = useAppStore();
  const [showForm, setShowForm] = useState(false);
  const [editHabit, setEditHabit] = useState<Habit | null>(null);

  async function refreshHabits() {
    if (!token) return;
    const { habits: h } = await getHabits(token);
    setHabits(h);
  }

  async function handleCreate(data: Omit<Habit, 'id'>) {
    if (!token) return;
    const newOrder = habits.length + 1;
    await createHabit(token, { ...data, ring_order: newOrder });
    setShowForm(false);
    await refreshHabits();
  }

  async function handleUpdate(data: Omit<Habit, 'id'>) {
    if (!token || !editHabit) return;
    await updateHabit(token, editHabit.id, data);
    setEditHabit(null);
    await refreshHabits();
  }

  async function handleDelete(id: string) {
    Alert.alert('Delete habit?', 'This removes all its completions too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        if (!token) return;
        await deleteHabit(token, id);
        await refreshHabits();
      }},
    ]);
  }

  async function handleReorder(data: Habit[]) {
    if (!token) return;
    setHabits(data);
    await Promise.all(data.map((h, idx) =>
      updateHabit(token, h.id, { ring_order: idx + 1 })
    ));
  }

  function renderItem({ item, drag, isActive }: RenderItemParams<Habit>) {
    return (
      <View style={[i.row, isActive && { opacity: 0.7 }]}>
        <View style={[i.dot, { backgroundColor: item.color }]} />
        <View style={{ flex: 1 }}>
          <Text style={i.name}>{item.name}</Text>
          <Text style={i.sub}>{item.type}{item.unit ? ` · ${item.unit}` : ''}{item.goal ? ` · ${item.goal}` : ''}</Text>
        </View>
        <TouchableOpacity onPress={() => setEditHabit(item)} style={i.action}>
          <Text style={i.actionText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => handleDelete(item.id)} style={i.action}>
          <Text style={[i.actionText, { color: '#f87171' }]}>Del</Text>
        </TouchableOpacity>
        <TouchableOpacity onLongPress={drag} style={i.handle}>
          <Text style={i.handleText}>⋮⋮</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <Text style={s.title}>Habits</Text>
        <TouchableOpacity onPress={() => setShowForm(true)} style={s.addBtn}>
          <Text style={s.addText}>+ Add</Text>
        </TouchableOpacity>
      </View>
      <DraggableFlatList
        data={habits}
        keyExtractor={h => h.id}
        renderItem={renderItem}
        onDragEnd={({ data }) => handleReorder(data)}
      />
      <Modal visible={showForm || !!editHabit} animationType="slide">
        <View style={{ flex: 1, backgroundColor: '#0d0d0d', paddingTop: insets.top }}>
          <HabitForm
            initial={editHabit ?? undefined}
            onSave={editHabit ? handleUpdate : handleCreate}
            onCancel={() => { setShowForm(false); setEditHabit(null); }}
          />
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 16 },
  title: { color: '#fff', fontSize: 22, fontWeight: '700' },
  addBtn: { backgroundColor: '#6C63FF', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8 },
  addText: { color: '#fff', fontWeight: '600' },
});
const i = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', padding: 16,
    borderBottomWidth: 1, borderBottomColor: '#1c1c1c' },
  dot: { width: 14, height: 14, borderRadius: 7, marginRight: 12 },
  name: { color: '#fff', fontSize: 15, fontWeight: '500' },
  sub: { color: '#888', fontSize: 12, marginTop: 2 },
  action: { paddingHorizontal: 10 },
  actionText: { color: '#6C63FF', fontSize: 13 },
  handle: { paddingLeft: 8 },
  handleText: { color: '#555', fontSize: 18 },
});
const f = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d', padding: 24 },
  label: { color: '#aaa', fontSize: 13, marginBottom: 6, marginTop: 16 },
  input: { backgroundColor: '#1c1c1c', color: '#fff', borderRadius: 12,
    padding: 14, fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 },
  colors: { flexDirection: 'row', gap: 12, marginTop: 8, flexWrap: 'wrap' },
  swatch: { width: 36, height: 36, borderRadius: 18 },
  swatchSelected: { borderWidth: 3, borderColor: '#fff' },
  btn: { backgroundColor: '#6C63FF', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 32 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  cancel: { color: '#888', textAlign: 'center', marginTop: 16 },
});
```

- [ ] **Step 2: Test on device**

Add a binary habit and a quantified habit. Verify they appear as rings on the Home screen. Drag to reorder, verify ring order changes on Home.

- [ ] **Step 3: Commit**

```bash
git add mobile/src/screens/HabitsScreen.tsx
git commit -m "feat: habits management screen with add/edit/delete/reorder"
```

---

## Task 14: History Screen

**Files:**
- Modify: `mobile/src/screens/HistoryScreen.tsx`

- [ ] **Step 1: Implement HistoryScreen.tsx**

```typescript
// mobile/src/screens/HistoryScreen.tsx
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ActivityIndicator,
  TouchableOpacity, Dimensions
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { getMonthCompletions } from '../api/completions';
import { CircleChart } from '../components/CircleChart/CircleChart';
import { CompletionMap } from '../types';

const MONTH_NAMES = ['January','February','March','April','May','June',
  'July','August','September','October','November','December'];

export function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const { token, habits } = useAppStore();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() - 1 < 0 ? 11 : now.getMonth() - 1);
  const [adjYear, setAdjYear] = useState(now.getMonth() - 1 < 0 ? now.getFullYear() - 1 : now.getFullYear());
  const [completions, setCompletions] = useState<CompletionMap>({});
  const [loading, setLoading] = useState(true);

  const loadMonth = useCallback(async (y: number, m: number) => {
    if (!token) return;
    setLoading(true);
    const map = await getMonthCompletions(token, y, m);
    setCompletions(map);
    setLoading(false);
  }, [token]);

  useEffect(() => { loadMonth(adjYear, month); }, [adjYear, month, loadMonth]);

  function prevMonth() {
    if (month === 0) { setMonth(11); setAdjYear(y => y - 1); }
    else setMonth(m => m - 1);
  }

  function nextMonth() {
    const isCurrentMonth = adjYear === now.getFullYear() && month === now.getMonth();
    if (isCurrentMonth) return; // can't navigate forward past current month
    if (month === 11) { setMonth(0); setAdjYear(y => y + 1); }
    else setMonth(m => m + 1);
  }

  const isCurrent = adjYear === now.getFullYear() && month === now.getMonth();

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.nav}>
        <TouchableOpacity onPress={prevMonth} style={s.navBtn}>
          <Text style={s.navText}>‹</Text>
        </TouchableOpacity>
        <Text style={s.monthLabel}>{MONTH_NAMES[month]} {adjYear}</Text>
        <TouchableOpacity onPress={nextMonth} style={s.navBtn} disabled={isCurrent}>
          <Text style={[s.navText, isCurrent && { color: '#333' }]}>›</Text>
        </TouchableOpacity>
      </View>
      {loading ? (
        <ActivityIndicator style={{ flex: 1 }} color="#6C63FF" size="large" />
      ) : (
        <View style={s.chartWrap}>
          <CircleChart
            habits={habits}
            completions={completions}
            year={adjYear}
            month={month}
            onHabitTodayPress={() => {}} // read-only
          />
          <Text style={s.hint}>Past months — read only</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d', alignItems: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 24 },
  navBtn: { padding: 12 },
  navText: { color: '#fff', fontSize: 28, fontWeight: '300' },
  monthLabel: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '600', textAlign: 'center' },
  chartWrap: { alignItems: 'center', marginTop: 8 },
  hint: { color: '#555', fontSize: 12, marginTop: 16 },
});
```

- [ ] **Step 2: Test on device**

Open History tab. Should show previous month's circle read-only. Tap `‹` to go back further months. Circle updates per month.

- [ ] **Step 3: Commit**

```bash
git add mobile/src/screens/HistoryScreen.tsx
git commit -m "feat: history screen with past month circle views"
```

---

## Task 15: Settings Screen & Push Notifications

**Files:**
- Modify: `mobile/src/screens/SettingsScreen.tsx`

- [ ] **Step 1: Implement SettingsScreen.tsx**

```typescript
// mobile/src/screens/SettingsScreen.tsx
import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Switch, TouchableOpacity, Alert, Platform
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Notifications from 'expo-notifications';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { apiFetch } from '../api/client';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

async function registerForPushNotifications(): Promise<string | null> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return null;
  const token = (await Notifications.getExpoPushTokenAsync()).data;
  return token;
}

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { token, userId, clearAuth } = useAppStore();
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notificationTime, setNotificationTime] = useState(new Date());
  const [showPicker, setShowPicker] = useState(false);

  useEffect(() => {
    registerForPushNotifications().then(pushToken => {
      if (pushToken && token) {
        apiFetch('/settings', {
          method: 'PUT', token,
          body: JSON.stringify({ push_token: pushToken }),
        }).catch(() => {});
      }
    });
  }, [token]);

  async function saveSettings(enabled: boolean, time: Date) {
    if (!token) return;
    const hh = String(time.getHours()).padStart(2, '0');
    const mm = String(time.getMinutes()).padStart(2, '0');
    await apiFetch('/settings', {
      method: 'PUT', token,
      body: JSON.stringify({ notifications_enabled: enabled, notification_time: `${hh}:${mm}` }),
    });
  }

  function handleToggle(val: boolean) {
    setNotificationsEnabled(val);
    saveSettings(val, notificationTime);
  }

  function handleTimeChange(_: any, date?: Date) {
    setShowPicker(Platform.OS === 'ios');
    if (date) {
      setNotificationTime(date);
      saveSettings(notificationsEnabled, date);
    }
  }

  function handleLogout() {
    Alert.alert('Log out?', '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: clearAuth },
    ]);
  }

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <Text style={s.title}>Settings</Text>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Notifications</Text>
        <View style={s.row}>
          <Text style={s.label}>Daily reminder</Text>
          <Switch value={notificationsEnabled} onValueChange={handleToggle}
            trackColor={{ true: '#6C63FF' }} />
        </View>
        {notificationsEnabled && (
          <TouchableOpacity style={s.row} onPress={() => setShowPicker(true)}>
            <Text style={s.label}>Reminder time</Text>
            <Text style={s.value}>
              {String(notificationTime.getHours()).padStart(2, '0')}:
              {String(notificationTime.getMinutes()).padStart(2, '0')}
            </Text>
          </TouchableOpacity>
        )}
        {showPicker && (
          <DateTimePicker
            value={notificationTime}
            mode="time"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={handleTimeChange}
          />
        )}
      </View>

      <View style={s.section}>
        <Text style={s.sectionTitle}>Account</Text>
        <TouchableOpacity style={[s.row, s.logout]} onPress={handleLogout}>
          <Text style={s.logoutText}>Log out</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d0d', padding: 24 },
  title: { color: '#fff', fontSize: 22, fontWeight: '700', marginBottom: 32 },
  section: { marginBottom: 32 },
  sectionTitle: { color: '#888', fontSize: 12, fontWeight: '600', textTransform: 'uppercase',
    letterSpacing: 1, marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#1c1c1c' },
  label: { color: '#fff', fontSize: 15 },
  value: { color: '#6C63FF', fontSize: 15 },
  logout: { borderBottomWidth: 0 },
  logoutText: { color: '#f87171', fontSize: 15 },
});
```

- [ ] **Step 2: Test on device**

Open Settings. Toggle notifications. Change time. Open n8n, check that the `users` table has the updated `push_token`, `notifications_enabled`, and `notification_time`.

- [ ] **Step 3: Run full test suite**

```bash
cd mobile && npx jest
```

Expected: PASS — all tests.

- [ ] **Step 4: Commit**

```bash
git add mobile/src/screens/SettingsScreen.tsx
git commit -m "feat: settings screen with push notifications and logout"
```

---

## Task 16: Final Integration Check

- [ ] **Step 1: Full user journey test**

On a physical device (required for real push notifications):
1. Register new account
2. Add 3 habits: one binary, two quantified with units and goals, each a different color
3. Return to Home — verify 3 concentric rings show for current month
4. Tap each ring today — binary toggles, quantified opens sheet
5. Enter values; verify rings fill proportionally
6. Navigate to History — previous month shows empty rings (expected if new account)
7. Navigate to Habits — reorder by drag; verify ring order changes on Home
8. Navigate to Settings — toggle notification, set a time 2 minutes from now; wait for push notification to arrive

- [ ] **Step 2: Fix any issues found during integration testing**

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "feat: complete circular habit tracker v1"
```

---

## Out of Scope Reminders (v1)

The following are explicitly deferred to future plans:
- Custom habit frequencies (non-daily)
- Offline-first / local caching with sync
- Token persistence across app restarts (currently clears on restart — add `expo-secure-store` to persist token)
- Social features
- Apple/Google SSO
- Home screen widgets
