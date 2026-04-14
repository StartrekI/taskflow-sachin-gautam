import { ReactNode } from 'react';
import { motion } from 'framer-motion';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export default function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center text-center py-16 px-6"
    >
      <div className="relative mb-5">
        <div className="absolute inset-0 bg-violet-500/20 blur-2xl rounded-full" />
        <div className="relative w-16 h-16 rounded-2xl glass-strong flex items-center justify-center text-fg/60">
          {icon}
        </div>
      </div>
      <h3 className="text-lg font-semibold text-fg mb-1.5">{title}</h3>
      <p className="text-sm text-fg/50 max-w-xs mb-6">{description}</p>
      {action}
    </motion.div>
  );
}
