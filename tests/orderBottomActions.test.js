const test = require('node:test');
const assert = require('node:assert/strict');
const actions = require('../utils/orderBottomActions.wxs');

test('detail footer follows both order status and existing action permissions', () => {
  const cases = [
    [{ status: 'pending', canCancel: true }, 'electrician', false],
    [{ status: 'pending', canCancel: true }, 'user', true],
    [{ status: 'recruiting', canAccept: true }, 'electrician', true],
    [{ status: 'pending_payment', canPay: true }, 'enterprise', true],
    [{ status: 'pending_review', canReview: true }, 'user', true],
    [{ status: 'completed_settled', canPay: true }, 'user', false],
  ];
  for (const [order, role, expected] of cases) {
    assert.equal(Boolean(actions.detail(order, role)), expected, order.status + '/' + role);
  }
});

test('enterprise project footer can appear solely for a billing action', () => {
  const billing = { members: [{}], allDelivered: true, paid: false };
  const order = { status: 'in_progress', project_billing: billing };
  assert.ok(actions.detail(order, 'enterprise'));
  assert.ok(!actions.detail(order, 'electrician'));
  assert.ok(!actions.detail({ ...order, project_billing: { ...billing, paid: true } }, 'enterprise'));
});

test('offsite footer hides when fee review blocks the last buyer action', () => {
  const order = { status: 'pending_repair_payment', offsite_finance: { feePaymentReview: true } };
  assert.ok(!actions.offsite(order, 'user'));
  assert.ok(actions.offsite({ ...order, offsite_finance: { feePaymentReview: true, feePaymentPending: true } }, 'user'));
  assert.ok(actions.offsite({ status: 'pending', offsite_finance: {} }, 'electrician'));
  assert.ok(!actions.offsite({ status: 'completed_settled', offsite_finance: {} }, 'enterprise'));
});
