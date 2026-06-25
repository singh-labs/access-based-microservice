import express, { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { createProxyMiddleware, type Options as ProxyOptions, type RequestHandler } from 'http-proxy-middleware';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';

import { signToken, requireAuth, type AuthenticatedRequest } from '@gcp-portal/auth';
import { buildPermissionMatrix, hasAppAccess, type JWTPayload } from '@gcp-portal/permissions';
import type { PortalApi } from '@gcp-portal/api-types';

// ─── Types ────────────────────────────────────────────────────────────────────

type ServiceInfo = PortalApi.components['schemas']['ServiceInfo'];

interface SeedUser {
  id: string;
  email: string;
  passwordHash: string;
  groups: string[];
}

// ─── Config ───────────────────────────────────────────────────────────────────

const HOST = process.env.HOST ?? '0.0.0.0';
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;

/**
 * Internal service URLs — injected by Docker Compose / K8s env vars.
 * These should NEVER be hardcoded to localhost in production.
 */
const ADMIN_API_URL  = process.env.ADMIN_API_BACKEND_URL  ?? 'http://localhost:3001';
const NOTES_API_URL  = process.env.NOTES_BACKEND_URL      ?? 'http://localhost:3002';

// ─── App Bootstrap ────────────────────────────────────────────────────────────

const app = express();
app.use(express.json());
app.use(cookieParser());

// ─── Seed Users ───────────────────────────────────────────────────────────────

const seedUsersPath = path.join(__dirname, 'data', 'seed-users.json');
let users: SeedUser[] = [];

try {
  const raw = fs.readFileSync(seedUsersPath, 'utf8');
  users = JSON.parse(raw) as SeedUser[];
} catch (err) {
  console.error('[portal] Failed to load seed-users.json:', err);
  process.exit(1);
}

/** Persist in-memory user changes back to seed file (dev only — no DB) */
const persistUsers = () => {
  try {
    fs.writeFileSync(seedUsersPath, JSON.stringify(users, null, 2), 'utf8');
  } catch (err) {
    console.error('[portal] Failed to persist users:', err);
  }
};

// ─── Auth Routes ──────────────────────────────────────────────────────────────

app.post('/api/auth/login', async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body as { email?: string; password?: string };

  if (!email || !password) {
    res.status(400).json({ message: 'Email and password are required' });
    return;
  }

  const user = users.find((u) => u.email === email);

  // Constant-time comparison via bcrypt even when user is not found
  const hashToCompare = user?.passwordHash ?? '$2b$10$invalid-hash-for-timing-safety';
  const match = await bcrypt.compare(password, hashToCompare);

  if (!user || !match) {
    res.status(401).json({ message: 'Invalid email or password' });
    return;
  }

  const permissions = buildPermissionMatrix(user.groups);
  const payload: Omit<JWTPayload, 'iat' | 'exp'> = {
    sub: user.id,
    email: user.email,
    permissions,
  };

  const token = signToken(payload);

  res.cookie('portal_jwt', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 8 * 60 * 60 * 1000, // 8 hours
  });

  res.status(200).json({ message: 'Login successful', token, user: { ...payload, iat: 0, exp: 0 } });
});

app.post('/api/auth/logout', (_req: Request, res: Response) => {
  res.clearCookie('portal_jwt');
  res.status(204).send();
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json(req.user);
});

// ─── Services Route ───────────────────────────────────────────────────────────

app.get('/api/services', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { permissions } = req.user!;

  const allServices: (ServiceInfo & { appKey: 'adminAPI' | 'notes' | 'reports' })[] = [
    { id: 'srv-admin',   name: 'Admin API Dashboard', path: '/api/admin-api', appKey: 'adminAPI', description: 'System operations: cache, logs, service restarts, diagnostics.' },
    { id: 'srv-notes',   name: 'Secure Snippets',     path: '/api/notes-api', appKey: 'notes',    description: 'Manage and share developer code snippets.' },
    { id: 'srv-reports', name: 'Analytics Reports',   path: '/reports',        appKey: 'reports',  description: 'Infrastructure cost and usage dashboards.' },
  ];

  const visible = allServices.filter((s) =>
    permissions.isAdmin || hasAppAccess(permissions, s.appKey, 'viewer')
  );

  res.json(visible);
});

// ─── Proxy Middleware Factory ──────────────────────────────────────────────────

/**
 * Creates a proxy middleware that:
 * 1. Injects X-User-Email + X-User-Permissions headers
 * 2. Rewrites the path prefix
 * 3. Forwards to the internal service
 */
function makeProxy(target: string): RequestHandler {
  const options: ProxyOptions = {
    target,
    changeOrigin: true,
    // When Express mounts middleware at '/api/notes-api', it strips that prefix
    // from req.url before the middleware sees it. So the proxy receives '/notes'
    // not '/api/notes-api/notes'. We prepend '/api' to restore the full path
    // that the downstream backend expects (e.g. '/api/notes', '/api/actions').
    pathRewrite: (path) => `/api${path}`,
    on: {
      proxyReq: (proxyReq, req) => {
        const authReq = req as AuthenticatedRequest;
        if (authReq.user) {
          proxyReq.setHeader('X-User-Email', authReq.user.email);
          proxyReq.setHeader('X-User-Permissions', JSON.stringify(authReq.user.permissions));
        }
        // Re-stream body (required when body-parser has already consumed the stream)
        if (authReq.body && Object.keys(authReq.body).length > 0) {
          const body = JSON.stringify(authReq.body);
          proxyReq.setHeader('Content-Type', 'application/json');
          proxyReq.setHeader('Content-Length', Buffer.byteLength(body));
          proxyReq.write(body);
        }
      },
    },
  };
  return createProxyMiddleware(options);
}

/**
 * makeDirectProxy — for routes where the browser's full request path IS exactly
 * the path the downstream backend expects.
 *
 * e.g. Browser sends GET /api/notes → downstream notes-backend expects GET /api/notes
 *
 * Unlike makeProxy, this does NOT prepend '/api' because the browser already sent
 * the correct full path and we use req.originalUrl (pre-strip) via pathRewrite.
 */
function makeDirectProxy(target: string): RequestHandler {
  const options: ProxyOptions = {
    target,
    changeOrigin: true,
    // Express strips the mount prefix from req.url. We use originalUrl to recover
    // the full path the browser originally requested.
    pathRewrite: (_path, req) => (req as Request & { originalUrl: string }).originalUrl.split('?')[0],
    on: {
      proxyReq: (proxyReq, req) => {
        const authReq = req as AuthenticatedRequest;
        if (authReq.user) {
          proxyReq.setHeader('X-User-Email', authReq.user.email);
          proxyReq.setHeader('X-User-Permissions', JSON.stringify(authReq.user.permissions));
        }
        if (authReq.body && Object.keys(authReq.body).length > 0) {
          const body = JSON.stringify(authReq.body);
          proxyReq.setHeader('Content-Type', 'application/json');
          proxyReq.setHeader('Content-Length', Buffer.byteLength(body));
          proxyReq.write(body);
        }
      },
    },
  };
  return createProxyMiddleware(options);
}


// ─── Proxy Routes ─────────────────────────────────────────────────────────────
//
// Two sets of routes serve two different callers:
//
// 1. Portal-prefixed routes (/api/notes-api, /api/admin-api)
//    Used by: portal curl tests, external tooling that knows the portal conventions.
//
// 2. App-native routes (/api/notes, /api/actions, /api/upload-logs, etc.)
//    Used by: the internal apps' own fetch() calls when running inside an iframe.
//    These apps call their own /api/* paths — the same paths they use in local dev
//    where Vite's proxy rewrites /api → /api/notes-api.  In the iframe context
//    they are on the portal origin (localhost:8080), so the portal must handle them.

// Portal-prefixed routes (backward compat)
app.use('/api/admin-api', requireAuth, makeProxy(ADMIN_API_URL));
app.use('/api/notes-api', requireAuth, makeProxy(NOTES_API_URL));

// App-native routes — used by iframe-embedded apps
// These use makeDirectProxy which reconstructs the full path from req.originalUrl,
// avoiding the empty-path issue when the mount prefix equals the full request path.
app.use('/api/notes',           requireAuth, makeDirectProxy(NOTES_API_URL));
app.use('/api/actions',         requireAuth, makeDirectProxy(ADMIN_API_URL));
app.use('/api/upload-logs',     requireAuth, makeDirectProxy(ADMIN_API_URL));
app.use('/api/clear-cache',     requireAuth, makeDirectProxy(ADMIN_API_URL));
app.use('/api/restart-service', requireAuth, makeDirectProxy(ADMIN_API_URL));
app.use('/api/run-diagnostic',  requireAuth, makeDirectProxy(ADMIN_API_URL));


// ─── Admin Panel Middleware ───────────────────────────────────────────────────

const requireAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: express.NextFunction
): void => {
  requireAuth(req, res, () => {
    if (req.user?.permissions.isAdmin) {
      next();
    } else {
      res.status(403).json({ message: 'Forbidden: Admin access required' });
    }
  });
};

// ─── Admin Panel API ──────────────────────────────────────────────────────────

/** List all users (admin only) */
app.get('/api/admin/users', requireAdmin, (_req: Request, res: Response) => {
  const safeUsers = users.map(({ id, email, groups }) => ({ id, email, groups }));
  res.json(safeUsers);
});

/** List members of a specific group */
app.get('/api/admin/users/:group', requireAdmin, (req: Request, res: Response) => {
  const group = req.params['group'] as string;
  const members = users
    .filter((u) => u.groups.includes(group))
    .map(({ id, email }) => ({ id, email }));
  res.json(members);
});

/** Add a user to a group */
app.post('/api/admin/users/:group', requireAdmin, (req: Request, res: Response): void => {
  const group = req.params['group'] as string;
  const { userId } = req.body as { userId?: string };

  if (!userId) {
    res.status(400).json({ message: 'userId is required' });
    return;
  }

  const user = users.find((u) => u.id === userId);
  if (!user) {
    res.status(404).json({ message: 'User not found' });
    return;
  }

  if (!user.groups.includes(group)) {
    user.groups.push(group);
    persistUsers();
  }

  res.json({ message: `Added ${user.email} to group ${group}` });
});

/** Remove a user from a group */
app.delete('/api/admin/users/:group/:userId', requireAdmin, (req: Request, res: Response): void => {
  const group = req.params['group'] as string;
  const userId = req.params['userId'] as string;
  const user = users.find((u) => u.id === userId);

  if (!user) {
    res.status(404).json({ message: 'User not found' });
    return;
  }

  const before = user.groups.length;
  user.groups = user.groups.filter((g) => g !== group);

  if (user.groups.length < before) {
    persistUsers();
  }

  res.json({ message: `Removed ${user.email} from group ${group}` });
});

// ─── Start Server ─────────────────────────────────────────────────────────────

app.listen(PORT, HOST, () => {
  console.log(`[ portal-backend ] http://${HOST}:${PORT}`);
  console.log(`[ proxy ] admin-api → ${ADMIN_API_URL}`);
  console.log(`[ proxy ] notes     → ${NOTES_API_URL}`);
});
