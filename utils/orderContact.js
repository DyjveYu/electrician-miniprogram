const phonePattern = /^1[3-9]\d{9}$/;
const maskedPattern = /^1[3-9]\d\*{4}\d{4}$/;

function validPhone(phone) {
  return typeof phone === 'string' && phonePattern.test(phone);
}

function fields(order, role) {
  const showOrderUserPhone = role === 'electrician' && Object.prototype.hasOwnProperty.call(order, 'order_user_phone');
  const orderUserPhone = showOrderUserPhone && validPhone(order.order_user_phone) ? order.order_user_phone : '';
  const addressPhone = order.contact_phone || order.contactPhone || '';
  const hasAddressPhone = validPhone(addressPhone);
  const contactPhone = hasAddressPhone && (role !== 'electrician' || showOrderUserPhone) ? addressPhone : '';
  const masked = maskedPattern.test(order.contact_phone_masked) ? order.contact_phone_masked :
    (hasAddressPhone ? addressPhone.slice(0, 3) + '****' + addressPhone.slice(-4) : '');
  return { showOrderUserPhone, orderUserPhone, contactPhone, contactDisplay: contactPhone || masked };
}

function clear(page) {
  page._detailRequest = null;
  page._fetchingDetail = false;
  const order = page.data.order;
  if (order && (order.showOrderUserPhone || order.contactPhone || order.ownerContactPhone)) {
    page.setData({ order: { ...order, showOrderUserPhone: false, orderUserPhone: '', ownerContactPhone: '', contactPhone: '', contactDisplay: '' } });
  }
}

function resetOpenDetails() {
  if (typeof getCurrentPages !== 'function') return;
  for (const page of getCurrentPages()) page.resetOrderDetailSession?.();
}

module.exports = { fields, clear, resetOpenDetails };
