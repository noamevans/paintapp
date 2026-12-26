// What a buyer pays for ordering online, on top of the ticket's price: 5%, unless the business has a rate
// of its own (platform_fee_bps, in 1/100 of a percent). The producer gets the whole ticket price, and
// orders that the team enters in the app have no such fee.
const ONLINE_FEE_BPS = 500;
function onlineFee(cents, platformFeeBps) {
  return Math.round((cents * (Number(platformFeeBps) || ONLINE_FEE_BPS)) / 10000);
}

module.exports = { onlineFee, ONLINE_FEE_BPS };
