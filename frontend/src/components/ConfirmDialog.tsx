import { ReactNode, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from './Modal';
import Spinner from './Spinner';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'default';
}

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'danger',
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-md">
      <div className="flex items-start gap-4">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            tone === 'danger'
              ? 'bg-red-500/10 text-red-600 dark:text-red-300'
              : 'bg-violet-500/10 text-violet-600 dark:text-violet-300'
          }`}
        >
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-fg">{title}</h3>
          <div className="text-sm text-fg/55 mt-1.5 leading-relaxed">{description}</div>
        </div>
      </div>

      <div className="flex justify-end gap-2 mt-6">
        <button type="button" onClick={onClose} disabled={busy} className="btn-ghost whitespace-nowrap">
          Cancel
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={busy}
          className={`${tone === 'danger' ? 'btn-danger' : 'btn-primary'} whitespace-nowrap`}
        >
          {busy ? <Spinner size={16} /> : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
