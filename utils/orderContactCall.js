const completedStages = new Set([
  'completed_settled', 'completed_unsettle', 'settled', 'pending_second_review',
  'pending_deposit_refund', 'offsite_wait', 'fixed_price_wait'
]);

function isOrderContactCallRestricted(role, order) {
  if (role !== 'electrician' || !order) return false;
  if (completedStages.has(order.status)) return true;
  return order.status === 'completed' && Boolean(order.has_review || order.reviewed_at);
}

module.exports = { isOrderContactCallRestricted };
