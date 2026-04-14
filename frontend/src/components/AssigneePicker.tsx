import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, UserRound, X } from 'lucide-react';
import { api } from '../api/client';
import { User } from '../types';

interface AssigneePickerProps {
  value: string | null;
  onChange: (userId: string | null) => void;
}

function initialsOf(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

interface DropdownPos {
  top: number;
  left: number;
  width: number;
  openUp: boolean;
}

const DROPDOWN_HEIGHT = 320;
const DROPDOWN_GAP = 8;

export default function AssigneePicker({ value, onChange }: AssigneePickerProps) {
  const [users, setUsers] = useState<User[] | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<DropdownPos | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    api<{ users: User[] }>('/users')
      .then((res) => {
        if (mounted) setUsers(res.users);
      })
      .catch(() => {
        if (mounted) setUsers([]);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [open]);

  const computePos = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < DROPDOWN_HEIGHT && spaceAbove > spaceBelow;
    setPos({
      top: openUp ? rect.top - DROPDOWN_GAP : rect.bottom + DROPDOWN_GAP,
      left: rect.left,
      width: rect.width,
      openUp,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    computePos();
    const handler = () => computePos();
    window.addEventListener('resize', handler);
    window.addEventListener('scroll', handler, true);
    return () => {
      window.removeEventListener('resize', handler);
      window.removeEventListener('scroll', handler, true);
    };
  }, [open, computePos]);

  const selected = useMemo(() => users?.find((u) => u.id === value) ?? null, [users, value]);
  const filtered = useMemo(() => {
    if (!users) return [];
    if (!query.trim()) return users;
    const q = query.toLowerCase();
    return users.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, query]);

  const handleToggle = () => setOpen((o) => !o);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        className="input flex items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 min-w-0">
          {selected ? (
            <>
              <span className="w-5 h-5 rounded-md bg-gradient-to-br from-violet-500/80 to-pink-500/80 flex items-center justify-center text-[9px] font-bold text-white shrink-0">
                {initialsOf(selected.name)}
              </span>
              <span className="truncate text-fg">{selected.name}</span>
            </>
          ) : (
            <span className="flex items-center gap-2 text-fg/40">
              <UserRound className="w-4 h-4" />
              Unassigned
            </span>
          )}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-fg/40 shrink-0" />
      </button>

      {selected && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange(null);
          }}
          className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-fg/10 hover:bg-fg/25 flex items-center justify-center text-fg/60"
          aria-label="clear assignee"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}

      {open && pos &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: pos.width,
              transform: pos.openUp ? 'translateY(-100%)' : undefined,
              zIndex: 100,
            }}
            className="rounded-xl bg-bg-card border border-fg/10 shadow-2xl shadow-black/40 overflow-hidden"
          >
            <div className="px-3 py-2 border-b border-fg/10 bg-fg/[0.02]">
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search people…"
                className="w-full px-2 py-1 bg-transparent text-sm text-fg placeholder-fg/40 focus:outline-none"
              />
            </div>
            <div className="max-h-60 overflow-y-auto py-1">
              {users === null ? (
                <div className="px-3 py-3 text-xs text-fg/50 text-center">Loading…</div>
              ) : filtered.length === 0 ? (
                <div className="px-3 py-3 text-xs text-fg/50 text-center">No matches</div>
              ) : (
                filtered.map((u) => {
                  const isSelected = u.id === value;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        onChange(u.id);
                        setOpen(false);
                        setQuery('');
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors ${
                        isSelected ? 'bg-violet-500/10' : 'hover:bg-fg/5'
                      }`}
                    >
                      <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center text-[11px] font-bold text-white shrink-0">
                        {initialsOf(u.name)}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-fg truncate leading-tight">{u.name}</span>
                        <span className="block text-[11px] text-fg/50 truncate leading-tight mt-0.5">{u.email}</span>
                      </span>
                      {isSelected && <Check className="w-4 h-4 text-violet-500 dark:text-violet-300 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
