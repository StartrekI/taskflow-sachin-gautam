-- Deduplicate any pre-existing case-variant emails by keeping the earliest row
WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY lower(email) ORDER BY created_at) AS rn
  FROM users
)
DELETE FROM users WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

-- Normalize existing emails to lowercase
UPDATE users SET email = lower(email) WHERE email <> lower(email);

-- Replace the case-sensitive UNIQUE constraint with a case-insensitive unique index
ALTER TABLE users DROP CONSTRAINT users_email_key;
DROP INDEX IF EXISTS users_email_idx;
CREATE UNIQUE INDEX users_email_lower_unique ON users (lower(email));
