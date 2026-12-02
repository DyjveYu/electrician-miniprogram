const test = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./helpers/contentHarness');

test('new order images accumulate to three and can be removed and replaced', () => {
  const h = harness();
  const page = h.page('pages/order/create/create.js');
  let picker;
  h.wx.chooseImage = options => { picker = options; };

  page.chooseImage();
  assert.equal(picker.count, 3);
  assert.deepEqual(Array.from(picker.sourceType), ['album', 'camera']);
  picker.success({ tempFilePaths: ['a', 'b'] });
  page.chooseImage();
  assert.equal(picker.count, 1);
  picker.success({ tempFilePaths: ['c', 'overflow'] });
  assert.deepEqual(Array.from(page.data.images), ['a', 'b', 'c']);

  page.removeSiteImage({ currentTarget: { dataset: { index: 1 } } });
  page.chooseImage();
  assert.equal(picker.count, 1);
  picker.success({ tempFilePaths: ['d'] });
  assert.deepEqual(Array.from(page.data.images), ['a', 'c', 'd']);
});

test('submission rejects an excess image count before uploading or creating an order', async () => {
  const h = harness();
  const page = h.page('pages/order/create/create.js');
  page.setData({ images: ['a', 'b', 'c', 'd'] });
  page.validateForm = () => true;
  page.uploadImage = () => assert.fail('unexpected upload');
  await page.submitOrder();
  assert.match(h.calls.toast.at(-1).title, /最多上传3张/);
  assert.equal(page.data.submitting, false);
  assert.equal(h.calls.request.length, 0);
});
