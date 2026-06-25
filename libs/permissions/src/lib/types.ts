/**
 * Permission Model Types
 *
 * Permissions are derived from Google Group names using a structured naming convention.
 * Group names follow the grammar:
 *   "admin"
 *   team.app.role
 *   team.app.action.role
 */

export type AppName = 'adminAPI' | 'notes' | 'reports' | 'portal';
export type Role = 'viewer' | 'editor' | 'owner';

/** Numeric weight for role hierarchy. Higher = more access. */
export const ROLE_WEIGHT: Record<Role, number> = {
  viewer: 0,
  editor: 1,
  owner: 2,
};

/** Admin is implicitly weight 3 — always satisfies any role check. */
export const ADMIN_WEIGHT = 3;

export interface AppPermission {
  /** App-level grant; null if only action-level grants exist. */
  role: Role | null;
  /** Action-level grants (override or supplement app-level). */
  actions: Record<string, Role>;
}

export interface PermissionMatrix {
  isAdmin: boolean;
  /** Raw group names, for debugging. */
  raw: string[];
  apps: Partial<Record<AppName, AppPermission>>;
}

export interface JWTPayload {
  /** User ID */
  sub: string;
  email: string;
  permissions: PermissionMatrix;
  iat: number;
  exp: number;
}

/** Result of parsing a single group name. */
export type ParsedGroup =
  | { type: 'admin' }
  | { type: 'app'; team: string; app: AppName; role: Role }
  | { type: 'action'; team: string; app: AppName; action: string; role: Role }
  | { type: 'invalid'; raw: string };
