DROP INDEX IF EXISTS users_email_lower_unique;
ALTER TABLE users ADD CONSTRAINT users_email_key UNIQUE (email);
CREATE INDEX users_email_idx ON users (lower(email));
