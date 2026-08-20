// 状态：warehouses 为分仓数组 [{ id, name, codes: [] }]
// printStatus: 'pending'(待打印) | 'printing'(打印中/可停止) | 'printed'(已打印-绿) | 'reprinted'(再次打印完成-深绿) | 'failed'(失败)
// shipStatus: 'pending'(待发货) | 'shipping'(发货中) | 'shipped'(已发货) | 'failed'(发货失败)
let state = {
  warehouses: [],
  activeWarehouseId: null,
  collapsedWarehouses: {},
  printStatus: {},
  shipStatus: {},
  skuStats: {},  // 商品编码 → 页面数量
  isSingleOrder: false,  // 是否处于一单一货模式
  sortMode: 'count',  // 'count' 按数量降序 | 'order' 按添加顺序
  mode: 'auto',  // 'auto' 自动统计模式 | 'warehouse' 分仓管理模式
  autoOrder: [],  // 自动模式下的商品发现顺序
  config: {
<<<<<<< HEAD
    intervalTime: 0.5,
    pageLoadTime: 0.5,
    waybillTime: 3,
    retryCount: 1,
    printerName: 'AEQ918T2',
    autoResetTime: '13:00',
    confirmReturnTime: 1,
    searchTime:1,
    inputTime: 0.5,
  },
  lastAutoResetDate: null,  // 上次自动刷新的日期（YYYY-MM-DD）
  printLog: {},  // 当前会话的打印统计: { code: orderCount }
  _latestPrintCode: null,  // 最近一次打印（用于今日统计面板红色背景高亮）
  _prevPrintCode: null,    // 上一次打印（用于今日统计面板绿色背景高亮）
=======
    intervalTime: 1,
    pageLoadTime: 1,
    waybillTime: 2,
    retryCount: 1,
    printerName: 'AEQ918T2'
  },
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  isPrinting: false,
  isShipping: false,
  currentCode: null,
  currentReprint: false,
  printQueue: [],
<<<<<<< HEAD
  shipQueue: [],
  _printTimeoutId: null,   // popup 侧打印超时定时器 ID
  _shipTimeoutId: null     // popup 侧发货超时定时器 ID
=======
  shipQueue: []
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
};

// 生成唯一ID
function genId() {
  return 'wh_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// 获取所有商品编码
// auto模式：返回 skuStats 的所有 key（即页面上统计到的商品）
// warehouse模式：返回所有分仓的商品编码（扁平化）
function getAllCodes() {
  if (state.mode === 'auto') {
    return Object.keys(state.skuStats);
  }
  return state.warehouses.flatMap(w => w.codes);
}

// 根据 code 查找所属分仓
function findWarehouseByCode(code) {
  return state.warehouses.find(w => w.codes.includes(code));
}

const elements = {
  codeInput: document.getElementById('codeInput'),
  addBtn: document.getElementById('addBtn'),
  codeList: document.getElementById('codeList'),
  importBtn: document.getElementById('importBtn'),
  clearBtn: document.getElementById('clearBtn'),
  printAllBtn: document.getElementById('printAllBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsPanel: document.getElementById('settingsPanel'),
  intervalTime: document.getElementById('intervalTime'),
  pageLoadTime: document.getElementById('pageLoadTime'),
  waybillTime: document.getElementById('waybillTime'),
  retryCount: document.getElementById('retryCount'),
  printerName: document.getElementById('printerName'),
  statusBar: document.getElementById('statusBar'),
  progressInfo: document.getElementById('progressInfo'),
  logSection: document.getElementById('logSection'),
  logContent: document.getElementById('logContent'),
  clearLogBtn: document.getElementById('clearLogBtn'),
  warehouseSelect: document.getElementById('warehouseSelect'),
  addWarehouseBtn: document.getElementById('addWarehouseBtn'),
  refreshStatsBtn: document.getElementById('refreshStatsBtn'),
  singleOrderBadge: document.getElementById('singleOrderBadge'),
<<<<<<< HEAD
  sortToggleBtn: document.getElementById('sortToggleBtn'),
  nextBtn: document.getElementById('nextBtn'),
  autoResetTime: document.getElementById('autoResetTime'),
  confirmReturnTime: document.getElementById('confirmReturnTime'),
  searchTime: document.getElementById('searchTime'),
  inputTime: document.getElementById('inputTime'),
  logBtn: document.getElementById('logBtn'),
  logPanel: document.getElementById('logPanel'),
  printLogContent: document.getElementById('printLogContent'),
  clearPrintLogBtn: document.getElementById('clearPrintLogBtn')
=======
  sortToggleBtn: document.getElementById('sortToggleBtn')
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
};

// 兼容旧版存储格式：codes 可能是字符串数组或对象数组
function migrateState(saved) {
  // 迁移旧版 codes → warehouses
  if (!saved.warehouses || !Array.isArray(saved.warehouses)) {
    let oldCodes = [];
    if (Array.isArray(saved.codes)) {
      oldCodes = saved.codes.map(c => (typeof c === 'string' ? c : c.code)).filter(Boolean);
    }
    saved.warehouses = [{
      id: 'wh_default',
      name: '默认仓库',
      codes: oldCodes
    }];
    saved.activeWarehouseId = 'wh_default';
    delete saved.codes;
  }
  if (!saved.printStatus || typeof saved.printStatus !== 'object') {
    saved.printStatus = {};
  }
  if (!saved.shipStatus || typeof saved.shipStatus !== 'object') {
    saved.shipStatus = {};
  }
  if (!saved.collapsedWarehouses || typeof saved.collapsedWarehouses !== 'object') {
    saved.collapsedWarehouses = {};
  }
  if (!saved.mode || (saved.mode !== 'auto' && saved.mode !== 'warehouse')) {
    saved.mode = 'auto';
  }
  if (!saved.autoOrder || !Array.isArray(saved.autoOrder)) {
    saved.autoOrder = [];
  }
  // 旧字段清理
  saved.isRunning = false;
  saved.currentIndex = -1;
  return saved;
}

function loadState() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['jushuitanAutomation'], (result) => {
      const saved = migrateState(result.jushuitanAutomation || {});
      state.warehouses = saved.warehouses || [];
      state.activeWarehouseId = saved.activeWarehouseId || (state.warehouses[0]?.id || null);
      state.collapsedWarehouses = saved.collapsedWarehouses || {};
      state.printStatus = saved.printStatus || {};
      state.shipStatus = saved.shipStatus || {};
      state.sortMode = saved.sortMode || 'count';
      state.mode = saved.mode || 'auto';
      state.autoOrder = saved.autoOrder || [];
      state.config = { ...state.config, ...(saved.config || {}) };
      // 启动时清理可能残留的 printing/shipping 状态
      Object.keys(state.printStatus).forEach(code => {
        if (state.printStatus[code] === 'printing') {
          state.printStatus[code] = 'pending';
        }
      });
      Object.keys(state.shipStatus).forEach(code => {
        if (state.shipStatus[code] === 'shipping') {
          state.shipStatus[code] = 'pending';
        }
      });
      state.isPrinting = false;
      state.isShipping = false;
      state.currentCode = null;
      state.printQueue = [];
      state.shipQueue = [];
<<<<<<< HEAD
      state.lastAutoResetDate = saved.lastAutoResetDate || null;
      state.printLog = saved.printLog || {};
      state._latestPrintCode = saved._latestPrintCode || null;
      state._prevPrintCode = saved._prevPrintCode || null;
=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
      resolve();
    });
  });
}

function saveState() {
  chrome.storage.local.set({
    jushuitanAutomation: {
      warehouses: state.warehouses,
      activeWarehouseId: state.activeWarehouseId,
      collapsedWarehouses: state.collapsedWarehouses,
      printStatus: state.printStatus,
      shipStatus: state.shipStatus,
      sortMode: state.sortMode,
      mode: state.mode,
      autoOrder: state.autoOrder,
      config: state.config,
      isPrinting: state.isPrinting,
<<<<<<< HEAD
      currentCode: state.currentCode,
      lastAutoResetDate: state.lastAutoResetDate,
      printLog: state.printLog,
      _latestPrintCode: state._latestPrintCode,
      _prevPrintCode: state._prevPrintCode
      // 注意：不保存 _printTimeoutId 和 _shipTimeoutId
=======
      currentCode: state.currentCode
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
    }
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function renderCodeList() {
  elements.codeList.innerHTML = '';

  if (state.mode === 'auto') {
    renderAutoList();
  } else {
    renderWarehouseList();
  }
}

// 渲染自动统计模式的列表
function renderAutoList() {
  const codes = Object.keys(state.skuStats);
  if (codes.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'wh-empty';
    empty.textContent = '暂无商品，请点击"刷新统计"获取页面商品';
    elements.codeList.appendChild(empty);
    return;
  }

  // 排序
  let sortedCodes = [...codes];
  if (state.sortMode === 'count') {
    sortedCodes.sort((a, b) => {
      const ca = state.skuStats[a] || 0;
      const cb = state.skuStats[b] || 0;
      if (cb !== ca) return cb - ca;
      const ia = state.autoOrder.indexOf(a);
      const ib = state.autoOrder.indexOf(b);
      return ia - ib;
    });
  } else {
    sortedCodes.sort((a, b) => {
      const ia = state.autoOrder.indexOf(a);
      const ib = state.autoOrder.indexOf(b);
      return ia - ib;
    });
  }

  sortedCodes.forEach((code, idx) => {
    const status = state.printStatus[code] || 'pending';
    const shipStatus = state.shipStatus[code] || 'pending';
    const item = createCodeItem(code, status, shipStatus, idx + 1, true);
    elements.codeList.appendChild(item);
  });
}

// 渲染分仓管理模式的列表
function renderWarehouseList() {
  if (state.warehouses.length === 0) {
    return;
  }

  let globalIndex = 0;
  state.warehouses.forEach(wh => {
    const isCollapsed = state.collapsedWarehouses[wh.id];

    // 分仓头部
    const header = document.createElement('div');
    header.className = 'wh-header';
    header.dataset.whId = wh.id;
    header.innerHTML = `
      <span class="wh-toggle" title="${isCollapsed ? '展开' : '折叠'}">${isCollapsed ? '▶' : '▼'}</span>
      <span class="wh-name" title="双击重命名">${escapeHtml(wh.name)}</span>
      <span class="wh-count">${wh.codes.length}</span>
      <button class="wh-rename-btn" data-wh-id="${wh.id}" title="重命名">✎</button>
      <button class="wh-delete-btn" data-wh-id="${wh.id}" title="删除分仓">🗑</button>
    `;
    elements.codeList.appendChild(header);

    // 分仓内的商品编码
    if (!isCollapsed) {
      if (wh.codes.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'wh-empty';
        empty.textContent = '（空）';
        elements.codeList.appendChild(empty);
      } else {
        // 根据 sortMode 排序
        let sortedCodes = wh.codes;
        if (state.sortMode === 'count') {
          sortedCodes = [...wh.codes].sort((a, b) => {
            const ca = state.skuStats[a] || 0;
            const cb = state.skuStats[b] || 0;
            if (cb !== ca) return cb - ca;
            return wh.codes.indexOf(a) - wh.codes.indexOf(b);
          });
        }
        sortedCodes.forEach((code) => {
          const status = state.printStatus[code] || 'pending';
          const shipStatus = state.shipStatus[code] || 'pending';
          const item = createCodeItem(code, status, shipStatus, globalIndex + 1, false);
          elements.codeList.appendChild(item);
          globalIndex++;
        });
      }
    } else {
      globalIndex += wh.codes.length;
    }
  });
}

// 创建单个商品条目 DOM
// isAuto: 是否为自动统计模式（自动模式下不显示移除按钮）
function createCodeItem(code, status, shipStatus, index, isAuto) {
  const isPrintDone = status === 'printed' || status === 'reprinted';
  const isShipDone = shipStatus === 'shipped';
  const item = document.createElement('div');
  const classes = ['code-item'];
  if (isPrintDone) classes.push(status);
  if (isShipDone) classes.push('shipped');
  item.className = classes.join(' ');
  item.dataset.code = code;

  const btnClass = status === 'printed' ? 'printed'
    : status === 'reprinted' ? 'reprinted'
    : status === 'printing' ? 'printing'
    : '';
  const btnText = status === 'printed' ? '✓ 已打印'
    : status === 'reprinted' ? '✓ 已打印'
    : status === 'printing' ? '停止'
    : '打印';
  const btnDisabled = (state.isPrinting && status !== 'printing') || state.isShipping || !state.isSingleOrder ? 'disabled' : '';

  const shipBtnClass = shipStatus === 'shipped' ? 'shipped'
    : shipStatus === 'shipping' ? 'shipping'
    : '';
  const shipBtnText = shipStatus === 'shipped' ? '✓ 已发货'
    : shipStatus === 'shipping' ? '发货中…'
    : '发货';
  const shipDisabled = (state.isShipping && shipStatus !== 'shipping') || state.isPrinting ? 'disabled' : '';

  // 页面商品数量统计
  const skuCount = state.skuStats[code] || 0;
  const countBadge = skuCount > 0
    ? `<span class="sku-count" title="页面商品数量">${skuCount}</span>`
    : `<span class="sku-count zero" title="页面无此商品">0</span>`;

  const removeBtn = isAuto ? ''
    : `<button class="remove-btn" data-code="${escapeHtml(code)}" title="移除">×</button>`;

  item.innerHTML = `
    <span class="index">${index}</span>
    ${removeBtn}
    <span class="code" title="${escapeHtml(code)}">${escapeHtml(code)}</span>
    ${countBadge}
    <button class="print-btn ${btnClass}" data-code="${escapeHtml(code)}" ${btnDisabled}>${btnText}</button>
    <button class="ship-btn ${shipBtnClass}" data-code="${escapeHtml(code)}" ${shipDisabled}>${shipBtnText}</button>
  `;
  return item;
}

// 渲染分仓下拉选择器
function renderWarehouseSelect() {
  elements.warehouseSelect.innerHTML = '';
  state.warehouses.forEach(wh => {
    const option = document.createElement('option');
    option.value = wh.id;
    option.textContent = wh.name;
    if (wh.id === state.activeWarehouseId) {
      option.selected = true;
    }
    elements.warehouseSelect.appendChild(option);
  });
}

// 添加分仓
function addWarehouse() {
  const name = prompt('请输入分仓名称：');
  if (!name || !name.trim()) return;
  const wh = { id: genId(), name: name.trim(), codes: [] };
  state.warehouses.push(wh);
  state.activeWarehouseId = wh.id;
  renderWarehouseSelect();
  renderCodeList();
  saveState();
  addLog(`新增分仓: ${name.trim()}`, 'success');
}

// 重命名分仓
function renameWarehouse(whId) {
  const wh = state.warehouses.find(w => w.id === whId);
  if (!wh) return;
  const name = prompt('请输入新的分仓名称：', wh.name);
  if (!name || !name.trim() || name.trim() === wh.name) return;
  wh.name = name.trim();
  renderWarehouseSelect();
  renderCodeList();
  saveState();
  addLog(`分仓重命名: ${name.trim()}`, 'info');
}

// 删除分仓
function deleteWarehouse(whId) {
  const wh = state.warehouses.find(w => w.id === whId);
  if (!wh) return;
  const msg = wh.codes.length > 0
    ? `分仓「${wh.name}」包含 ${wh.codes.length} 个商品编码，确定删除？`
    : `确定删除空分仓「${wh.name}」？`;
  if (!confirm(msg)) return;

  // 清理该分仓的商品状态
  wh.codes.forEach(code => {
    delete state.printStatus[code];
    delete state.shipStatus[code];
  });

  state.warehouses = state.warehouses.filter(w => w.id !== whId);
  if (state.activeWarehouseId === whId) {
    state.activeWarehouseId = state.warehouses[0]?.id || null;
  }
  renderWarehouseSelect();
  renderCodeList();
  saveState();
  addLog(`删除分仓: ${wh.name}`, 'warn');
}

// 折叠/展开分仓
function toggleCollapse(whId) {
  state.collapsedWarehouses[whId] = !state.collapsedWarehouses[whId];
  renderCodeList();
  saveState();
}

// 从页面刷新商品数量统计和一单一货状态
async function refreshSkuStats() {
  const tab = await getCurrentTab();
  if (!tab) {
    addLog('无法获取当前标签页', 'error');
    return;
  }
  if (!tab.url || (!tab.url.includes('erp321.com') && !tab.url.includes('jushuitan.com') && !tab.url.includes('jushuitan.cn'))) {
    addLog('请在聚水潭页面刷新统计', 'warn');
    return;
  }

  // 并行获取统计和一单一货状态
  const statsResponse = await sendToSkuFrame(tab.id, { action: 'GET_SKU_STATS' });
  const orderResponse = await sendToSkuFrame(tab.id, { action: 'CHECK_SINGLE_ORDER' });

  if (statsResponse && statsResponse.success) {
    const newStats = statsResponse.stats || {};
    state.skuStats = newStats;

    // 更新自动模式下的发现顺序：保留已有顺序，新的追加到末尾
    const newKeys = Object.keys(newStats);
    const newAutoOrder = [];
    state.autoOrder.forEach(code => {
      if (newStats[code] !== undefined) newAutoOrder.push(code);
    });
    newKeys.forEach(code => {
      if (!state.autoOrder.includes(code)) newAutoOrder.push(code);
    });
    state.autoOrder = newAutoOrder;

    // 自动模式下清理已不存在的商品状态
    if (state.mode === 'auto') {
      const currentKeys = new Set(newKeys);
      Object.keys(state.printStatus).forEach(code => {
        if (!currentKeys.has(code) && state.printStatus[code] !== 'printed' && state.printStatus[code] !== 'reprinted') {
          delete state.printStatus[code];
        }
      });
      Object.keys(state.shipStatus).forEach(code => {
        if (!currentKeys.has(code) && state.shipStatus[code] !== 'shipped') {
          delete state.shipStatus[code];
        }
      });
    }

    const count = newKeys.length;
    addLog(`已刷新商品统计: ${count} 种商品`, 'success');
  } else {
    state.skuStats = {};
    state.autoOrder = [];
    addLog('无法获取商品统计', 'warn');
  }

  if (orderResponse && orderResponse.success) {
    state.isSingleOrder = orderResponse.isSingleOrder;
    if (!state.isSingleOrder) {
      addLog('当前非"一单一货"模式，打印和发货将不可用', 'warn');
    }
  } else {
    state.isSingleOrder = false;
  }

  updateSingleOrderBadge();
  renderCodeList();
  saveState();
}

// 更新一单一货状态徽章
function updateSingleOrderBadge() {
  if (!elements.singleOrderBadge) return;
  if (state.isSingleOrder) {
    elements.singleOrderBadge.textContent = '✓ 一单一货';
    elements.singleOrderBadge.className = 'order-badge ok';
  } else {
    elements.singleOrderBadge.textContent = '✗ 非一单一货';
    elements.singleOrderBadge.className = 'order-badge no';
  }
}

// 切换排序模式
function toggleSort() {
  state.sortMode = state.sortMode === 'count' ? 'order' : 'count';
  updateSortBtn();
  renderCodeList();
  saveState();
}

// 切换打印模式（auto / warehouse）
function toggleMode(newMode) {
  if (newMode !== 'auto' && newMode !== 'warehouse') return;
  if (state.mode === newMode) return;

  state.mode = newMode;
  applyModeUI();
  renderCodeList();
  saveState();

  if (newMode === 'auto') {
    addLog('已切换到自动统计模式', 'success');
    // 切换到自动模式时立即刷新统计
    refreshSkuStats();
  } else {
    addLog('已切换到分仓管理模式', 'info');
  }
}

// 根据当前模式显示/隐藏对应 UI 元素
function applyModeUI() {
  const isAuto = state.mode === 'auto';

  // 分仓选择栏：仅分仓模式显示
  if (elements.warehouseSelect.parentElement) {
    elements.warehouseSelect.parentElement.style.display = isAuto ? 'none' : '';
  }

  // 商品编码输入框和添加按钮：仅分仓模式显示
  const codeInputGroup = elements.codeInput?.parentElement;
  if (codeInputGroup) {
    codeInputGroup.style.display = isAuto ? 'none' : '';
  }

  // 批量导入和清空按钮：仅分仓模式显示
  if (elements.importBtn) {
    elements.importBtn.style.display = isAuto ? 'none' : '';
  }
  if (elements.clearBtn) {
    elements.clearBtn.style.display = isAuto ? 'none' : '';
  }

  // 模式设置中的 radio
  const radioAuto = document.getElementById('modeAuto');
  const radioWarehouse = document.getElementById('modeWarehouse');
  if (radioAuto) radioAuto.checked = isAuto;
  if (radioWarehouse) radioWarehouse.checked = !isAuto;

  // 更新 section 标题
  const sectionLabel = document.querySelector('.section-title .label');
  if (sectionLabel) {
    sectionLabel.firstChild.textContent = isAuto ? '自动统计商品' : '商品编码列表';
  }
}

// 更新排序按钮显示
function updateSortBtn() {
  if (!elements.sortToggleBtn) return;
  if (state.sortMode === 'count') {
    elements.sortToggleBtn.textContent = '数量 ↓';
    elements.sortToggleBtn.title = '按商品数量降序（点击切换为添加顺序）';
  } else {
    elements.sortToggleBtn.textContent = '顺序 ↓';
    elements.sortToggleBtn.title = '按添加顺序（点击切换为数量排序）';
  }
}

function addCode() {
  if (state.mode === 'auto') {
    addLog('自动统计模式下无需手动添加商品', 'info');
    return;
  }
  const value = elements.codeInput.value.trim();
  if (!value) return;

  const codes = value.split(/[\n,;，；]/).map(c => c.trim()).filter(c => c);
  const allCodes = getAllCodes();
  const wh = state.warehouses.find(w => w.id === state.activeWarehouseId);
  if (!wh) {
    addLog('请先创建分仓', 'warn');
    return;
  }

  let added = 0;
  codes.forEach(code => {
    if (!allCodes.includes(code)) {
      wh.codes.push(code);
      state.printStatus[code] = 'pending';
      state.shipStatus[code] = 'pending';
      added++;
    }
  });

  elements.codeInput.value = '';
  renderCodeList();
  saveState();
  if (added > 0) {
    addLog(`添加 ${added} 个商品编码到「${wh.name}」`, 'success');
  }
}

function removeCode(code) {
  if (state.mode === 'auto') {
    // 自动模式：不能移除商品（来源是页面统计），只能清除状态
    delete state.printStatus[code];
    delete state.shipStatus[code];
    renderCodeList();
    saveState();
    return;
  }
  const wh = findWarehouseByCode(code);
  if (!wh) return;
  wh.codes = wh.codes.filter(c => c !== code);
  delete state.printStatus[code];
  delete state.shipStatus[code];
  renderCodeList();
  saveState();
}

function clearCodes() {
  if (state.mode === 'auto') {
    // 自动模式：清空所有打印/发货状态
    state.printStatus = {};
    state.shipStatus = {};
    if (state.isPrinting || state.isShipping) {
      sendStopToContent();
      state.isPrinting = false;
      state.isShipping = false;
      state.currentCode = null;
      state.printQueue = [];
      state.shipQueue = [];
    }
    renderCodeList();
    saveState();
    setStatus('已清空状态', 'idle');
    addLog('清空所有打印/发货状态', 'warn');
    return;
  }
  const allCodes = getAllCodes();
  if (allCodes.length === 0) return;
  if (!confirm('确定清空所有分仓的商品编码？')) return;

  state.warehouses.forEach(wh => wh.codes = []);
  state.printStatus = {};
  state.shipStatus = {};
  if (state.isPrinting || state.isShipping) {
    sendStopToContent();
    state.isPrinting = false;
    state.isShipping = false;
    state.currentCode = null;
    state.printQueue = [];
    state.shipQueue = [];
  }
  renderCodeList();
  saveState();
  setStatus('已清空列表', 'idle');
  addLog('清空所有商品编码', 'warn');
}

<<<<<<< HEAD
// 清除所有商品的已打印/已发货状态（保留商品编码和统计）
function clearAllStatuses() {
  // 停止正在进行的任务
  if (state.isPrinting || state.isShipping) {
    sendStopToContent();
    state.isPrinting = false;
    state.isShipping = false;
    state.currentCode = null;
    state.printQueue = [];
    state.shipQueue = [];
  }

  // 将所有 printed/reprinted/shipped 状态重置为 pending
  Object.keys(state.printStatus).forEach(code => {
    const s = state.printStatus[code];
    if (s === 'printed' || s === 'reprinted') {
      state.printStatus[code] = 'pending';
    }
  });
  Object.keys(state.shipStatus).forEach(code => {
    if (state.shipStatus[code] === 'shipped') {
      state.shipStatus[code] = 'pending';
    }
  });

  // 清除当前会话的打印日志及高亮追踪
  state.printLog = {};
  state._latestPrintCode = null;
  state._prevPrintCode = null;

  renderCodeList();
  saveState();
}

// 获取今天的日期字符串 YYYY-MM-DD
function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 检查并执行自动刷新（根据配置的时间）
function checkAutoReset() {
  const today = getTodayStr();
  if (state.lastAutoResetDate === today) return;  // 今天已执行过

  const resetTime = state.config.autoResetTime || '13:00';
  const [rh, rm] = resetTime.split(':').map(Number);
  const now = new Date();

  // 当前时间 >= 配置的刷新时间 → 执行自动刷新
  if (now.getHours() > rh || (now.getHours() === rh && now.getMinutes() >= rm)) {
    addLog(`⏰ 到达自动刷新时间 ${resetTime}，清除所有状态…`, 'info');
    clearAllStatuses();
    state.lastAutoResetDate = today;
    saveState();
    addLog('✓ 已自动刷新，进入新一轮统计', 'success');
  }
}

// NEXT 按钮处理：手动切换上午/下午
function handleNext() {
  const msg = '确定切换到下一轮？将清除所有已打印/已发货状态。';
  if (!confirm(msg)) return;

  clearAllStatuses();
  state.lastAutoResetDate = getTodayStr();  // 手动切换后，今天不再自动刷新
  saveState();
  setStatus('已切换到下一轮', 'success');
  addLog('🔄 手动切换：已清除所有打印/发货状态', 'success');
}

// 渲染今日打印统计面板
function renderPrintLog() {
  if (!elements.printLogContent) return;
  const entries = Object.entries(state.printLog);

  if (entries.length === 0) {
    elements.printLogContent.innerHTML = '<div style="color:#999;font-size:11px;text-align:center;padding:15px;">暂无打印记录</div>';
    return;
  }

  // 按数量降序排序
  entries.sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);

  // 高亮：最新打印 → 红色背景；上一次打印 → 绿色背景
  const latestCode = state._latestPrintCode;
  const prevCode = state._prevPrintCode;

  let html = `<div style="font-size:11px;color:#666;margin-bottom:6px;padding:4px 6px;background:#f0f4ff;border-radius:4px;">共 ${entries.length} 种商品，合计 ${total} 单</div>`;
  entries.forEach(([code, count]) => {
    const maxCount = entries[0][1];
    const barWidth = Math.round((count / maxCount) * 60);
    let bgStyle = '';
    let dataAttr = '';
    if (code === latestCode) {
      // 最新一条：红色背景 + 左边框
      bgStyle = 'background:rgba(255,60,60,0.35);border-left:3px solid #ff4444;padding-left:5px;';
      dataAttr = 'data-latest="1"';
    } else if (code === prevCode) {
      // 上一条：绿色背景 + 左边框
      bgStyle = 'background:rgba(46,213,115,0.3);border-left:3px solid #2ed573;padding-left:5px;';
    }
    html += `<div ${dataAttr} style="display:flex;align-items:center;gap:6px;margin-bottom:4px;font-size:11px;border-radius:3px;${bgStyle}">
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(code)}">${escapeHtml(code)}</span>
      <span style="color:#667eea;font-weight:600;min-width:30px;text-align:right;">${count}单</span>
      <div style="width:60px;background:#e8eaed;border-radius:3px;height:8px;overflow:hidden;">
        <div style="width:${barWidth}%;background:linear-gradient(90deg,#667eea,#764ba2);height:100%;"></div>
      </div>
    </div>`;
  });

  elements.printLogContent.innerHTML = html;

  // 自动滚动到最新打印记录位置（红色高亮项）
  if (latestCode) {
    requestAnimationFrame(() => {
      const latestEl = elements.printLogContent.querySelector('[data-latest="1"]');
      if (latestEl && latestEl.scrollIntoView) {
        latestEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }
}

function updateConfig() {
  // 统一读取 helper：时间值用 parseFloat，重试次数用 parseInt
  const readFloat = (el, def) => {
    if (!el || !el.value) return def;
    const v = parseFloat(el.value);
    return isNaN(v) ? def : Math.max(0.1, v);
  };
  const readInt = (el, def) => {
    if (!el || !el.value) return def;
    const v = parseInt(el.value, 10);
    return isNaN(v) ? def : Math.max(0, v);
  };

  state.config.intervalTime = readFloat(elements.intervalTime, 0.5);
  state.config.pageLoadTime = readFloat(elements.pageLoadTime, 3);
  state.config.waybillTime = readFloat(elements.waybillTime, 3);
  state.config.retryCount = readInt(elements.retryCount, 1);
  state.config.printerName = (elements.printerName?.value || '').trim();
  state.config.autoResetTime = elements.autoResetTime?.value || '13:00';
  state.config.confirmReturnTime = readFloat(elements.confirmReturnTime, 2);
  state.config.searchTime = readFloat(elements.searchTime, 2);
  state.config.inputTime = readFloat(elements.inputTime, 1);
  saveState();
  // 通知 background.js 更新闹钟时间
  chrome.runtime.sendMessage({ action: 'UPDATE_AUTO_RESET_ALARM' }).catch(() => {});
=======
function updateConfig() {
  state.config.intervalTime = parseInt(elements.intervalTime.value) || 2;
  state.config.pageLoadTime = parseInt(elements.pageLoadTime.value) || 3;
  state.config.waybillTime = parseInt(elements.waybillTime.value) || 3;
  state.config.retryCount = parseInt(elements.retryCount.value) || 2;
  state.config.printerName = elements.printerName.value.trim();
  saveState();
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
}

function setStatus(message, type = 'idle') {
  elements.statusBar.textContent = message;
  elements.statusBar.className = `status-bar status-${type}`;
}

function addLog(message, type = 'info') {
  elements.logSection.style.display = 'block';
  const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  const colors = { info: '#0f0', error: '#ff6b6b', success: '#51cf66', warn: '#ffd43b' };
  const logLine = document.createElement('div');
  logLine.className = 'log-line';
  logLine.innerHTML = `<span class="log-time">[${time}]</span> <span style="color:${colors[type] || '#0f0'}">${escapeHtml(message)}</span>`;
  elements.logContent.appendChild(logLine);
  elements.logContent.scrollTop = elements.logContent.scrollHeight;

  while (elements.logContent.children.length > 200) {
    elements.logContent.removeChild(elements.logContent.firstChild);
  }
}

function updateProgress() {
  if (state.isPrinting && state.currentCode) {
    const allCodes = getAllCodes();
    const printed = allCodes.filter(c => state.printStatus[c] === 'printed' || state.printStatus[c] === 'reprinted').length;
    elements.progressInfo.textContent = `进度: ${printed} / ${allCodes.length} | 当前: ${state.currentCode}`;
  } else {
    elements.progressInfo.textContent = '';
  }
}

function getCurrentTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      resolve(tabs[0]);
    });
  });
}

// 通过 PING 定位包含 #sku_id 的 frame，并向该 frame 发送消息
function sendToSkuFrame(tabId, message) {
  return new Promise((resolve) => {
    // 先确保 content script 已注入
    chrome.scripting.executeScript({
      target: { tabId: tabId, allFrames: true },
      files: ['content.js']
    }, () => {
      if (chrome.runtime.lastError) {
        addLog(`注入提示: ${chrome.runtime.lastError.message}`, 'warn');
      }

      chrome.webNavigation.getAllFrames({ tabId }, (frames) => {
        if (chrome.runtime.lastError || !frames || frames.length === 0) {
          addLog('无法获取 frame 列表，降级发送', 'warn');
          chrome.tabs.sendMessage(tabId, message, (response) => {
            if (chrome.runtime.lastError) {}
            resolve(response || null);
          });
          return;
        }

        let targetFrameId = null;
        let pending = frames.length;

        const doneOne = () => {
          pending--;
          if (pending <= 0) {
            if (targetFrameId !== null) {
              chrome.tabs.sendMessage(tabId, message, { frameId: targetFrameId }, (response) => {
                if (chrome.runtime.lastError) {
                  addLog(`消息发送失败: ${chrome.runtime.lastError.message}`, 'error');
                  resolve(null);
                  return;
                }
                resolve(response || null);
              });
            } else {
              addLog('未找到包含 #sku_id 的 frame', 'error');
              resolve(null);
            }
          }
        };

        frames.forEach(frame => {
          try {
            chrome.tabs.sendMessage(tabId, { action: 'PING' }, { frameId: frame.frameId }, (response) => {
              if (chrome.runtime.lastError) {
                doneOne();
                return;
              }
              if (response && response.hasSkuPicker) {
                targetFrameId = frame.frameId;
              }
              doneOne();
            });
          } catch (err) {
            doneOne();
          }
        });
      });
    });
  });
}

function sendStopToContent() {
  getCurrentTab().then(tab => {
    if (!tab) return;
    const stopMessage = { action: 'STOP_AUTOMATION' };
<<<<<<< HEAD

    // 先确保 content script 已注入所有 frame
    chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: ['content.js']
    }, () => {
      chrome.webNavigation.getAllFrames({ tabId: tab.id }, (frames) => {
        if (chrome.runtime.lastError || !frames || frames.length === 0) {
          // 降级：向所有 frame 发送
          chrome.tabs.sendMessage(tab.id, stopMessage, () => {
            if (chrome.runtime.lastError) {
              addLog(`停止指令发送失败: ${chrome.runtime.lastError.message}`, 'warn');
            }
          });
          return;
        }

        // 先PING定位正确的frame（包含#sku_id的frame）
        let targetFrameId = null;
        let pending = frames.length;

        const doneOne = () => {
          pending--;
          if (pending <= 0) {
            if (targetFrameId !== null) {
              // 只向找到的目标frame发送
              chrome.tabs.sendMessage(tab.id, stopMessage, { frameId: targetFrameId }, (response) => {
                if (chrome.runtime.lastError) {
                  addLog(`停止指令发送失败: ${chrome.runtime.lastError.message}`, 'warn');
                }
              });
            } else {
              // 没找到目标frame，向所有frame广播
              frames.forEach(frame => {
                chrome.tabs.sendMessage(tab.id, stopMessage, { frameId: frame.frameId }, () => {});
              });
            }
          }
        };

        frames.forEach(frame => {
          try {
            chrome.tabs.sendMessage(tab.id, { action: 'PING' }, { frameId: frame.frameId }, (response) => {
              if (response && response.hasSkuPicker) {
                targetFrameId = frame.frameId;
              }
              doneOne();
            });
          } catch (err) {
            doneOne();
          }
        });
=======
    chrome.webNavigation.getAllFrames({ tabId: tab.id }, (frames) => {
      if (chrome.runtime.lastError || !frames) {
        chrome.tabs.sendMessage(tab.id, stopMessage, () => {});
        return;
      }
      frames.forEach(frame => {
        chrome.tabs.sendMessage(tab.id, stopMessage, { frameId: frame.frameId }, () => {});
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
      });
    });
  });
}

// 停止当前正在进行的打印
function stopCurrentPrint() {
  if (!state.currentCode) return;
<<<<<<< HEAD
  const code = state.currentCode;
  addLog(`停止打印: ${code}`, 'warn');

  // === 乐观UI更新：立即修改状态，不等待回调 ===
  // 清除popup侧超时兜底
  clearPrintTimeout();

  // 标记此商品为用户主动停止，防止后续回调覆盖
  state._userStopped = state._userStopped || {};
  state._userStopped[code] = Date.now();

  // 将状态从 printing 回退到 pending（若之前已是 printed/reprinted 则保持）
  const prev = state.printStatus[code];
  if (prev === 'printing') {
    state.printStatus[code] = 'pending';
  }

  state.isPrinting = false;
  state.currentCode = null;
  state.currentReprint = false;

  renderCodeList();
  saveState();
  setStatus(`已停止: ${code}`, 'idle');
  addLog(`✓ 已停止打印: ${code}`, 'success');

  // === 然后发送停止指令给content.js（即使消息丢失UI也已更新） ===
  sendStopToContent();

  // 跳过当前队列中的此商品（防止立即重新排队）
  state.printQueue = state.printQueue.filter(q => q.code !== code);
}

// 清除 popup 侧的打印超时
function clearPrintTimeout() {
  if (state._printTimeoutId) {
    clearTimeout(state._printTimeoutId);
    state._printTimeoutId = null;
  }
}

// 启动 popup 侧的打印超时（兜底：即使 content.js 没发消息，也能强制结束）
function startPrintTimeout(code) {
  clearPrintTimeout();
  const timeoutMs = 6 * 60 * 1000; // 6 分钟
  state._printTimeoutId = setTimeout(() => {
    addLog(`⚠ popup 检测到打印超时（${Math.round(timeoutMs/1000)}秒）: ${code}，强制重置状态`, 'error');
    const wasCurrent = state.currentCode === code;
    const isReprint = wasCurrent ? state.currentReprint : false;
    const prev = state.printStatus[code];
    if (prev !== 'printed' && prev !== 'reprinted') {
      state.printStatus[code] = isReprint ? 'reprinted' : 'failed';
    }
    if (wasCurrent) {
      state.isPrinting = false;
      state.currentCode = null;
      state.currentReprint = false;
    }
    state._printTimeoutId = null;
    renderCodeList();
    saveState();
    setStatus(`打印超时: ${code}`, 'error');
    updateProgress();
    if (wasCurrent) processQueue();
  }, timeoutMs);
}

// 清除 popup 侧的发货超时
function clearShipTimeout() {
  if (state._shipTimeoutId) {
    clearTimeout(state._shipTimeoutId);
    state._shipTimeoutId = null;
  }
}

// 启动 popup 侧的发货超时
function startShipTimeout(code) {
  clearShipTimeout();
  const timeoutMs = 3 * 60 * 1000; // 3 分钟
  state._shipTimeoutId = setTimeout(() => {
    addLog(`⚠ popup 检测到发货超时（${Math.round(timeoutMs/1000)}秒）: ${code}，强制重置状态`, 'error');
    const wasCurrent = state.currentCode === code;
    if (state.shipStatus[code] !== 'shipped') {
      state.shipStatus[code] = 'failed';
    }
    if (wasCurrent) {
      state.isShipping = false;
      state.currentCode = null;
    }
    state._shipTimeoutId = null;
    renderCodeList();
    saveState();
    setStatus(`发货超时: ${code}`, 'error');
    if (wasCurrent) processShipQueue();
  }, timeoutMs);
=======
  addLog(`停止打印: ${state.currentCode}`, 'warn');
  setStatus(`正在停止: ${state.currentCode}`, 'running');
  sendStopToContent();
  // content.js stopAutomation 会回传 PRINT_SINGLE_DONE(success:false)，由 handlePrintDone 处理状态
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
}

// 打印单个商品编码
// isReprint: 是否为重复打印（之前已打印过），影响完成后状态为 printed 还是 reprinted
async function printCode(code, isReprint) {
  if (state.isPrinting) {
    setStatus('正在打印其他商品，请等待完成', 'running');
    addLog(`跳过 ${code}：当前正在打印 ${state.currentCode}`, 'warn');
    return false;
  }

  const tab = await getCurrentTab();
  if (!tab) {
    setStatus('无法获取当前标签页', 'error');
    addLog('错误：无法获取当前标签页', 'error');
    return false;
  }

  if (!tab.url || (!tab.url.includes('erp321.com') && !tab.url.includes('jushuitan.com') && !tab.url.includes('jushuitan.cn'))) {
    setStatus('请在聚水潭页面打印', 'error');
    addLog('错误：当前页面不是聚水潭系统', 'error');
    return false;
  }

  // 自动判断是否为重复打印
  if (isReprint === undefined) {
    const prevStatus = state.printStatus[code];
    isReprint = (prevStatus === 'printed' || prevStatus === 'reprinted');
  }

<<<<<<< HEAD
  // 清理可能残留的用户停止标记（重新开始打印时）
  if (state._userStopped) {
    delete state._userStopped[code];
  }

=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  state.isPrinting = true;
  state.currentCode = code;
  state.currentReprint = !!isReprint;
  state.printStatus[code] = 'printing';
  renderCodeList();
  saveState();
  setStatus(`正在打印: ${code}（点击按钮可停止）`, 'running');
  addLog(`${isReprint ? '重复' : ''}打印商品: ${code}`, 'info');
  updateProgress();

<<<<<<< HEAD
  // 启动 popup 侧超时兜底
  startPrintTimeout(code);

=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  const message = {
    action: 'PRINT_SINGLE',
    code: code,
    config: state.config
  };

<<<<<<< HEAD
  let response;
  try {
    response = await sendToSkuFrame(tab.id, message);
  } catch (err) {
    addLog(`发送打印指令异常: ${err.message}`, 'error');
    response = null;
  }

  if (!response || !response.success) {
    // 发送失败：清除超时，回滚状态
    clearPrintTimeout();
=======
  const response = await sendToSkuFrame(tab.id, message);

  if (!response || !response.success) {
    // 发送失败：若之前已打印成功，保持原状态，否则标记失败
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
    const prev = state.printStatus[code];
    if (prev === 'printing') {
      state.printStatus[code] = isReprint ? 'reprinted' : 'failed';
    }
    state.isPrinting = false;
    state.currentCode = null;
    state.currentReprint = false;
    renderCodeList();
    saveState();
    setStatus(`打印失败: ${code}`, 'error');
<<<<<<< HEAD
    addLog(`打印失败: ${code}${response?.reason ? ` (${response.reason})` : ''}`, 'error');
=======
    addLog(`打印失败: ${code}`, 'error');
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
    updateProgress();
    processQueue();
    return false;
  }

  return true;
}

// 处理打印队列
async function processQueue() {
  if (state.printQueue.length === 0) {
    const allCodes = getAllCodes();
    state.isPrinting = false;
    state.currentCode = null;
    state.currentReprint = false;
    saveState();
    const printed = allCodes.filter(c => state.printStatus[c] === 'printed' || state.printStatus[c] === 'reprinted').length;
    const failed = allCodes.filter(c => state.printStatus[c] === 'failed').length;
    if (printed + failed === allCodes.length && allCodes.length > 0) {
      setStatus(`全部完成: 成功 ${printed}, 失败 ${failed}`, 'success');
      addLog(`打印结束: 成功 ${printed}, 失败 ${failed}`, 'success');
    }
    updateProgress();
    return;
  }

  const next = state.printQueue.shift();
  saveState();
  await printCode(next.code, next.isReprint);
}

// 全部打印：将所有未成功打印的编码加入队列，优先打印已有统计数量的单子
function printAll() {
  if (!state.isSingleOrder) {
    setStatus('请先选择"一单一货"模式后再打印', 'error');
    addLog('打印中止：当前非一单一货模式，请刷新统计或在页面选择一单一货', 'error');
    return;
  }

  const allCodes = getAllCodes();
  const pending = allCodes.filter(c =>
    state.printStatus[c] !== 'printed' && state.printStatus[c] !== 'reprinted' && state.printStatus[c] !== 'printing'
  );
  if (pending.length === 0) {
    setStatus('没有待打印的商品', 'idle');
    addLog('没有待打印的商品编码', 'warn');
    return;
  }

  // 按统计数量降序排序：有统计数量的优先，数量相同按添加/发现顺序
  let globalOrder;
  if (state.mode === 'auto') {
    // 自动模式：使用发现顺序
    globalOrder = new Map();
    state.autoOrder.forEach((c, idx) => globalOrder.set(c, idx));
  } else {
    // 分仓模式：使用分仓+分仓内顺序
    globalOrder = new Map();
    let orderIdx = 0;
    state.warehouses.forEach(wh => {
      wh.codes.forEach(c => {
        globalOrder.set(c, orderIdx++);
      });
    });
  }
  pending.sort((a, b) => {
    const countA = state.skuStats[a] || 0;
    const countB = state.skuStats[b] || 0;
    // 有统计数量优先于无统计数量
    if ((countA > 0) !== (countB > 0)) {
      return countB > 0 ? 1 : -1;
    }
    // 数量相同（同为0或同为正）按数量降序
    if (countB !== countA) return countB - countA;
    // 数量完全一致则按全局添加顺序
    return (globalOrder.get(a) ?? 0) - (globalOrder.get(b) ?? 0);
  });

  if (state.isPrinting) {
    // 已在打印中，将剩余按排序顺序加入队列（去重）
    let added = 0;
    pending.forEach(c => {
      const exists = state.printQueue.some(q => q.code === c);
      if (!exists && c !== state.currentCode) {
        state.printQueue.push({ code: c, isReprint: false });
        added++;
      }
    });
    saveState();
    addLog(`已加入队列 ${added} 个商品（优先打印有统计数量的），将依次打印`, 'info');
    setStatus(`打印队列: ${state.printQueue.length} 个等待`, 'running');
    return;
  }

  state.printQueue = pending.map(c => ({ code: c, isReprint: false }));
  const withStats = pending.filter(c => (state.skuStats[c] || 0) > 0).length;
  addLog(`开始全部打印，共 ${pending.length} 个商品（其中 ${withStats} 个有统计数量，优先打印）`, 'info');
  processQueue();
}

<<<<<<< HEAD
// 步骤3.6 读取到页面统计数量后立即更新 skuStats（不等打印完成）
function handlePageCountUpdate(code, orderCount) {
  if (orderCount === null || orderCount === undefined || isNaN(orderCount)) {
    addLog(`⚠ 收到 ${code} 的页面统计数量无效: ${orderCount}`, 'warn');
    return;
  }
  const oldCount = state.skuStats[code] ?? 0;
  if (orderCount !== oldCount) {
    state.skuStats[code] = orderCount;
    addLog(`📊 ${code} 页面统计更新: ${oldCount} → ${orderCount} 单`, 'info');
    renderCodeList();
    saveState();
  } else {
    addLog(`📊 ${code} 页面统计确认: ${orderCount} 单`, 'info');
  }
}

// content.js 完成单个商品打印后回调
function handlePrintDone(code, success, message, orderCount) {
  // === 防御：如果用户已主动停止此商品，且状态已被乐观更新，则不再覆盖 ===
  if (state._userStopped && state._userStopped[code]) {
    const stoppedAt = state._userStopped[code];
    // 超过5秒的停止标记自动清理
    if (Date.now() - stoppedAt > 5000) {
      delete state._userStopped[code];
    } else {
      // 用户已停止，保持当前状态，不覆盖
      log(`[handlePrintDone] 跳过 ${code}：用户已主动停止，保持当前状态`, 'info');
      return;
    }
  }

  const wasCurrent = state.currentCode === code;
  const isReprint = wasCurrent ? state.currentReprint : false;

  // 无论成功失败，先清除 popup 侧超时兜底
  if (wasCurrent) {
    clearPrintTimeout();
  }

  if (success) {
    // 重复打印完成 → reprinted（深绿）；首次打印完成 → printed（绿）
    state.printStatus[code] = isReprint ? 'reprinted' : 'printed';

    // 用页面实际统计数量覆盖插件中的商品数量
    const hasOrderCount = (orderCount !== null && orderCount !== undefined && !isNaN(orderCount) && orderCount >= 0);
    if (hasOrderCount && orderCount > 0) {
      const oldCount = state.skuStats[code] ?? 0;
      state.skuStats[code] = orderCount;
      addLog(`商品 ${code} 页面统计: ${orderCount} 单（原统计: ${oldCount}）`, 'info');
    } else if (!hasOrderCount) {
      addLog(`⚠ ${code} 未收到页面统计数量（orderCount=${orderCount}），未更新 skuStats`, 'warn');
    }

    // 记录到当前会话的打印日志（即使为 0 也记录，表示实际打印了 0 条）
    if (hasOrderCount) {
      state.printLog[code] = (state.printLog[code] || 0) + Math.max(0, orderCount);
    } else {
      // 未收到数量时，保守使用现有 skuStats 估计（如果有）
      const fallback = state.skuStats[code] || 0;
      if (fallback > 0) {
        state.printLog[code] = (state.printLog[code] || 0) + fallback;
        addLog(`${code} 打印日志使用现有统计数量: ${fallback}（页面读取失败时降级）`, 'info');
      }
    }

    // 更新今日统计面板的高亮追踪：最新一条 → 红色背景，上一条 → 绿色背景
    state._prevPrintCode = state._latestPrintCode;
    state._latestPrintCode = code;
  } else if (message === '用户已停止') {
    // 用户主动停止：此时乐观更新可能已将状态改为pending，不再做额外处理
    log(`[handlePrintDone] ${code} 已由乐观更新处理停止状态`, 'info');
=======
// content.js 完成单个商品打印后回调
function handlePrintDone(code, success, message) {
  const wasCurrent = state.currentCode === code;
  const isReprint = wasCurrent ? state.currentReprint : false;

  if (success) {
    // 重复打印完成 → reprinted（深绿）；首次打印完成 → printed（绿）
    state.printStatus[code] = isReprint ? 'reprinted' : 'printed';
  } else if (message === '用户已停止') {
    // 用户主动停止：重复打印回到已完成状态；首次打印回到待打印
    state.printStatus[code] = isReprint ? 'reprinted' : 'pending';
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  } else {
    // 失败：若之前已打印成功，保持原完成状态，否则标记 failed
    const prev = state.printStatus[code];
    if (prev !== 'printed' && prev !== 'reprinted') {
      state.printStatus[code] = 'failed';
    }
<<<<<<< HEAD
    // 即使打印失败，如果收到了 orderCount，也更新 skuStats（PAGE_COUNT_UPDATE 的补充）
    const hasOrderCount = (orderCount !== null && orderCount !== undefined && !isNaN(orderCount) && orderCount > 0);
    if (hasOrderCount) {
      const oldCount = state.skuStats[code] ?? 0;
      if (orderCount !== oldCount) {
        state.skuStats[code] = orderCount;
        addLog(`📊 ${code} 页面统计更新（打印失败但数量已读取）: ${oldCount} → ${orderCount} 单`, 'info');
      }
    }
=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  }

  if (wasCurrent) {
    state.isPrinting = false;
    state.currentCode = null;
    state.currentReprint = false;
  }
<<<<<<< HEAD
  // 如果日志面板打开中，实时刷新
  if (state.printLog && Object.keys(state.printLog).length > 0) {
    renderPrintLog();
  }
=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  renderCodeList();
  saveState();
  if (success) {
    addLog(`✓ ${isReprint ? '重复' : ''}打印完成: ${code}`, 'success');
    setStatus(`${isReprint ? '重复' : ''}已打印: ${code}`, 'success');
  } else {
    addLog(`✗ 打印${message === '用户已停止' ? '已停止' : '失败'}: ${code}${message ? ' - ' + message : ''}`, message === '用户已停止' ? 'warn' : 'error');
    setStatus(`打印${message === '用户已停止' ? '已停止' : '失败'}: ${code}`, message === '用户已停止' ? 'idle' : 'error');
  }
  updateProgress();
  // 继续处理队列
  if (wasCurrent) {
<<<<<<< HEAD
    processQueue();
  }
}

// 应用更新后的页面商品统计（来自 content.js 的 clearAndResearch）
function applyUpdatedStats(newStats) {
  if (!newStats || typeof newStats !== 'object') return;

  const newKeys = Object.keys(newStats);
  state.skuStats = newStats;

  // 更新自动模式下的发现顺序
  const newAutoOrder = [];
  state.autoOrder.forEach(c => {
    if (newStats[c] !== undefined) newAutoOrder.push(c);
  });
  newKeys.forEach(c => {
    if (!state.autoOrder.includes(c)) newAutoOrder.push(c);
  });
  state.autoOrder = newAutoOrder;

  // 自动模式下清理已不存在的商品状态
  if (state.mode === 'auto') {
    const currentKeys = new Set(newKeys);
    Object.keys(state.printStatus).forEach(c => {
      if (!currentKeys.has(c) && state.printStatus[c] !== 'printed' && state.printStatus[c] !== 'reprinted') {
        delete state.printStatus[c];
      }
    });
    Object.keys(state.shipStatus).forEach(c => {
      if (!currentKeys.has(c) && state.shipStatus[c] !== 'shipped') {
        delete state.shipStatus[c];
      }
    });
  }

  const count = newKeys.length;
  addLog(`页面已更新: ${count} 种商品`, 'info');
}

=======
    const queueEmpty = state.printQueue.length === 0;
    processQueue();
    // 打印成功且队列已空（手动单打印 或 全部打印结束）时，自动刷新统计列表
    if (success && queueEmpty) {
      addLog('打印完成，自动刷新统计列表…', 'info');
      refreshSkuStats();
    }
  }
}

>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
// 发货单个商品编码
async function shipCode(code) {
  if (state.isShipping) {
    setStatus('正在发货其他商品，请等待完成', 'running');
    addLog(`跳过 ${code}：当前正在发货 ${state.currentCode}`, 'warn');
    return false;
  }

  const tab = await getCurrentTab();
  if (!tab) {
    setStatus('无法获取当前标签页', 'error');
    addLog('错误：无法获取当前标签页', 'error');
    return false;
  }

  if (!tab.url || (!tab.url.includes('erp321.com') && !tab.url.includes('jushuitan.com') && !tab.url.includes('jushuitan.cn'))) {
    setStatus('请在聚水潭页面发货', 'error');
    addLog('错误：当前页面不是聚水潭系统', 'error');
    return false;
  }

  state.isShipping = true;
  state.currentCode = code;
  state.shipStatus[code] = 'shipping';
  renderCodeList();
  saveState();
  setStatus(`正在发货: ${code}`, 'running');
  addLog(`开始发货商品: ${code}`, 'info');

<<<<<<< HEAD
  // 启动发货超时兜底
  startShipTimeout(code);

=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  const message = {
    action: 'SHIP_SINGLE',
    code: code,
    config: state.config
  };

<<<<<<< HEAD
  let response;
  try {
    response = await sendToSkuFrame(tab.id, message);
  } catch (err) {
    addLog(`发送发货指令异常: ${err.message}`, 'error');
    response = null;
  }

  if (!response || !response.success) {
    clearShipTimeout();
=======
  const response = await sendToSkuFrame(tab.id, message);

  if (!response || !response.success) {
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
    state.shipStatus[code] = 'failed';
    state.isShipping = false;
    state.currentCode = null;
    renderCodeList();
    saveState();
    setStatus(`发货失败: ${code}`, 'error');
<<<<<<< HEAD
    addLog(`发货失败: ${code}${response?.reason ? ` (${response.reason})` : ''}`, 'error');
=======
    addLog(`发货失败: ${code}`, 'error');
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
    processShipQueue();
    return false;
  }

  return true;
}

// 处理发货队列
async function processShipQueue() {
  if (state.shipQueue.length === 0) {
    state.isShipping = false;
    state.currentCode = null;
    saveState();
    const allCodes = getAllCodes();
    const shipped = allCodes.filter(c => state.shipStatus[c] === 'shipped').length;
    const failed = allCodes.filter(c => state.shipStatus[c] === 'failed').length;
    if (shipped + failed === allCodes.length && allCodes.length > 0) {
      setStatus(`发货完成: 成功 ${shipped}, 失败 ${failed}`, 'success');
      addLog(`发货结束: 成功 ${shipped}, 失败 ${failed}`, 'success');
    }
    return;
  }

  const next = state.shipQueue.shift();
  saveState();
  await shipCode(next.code);
}

// content.js 完成单个商品发货后回调
<<<<<<< HEAD
function handleShipDone(code, success, message, updatedStats) {
  const wasCurrent = state.currentCode === code;

  // 无论成功失败，先清除 popup 侧超时兜底
  if (wasCurrent) {
    clearShipTimeout();
  }

  if (success) {
    state.shipStatus[code] = 'shipped';
    // 若 content.js 已清除搜索并返回了更新后的统计，直接使用
    if (updatedStats && state.mode === 'auto') {
      applyUpdatedStats(updatedStats);
    }
=======
function handleShipDone(code, success, message) {
  const wasCurrent = state.currentCode === code;

  if (success) {
    state.shipStatus[code] = 'shipped';
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  } else {
    const prev = state.shipStatus[code];
    if (prev !== 'shipped') {
      state.shipStatus[code] = 'failed';
    }
  }

  if (wasCurrent) {
    state.isShipping = false;
    state.currentCode = null;
  }
  renderCodeList();
  saveState();
  if (success) {
    addLog(`✓ 发货完成: ${code}`, 'success');
    setStatus(`已发货: ${code}`, 'success');
  } else {
    addLog(`✗ 发货失败: ${code}${message ? ' - ' + message : ''}`, 'error');
    setStatus(`发货失败: ${code}`, 'error');
  }
  if (wasCurrent) {
    processShipQueue();
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadState();

<<<<<<< HEAD
  // 统一写入 helper：防止元素不存在时报错
  const setVal = (el, v) => {
    if (el && el.value !== undefined) el.value = (v ?? el.value ?? '');
  };

  setVal(elements.intervalTime, state.config.intervalTime);
  setVal(elements.pageLoadTime, state.config.pageLoadTime);
  setVal(elements.waybillTime, state.config.waybillTime);
  setVal(elements.retryCount, state.config.retryCount);
  setVal(elements.printerName, state.config.printerName || '');
  setVal(elements.autoResetTime, state.config.autoResetTime || '13:00');
  setVal(elements.confirmReturnTime, state.config.confirmReturnTime);
  setVal(elements.searchTime, state.config.searchTime);
  setVal(elements.inputTime, state.config.inputTime);
=======
  elements.intervalTime.value = state.config.intervalTime;
  elements.pageLoadTime.value = state.config.pageLoadTime;
  elements.waybillTime.value = state.config.waybillTime;
  elements.retryCount.value = state.config.retryCount;
  elements.printerName.value = state.config.printerName || '';
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1

  renderWarehouseSelect();
  applyModeUI();
  renderCodeList();
  updateSingleOrderBadge();
  updateSortBtn();

<<<<<<< HEAD
  // 启动时检查是否需要自动刷新
  checkAutoReset();

=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  // 自动模式下启动时自动刷新统计
  if (state.mode === 'auto') {
    addLog('自动模式：正在获取页面商品统计…', 'info');
    refreshSkuStats();
  }

<<<<<<< HEAD
  // 定时检查自动刷新（每30秒）
  setInterval(checkAutoReset, 30000);

=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  // 模式切换 radio
  document.querySelectorAll('input[name="printMode"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      if (e.target.checked) {
        toggleMode(e.target.value);
      }
    });
  });

  // 输入框回车添加
  elements.codeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addCode();
  });

  elements.addBtn.addEventListener('click', addCode);

  // 列表点击：分仓头部 / 打印按钮 / 停止按钮 / 发货按钮 / 移除按钮
  elements.codeList.addEventListener('click', (e) => {
    // 分仓重命名按钮
    const renameBtn = e.target.closest('.wh-rename-btn');
    if (renameBtn) {
      renameWarehouse(renameBtn.dataset.whId);
      return;
    }

    // 分仓删除按钮
    const deleteBtn = e.target.closest('.wh-delete-btn');
    if (deleteBtn) {
      deleteWarehouse(deleteBtn.dataset.whId);
      return;
    }

    // 分仓折叠/展开
    const whHeader = e.target.closest('.wh-header');
    if (whHeader) {
      toggleCollapse(whHeader.dataset.whId);
      return;
    }

    const printBtn = e.target.closest('.print-btn');
    if (printBtn) {
      const code = printBtn.dataset.code;
      const status = state.printStatus[code];

      // 点击的是当前正在打印的按钮 → 停止打印
      if (status === 'printing' && state.currentCode === code) {
        stopCurrentPrint();
        return;
      }

      // 正在打印其他商品 → 加入队列
      if (state.isPrinting) {
        const exists = state.printQueue.some(q => q.code === code);
        if (!exists && code !== state.currentCode) {
          const isReprint = (status === 'printed' || status === 'reprinted');
          state.printQueue.push({ code, isReprint });
          if (!isReprint) {
            state.printStatus[code] = 'pending';
          }
          saveState();
          addLog(`已加入打印队列: ${code}`, 'info');
          setStatus(`打印队列: ${state.printQueue.length} 个等待`, 'running');
        }
        return;
      }

      printCode(code);
      return;
    }

    // 发货按钮
    const shipBtn = e.target.closest('.ship-btn');
    if (shipBtn) {
      const code = shipBtn.dataset.code;
      const shipStatus = state.shipStatus[code];

      if (state.isShipping) {
        const exists = state.shipQueue.some(q => q.code === code);
        if (!exists && code !== state.currentCode) {
          state.shipQueue.push({ code });
          saveState();
          addLog(`已加入发货队列: ${code}`, 'info');
          setStatus(`发货队列: ${state.shipQueue.length} 个等待`, 'running');
        }
        return;
      }

      shipCode(code);
      return;
    }

    if (e.target.classList.contains('remove-btn')) {
      removeCode(e.target.dataset.code);
    }
  });

  // 分仓双击重命名
  elements.codeList.addEventListener('dblclick', (e) => {
    const whName = e.target.closest('.wh-name');
    if (whName) {
      const whHeader = whName.closest('.wh-header');
      if (whHeader) {
        renameWarehouse(whHeader.dataset.whId);
      }
    }
  });

  // 分仓选择器切换
  elements.warehouseSelect.addEventListener('change', (e) => {
    state.activeWarehouseId = e.target.value;
    saveState();
  });

  // 新建分仓按钮
  elements.addWarehouseBtn.addEventListener('click', addWarehouse);

  elements.importBtn.addEventListener('click', () => {
    if (state.mode === 'auto') {
      addLog('自动统计模式下无需手动导入', 'info');
      return;
    }
    const text = prompt('粘贴商品编码，支持换行、逗号、分号分隔：');
    if (text) {
      const codes = text.split(/[\n,;，；]/).map(c => c.trim()).filter(c => c);
      const allCodes = getAllCodes();
      const wh = state.warehouses.find(w => w.id === state.activeWarehouseId);
      if (!wh) {
        addLog('请先创建分仓', 'warn');
        return;
      }
      let added = 0;
      codes.forEach(code => {
        if (!allCodes.includes(code)) {
          wh.codes.push(code);
          state.printStatus[code] = 'pending';
          state.shipStatus[code] = 'pending';
          added++;
        }
      });
      if (added > 0) {
        renderCodeList();
        saveState();
        addLog(`批量导入 ${added} 个商品编码到「${wh.name}」`, 'success');
      } else {
        addLog('所有编码已存在或无效', 'warn');
      }
    }
  });

  elements.clearBtn.addEventListener('click', clearCodes);

  elements.printAllBtn.addEventListener('click', printAll);

<<<<<<< HEAD
  // NEXT 按钮：切换上午/下午
  elements.nextBtn.addEventListener('click', handleNext);

=======
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  // 刷新统计按钮
  elements.refreshStatsBtn.addEventListener('click', refreshSkuStats);

  // 排序切换按钮
  elements.sortToggleBtn.addEventListener('click', toggleSort);

  // 设置面板切换
  elements.settingsBtn.addEventListener('click', () => {
    const isOpen = elements.settingsPanel.classList.toggle('open');
    elements.settingsBtn.classList.toggle('active', isOpen);
<<<<<<< HEAD
    // 关闭日志面板（互斥）
    if (isOpen) {
      elements.logPanel.classList.remove('open');
      elements.logBtn.classList.remove('active');
    }
  });

  // 日志面板切换
  elements.logBtn.addEventListener('click', () => {
    const isOpen = elements.logPanel.classList.toggle('open');
    elements.logBtn.classList.toggle('active', isOpen);
    renderPrintLog();
    // 关闭设置面板（互斥）
    if (isOpen) {
      elements.settingsPanel.classList.remove('open');
      elements.settingsBtn.classList.remove('active');
    }
  });

  // 清空打印日志
  if (elements.clearPrintLogBtn) {
    elements.clearPrintLogBtn.addEventListener('click', () => {
      state.printLog = {};
      state._latestPrintCode = null;
      state._prevPrintCode = null;
      renderPrintLog();
      saveState();
    });
  }

=======
  });

>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  // 清空日志
  elements.clearLogBtn.addEventListener('click', () => {
    elements.logContent.innerHTML = '';
    elements.logSection.style.display = 'none';
  });

  // 配置变更
<<<<<<< HEAD
  [elements.intervalTime, elements.pageLoadTime, elements.waybillTime, elements.retryCount, elements.printerName, elements.autoResetTime, elements.confirmReturnTime, elements.searchTime, elements.inputTime].filter(Boolean).forEach(input => {
=======
  [elements.intervalTime, elements.pageLoadTime, elements.waybillTime, elements.retryCount, elements.printerName].forEach(input => {
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
    input.addEventListener('change', updateConfig);
  });

  // 接收 content.js 的消息
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'PRINT_SINGLE_DONE') {
<<<<<<< HEAD
      handlePrintDone(message.code, message.success, message.message, message.orderCount);
    } else if (message.action === 'SHIP_SINGLE_DONE') {
      handleShipDone(message.code, message.success, message.message, message.updatedStats);
    } else if (message.action === 'PAGE_COUNT_UPDATE') {
      // 步骤3.6 读取到页面统计数量后立即更新，不等打印完成
      handlePageCountUpdate(message.code, message.orderCount);
=======
      handlePrintDone(message.code, message.success, message.message);
    } else if (message.action === 'SHIP_SINGLE_DONE') {
      handleShipDone(message.code, message.success, message.message);
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
    } else if (message.action === 'PRINT_PROGRESS') {
      addLog(message.message, message.type || 'info');
      if (message.code === state.currentCode) {
        updateProgress();
      }
    } else if (message.action === 'SHIP_PROGRESS') {
      addLog(message.message, message.type || 'info');
    } else if (message.action === 'LOG') {
      addLog(message.message, message.type || 'info');
    }
<<<<<<< HEAD
    // 注意：返回 false（非异步响应），避免 content.js 的 sendMessage
    // 因通道未关闭而触发 "message channel closed before a response was received" 错误
    return false;
=======
    return true;
>>>>>>> 0605926d57f410445643303d1bb86634455dcab1
  });

  setStatus(state.mode === 'auto' ? '就绪，自动统计模式' : '就绪，请添加商品编码后打印', 'idle');
});
