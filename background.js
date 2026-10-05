// 点击扩展图标时打开侧边栏
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error('侧边栏配置失败:', error));

  // 初始化自动刷新闹钟
  setupAutoResetAlarm();
});

// 兜底：确保行为已设置（service worker 重启后 onInstalled 不会再触发）
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error('侧边栏配置失败:', error));

// 每天固定时间自动刷新状态的闹钟
const ALARM_NAME = 'autoResetDaily';

// 设置/更新自动刷新闹钟
function setupAutoResetAlarm() {
  chrome.storage.local.get(['jushuitanAutomation'], (result) => {
    const saved = result.jushuitanAutomation || {};
    const resetTime = saved.config?.autoResetTime || '13:00';
    const [hours, minutes] = resetTime.split(':').map(Number);

    const now = new Date();
    const alarmTime = new Date(now);
    alarmTime.setHours(hours, minutes, 0, 0);

    // 如果今天的时间已过，设置为明天
    if (alarmTime <= now) {
      alarmTime.setDate(alarmTime.getDate() + 1);
    }

    chrome.alarms.clear(ALARM_NAME, () => {
      chrome.alarms.create(ALARM_NAME, {
        when: alarmTime.getTime(),
        periodInMinutes: 1440  // 每24小时重复
      });
      console.log(`自动刷新闹钟已设置: ${alarmTime.toLocaleString('zh-CN')}`);
    });
  });
}

// 闹钟触发：清除所有打印/发货状态
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  console.log('⏰ 自动刷新闹钟触发，清除所有状态…');

  chrome.storage.local.get(['jushuitanAutomation'], (result) => {
    const saved = result.jushuitanAutomation || {};
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    // 重置已打印/已发货状态
    if (saved.printStatus) {
      Object.keys(saved.printStatus).forEach(code => {
        const s = saved.printStatus[code];
        if (s === 'printed' || s === 'reprinted') {
          saved.printStatus[code] = 'pending';
        }
      });
    }
    if (saved.shipStatus) {
      Object.keys(saved.shipStatus).forEach(code => {
        if (saved.shipStatus[code] === 'shipped') {
          saved.shipStatus[code] = 'pending';
        }
      });
    }

    saved.isPrinting = false;
    saved.isShipping = false;
    saved.currentCode = null;
    saved.printLog = {};
    saved.lastAutoResetDate = todayStr;

    chrome.storage.local.set({ jushuitanAutomation: saved }, () => {
      console.log('✓ 已自动刷新状态');
      // 重新设置明天的闹钟
      setupAutoResetAlarm();
    });
  });
});

// 监听来自 popup 的消息，更新闹钟时间
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'UPDATE_AUTO_RESET_ALARM') {
    setupAutoResetAlarm();
    sendResponse({ success: true });
  }
});

// ============ 侧边栏生命周期 ============
// 侧边栏打开时会与 background 建立一条长连接；关闭侧边栏时该连接断开。
// 借此实现"关闭侧边栏即退出插件"：向所有聚水潭页面广播 SHUTDOWN，移除注入与监听。
const ERP_URL_PATTERNS = [
  'https://*.erp321.com/*',
  'https://*.jushuitan.com/*',
  'https://*.jushuitan.cn/*'
];

const sidePanelPorts = new Set();
let _shutdownTimer = null;

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'sidepanel') return;

  sidePanelPorts.add(port);
  // 面板重新连接（如重连/回收后恢复）时取消待执行的退出
  if (_shutdownTimer) {
    clearTimeout(_shutdownTimer);
    _shutdownTimer = null;
  }

  // 接收心跳消息：既重置 service worker 空闲计时器，也确保连接处于活跃状态
  port.onMessage.addListener(() => {});

  port.onDisconnect.addListener(() => {
    sidePanelPorts.delete(port);
    // 所有侧边栏实例都关闭后才退出插件；留出宽限期，避免短暂断连被误判为关闭
    if (sidePanelPorts.size === 0) {
      if (_shutdownTimer) clearTimeout(_shutdownTimer);
      _shutdownTimer = setTimeout(() => {
        _shutdownTimer = null;
        if (sidePanelPorts.size === 0) {
          shutdownInjectedScripts();
        }
      }, 1000);
    }
  });
});

// 向所有聚水潭标签页广播退出指令，让 content.js 停止任务并移除监听
function shutdownInjectedScripts() {
  chrome.tabs.query({ url: ERP_URL_PATTERNS }, (tabs) => {
    if (chrome.runtime.lastError || !tabs) return;
    tabs.forEach((tab) => {
      if (tab.id === undefined) return;
      chrome.tabs.sendMessage(tab.id, { action: 'SHUTDOWN' }, () => {
        // 页面未注入 content.js 时会报错，忽略即可
        void chrome.runtime.lastError;
      });
    });
  });
}
