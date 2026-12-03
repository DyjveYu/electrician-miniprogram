const orderEntry = require('./orderEntry');
let pending = null;
function typeName(order) {
  const type = typeof order === 'string' ? order : order?.order_type || order?.orderType;
  if (type === 'enterprise_project' && order?.service_mode === 'off_site') return order.pricing_mode === 'fixed_price' ? '企业多人不上门一口价' : '企业多人不上门订单';
  if (type === 'enterprise_quick' && order?.service_mode === 'off_site') return '企业不上门订单';
  if (type === 'personal_quick' && order?.service_mode === 'off_site') return '个人不上门订单';
  return ({ enterprise_project: '企业多日工程', enterprise_quick: '企业快修订单', personal_quick: '个人快修订单' })[type] || type || '';
}
function isExplicit(order) {
  return ['personal_quick', 'enterprise_quick', 'enterprise_project'].includes(order?.order_type) && (order.service_mode != null || order.required_cert_type != null || order.pricing_mode != null);
}
function isEnterpriseOnsite(order) {
  return order?.order_type === 'enterprise_quick' && order.service_mode === 'on_site';
}
function detailTypeName(order, showElectricity) {
  const identity = ({ personal_quick: '个人', enterprise_quick: '企业', enterprise_project: '企业' })[order.order_type || order.orderType];
  if (!identity) return typeName(order);

  const service = order.service_mode === 'off_site' ? '不上门' : '上门';
  const electricity = showElectricity
    ? ({ residential: '居民', industrial: '工商业' })[order.electricity_type] || ''
    : '';
  return identity + service + electricity;
}

function labels(order) {
  const onsitePrepay = order.is_order_owner === true && isEnterpriseOnsite(order) && order.status === 'pending_payment' && !order.has_paid_prepay;
  const phone = order.contact_phone;
  const ownerContactPhone = order.is_order_owner === true && isExplicit(order) &&
    ['on_site', 'off_site'].includes(order.service_mode) && typeof phone === 'string' && /^1[3-9]\d{9}$/.test(phone) ? phone : '';
  return {
    ...require('./offsiteOrder').labels(order),
    orderTypeText: onsitePrepay ? '企业上门订单' : typeName(order),
    prepayLabel: onsitePrepay ? '上门费' : '预付款',
    ownerContactPhone,
    isExplicitSingle: isExplicit(order),
    isNewEnterprise: ['enterprise_quick', 'enterprise_project'].includes(order.order_type) && isExplicit(order),
    isNewProject: order.order_type === 'enterprise_project' && isExplicit(order),
    projectStartDateName: projectDate(order.proj_start_time || order.projStartTime),
    projectEndDateName: projectDate(order.proj_end_time || order.projEndTime),
    serviceModeName: ({ on_site: '上门服务', off_site: '不上门服务' })[order.service_mode] || '未记录',
    requiredCertName: require('./orderCertificateOptions').label(order.required_cert_type, ['personal_quick', 'enterprise_quick', 'enterprise_project'].includes(order.order_type)),
    electricityTypeName: ({ residential: '居民用电', industrial: '工商业用电' })[order.electricity_type] || '未记录'
  };
}
function projectDate(value) {
  if (!value) return '未记录';
  const parsed = new Date(value);
  if (/[TZ]|[+-]\d{2}:?\d{2}$/.test(String(value)) && !Number.isFinite(parsed.getTime())) return '未记录';
  const date = typeof value === 'string' && !/[TZ]|[+-]\d{2}:?\d{2}$/.test(value)
    ? value.slice(0, 10) : new Date(new Date(value).getTime() + 8 * 3600000).toISOString().slice(0, 10);
  return require('./projectOrder').label(date) || '未记录';
}
// 只由主动确认事件写入，不能靠 URL 参数恢复同意；跨账号或消费后失效。
function grant(app, id, choice) { pending = { choice, key: orderEntry.key(app), id: String(id) }; }
function consume(app, id) {
  const value = pending;
  pending = null;
  return !!value?.key && value.key === orderEntry.key(app) && value.id === String(id) && (value.choice || true);
}
function clear() { pending = null; }
module.exports = { isExplicit, isEnterpriseOnsite, typeName, detailTypeName, labels, grant, consume, clear };
