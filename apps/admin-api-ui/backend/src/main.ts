import express, { Request, Response } from 'express';
import { requireRole, requireActionRole, type AuthenticatedRequest } from '@gcp-portal/auth';
import type { JWTPayload } from '@gcp-portal/permissions';

const host = process.env.HOST ?? '0.0.0.0';
const port = process.env.PORT ? Number(process.env.PORT) : 3001;

const app = express();
app.use(express.json());

// --- Proxy Header Middleware ---
app.use((req: AuthenticatedRequest, res, next) => {
  const email = req.headers['x-user-email'] as string;
  const permsHeader = req.headers['x-user-permissions'] as string;
  
  if (email && permsHeader) {
    try {
      const permissions = JSON.parse(permsHeader);
      req.user = {
        sub: email,
        email,
        permissions,
        iat: Date.now() / 1000,
        exp: Date.now() / 1000 + 3600,
      } as JWTPayload;
    } catch {
      // ignore
    }
  }
  next();
});

// Admin Actions config
const actions = [
  {
    id: 'uploadLogs',
    name: 'Upload Logs',
    description: 'Trigger log collection from a specific machine IP',
    endpoint: '/api/upload-logs',
    icon: '📤',
    params: [{ name: 'machineIp', type: 'string', required: true }]
  },
  {
    id: 'clearCache',
    name: 'Clear Cache',
    description: 'Purge Redis cache and CDN edge nodes',
    endpoint: '/api/clear-cache',
    icon: '🧹',
    params: []
  },
  {
    id: 'restartService',
    name: 'Restart Service',
    description: 'Gracefully restart a backend microservice',
    endpoint: '/api/restart-service',
    icon: '🔄',
    params: [{ name: 'service', type: 'string', required: true }]
  },
  {
    id: 'runDiagnostic',
    name: 'Run Diagnostic',
    description: 'Execute health checks on a target cluster',
    endpoint: '/api/run-diagnostic',
    icon: '🩺',
    params: [{ name: 'target', type: 'string', required: true }]
  }
];

// GET Actions endpoint requires at least viewer access to adminAPI
app.get('/api/actions', requireRole('adminAPI', 'viewer'), (req: Request, res: Response) => {
  res.json(actions);
});

// Execute action endpoints
app.post('/api/upload-logs', requireActionRole('adminAPI', 'uploadLogs', 'editor'), (req: Request, res: Response) => {
  const { machineIp } = req.body;
  if (!machineIp) {
    res.status(400).json({ status: 'error', message: 'Missing machineIp' });
    return;
  }
  res.json({ status: 'success', message: `Logs uploaded from ${machineIp}` });
});

app.post('/api/clear-cache', requireActionRole('adminAPI', 'clearCache', 'editor'), (req: Request, res: Response) => {
  res.json({ status: 'success', message: 'Cache cleared successfully' });
});

app.post('/api/restart-service', requireActionRole('adminAPI', 'restartService', 'owner'), (req: Request, res: Response) => {
  const { service } = req.body;
  if (!service) {
    res.status(400).json({ status: 'error', message: 'Missing service name' });
    return;
  }
  res.json({ status: 'success', message: `Service ${service} restarted` });
});

app.post('/api/run-diagnostic', requireActionRole('adminAPI', 'runDiagnostic', 'editor'), (req: Request, res: Response) => {
  const { target } = req.body;
  if (!target) {
    res.status(400).json({ status: 'error', message: 'Missing target name' });
    return;
  }
  res.json({ status: 'success', message: `Diagnostic complete for ${target}` });
});

app.listen(port, host, () => {
  console.log(`[ admin-api-ui-backend ready ] http://${host}:${port}`);
});
