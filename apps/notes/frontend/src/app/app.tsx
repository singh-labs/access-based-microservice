import React, { useState, useEffect, useCallback } from 'react';
import { Navbar, Modal, Alert, LoadingSpinner, EmptyState } from '@gcp-portal/ui';
import './app.css';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Note {
  id: string;
  title: string;
  content: string;
  language: string;
  createdAt: string;
  updatedAt: string;
}

const LANGUAGES = [
  { value: 'plaintext',   label: 'Plaintext' },
  { value: 'bash',        label: 'Bash / Shell' },
  { value: 'javascript',  label: 'JavaScript' },
  { value: 'typescript',  label: 'TypeScript' },
  { value: 'python',      label: 'Python' },
  { value: 'sql',         label: 'SQL' },
  { value: 'yaml',        label: 'YAML' },
  { value: 'json',        label: 'JSON' },
  { value: 'go',          label: 'Go' },
  { value: 'rust',        label: 'Rust' },
];

// ─── Auth token resolution ────────────────────────────────────────────────────
//
// When embedded as an iframe inside the portal (same origin: localhost:8080),
// the portal stores its JWT in localStorage under 'portal_token'.
// Since iframe and parent share localStorage on the same origin, we can read it
// directly — no postMessage needed.
//
// When running standalone (Vite dev server on :4200), there is no portal token;
// the Vite proxy rewrites /api → /api/notes-api, and the backend accepts unauthenticated
// calls in dev mode (or auth is disabled).

function getAuthToken(): string | null {
  return localStorage.getItem('portal_token');
}

function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ─── App ─────────────────────────────────────────────────────────────────────

export function App() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteTitle, setDeleteTitle] = useState('');

  // Form state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [language, setLanguage] = useState('plaintext');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch('/api/notes', { headers: authHeaders() });
      if (res.ok) {
        setNotes(await res.json());
        setError('');
      } else if (res.status === 401) {
        setError('Session expired. Please log in again via the portal.');
      } else if (res.status === 403) {
        setError('You do not have viewer access to Notes. Contact an admin.');
      } else {
        setError('Failed to load notes.');
      }
    } catch {
      setError('Network error — could not reach the Notes service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchNotes(); }, [fetchNotes]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ title: title.trim(), content: content.trim(), language }),
      });
      if (res.status === 201) {
        setCreateOpen(false);
        setTitle('');
        setContent('');
        setLanguage('plaintext');
        await fetchNotes();
      } else if (res.status === 403) {
        setFormError('You need editor access to create notes.');
      } else {
        const err = await res.json().catch(() => ({ message: 'Unknown error' }));
        setFormError(err.message ?? 'Failed to create note.');
      }
    } catch {
      setFormError('Network error.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      const res = await fetch(`/api/notes/${deleteId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (res.status === 204) {
        await fetchNotes();
      } else if (res.status === 403) {
        setError('You need owner access to delete notes.');
      }
    } catch {
      setError('Network error deleting note.');
    } finally {
      setDeleteId(null);
      setDeleteTitle('');
    }
  };

  return (
    <div className="page">
      <Navbar title="Secure Snippets" />

      <main className="page__content">
        <div className="page__header">
          <h1 className="page__title">Code Snippets</h1>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => { setCreateOpen(true); setFormError(''); }}
          >
            + New Snippet
          </button>
        </div>

        {error && <Alert variant="error" message={error} />}

        {loading ? (
          <LoadingSpinner label="Loading snippets…" />
        ) : notes.length === 0 && !error ? (
          <EmptyState
            icon="📝"
            title="No snippets yet"
            description="Create your first snippet using the button above."
            action={
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setCreateOpen(true)}
              >
                Create Snippet
              </button>
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {notes.map((note) => (
              <article key={note.id} className="note-card">
                <div className="note-card__header">
                  <div>
                    <h3 className="note-card__title">{note.title}</h3>
                    <div className="note-card__meta">
                      <span className="lang-badge">{note.language}</span>
                      <span className="note-card__date">
                        {new Date(note.createdAt).toLocaleString(undefined, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                  </div>
                  <div className="note-card__actions">
                    <button
                      type="button"
                      className="note-card__delete"
                      title="Delete snippet"
                      aria-label={`Delete ${note.title}`}
                      onClick={() => { setDeleteId(note.id); setDeleteTitle(note.title); }}
                    >
                      🗑
                    </button>
                  </div>
                </div>
                <pre className="code-block"><code>{note.content}</code></pre>
              </article>
            ))}
          </div>
        )}
      </main>

      {/* Create Modal */}
      <Modal isOpen={createOpen} title="New Snippet" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }} noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="note-title">Title</label>
            <input
              id="note-title"
              type="text"
              className="form-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Kubernetes Health Check"
              required
              maxLength={200}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="note-language">Language</label>
            <select
              id="note-language"
              className="form-input"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="note-content">Content</label>
            <textarea
              id="note-content"
              className="form-input"
              style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '0.8rem', minHeight: 200 }}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste your code here…"
              required
              maxLength={50000}
            />
          </div>

          {formError && <Alert variant="error" message={formError} />}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" className="btn btn--ghost" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? 'Saving…' : 'Save Snippet'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal isOpen={!!deleteId} title="Delete Snippet" onClose={() => { setDeleteId(null); setDeleteTitle(''); }} size="sm">
        <p style={{ color: 'var(--color-text-2)', marginBottom: '1.5rem' }}>
          Are you sure you want to delete <strong style={{ color: 'var(--color-text)' }}>{deleteTitle}</strong>?
          This action cannot be undone.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
          <button type="button" className="btn btn--ghost" onClick={() => setDeleteId(null)}>Cancel</button>
          <button type="button" className="btn btn--danger" onClick={handleDelete}>Delete</button>
        </div>
      </Modal>
    </div>
  );
}

export default App;
