# TaskFlow

A task manager built for the engineering take-home. Projects, kanban, real-time updates, comments, notifications, calendar, and a Today view.

---

## 1. Overview

You log in, create projects, add tasks, and drag them across `to do · in progress · done`. Changes are live — if someone else is in the same project, they see your edits without refreshing. There's a comments thread per task with @mentions, a notifications bell, a Today dashboard that buckets your work by urgency, a month + timeline calendar, and a ⌘K command palette for jumping around fast.

### Tech stack

| Layer | Choice |
|---|---|
| Backend | Node 20 + TypeScript, Express 4 |
| Database | PostgreSQL 16, raw SQL via `pg` (no ORM) |
| Validation | Zod |
| Auth | JWT (24h) + bcrypt cost 12 |
| Real-time | Server-Sent Events |
| Logging | pino (structured JSON) |
| Frontend | React 18 + Vite + TypeScript |
| Routing | React Router |
| Styling | Tailwind + hand-built components (no UI library) |
| DnD / animation / icons | `@dnd-kit/core` · framer-motion · lucide-react |
| Infra | Docker Compose, multi-stage Dockerfiles, nginx for the static frontend |

> Spec preferred Go. I went with Node because I could ship more in the time budget. The spec allows this under "use a language you know well."

### Repo layout

```
taskflow/
├── backend/
│   ├── migrations/        001_init … 004_task_comments (up + down each)
│   ├── src/
│   │   ├── routes/        auth, users, projects, tasks, me, comments
│   │   ├── middleware/    auth, errors
│   │   ├── lib/           access helpers
│   │   ├── config.ts · db.ts · events.ts · notifications.ts · constants.ts
│   │   └── migrate.ts · seed.ts · index.ts · logger.ts
│   ├── tests/             node:test integration suite
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── pages/         Login, Register, Projects, ProjectDetail, Today, Calendar
│   │   ├── components/    hand-built (~25 files)
│   │   ├── hooks/         useApi, useProjectEvents, useUserEvents
│   │   ├── contexts/      AuthContext, ThemeContext
│   │   └── utils/         avatars, time
│   └── Dockerfile         (vite build → nginx)
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 2. Architecture Decisions

| Decision | Why | Tradeoff |
|---|---|---|
| Monorepo, two Dockerfiles | `backend/` and `frontend/` are independent npm projects. Compose is the only thing tying them. | A bit more orchestration than a single codebase. |
| Raw SQL, no ORM | Every query is grep-able and parameterised. No hidden joins, no N+1 surprises. | More typing, no auto-generated types from the schema. |
| Small custom migration runner | `backend/src/migrate.ts` reads `*.up.sql` in order, applies pending ones in a transaction, records versions in `schema_migrations`. Runs on API boot. | Less featureful than `node-pg-migrate`. Fine at four migrations. |
| JWT in localStorage | Simpler than HttpOnly cookies + CSRF. `EventSource` can't send headers anyway, so SSE auth stays clean. | XSS exposure. Would move to cookies before shipping to real users. |
| SSE, not WebSockets | Browser has native `EventSource`, no client library. Read-only fan-out fits the model. | One-way. Wouldn't fan out across API replicas without a message bus. |
| In-process event bus | Node `EventEmitter` with `project:<id>` and `user:<id>` channels. Zero infra. | Breaks silently if the API runs on more than one process. Swapping in Redis pub/sub is a one-file change. |
| Reference-counted presence | If you open the same project in two tabs, closing one shouldn't make you vanish from the Live badge. Per-project `Map<userId, {name, count}>` — connect increments, disconnect decrements. | Slightly more state than a set. |
| Due-today sweeper | `setInterval` every 10 minutes inside the API. Unique partial index keeps it idempotent across restarts. | Depends on the API being up. Would move to a real scheduler in prod. |
| Context + local state, no Redux | Auth and theme in contexts. Everything else is component state + a small `useApi`. | Some prop drilling, no time-travel debugging. |
| URL-driven filters | Projects page mirrors every filter into `useSearchParams` + localStorage. Shareable links like `/?sort=nearest_deadline&mine=1`. | `?member=` is excluded from persistence on purpose — it's a transient jump from ⌘K, not a saved preference. |

### What I skipped on purpose

| Cut | Reason |
|---|---|
| Refresh tokens | The login just gives you a JWT that works for 24 hours. In a real app you'd have a short token plus a refresh token, but that's extra plumbing and not needed here. |
| Workspaces / multi-tenancy | Every user lives in the same shared pool. Splitting people into separate workspaces would mean adding a workspace id to every table and checking it on every query. That's a lot of work with no real demo value. |
| Rate limiting on `/auth/*` and comment posts | No one's going to try to brute-force a demo. In production you'd add one line of `express-rate-limit` and be done. |
| Pagination on comments and notifications | Comments and notifications just return a fixed number of items (the limits live in `constants.ts`). It's only a problem if a project has hundreds of them. |
| Full-text search | The search just does a basic `ILIKE` lookup on task titles and descriptions. No fancy Postgres search indexes. Easy to upgrade later when the data grows. |
| File attachments | No file uploads. That would need S3 or similar, plus an upload route. Felt like a distraction from the main scope. |

---

## 3. Running Locally

You need Docker. Nothing else.

```bash
git clone <your-repo-url>
cd taskflow
cp .env.example .env
docker compose up --build
```

First build takes around 90 seconds. After that it's instant.

> The compose file has sensible defaults for everything including `JWT_SECRET`, so technically you can skip the `.env` copy on first run. But copying it is cleaner and lets you change Postgres creds or ports.

### Where things are served

| Service | URL |
|---|---|
| Web (React via nginx) | http://localhost:3000 |
| API (Express) | http://localhost:4000 |
| API health | http://localhost:4000/health |
| Postgres | `localhost:5432` (user `taskflow`, db `taskflow`) |

### What happens on boot

1. API waits for the Postgres healthcheck.
2. Runs every pending migration in `backend/migrations/`.
3. Seeds demo data, but only if the `users` table is empty.


## 4. Running Migrations

Migrations run automatically when the API starts. You don't have to do anything.

The runner at `backend/src/migrate.ts` reads `backend/migrations/*.up.sql` in lexical order, applies pending ones in a transaction, and records the version in a `schema_migrations` table.

### Current migration set

| Version | Purpose |
|---|---|
| `001_init` | users / projects / tasks, enums, indexes, FK cascades |
| `002_email_case_insensitive` | lowercased index + login normalisation |
| `003_notifications` | notifications table + dedupe constraint for due-today |
| `004_task_comments` | comments table with mentions array + soft-delete |

### If you need manual control

| What | How |
|---|---|
| Full reset | `docker compose down -v && docker compose up --build` |
| Roll back the last migration | `docker compose exec db psql -U taskflow -d taskflow -c "$(cat backend/migrations/004_task_comments.down.sql)"` then delete the row from `schema_migrations` |
| Disable auto-seed on boot | Set `SEED_ON_START=false` in `.env` |

---

## 5. Test Credentials

```
Email:    test@example.com
Password: password123
```

The seed creates a populated workspace so reviewers see every feature on first login — not a blank app.

### Seed contents

| Entity | Count |
|---|---|
| Users | 10 (Test User + 9 teammates) |
| Projects | 5 (2 owned by Test User, 3 where they're a collaborator) |
| Tasks | ~80 across all statuses, priorities, and due-date buckets |
| Comments | threaded, with @mentions |

All seeded users share `password123` so you can sign in as anyone. The seed only fires when the `users` table is empty, so registering through the UI won't collide with it.

Other users you can log in as: Aarav Sharma, Priya Iyer, Rohan Patel, Ananya Reddy, Vikram Mehta, Kavya Nair, Arjun Kapoor, Neha Bhat, Siddharth Rao. Email pattern is `firstname@example.com`.

---

## 6. API Reference

Base URL: `http://localhost:4000`. Non-auth endpoints need `Authorization: Bearer <jwt>`, or `?token=<jwt>` on SSE routes where `EventSource` can't set a header.

### Error shapes

| Code | Body |
|---|---|
| 400 | `{ "error": "validation failed", "fields": { "email": "..." } }` |
| 401 | `{ "error": "unauthorized" }` |
| 403 | `{ "error": "forbidden" }` |
| 404 | `{ "error": "not found" }` |

### Auth

| Method | Path | Body / Response |
|---|---|---|
| POST | `/auth/register` | `{ name, email, password }` → `201 { token, user }` |
| POST | `/auth/login` | `{ email, password }` → `200 { token, user }` |

### Projects

| Method | Path | Description |
|---|---|---|
| GET | `/projects?page=&limit=` | Projects you own or have tasks in. Each row carries status counts, overdue count, next due date, members, and your next task. |
| POST | `/projects` | Create. Caller becomes owner. |
| GET | `/projects/:id` | Project + all its tasks (with assignee names joined). |
| PATCH | `/projects/:id` | Owner only. |
| DELETE | `/projects/:id` | Owner only. Cascades tasks. Returns `204`. |
| GET | `/projects/:id/tasks?status=&assignee=&page=&limit=` | Filtered, paginated. |
| POST | `/projects/:id/tasks` | Create a task. |
| GET | `/projects/:id/stats` | `{ total, by_status, by_assignee }` |
| GET | `/projects/:id/collaborators` | Owner + assignees with per-person counts. |
| GET | `/projects/:id/activity` | Latest 100 comments across the project. |
| GET | `/projects/:id/events` | SSE stream (task, project, presence, comment events). |

### Tasks

| Method | Path | Description |
|---|---|---|
| PATCH | `/tasks/:id` | Owner / assignee / creator / project member. Edits title, description, status, priority, assignee, due date. |
| DELETE | `/tasks/:id` | Project owner or task creator. Returns `204`. |
| GET | `/tasks/:id/comments` | Thread, oldest first. Soft-deleted come back with `body: "[removed]"`. |
| POST | `/tasks/:id/comments` | `{ body, mention_ids? }`. Notifies mentioned users and other stakeholders. |
| PATCH | `/tasks/:id/comments/:cid` | Author only. |
| DELETE | `/tasks/:id/comments/:cid` | Author or project owner. Soft-delete. `204`. |

### Users / current user

| Method | Path | Description |
|---|---|---|
| GET | `/users` | All registered users (assignee picker + mention autocomplete). |
| GET | `/me/today` | Your open tasks bucketed into `overdue · due_today · this_week · later · no_due_date · delegated`. |
| GET | `/me/tasks` | Every task you can see with project + assignee names. Powers the calendar. |
| GET | `/me/search?q=` | Cross-resource search for the ⌘K palette. |
| GET | `/me/notifications?unread=&include_snoozed=` | Recent 100 + `unread_count`. |
| PATCH | `/me/notifications/:id` | `{ read?, snooze_until? }` |
| POST | `/me/notifications/read_all` | `204` |
| GET | `/me/events` | Per-user SSE (cross-project notifications, presence). |

### Quick walk-through

```bash
TOKEN=$(curl -s -X POST http://localhost:4000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"password123"}' | jq -r .token)

curl -s http://localhost:4000/projects -H "Authorization: Bearer $TOKEN" | jq

PROJECT_ID=$(curl -s http://localhost:4000/projects \
  -H "Authorization: Bearer $TOKEN" | jq -r '.projects[0].id')

curl -s -X POST "http://localhost:4000/projects/$PROJECT_ID/tasks" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Wire pricing page","priority":"high","due_date":"2026-05-01"}' | jq
```

---

## 7. What I'd Do With More Time

Honest list, roughly ordered by how much it would bother me to leave it out.

### Security

- Move the JWT into an HttpOnly cookie and add CSRF. Drop the `?token=` SSE fallback. localStorage + XSS is the weakest link right now.
- Refresh tokens (short access + rotating refresh). Smaller blast radius if an access token leaks.
- Rate limit `/auth/*` and comment posts. Basic abuse protection.

### Infra / real-time

- Replace the in-memory event bus with Redis pub/sub or Postgres `LISTEN/NOTIFY`. Today a scaled-out deployment silently loses SSE for half the users.
- Request IDs through every log line. pino supports it, cheap to add, pays off on the first cross-service call.
- GitHub Actions CI — lint, type-check, integration tests, build images.

### Data model

- `projects.updated_at` with a trigger. Feeds the active/stale classification directly instead of going via task activity.
- Append-only `task_events` table. Real audit of status / assignee / priority changes. Unlocks burndowns.
- Soft-delete on tasks and projects so undo is possible.
- Workspaces above projects. Right now every user sees every other user.

### Backend

- Email digests via nodemailer + cron at 7am. The notification table and dispatcher already exist — just missing templates.
- Browser push (service worker + VAPID). Same pipeline, different transport.
- Per-event notification preferences. Mute channels per type once email and push exist.
- OpenAPI generated from Zod via `zod-to-openapi`. Would stop this README's API table from being hand-maintained.

### Frontend

- Vitest + React Testing Library for `AuthContext`, `useProjectEvents`, `TaskModal`, `Comments`. Backend has integration tests, frontend has none.
- One Playwright smoke test in CI — log in, create a task, drag to done. Catches cross-stack regressions.
- Accessibility pass with axe. Gradient-hero contrast is borderline. Modals need a proper focus trap.
- Mobile has a bottom tab bar and a vertical timeline view but kanban is still vertical stack — swipe between columns would feel right.

### Product

- Subtasks / checklists. Real tasks decompose.
- Task dependencies (`blocks` / `blocked by`) with a warning before marking done if blockers are open.
- Recurring tasks. Small scheduler on top of the existing due-date sweeper.
- Saved views as named tabs ("My work", "Overdue", "Live now") — the URL filter shape already supports this.

---
