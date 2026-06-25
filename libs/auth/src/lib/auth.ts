import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import {
  type JWTPayload,
  type AppName,
  type Role,
  hasAppAccess,
  hasActionAccess,
} from '@gcp-portal/permissions';

const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret-for-dev';

export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
}

/**
 * Sign a JWT for the portal. Expiry defaults to 8 hours.
 */
export function signToken(payload: Omit<JWTPayload, 'iat' | 'exp'>): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });
}

/**
 * Verify a JWT and extract the payload.
 * Throws if invalid or expired.
 */
export function verifyToken(token: string): JWTPayload {
  return jwt.verify(token, JWT_SECRET) as JWTPayload;
}

/**
 * Express middleware to ensure the request has a valid JWT.
 * Sets req.user to the decoded payload.
 */
export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  let token = '';

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.cookies && req.cookies.portal_jwt) {
    token = req.cookies.portal_jwt;
  }

  if (!token) {
    res.status(401).json({ message: 'Missing or invalid authentication token' });
    return;
  }

  try {
    const payload = verifyToken(token);
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
}

/**
 * Express middleware to ensure the user has at least `minimumRole` for `app`.
 */
export function requireRole(app: AppName, minimumRole: Role) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    // First ensure they are authenticated
    requireAuth(req, res, () => {
      const user = req.user;
      if (!user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      if (hasAppAccess(user.permissions, app, minimumRole)) {
        next();
      } else {
        res.status(403).json({
          message: `Forbidden: Requires ${minimumRole} access to ${app}`,
        });
      }
    });
  };
}

/**
 * Express middleware to ensure the user has at least `minimumRole` for `action` on `app`.
 */
export function requireActionRole(
  app: AppName,
  action: string,
  minimumRole: Role
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      const user = req.user;
      if (!user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
      }

      if (hasActionAccess(user.permissions, app, action, minimumRole)) {
        next();
      } else {
        res.status(403).json({
          message: `Forbidden: Requires ${minimumRole} access for ${action} on ${app}`,
        });
      }
    });
  };
}
