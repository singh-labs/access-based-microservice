import {
  type AppName,
  type Role,
  type PermissionMatrix,
  type ParsedGroup,
  ROLE_WEIGHT,
} from './types.js';

const VALID_APPS = new Set<string>(['adminAPI', 'notes', 'reports', 'portal']);
const VALID_ROLES = new Set<string>(['viewer', 'editor', 'owner']);

/**
 * Parse a single Google Group name into a structured representation.
 *
 * Grammar:
 *   "admin"
 *   team.app.role            → app-level grant
 *   team.app.action.role     → action-level grant
 */
export function parseGroupName(group: string): ParsedGroup {
  const trimmed = group.trim();

  if (trimmed === 'admin') {
    return { type: 'admin' };
  }

  const parts = trimmed.split('.');

  if (parts.length === 3) {
    const [team, app, role] = parts;
    if (VALID_APPS.has(app) && VALID_ROLES.has(role)) {
      return { type: 'app', team, app: app as AppName, role: role as Role };
    }
  }

  if (parts.length === 4) {
    const [team, app, action, role] = parts;
    if (VALID_APPS.has(app) && VALID_ROLES.has(role)) {
      return {
        type: 'action',
        team,
        app: app as AppName,
        action,
        role: role as Role,
      };
    }
  }

  return { type: 'invalid', raw: trimmed };
}

/**
 * Return the higher of two roles, based on the role weight hierarchy.
 */
function higherRole(a: Role, b: Role): Role {
  return ROLE_WEIGHT[a] >= ROLE_WEIGHT[b] ? a : b;
}

/**
 * Build a PermissionMatrix from an array of Google Group names.
 *
 * Collapse multiple groups into a single matrix. When a user has multiple
 * grants for the same app or action, take the higher role.
 */
export function buildPermissionMatrix(groups: string[]): PermissionMatrix {
  const matrix: PermissionMatrix = {
    isAdmin: false,
    raw: groups,
    apps: {},
  };

  for (const group of groups) {
    const parsed = parseGroupName(group);

    switch (parsed.type) {
      case 'admin':
        matrix.isAdmin = true;
        break;

      case 'app': {
        const existing = matrix.apps[parsed.app];
        if (!existing) {
          matrix.apps[parsed.app] = { role: parsed.role, actions: {} };
        } else {
          existing.role =
            existing.role === null
              ? parsed.role
              : higherRole(existing.role, parsed.role);
        }
        break;
      }

      case 'action': {
        const existing = matrix.apps[parsed.app];
        if (!existing) {
          matrix.apps[parsed.app] = {
            role: null,
            actions: { [parsed.action]: parsed.role },
          };
        } else {
          const currentActionRole = existing.actions[parsed.action];
          existing.actions[parsed.action] = currentActionRole
            ? higherRole(currentActionRole, parsed.role)
            : parsed.role;
        }
        break;
      }

      case 'invalid':
        // Silently skip unrecognized groups
        break;
    }
  }

  return matrix;
}

/**
 * Check if a user has at least `minimumRole` access to an app.
 *
 * Returns true if:
 * - User is admin (always true)
 * - User has an app-level grant >= minimumRole
 * - User has ANY action-level grant >= minimumRole (grants app access)
 */
export function hasAppAccess(
  matrix: PermissionMatrix,
  app: AppName,
  minimumRole: Role
): boolean {
  if (matrix.isAdmin) return true;

  const appPerm = matrix.apps[app];
  if (!appPerm) return false;

  const minWeight = ROLE_WEIGHT[minimumRole];

  // Check app-level role
  if (appPerm.role !== null && ROLE_WEIGHT[appPerm.role] >= minWeight) {
    return true;
  }

  // Check if any action-level grant satisfies (grants at least viewer app access)
  for (const actionRole of Object.values(appPerm.actions)) {
    if (ROLE_WEIGHT[actionRole] >= minWeight) {
      return true;
    }
  }

  return false;
}

/**
 * Check if a user has at least `minimumRole` for a specific action on an app.
 *
 * Precedence: if the user has BOTH an app-level AND action-level grant,
 * take the higher role of the two.
 */
export function hasActionAccess(
  matrix: PermissionMatrix,
  app: AppName,
  action: string,
  minimumRole: Role
): boolean {
  if (matrix.isAdmin) return true;

  const appPerm = matrix.apps[app];
  if (!appPerm) return false;

  const minWeight = ROLE_WEIGHT[minimumRole];

  // Determine the effective role: max of app-level and action-level
  let effectiveWeight = -1;

  if (appPerm.role !== null) {
    effectiveWeight = ROLE_WEIGHT[appPerm.role];
  }

  const actionRole = appPerm.actions[action];
  if (actionRole !== undefined) {
    effectiveWeight = Math.max(effectiveWeight, ROLE_WEIGHT[actionRole]);
  }

  // Admin weight is handled at the top, so just compare weights here
  if (effectiveWeight < 0) return false;

  return effectiveWeight >= minWeight;
}

/**
 * Get the effective role for a user on a specific app.
 * Returns null if no access.
 */
export function getEffectiveAppRole(
  matrix: PermissionMatrix,
  app: AppName
): Role | 'admin' | null {
  if (matrix.isAdmin) return 'admin';

  const appPerm = matrix.apps[app];
  if (!appPerm) return null;

  let maxWeight = -1;

  if (appPerm.role !== null) {
    maxWeight = ROLE_WEIGHT[appPerm.role];
  }

  for (const actionRole of Object.values(appPerm.actions)) {
    maxWeight = Math.max(maxWeight, ROLE_WEIGHT[actionRole]);
  }

  if (maxWeight < 0) return null;

  // Find the role name for the weight
  for (const [role, weight] of Object.entries(ROLE_WEIGHT)) {
    if (weight === maxWeight) return role as Role;
  }

  return null;
}
