const enterpriseSession = require('../../../utils/enterpriseSession');
const orderEntry = require('../../../utils/orderEntry');
// pages/address/edit/edit.js
require('../../../utils/visitCapture').register(Page, {
  data: {
    addressId: '',
    singleAddress: false,
    formData: {
      contactName: '',
      contactSalutation: 'mr',
      contactPhone: '',
      province: '',
      city: '',
      district: '',
      detail: '',
      locationName: '', // 新增位置名称
      latitude: null,   // 新增经度
      longitude: null,  // 新增纬度
      isDefault: false
    },
    saving: false,
    isEdit: false
  },

  onLoad(options = {}) {
    const app = getApp();
    this._account = orderEntry.key(app);
    this.setData({ singleAddress: ['user', 'enterprise'].includes(app.globalData.userInfo?.current_role) });
    this._unloaded = false;
    this._fromOrder = options.from === 'order-create';
    if (options.id) {
      this.setData({ addressId: options.id, isEdit: true });
      this.loadAddressDetail();
    }
  },

  onUnload() { this._unloaded = true; },
  _current() { return !this._unloaded && !!this._account && this._account === orderEntry.key(getApp()); },

  // 加载地址详情
  loadAddressDetail() {
    const app = getApp();
    enterpriseSession.request({
      url: `${app.globalData.baseUrl}/addresses/${this.data.addressId}`,
      method: 'GET',
      header: {
        'Authorization': `Bearer ${app.globalData.token}`
      },
      success: (res) => {
        if (!this._current()) return;
        const ok = res?.data?.code === 0 || res?.data?.code === 200;
        const payload = res?.data?.data;
        if (ok && payload) {
          const item = payload.address || payload;
          const mapped = {
            contactName: item.contact_name || item.contactName || '',
            contactPhone: item.contact_phone || item.contactPhone || '',
            province: item.province || '',
            city: item.city || '',
            district: item.district || '',
            detail: item.detail_address || item.detail || '',
            locationName: item.location_name || item.locationName || '',
            latitude: typeof item.latitude !== 'undefined' ? item.latitude : null,
            longitude: typeof item.longitude !== 'undefined' ? item.longitude : null,
            isDefault: !!(item.is_default || item.isDefault)
          };
          if (this.data.singleAddress) {
            mapped.contactSalutation = item.contact_salutation === 'ms' ? 'ms' : 'mr';
          }
          const initial = this.data.singleAddress
            ? { ...mapped, contactSalutation: item.contact_salutation ?? null }
            : mapped;
          this._initialAddressForm = JSON.stringify(initial);
          this.setData({ formData: mapped });
        } else {
          wx.showToast({ title: res?.data?.message || '加载地址失败', icon: 'none' });
        }
      }
    });
  },

  // 输入联系人
  onContactNameInput(e) {
    this.setData({ 'formData.contactName': e.detail.value });
  },

  onContactSalutationChange(e) {
    this.setData({ 'formData.contactSalutation': e.detail.value });
  },

  // 输入电话
  onContactPhoneInput(e) {
    this.setData({ 'formData.contactPhone': e.detail.value });
  },

  // 选择地区 (调用微信地图选点)
  chooseLocation() {
    if (!this._current()) return;
    const that = this;
    const app = getApp();

    // 优先使用当前表单的坐标，其次使用全局定位，最后不传(让API自动定位)
    let latitude = that.data.formData.latitude;
    let longitude = that.data.formData.longitude;

    // 如果表单没有坐标，且全局有坐标，则使用全局坐标
    if (!latitude && app.globalData.location) {
      latitude = app.globalData.location.latitude;
      longitude = app.globalData.location.longitude;
    }

    // 转换为数字或undefined，避免空字符串
    latitude = latitude ? Number(latitude) : undefined;
    longitude = longitude ? Number(longitude) : undefined;

    wx.chooseLocation({
      latitude: latitude,
      longitude: longitude,
      success(res) {
        if (!that._current()) return;
        console.log('地图选点结果:', res);
        // 解析地址 (简单解析，为了满足后端必填校验)
        // 腾讯地图返回的 address 通常格式为 "北京市海淀区..." 或 "广东省深圳市南山区..."
        // 我们尝试提取省市区
        const parsed = that.parseAddress(res.address);

        that.setData({
          'formData.locationName': res.name, // 地点名称，如"冠华苑"
          'formData.province': parsed.province,
          'formData.city': parsed.city,
          'formData.district': parsed.district,
          'formData.detail': res.address, // 将详细地址填入
          'formData.latitude': res.latitude,
          'formData.longitude': res.longitude
        });
      },
      fail(err) {
        console.error('地图选点失败/取消:', err);
        // 如果是权限问题，可能需要引导用户打开权限
        if ((err.errMsg || '').includes('auth deny')) {
          wx.showModal({
            title: '提示',
            content: '需要获取您的地理位置授权，请在设置中打开',
            success(modalRes) {
              if (modalRes.confirm) {
                wx.openSetting();
              }
            }
          });
        }
      }
    });
  },

  // 简单的地址解析辅助函数
  // 地址解析辅助函数 - 增强版，支持更多地址格式
parseAddress(addressStr) {
  if (!addressStr) return { province: '', city: '', district: '' };

  console.log('原始地址:', addressStr);

  let province = '';
  let city = '';
  let district = '';

  // 1. 直辖市快速匹配（北京、上海、天津、重庆）
  if (addressStr.startsWith('北京市')) {
    province = '北京市';
    city = '北京市';
    const districtMatch = addressStr.match(/北京市(.+?[区县])/);
    district = districtMatch ? districtMatch[1] : '';
    console.log('解析结果(直辖市):', { province, city, district });
    return { province, city, district };
  }
  else if (addressStr.startsWith('上海市')) {
    province = '上海市';
    city = '上海市';
    const districtMatch = addressStr.match(/上海市(.+?[区县])/);
    district = districtMatch ? districtMatch[1] : '';
    console.log('解析结果(直辖市):', { province, city, district });
    return { province, city, district };
  }
  else if (addressStr.startsWith('天津市')) {
    province = '天津市';
    city = '天津市';
    const districtMatch = addressStr.match(/天津市(.+?[区县])/);
    district = districtMatch ? districtMatch[1] : '';
    console.log('解析结果(直辖市):', { province, city, district });
    return { province, city, district };
  }
  else if (addressStr.startsWith('重庆市')) {
    province = '重庆市';
    city = '重庆市';
    const districtMatch = addressStr.match(/重庆市(.+?[区县])/);
    district = districtMatch ? districtMatch[1] : '';
    console.log('解析结果(直辖市):', { province, city, district });
    return { province, city, district };
  }

  // 2. 自治区/特别行政区
  if (addressStr.startsWith('香港') || addressStr.startsWith('澳门') || addressStr.startsWith('台湾')) {
    if (addressStr.startsWith('香港')) {
      province = '香港特别行政区';
      city = '香港';
    } else if (addressStr.startsWith('澳门')) {
      province = '澳门特别行政区';
      city = '澳门';
    } else if (addressStr.startsWith('台湾')) {
      province = '台湾省';
      city = '台湾';
    }
    console.log('解析结果(自治区):', { province, city, district });
    return { province, city, district };
  }

  // 3. 非直辖市：使用正则匹配省份（省/自治区）
  // 匹配 "河北省"、"山东省"、"河南省" 等
  const provinceMatch = addressStr.match(/^([^市\s区]+?(?:省|自治区))/);
  if (provinceMatch) {
    province = provinceMatch[1];
  }

  // 4. 提取城市：查找"XX市"
  // 先尝试匹配 "石家庄市"、"唐山市" 等
  if (province) {
    const afterProvince = addressStr.slice(province.length);
    const cityMatch = afterProvince.match(/^([^市\s区]+?市)/);
    if (cityMatch) {
      city = cityMatch[1];
    }
  }

  // 5. 提取区县
  if (city) {
    const afterCity = addressStr.slice((province + city).length);
    // 匹配 "长安区"、"朝阳区"、"海淀区" 等
    const districtMatch = afterCity.match(/^(.+?[区县])/);
    if (districtMatch) {
      district = districtMatch[1];
    }
  }

  // 6. 如果解析失败，使用简单分割作为 fallback
  if (!province || !city) {
    const parts = addressStr.split(/[\s,，]+/).filter(p => p && p.length > 0);
    if (parts.length >= 1) province = parts[0];
    if (parts.length >= 2) city = parts[1];
    if (parts.length >= 3) district = parts[2];
  }

  // 7. 确保 city 不为空，如果 province 有值但 city 为空，尝试从 province 提取
  if (province && !city) {
    // 省份可能是 "河北省"，从中提取 "石家庄市"
    const cityFromProvince = province.match(/([^省]+)省/);
    if (cityFromProvince) {
      city = province.replace('省', '市');
    } else {
      // 使用省份名 + "市" 作为默认
      city = province + '市';
    }
  }

  console.log('解析结果:', { province, city, district });

  return { province, city, district };
},
  // 选择地区 旧的方法。
  chooseRegion() {
    const that = this;
    wx.chooseLocation({
      success(res) {
        that.setData({
          'formData.province': res.address.split(' ')[0] || '',
          'formData.city': res.address.split(' ')[1] || '',
          'formData.district': res.address.split(' ')[2] || '',
          'formData.detail': res.name
        });
      }
    });
  },

  // 输入详细地址
  onDetailInput(e) {
    this.setData({ 'formData.detail': e.detail.value });
  },

  // 切换默认地址
  toggleDefault() {
    this.setData({ 'formData.isDefault': !this.data.formData.isDefault });
  },

  // 保存地址
  saveAddress() {
    if (!this._current() || this.data.saving) return;
    if (this._fromOrder && this.data.isEdit && this._initialAddressForm === JSON.stringify(this.data.formData)) {
      this._finishAddressSave(this.data.addressId);
      return;
    }
    if (!this.validateForm()) return;

    this.setData({ saving: true });

    const app = getApp();
    const url = this.data.isEdit
      ? `${app.globalData.baseUrl}/addresses/${this.data.addressId}`
      : `${app.globalData.baseUrl}/addresses`;
    const method = this.data.isEdit ? 'PUT' : 'POST';


    // ① 直接使用 formData
    const { contactSalutation, ...fields } = this.data.formData;
    const formData = this.data.singleAddress ? { ...fields, contactSalutation: contactSalutation || 'mr' } : fields;
    // ② 打印确认实际提交的数据

    // ③ 调用接口
    enterpriseSession.request({
      url,
      method,
      header: {
        'Authorization': `Bearer ${app.globalData.token}`
      },

      data: formData,
      success: (res) => {
        if (!this._current()) return;
        this.setData({ saving: false });
        if (res.data.code === 0 || res.data.code === 200) {
          const address = res.data.data?.address;
          wx.showToast({ title: '保存成功！', icon: 'none', duration: 1500 });
          this._emitAddressSaved(address?.id);
          setTimeout(() => this._returnFromAddress(), 1500);
        } else {
          wx.showToast({ title: res.data.message || '保存失败', icon: 'none' });
        }
      },
      fail: () => {
        if (!this._current()) return;
        this.setData({ saving: false });
        wx.showToast({ title: '网络错误', icon: 'none' });
      }
    });
  },

  _emitAddressSaved(id) {
    if (id) this.getOpenerEventChannel?.()?.emit?.('addressSaved', { id });
  },

  _finishAddressSave(id) {
    this._emitAddressSaved(id);
    this._returnFromAddress();
  },

  _returnFromAddress() {
    if (!this._current()) return;
    if (getCurrentPages().length > 1) wx.navigateBack();
    else wx.redirectTo({ url: '/pages/address/list/list' });
  },

  // 表单验证
  validateForm() {
    const { contactName, contactPhone, detail } = this.data.formData;

    if (!contactName.trim()) {
      wx.showToast({ title: '请输入联系人', icon: 'none' });
      return false;
    }
    const hanCount = (contactName.match(/[\u4e00-\u9fa5]/g) || []).length;
    if (hanCount < 2) {
      wx.showToast({ title: '联系人姓名至少需要两个汉字', icon: 'none' });
      return false;
    }

    if (!contactPhone.trim()) {
      wx.showToast({ title: '请输入联系电话', icon: 'none' });
      return false;
    }

    const phoneReg = /^1[3-9]\d{9}$/;
    if (!phoneReg.test(contactPhone)) {
      wx.showToast({ title: '请输入正确的手机号', icon: 'none' });
      return false;
    }

    if (!detail.trim()) {
      wx.showToast({ title: '请输入详细地址', icon: 'none' });
      return false;
    }

    // 验证省市区
    const { province, city, district } = this.data.formData;
    if (!province) {
      wx.showToast({ title: '请选择地区', icon: 'none' });
      return false;
    }
    if (!city) {
      wx.showToast({ title: '请选择城市', icon: 'none' });
      return false;
    }

    return true;
  }
});
