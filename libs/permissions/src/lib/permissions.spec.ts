import {
  parseGroupName,
  buildPermissionMatrix,
  hasAppAccess,
  hasActionAccess,
  getEffectiveAppRole,
} from './resolve';

describe('parseGroupName', () => {
  it('parses "admin" as admin type', () => {
    expect(parseGroupName('admin')).toEqual({ type: 'admin' });
  });

  it('parses "eng_team.adminAPI.owner" as app-level grant', () => {
    expect(parseGroupName('eng_team.adminAPI.owner')).toEqual({
      type: 'app',
      team: 'eng_team',
      app: 'adminAPI',
      role: 'owner',
    });
  });

  it('parses "eng_team.adminAPI.clearCache.viewer" as action-level grant', () => {
    expect(parseGroupName('eng_team.adminAPI.clearCache.viewer')).toEqual({
      type: 'action',
      team: 'eng_team',
      app: 'adminAPI',
      action: 'clearCache',
      role: 'viewer',
    });
  });

  it('returns invalid for unrecognized group names', () => {
    expect(parseGroupName('random_group')).toEqual({
      type: 'invalid',
      raw: 'random_group',
    });
  });

  it('returns invalid for bad app name', () => {
    expect(parseGroupName('team.unknownApp.viewer')).toEqual({
      type: 'invalid',
      raw: 'team.unknownApp.viewer',
    });
  });

  it('returns invalid for bad role', () => {
    expect(parseGroupName('team.notes.superadmin')).toEqual({
      type: 'invalid',
      raw: 'team.notes.superadmin',
    });
  });

  it('trims whitespace', () => {
    expect(parseGroupName('  admin  ')).toEqual({ type: 'admin' });
  });
});

describe('buildPermissionMatrix', () => {
  it('builds admin matrix from ["admin"]', () => {
    const matrix = buildPermissionMatrix(['admin']);
    expect(matrix.isAdmin).toBe(true);
    expect(matrix.raw).toEqual(['admin']);
  });

  it('builds matrix with app-level grant', () => {
    const matrix = buildPermissionMatrix(['eng_team.notes.editor']);
    expect(matrix.isAdmin).toBe(false);
    expect(matrix.apps.notes).toEqual({ role: 'editor', actions: {} });
  });

  it('builds matrix with action-level grant', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.clearCache.viewer',
    ]);
    expect(matrix.apps.adminAPI).toEqual({
      role: null,
      actions: { clearCache: 'viewer' },
    });
  });

  it('takes higher role when multiple app-level grants exist', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.notes.viewer',
      'product_team.notes.editor',
    ]);
    expect(matrix.apps.notes?.role).toBe('editor');
  });

  it('takes higher role when multiple action-level grants exist', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.clearCache.viewer',
      'devops.adminAPI.clearCache.owner',
    ]);
    expect(matrix.apps.adminAPI?.actions.clearCache).toBe('owner');
  });

  it('combines app-level and action-level grants', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.viewer',
      'eng_team.adminAPI.clearCache.editor',
    ]);
    expect(matrix.apps.adminAPI).toEqual({
      role: 'viewer',
      actions: { clearCache: 'editor' },
    });
  });

  it('ignores invalid group names', () => {
    const matrix = buildPermissionMatrix([
      'random_group',
      'eng_team.notes.viewer',
    ]);
    expect(matrix.apps.notes?.role).toBe('viewer');
    expect(Object.keys(matrix.apps)).toHaveLength(1);
  });
});

describe('hasAppAccess', () => {
  it('admin always has access', () => {
    const matrix = buildPermissionMatrix(['admin']);
    expect(hasAppAccess(matrix, 'adminAPI', 'owner')).toBe(true);
    expect(hasAppAccess(matrix, 'notes', 'owner')).toBe(true);
    expect(hasAppAccess(matrix, 'reports', 'owner')).toBe(true);
  });

  it('app-level viewer satisfies viewer requirement', () => {
    const matrix = buildPermissionMatrix(['eng_team.notes.viewer']);
    expect(hasAppAccess(matrix, 'notes', 'viewer')).toBe(true);
  });

  it('app-level viewer does NOT satisfy editor requirement', () => {
    const matrix = buildPermissionMatrix(['eng_team.notes.viewer']);
    expect(hasAppAccess(matrix, 'notes', 'editor')).toBe(false);
  });

  it('app-level owner satisfies viewer requirement', () => {
    const matrix = buildPermissionMatrix(['eng_team.notes.owner']);
    expect(hasAppAccess(matrix, 'notes', 'viewer')).toBe(true);
  });

  it('action-level grant gives app access', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.clearCache.editor',
    ]);
    expect(hasAppAccess(matrix, 'adminAPI', 'viewer')).toBe(true);
  });

  it('no grant means no access', () => {
    const matrix = buildPermissionMatrix(['eng_team.notes.viewer']);
    expect(hasAppAccess(matrix, 'adminAPI', 'viewer')).toBe(false);
  });
});

describe('hasActionAccess', () => {
  it('admin always has action access', () => {
    const matrix = buildPermissionMatrix(['admin']);
    expect(hasActionAccess(matrix, 'adminAPI', 'clearCache', 'owner')).toBe(
      true
    );
  });

  it('action-level grant satisfies matching action check', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.clearCache.editor',
    ]);
    expect(hasActionAccess(matrix, 'adminAPI', 'clearCache', 'editor')).toBe(
      true
    );
  });

  it('action-level grant does NOT satisfy higher role', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.clearCache.viewer',
    ]);
    expect(hasActionAccess(matrix, 'adminAPI', 'clearCache', 'editor')).toBe(
      false
    );
  });

  it('app-level grant acts as fallback for action check', () => {
    const matrix = buildPermissionMatrix(['eng_team.adminAPI.owner']);
    expect(hasActionAccess(matrix, 'adminAPI', 'clearCache', 'editor')).toBe(
      true
    );
  });

  it('takes higher of app-level and action-level', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.viewer',
      'eng_team.adminAPI.clearCache.editor',
    ]);
    // action-level editor > app-level viewer → effective role is editor
    expect(hasActionAccess(matrix, 'adminAPI', 'clearCache', 'editor')).toBe(
      true
    );
    // But for a different action, only app-level viewer applies
    expect(
      hasActionAccess(matrix, 'adminAPI', 'restartService', 'editor')
    ).toBe(false);
    expect(
      hasActionAccess(matrix, 'adminAPI', 'restartService', 'viewer')
    ).toBe(true);
  });

  it('no grant for unrelated action', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.clearCache.viewer',
    ]);
    expect(
      hasActionAccess(matrix, 'adminAPI', 'restartService', 'viewer')
    ).toBe(false);
  });
});

describe('getEffectiveAppRole', () => {
  it('returns "admin" for admin users', () => {
    const matrix = buildPermissionMatrix(['admin']);
    expect(getEffectiveAppRole(matrix, 'notes')).toBe('admin');
  });

  it('returns app-level role', () => {
    const matrix = buildPermissionMatrix(['eng_team.notes.editor']);
    expect(getEffectiveAppRole(matrix, 'notes')).toBe('editor');
  });

  it('returns highest action-level role if no app-level', () => {
    const matrix = buildPermissionMatrix([
      'eng_team.adminAPI.clearCache.viewer',
      'eng_team.adminAPI.restartService.owner',
    ]);
    expect(getEffectiveAppRole(matrix, 'adminAPI')).toBe('owner');
  });

  it('returns null if no access', () => {
    const matrix = buildPermissionMatrix(['eng_team.notes.viewer']);
    expect(getEffectiveAppRole(matrix, 'adminAPI')).toBeNull();
  });
});
