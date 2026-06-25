import React, { useState, useEffect, useCallback } from 'react';
import { Navbar, TileCard, TileGrid, Modal, Alert, LoadingSpinner, EmptyState } from '@gcp-portal/ui';
import './app.css';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ActionParam {
  name: string;
  type: string;
  required: boolean;
}

interface AdminAction {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  icon: string;
  params: ActionParam[];
}

interface ActionResult {
  status: number;
  data: unknown;
}

// ─── Auth token resolution ────────────────────────────────────────────────────
// Same-origin iframes share localStorage with the parent portal.
// The portal stores its JWT under 'portal_token'.
function getAuthToken(): string | null {
  return localStorage.getItem('portal_token');
}

function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ─── App ─────────────────────────────────────────────────────────────────────

export function App() {
  const [actions, setActions] = useState<AdminAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedAction, setSelectedAction] = useState<AdminAction | null>(null);
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ActionResult | null>(null);
  const [executing, setExecuting] = useState(false);

  const fetchActions = useCallback(async () => {
    try {
      const res = await fetch('/api/actions', { headers: authHeaders() });
      if (res.ok) {
        setActions(await res.json());
      } else if (res.status === 403) {
        setError('Access denied: you do not have viewer access to the Admin API.');
      } else if (res.status === 401) {
        setError('Session expired. Please log in again via the portal.');
      } else {
        setError('Failed to load actions.');
      }
    } catch {
      setError('Network error — could not reach the Admin API service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchActions(); }, [fetchActions]);

  const openAction = (action: AdminAction) => {
    setSelectedAction(action);
    setParamValues({});
    setResult(null);
  };

  const closeModal = () => {
    setSelectedAction(null);
    setResult(null);
  };

  const handleExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAction) return;
    setExecuting(true);
    setResult(null);
    try {
      const res = await fetch(selectedAction.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(paramValues),
      });
      const data = await res.json().catch(() => ({}));
      setResult({ status: res.status, data });
    } catch {
      setResult({ status: 0, data: { message: 'Network error executing action' } });
    } finally {
      setExecuting(false);
    }
  };

  const isSuccess = result && result.status >= 200 && result.status < 300;

  return (
    <div className="page">
      <Navbar title="Admin Dashboard" />

      <main className="page__content">
        <div className="page__header">
          <h1 className="page__title">System Actions</h1>
        </div>

        {error && <Alert variant="error" message={error} />}

        {loading ? (
          <LoadingSpinner label="Loading actions…" />
        ) : actions.length === 0 && !error ? (
          <EmptyState icon="🛡️" title="No actions available" description="You may not have permission to see any system actions." />
        ) : (
          <TileGrid columns={2}>
            {actions.map((action) => (
              <TileCard
                key={action.id}
                icon={action.icon}
                title={action.name}
                description={action.description}
                onClick={() => openAction(action)}
              />
            ))}
          </TileGrid>
        )}
      </main>

      <Modal
        isOpen={!!selectedAction}
        title={selectedAction?.name ?? ''}
        onClose={closeModal}
      >
        {selectedAction && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <p style={{ color: 'var(--color-text-2)', fontSize: '0.9rem' }}>
              {selectedAction.description}
            </p>

            <form onSubmit={handleExecute} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }} noValidate>
              {selectedAction.params.map((param) => (
                <div key={param.name} className="form-group">
                  <label className="form-label" htmlFor={`param-${param.name}`}>
                    {param.name}
                    {param.required && <span style={{ color: 'var(--color-error)', marginLeft: 4 }}>*</span>}
                  </label>
                  <input
                    id={`param-${param.name}`}
                    type="text"
                    className="form-input"
                    required={param.required}
                    value={paramValues[param.name] ?? ''}
                    onChange={(e) => setParamValues({ ...paramValues, [param.name]: e.target.value })}
                    placeholder={`Enter ${param.name}`}
                  />
                </div>
              ))}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button type="button" className="btn btn--ghost" onClick={closeModal}>Cancel</button>
                <button type="submit" className="btn btn--primary" disabled={executing}>
                  {executing ? 'Executing…' : 'Execute'}
                </button>
              </div>
            </form>

            {result && (
              <div className={`result-panel ${isSuccess ? 'result-panel--success' : 'result-panel--error'}`}>
                <div className="result-status">
                  {isSuccess ? '✔ Success' : '✖ Error'} — HTTP {result.status}
                </div>
                {JSON.stringify(result.data, null, 2)}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default App;
