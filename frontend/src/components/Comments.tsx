import {
  KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AtSign,
  CornerDownLeft,
  MessageSquare,
  Pencil,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { useProjectEvents } from '../hooks/useProjectEvents';
import { User } from '../types';
import { gradientFor, initialsOf } from '../utils/avatars';
import { timeAgo as relative } from '../utils/time';

export interface Comment {
  id: string;
  task_id: string;
  author_id: string;
  author_name: string;
  author_email: string;
  body: string;
  mentions: string[];
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
}

interface Props {
  taskId: string;
  projectId: string;
}

const COLLAPSE_THRESHOLD = 4;
const VISIBLE_TAIL = 3;

export default function Comments({ taskId, projectId }: Props) {
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    Promise.all([
      api<{ comments: Comment[] }>(`/tasks/${taskId}/comments`),
      api<{ users: User[] }>('/users'),
    ])
      .then(([c, u]) => {
        if (!mounted) return;
        setComments(c.comments);
        setUsers(u.users);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [taskId]);

  useProjectEvents(projectId, {
    onEvent: useCallback(
      (event) => {
        if (event.type === 'comment.created' && event.payload.comment.task_id === taskId) {
          setComments((prev) =>
            prev.find((c) => c.id === event.payload.comment.id)
              ? prev
              : [...prev, event.payload.comment]
          );
        } else if (
          event.type === 'comment.updated' &&
          event.payload.comment.task_id === taskId
        ) {
          setComments((prev) =>
            prev.map((c) => (c.id === event.payload.comment.id ? event.payload.comment : c))
          );
        } else if (
          event.type === 'comment.deleted' &&
          event.payload.task_id === taskId
        ) {
          setComments((prev) =>
            prev.map((c) =>
              c.id === event.payload.comment_id
                ? { ...c, body: '[removed]', deleted_at: new Date().toISOString() }
                : c
            )
          );
        }
      },
      [taskId]
    ),
  });

  const visible = useMemo(() => {
    if (showAll || comments.length <= COLLAPSE_THRESHOLD) return comments;
    return comments.slice(-VISIBLE_TAIL);
  }, [comments, showAll]);
  const hiddenCount = comments.length - visible.length;

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 mb-3">
        <MessageSquare className="w-4 h-4 text-fg/55" />
        <h4 className="text-sm font-semibold text-fg">Comments</h4>
        <span className="text-[11px] text-fg/45">{comments.length}</span>
      </div>

      {loading ? (
        <div className="text-xs text-fg/45 py-4 text-center">Loading…</div>
      ) : comments.length === 0 ? (
        <div className="text-center py-6 px-3 rounded-xl bg-fg/[0.02] border border-dashed border-fg/10">
          <div className="text-sm text-fg/55 font-medium">No comments yet</div>
          <div className="text-[11px] text-fg/40 mt-1">
            Add context, reference documentation, or @mention a teammate.
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="w-full text-[11px] text-fg/55 hover:text-fg py-1.5 rounded-md hover:bg-fg/5 transition-colors"
            >
              Show {hiddenCount} earlier comment{hiddenCount === 1 ? '' : 's'}
            </button>
          )}
          <AnimatePresence initial={false}>
            {visible.map((c) => (
              <motion.div
                key={c.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.15 }}
              >
                <CommentRow
                  comment={c}
                  isMine={c.author_id === user?.id}
                  users={users}
                  taskId={taskId}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      <div className="mt-4">
        <Composer taskId={taskId} users={users} currentUserId={user?.id} />
      </div>
    </div>
  );
}

function CommentRow({
  comment,
  isMine,
  users,
  taskId,
}: {
  comment: Comment;
  isMine: boolean;
  users: User[];
  taskId: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [saving, setSaving] = useState(false);
  const isDeleted = !!comment.deleted_at;

  async function save() {
    if (!draft.trim() || draft.trim() === comment.body.trim()) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await api(`/tasks/${taskId}/comments/${comment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          body: draft.trim(),
          mention_ids: extractMentionIds(draft, users),
        }),
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm('Delete this comment?')) return;
    await api(`/tasks/${taskId}/comments/${comment.id}`, { method: 'DELETE' });
  }

  return (
    <div
      className={`group flex gap-3 px-2 py-2 rounded-lg ${
        isDeleted ? 'opacity-60' : 'hover:bg-fg/[0.02]'
      }`}
    >
      <div
        className={`shrink-0 w-7 h-7 rounded-full bg-gradient-to-br ${gradientFor(
          comment.author_id
        )} flex items-center justify-center text-[10px] font-bold text-white`}
        title={comment.author_name}
      >
        {initialsOf(comment.author_name)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-[13px] font-semibold text-fg truncate">
            {comment.author_name}
            {isMine && <span className="text-fg/40 font-normal"> (you)</span>}
          </span>
          <span className="text-[10px] text-fg/45">{relative(comment.created_at)}</span>
          {comment.edited_at && !isDeleted && (
            <span className="text-[10px] text-fg/40 italic">edited</span>
          )}
          {isMine && !isDeleted && !editing && (
            <div className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setDraft(comment.body);
                  setEditing(true);
                }}
                className="text-fg/40 hover:text-fg p-1 rounded hover:bg-fg/5"
                title="Edit"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={remove}
                className="text-fg/40 hover:text-red-500 p-1 rounded hover:bg-fg/5"
                title="Delete"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
        {editing ? (
          <div className="space-y-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              className="w-full px-2 py-1.5 rounded-md bg-fg/[0.04] border border-fg/10 text-sm text-fg focus:outline-none focus:border-violet-400/60"
              autoFocus
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-xs text-fg/55 hover:text-fg px-2 py-1 rounded"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="text-xs font-medium px-3 py-1 rounded-md bg-violet-500 text-white hover:bg-violet-600 disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <CommentBody body={comment.body} mentions={comment.mentions} users={users} />
        )}
      </div>
    </div>
  );
}

function CommentBody({
  body,
  mentions,
  users,
}: {
  body: string;
  mentions: string[];
  users: User[];
}) {
  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const mentionNames = mentions
    .map((id) => userMap.get(id)?.name)
    .filter((x): x is string => !!x);
  return (
    <p className="text-[13px] text-fg/85 leading-relaxed whitespace-pre-wrap break-words">
      {renderInline(body, mentionNames)}
    </p>
  );
}

function renderInline(text: string, mentionNames: string[]) {
  const namesAlt = mentionNames
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const mentionRe = namesAlt ? new RegExp(`@(${namesAlt})\\b`, 'g') : null;

  const tokens: Array<{ type: 'text' | 'mention' | 'bold' | 'code' | 'link'; value: string }> = [
    { type: 'text', value: text },
  ];

  // Mention pass first so @bold doesn't tokenize as **bold**.
  if (mentionRe) {
    splitByRegex(tokens, mentionRe, (m) => ({ type: 'mention', value: m[1] }));
  }
  splitByRegex(tokens, /\*\*([^*]+)\*\*/g, (m) => ({ type: 'bold', value: m[1] }));
  splitByRegex(tokens, /`([^`]+)`/g, (m) => ({ type: 'code', value: m[1] }));
  splitByRegex(tokens, /(https?:\/\/[^\s]+)/g, (m) => ({ type: 'link', value: m[1] }));

  return tokens.map((t, i) => {
    switch (t.type) {
      case 'mention':
        return (
          <span
            key={i}
            className="inline-flex items-center px-1 py-px rounded text-[12px] font-semibold text-violet-700 dark:text-violet-200 bg-violet-500/15"
          >
            @{t.value}
          </span>
        );
      case 'bold':
        return <strong key={i} className="font-semibold">{t.value}</strong>;
      case 'code':
        return (
          <code
            key={i}
            className="px-1 py-px rounded bg-fg/[0.06] text-[12px] font-mono"
          >
            {t.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={i}
            href={t.value}
            target="_blank"
            rel="noreferrer"
            className="text-violet-600 dark:text-violet-300 underline decoration-violet-500/30 hover:decoration-violet-500"
          >
            {t.value}
          </a>
        );
      default:
        return <span key={i}>{t.value}</span>;
    }
  });
}

function splitByRegex<T extends { type: string; value: string }>(
  tokens: T[],
  regex: RegExp,
  produce: (m: RegExpExecArray) => T
): void {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'text') continue;
    const text = tokens[i].value;
    const out: T[] = [];
    let last = 0;
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      if (m.index > last) {
        out.push({ type: 'text', value: text.slice(last, m.index) } as T);
      }
      out.push(produce(m));
      last = m.index + m[0].length;
    }
    if (out.length > 0) {
      if (last < text.length) {
        out.push({ type: 'text', value: text.slice(last) } as T);
      }
      tokens.splice(i, 1, ...out);
      i += out.length - 1;
    }
  }
}

function Composer({
  taskId,
  users,
  currentUserId,
}: {
  taskId: string;
  users: User[];
  currentUserId?: string;
}) {
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mentionState, setMentionState] = useState<{
    open: boolean;
    query: string;
    start: number;
    highlight: number;
  } | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 240) + 'px';
  }, [body]);

  const filtered = useMemo(() => {
    if (!mentionState) return [];
    const q = mentionState.query.toLowerCase();
    return users
      .filter((u) => u.id !== currentUserId)
      .filter(
        (u) =>
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [mentionState, users, currentUserId]);

  function detectMention(value: string, caret: number) {
    const slice = value.slice(0, caret);
    const m = slice.match(/(?:^|\s)@([\w.\- ]{0,30})$/);
    if (!m) {
      setMentionState(null);
      return;
    }
    const start = slice.lastIndexOf('@');
    setMentionState({
      open: true,
      query: m[1],
      start,
      highlight: 0,
    });
  }

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    setBody(v);
    detectMention(v, e.target.selectionStart ?? v.length);
  }

  function pickMention(user: User) {
    if (!mentionState) return;
    const before = body.slice(0, mentionState.start);
    const after = body.slice(mentionState.start + 1 + mentionState.query.length);
    const inserted = `@${user.name} `;
    const next = before + inserted + after;
    setBody(next);
    setMentionState(null);
    requestAnimationFrame(() => {
      const pos = before.length + inserted.length;
      taRef.current?.focus();
      taRef.current?.setSelectionRange(pos, pos);
    });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (mentionState && filtered.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionState({
          ...mentionState,
          highlight: Math.min(mentionState.highlight + 1, filtered.length - 1),
        });
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionState({
          ...mentionState,
          highlight: Math.max(0, mentionState.highlight - 1),
        });
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        pickMention(filtered[mentionState.highlight]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionState(null);
        return;
      }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      submit();
    }
  }

  async function submit() {
    const trimmed = body.trim();
    if (!trimmed) return;
    setError(null);
    setSaving(true);
    try {
      await api(`/tasks/${taskId}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          body: trimmed,
          mention_ids: extractMentionIds(trimmed, users),
        }),
      });
      setBody('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="relative rounded-xl border border-fg/10 bg-fg/[0.02] focus-within:border-violet-400/50 focus-within:bg-fg/[0.04] transition-colors">
      <textarea
        ref={taRef}
        value={body}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder="Write a comment… use @ to mention, ⌘+Enter to send"
        rows={2}
        className="w-full bg-transparent px-3 py-2.5 text-sm text-fg placeholder-fg/40 focus:outline-none resize-none"
      />
      <div className="flex items-center justify-between px-2 pb-2 pt-1">
        <div className="text-[10px] text-fg/40 inline-flex items-center gap-1">
          <AtSign className="w-3 h-3" />
          mention · <span className="font-mono">**bold**</span> ·{' '}
          <span className="font-mono">`code`</span>
        </div>
        <div className="flex items-center gap-2">
          {error && <span className="text-[11px] text-red-500">{error}</span>}
          <button
            type="button"
            onClick={submit}
            disabled={!body.trim() || saving}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium bg-violet-500 text-white hover:bg-violet-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <CornerDownLeft className="w-3 h-3" />
            {saving ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>

      {mentionState && filtered.length > 0 && (
        <div className="absolute left-2 right-2 -top-2 -translate-y-full z-10 rounded-xl bg-bg-card border border-fg/10 shadow-2xl shadow-black/40 overflow-hidden">
          {filtered.map((u, i) => {
            const active = i === mentionState.highlight;
            return (
              <button
                key={u.id}
                type="button"
                onMouseEnter={() => setMentionState({ ...mentionState, highlight: i })}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickMention(u);
                }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-left ${
                  active ? 'bg-violet-500/15' : 'hover:bg-fg/[0.04]'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full bg-gradient-to-br ${gradientFor(u.id)} flex items-center justify-center text-[9px] font-bold text-white`}
                >
                  {initialsOf(u.name)}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] text-fg truncate">{u.name}</span>
                  <span className="block text-[10px] text-fg/45 truncate">{u.email}</span>
                </span>
                {active && <CornerDownLeft className="w-3 h-3 text-fg/45" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function extractMentionIds(body: string, users: User[]): string[] {
  const ids = new Set<string>();
  for (const u of users) {
    // Word-boundary match for the user's full name preceded by @.
    const escaped = u.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`@${escaped}\\b`);
    if (re.test(body)) ids.add(u.id);
  }
  return Array.from(ids);
}

