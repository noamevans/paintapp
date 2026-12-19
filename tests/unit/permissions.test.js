const { hasFullAccess, canEditBusiness, canManageShifts, isAdmin } = require('../../api/_lib/permissions');

describe('business permissions', () => {
  it('grants owners and partners full access', () => {
    for (const role of ['owner', 'partner']) {
      const member = { role };
      expect(hasFullAccess(member)).toBe(true);
      expect(canEditBusiness(member)).toBe(true);
      expect(canManageShifts(member)).toBe(true);
      expect(isAdmin(member)).toBe(true);
    }
  });

  it('honors manager flags while keeping admin actions restricted', () => {
    const manager = { role: 'manager', canViewMoney: true, canEdit: false };
    expect(hasFullAccess(manager)).toBe(true);
    expect(canEditBusiness(manager)).toBe(false);
    expect(canManageShifts(manager)).toBe(true);
    expect(isAdmin(manager)).toBe(false);
  });

  it('limits workers and handles missing memberships', () => {
    expect(hasFullAccess({ role: 'worker' })).toBe(false);
    expect(canEditBusiness({ role: 'worker', canEdit: true })).toBe(false);
    expect(canManageShifts({ role: 'worker' })).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });
});
