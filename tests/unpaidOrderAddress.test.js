const test = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./helpers/contentHarness');

const snapshot = {
  id: 10, status: 'pending_payment', prepay_amount: '30.00',
  required_cert_type: 'low_voltage', is_order_owner: true,
  service_address: '测试省测试市原区原地址', contact_name: '原联系人', contact_phone: '13900000111',
  address: '测试省测试市新区新地址', contactName: '新联系人', contactPhone: '13900000222'
};

const routes = ['pages/order/detail/detail.js', 'pages/order-landing-detail/index.js'];
for (const file of routes) {
  for (const type of ['personal_quick', 'enterprise_quick', 'enterprise_project']) {
    for (const mode of ['on_site', 'off_site']) {
      test(`${file}: ${type} ${mode} uses the unpaid order address and contact snapshot`, () => {
        const h = harness();
        const role = type === 'personal_quick' ? 'user' : 'enterprise';
        h.login(role);
        h.app.globalData.currentRole = role;
        const detail = h.page(file);
        detail.onLoad({ id: '10' });
        h.respond(0, { order: { ...snapshot, order_type: type, service_mode: mode,
          pricing_mode: mode === 'off_site' ? 'fixed_deposit' : null } });
        assert.equal(detail.data.order.address, snapshot.service_address);
        assert.equal(detail.data.order.contactName, snapshot.contact_name);
        assert.equal(detail.data.order.contactPhone, snapshot.contact_phone);
        assert.equal(h.calls.request.some(r => r.url.includes('/addresses')), false);
      });
    }
  }
}

test('continuing from unpaid detail uses that order; a new draft loads the updated address', async () => {
  const h = harness();
  h.login('user');
  const detail = h.page(routes[0]);
  detail.onLoad({ id: '10' });
  h.respond(0, { order: { ...snapshot, order_type: 'personal_quick', service_mode: 'on_site' } });
  await detail.goToPay();
  assert.match(h.calls.navigate.at(-1).url, /orderId=10$/);
  const payment = h.page('pages/payment/payment/payment.js');
  payment.onLoad({ orderId: '10' });
  assert.match(h.calls.request.at(-1).url, /orders\/10$/);
  h.respond(h.calls.request.length - 1, { order: { ...snapshot, order_type: 'personal_quick', service_mode: 'on_site' } });
  payment.goToOrder();
  assert.match(h.calls.redirect.at(-1).url, /detail\?id=10$/);

  const creation = h.page('pages/order/create/create.js');
  creation.onLoad();
  creation.onShow();
  const lookup = h.calls.request.findIndex(r => r.url.endsWith('/addresses/default'));
  h.respond(lookup, { address: { id: 2, province: '测试省', city: '测试市', district: '新区',
    detail_address: '新地址', contact_name: '新联系人', contact_phone: '13900000222' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(creation.data.selectedAddressStr, snapshot.address);
  assert.equal(creation.data.contactPhone, '13900000222');
  assert.equal(detail.data.order.address, snapshot.service_address);
});
