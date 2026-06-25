import express, { Request, Response } from 'express';
import crypto from 'crypto';
import type { components } from '@gcp-portal/api-types/notes';
import { requireRole, type AuthenticatedRequest } from '@gcp-portal/auth';
import { type PermissionMatrix } from '@gcp-portal/permissions';

// ─── Types ────────────────────────────────────────────────────────────────────

type Note = components['schemas']['Note'];
type CreateNoteBody = components['schemas']['NoteCreate'];

// ─── Server Config ────────────────────────────────────────────────────────────

const host = process.env.HOST ?? '0.0.0.0';
const port = process.env.PORT ? Number(process.env.PORT) : 3002;

const app = express();
app.use(express.json());

// ─── Repository ───────────────────────────────────────────────────────────────

interface NotesRepository {
  findAll(): Promise<Note[]>;
  create(data: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>): Promise<Note>;
  delete(id: string): Promise<boolean>;
}

class InMemoryNotesRepository implements NotesRepository {
  private store = new Map<string, Note>();

  async findAll(): Promise<Note[]> {
    return Array.from(this.store.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async create(data: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>): Promise<Note> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const note: Note = { id, ...data, createdAt: now, updatedAt: now };
    this.store.set(id, note);
    return note;
  }

  async delete(id: string): Promise<boolean> {
    return this.store.delete(id);
  }
}

const repo = new InMemoryNotesRepository();

// Seed demo data — all fields must conform to the Note schema
(async () => {
  await repo.create({
    title: 'GKE Autopilot Setup',
    language: 'bash',
    content: `gcloud container clusters create-auto portal-cluster \\
  --region us-central1 \\
  --project my-gcp-project`,
  });
  await repo.create({
    title: 'Express Auth Middleware',
    language: 'typescript',
    content: `export const requireAuth = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) { res.status(401).json({ message: 'Unauthorized' }); return; }
  try {
    req.user = verifyToken(token);
    next();
  } catch {
    res.status(401).json({ message: 'Invalid token' });
  }
};`,
  });
  await repo.create({
    title: 'Kubernetes NetworkPolicy',
    language: 'yaml',
    content: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: portal-net-policy
spec:
  podSelector:
    matchLabels:
      app: notes-backend
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: portal-backend`,
  });
})();

// ─── Proxy Header Middleware ───────────────────────────────────────────────────

/**
 * The Notes app is never accessed directly — only via the Portal proxy.
 * The proxy injects X-User-Email and X-User-Permissions headers.
 * We reconstruct a JWTPayload from these headers so that requireRole middleware works.
 */
const parseProxyHeaders = (
  req: AuthenticatedRequest,
  res: Response,
  next: express.NextFunction
): void => {
  const email = req.headers['x-user-email'] as string | undefined;
  const permsStr = req.headers['x-user-permissions'] as string | undefined;

  if (!email || !permsStr) {
    res.status(401).json({ message: 'Missing proxy headers (X-User-Email, X-User-Permissions)' });
    return;
  }

  try {
    const permissions: PermissionMatrix = JSON.parse(permsStr);
    req.user = {
      sub: `proxy:${email}`,
      email,
      permissions,
      iat: 0,
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    next();
  } catch {
    res.status(400).json({ message: 'Malformed X-User-Permissions header' });
  }
};

app.use(parseProxyHeaders);

// ─── Endpoints ────────────────────────────────────────────────────────────────

// viewer+ can list notes
app.get('/api/notes', requireRole('notes', 'viewer'), async (_req: Request, res: Response) => {
  const notes = await repo.findAll();
  res.json(notes);
});

// editor+ can create notes
app.post('/api/notes', requireRole('notes', 'editor'), async (req: Request, res: Response) => {
  const body = req.body as CreateNoteBody;
  const note = await repo.create({
    ...body,
    language: body.language ?? 'plaintext',
  });
  res.status(201).json(note);
});

// owner+ can delete notes
app.delete('/api/notes/:id', requireRole('notes', 'owner'), async (req: Request, res: Response) => {
  const id = req.params['id'] as string;
  const deleted = await repo.delete(id);
  if (deleted) {
    res.status(204).send();
  } else {
    res.status(404).json({ message: `Note ${id} not found` });
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────

app.listen(port, host, () => {
  console.log(`[ notes-backend ] http://${host}:${port}`);
});
