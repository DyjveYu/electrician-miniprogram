const test = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./helpers/contentHarness');
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const raw = (id = 2, district = '测试区') => ({ id, province: '测试省', city: '测试市', district, detail_address: '测试街1号', contact_name: '测试联系人', contact_phone: '13900000111' });

test('only a matching leading region is stripped from map and legacy addresses', () => {
  const { detailOnly, formatAddress } = require('../utils/serviceAddressText');
  const region = { province: '黑龙江省', city: '哈尔滨市', district: '南岗区' };
  assert.equal(detailOnly(region, '黑龙江省哈尔滨市南岗学府路74号'), '学府路74号');
  assert.equal(formatAddress(region, '黑龙江省哈尔滨市南岗区学府路74号'), '黑龙江省哈尔滨市南岗区学府路74号');
  assert.equal(detailOnly(region, '南岗学府路74号'), '南岗学府路74号');
  assert.equal(detailOnly(region, '黑龙江省哈尔滨市南岗街74号'), '黑龙江省哈尔滨市南岗街74号');
  assert.equal(detailOnly({ ...region, district: '' }, '黑龙江省哈尔滨市南岗学府路74号'), '黑龙江省哈尔滨市南岗学府路74号');
  assert.equal(formatAddress({ province: '北京市', city: '北京市', district: '丰台区' }, '北京市北京市丰台区某路'), '北京市丰台区某路');
});

test('personal and enterprise address editing removes a full map prefix after district confirmation', () => {
  for (const role of ['user', 'enterprise']) {
    const h = harness(); h.login(role);
    const page = h.page('pages/address/edit/edit.js');
    page.onLoad();
    page.setData({ 'formData.detail': '黑龙江省哈尔滨市南岗学府路74号' });
    page.confirmAddressRegion({ detail: { value: ['黑龙江省', '哈尔滨市', '南岗区'] } });
    assert.equal(page.data.formData.district, '南岗区');
    assert.equal(page.data.formData.detail, '学府路74号');
  }
});
function create(role = 'user') {
  const h = harness(); h.login(role);
  const page = h.page('pages/order/create/create.js');
  page.onLoad(); page.onShow();
  return { h, page };
}
function addressResponses(h, address) {
  h.respond(h.calls.request.findIndex(r => r.url.endsWith('/addresses/default')), { address });
}

test('默认意图绑定账号与登录代次，只能消费一次', () => {
  const h = harness(); h.login(); const entry = h.load('utils/orderEntry.js');
  assert.equal(entry.begin(h.app), null);
  h.login('user'); const id = entry.begin(h.app);
  assert.equal(entry.valid(h.app, id), true);
  h.app._orderSessionVersion = 2;
  assert.equal(entry.consume(h.app, id), false);
  const next = entry.begin(h.app); assert.equal(entry.consume(h.app, next), true); assert.equal(entry.consume(h.app, next), false);
});

for (const role of ['user', 'enterprise']) test(`找电工 ${role} 登录直接续接创建，仍保留五参数契约`, async () => {
  const h = harness(); const page = h.page('pages/login/login.js'); page.onLoad({});
  const { AuthAPI } = h.load('utils/api.js');
  h.wx.login = async () => ({});
  let args;
  AuthAPI.login = async (...v) => { args = v; return { data: { user: { id: 10, phone: '13900000111', current_role: role }, token: 'isolated', enterpriseCertification: { certStatus: 'approved' } } }; };
  page.openLoginForm({ currentTarget: { dataset: { role: 'user' } } });
  page.selectRole({ currentTarget: { dataset: { role } } });
  page.setData({ phone: '13900000111', code: '123456', canLogin: true });
  await page.login(); h.timers.forEach(fn => fn());
  assert.equal(page.data.showWelcomeModal, false);
  assert.equal(args[4], false);
  assert.equal(h.calls.relaunch.at(-1).url, '/pages/order/create/create');
  assert.equal(h.calls.request.filter(r => r.method === 'POST').length, 0);
});

test('取消找电工后再登录电工，旧下单意图不生效', () => {
  const h = harness(); const page = h.page('pages/login/login.js'); page.onLoad({});
  page.openLoginForm({ currentTarget: { dataset: { role: 'user' } } }); page.closeLoginForm();
  page.openLoginForm({ currentTarget: { dataset: { role: 'electrician' } } });
  assert.equal(page._orderRequested, false);
});

for (const hasAddress of [false, true]) test(`R1/R3串联：下单登录进入创建页，${hasAddress ? '已有地址直接带入' : '无地址引导添加'}`, async () => {
  const h = harness();
  const login = h.page('pages/login/login.js'); login.onLoad({});
  h.wx.login = async () => ({});
  const { AuthAPI } = h.load('utils/api.js');
  AuthAPI.login = async () => ({ data: { user: { id: 51, phone: '13900000111', current_role: 'user' }, token: 'isolated-r1-r3' } });
  login.openLoginForm({ currentTarget: { dataset: { role: 'user' } } });
  login.setData({ phone: '13900000111', code: '123456' });
  await login.onAgree(); h.timers.slice().forEach(fn => fn());
  assert.equal(h.calls.relaunch.at(-1).url, '/pages/order/create/create');
  const createPage = h.page('pages/order/create/create.js'); createPage.onLoad(); createPage.onShow();
  addressResponses(h, hasAddress ? raw() : null); await flush();
  assert.equal(h.calls.relaunch.some(call => call.url === '/pages/index/index'), false);
  if (hasAddress) {
    assert.equal(createPage.data.selectedAddress.id, 2);
    assert.equal(h.calls.navigate.length, 0);
  } else {
    assert.equal(h.calls.navigate.length, 1);
    assert.equal(h.calls.navigate[0].url, '/pages/address/edit/edit?from=order-create');
    assert.equal(createPage.data.canSubmit, false);
  }
  assert.equal(h.calls.request.some(call => call.method === 'POST' && call.url.endsWith('/orders')), false);
});

test('已有当前地址自动回填地址和电话，点击直达编辑', async () => {
  const { h, page } = create();
  addressResponses(h, raw());
  await flush();
  assert.equal(page.data.selectedAddress.id, 2);
  assert.equal(page.data.projectAddressDetail, '测试街1号');
  assert.equal(page.data.contactPhone, '13900000111');
  assert.equal(h.calls.request.filter(r => r.url.includes('/addresses')).length, 1);
  assert.equal(h.calls.navigate.length, 0);
  page.openAddressEditor();
  page.openAddressEditor();
  assert.equal(h.calls.navigate.length, 1);
  assert.match(h.calls.navigate[0].url, /from=order-create&id=2$/);
});

test('企业无地址直达新增，取消后可手动重试', async () => {
  const { h, page } = create('enterprise');
  addressResponses(h, null);
  await flush();
  assert.equal(h.calls.navigate.length, 1);
  assert.match(h.calls.navigate[0].url, /from=order-create$/);
  page.onShow();
  h.respond(h.calls.request.length - 1, { address: null });
  await flush();
  assert.equal(h.calls.navigate.length, 1);
  page.openAddressEditor();
  h.respond(h.calls.request.length - 1, { address: null });
  await flush();
  assert.equal(h.calls.navigate.length, 2);
});

test('地址读取失败不能当作空地址；换账号后迟到响应无效', async () => {
  const { h, page } = create();
  const request = h.calls.request.find(r => r.url.endsWith('/addresses/default')); request.fail(); await flush();
  assert.equal(h.calls.navigate.length, 0); assert.match(page.data.addressError, /失败/);
  page.openAddressEditor(); h.respond(h.calls.request.length - 1, { address: raw() }); await flush();
  assert.match(h.calls.navigate.at(-1).url, /&id=2$/);
  const next = create(); next.h.app.globalData.userInfo.id = 99;
  addressResponses(next.h, raw()); await flush(); assert.equal(next.page.data.selectedAddress, null);
});

test('工程切换不接受越区默认，保存地址通过ID重读后带入', async () => {
  const { h, page } = create('enterprise'); addressResponses(h, raw()); await flush();
  page.setData({ enterpriseCertDistrict: '另一区' }); page.switchOrderMode({ currentTarget: { dataset: { mode: 'project' } } });
  assert.equal(page.data.selectedAddress.id, 2); assert.equal(page._addressUsable(page.data.selectedAddress), false); assert.equal(page.data.canSubmit, false);
  page.openAddressEditor(); h.calls.navigate.at(-1).events.addressSaved({ id: 9 });
  assert.match(h.calls.request.at(-1).url, /addresses\/default$/);
  h.respond(h.calls.request.length - 1, { address: { ...raw(9, '另一区'), contact_salutation: 'ms' } }); await flush();
  assert.equal(page.data.selectedAddress.contactSalutation, 'ms');
  assert.equal(page.data.selectedAddress.id, 9); assert.equal(page.data.projectRegion[2], '另一区');
});

test('未读到当前地址时清除选择，网络结果未知时禁止再次提交', async () => {
  const { h, page } = create(); addressResponses(h, raw()); await flush();
  page.onShow(); h.respond(h.calls.request.length - 1, {}, 404); await flush();
  assert.equal(page.data.selectedAddress, null);
  page.setData({ submissionUncertain: true }); assert.equal(page.validateForm(), false);
});

function enterprise() {
  const h = harness(); h.login('enterprise'); const entry = h.load('utils/orderEntry.js'); const id = entry.begin(h.app);
  const page = h.page('pages/enterprise/certification/certification.js'); page.onLoad({ orderEntry: id }); page.onShow();
  return { h, page, entry, id };
}
test('企业pending不跳转；主动重新查询确认approved只续接一次', () => {
  const { h, page } = enterprise(); h.respond(0, { certStatus: 'pending' });
  assert.equal(h.calls.relaunch.length, 0); page.retryContinuation(); h.respond(1, { certStatus: 'approved' });
  assert.equal(h.calls.relaunch.length, 1); assert.equal(h.calls.relaunch[0].url, '/pages/order/create/create');
  page.loadCertificationInfo(); h.respond(2, { certStatus: 'approved' }); assert.equal(h.calls.relaunch.length, 1);
});
test('企业失败可重查，取消、隐藏和换账号使旧响应失效', () => {
  const { h, page } = enterprise(); h.calls.request[0].fail({ errMsg: 'offline' }); h.calls.request[0].complete();
  assert.match(page.data.continuationMessage, /失败/); page.retryContinuation();
  page.cancelContinuation(); h.respond(1, { certStatus: 'approved' }); assert.equal(h.calls.relaunch.length, 0);
  const hidden = enterprise(); hidden.page.onHide(); hidden.h.respond(0, { certStatus: 'approved' }); assert.equal(hidden.h.calls.relaunch.length, 0);
  const changed = enterprise(); changed.h.app.globalData.userInfo.id = 42; changed.h.respond(0, { certStatus: 'approved' }); assert.equal(changed.h.calls.relaunch.length, 0);
});
test('普通企业资料查看来源即使approved也不续接', () => {
  const h = harness(); h.login('enterprise'); const page = h.page('pages/enterprise/certification/certification.js');
  page.onLoad({}); page.onShow(); h.respond(0, { certStatus: 'approved' }); assert.equal(h.calls.relaunch.length, 0);
});
test('测试支付确认失败不能显示成功，支付锁覆盖后端确认', async () => {
  const h = harness(); h.login('user'); h.app.globalData.paymentMethod = 'test';
  const page = h.page('pages/payment/payment/payment.js'); const { PaymentAPI } = h.load('utils/api.js');
  PaymentAPI.createPayment = async () => ({ code: 200, data: { success: true, payment_no: 'isolated-payment' } });
  let complete; PaymentAPI.confirmTestPayment = () => new Promise(resolve => { complete = resolve; });
  const pending = page.startPayment(); await flush(); assert.equal(page.data.paying, true);
  await page.startPayment(); complete({ code: 500, message: 'confirm failed' }); await pending;
  assert.equal(h.calls.relaunch.length, 0); assert.equal(page.data.paying, false); assert.equal(h.calls.toast.at(-1).title, 'confirm failed');
});

test('测试支付确认成功才显示成功；换账号后旧确认不跳转', async () => {
  for (const changed of [false, true]) {
    const h = harness(); h.login('user'); h.app.globalData.paymentMethod = 'test';
    const page = h.page('pages/payment/payment/payment.js'); page.setData({ orderId: 20 });
    const { PaymentAPI } = h.load('utils/api.js');
    PaymentAPI.createPayment = async () => ({ code: 200, data: { success: true, payment_no: 'isolated' } });
    let done; PaymentAPI.confirmTestPayment = () => new Promise(r => { done = r; });
    const paying = page.startPayment(); await flush(); assert.equal(h.calls.redirect.length, 0);
    if (changed) h.app.globalData.userInfo.id = 50;
    done({ code: 200 }); await paying;
    assert.equal(h.calls.redirect.length, changed ? 0 : 1);
  }
});

test('建单按钮重复操作只发一次；网络未知后保留核对入口', async () => {
  const { h, page } = create(); addressResponses(h, raw()); await flush();
  page.setData({ selectedServiceTypeId: 1, selectedServiceType: { id: 1, name: '测试服务' }, requiredCertType: 'low_voltage', description: '测试内容', agreePrepayTerms: true, hasOpenedAgreement: true });
  await page.submitOrder();
  h.respond(h.calls.request.length - 1, { prepay_amount: '28.50' });
  await page.deferPersonalPrepay(); await page.deferPersonalPrepay();
  const posts = h.calls.request.filter(r => r.method === 'POST' && r.url.endsWith('/orders'));
  assert.equal(posts.length, 1); assert.equal(posts[0].data.address_id, 2);
  posts[0].fail({ errMsg: 'offline' });
  assert.equal(page.data.submissionUncertain, true); await page.deferPersonalPrepay();
  assert.equal(h.calls.request.filter(r => r.method === 'POST' && r.url.endsWith('/orders')).length, 1);
  page.viewOrders(); assert.equal(h.calls.switchTab.at(-1).url, '/pages/order/list/list');
});

test('地址保存成功回传实际ID；取消地图和旧账号保存响应均不回传', () => {
  const h = harness(); h.login('user');
  const page = h.page('pages/address/edit/edit.js'); page.onLoad({ from: 'order-create' });
  const events = []; page.getOpenerEventChannel = () => ({ emit: (...args) => events.push(args) });
  page.setData({ formData: { contactName: '测试联系人', contactPhone: '13900000111', province: '省', city: '市', district: '区', detail: '街道' } });
  page.saveAddress(); h.respond(0, { address: { id: 33 } }); assert.equal(events[0][0], 'addressSaved'); assert.equal(events[0][1].id, 33);
  page.saveAddress(); h.app.globalData.userInfo.id = 99; h.respond(1, { address: { id: 44 } }); assert.equal(events.length, 1);
});

test('下单地址未修改时回传地址 ID，直接返回且无更新请求', () => {
  const h = harness();
  h.login('user');
  h.page('pages/order/create/create.js');
  const page = h.page('pages/address/edit/edit.js');
  page.onLoad({ from: 'order-create', id: 2 });
  h.respond(0, { address: { ...raw(), contact_salutation: 'mr' } });
  const events = [];
  let returned = 0;
  page.getOpenerEventChannel = () => ({ emit: (...args) => events.push(args) });
  h.wx.navigateBack = () => { returned++; };
  page.saveAddress();
  assert.equal(h.calls.request.length, 1);
  assert.equal(events[0][0], 'addressSaved');
  assert.equal(Number(events[0][1].id), 2);
  assert.equal(returned, 1);
});

test('重新显示旧账号创建页时清空地址并退出，避免展示残留', async () => {
  const { h, page } = create(); addressResponses(h, raw()); await flush();
  h.app.globalData.userInfo.id = 99; page.onShow(); assert.equal(page.data.selectedAddress, null); assert.equal(page.data.canSubmit, false);
  assert.equal(h.calls.relaunch.at(-1).url, '/pages/index/index');
});

test('old address shows default mister and saves the selected salutation separately', () => {
  const h = harness();
  h.login('enterprise');
  const page = h.page('pages/address/edit/edit.js');
  page.onLoad({ from: 'order-create', id: 2 });
  h.respond(0, { address: raw() });
  assert.equal(page.data.formData.contactSalutation, 'mr');
  page.onContactSalutationChange({ detail: { value: 'ms' } });
  page.saveAddress();
  const request = h.calls.request.at(-1);
  assert.equal(request.method, 'PUT');
  assert.equal(request.data.contactSalutation, 'ms');
  assert.equal(request.data.contactName, raw().contact_name);
});
