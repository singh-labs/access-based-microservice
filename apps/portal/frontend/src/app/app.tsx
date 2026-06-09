import React, { useState, useEffect } from 'react';
import './app.css';

// Type definitions matching the backend
interface UserProfile {
  id: string;
  email: string;
  roles: string[];
}

interface ServiceInfo {
  id: string;
  name: string;
  path: string;
  description: string;
}

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('portal_token'));
  const [loading, setLoading] = useState(true);
  const [services, setServices] = useState<ServiceInfo[]>([]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const fetchServices = async (authToken: string) => {
    try {
      const res = await fetch('/api/services', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setServices(data);
      }
    } catch {
      console.error('Failed to fetch services');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('portal_token');
    setToken(null);
    setUser(null);
    setServices([]);
  };

  // Check auth status on mount or token change
  useEffect(() => {
    if (!token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false);
      return;
    }

    const verifyAuth = async () => {
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const userData = await res.json();
          setUser(userData);
          fetchServices(token);
        } else {
          handleLogout();
        }
      } catch {
        handleLogout();
      } finally {
        setLoading(false);
      }
    };

    verifyAuth();
  }, [token]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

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
      } else {
        const errData = await res.json();
        setError(errData.message || 'Login failed');
      }
    } catch {
      setError('Network error occurred');
    }
  };

  if (loading) {
    return (
      <div className="auth-container">
        <div className="glass-panel" style={{ padding: '2rem' }}>
          Loading...
        </div>
      </div>
    );
  }

  // --- LOGIN VIEW ---
  if (!user) {
    return (
      <div className="auth-container">
        <div className="glass-panel login-card">
          <h1>Central Portal</h1>
          <p>Sign in to access your services</p>

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label>Email Address</label>
              <input
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@portal.com"
                required
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                className="form-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>

            <button type="submit" className="btn btn-primary">
              Sign In
            </button>

            {error && <div className="error-msg">{error}</div>}
          </form>
        </div>
      </div>
    );
  }

  // --- DASHBOARD VIEW ---
  return (
    <div className="dashboard">
      <div className="header">
        <h1>
          Welcome back, <span style={{ color: 'var(--primary)' }}>{user.email.split('@')[0]}</span>
        </h1>
        <div className="user-info">
          <span className="user-email">{user.email}</span>
          <button className="btn btn-danger" onClick={handleLogout}>
            Log Out
          </button>
        </div>
      </div>

      <div className="services-grid">
        {services.map((svc) => (
          <a key={svc.id} href={svc.path} className="glass-panel service-card">
            <div className="service-icon">
              {svc.id === 'srv-admin' ? '🛡️' : svc.id === 'srv-notes' ? '📝' : '📊'}
            </div>
            <h3>{svc.name}</h3>
            <p>{svc.description}</p>
            <div className="service-arrow">
              Launch App <span>→</span>
            </div>
          </a>
        ))}
        {services.length === 0 && (
          <div style={{ color: 'var(--text-muted)' }}>No services available for your role.</div>
        )}
      </div>
    </div>
  );
}

export default App;
