const personalOrder = require('../../../utils/personalOrder');
const enterpriseSession = require('../../../utils/enterpriseSession');
const { regionError, isTakeSuccess } = require('../../../utils/orderTakeFeedback');
// pages/order/list/list.js
const app = getApp();
const { getDisplayStatusText, mapOrderToDisplayStatus } = require('../../../utils/util');
require('../../../utils/visitCapture').register(Page, {
  data: {
    // 单一“我的订单”Tab
    currentTab: 0,
    tabs: [
      { name: '我的工单', status: 'all' }
    ],
    orders: [],
    loading: false,
    hasMore: true,
    page: 1,
    pageSize: 10
  },

  onLoad(options) {
    // 如果从其他页面传入tab参数
    if (options.tab) {
      const tabIndex = parseInt(options.tab);
      if (tabIndex >= 0 && tabIndex < this.data.tabs.length) {
        this.setData({ currentTab: tabIndex });
      }
    }
    this.setData({
      currentRole: app.globalData.currentRole || 'user'
    });
    this.loadOrders();
  },

  onShow() {
    // 检查是否被冻结
    if (app.checkFrozenAndRedirect()) {
      return;
    }
    // 更新当前角色
    this.setData({
      currentRole: app.globalData.currentRole || 'user'
    });
    // 页面显示时刷新数据
    this.refreshOrders();
  },

  onPullDownRefresh() {
    this.refreshOrders();
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) {
      this.loadMoreOrders();
    }
  },

  // 切换Tab（当前仅一个Tab，预留兼容）
  switchTab(e) {
    const index = e.currentTarget.dataset.index;
    if (index !== this.data.currentTab) {
      this.setData({ currentTab: index });
    }
  },

  // 刷新订单列表
  refreshOrders() {
    this.setData({
      orders: [],
      page: 1,
      hasMore: true
    });
    this.loadOrders();
  },

  // 加载订单列表
  loadOrders() {
    if (this.data.loading) return;

    this.setData({ loading: true });

    const app = getApp();

    enterpriseSession.request({
      url: `${app.globalData.baseUrl}/orders`,
      method: 'GET',
      header: {
        'Authorization': `Bearer ${app.globalData.token}`
      },
      data: {
        // 统一为“我的订单”：用户查看自己的订单；电工查看自己接的订单
        my_orders: true,
        page: this.data.page,
        limit: this.data.pageSize,
        // 2026.2.13修改排序功能
        sort_by: 'updated_at',  // 按更新时间排序
        sort_order: 'desc'      // 倒序，最新的在前
      },
      // 2026.2.13 修改排序功能
      success: (res) => {
        wx.stopPullDownRefresh();
        this.setData({ loading: false });

        if (res.data.code === 0 || res.data.code === 200) {
          const newOrders = res.data.data.list || [];
          const normalizedOrders = newOrders.map(o => {
            const display = mapOrderToDisplayStatus(o);
            const appRole = app.globalData.currentRole || 'user';

            // 计算工单总费用（同详情页逻辑）
            // 注意：列表接口返回 snake_case 字段（如 proj_total_amount），详情接口返回 camelCase（如 projTotalAmount）
            const isProject = o.order_type === 'enterprise_project';
            const prepay = Number(o.prepay_amount || o.amount || 0);
            const repair = Number(o.final_amount || o.repair_amount || 0);
            const orderStatus = o.status;

            let totalAmount = null;
            if (isProject && o.proj_total_amount) {
              // 多日工程：企业和电工看到实际到账金额（扣除15%平台费），同详情页
              totalAmount = (appRole === 'enterprise' || appRole === 'electrician') ? (Number(o.proj_total_amount) * 0.85).toFixed(2) : Number(o.proj_total_amount).toFixed(2);
            } else if (['in_progress', 'pending_review', 'completed_settled', 'pending_repair_payment'].includes(orderStatus) && (prepay > 0 || repair > 0)) {
              // 维修安装费合计：预付款 + 维修款，同详情页 installFee
              totalAmount = (prepay + repair).toFixed(2);
            } else if (prepay > 0) {
              // 仅预付款
              totalAmount = prepay.toFixed(2);
            }

            return {
              ...o,
              statusText: display.text,
              displayStatus: display.code,
              orderNumber: o.orderNumber || o.order_no,
              createTime: this.formatOrderTime(o.createTime || o.created_at),
              serviceTypeName: o.title || o.serviceTypeName || (o.serviceType && o.serviceType.name) || '未知服务',
              ...personalOrder.labels(o),
              orderTypeText: this.getOrderTypeText(o),
              // 确保有更新时间字段用于排序
              updatedAt: o.updated_at || o.updatedAt || o.updateTime || o.created_at || o.createTime,
              totalAmount: o.service_mode === 'off_site' ? (Number(o.offsite_finance?.feeAmount || (isProject ? (o.project_price_estimate?.total ?? o.final_amount) : 0)) > 0 ? Number(o.offsite_finance?.feeAmount || o.project_price_estimate?.total || o.final_amount).toFixed(2) : null) : totalAmount,
              ...this.computeActionFlags(o)
            };
          });

          // 获取更新时间的辅助函数
          const getUpdateTime = (item) => {
            const time = item.updatedAt || item.updated_at || item.updateTime || item.createTime || item.created_at;
            return time ? new Date(time).getTime() : 0;
          };

          let finalOrders = [];

          if (this.data.page === 1) {
            // 第一页：按更新时间倒序排序
            finalOrders = normalizedOrders.sort((a, b) => {
              return getUpdateTime(b) - getUpdateTime(a);
            });
          } else {
            // 后续页：直接追加，保持原有顺序
            finalOrders = this.data.orders.concat(normalizedOrders);
          }

          this.setData({
            orders: finalOrders,
            hasMore: normalizedOrders.length === this.data.pageSize
          });

          // 调试日志
          console.log(`第${this.data.page}页加载完成，共${finalOrders.length}条订单`);
          if (finalOrders.length > 0) {
            console.log('最新订单时间:', finalOrders[0].createTime);
          }
        } else {
          wx.showToast({ title: res.data.message || '加载失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.stopPullDownRefresh();
        this.setData({ loading: false });
        wx.showToast({ title: '网络错误，请重试', icon: 'none' });
      }
    });
  },

  // 加载更多订单
  loadMoreOrders() {
    this.setData({ page: this.data.page + 1 });
    this.loadOrders();
  },

  // 查看订单详情
  viewOrderDetail(e) {
    const orderId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/order/detail/detail?id=${orderId}`
    });
  },

  // 取消订单
  cancelOrder(e) {
    const orderId = e.currentTarget.dataset.id;
    const that = this;

    wx.showModal({
      title: '确认取消',
      content: '确定要取消这个订单吗？',
      success(res) {
        if (res.confirm) {
          that.performCancelOrder(orderId);
        }
      }
    });
  },

  // 执行取消订单
  performCancelOrder(orderId) {
    const app = getApp();

    enterpriseSession.request({
      url: `${app.globalData.baseUrl}/orders/${orderId}/cancel`,
      method: 'POST',
      header: {
        'Authorization': `Bearer ${app.globalData.token}`
      },
      success: (res) => {
        if (res.data.code === 0) {
          wx.showToast({ title: '订单已取消', icon: 'success' });
          this.refreshOrders();
        } else {
          wx.showToast({ title: res.data.message || '取消失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络错误，请重试', icon: 'none' });
      }
    });
  },

  // 接单（电工）
  acceptOrder(e) {
    const orderId = e.currentTarget.dataset.id;
    const app = getApp();
    this._takingOrders = this._takingOrders || new Set();
    if (this._takingOrders.has(orderId)) return;
    this._takingOrders.add(orderId);

    enterpriseSession.request({
      url: `${app.globalData.baseUrl}/orders/${orderId}/take`,
      method: 'POST',
      header: {
        'Authorization': `Bearer ${app.globalData.token}`
      },
      success: (res) => {
        this._takingOrders.delete(orderId);
        const regionMessage = regionError(res);
        if (regionMessage) {
          wx.showModal({ title: '暂无法接单', content: regionMessage, showCancel: false, confirmColor: '#16835c' });
          this.refreshOrders();
        } else if (isTakeSuccess(res)) {
          wx.showToast({ title: '接单成功', icon: 'success' });
          this.refreshOrders();
        } else {
          wx.showToast({ title: res.data.message || '接单失败', icon: 'none' });
        }
      },
      fail: () => {
        this._takingOrders.delete(orderId);
        wx.showToast({ title: '网络错误，请重试', icon: 'none' });
        this.refreshOrders();
      }
    });
  },

  // 完成订单（电工）
  completeOrder(e) {
    const orderId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/order/detail/detail?id=${orderId}&action=complete`
    });
  },

  // 去支付（用户）
  goToPay(e) {
    const orderId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/payment/payment/payment?orderId=${orderId}`
    });
  },

  // 联系对方
  contactUser(e) {
    const phone = e.currentTarget.dataset.phone;
    wx.makePhoneCall({
      phoneNumber: phone
    });
  },

  // 格式化订单时间
  formatOrderTime(time) {
    if (!time) return '';
    const date = new Date(time);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    const second = String(date.getSeconds()).padStart(2, '0');
    return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
  },

  // 计算操作权限
  computeActionFlags(order) {
    const app = getApp();
    const currentRole = app.globalData.currentRole || 'user';
    const status = order.status;

    return {
      canCancel: (currentRole === 'user' && (status === 'pending' || status === 'in_progress')),
      canAccept: (currentRole === 'electrician' && status === 'pending'),
      canComplete: (currentRole === 'electrician' && status === 'in_progress'),
      canPay: (currentRole === 'user' && status === 'completed_settled' && !order.has_paid_repair),
      canReview: (currentRole === 'user' && status === 'completed_settled' && !order.has_review)
    };
  },

  // 工单类型映射（同详情页 getOrderTypeText）
  getOrderTypeText(order) {
    const type = order.order_type || order.orderType;
    const identity = ({ personal_quick: '个人', enterprise_quick: '企业', enterprise_project: '企业' })[type];
    if (!identity) return personalOrder.typeName(order);

    const service = order.service_mode === 'off_site' ? '不上门' : '上门';
    const electricity = identity === '企业' && personalOrder.isExplicit(order)
      ? ''
      : ({ residential: '居民', industrial: '工商业' })[order.electricity_type];
    return [identity, service, electricity].filter(Boolean).join('+');
  },

  // 格式化相对时间（保留原方法，可能其他地方用到）
  formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;

    if (diff < 60000) {
      return '刚刚';
    } else if (diff < 3600000) {
      return Math.floor(diff / 60000) + '分钟前';
    } else if (diff < 86400000) {
      return Math.floor(diff / 3600000) + '小时前';
    } else {
      return date.toLocaleDateString();
    }
  }
});
