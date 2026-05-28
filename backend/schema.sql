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
