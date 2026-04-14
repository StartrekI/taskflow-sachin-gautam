CREATE TABLE notifications (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT        NOT NULL,
  title         TEXT        NOT NULL,
  body          TEXT,
  data          JSONB       NOT NULL DEFAULT '{}'::jsonb,
  read_at       TIMESTAMPTZ,
  snoozed_until TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX notifications_user_created_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_user_unread_idx  ON notifications (user_id) WHERE read_at IS NULL;
CREATE UNIQUE INDEX notifications_unique_due_today_idx
  ON notifications (user_id, type, (data->>'task_id'), (data->>'for_date'))
  WHERE type = 'task.due_today';
