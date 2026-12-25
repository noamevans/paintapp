// Owner and partner always have full access; manager's breadth/edit rights depend on the two
// flags set at invite time; worker never gets money, editing, or shift-management rights.
function hasFullAccess(business) {
  if (!business) return false;
  if (business.role === 'owner' || business.role === 'partner') return true;
  if (business.role === 'manager') return !!business.canViewMoney;
  return false;
}

function canEditBusiness(business) {
  if (!business) return false;
  if (business.role === 'owner' || business.role === 'partner') return true;
  if (business.role === 'manager') return !!business.canEdit;
  return false;
}

function canManageShifts(business) {
  if (!business) return false;
  return business.role === 'owner' || business.role === 'partner' || business.role === 'manager';
}

// Staff/invite management and business settings stay owner/partner-only regardless of manager flags.
function isAdmin(business) {
  if (!business) return false;
  return business.role === 'owner' || business.role === 'partner';
}

// Customer conversations (api/_lib/messaging): workers don't see them.
function canUseMessages(business) {
  if (!business) return false;
  return business.role === 'owner' || business.role === 'partner' || business.role === 'manager';
}

module.exports = { hasFullAccess, canEditBusiness, canManageShifts, isAdmin, canUseMessages };
