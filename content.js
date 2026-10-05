// 单例锁：防止重复注册消息监听器
// 外层 IIFE 包裹：避免 chrome.scripting 重复注入时顶层 const 重声明报错
(function () {
  if (window.__JUSHUITAN_AUTOMATION_LISTENING__) {
    // 已经注入过了，静默返回，跳过后续初始化。
    // 注意：不能在重复注入时发送日志，否则每次向所有 frame 注入都会刷屏。
    return;
  }
  window.__JUSHUITAN_AUTOMATION_LISTENING__ = true;

  const JushuitanAutomation = (function () {
  let isRunning = false;
  let codes = [];
  // 停止计数器：每次stop请求+1，用于检测旧流程是否已被新的停止请求中断
  let _stopCounter = 0;
  let _expectedStopCounter = 0;
  let config = {
    intervalTime: 1,
    pageLoadTime: 1,
    waybillTime: 3,  // 获取电子面单后的单独等待时间（秒）
    retryCount: 1,
    printerName: 'AEQ918T2', // 打印机名称，用户可在popup中配置
    confirmReturnTime: 2,  // 点击"确定返回"后的等待时间
    searchTime: 2,  // 点击搜索后的等待时间
    inputTime: 1  // 输入商品编码/打印机名称后的等待时间
  };
  let currentIndex = -1;
  // 单个商品打印上下文：{ code } | null
  let singlePrintContext = null;

  // 基于打单拣货页面真实DOM的选择器
  const SELECTORS = {
    // 商品编码选择按钮（点击后弹出对话框）
    skuPicker: [
      '#sku_id',
      'input[placeholder="请选择包含商品"]',
      'input.input_picker[title="请选择包含商品"]'
    ],
    // 商品编码输入框（弹窗内）
    codeInput: [
      '#ids',
      'input[placeholder*="请输入商品编码"]',
      'input[placeholder*="商品编码"]'
    ],
    // 确定返回按钮（优先用文本匹配）
    confirmReturn: [
      'span:contains("确定返回")',
      'span:contains("确定")',
      'a:contains("确定返回")',
      'button:contains("确定返回")',
      'input[value="确定返回"]',
      '._dialog_tool.tool_blue',
      'span._dialog_tool.tool_blue',
      'span._dialog_tool',
      'a._dialog_tool',
      '.tool_blue'
    ],
    // 全选复选框
    selectAllCheckbox: [
      '#_jt_h_checked',
      'input._jt_cbx[title*="全选"]',
      'input._jt_cbx'
    ],
    // 获取电子面单号按钮
    getEWaybill: [
      '#SetElids',
      'span#SetElids',
      'span.btn_line[onclick*="GetAndSetElids"]',
      'span.btn_line.big'
    ],
    // 打印快递单按钮
    printExpress: [
      '.ding_db_txt.ding_db_pic',
      'span.ding_db_txt',
      'span[style*="print.png"]',
      '.ding_db_txt'
    ],
    // 打印机选择输入框
    printerSelect: [
      'input.f_selectinput[placeholder*="打印机"]',
      'input.f_selectinput',
      '.f_select_text input'
    ],
    // 继续打印按钮
    continuePrint: [
      'div.prt_btn[onclick*="continuePrint"]',
      '.prt_btn',
      'div.prt_btn'
    ],
    // 弹窗确认按钮（通用）
    dialogConfirm: [
      '._dialog_tool.tool_blue',
      '.ding_db_btns .ding_db_txt',
      'button.ding_db_yes',
      '[class*="confirm"]'
    ],
    // 关闭弹窗
    closeDialog: [
      '.ding_db_close',
      '._dialog_tool.tool_gray',
      '[class*="close"]'
    ],
    // 直接发货按钮
    sendOrder: [
      '#T_Sends',
      'span#T_Sends',
      'span._jt_tool_bgimg_text[onclick*="Sends"]'
    ],
    // 清空搜索按钮（减号/清除按钮）
    clearSearch: [
      'span[onclick*="sku_id"]',
      'span[onclick*="val"]',
      'img[src*="clear.gif"]'
    ],
    // 页面统计数量（总共 1 页 12 条记录）
    pageCount: [
      'span._jt_pagebtn',
      '._jt_pagebtn',
      'span[class*="pagebtn"]',
      '.pager ._jt_pagebtn',
      'div[class*="page"] span[class*="btn"]',
      'div[class*="pager"] span',
      'table + div span',
      '.page-info'
    ]
  };

  function log(message, type = 'info') {
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    console.log(`[聚水潭自动化][${time}] ${message}`);

    chrome.runtime.sendMessage({
      action: 'LOG',
      message: message,
      type: type
    }).catch(() => {});
  }

  function sendProgress(index, message, type = 'info') {
    // 单个打印/发货模式下，发送对应进度消息
    if (singlePrintContext) {
      const action = singlePrintContext.mode === 'ship' ? 'SHIP_PROGRESS' : 'PRINT_PROGRESS';
      chrome.runtime.sendMessage({
        action: action,
        code: singlePrintContext.code,
        message: message,
        type: type
      }).catch(() => {});
      return;
    }
    chrome.runtime.sendMessage({
      action: 'UPDATE_PROGRESS',
      index: index,
      message: message,
      type: type
    }).catch(() => {});
  }

  function sleep(seconds) {
    return new Promise(resolve => setTimeout(resolve, seconds * 1000));
  }

  // 检查是否已被用户停止；停止则记录日志并返回 true
  function checkStopped() {
    if (!isRunning) {
      log('任务已停止，中断处理流程', 'warn');
      return true;
    }
    if (_stopCounter !== _expectedStopCounter) {
      log('检测到新的停止请求，中断当前流程', 'warn');
      return true;
    }
    return false;
  }

  // 统计页面上所有 .cell_skus_item[sku] 元素的数量
  function collectSkuStats() {
    const stats = {};
    const items = findAllAcrossFrames('.cell_skus_item[sku]');
    items.forEach(item => {
      const sku = item.element.getAttribute('sku');
      if (!sku) return;
      // 去掉 *N 后缀，得到商品编码
      const code = sku.replace(/\*\d+$/, '');
      stats[code] = (stats[code] || 0) + 1;
    });
    return stats;
  }

  // 检查是否处于"一单一货"模式
  function isSingleOrderMode() {
    const el = findElementAcrossFrames('#sku_count');
    return el && el.element.value === '1';
  }

  // 清除当前搜索条件并重新搜索，然后返回更新后的统计
  async function clearAndResearch() {
    if (checkStopped()) return null;

    log('[清除] 查找清除搜索按钮', 'info');
    let clearBtnResult = null;
    let matchedSelector = null;
    for (const sel of SELECTORS.clearSearch) {
      clearBtnResult = findElementAcrossFrames(sel);
      if (clearBtnResult) {
        matchedSelector = sel;
        log(`[清除] 通过选择器 "${sel}" 找到清除按钮`, 'success');
        break;
      }
    }
    if (!clearBtnResult) {
      log('未找到清除搜索按钮，尝试备选方案', 'warn');
      // 备选：查找所有含 onclick 且包含 sku_id 的元素
      const allClickable = findAllAcrossFrames('span[onclick], a[onclick], div[onclick], img[onclick]');
      for (const { element: el } of allClickable) {
        const onclick = el.getAttribute('onclick') || '';
        if (onclick.includes('sku_id') || onclick.includes("val('')")) {
          clearBtnResult = { element: el, doc: document };
          matchedSelector = `onclick="${onclick}"`;
          log(`[清除] 备选方案找到清除按钮: ${matchedSelector}`, 'success');
          break;
        }
      }
    }
    if (!clearBtnResult) {
      log('所有方案均未找到清除搜索按钮，跳过', 'warn');
      return null;
    }

    log('已点击清除搜索', 'success');
    clickElement(clearBtnResult.element);
    await sleep(0.5);

    // 点击搜索按钮重新搜索
    if (checkStopped()) return null;
    log('[清除] 查找搜索按钮', 'info');
    const searchBtnResult = await waitForElementAcrossFrames('.btn_search', 5000);
    if (searchBtnResult) {
      clickElement(searchBtnResult.element);
      log('已点击搜索', 'success');
    } else {
      log('未找到搜索按钮 .btn_search', 'warn');
    }

    // 等待搜索结果加载
    const waitTime = Math.max(config.searchTime, 1.5);
    await sleep(waitTime);

    // 重新收集统计
    const stats = collectSkuStats();
    const count = Object.keys(stats).length;
    log(`清除搜索后重新统计: ${count} 种商品`, 'success');

    return stats;
  }

  // 读取页面统计数量（"总共 1 页 12 条记录" → 返回 12）
  function readPageCount() {
    let foundText = null;
    try {
      // 策略1：用选择器精确查找
      for (const sel of SELECTORS.pageCount) {
        const result = findElementAcrossFrames(sel);
        if (result) {
          const text = (result.element.textContent || '').trim();
          if (text) {
            const count = parseCountFromText(text);
            if (count !== null) {
              log(`[readPageCount] 通过选择器 ${sel} 匹配成功: "${text}" → ${count}`, 'info');
              return count;
            }
            if (!foundText) foundText = text;
          }
        }
      }

      // 策略2：遍历所有 span，匹配包含"条"和"页"文本的元素（优先精确匹配）
      const allSpans = findAllAcrossFrames('span, div, p, td, li');
      // 优先选择含"条记录"或"共"的文本（更可能是分页信息）
      const candidates = [];
      for (const { element: el } of allSpans) {
        const text = (el.textContent || '').trim();
        if (!text || text.length > 100) continue;
        const hasTiao = text.includes('条');
        const hasYe = text.includes('页');
        const hasJiLu = text.includes('记录');
        const hasGong = text.includes('共');
        if ((hasTiao && (hasYe || hasJiLu || hasGong))) {
          const priority = (hasGong ? 4 : 0) + (hasJiLu ? 2 : 0) + (hasYe ? 1 : 0);
          candidates.push({ text, priority });
        }
      }
      // 按优先级排序
      candidates.sort((a, b) => b.priority - a.priority);
      for (const { text } of candidates) {
        const count = parseCountFromText(text);
        if (count !== null) {
          log(`[readPageCount] 通过文本匹配成功: "${text}" → ${count}`, 'info');
          return count;
        }
        if (!foundText) foundText = text;
      }

      if (foundText) {
        log(`[readPageCount] 找到疑似分页文本但解析失败: "${foundText}"`, 'warn');
      } else {
        log('[readPageCount] 未找到任何分页相关元素或文本', 'warn');
      }
      return null;
    } catch (e) {
      log(`读取页面统计数量异常: ${e.message}`, 'warn');
      return null;
    }
  }

  // 从"总共 1 页 12 条记录"格式中提取数字（N条记录数，非页数）
  function parseCountFromText(text) {
    if (!text) return null;
    const trimmed = text.trim();

    // 提取所有数字及后面的量词
    // 格式样例: "总共 1 页 12 条记录", "共12条", "第1页 / 共12条", "12条", "总数:12"

    // 1. 优先匹配"共 N 条" / "共 N 条记录" / "共 N 条数据"
    let m = trimmed.match(/共\s*(\d+)\s*条[^0-9]?/);
    if (m) return parseInt(m[1], 10);

    // 2. 匹配"N 条记录" / "N 条数据" / "N 条信息"
    m = trimmed.match(/(\d+)\s*条\s*(记录|数据|信息|单)?/);
    if (m) return parseInt(m[1], 10);

    // 3. 匹配"N条"，但排除"N页"干扰
    //    找到所有 "数字+条" 和 "数字+页"，选最可能是记录数的
    const allNumbers = [];
    const tiaoMatch = trimmed.match(/(\d+)\s*条/g);
    const yeMatch = trimmed.match(/(\d+)\s*页/g);
    if (tiaoMatch) {
      for (const t of tiaoMatch) {
        const n = t.match(/\d+/);
        if (n) allNumbers.push({ n: parseInt(n[0], 10), type: 'tiao' });
      }
    }
    if (yeMatch) {
      for (const y of yeMatch) {
        const n = y.match(/\d+/);
        if (n) allNumbers.push({ n: parseInt(n[0], 10), type: 'ye' });
      }
    }
    // 优先返回条对应的数字
    const tiaoNum = allNumbers.find(x => x.type === 'tiao');
    if (tiaoNum) return tiaoNum.n;

    // 4. 如果有"总计"、"总数"、"合计"等字样，取其后面的数字
    m = trimmed.match(/(总计|总数|合计|合计共|总共)\s*[:：]?\s*(\d+)/);
    if (m) return parseInt(m[2], 10);

    // 5. 格式如"第X页 / 共Y" → Y是总数
    m = trimmed.match(/第\s*\d+\s*页\s*[\/／]\s*共\s*(\d+)/);
    if (m) return parseInt(m[1], 10);

    // 6. 最后兜底：如果文本中包含"页"和数字，且只含2个数字，较大的可能是记录数
    if (trimmed.includes('页')) {
      const nums = trimmed.match(/\d+/g);
      if (nums && nums.length >= 2) {
        const sorted = nums.map(n => parseInt(n, 10)).sort((a, b) => b - a);
        if (sorted[0] >= sorted[1]) {
          // 检查是否有"共"字指向某个数字
          const gongIdx = trimmed.indexOf('共');
          if (gongIdx >= 0) {
            const afterGong = trimmed.slice(gongIdx + 1);
            const gongNum = afterGong.match(/\d+/);
            if (gongNum) return parseInt(gongNum[0], 10);
          }
          return sorted[0];
        }
      }
    }

    return null;
  }

  // 检查元素是否可见（更宽松的检查，避免误判）
  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (style.opacity === '0') return false;
    // offsetParent 为 null 的情况：position:fixed、body的直接子元素、或不可见
    // 用 offsetWidth/offsetHeight 作为补充判断
    if (el.offsetWidth > 0 || el.offsetHeight > 0) return true;
    // 对于 width/height 明确设置的元素，即使 offsetParent 为 null 也算可见
    if (el.style.width || el.style.height) return true;
    return false;
  }

  // 查找元素：支持CSS选择器和:contains("文本")伪选择器
  function findElement(selectors, condition = 'visible') {
    for (const selector of selectors) {
      try {
        let elements;
        if (selector.includes(':contains(')) {
          const text = selector.match(/:contains\("(.+)"\)/)?.[1];
          const baseSelector = selector.replace(/:contains\("(.+)"\)/, '');
          elements = document.querySelectorAll(baseSelector);
          for (const el of elements) {
            if (el.textContent.includes(text)) {
              if (condition === 'exists' || isVisible(el)) {
                return el;
              }
            }
          }
        } else {
          elements = document.querySelectorAll(selector);
          for (const el of elements) {
            if (condition === 'exists' || isVisible(el)) {
              return el;
            }
          }
        }
      } catch (e) {
        continue;
      }
    }
    return null;
  }

  // 等待元素出现（visible找不到时自动降级为exists）
  function waitForElement(selectors, timeout = 10, condition = 'visible') {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      let halfTimePassed = false;
      const check = () => {
        // 先按指定条件查找
        const el = findElement(selectors, condition);
        if (el) {
          resolve(el);
          return;
        }

        // 过了一半时间后，降级为 exists 查找（放宽可见性要求）
        const elapsed = Date.now() - startTime;
        if (!halfTimePassed && elapsed > (timeout * 1000) / 2) {
          halfTimePassed = true;
          const fallbackEl = findElement(selectors, 'exists');
          if (fallbackEl) {
            log(`元素存在但可能不可见，降级使用: ${selectors[0]}`, 'warn');
            resolve(fallbackEl);
            return;
          }
        }

        if (elapsed > timeout * 1000) {
          // 最后再尝试一次 exists 查找
          const lastChance = findElement(selectors, 'exists');
          if (lastChance) {
            log(`超时但找到元素（exists模式）: ${selectors[0]}`, 'warn');
            resolve(lastChance);
            return;
          }
          reject(new Error(`等待元素超时: ${selectors.join(', ')}`));
          return;
        }

        setTimeout(check, 200);
      };
      check();
    });
  }

  // 设置input值（兼容React/Vue等框架）
  function setInputValue(element, value) {
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    )?.set;

    if (nativeInputValueSetter) {
      nativeInputValueSetter.call(element, value);
    } else {
      element.value = value;
    }

    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  // 点击元素（只用原生click，避免重复触发）
  function clickElement(element) {
    if (!element) return false;

    try {
      element.scrollIntoView({ behavior: 'instant', block: 'center' });
    } catch (e) {}

    // 只用原生click()，不额外派发MouseEvent避免重复触发
    if (typeof element.click === 'function') {
      element.click();
    } else {
      // 降级：派发MouseEvent
      const rect = element.getBoundingClientRect();
      const clientX = rect.left + rect.width / 2;
      const clientY = rect.top + rect.height / 2;
      ['mousedown', 'mouseup', 'click'].forEach(eventType => {
        element.dispatchEvent(new MouseEvent(eventType, {
          bubbles: true, cancelable: true, view: window,
          clientX, clientY, button: 0
        }));
      });
    }

    return true;
  }

  // 跨frame查找元素：当前frame → 祖先frame → 顶层frame的所有子iframe
  function findElementAcrossFrames(selector) {
    // 1. 先在当前frame找
    let el = document.querySelector(selector);
    if (el) return { element: el, doc: document };

    // 2. 在祖先frame中找
    let win = window;
    while (win.parent && win.parent !== win) {
      try {
        const parentDoc = win.parent.document;
        el = parentDoc.querySelector(selector);
        if (el) return { element: el, doc: parentDoc };
        win = win.parent;
      } catch (e) {
        break;
      }
    }

    // 3. 在顶层frame及其所有子iframe中找
    try {
      const topDoc = window.top.document;
      el = topDoc.querySelector(selector);
      if (el) return { element: el, doc: topDoc };

      // 遍历顶层frame的所有子iframe（包括嵌套的）
      const searchIframes = (doc) => {
        try {
          const iframes = doc.querySelectorAll('iframe');
          for (const iframe of iframes) {
            try {
              const idoc = iframe.contentDocument || iframe.contentWindow?.document;
              if (idoc && idoc !== document) {
                const found = idoc.querySelector(selector);
                if (found) return { element: found, doc: idoc };
                // 递归搜索嵌套iframe
                const nested = searchIframes(idoc);
                if (nested) return nested;
              }
            } catch (e) {}
          }
        } catch (e) {}
        return null;
      };

      const nestedResult = searchIframes(topDoc);
      if (nestedResult) return nestedResult;
    } catch (e) {}

    return null;
  }

  // 跨frame查找所有匹配元素
  function findAllAcrossFrames(selector) {
    const results = [];
    const seen = new Set();

    const addFromDoc = (doc) => {
      if (seen.has(doc)) return;
      seen.add(doc);
      try {
        doc.querySelectorAll(selector).forEach(el => {
          results.push({ element: el, doc: doc });
        });
      } catch (e) {}
    };

    // 当前frame
    addFromDoc(document);

    // 祖先frame
    let win = window;
    while (win.parent && win.parent !== win) {
      try {
        addFromDoc(win.parent.document);
        win = win.parent;
      } catch (e) {
        break;
      }
    }

    // 顶层frame及其所有子iframe
    try {
      addFromDoc(window.top.document);
      const searchIframes = (doc) => {
        try {
          const iframes = doc.querySelectorAll('iframe');
          for (const iframe of iframes) {
            try {
              const idoc = iframe.contentDocument || iframe.contentWindow?.document;
              if (idoc) {
                addFromDoc(idoc);
                searchIframes(idoc);
              }
            } catch (e) {}
          }
        } catch (e) {}
      };
      searchIframes(window.top.document);
    } catch (e) {}

    return results;
  }

  // 轮询跨frame查找元素（等待动态创建的元素出现）
  function waitForElementAcrossFrames(selector, timeout = 5000) {
    return new Promise((resolve) => {
      const startTime = Date.now();
      const check = () => {
        const result = findElementAcrossFrames(selector);
        if (result) {
          resolve(result);
          return;
        }
        if (Date.now() - startTime > timeout) {
          resolve(null);
          return;
        }
        setTimeout(check, 300);
      };
      check();
    });
  }

  // 模拟键盘逐字输入（点击#sku_id后焦点已在输入框，直接模拟键盘输入）
  async function simulateTyping(text) {
    // 先清空可能存在的内容：模拟Ctrl+A + Delete
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true }));
    await sleep(0.1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Delete', code: 'Delete', bubbles: true }));
    await sleep(0.2);

    // 逐字符模拟输入
    for (const char of text) {
      const keyCode = char.charCodeAt(0);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: char, code: `Key${char.toUpperCase()}`, keyCode: keyCode, bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keypress', { key: char, code: `Key${char.toUpperCase()}`, keyCode: keyCode, bubbles: true }));

      // 模拟 input 事件 — 在当前焦点的元素上插入字符
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
          || Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
        if (nativeSetter) {
          nativeSetter.call(activeEl, activeEl.value + char);
        } else {
          activeEl.value += char;
        }
        activeEl.dispatchEvent(new Event('input', { bubbles: true }));
      }

      document.dispatchEvent(new KeyboardEvent('keyup', { key: char, code: `Key${char.toUpperCase()}`, keyCode: keyCode, bubbles: true }));
      await sleep(0.05);
    }

    // 触发 change 事件
    const activeEl = document.activeElement;
    if (activeEl) {
      activeEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // 处理可能出现的弹窗
  async function handleDialog() {
    await sleep(0.5);

    // 尝试点击确认类弹窗
    const confirmBtn = findElement(SELECTORS.dialogConfirm, 'visible');
    if (confirmBtn) {
      log('检测到弹窗，点击确认', 'info');
      clickElement(confirmBtn);
      await sleep(0.5);
      return true;
    }

    return false;
  }

  // 单个商品编码的完整处理流程
  async function processSingleCode(code, index) {
    log(`开始处理商品编码: ${code}`, 'info');
    sendProgress(index, `正在处理: ${code}`, 'info');

    const maxRetries = config.retryCount;
    let attempts = 0;
    // orderCount 在 while 循环外声明，防止重试时丢失已读取的数量
    let orderCount = null;

    while (attempts <= maxRetries) {
      if (!isRunning) {
        log('任务已停止', 'warn');
        return { success: false, orderCount: null };
      }

      try {
        // ========== 步骤1: 点击商品编码选择器 ==========
        // 先检查弹窗是否已存在（避免重复打开）
        const existingIds = findElementAcrossFrames('#ids');
        if (existingIds) {
          log('弹窗已存在，跳过点击', 'info');
        } else {
          log(`[步骤1] 点击商品编码选择器 (尝试 ${attempts + 1}/${maxRetries + 1})`, 'info');

          let skuPicker;
          try {
            skuPicker = await waitForElement(SELECTORS.skuPicker, 5, 'visible');
          } catch (e) {
            log(`#sku_id 未找到，URL: ${window.location.href}`, 'warn');
            attempts++;
            if (attempts <= maxRetries) {
              await sleep(1);
              continue;
            }
            throw new Error('未找到商品编码选择器 #sku_id');
          }

          clickElement(skuPicker);
          log('已点击商品编码选择器', 'success');

          // 等待弹窗出现
          await sleep(1.5);
        }

        // ========== 步骤2: 查找#ids并输入（跨frame轮询等待） ==========
        if (checkStopped()) return { success: false, orderCount: null };
        log('[步骤2] 查找输入框并输入商品编码', 'info');

        const idsResult = await waitForElementAcrossFrames('#ids', 5000);
        if (!idsResult) {
          log('5秒内未找到#ids，尝试键盘模拟输入...', 'warn');
          const activeEl = document.activeElement;
          log(`当前焦点: <${activeEl?.tagName || 'none'}> id="${activeEl?.id || ''}"`, 'info');
          await simulateTyping(code);
        } else {
          const idsInput = idsResult.element;
          const idsDoc = idsResult.doc;
          log(`找到#ids（${idsDoc === document ? '当前frame' : '其他frame'}），开始输入`, 'success');

          // 在#ids所在的document上操作
          try { idsInput.focus(); } catch (e) {}
          await sleep(0.3);

          // 用所在frame的native setter设置值
          const win = idsDoc.defaultView;
          const nativeSetter = win.Object.getOwnPropertyDescriptor(
            win.HTMLInputElement.prototype, 'value'
          )?.set;

          // 清空
          if (nativeSetter) {
            nativeSetter.call(idsInput, '');
          } else {
            idsInput.value = '';
          }
          idsInput.dispatchEvent(new win.Event('input', { bubbles: true }));
          await sleep(0.2);

          // 输入编码
          if (nativeSetter) {
            nativeSetter.call(idsInput, code);
          } else {
            idsInput.value = code;
          }
          idsInput.dispatchEvent(new win.Event('input', { bubbles: true }));
          idsInput.dispatchEvent(new win.Event('change', { bubbles: true }));
          log(`已输入商品编码: ${code}，值="${idsInput.value}"`, 'success');
        }

        await sleep(config.inputTime);

        // ========== 步骤3: 点击"确定返回"（跨frame查找） ==========
        if (checkStopped()) return { success: false, orderCount: null };
        log('[步骤3] 查找并点击"确定返回"', 'info');

        let confirmBtn = null;

        // 策略1: 在._dialog_panel内查找._dialog_tool.tool_blue
        const dialogPanelResult = findElementAcrossFrames('._dialog_panel');
        if (dialogPanelResult) {
          const toolBtn = dialogPanelResult.element.querySelector('._dialog_tool.tool_blue');
          if (toolBtn) {
            log(`在._dialog_panel内找到"确定返回"按钮`, 'success');
            confirmBtn = toolBtn;
          }
        }

        // 策略2: 直接查找._dialog_tool.tool_blue
        if (!confirmBtn) {
          const toolBtns = findAllAcrossFrames('._dialog_tool.tool_blue');
          log(`找到 ${toolBtns.length} 个 ._dialog_tool.tool_blue`, 'info');
          for (const { element: el } of toolBtns) {
            if (el.textContent.trim().includes('确定')) {
              confirmBtn = el;
              log(`找到包含"确定"文本的按钮`, 'success');
              break;
            }
          }
        }

        // 策略3: 文本匹配"确定返回"
        if (!confirmBtn) {
          const allSpans = findAllAcrossFrames('span, a, button');
          for (const { element: el } of allSpans) {
            if (el.textContent.trim() === '确定返回') {
              confirmBtn = el;
              log(`文本匹配到"确定返回"`, 'success');
              break;
            }
          }
        }

        if (!confirmBtn) {
          throw new Error('未找到"确定返回"按钮');
        }

        clickElement(confirmBtn);
        log('已点击确定返回', 'success');
        await sleep(config.confirmReturnTime);
        log(`等待页面加载 ${config.confirmReturnTime}秒`, 'info');

        // ========== 步骤3.5: 点击搜索按钮 ==========
        if (checkStopped()) return { success: false, orderCount: null };
        log('[步骤3.5] 点击搜索按钮', 'info');
        const searchBtnResult = await waitForElementAcrossFrames('.btn_search', 5000);
        if (searchBtnResult) {
          clickElement(searchBtnResult.element);
          log('已点击搜索', 'success');
          // 先等一个基础搜索时间，再额外延迟确保结果完全渲染
          const waitSearchBase = Math.max(config.searchTime, 1);
          await sleep(waitSearchBase);
          log(`等待搜索结果加载 ${waitSearchBase}秒`, 'info');
          // 额外等待：如果配置 searchTime < 2，多等 0.5-1s
          if (config.searchTime < 2) {
            await sleep(0.8);
          }
        } else {
          log('未找到搜索按钮，尝试继续', 'warn');
        }

        // ========== 步骤3.6: 读取页面商品数量 ==========
        if (checkStopped()) return { success: false, orderCount: null };
        orderCount = null;  // 重置（不重新声明，使用外层变量）
        log('[步骤3.6] 读取页面商品统计数量（最多等待8秒）', 'info');
        // 尝试多次读取：延长到最多 8 秒等待
        // 前 5 次每 0.5s，后 5 次每 0.8s，总共约 6.5s
        const retries = [0.5, 0.5, 0.5, 0.5, 0.5, 0.8, 0.8, 0.8, 0.8, 0.8];
        let attemptInfo = [];
        for (let i = 0; i < retries.length; i++) {
          if (checkStopped()) return { success: false, orderCount: null };
          orderCount = readPageCount();
          if (orderCount !== null) {
            log(`[步骤3.6] 第${i + 1}次尝试成功，数量: ${orderCount}`, 'success');
            break;
          }
          attemptInfo.push(`#${i + 1}`);
          await sleep(retries[i]);
        }
        if (orderCount !== null) {
          log(`✅ 页面显示记录数: ${orderCount} 条`, 'success');
          // 立即将数量发给 popup 更新统计（不等打印完成，防止后续步骤失败导致数量丢失）
          try {
            chrome.runtime.sendMessage({
              action: 'PAGE_COUNT_UPDATE',
              code: code,
              orderCount: orderCount
            }).catch(() => {});
            log(`[步骤3.6] 已发送页面统计数量 ${orderCount} 到插件`, 'info');
          } catch (e) {
            log(`[步骤3.6] 发送页面统计数量失败: ${e.message}`, 'warn');
          }
          // 同时也发一条进度消息
          try {
            chrome.runtime.sendMessage({
              action: 'PRINT_PROGRESS',
              code: code,
              message: `搜索结果确认: ${orderCount} 条记录`,
              type: 'info'
            }).catch(() => {});
          } catch (e) {}
        } else {
          log(`⚠ 未找到页面统计数量（已尝试 ${attemptInfo.join(',')}），将继续流程但不更新数量`, 'warn');
          // 额外记录：打印当前页面的疑似分页文本，便于调试
          try {
            const debugEls = findAllAcrossFrames('span, div');
            const samples = [];
            for (const { element: el } of debugEls) {
              const t = (el.textContent || '').trim();
              if (t && t.length < 80 && (t.includes('页') || t.includes('条') || t.includes('记录') || t.includes('共'))) {
                samples.push(`"${t}"`);
                if (samples.length >= 8) break;
              }
            }
            if (samples.length > 0) {
              log(`[步骤3.6 调试] 页内相关文本: ${samples.join(' | ')}`, 'info');
            }
          } catch (e) {}
        }

        // ========== 步骤4: 勾选全选 ==========
        if (checkStopped()) return { success: false, orderCount: null };
        log('[步骤4] 勾选全选复选框', 'info');

        let selectAllCb;
        try {
          // 用跨frame查找：切换页面/iframe重建后全选框可能位于其他frame
          const cbResult = await waitForElementAcrossFrames('#_jt_h_checked', 5000);
          selectAllCb = cbResult ? cbResult.element : null;
          if (!selectAllCb) throw new Error('not found');
        } catch (e) {
          log('未找到全选复选框，尝试继续', 'warn');
        }

        if (selectAllCb) {
          if (!selectAllCb.checked) {
            clickElement(selectAllCb);
            log('已勾选全选', 'success');
          } else {
            log('全选已勾选，跳过', 'info');
          }
          await sleep(0.5);
        }

        // ========== 步骤5: 点击"获取电子面单号" ==========
        if (checkStopped()) return { success: false, orderCount: null };
        log('[步骤5] 点击获取电子面单号', 'info');

        let getWaybillBtn;
        try {
          // 用跨frame查找：切换页面/iframe重建后 #SetElids 可能位于其他frame，仅当前frame会找不到
          const btnResult = await waitForElementAcrossFrames('#SetElids', 5000);
          getWaybillBtn = btnResult ? btnResult.element : null;
          if (!getWaybillBtn) throw new Error('not found');
        } catch (e) {
          log('未找到"获取电子面单号"按钮', 'warn');
          attempts++;
          if (attempts <= maxRetries) {
            await sleep(1);
            continue;
          }
          throw new Error('未找到"获取电子面单号"按钮 #SetElids');
        }

        // 检查按钮是否禁用
        if (getWaybillBtn.disabled || getWaybillBtn.classList.contains('disabled')) {
          log('获取电子面单号按钮已禁用，等待...', 'warn');
          await sleep(2);
        }

        clickElement(getWaybillBtn);
        log('已点击获取电子面单号', 'success');

        // 等待处理电子面单（单独配置，订单多时可调大）
        log(`等待${config.waybillTime}秒处理电子面单...`, 'info');
        await sleep(config.waybillTime);

        // 处理可能的弹窗
        await handleDialog();

        // ========== 步骤6: 点击"打印快递单" ==========
        if (checkStopped()) return { success: false, orderCount: null };
        log('[步骤6] 点击打印快递单', 'info');

        let printBtn;
        try {
          const printBtnResult = await waitForElementAcrossFrames('.ding_db_txt.ding_db_pic, span.ding_db_txt, span[style*="print.png"], .ding_db_txt', 5000);
          printBtn = printBtnResult ? printBtnResult.element : null;
          if (!printBtn) throw new Error('not found');
        } catch (e) {
          log('未找到"打印快递单"按钮', 'warn');
          attempts++;
          if (attempts <= maxRetries) {
            await sleep(1);
            continue;
          }
          throw new Error('未找到"打印快递单"按钮');
        }

        clickElement(printBtn);
        log('已点击打印快递单', 'success');
        await sleep(config.intervalTime);

        // 处理可能的弹窗（打印确认等）
        await handleDialog();

        // ========== 步骤7: 选择打印机 ==========
        if (checkStopped()) return { success: false, orderCount: null };
        log('[步骤7] 选择打印机', 'info');
        await sleep(0.5);

        const printerResult = await waitForElementAcrossFrames('input.f_selectinput', 5000);
        if (printerResult) {
          const printerInput = printerResult.element;
          const printerDoc = printerResult.doc;
          log(`找到打印机选择框`, 'success');

          if (config.printerName) {
            // 设置打印机名称
          const win = printerDoc.defaultView;
          const nativeSetter = win.Object.getOwnPropertyDescriptor(
            win.HTMLInputElement.prototype, 'value'
          )?.set;

          if (nativeSetter) {
            nativeSetter.call(printerInput, config.printerName);
          } else {
            printerInput.value = config.printerName;
          }
          printerInput.dispatchEvent(new win.Event('input', { bubbles: true }));
          printerInput.dispatchEvent(new win.Event('change', { bubbles: true }));
          log(`已设置打印机: ${config.printerName}`, 'success');
          } else {
            log('未配置打印机名称，请手动选择', 'warn');
          }

          // 注意：该input有onfocus="this.blur()"，可能需要点击下拉选项而非直接输入
          // 这里先点击一下触发下拉列表
          clickElement(printerInput);
          await sleep(config.inputTime);

          // 如果配置了打印机名称，尝试在下拉列表中匹配
          if (config.printerName) {
            const printerWin = printerDoc.defaultView;
            const options = printerDoc.querySelectorAll('.f_select_item, .f_select li, [class*="select"] [class*="item"], [class*="option"]');
            let printerSelected = false;
            for (const opt of options) {
              if (opt.textContent.includes(config.printerName)) {
                clickElement(opt);
                log(`已从下拉列表选择打印机: ${config.printerName}`, 'success');
                printerSelected = true;
                break;
              }
            }
            if (!printerSelected) {
              log(`下拉列表中未找到匹配"${config.printerName}"的选项，请手动选择`, 'warn');
            }
          }

          await sleep(config.inputTime);
        } else {
          log('未找到打印机选择框，可能不需要选择打印机', 'warn');
        }

        // ========== 步骤8: 点击"继续打印" ==========
        if (checkStopped()) return { success: false, orderCount: null };
        log('[步骤8] 点击继续打印', 'info');

        const continueResult = await waitForElementAcrossFrames('div.prt_btn', 5000);
        if (continueResult) {
          clickElement(continueResult.element);
          log('已点击继续打印', 'success');
        } else {
          log('未找到"继续打印"按钮', 'warn');
        }

        // 等待打印窗口处理
        await sleep(config.intervalTime);

        log(`✅ 商品编码 ${code} 处理完成`, 'success');
        sendProgress(index, `完成: ${code}`, 'success');
        return { success: true, orderCount: orderCount };

      } catch (error) {
        attempts++;
        log(`处理 ${code} 出错: ${error.message} (重试 ${attempts}/${maxRetries + 1})`, 'error');

        // 尝试关闭可能残留的弹窗（跨frame查找）
        const closeResults = findAllAcrossFrames('._dialog_close_btn, .ding_db_close, ._dialog_tool.tool_gray');
        for (const { element: el } of closeResults) {
          try { clickElement(el); } catch (e) {}
        }
        await sleep(0.5);

        if (attempts > maxRetries) {
          sendProgress(index, `失败: ${code} - ${error.message}`, 'error');
          // 保留已读取的 orderCount（可能在步骤3.6已成功读取，后续步骤失败不应丢失）
          return { success: false, orderCount: orderCount };
        }

        await sleep(2);
      }
    }

    return { success: false, orderCount: orderCount };
  }

  // 主循环
  async function runAutomation() {
    if (isRunning) return;

    isRunning = true;
    _expectedStopCounter = _stopCounter;
    currentIndex = -1;

    log(`🚀 开始自动化任务，共 ${codes.length} 个商品编码`, 'info');

    let completedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < codes.length; i++) {
      if (!isRunning) {
        log('任务被用户停止', 'warn');
        break;
      }

      currentIndex = i;
      const result = await processSingleCode(codes[i], i);
      const success = result && result.success;

      if (success) {
        completedCount++;
      } else {
        failedCount++;
      }

      if (i < codes.length - 1 && isRunning) {
        log(`等待 ${config.intervalTime} 秒后处理下一个商品...`, 'info');
        await sleep(config.intervalTime);
      }
    }

    isRunning = false;
    chrome.runtime.sendMessage({
      action: 'TASK_COMPLETE',
      total: codes.length,
      completed: completedCount,
      failed: failedCount
    }).catch(() => {});

    log(`🏁 任务完成: 成功 ${completedCount}, 失败 ${failedCount}`, 'success');
  }

  function stopAutomation() {
    // 仅在本 frame 实际有任务运行时才处理，避免多 frame 重复日志
    if (!isRunning && !singlePrintContext) {
      return;
    }
    isRunning = false;
    // 递增停止计数器：让所有正在运行的checkStopped都能检测到停止
    _stopCounter++;
    // 如果正在单个打印/发货，发送完成回调通知 popup
    if (singlePrintContext) {
      const stoppedCode = singlePrintContext.code;
      const mode = singlePrintContext.mode;
      singlePrintContext = null;
      const action = mode === 'ship' ? 'SHIP_SINGLE_DONE' : 'PRINT_SINGLE_DONE';
      chrome.runtime.sendMessage({
        action: action,
        code: stoppedCode,
        success: false,
        message: '用户已停止'
      }).catch(() => {});
    }
    log('用户请求停止任务', 'warn');
  }

  function destroy() {
    isRunning = false;
    // 递增停止计数器，确保正在运行的流程尽快感知退出
    _stopCounter++;
    if (chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.removeListener(messageHandler);
    }
    // 重置单例锁：侧边栏再次打开时可重新注入并激活监听
    window.__JUSHUITAN_AUTOMATION_LISTENING__ = false;
  }

  // 打印单个商品编码
  async function printSingle(code, messageConfig) {
    // 校验"一单一货"模式
    if (!isSingleOrderMode()) {
      log('打印中止：请先在页面选择"一单一货"模式', 'error');
      chrome.runtime.sendMessage({
        action: 'PRINT_SINGLE_DONE',
        code: code,
        success: false,
        message: '请先选择一单一货模式'
      }).catch(() => {});
      return false;
    }

    isRunning = true;
    // 记录当前停止计数器快照，用于检测中途是否被新的停止请求打断
    _expectedStopCounter = _stopCounter;
    singlePrintContext = { code, mode: 'print' };
    // 合并配置，确保新字段有默认值
    config = { ...config, ...(messageConfig || {}) };
    config.confirmReturnTime = config.confirmReturnTime ?? 2;
    config.searchTime = config.searchTime ?? 2;
    config.inputTime = config.inputTime ?? 1;

    log(`📥 接收打印指令: ${code}`, 'info');
    currentIndex = 0;

    let success = false;
    let orderCount = null;
    let stopMsg = null;
    let resultMsg = '打印失败';
    const taskStartTime = Date.now();

    // 设置整体超时：5分钟强制结束（避免卡死）
    const overallTimeoutMs = 5 * 60 * 1000;
    let timeoutHandle = setTimeout(() => {
      if (singlePrintContext) {
        log(`打印超时（${Math.round(overallTimeoutMs/1000)}秒），强制结束`, 'error');
        isRunning = false;
        const stoppedCode = singlePrintContext.code;
        singlePrintContext = null;
        chrome.runtime.sendMessage({
          action: 'PRINT_SINGLE_DONE',
          code: stoppedCode,
          success: false,
          message: '打印超时，已强制结束',
          orderCount: null
        }).catch(() => {});
      }
    }, overallTimeoutMs);

    try {
      const result = await processSingleCode(code, 0);
      success = !!(result && result.success);
      orderCount = result ? result.orderCount : null;
      resultMsg = success ? '打印完成' : '打印失败';
    } catch (error) {
      log(`打印异常: ${error.message}`, 'error');
      success = false;
      resultMsg = `打印异常: ${error.message}`;
    } finally {
      clearTimeout(timeoutHandle);
      const duration = ((Date.now() - taskStartTime) / 1000).toFixed(1);
      log(`打印流程总耗时: ${duration}秒`, 'info');

      // 若 stopAutomation 已介入（singlePrintContext 被清空），说明已发送 PRINT_SINGLE_DONE(已停止)，
      // 此处不再重复发送，避免覆盖停止状态
      if (!singlePrintContext) {
        log(`单个打印已被用户停止: ${code}`, 'warn');
      } else {
        isRunning = false;
        singlePrintContext = null;

        try {
          chrome.runtime.sendMessage({
            action: 'PRINT_SINGLE_DONE',
            code: code,
            success: success,
            message: resultMsg,
            orderCount: orderCount
          }).catch((e) => {
            log(`发送 PRINT_SINGLE_DONE 失败: ${e.message}`, 'error');
          });
        } catch (e) {
          log(`发送 PRINT_SINGLE_DONE 异常: ${e.message}`, 'error');
        }
        log(`${success ? '✅' : '❌'} 单个打印结束: ${code} (${duration}s)`, success ? 'success' : 'error');
      }
    }
    return success;
  }

  // 发货：点击 #T_Sends 直接发货按钮
  async function shipSingle(code) {
    isRunning = true;
    _expectedStopCounter = _stopCounter;
    singlePrintContext = { code, mode: 'ship' };
    log(`📥 接收发货指令: ${code}`, 'info');

    let success = false;
    try {
      // 步骤1: 点击"直接发货"按钮 #T_Sends
      log('[发货] 查找并点击"直接发货"按钮', 'info');
      const sendBtn = await waitForElementAcrossFrames('#T_Sends', 5000);
      if (!sendBtn) {
        throw new Error('未找到"直接发货"按钮 #T_Sends');
      }
      clickElement(sendBtn.element);
      log('已点击"直接发货"', 'success');
      // 点击即算已发货，不进行额外校验
      success = true;
      log(`✅ 发货完成: ${code}`, 'success');
    } catch (error) {
      log(`发货异常: ${error.message}`, 'error');
      success = false;
    }

    // 若已被用户停止，不再重复发送
    if (!singlePrintContext) {
      log(`发货已被用户停止: ${code}`, 'warn');
      return false;
    }

    // 注意：不在此处设置 isRunning = false，因为 clearAndResearch 需要 isRunning 为 true 才能执行
    singlePrintContext = null;

    // 发货成功后，自动清除搜索并重新搜索，更新页面商品列表
    let updatedStats = null;
    if (success) {
      updatedStats = await clearAndResearch();
    }

    // clearAndResearch 完成后才真正停止运行
    isRunning = false;

    chrome.runtime.sendMessage({
      action: 'SHIP_SINGLE_DONE',
      code: code,
      success: success,
      message: success ? '发货完成' : '发货失败',
      updatedStats: updatedStats
    }).catch(() => {});
    log(`${success ? '✅' : '❌'} 单个发货结束: ${code}`, success ? 'success' : 'error');
    return success;
  }

  // 判断当前是否处于"打单拣货"激活标签页下
    // 只有当 <div role="tab" aria-selected="true">打单拣货</div> 处于激活状态时才允许操作，
    // 避免切换到其他页面时把打单信息加载/污染到错误的地方。
    // 注意：antd 的 tab id（如 rc-tabs-0-tab-153）数字是动态的，不能依赖，故用 role + aria-selected + 文本判定。
    // 关键：tab 元素位于顶层frame，而 #sku_id 位于内层iframe，二者不在同一document，
    //       所以必须用 findElementAcrossFrames 跨frame查找激活tab，不能只查当前frame。
    function isOnDingDanJianHuoPage() {
      // 当前frame必须有打单拣货页面的入口元素（用于定位真正可操作的frame）
      if (!document.querySelector('#sku_id')) return false;
      // 跨frame查找当前激活的tab，必须是"打单拣货"
      const activeTabResult = findElementAcrossFrames('[role="tab"][aria-selected="true"]');
      if (!activeTabResult) return false;
      return activeTabResult.element.textContent.replace(/\s+/g, '').includes('打单拣货');
    }

    function messageHandler(message, sender, sendResponse) {
      if (message.action === 'START_AUTOMATION') {
        // 仅在"打单拣货"激活标签页下才启动自动化，其他页面/tab忽略
        if (!isOnDingDanJianHuoPage()) {
          sendResponse({ success: false, reason: 'no_sku_picker' });
          return true;
        }

        // 防止重复启动
        if (isRunning) {
          sendResponse({ success: false, reason: 'already_running' });
          return true;
        }

        codes = message.codes || [];
        config = { ...config, ...(message.config || {}) };

        log('📥 接收到启动指令', 'info');
        log(`商品编码数量: ${codes.length}`, 'info');
        log(`配置: 间隔${config.intervalTime}s, 加载${config.pageLoadTime}s, 重试${config.retryCount}s`, 'info');

        runAutomation();
        sendResponse({ success: true });
      } else if (message.action === 'PRINT_SINGLE') {
        // 打印单个商品编码
        if (!isOnDingDanJianHuoPage()) {
          sendResponse({ success: false, reason: 'no_sku_picker' });
          return true;
        }

        if (isRunning) {
          sendResponse({ success: false, reason: 'already_running' });
          return true;
        }

        const code = message.code;
        const messageConfig = message.config;
        printSingle(code, messageConfig);
        sendResponse({ success: true });
      } else if (message.action === 'SHIP_SINGLE') {
        // 发货单个商品编码（点击 #T_Sends 直接发货按钮）
        if (!isOnDingDanJianHuoPage()) {
          sendResponse({ success: false, reason: 'no_sku_picker' });
          return true;
        }

        if (isRunning) {
          sendResponse({ success: false, reason: 'already_running' });
          return true;
        }

        const code = message.code;
        shipSingle(code);
        sendResponse({ success: true });
      } else if (message.action === 'STOP_AUTOMATION') {
        stopAutomation();
        sendResponse({ success: true });
      } else if (message.action === 'SHUTDOWN') {
        // 侧边栏关闭：停止任务并移除监听器，彻底退出插件
        stopAutomation();
        sendResponse({ success: true });
        destroy();
      } else if (message.action === 'PING') {
        // 心跳检测
        sendResponse({ ok: true, isRunning: isRunning, onDingDanJianHuoPage: isOnDingDanJianHuoPage() });
      } else if (message.action === 'GET_SKU_STATS') {
        // 统计页面上所有商品SKU的数量
        if (!isOnDingDanJianHuoPage()) {
          sendResponse({ success: false, reason: 'no_sku_picker' });
          return true;
        }
        const stats = collectSkuStats();
        sendResponse({ success: true, stats: stats });
      } else if (message.action === 'CHECK_SINGLE_ORDER') {
        // 检查是否处于"一单一货"模式
        if (!isOnDingDanJianHuoPage()) {
          sendResponse({ success: false, reason: 'no_sku_picker' });
          return true;
        }
        const skuCountEl = findElementAcrossFrames('#sku_count');
        const value = skuCountEl ? skuCountEl.element.value : '';
        sendResponse({ success: true, isSingleOrder: value === '1', value: value });
      }
      return true;
    }

  chrome.runtime.onMessage.addListener(messageHandler);

  window.__JUSHUITAN_AUTOMATION__ = {
    destroy: destroy,
    getStatus: () => ({ isRunning, currentIndex, codes })
  };

  // 只在顶层frame打印注入日志，减少噪音
  if (window === window.top) {
    log('聚水潭自动化助手已注入（erp321.com）', 'info');
  }

  return {
    start: (c, cfg) => {
      codes = c;
      config = { ...config, ...cfg };
      runAutomation();
    },
    stop: stopAutomation,
    destroy: destroy
  };
})();
})(); // 外层 IIFE 结束
