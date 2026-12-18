// Platform commission, in basis points (1/100th of a percent), so the rate stays configurable
// per business instead of a hardcoded percentage anywhere in the ticketing flow.
function computePlatformFee(grossCents, platformFeeBps) {
  const bps = Number(platformFeeBps) || 0;
  return Math.round((grossCents * bps) / 10000);
}

module.exports = { computePlatformFee };
