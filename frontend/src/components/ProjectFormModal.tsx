import { FormEvent, useEffect, useState } from 'react';
import Modal from './Modal';
import Spinner from './Spinner';
import { api, ApiError } from '../api/client';
import { Project } from '../types';

interface ProjectFormModalProps {
  open: boolean;
  onClose: () => void;
  project?: Project | null;
  onSaved: (project: Project) => void;
}

export default function ProjectFormModal({
  open,
  onClose,
  project,
  onSaved,
}: ProjectFormModalProps) {
  const isEdit = !!project;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setName(project?.name || '');
    setDescription(project?.description || '');
    setError(null);
    setFieldErrors({});
  }, [open, project]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSaving(true);
    try {
      const payload = { name, description: description || null };
      const saved = isEdit
        ? await api<Project>(`/projects/${project!.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await api<Project>('/projects', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      onSaved(isEdit ? saved : { ...saved, task_count: 0 });
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.fields) setFieldErrors(err.fields);
      } else {
        setError('Failed to save');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit project' : 'New project'}
      description={
        isEdit
          ? 'Update the project details below.'
          : 'Enter a project name and description. These can be updated later.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="input"
            placeholder="Enter project name"
            required
            autoFocus
            maxLength={200}
          />
          {fieldErrors.name && <p className="text-red-600 dark:text-red-400 text-xs mt-1">{fieldErrors.name}</p>}
        </div>
        <div>
          <label className="label">Description</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="input resize-none"
            placeholder="Brief project description"
            rows={3}
            maxLength={2000}
          />
        </div>

        {error && (
          <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-sm">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-ghost whitespace-nowrap">
            Cancel
          </button>
          <button type="submit" disabled={saving || !name.trim()} className="btn-primary whitespace-nowrap">
            {saving ? <Spinner size={16} /> : isEdit ? 'Save changes' : 'Create project'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
