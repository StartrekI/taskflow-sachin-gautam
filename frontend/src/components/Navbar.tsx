import { Link, NavLink } from 'react-router-dom';
import { CalendarDays, FolderKanban, LogOut, Moon, Search, Sparkles, Sun, Sunrise } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import NotificationCenter from './NotificationCenter';
import { initialsOf } from '../utils/avatars';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();

  const initials = user ? initialsOf(user.name) : '';

  return (
    <>
    <nav className="sticky top-0 z-40 backdrop-blur-xl bg-bg/70 border-b border-fg/5">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
        <div className="flex items-center gap-6 min-w-0">
          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 group shrink-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center shadow-glow group-hover:scale-105 transition-transform">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <span className="hidden sm:inline text-base sm:text-lg font-bold tracking-tight">TaskFlow</span>
          </Link>

          {user && (
            <div className="hidden md:flex items-center gap-1">
              <NavTab to="/today" icon={<Sunrise className="w-4 h-4" />} label="Today" />
              <NavTab to="/" icon={<FolderKanban className="w-4 h-4" />} label="Projects" exact />
              <NavTab to="/calendar" icon={<CalendarDays className="w-4 h-4" />} label="Calendar" />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {user && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('tf:open-palette'))}
              className="hidden md:inline-flex items-center gap-2 h-9 pl-3 pr-2 rounded-xl bg-fg/5 hover:bg-fg/10 border border-fg/10 hover:border-fg/20 text-sm text-fg/55 hover:text-fg transition-colors"
              title="Search anything (⌘K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Search</span>
              <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-fg/5 border border-fg/10 text-fg/50">
                ⌘K
              </kbd>
            </button>
          )}
          {user && <NotificationCenter />}
          <button
            onClick={toggle}
            className="relative w-9 h-9 rounded-xl glass glass-hover flex items-center justify-center overflow-hidden"
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label="toggle theme"
          >
            <AnimatePresence mode="wait" initial={false}>
              {theme === 'dark' ? (
                <motion.div
                  key="moon"
                  initial={{ rotate: -90, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={{ rotate: 90, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <Moon className="w-4 h-4 text-violet-600 dark:text-violet-300" />
                </motion.div>
              ) : (
                <motion.div
                  key="sun"
                  initial={{ rotate: 90, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={{ rotate: -90, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <Sun className="w-4 h-4 text-amber-500" />
                </motion.div>
              )}
            </AnimatePresence>
          </button>

          {user && (
            <>
              <div className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-xl glass">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500/80 to-pink-500/80 flex items-center justify-center text-xs font-bold text-white">
                  {initials}
                </div>
                <div className="text-sm">
                  <div className="text-fg font-medium leading-tight">{user.name}</div>
                  <div className="text-fg/40 text-xs leading-tight">{user.email}</div>
                </div>
              </div>
              <div
                className="sm:hidden flex items-center gap-1.5 pl-1 pr-2 h-9 rounded-xl bg-fg/5 border border-fg/10 shrink-0 max-w-[120px]"
                title={`${user.name} (${user.email})`}
              >
                <div className="w-6 h-6 rounded-md bg-gradient-to-br from-violet-500/80 to-pink-500/80 flex items-center justify-center text-[10px] font-bold text-white shrink-0">
                  {initials}
                </div>
                <span className="text-[11px] font-medium text-fg truncate">
                  {user.name.split(' ')[0]}
                </span>
              </div>
              <button
                onClick={logout}
                className="btn-ghost"
                title="Sign out"
                aria-label="sign out"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          )}
        </div>
      </div>
    </nav>

    {user && (
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 backdrop-blur-xl bg-bg/85 border-t border-fg/10 pb-[env(safe-area-inset-bottom)]"
        aria-label="Primary"
      >
        <div className="grid grid-cols-4 h-16">
          <MobileTab to="/today" icon={<Sunrise className="w-5 h-5" />} label="Today" />
          <MobileTab to="/" icon={<FolderKanban className="w-5 h-5" />} label="Projects" exact />
          <MobileTab to="/calendar" icon={<CalendarDays className="w-5 h-5" />} label="Calendar" />
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('tf:open-palette'))}
            className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-fg/55 hover:text-fg transition-colors"
          >
            <Search className="w-5 h-5" />
            Search
          </button>
        </div>
      </nav>
    )}
    </>
  );
}

function MobileTab({
  to,
  icon,
  label,
  exact = false,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  exact?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={exact}
      className={({ isActive }) =>
        `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
          isActive ? 'text-violet-600 dark:text-violet-300' : 'text-fg/55 hover:text-fg'
        }`
      }
    >
      {icon}
      {label}
    </NavLink>
  );
}

function NavTab({
  to,
  icon,
  label,
  exact = false,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  exact?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={exact}
      className={({ isActive }) =>
        `inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-sm font-medium transition-colors ${
          isActive
            ? 'text-fg bg-fg/5'
            : 'text-fg/55 hover:text-fg hover:bg-fg/5'
        }`
      }
    >
      {icon}
      {label}
    </NavLink>
  );
}
