import express, { Request, Response, NextFunction } from 'express';
import type { PortalApi } from '@gcp-portal/api-types';

type UserProfile = PortalApi.components['schemas']['UserProfile'];
type ServiceInfo = PortalApi.components['schemas']['ServiceInfo'];
type AuthSuccess = PortalApi.components['schemas']['AuthSuccess'];

const host = process.env.HOST ?? '0.0.0.0';
const port = process.env.PORT ? Number(process.env.PORT) : 3000;

const app = express();
app.use(express.json());

// Extend Express Request
interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

// Stubbed Middleware for Auth
const mockAuthMiddleware = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  // Mocking an authenticated user from an authorization header
  const authHeader = req.headers.authorization;
  if (authHeader === 'Bearer mock-token') {
    req.user = {
      id: 'usr-123',
      email: 'admin@portal.com',
      roles: ['admin', 'user'],
    };
  }
  next();
};

app.use(mockAuthMiddleware as express.RequestHandler);

// --- Auth Routes ---
app.post('/api/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (email === 'admin@portal.com' && password === 'password') {
    const response: AuthSuccess = {
      message: 'Login successful (mock token: mock-token)',
      user: {
        id: 'usr-123',
        email,
        roles: ['admin', 'user'],
      },
    };
    // Send token so clients can use it locally
    res.status(200).json({ ...response, token: 'mock-token' });
  } else {
    res.status(401).json({ message: 'Invalid credentials' });
  }
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  res.status(200).send();
});

app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
  const user = req.user;
  if (!user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  res.json(user);
});

// --- Services Route ---
app.get('/api/services', (req: AuthenticatedRequest, res: Response) => {
  const user = req.user;
  if (!user) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  const services: ServiceInfo[] = [
    {
      id: 'srv-admin',
      name: 'Admin API',
      path: '/admin',
      description: 'Manage users and roles',
    },
    {
      id: 'srv-notes',
      name: 'Notes App',
      path: '/notes',
      description: 'Secure notes application',
    },
    {
      id: 'srv-reports',
      name: 'Reports Dashboard',
      path: '/reports',
      description: 'View access reports',
    },
  ];

  // Filter based on roles (admin sees all, user sees only non-admin)
  const allowedServices = services.filter((s) => {
    if (s.id === 'srv-admin' && !user.roles.includes('admin')) {
      return false;
    }
    return true;
  });

  res.json(allowedServices);
});

app.listen(port, host, () => {
  console.log(`[ portal-backend ready ] http://${host}:${port}`);
});
