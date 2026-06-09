import { permissions } from './permissions.js';

describe('permissions', () => {
  it('should work', () => {
    expect(permissions()).toEqual('permissions');
  });
});
