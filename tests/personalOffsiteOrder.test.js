const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { harness } = require('./helpers/contentHarness');
const flush = async () => { for (let i=0;i<24;i++) await Promise.resolve(); };
const address={id:2,province:'测试省',city:'测试市',district:'测试区',detail_address:'测试路',contact_name:'测试用户',contact_phone:'13900000111'};
const order=(extra={})=>({id:10,order_type:'personal_quick',service_mode:'off_site',pricing_mode:'fixed_deposit',required_cert_type:'construction',status:'pending_repair_payment',prepay_amount:200,final_amount:300,fee_revision:1,fee_confirmed_revision:1,
  offsite_finance:{depositAmount:200,depositPaid:true,refundState:'not_due',feeAmount:300,feeRevision:1,confirmedRevision:1,feePaid:false,electricianAmount:255},...extra});
async function createForm(){
  const h=harness();h.login('user');const p=h.page('pages/order/create/create.js');p.onLoad({});p.onShow();
  h.respond(h.calls.request.findIndex(r=>r.url.endsWith('/addresses/default')),{address});await flush();
  p.setData({description:'技术服务',requiredCertType:'construction'});p.onServiceModeChange({detail:{value:'off_site'}});return{h,p};
}
test('offsite requires a selected address and retains address errors',async()=>{
  const h=harness();h.login('user','13900000111');const p=h.page('pages/order/create/create.js');p.onLoad({});p.onShow();
  const pending=h.calls.request.filter(r=>r.url.includes('/addresses'));
  p.onServiceModeChange({detail:{value:'off_site'}});p.setData({description:'测试加工',requiredCertType:'construction'});p.updateSubmitEnable();
  assert.equal(p.data.canSubmit,false);assert.equal(p.validateForm(),false);
  for(const request of pending)request.fail({errMsg:'request:fail'});await flush();
  assert.equal(h.calls.navigate.length, 0); assert.ok(p.data.addressError);
  await p.submitOrder();assert.equal(h.calls.request.some(r=>r.url.endsWith('/orders')),false);
});
test('service mode changes preserve selected address and contact snapshot',async()=>{
  const {h,p}=await createForm();assert.equal(p.data.selectedAddress.id,2);assert.equal(p.data.canSubmit,true);
  p.onServiceModeChange({detail:{value:'on_site'}});assert.equal(p.data.selectedAddress.id,2);assert.equal(p.data.canSubmit,true);
  p.onServiceModeChange({detail:{value:'off_site'}});await p.submitOrder();
  const body=h.calls.request.find(r=>r.url.endsWith('/orders')).data;
  assert.equal(body.address_id,2);assert.equal(body.contact_phone,address.contact_phone);assert.match(body.service_address,/测试路/);
});
test('a personal account without addresses is guided to add one and cannot bypass via offsite mode',async()=>{
  const h=harness();h.login('user');const p=h.page('pages/order/create/create.js');p.onLoad({});p.onShow();
  h.respond(h.calls.request.findIndex(r=>r.url.endsWith('/addresses/default')),{address:null});await flush();
  assert.equal(h.calls.navigate.length,1);assert.match(h.calls.navigate[0].url,/address\/edit/);
  p.setData({description:'测试加工',requiredCertType:'construction'});p.onServiceModeChange({detail:{value:'off_site'}});assert.equal(p.data.canSubmit,false);
});
function widget(role='user',extra={}){
  const h=harness();h.login(role);const methods=h.component('components/offsite-order/index.js');
  const raw=order(extra), events=[];
  const p={...methods,_active:true,_generation:0,data:{order:{...raw,...h.load('utils/personalOrder.js').labels(raw)},role,busy:false,amount:'300.00',content:'已完成服务',images:[],rating:5,comment:''},
    setData(value){Object.assign(this.data,value);},triggerEvent(name){events.push(name);}};
  return{h,p,events};
}
test('personal offsite creates original fixed deposit order and modal with server 200',async()=>{
  const{h,p}=await createForm();assert.equal(p.data.canSubmit,true);await p.submitOrder();
  const i=h.calls.request.findIndex(r=>r.url.endsWith('/orders'));const body=h.calls.request[i].data;
  assert.equal(body.service_mode,'off_site');assert.equal(body.pricing_mode,'fixed_deposit');assert.equal(body.required_cert_type,'construction');
  h.respond(i,{id:10,prepay_amount:200});assert.equal(p.data.createdPrepayAmount,'200.00');assert.equal(p.data.createdIsOffsite,true);assert.equal(p.data.showPrepay,true);
  p.onServiceModeChange({detail:{value:'on_site'}});assert.equal(p.data.serviceMode,'off_site');
});
for (const [role, type] of [['user', 'personal_quick'], ['enterprise', 'enterprise_quick']])
test(role + ' confirms the exact fee revision before independent repair payment',async()=>{
  const{h,p}=widget(role,{order_type:type});const work=p.payFee();h.calls.modal.at(-1).success({confirm:true});await flush();
  const request=h.calls.request.at(-1);assert.ok(request.url.endsWith('/orders/10/offsite/confirm-fee'));assert.equal(request.data.fee_revision,1);
  assert.equal(h.calls.navigate.length,0);h.respond(h.calls.request.length-1,{});await work;
  assert.equal(h.calls.navigate.at(-1).url,'/pages/payment/payment/payment?orderId=10&type=repair');
});
for(const change of ['logout','hide'])test('late fee confirmation cannot navigate after '+change,async()=>{
  const{h,p}=widget();const work=p.payFee();h.calls.modal.at(-1).success({confirm:true});await flush();
  if(change==='logout')h.app.globalData.token='another-session';else p.pageLifetimes.hide.call(p);
  h.respond(h.calls.request.length-1,{});await work;assert.equal(h.calls.navigate.length,0);
  if(change==='hide'){p.pageLifetimes.show.call(p);assert.equal(p.data.busy,false);}
});
test('hidden confirmation dialog cannot dispatch payment or quote request',async()=>{
  const{h,p}=widget('electrician');const work=p.quote();p.pageLifetimes.hide.call(p);h.calls.modal.at(-1).success({confirm:true});await work;
  assert.equal(h.calls.request.length,0);
});
test('HTTP200 business failure is rejected without navigation or refresh success',async()=>{
  const{h,p,events}=widget();const work=p.payFee();h.calls.modal.at(-1).success({confirm:true});await flush();
  h.calls.request.at(-1).success({statusCode:200,data:{code:200,success:false,message:'工费版本已变化'}});await work;
  assert.equal(h.calls.navigate.length,0);assert.equal(events.length,0);assert.match(h.calls.modal.at(-1).content,/版本/);
});
for(const amount of ['0','-1','300.001','100000000','1e3'])test('invalid fee '+amount+' never leaves client',async()=>{
  const{h,p}=widget('electrician');p.data.amount=amount;await p.quote();assert.equal(h.calls.request.length,0);
});
test('two taps submit only one completed-work quote, fee does not subtract deposit',async()=>{
  const{h,p}=widget('electrician');const first=p.quote();p.quote();assert.equal(h.calls.modal.length,1);
  h.calls.modal[0].success({confirm:true});await flush();assert.equal(h.calls.request.length,1);
  assert.equal(h.calls.request[0].data.amount,'300.00');h.respond(0,{});await first;assert.equal(p.data.busy,false);
});
test('refresh checks original payments then original refund; it does not create a fee charge',async()=>{
  const{h,p}=widget();const work=p.refreshFunds();await flush();assert.ok(h.calls.request[0].url.endsWith('/offsite/check-payments'));
  h.respond(0,{});await flush();assert.ok(h.calls.request[1].url.endsWith('/offsite/refund'));h.respond(1,{});await work;
  assert.equal(h.calls.request.some(r=>r.url.endsWith('/payments')),false);
});
test('independent offsite fee payment is bound to saved version and waits for real server paid fact',async()=>{
  const h=harness();h.login('user');h.app.globalData.paymentMethod='test';const api=h.load('utils/api.js').PaymentAPI;let payload;
  api.createPayment=async body=>{payload=body;return{code:200,data:{success:true,payment_no:'isolated-fee',amount:300}};};
  api.confirmTestPayment=async()=>({code:200});api.queryPayment=async()=>({code:200,data:{status:'success'}});
  const p=h.page('pages/payment/payment/payment.js');p.onLoad({orderId:'10',type:'repair'});h.respond(0,{order:order()});await flush();
  assert.equal(payload.type,'repair');assert.equal(payload.fee_revision,1);assert.equal(p.data.safePayment,true);assert.equal(p.data.offsitePayment,true);
  const check=h.calls.request.findIndex((r,i)=>i>0&&r.url.endsWith('/orders/10'));
  assert.ok(check>0);assert.equal(h.calls.redirect.length,0);
  h.respond(check,{order:order({has_paid_repair:true,status:'pending_review'})});await flush();
  assert.equal(h.calls.redirect.at(-1).url,'/pages/order/detail/detail?id=10');
});
test('home paginates national records, retries a failed page and stops at the last row',async()=>{
  const h=harness();h.login('electrician');h.app.globalData.currentRole='electrician';const p=h.page('pages/index/index.js');const work=p.loadNationalOrders();
  assert.equal(h.calls.request.length,1);assert.match(h.calls.request[0].url,/order_scope=nationwide/);
  const rows=page=>Array.from({length:20},(_,i)=>order({id:(page-1)*20+i+1,status:'pending',created_at:'2026-11-17T08:30:00+08:00'}));
  h.respond(0,{list:rows(1),pages:5});await work;assert.equal(p.data.nationalOrders.length,20);
  assert.equal(p.data.nationalOrders[0].offsiteFeeName,'300.00');
  assert.equal(p.data.nationalOrders[0].statusText,'待接单');assert.equal(p.data.nationalOrders[0].orderTypeText,'个人不上门订单');
  assert.match(p.data.nationalOrders[0].createdTime,/2026-11-17/);
  const failed=p.loadMoreNationalOrders();
  p.loadMoreNationalOrders();
  assert.equal(h.calls.request.length,2);
  h.calls.request[1].fail({errMsg:'offline'});
  await failed;
  assert.equal(p.data.nationalOrders.length,20);
  for(let page=2;page<=5;page++){
    const next=page===2?p.retryNationalOrders():p.loadMoreNationalOrders();
    const i=h.calls.request.length-1;
    assert.match(h.calls.request[i].url,new RegExp(`[?&]page=${page}(?:&|$)`));
    h.respond(i,{list:[order({id:1}),...rows(page)],pages:5});
    await next;
  }
  assert.equal(p.data.nationalOrders.length,100);
  assert.equal(p.data.nationalHasMore,false);
  p.loadMoreNationalOrders();
  assert.equal(h.calls.request.length,6);
  p.viewNationalOrder({currentTarget:{dataset:{id:100}}});
  assert.match(h.calls.navigate.at(-1).url,/detail\?id=100$/);
});
test('UI1.4: only the offsite tab paginates and cards show the administrative area and the matching fees', async () => {
  const h = harness();
  h.login('electrician');
  h.app.globalData.currentRole = 'electrician';
  const page = h.page('pages/index/index.js');
  page.setData({ currentRole: 'electrician' });
  const work = page.loadNationalOrders();
  h.respond(0, { list: [
    order({ id: 1, service_address: '不展示此地址',
      service_region: { province: '江苏省', city: '苏州市', district: '相城区' },
      accept_expires_at: '2026-11-27T10:20:00+08:00' }),
    order({ id: 2, pricing_mode: 'fixed_price', prepay_amount: '360.50', accept_expires_at: '2026-11-27T11:00:00+08:00' }),
    order({ id: 3, order_type: 'enterprise_project', proj_required_count: 3 })
  ], pages: 2 });
  await work;
  const [deposit, fixedPrice, project] = page.data.nationalOrders;
  assert.equal(deposit.cardFeeLabel, '订单押金');
  assert.equal(deposit.cardFee, '200.00');
  assert.equal(deposit.cardAddress, '江苏省苏州市相城区');
  assert.match(deposit.cardDeadline, /^2026-11-27 /);
  assert.equal(deposit.cardImage, page.data.defaultOrderImage);
  assert.equal(fixedPrice.cardFeeLabel, '一口价');
  assert.equal(fixedPrice.cardFee, '360.50');
  assert.match(fixedPrice.cardDeadline, /^2026-11-27 /);
  assert.equal(fixedPrice.cardAddress, '');
  assert.equal(project.cardFee, '600.00');
  await page.onOrderScrollLower();
  assert.equal(h.calls.request.length, 1);
  page.selectOrderTab({ currentTarget: { dataset: { tab: 'offsite' } } });
  const next = page.onOrderScrollLower();
  assert.equal(h.calls.request.length, 2);
  h.respond(1, { list: [], pages: 2 });
  await next;
});
test('UI1.4: onsite cards deduplicate only the administrative prefix and keep the server deadline', async () => {
  const h = harness();
  h.login('electrician');
  h.app.globalData.currentRole = 'electrician';
  const page = h.page('pages/index/index.js');
  const region = '江苏省苏州市相城区';
  const detail = '相城区大道88号';
  const address = { province: '江苏省', city: '苏州市', district: '相城区', detail_address: region + detail };
  const onsite = { service_mode: 'on_site', status: 'pending' };
  const work = page.loadNearbyOrders();
  h.respond(0, { list: [
    { ...onsite, id: 1, address, service_address: region + region + detail, accept_expires_at: '2026-11-27T10:20:00+08:00' },
    { ...onsite, id: 2, address },
    { ...onsite, id: 3, service_address: region + region + detail },
    { ...onsite, id: 4, service_address: region + detail }
  ] });
  await work;
  assert.equal(page.data.nearbyOrders.length, 4);
  for (const card of page.data.nearbyOrders) assert.equal(card.cardAddress, region + detail);
  assert.match(page.data.nearbyOrders[0].cardDeadline, /^2026-11-27 /);
  assert.equal(page.data.nearbyOrders[1].cardDeadline, '');
});
test('UI1.4: the home title reserves the WeChat capsule and status bar space', () => {
  const h = harness();
  const page = h.page('pages/index/index.js');
  h.wx.getWindowInfo = () => ({ statusBarHeight: 42, windowWidth: 375 });
  h.wx.getMenuButtonBoundingClientRect = () => ({ width: 88, left: 280, height: 32, top: 48 });
  page.measureHomeNavigation();
  assert.equal(page.data.navTop, 42);
  assert.equal(page.data.navHeight, 44);
  assert.equal(page.data.navInset, 99);
  h.wx.getMenuButtonBoundingClientRect = () => ({ width: 0, height: 0, top: 0 });
  page.onResize();
  assert.equal(page.data.navHeight, 44);
  assert.equal(page.data.navInset, 96);
});
test('national malformed or failed response is visible error, not empty success',async()=>{
  const h=harness();h.login();const p=h.page('pages/order/nationwide/nationwide.js');p.onLoad();
  h.respond(0,{unexpected:true});await flush();assert.match(p.data.error,/响应未确认/);assert.equal(p.data.orders.length,0);
});
test('national pagination keeps server scope and discards response after leaving',async()=>{
  const h=harness();h.login();const p=h.page('pages/order/nationwide/nationwide.js');p.onLoad();
  h.respond(0,{list:[order()],pages:2});await flush();assert.equal(p.data.hasMore,true);p.onReachBottom();
  assert.equal(h.calls.request[1].data.page,2);assert.equal(h.calls.request[1].data.order_scope,'nationwide');p.onHide();h.respond(1,{list:[order({id:11})],pages:2});await flush();assert.equal(p.data.orders.length,1);
});
test('presentation separates returned deposit from paid fee and zero platform-double-count',()=>{
  const{h}=widget();const labels=h.load('utils/personalOrder.js').labels(order({offsite_finance:{feeAmount:300,electricianAmount:255,refundState:'success'}}));
  assert.equal(labels.offsiteFeeName,'300.00');assert.equal(labels.offsiteElectricianName,'255.00');assert.equal(labels.offsiteRefundName,'押金已原路退回');
  for(const file of ['pages/order/detail/detail.wxml','pages/order-landing-detail/index.wxml']){
    const text=fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');assert.ok(text.includes('<offsite-order'));assert.ok(text.includes('!order.isOffsite'));
  }
});
test('my orders combines identity, service mode and applicable electricity type',()=>{
  const h=harness();h.login('user');h.app.globalData.currentRole='user';
  const p=h.page('pages/order/list/list.js');p.loadOrders();
  h.respond(0,{list:[order({status:'pending'}),order({id:11,service_mode:'on_site',pricing_mode:null,electricity_type:'residential'}),
    {id:12,order_type:'enterprise_quick',status:'pending'},{id:13,order_type:'enterprise_project',status:'recruiting'}]});
  const names=Object.fromEntries(p.data.orders.map(item=>[item.id,item.orderTypeText]));
  assert.equal(names[10],'个人+不上门');assert.equal(names[11],'个人+上门+居民');
  assert.equal(names[12],'企业+上门');assert.equal(names[13],'企业+上门');
});
for(const file of ['pages/order/detail/detail.js','pages/order-landing-detail/index.js']) {
  test(file+' keeps the offsite name and service stage when normalizing detail response',()=>{
    const h=harness();h.login('user');h.app.globalData.currentRole='user';const p=h.page(file);p.onLoad({id:'10'});
    h.respond(0,{order:order({status:'in_progress',contact_name:'测试用户',contact_phone:'13900000111',service_address:'测试地址',images:[],repair_images:[]})});
    assert.equal(p.data.order.orderTypeText,'个人不上门订单');assert.equal(p.data.order.offsiteStatusName,'服务中');
    assert.equal(p.data.order.isOffsite,true);assert.equal(p.data.order.offsiteFeeName,'300.00');
  });
}
test('offsite description and completed evidence preview uses the selected original image',()=>{
  const{h,p}=widget();let shown;h.wx.previewImage=value=>{shown=value;};
  p.previewImage({currentTarget:{dataset:{src:'https://example.test/work-2.jpg',urls:['https://example.test/work-1.jpg','https://example.test/work-2.jpg']}}});
  assert.equal(shown.current,'https://example.test/work-2.jpg');assert.equal(shown.urls.length,2);
});
test('late 401 from old payment cannot log out newly selected identity',async()=>{
  const h=harness();h.login('user');const api=h.load('utils/api.js').API;let loggedOut=0;h.app.logout=()=>loggedOut++;
  const work=api.request({method:'POST',url:'/payments',data:{order_id:10},showError:false}).catch(error=>error);
  h.app.globalData.token='new-session-token';h.calls.request[0].success({statusCode:401,data:{message:'旧登录过期'}});
  const error=await work;assert.equal(error.stale,true);assert.equal(loggedOut,0);
});
test('optional service proof upload reaches the quoted original order and can be removed',async()=>{
  const{h,p}=widget('electrician');h.wx.chooseImage=opts=>opts.success({tempFilePaths:['isolated-image.jpg']});
  h.load('utils/api.js').API.uploadFile=async()=>({code:200,data:{url:'/uploads/isolated-proof.jpg'}});
  p.chooseImages();await flush();assert.equal(p.data.images.length,1);
  const work=p.quote();h.calls.modal.at(-1).success({confirm:true});await flush();assert.equal(h.calls.request[0].data.repair_images[0],'/uploads/isolated-proof.jpg');h.respond(0,{});await work;
  p.removeImage({currentTarget:{dataset:{index:0}}});assert.equal(p.data.images.length,0);
});

for (const [price, mode, amount] of [['', 'fixed_deposit', '200.00'], ['350.50', 'fixed_price', '350.50']]) test(`personal prepay keeps consent while editing and submits ${mode} on the original order`, async () => {
  const h = harness(); h.login('user');
  const events = [];
  const p = { ...h.component('components/order-prepay/index.js'), data: { orderId:10, offsite:true, sharedLayout:true, opened:false, agreed:false, mode:'fixed_deposit' },
    setData(value) { Object.assign(this.data,value); }, triggerEvent(name,choice) { events.push({name,choice}); } };
  await p.confirm();
  assert.equal(h.calls.request.length,0);
  p.changeAgreement({detail:{value:['agree']}});
  p.inputSharedPrice({detail:{value:'310.20'}});
  assert.equal(p.data.agreed, true);
  p.inputSharedPrice({detail:{value:price}});
  assert.equal(p.data.mode, mode);
  assert.equal(p.data.agreed, true);
  const work = p.confirm();
  assert.ok(h.calls.request[0].url.endsWith('/orders/10/offsite/price'));
  assert.equal(h.calls.request[0].data.pricing_mode, mode);
  assert.equal(h.calls.request[0].data.amount, amount);
  assert.equal(events.length,0);
  h.respond(0,{}); await work;
  assert.equal(events[0].choice.mode, mode);
});
test('fixed price electrician submits delivery without another quote', async () => {
  const {h,p} = widget('electrician',{pricing_mode:'fixed_price',status:'in_progress'});
  const work = p.quote(); h.calls.modal.at(-1).success({confirm:true}); await flush();
  assert.equal(h.calls.request[0].data.amount,undefined);
  assert.equal(h.calls.request[0].data.repair_content,'已完成服务');
  h.respond(0,{}); await work;
});

test('offsite take routes deposit rejection to the deposit page without refreshing', async () => {
  const { h, p, events } = widget('electrician');
  const taking = p.take();
  h.calls.modal.at(-1).success({ confirm: true });
  await Promise.resolve();
  h.respond(0, { reason: 'ELECTRICIAN_DEPOSIT_REQUIRED' }, 403);
  await taking;
  const prompt = h.calls.modal.at(-1);
  assert.equal(prompt.confirmText, '去缴纳');
  assert.equal(p.data.busy, false);
  assert.deepEqual(events, []);
  prompt.success({ confirm: true });
  assert.equal(h.calls.navigate.at(-1).url, '/pages/profile/deposit/deposit');
});

test('completed order contact calls are blocked only for electricians across detail entry points', () => {
  const h = harness();
  h.login('electrician');
  const called = [];
  h.wx.makePhoneCall = ({ phoneNumber }) => called.push(phoneNumber);
  const event = { currentTarget: { dataset: { phone: '13900000111' } } };
  const call = (handler, roleKey) => {
    for (const status of ['completed_settled', 'completed_unsettle', 'settled', 'fixed_price_wait']) {
      handler.call({ data: { [roleKey]: 'electrician', order: { status } } }, event);
    }
    assert.equal(called.length, 0);
    for (const status of ['in_progress', 'pending_review', 'fixed_price_delivered']) {
      handler.call({ data: { [roleKey]: 'electrician', order: { status } } }, event);
    }
    handler.call({ data: { [roleKey]: 'user', order: { status: 'completed_settled' } } }, event);
    assert.deepEqual(called.splice(0), Array(4).fill('13900000111'));
  };
  for (const file of ['pages/order/detail/detail.js', 'pages/order-landing-detail/index.js']) {
    call(h.page(file).makePhoneCall, 'currentRole');
  }
  call(h.component('components/offsite-order/index.js').call, 'role');
});

test('onsite detail blocks blank service content and submits valid content using the existing API fields', () => {
  for (const file of ['pages/order/detail/detail.js', 'pages/order-landing-detail/index.js']) {
    const h = harness();
    h.login('electrician');
    const p = h.page(file);
    p.setData({ orderId: '10', workContent: '  ', order: { workContent: '  ', repairAmount: 20 } });
    p.completeOrder();
    assert.equal(h.calls.toast.at(-1).title, '请填写服务内容');
    assert.equal(h.calls.request.length, 0);
    p.setData({ order: { workContent: '已修复并通电', repairAmount: 20 } });
    p.completeOrder();
    assert.equal(h.calls.request.length, 1);
    assert.equal(h.calls.request[0].data.repair_content, undefined);
  }
});

test('offsite fee and fixed-price delivery both reject blank service content', async () => {
  for (const mode of ['fixed_deposit', 'fixed_price']) {
    const { h, p } = widget('electrician', { pricing_mode: mode });
    p.setData({ content: '  ' });
    await p.quote();
    assert.equal(h.calls.modal.at(-1).content, '请填写服务内容');
    assert.equal(h.calls.request.length, 0);
  }
});
