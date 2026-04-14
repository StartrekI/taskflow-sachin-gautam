import bcrypt from 'bcrypt';
import { PoolClient } from 'pg';
import { pool } from './db';
import { config } from './config';
import { logger } from './logger';

const PASSWORD = 'password123';

type Status = 'todo' | 'in_progress' | 'done';
type Priority = 'low' | 'medium' | 'high';

interface TaskSpec {
  title: string;
  description?: string | null;
  status: Status;
  priority: Priority;
  assignee: string;
  creator?: string;
  due?: number | null;
  createdDaysAgo?: number;
  updatedDaysAgo?: number;
}

interface CommentSpec {
  taskIdx: number;
  author: string;
  body: string;
  mentions: string[];
  daysAgo?: number;
}

const USERS = [
  { name: 'Test User',       email: 'test@example.com' },
  { name: 'Aarav Sharma',    email: 'aarav@example.com' },
  { name: 'Priya Iyer',      email: 'priya@example.com' },
  { name: 'Rohan Patel',     email: 'rohan@example.com' },
  { name: 'Ananya Reddy',    email: 'ananya@example.com' },
  { name: 'Vikram Mehta',    email: 'vikram@example.com' },
  { name: 'Kavya Nair',      email: 'kavya@example.com' },
  { name: 'Arjun Kapoor',    email: 'arjun@example.com' },
  { name: 'Neha Bhat',       email: 'neha@example.com' },
  { name: 'Siddharth Rao',   email: 'siddharth@example.com' },
] as const;

export async function seedIfEmpty() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  if (rows[0].n > 0) return;

  logger.info('seeding demo data');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const u = await insertUsers(client);
    await buildWorkspace(client, u);
    await client.query('COMMIT');
    logger.info('seed complete — log in with test@example.com / password123');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

async function insertUsers(client: PoolClient): Promise<Record<string, string>> {
  const hash = await bcrypt.hash(PASSWORD, config.bcryptRounds);
  const ids: Record<string, string> = {};
  for (const u of USERS) {
    const r = await client.query(
      `INSERT INTO users (name, email, password) VALUES ($1, $2, $3) RETURNING id`,
      [u.name, u.email, hash]
    );
    ids[u.email] = r.rows[0].id;
  }
  return ids;
}

async function buildWorkspace(client: PoolClient, u: Record<string, string>) {
  const today = new Date();
  const d = (offset: number): string => {
    const x = new Date(today);
    x.setDate(x.getDate() + offset);
    return x.toISOString().slice(0, 10);
  };
  const daysAgoIso = (days: number): string => {
    const x = new Date(today);
    x.setDate(x.getDate() - days);
    return x.toISOString();
  };

  const mkProject = async (
    name: string,
    description: string,
    ownerEmail: string,
    createdDaysAgo?: number
  ): Promise<string> => {
    if (createdDaysAgo !== undefined) {
      const r = await client.query(
        `INSERT INTO projects (name, description, owner_id, created_at)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [name, description, u[ownerEmail], daysAgoIso(createdDaysAgo)]
      );
      return r.rows[0].id;
    }
    const r = await client.query(
      `INSERT INTO projects (name, description, owner_id) VALUES ($1, $2, $3) RETURNING id`,
      [name, description, u[ownerEmail]]
    );
    return r.rows[0].id;
  };

  const addTasks = async (
    projectId: string,
    ownerEmail: string,
    specs: TaskSpec[]
  ): Promise<string[]> => {
    const ids: string[] = [];
    for (const s of specs) {
      const due = s.due === undefined ? null : s.due === null ? null : d(s.due);
      const creator = s.creator ? u[s.creator] : u[ownerEmail];
      const useCustomTs = s.createdDaysAgo !== undefined || s.updatedDaysAgo !== undefined;
      if (useCustomTs) {
        const createdAt = daysAgoIso(s.createdDaysAgo ?? 0);
        const updatedAt = daysAgoIso(s.updatedDaysAgo ?? s.createdDaysAgo ?? 0);
        const r = await client.query(
          `INSERT INTO tasks
             (title, description, status, priority, project_id, assignee_id, created_by, due_date, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING id`,
          [s.title, s.description ?? null, s.status, s.priority, projectId, u[s.assignee], creator, due, createdAt, updatedAt]
        );
        ids.push(r.rows[0].id);
      } else {
        const r = await client.query(
          `INSERT INTO tasks
             (title, description, status, priority, project_id, assignee_id, created_by, due_date)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [s.title, s.description ?? null, s.status, s.priority, projectId, u[s.assignee], creator, due]
        );
        ids.push(r.rows[0].id);
      }
    }
    return ids;
  };

  const addComments = async (taskIds: string[], specs: CommentSpec[]) => {
    for (const c of specs) {
      const mentions = c.mentions.map((e) => u[e]);
      if (c.daysAgo !== undefined) {
        await client.query(
          `INSERT INTO task_comments (task_id, author_id, body, mentions, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [taskIds[c.taskIdx], u[c.author], c.body, mentions, daysAgoIso(c.daysAgo)]
        );
      } else {
        await client.query(
          `INSERT INTO task_comments (task_id, author_id, body, mentions)
           VALUES ($1, $2, $3, $4)`,
          [taskIds[c.taskIdx], u[c.author], c.body, mentions]
        );
      }
    }
  };

  const addNotification = async (
    userEmail: string,
    type: string,
    title: string,
    body: string,
    data: Record<string, unknown>
  ) => {
    await client.query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [u[userEmail], type, title, body, JSON.stringify(data)]
    );
  };

  // ─────────────────────────────────────────────────────────────
  // 1. Customer Portal Revamp — test owns (flagship in-progress)
  // ─────────────────────────────────────────────────────────────
  const portal = await mkProject(
    'Customer Portal Revamp',
    'Rebuild the B2B customer self-serve portal. New IA, SSO, role-based permissions, and parity across desktop and mobile web.',
    'test@example.com',
    12
  );
  const portalTasks = await addTasks(portal, 'test@example.com', [
    { title: 'Customer research — 8 interviews',                description: 'Mix of enterprise + SMB accounts, focused on navigation pain.', status: 'done',        priority: 'high',   assignee: 'priya@example.com',     due: -10 },
    { title: 'Map current information architecture',            description: null,                                                             status: 'done',        priority: 'medium', assignee: 'ananya@example.com',    due: -8 },
    { title: 'New IA proposal — stakeholder signoff',           description: null,                                                             status: 'done',        priority: 'high',   assignee: 'priya@example.com',     due: -5 },
    { title: 'Design system tokens for new portal',             description: 'Reuse existing tokens; add dense-layout variants.',              status: 'in_progress', priority: 'high',   assignee: 'kavya@example.com',     due: 2 },
    { title: 'Finalise landing page copy',                      description: 'Three A/B options; picking one by end of day.',                  status: 'in_progress', priority: 'high',   assignee: 'test@example.com',      due: 0 },
    { title: 'SSO + magic-link auth flow',                      description: null,                                                             status: 'in_progress', priority: 'high',   assignee: 'vikram@example.com',    due: 3 },
    { title: 'Dashboard shell — responsive grid',               description: null,                                                             status: 'in_progress', priority: 'medium', assignee: 'rohan@example.com',     due: 5 },
    { title: 'Account switcher for multi-org customers',        description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'aarav@example.com',     due: 8 },
    { title: 'Role-based permissions middleware',               description: 'Owner / admin / viewer at the resolver level.',                  status: 'todo',        priority: 'high',   assignee: 'arjun@example.com',     due: -3 },
    { title: 'Billing tab — invoices + payment methods',        description: null,                                                             status: 'todo',        priority: 'high',   assignee: 'vikram@example.com',    due: 10 },
    { title: 'Support tickets tab with live status',            description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'test@example.com',      due: 4 },
    { title: 'Audit log view for admins',                       description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'siddharth@example.com', due: 14 },
    { title: 'Empty states + skeleton loaders',                 description: null,                                                             status: 'todo',        priority: 'low',    assignee: 'priya@example.com',     due: 16 },
    { title: 'Mobile web polish + touch targets',               description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'ananya@example.com',    due: 18 },
    { title: 'Onboarding tour for first-time users',            description: null,                                                             status: 'todo',        priority: 'low',    assignee: 'test@example.com',      due: null },
    { title: 'QA pass on top 10 browsers',                      description: null,                                                             status: 'todo',        priority: 'high',   assignee: 'neha@example.com',      due: 21 },
    { title: 'Feature-flag rollout plan',                       description: '10% → 25% → 50% → 100% over two weeks.',                         status: 'todo',        priority: 'medium', assignee: 'test@example.com',      due: 24 },
    { title: 'Launch blog post + changelog',                    description: null,                                                             status: 'todo',        priority: 'low',    assignee: 'test@example.com',      due: 26 },
    { title: 'Migration comms to existing customers',           description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'aarav@example.com',     due: 23 },
    { title: 'Post-launch error-rate dashboards',               description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'rohan@example.com',     due: 28 },
  ]);
  await addComments(portalTasks, [
    { taskIdx: 3,  author: 'kavya@example.com',     body: 'Porting the tokens now. @Priya Iyer the contrast values you shared fix the a11y issues, thanks.',       mentions: ['priya@example.com'], daysAgo: 4 },
    { taskIdx: 3,  author: 'priya@example.com',     body: 'Glad that helped. Dense-table variant is in Figma, linked in the ticket.',                               mentions: [], daysAgo: 3 },
    { taskIdx: 4,  author: 'test@example.com',      body: 'Leaning toward option B — punchier, drops the stat. @Aarav Sharma your call on the subhead.',            mentions: ['aarav@example.com'], daysAgo: 1 },
    { taskIdx: 4,  author: 'aarav@example.com',     body: 'B works for me. Can we A/B the stat version in the subhead for two weeks post-launch?',                  mentions: ['test@example.com'] },
    { taskIdx: 5,  author: 'vikram@example.com',    body: 'SSO happy path is live. Stuck on Okta group-claim mapping — pinging @Siddharth Rao.',                    mentions: ['siddharth@example.com'], daysAgo: 2 },
    { taskIdx: 5,  author: 'siddharth@example.com', body: 'Okta groups need the `groups` claim explicitly scoped. Sending a terraform snippet in Slack.',            mentions: [], daysAgo: 1 },
    { taskIdx: 6,  author: 'rohan@example.com',     body: 'Shell is responsive down to 320px. Sidebar collapse has a jank on Safari; narrowing it.',                 mentions: [] },
    { taskIdx: 8,  author: 'arjun@example.com',     body: 'RBAC draft PR up. @Test User one open question — what does "viewer" see on the billing tab?',            mentions: ['test@example.com'], daysAgo: 4 },
    { taskIdx: 8,  author: 'test@example.com',      body: 'Viewer should see amounts but not payment methods. Can we read-only-gate the PMs by role?',               mentions: [], daysAgo: 3 },
    { taskIdx: 9,  author: 'vikram@example.com',    body: 'Stripe sandbox keys are in Vault under `portal-billing-sandbox`. Add-card flow hitting a 3DS redirect loop — debugging.', mentions: [] },
  ]);

  // ─────────────────────────────────────────────────────────────
  // 2. UPI + Wallet Payment Gateway — test owns (compliance-heavy)
  // ─────────────────────────────────────────────────────────────
  const upi = await mkProject(
    'UPI + Wallet Payment Gateway Integration',
    'Replace the legacy payments flow with UPI, Paytm, PhonePe, and Razorpay as first-class options. Target: 60% of transactions on UPI within 3 months of launch.',
    'test@example.com',
    8
  );
  const upiTasks = await addTasks(upi, 'test@example.com', [
    { title: 'Vendor selection — Razorpay vs Cashfree vs PayU', description: null,                                                             status: 'done',        priority: 'high',   assignee: 'test@example.com',      due: -15 },
    { title: 'Commercial terms with Razorpay signed',           description: null,                                                             status: 'done',        priority: 'high',   assignee: 'test@example.com',      due: -10 },
    { title: 'Sandbox account + API keys',                      description: null,                                                             status: 'done',        priority: 'medium', assignee: 'vikram@example.com',    due: -7 },
    { title: 'UPI intent flow — Android',                       description: 'Deep-link into UPI apps; handle the return callback.',           status: 'in_progress', priority: 'high',   assignee: 'rohan@example.com',     due: 1 },
    { title: 'UPI intent flow — iOS',                           description: null,                                                             status: 'in_progress', priority: 'high',   assignee: 'ananya@example.com',    due: 1 },
    { title: 'Idempotent order creation endpoint',              description: 'Client can retry safely; dedupe by client order id for 24h.',    status: 'in_progress', priority: 'high',   assignee: 'arjun@example.com',     due: -2 },
    { title: 'Webhook handler for payment.captured',            description: null,                                                             status: 'in_progress', priority: 'high',   assignee: 'arjun@example.com',     due: 3 },
    { title: 'Paytm collect-request integration',               description: null,                                                             status: 'in_progress', priority: 'medium', assignee: 'vikram@example.com',    due: 5 },
    { title: 'PhonePe PG integration',                          description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'rohan@example.com',     due: 8 },
    { title: 'Refund flow (partial + full)',                    description: null,                                                             status: 'todo',        priority: 'high',   assignee: 'arjun@example.com',     due: 9 },
    { title: 'Daily reconciliation job',                        description: 'Pull settlement file, match against orders, flag discrepancies.', status: 'todo',       priority: 'medium', assignee: 'vikram@example.com',    due: 12 },
    { title: 'PCI-DSS scope review',                            description: null,                                                             status: 'todo',        priority: 'high',   assignee: 'siddharth@example.com', due: 4 },
    { title: 'Fraud rules: velocity + amount caps',             description: null,                                                             status: 'todo',        priority: 'high',   assignee: 'siddharth@example.com', due: 14 },
    { title: 'UPI autopay / e-mandate for subscriptions',       description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'test@example.com',      due: 6 },
    { title: 'Error copy in Hindi + English',                   description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'kavya@example.com',     due: 15 },
    { title: 'Load test — 2000 concurrent checkouts',           description: null,                                                             status: 'todo',        priority: 'medium', assignee: 'neha@example.com',      due: 17 },
    { title: 'Merchant-of-record compliance questionnaire',     description: null,                                                             status: 'todo',        priority: 'low',    assignee: 'test@example.com',      due: null },
    { title: 'Go-live checklist review with finance',           description: null,                                                             status: 'todo',        priority: 'high',   assignee: 'test@example.com',      due: 25 },
  ]);
  await addComments(upiTasks, [
    { taskIdx: 3, author: 'rohan@example.com',     body: 'Intent works on GPay + PhonePe. BHIM is flaky — filed a ticket with their SDK team.',                     mentions: [], daysAgo: 2 },
    { taskIdx: 3, author: 'test@example.com',      body: '@Ananya Reddy how\'s iOS? Anything platform-specific we should plan around?',                             mentions: ['ananya@example.com'], daysAgo: 1 },
    { taskIdx: 4, author: 'ananya@example.com',    body: 'iOS is fine. `UIApplication.open` returns false when no UPI app is installed, using a fallback sheet.',   mentions: [] },
    { taskIdx: 5, author: 'arjun@example.com',     body: 'Draft PR up. Finance wants 7-day retention on client order ids (was 24h). Bumping.',                       mentions: ['test@example.com'] },
    { taskIdx: 6, author: 'arjun@example.com',     body: 'Webhook handler is idempotent. Signing secret lives in Vault, ignore the placeholder in the draft.',       mentions: [] },
    { taskIdx: 11, author: 'siddharth@example.com', body: 'Scope review: we stay out of PCI-DSS since we never see raw card numbers. Tokenization is on Razorpay.',   mentions: [] },
    { taskIdx: 14, author: 'kavya@example.com',    body: 'Hindi strings drafted. @Neha Bhat need a native review pass on the RBI-mandated phrases.',                 mentions: ['neha@example.com'] },
  ]);

  // ─────────────────────────────────────────────────────────────
  // 3. Marketing Site Relaunch — Priya owns, test assigned (100% DONE)
  // ─────────────────────────────────────────────────────────────
  const marketing = await mkProject(
    'Marketing Site Relaunch',
    'New brand, new IA, new CMS. Launched last week — this project is the post-launch wrap with every task closed out.',
    'priya@example.com',
    45
  );
  const marketingTasks = await addTasks(marketing, 'priya@example.com', [
    { title: 'Brand direction — three options',               description: null, status: 'done', priority: 'high',   assignee: 'priya@example.com',  due: -40, updatedDaysAgo: 38 },
    { title: 'Stakeholder pick + signoff',                    description: null, status: 'done', priority: 'high',   assignee: 'test@example.com',   due: -35, updatedDaysAgo: 33 },
    { title: 'Sitemap + information architecture',            description: null, status: 'done', priority: 'medium', assignee: 'kavya@example.com',  due: -30, updatedDaysAgo: 28 },
    { title: 'Headless CMS setup (Sanity)',                   description: null, status: 'done', priority: 'high',   assignee: 'rohan@example.com',  due: -25, updatedDaysAgo: 23 },
    { title: 'Homepage design — final',                       description: null, status: 'done', priority: 'high',   assignee: 'priya@example.com',  due: -22, updatedDaysAgo: 20 },
    { title: 'Product pages template',                        description: null, status: 'done', priority: 'medium', assignee: 'priya@example.com',  due: -20, updatedDaysAgo: 18 },
    { title: 'Pricing page + comparison table',               description: null, status: 'done', priority: 'high',   assignee: 'test@example.com',   due: -18, updatedDaysAgo: 16 },
    { title: 'Case study template + 3 seed stories',          description: null, status: 'done', priority: 'medium', assignee: 'ananya@example.com', due: -15, updatedDaysAgo: 13 },
    { title: 'Blog CMS + migration of 12 posts',              description: null, status: 'done', priority: 'medium', assignee: 'rohan@example.com',  due: -12, updatedDaysAgo: 10 },
    { title: 'SEO — metadata, schema, redirects',             description: null, status: 'done', priority: 'high',   assignee: 'test@example.com',   due: -10, updatedDaysAgo: 8 },
    { title: 'Analytics + consent banner',                    description: null, status: 'done', priority: 'medium', assignee: 'aarav@example.com',  due: -9, updatedDaysAgo: 7 },
    { title: 'Accessibility audit (WCAG AA)',                 description: null, status: 'done', priority: 'medium', assignee: 'kavya@example.com',  due: -7, updatedDaysAgo: 6 },
    { title: 'Staging freeze + review',                       description: null, status: 'done', priority: 'high',   assignee: 'priya@example.com',  due: -5, updatedDaysAgo: 4 },
    { title: 'DNS cutover',                                   description: null, status: 'done', priority: 'high',   assignee: 'vikram@example.com', due: -3, updatedDaysAgo: 2 },
  ]);
  await addComments(marketingTasks, [
    { taskIdx: 4,  author: 'priya@example.com',  body: 'Homepage final is shipped. Proof-point carousel landed well in the post-launch survey.', mentions: [], daysAgo: 18 },
    { taskIdx: 9,  author: 'test@example.com',   body: 'Redirect map is done — 47 old URLs → new, all 301s. Monitoring 404s for a fortnight.', mentions: [], daysAgo: 8 },
    { taskIdx: 13, author: 'vikram@example.com', body: 'Cutover clean. Old site returning 410 Gone for anything not in the redirect map.', mentions: [], daysAgo: 2 },
    { taskIdx: 13, author: 'priya@example.com',  body: 'Thanks everyone. Retro on Friday — @Test User calendar invite coming.', mentions: ['test@example.com'], daysAgo: 2 },
  ]);

  // ─────────────────────────────────────────────────────────────
  // 4. Internal HR Dashboard — Aarav owns, test assigned (STALE)
  // ─────────────────────────────────────────────────────────────
  const hr = await mkProject(
    'Internal HR Dashboard',
    'Replace three spreadsheets with a proper portal: leave requests, payslips, team directory. Paused four weeks ago while HR vendor negotiations continue.',
    'aarav@example.com',
    60
  );
  const hrTasks = await addTasks(hr, 'aarav@example.com', [
    { title: 'Requirements workshop with HR + finance',  description: null, status: 'done',        priority: 'high',   assignee: 'aarav@example.com',     due: -50, createdDaysAgo: 58, updatedDaysAgo: 50 },
    { title: 'Data migration plan from Sheets',          description: null, status: 'done',        priority: 'medium', assignee: 'rohan@example.com',     due: -42, createdDaysAgo: 52, updatedDaysAgo: 42 },
    { title: 'Leave request flow design',                description: null, status: 'done',        priority: 'high',   assignee: 'kavya@example.com',     due: -35, createdDaysAgo: 48, updatedDaysAgo: 35 },
    { title: 'Leave request flow — backend',             description: null, status: 'in_progress', priority: 'high',   assignee: 'test@example.com',      due: -20, createdDaysAgo: 40, updatedDaysAgo: 22 },
    { title: 'Payslip generation service',               description: null, status: 'in_progress', priority: 'high',   assignee: 'siddharth@example.com', due: -18, createdDaysAgo: 40, updatedDaysAgo: 21 },
    { title: 'Team directory with org chart',            description: null, status: 'in_progress', priority: 'medium', assignee: 'ananya@example.com',    due: -15, createdDaysAgo: 35, updatedDaysAgo: 20 },
    { title: 'Peer recognition (kudos) feed',            description: null, status: 'todo',        priority: 'low',    assignee: 'priya@example.com',     due: -10, createdDaysAgo: 30, updatedDaysAgo: 30 },
    { title: 'Holiday calendar per region',              description: null, status: 'todo',        priority: 'low',    assignee: 'kavya@example.com',     due: -5, createdDaysAgo: 25, updatedDaysAgo: 25 },
    { title: 'Export for payroll vendor (RazorpayX)',    description: null, status: 'todo',        priority: 'medium', assignee: 'test@example.com',      due: null, createdDaysAgo: 22, updatedDaysAgo: 22 },
    { title: 'Role-based visibility (manager vs IC)',    description: null, status: 'todo',        priority: 'high',   assignee: 'arjun@example.com',     due: null, createdDaysAgo: 20, updatedDaysAgo: 20 },
    { title: 'Mobile-friendly polish',                   description: null, status: 'todo',        priority: 'medium', assignee: 'kavya@example.com',     due: null, createdDaysAgo: 20, updatedDaysAgo: 20 },
    { title: 'HR team training + rollout comms',         description: null, status: 'todo',        priority: 'low',    assignee: 'aarav@example.com',     due: null, createdDaysAgo: 18, updatedDaysAgo: 18 },
  ]);
  await addComments(hrTasks, [
    { taskIdx: 3, author: 'test@example.com',      body: 'Leave-request backend is 80% there. Paused while finance re-evaluates the vendor. Will pick this up once the decision lands.', mentions: [], daysAgo: 22 },
    { taskIdx: 4, author: 'siddharth@example.com', body: 'Payslip service needs sign-off on the PDF template before I can finish the formatter. Parked.',                                 mentions: [], daysAgo: 21 },
    { taskIdx: 9, author: 'arjun@example.com',     body: 'RBAC design is waiting on the vendor decision — whichever identity provider we pick changes the data model.',                   mentions: [], daysAgo: 20 },
  ]);

  // ─────────────────────────────────────────────────────────────
  // 5. Mobile App v2 Roadmap — Vikram owns, test assigned (NOT STARTED)
  // ─────────────────────────────────────────────────────────────
  const mobile = await mkProject(
    'Mobile App v2 Roadmap',
    'Scoping for the next major release. Backlog populated from quarterly planning; none of the work has started yet.',
    'vikram@example.com',
    3
  );
  await addTasks(mobile, 'vikram@example.com', [
    { title: 'Pick RN upgrade path — 0.74 vs Expo SDK',         description: 'Startup time, bundle size, and the team\'s familiarity.',       status: 'todo', priority: 'high',   assignee: 'vikram@example.com',    due: 7 },
    { title: 'Rewrite auth to use biometrics + secure enclave', description: null,                                                           status: 'todo', priority: 'high',   assignee: 'rohan@example.com',     due: 14 },
    { title: 'Offline-first data layer with SQLite',            description: null,                                                           status: 'todo', priority: 'high',   assignee: 'ananya@example.com',    due: 21 },
    { title: 'Push notification pipeline (FCM + APNS)',         description: null,                                                           status: 'todo', priority: 'medium', assignee: 'arjun@example.com',     due: 20 },
    { title: 'Home screen redesign',                            description: null,                                                           status: 'todo', priority: 'medium', assignee: 'priya@example.com',     due: 17 },
    { title: 'Deep linking + universal links',                  description: null,                                                           status: 'todo', priority: 'medium', assignee: 'rohan@example.com',     due: 23 },
    { title: 'Background sync for in-flight orders',            description: null,                                                           status: 'todo', priority: 'high',   assignee: 'test@example.com',      due: 12 },
    { title: 'Analytics events schema',                         description: null,                                                           status: 'todo', priority: 'medium', assignee: 'aarav@example.com',     due: 10 },
    { title: 'Accessibility — dynamic type + VoiceOver pass',   description: null,                                                           status: 'todo', priority: 'medium', assignee: 'kavya@example.com',     due: 30 },
    { title: 'CI pipeline with Fastlane + TestFlight',          description: null,                                                           status: 'todo', priority: 'medium', assignee: 'neha@example.com',      due: 25 },
    { title: 'Crash reporting + symbolication',                 description: null,                                                           status: 'todo', priority: 'medium', assignee: 'siddharth@example.com', due: 18 },
    { title: 'Beta program — 50-invite list',                   description: null,                                                           status: 'todo', priority: 'low',    assignee: 'test@example.com',      due: 35 },
    { title: 'Internal hackathon to validate core flows',       description: null,                                                           status: 'todo', priority: 'low',    assignee: 'vikram@example.com',    due: 28 },
    { title: 'Release notes template',                          description: null,                                                           status: 'todo', priority: 'low',    assignee: 'test@example.com',      due: null },
    { title: 'App store screenshot refresh',                    description: null,                                                           status: 'todo', priority: 'low',    assignee: 'priya@example.com',     due: 33 },
  ]);

  // Notifications for test@example.com so the bell shows variety on first login.
  await addNotification(
    'test@example.com',
    'task.assigned',
    'You were assigned a task',
    'Build "Support tickets tab with live status" — in Customer Portal Revamp',
    { task_id: portalTasks[10], project_id: portal }
  );
  await addNotification(
    'test@example.com',
    'task.mentioned',
    'Arjun Kapoor mentioned you',
    'On "Role-based permissions middleware" — in Customer Portal Revamp',
    { task_id: portalTasks[8], project_id: portal }
  );
  await addNotification(
    'test@example.com',
    'task.commented',
    'Aarav Sharma commented',
    'On "Finalise landing page copy" — in Customer Portal Revamp',
    { task_id: portalTasks[4], project_id: portal }
  );
}
