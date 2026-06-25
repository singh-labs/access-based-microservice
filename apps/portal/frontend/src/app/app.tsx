import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Navbar, TileCard, TileGrid, Alert, LoadingSpinner, EmptyState, type UserInfo } from '@gcp-portal/ui';
import type { PermissionMatrix } from '@gcp-portal/permissions';
import { getEffectiveAppRole } from '@gcp-portal/permissions';
import './app.css';

// ─── Types ────────────────────────────────────────────────────────────────────

interface JWTUser {
  sub: string;
  email: string;
  permissions: PermissionMatrix;
}

interface ServiceInfo {
  id: string;
  name: string;
  path: string;
  description: string;
}

interface AdminUser {
  id: string;
  email: string;
  groups: string[];
}

// ─── Views ────────────────────────────────────────────────────────────────────
type View = 'dashboard' | 'admin';

// ─── Constants ───────────────────────────────────────────────────────────────

const ALL_SERVICES: (ServiceInfo & { appName?: string; icon: string })[] = [
  {
    id: 'srv-admin',
    name: 'Admin API Dashboard',
    // Served by admin-api-ui-frontend container via portal nginx proxy at /apps/admin/
    path: '/apps/admin/',
    icon: '🛡️',
    appName: 'adminAPI',
    description: 'Execute system operations: clear cache, upload logs, and run diagnostics.',
  },
  {
    id: 'srv-notes',
    name: 'Secure Snippets',
    // Served by notes-frontend container via portal nginx proxy at /apps/notes/
    path: '/apps/notes/',
    icon: '📝',
    appName: 'notes',
    description: 'Manage and share developer code snippets with your team.',
  },
  {
    id: 'srv-reports',
    name: 'Analytics Reports',
    // Served by reports-frontend container via portal nginx proxy at /apps/reports/
    path: '/apps/reports/',
    icon: '📊',
    appName: 'reports',
    description: 'View infrastructure costs, usage trends, and KPI dashboards.',
  },
];

// ─── Login Form ───────────────────────────────────────────────────────────────

function LoginForm({ onLogin }: { onLogin: (email: string, password: string) => Promise<string | null> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const err = await onLogin(email, password);
    if (err) setError(err);
    setSubmitting(false);
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-card__logo">GCP Portal</div>
        <p className="auth-card__subtitle">Sign in to access your services</p>

        <form onSubmit={handleSubmit} noValidate>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginBottom: '1.5rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="email">Email address</label>
              <input
                id="email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@portal.com"
                required
                autoComplete="email"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                className="form-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="current-password"
              />
            </div>
          </div>

          {error && <Alert variant="error" message={error} />}

          <button
            type="submit"
            className="btn btn--primary btn--full"
            disabled={submitting}
            style={{ marginTop: error ? '1rem' : 0 }}
          >
            {submitting ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <div style={{ marginTop: '1.5rem', padding: '1rem', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-md)', fontSize: '0.8rem', color: 'var(--color-text-3)', lineHeight: 1.6 }}>
          <strong style={{ color: 'var(--color-text-2)' }}>Test accounts</strong>
          <br />
          <span style={{ display: 'block', marginTop: '0.25rem' }}>admin@portal.com / <code>admin123</code></span>
          <span style={{ display: 'block' }}>viewer@portal.com / <code>view123</code></span>
          <span style={{ display: 'block' }}>editor@portal.com / <code>edit123</code></span>
          <span style={{ display: 'block' }}>owner@portal.com / <code>owner123</code></span>
        </div>
      </div>
    </div>
  );
}

// ─── Admin Panel ──────────────────────────────────────────────────────────────

function AdminPanel({ token }: { token: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [newGroup, setNewGroup] = useState('');
  const [saving, setSaving] = useState(false);

  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/users', { headers });
      if (res.ok) {
        setUsers(await res.json());
      } else {
        setError('Failed to load users.');
      }
    } catch {
      setError('Network error.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const addGroup = async () => {
    if (!selectedUser || !newGroup.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(newGroup.trim())}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId: selectedUser.id }),
      });
      if (res.ok) {
        setNewGroup('');
        await fetchUsers();
        // Refresh selected user state
        setSelectedUser(prev => prev ? { ...prev, groups: [...prev.groups, newGroup.trim()] } : null);
      }
    } catch {
      // silent
    } finally {
      setSaving(false);
    }
  };

  const removeGroup = async (userId: string, group: string) => {
    try {
      await fetch(`/api/admin/users/${encodeURIComponent(group)}/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers,
      });
      await fetchUsers();
      if (selectedUser?.id === userId) {
        setSelectedUser(prev => prev ? { ...prev, groups: prev.groups.filter(g => g !== group) } : null);
      }
    } catch {
      // silent
    }
  };

  if (loading) return <LoadingSpinner label="Loading users…" />;
  if (error) return <Alert variant="error" message={error} />;

  return (
    <div>
      <div className="page__header">
        <h1 className="page__title">User Management</h1>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* User List */}
        <div className="admin-section">
          <div className="admin-section__header">
            <span className="admin-section__title">Users ({users.length})</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelectedUser(u)}
                className="btn btn--ghost"
                style={{
                  justifyContent: 'flex-start',
                  padding: '0.65rem 0.85rem',
                  background: selectedUser?.id === u.id ? 'rgba(59, 130, 246, 0.1)' : undefined,
                  borderColor: selectedUser?.id === u.id ? 'rgba(59, 130, 246, 0.3)' : 'transparent',
                  borderWidth: 1,
                  borderStyle: 'solid',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '0.9rem', color: 'var(--color-text)', fontWeight: 500 }}>{u.email}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-3)' }}>{u.groups.length} group{u.groups.length !== 1 ? 's' : ''}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Group Management */}
        {selectedUser ? (
          <div className="admin-section">
            <div className="admin-section__header">
              <span className="admin-section__title">{selectedUser.email}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
              {selectedUser.groups.length === 0 ? (
                <span style={{ color: 'var(--color-text-3)', fontSize: '0.875rem' }}>No group memberships</span>
              ) : (
                selectedUser.groups.map((g) => (
                  <div key={g} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 0.75rem', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--glass-border)' }}>
                    <code style={{ fontSize: '0.8rem', color: 'var(--color-text-2)' }}>{g}</code>
                    <button
                      type="button"
                      className="btn btn--danger btn--sm"
                      onClick={() => removeGroup(selectedUser.id, g)}
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. eng_team.notes.editor"
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') addGroup(); }}
              />
              <button
                type="button"
                className="btn btn--primary"
                onClick={addGroup}
                disabled={saving || !newGroup.trim()}
                style={{ flexShrink: 0 }}
              >
                Add
              </button>
            </div>
          </div>
        ) : (
          <div className="admin-section" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 200 }}>
            <EmptyState icon="👈" title="Select a user" description="Choose a user from the list to manage their group memberships." />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── App Overlay (iframe embedding) ──────────────────────────────────────────

/**
 * AppOverlay renders the selected internal app in a full-screen iframe.
 *
 * Architecture:
 *   Browser → portal nginx → /apps/<name>/* → internal frontend container (nginx)
 *   The internal app's own /api/* calls go to its backend via its own nginx.
 *   The portal JWT is stored in localStorage under 'portal_token' so the
 *   internal apps can read it from the same origin via postMessage on load.
 */
function AppOverlay({ service, token, onClose }: {
  service: typeof ALL_SERVICES[0];
  token: string;
  onClose: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Send JWT to the embedded app once it has loaded.
  // The embedded app listens for { type: 'PORTAL_AUTH', token } messages.
  const handleIframeLoad = () => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'PORTAL_AUTH', token },
      window.location.origin,
    );
  };

  // Close on Escape key
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 1000,
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--color-bg)',
    }}>
      {/* Slim top bar with back button */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        padding: '0.5rem 1rem',
        background: 'var(--color-surface)',
        borderBottom: '1px solid var(--glass-border)',
        flexShrink: 0,
      }}>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={onClose}
          aria-label="Back to portal dashboard"
        >
          ← Back
        </button>
        <span style={{ fontSize: '0.85rem', color: 'var(--color-text-3)' }}>
          {service.icon} {service.name}
        </span>
        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-3)', marginLeft: 'auto' }}>
          Press <kbd style={{ padding: '0 4px', border: '1px solid var(--glass-border)', borderRadius: 3 }}>Esc</kbd> to close
        </span>
      </div>

      {/* Embedded app iframe — same origin via nginx proxy */}
      {/* ?_v= cache-buster ensures the latest index.html is always fetched */}
      <iframe
        ref={iframeRef}
        src={`${service.path}?_v=${Date.now()}`}
        onLoad={handleIframeLoad}
        title={service.name}
        style={{
          flex: 1,
          border: 'none',
          width: '100%',
        }}
        allow="same-origin"
      />
    </div>
  );
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

function Dashboard({ user, token, onOpenApp }: {
  user: JWTUser;
  token: string;
  onOpenApp: (svc: typeof ALL_SERVICES[0]) => void;
}) {
  const permissions = user.permissions;

  const visibleServices = ALL_SERVICES.filter((svc) => {
    if (permissions.isAdmin) return true;
    if (!svc.appName) return false;
    const role = getEffectiveAppRole(permissions, svc.appName as 'adminAPI' | 'notes' | 'reports' | 'portal');
    return role !== null;
  });

  const getRoleForService = (svc: typeof ALL_SERVICES[0]): string | null => {
    if (permissions.isAdmin) return 'admin';
    if (!svc.appName) return null;
    return getEffectiveAppRole(permissions, svc.appName as 'adminAPI' | 'notes' | 'reports' | 'portal');
  };

  return (
    <div>
      <div className="page__header">
        <h1 className="page__title">
          Welcome back, <span style={{ color: 'var(--color-primary)' }}>{user.email.split('@')[0]}</span>
        </h1>
        {permissions.isAdmin && (
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-3)' }}>
            You have <strong style={{ color: 'var(--color-role-admin)' }}>admin</strong> access to all services.
          </span>
        )}
      </div>

      {visibleServices.length === 0 ? (
        <EmptyState
          icon="🔒"
          title="No services available"
          description="Your account has no service permissions yet. Ask an admin to grant you access."
        />
      ) : (
        <TileGrid columns={3}>
          {visibleServices.map((svc) => {
            const role = getRoleForService(svc);
            return (
              <TileCard
                key={svc.id}
                icon={svc.icon}
                title={svc.name}
                description={svc.description}
                badge={role ?? undefined}
                onClick={() => onOpenApp(svc)}
              />
            );
          })}
        </TileGrid>
      )}
    </div>
  );
}

// ─── App Root ─────────────────────────────────────────────────────────────────

export function App() {
  const [user, setUser] = useState<JWTUser | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('portal_token'));
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>('dashboard');
  // activeApp: which internal app tile was clicked — drives AppOverlay rendering
  const [activeApp, setActiveApp] = useState<typeof ALL_SERVICES[0] | null>(null);

  // Verify stored token on mount
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          setUser(await res.json());
        } else {
          localStorage.removeItem('portal_token');
          setToken(null);
        }
      } catch {
        // network error — keep token, let user retry manually
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const handleLogin = async (email: string, password: string): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        const data = await res.json();
        localStorage.setItem('portal_token', data.token);
        setToken(data.token);
        setUser(data.user);
        return null;
      }
      const err = await res.json();
      return err.message ?? 'Login failed';
    } catch {
      return 'Network error — please try again';
    }
  };

  const handleLogout = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { /* silent */ }
    localStorage.removeItem('portal_token');
    setToken(null);
    setUser(null);
    setView('dashboard');
  };

  if (loading) {
    return <LoadingSpinner label="Authenticating…" />;
  }

  if (!user) {
    return <LoginForm onLogin={handleLogin} />;
  }

  const userInfo: UserInfo = {
    email: user.email,
    permissions: user.permissions,
  };

  return (
    <div className="page">
      <Navbar
        title="GCP Portal"
        user={userInfo}
        onLogout={handleLogout}
        actions={
          user.permissions.isAdmin ? (
            <nav style={{ display: 'flex', gap: '0.25rem' }}>
              <button
                type="button"
                className={`btn btn--sm ${view === 'dashboard' ? 'btn--primary' : 'btn--ghost'}`}
                onClick={() => setView('dashboard')}
              >
                Dashboard
              </button>
              <button
                type="button"
                className={`btn btn--sm ${view === 'admin' ? 'btn--primary' : 'btn--ghost'}`}
                onClick={() => setView('admin')}
              >
                Admin
              </button>
            </nav>
          ) : undefined
        }
      />

      <main className="page__content">
        {view === 'dashboard' && (
          <Dashboard
            user={user}
            token={token!}
            onOpenApp={(svc) => setActiveApp(svc)}
          />
        )}
        {view === 'admin' && user.permissions.isAdmin && <AdminPanel token={token!} />}
      </main>

      {/* Full-screen app overlay — rendered outside <main> so it covers the navbar too */}
      {activeApp && (
        <AppOverlay
          service={activeApp}
          token={token!}
          onClose={() => setActiveApp(null)}
        />
      )}
    </div>
  );
}

export default App;
