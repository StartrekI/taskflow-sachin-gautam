import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.TEST_API_URL || 'http://localhost:4000';

type Json = Record<string, unknown>;

async function call<T = Json>(
  method: string,
  path: string,
  body?: Json,
  token?: string
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : ({} as T);
  return { status: res.status, data };
}

let seq = 0;
async function makeUser(prefix = 'u'): Promise<{ token: string; id: string; email: string }> {
  seq += 1;
  const email = `${prefix}_${Date.now()}_${seq}@example.com`;
  const { status, data } = await call<{ token: string; user: { id: string; email: string } }>(
    'POST',
    '/auth/register',
    { name: `Test ${prefix}${seq}`, email, password: 'password123' }
  );
  assert.equal(status, 201, `register failed: ${JSON.stringify(data)}`);
  return { token: data.token, id: data.user.id, email };
}

describe('TaskFlow API — integration', () => {
  before(async () => {
    // Ensure the API is reachable before running the suite.
    const res = await fetch(`${API}/health`).catch(() => null);
    if (!res || !res.ok) {
      throw new Error(`TaskFlow API is not reachable at ${API}. Start it with \`docker compose up\`.`);
    }
  });

  test('auth: register → login → JWT has expected claims', async () => {
    const email = `authflow_${Date.now()}@example.com`;
    const reg = await call<{ token: string; user: { id: string } }>('POST', '/auth/register', {
      name: 'Auth Flow',
      email,
      password: 'password123',
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token, 'register returns a token');

    const login = await call<{ token: string }>('POST', '/auth/login', {
      email,
      password: 'password123',
    });
    assert.equal(login.status, 200);

    // Decode the JWT payload (no verification — we only care about claim structure)
    const payloadB64 = login.data.token.split('.')[1];
    const padded = payloadB64 + '='.repeat((4 - (payloadB64.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(padded, 'base64url').toString('utf-8'));
    assert.equal(payload.email, email, 'email claim is present');
    assert.ok(payload.user_id, 'user_id claim is present');
    assert.equal(payload.exp - payload.iat, 86400, 'JWT expires in 24 hours');
  });

  test('access control: user B cannot touch user A\'s project or tasks', async () => {
    const alice = await makeUser('alice');
    const bob = await makeUser('bob');

    const proj = await call<{ id: string }>(
      'POST',
      '/projects',
      { name: 'Private Alice project', description: 'secret' },
      alice.token
    );
    assert.equal(proj.status, 201);
    const projectId = proj.data.id;

    // Bob must not see Alice's project in his list
    const bobList = await call<{ projects: { id: string }[] }>('GET', '/projects', undefined, bob.token);
    assert.equal(bobList.status, 200);
    assert.ok(
      !bobList.data.projects.some((p) => p.id === projectId),
      'Bob should not see Alice\'s project in his list'
    );

    // Every write endpoint on Alice's project must be 403 for Bob — not 404, not 500
    const endpoints: [string, string, Json?][] = [
      ['GET', `/projects/${projectId}`, undefined],
      ['PATCH', `/projects/${projectId}`, { name: 'hacked' }],
      ['DELETE', `/projects/${projectId}`, undefined],
      ['GET', `/projects/${projectId}/tasks`, undefined],
      ['POST', `/projects/${projectId}/tasks`, { title: 'owned' }],
      ['GET', `/projects/${projectId}/stats`, undefined],
    ];
    for (const [method, path, body] of endpoints) {
      const r = await call(method, path, body, bob.token);
      assert.equal(r.status, 403, `${method} ${path} should be 403 for non-member, got ${r.status}`);
    }

    // And unauthenticated → 401, not 403
    const noAuth = await call('GET', `/projects/${projectId}`);
    assert.equal(noAuth.status, 401);
  });

  test('tasks: create, filter by status, update status, delete', async () => {
    const user = await makeUser('tasks');
    const proj = await call<{ id: string }>(
      'POST',
      '/projects',
      { name: 'Task flow project' },
      user.token
    );
    const projectId = proj.data.id;

    const titles = ['task todo', 'task wip', 'task done'];
    const statuses = ['todo', 'in_progress', 'done'] as const;
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await call<{ id: string }>(
        'POST',
        `/projects/${projectId}/tasks`,
        { title: titles[i], priority: 'medium', status: statuses[i] },
        user.token
      );
      assert.equal(r.status, 201);
      ids.push(r.data.id);
    }

    // Filter by status
    for (const s of statuses) {
      const r = await call<{ tasks: { status: string }[] }>(
        'GET',
        `/projects/${projectId}/tasks?status=${s}`,
        undefined,
        user.token
      );
      assert.equal(r.status, 200);
      assert.equal(r.data.tasks.length, 1, `exactly 1 task with status=${s}`);
      assert.equal(r.data.tasks[0].status, s);
    }

    // Update a task's status and verify the filter reflects the change
    const patched = await call<{ status: string }>(
      'PATCH',
      `/tasks/${ids[0]}`,
      { status: 'done' },
      user.token
    );
    assert.equal(patched.status, 200);
    assert.equal(patched.data.status, 'done');

    const doneAfter = await call<{ tasks: unknown[] }>(
      'GET',
      `/projects/${projectId}/tasks?status=done`,
      undefined,
      user.token
    );
    assert.equal(doneAfter.data.tasks.length, 2, 'two tasks are now done');

    // Delete a task → 204, then confirm it's gone
    const del = await call('DELETE', `/tasks/${ids[2]}`, undefined, user.token);
    assert.equal(del.status, 204);

    const listAfter = await call<{ tasks: unknown[] }>(
      'GET',
      `/projects/${projectId}/tasks`,
      undefined,
      user.token
    );
    assert.equal(listAfter.data.tasks.length, 2);
  });

  test('stats endpoint: by_status and by_assignee counts add up', async () => {
    const user = await makeUser('stats');
    const proj = await call<{ id: string }>(
      'POST',
      '/projects',
      { name: 'Stats project' },
      user.token
    );
    const projectId = proj.data.id;

    await call('POST', `/projects/${projectId}/tasks`, { title: 'a', status: 'todo' }, user.token);
    await call('POST', `/projects/${projectId}/tasks`, { title: 'b', status: 'todo' }, user.token);
    await call('POST', `/projects/${projectId}/tasks`, { title: 'c', status: 'in_progress' }, user.token);
    await call(
      'POST',
      `/projects/${projectId}/tasks`,
      { title: 'd', status: 'done', assignee_id: user.id },
      user.token
    );

    const stats = await call<{
      total: number;
      by_status: Record<string, number>;
      by_assignee: { assignee_id: string; count: number }[];
    }>('GET', `/projects/${projectId}/stats`, undefined, user.token);

    assert.equal(stats.status, 200);
    assert.equal(stats.data.total, 4);
    assert.equal(stats.data.by_status.todo, 2);
    assert.equal(stats.data.by_status.in_progress, 1);
    assert.equal(stats.data.by_status.done, 1);
    assert.ok(stats.data.by_assignee.some((a) => a.assignee_id === user.id && a.count === 1));
    assert.ok(stats.data.by_assignee.some((a) => a.assignee_id === 'unassigned' && a.count === 3));
  });

  test('validation: bad enum / missing required / invalid uuid → structured 400', async () => {
    const user = await makeUser('val');
    const proj = await call<{ id: string }>(
      'POST',
      '/projects',
      { name: 'Validation project' },
      user.token
    );
    const projectId = proj.data.id;

    // Missing title
    const r1 = await call<{ error: string; fields: Record<string, string> }>(
      'POST',
      `/projects/${projectId}/tasks`,
      {},
      user.token
    );
    assert.equal(r1.status, 400);
    assert.equal(r1.data.error, 'validation failed');
    assert.ok(r1.data.fields.title);

    // Bad status enum
    const r2 = await call<{ error: string }>(
      'POST',
      `/projects/${projectId}/tasks`,
      { title: 'x', status: 'REKT' },
      user.token
    );
    assert.equal(r2.status, 400);

    // Invalid UUID in path
    const r3 = await call('GET', '/projects/not-a-uuid', undefined, user.token);
    assert.equal(r3.status, 400);

    // Invalid date format
    const r4 = await call<{ fields: Record<string, string> }>(
      'POST',
      `/projects/${projectId}/tasks`,
      { title: 'x', due_date: 'not-a-date' },
      user.token
    );
    assert.equal(r4.status, 400);
    assert.ok(r4.data.fields.due_date);
  });

  test('email normalization: uppercase login works, case-variant duplicate blocked', async () => {
    const email = `casecheck_${Date.now()}@example.com`;
    const reg = await call('POST', '/auth/register', {
      name: 'Case',
      email,
      password: 'password123',
    });
    assert.equal(reg.status, 201);

    // Login with uppercase version
    const login = await call('POST', '/auth/login', {
      email: email.toUpperCase(),
      password: 'password123',
    });
    assert.equal(login.status, 200);

    // Register duplicate with different case → blocked
    const dup = await call('POST', '/auth/register', {
      name: 'Case Dup',
      email: email.replace(/[a-z]/g, (c) => c.toUpperCase()),
      password: 'password123',
    });
    assert.equal(dup.status, 400);
  });
});
