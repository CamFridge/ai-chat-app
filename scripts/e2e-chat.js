/* 聊天页 E2E（无头 Chrome，浏览器 mock 流式）
   验证：
   - 打开会话：历史消息渲染、发送按钮可用
   - 发送消息 → 流式逐字输出 → 生成中按钮变「停止」→ 结束后落库（assistant 内容非空）
   - 生成中点「停止」→ 保留已生成内容、按钮恢复
   - 消息操作 → 重新生成 → variants 增加
   用法：node scripts/e2e-chat.js 9222 http://127.0.0.1:8321 */
'use strict';
const path = require('path');
const { CdpPage } = require('./cdp');

const PORT = Number(process.argv[2] || 9222);
const APP_URL = process.argv[3] || 'http://127.0.0.1:8321';
const SHOTS = path.join(__dirname, '..', 'build', 'shots');
const ORIGIN = new URL(APP_URL).origin;

const problems = [];
const ok = (m) => console.log('  \u2713 ' + m);
const bad = (m) => { problems.push(m); console.log('  \u2717 ' + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SEED = `(async () => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 100 && !(window.App && App.DB && App.Router); i++) await wait(50);
  await App.DB.ready;
  const now = Date.now();
  await App.DB.put('providers', { id: 'prov_guide', name: '示例引导 API', baseUrl: 'https://api.example.com/v1', defaultModel: 'gpt-4o-mini', role: 'guide', createdAt: now, updatedAt: now });
  await App.DB.put('providers', { id: 'prov_chat', name: '示例聊天 API', baseUrl: 'https://api.example.com/v1', defaultModel: 'gpt-4o', role: 'chat', createdAt: now + 1, updatedAt: now + 1 });
  await App.Bridge.call('secure.set', { key: 'key:prov_guide', value: 'sk-demo-guide-123456' });
  await App.Bridge.call('secure.set', { key: 'key:prov_chat', value: 'sk-demo-chat-123456' });
  const char = {
    id: 'char_1', type: 'companion', name: '林夏', avatar: '', worldviewId: 'wv-modern',
    personality: '开朗直率', habits: '爱聊吃的', background: '', speechStyle: '', catchphrases: '',
    scenario: '', firstMessage: '外面雨好大，先进来躲一下吧。要喝点热的吗？', exampleDialogues: [],
    systemPrompt: '', domain: '', specialty: [], duties: [], answerStyle: '', knowledgeBoundary: '', refusalPolicy: '',
    draft: {}, fieldOrigin: {}, generatedAt: now, createdAt: now, updatedAt: now
  };
  await App.DB.put('characters', char);
  await App.DB.put('sessions', { id: 'sess_1', title: '林夏', characterId: 'char_1', personaId: '', presetId: '', model: 'gpt-4o', providerId: 'prov_chat', pinned: false, updatedAt: now, createdAt: now });
  await App.DB.put('messages', { id: 'm1', sessionId: 'sess_1', role: 'assistant', content: char.firstMessage, variantIndex: 0, isActive: true, status: 'ok', errorText: '', tokensIn: 0, tokensOut: 0, createdAt: now + 1 });
  await App.DB.put('messages', { id: 'm2', sessionId: 'sess_1', role: 'user', content: '好啊，来杯热的。', variantIndex: 0, isActive: true, status: 'ok', errorText: '', tokensIn: 0, tokensOut: 0, createdAt: now + 2 });
  await App.DB.settings.set('onboarding_completed', true);
  await App.DB.settings.set('guide_provider_id', 'prov_guide');
  await App.DB.settings.set('chat_provider_id', 'prov_chat');
  await App.DB.settings.set('last_tab', 'chatList');
  await App.DB.settings.set('theme', 'light');
  return { ok: true };
})()`;

const jsFill = (sel, value) => `(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  if (!el) return 'notfound';
  el.focus();
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return 'ok';
})()`;

const jsClick = (sel, text) => `(() => {
  const list = Array.from(document.querySelectorAll(${JSON.stringify(sel)}));
  const t = ${text ? `list.find(e => (e.textContent || '').trim().includes(${JSON.stringify(text)}))` : 'list[0]'};
  if (!t) return 'notfound';
  t.click();
  return 'ok';
})()`;

const jsClickLast = (sel) => `(() => {
  const list = Array.from(document.querySelectorAll(${JSON.stringify(sel)}));
  if (!list.length) return 'notfound';
  list[list.length - 1].click();
  return 'ok';
})()`;

const jsChat = `(() => {
  const cur = App.Router.current();
  const send = document.querySelector('.composer-send');
  const bubbles = Array.from(document.querySelectorAll('.msg-bubble'));
  return {
    page: cur && cur.name,
    sendText: send ? (send.textContent || '').trim() : '',
    msgCount: document.querySelectorAll('.msg').length,
    lastBubble: bubbles.length ? bubbles[bubbles.length - 1].innerText : '',
    bodyText: (document.querySelector('.chat-msg-list') || {}).innerText || ''
  };
})()`;

async function waitFor(page, expr, timeoutMs = 10000, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { if (await page.eval(expr)) return true; } catch (e) {}
    await sleep(intervalMs);
  }
  return false;
}

(async () => {
  const page = await CdpPage.connect(PORT);
  await page.init();
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });

  console.log('[E2E] 聊天页');

  await page.navigate('about:blank', 300);
  await page.clearStorage(ORIGIN);
  await page.navigate(APP_URL + '/index.html', 900);
  await waitFor(page, `(() => !!(window.App && App.DB && App.Router && App.Router.current()))()`, 8000);
  await page.eval(`(async () => { try { await App.DB.clearAll(); } catch (e) {} try { localStorage.clear(); } catch (e) {} return true; })()`);
  await page.navigate(APP_URL + '/index.html?fresh=' + Date.now(), 900);
  await waitFor(page, `(() => !!(window.App && App.Router && App.Router.current()))()`, 8000);
  await sleep(300);
  const seeded = await page.eval(SEED);
  if (!seeded || !seeded.ok) bad('种子数据写入失败');
  await page.navigate(APP_URL + '/index.html?seed=' + Date.now(), 1800);
  await waitFor(page, `(() => !!(window.App && App.Router && App.Router.current()))()`, 8000);

  // ---------- 1. 打开会话 ----------
  await page.eval(`(async () => { await App.Router.push('chat', { sessionId: 'sess_1' }); await new Promise(r => setTimeout(r, 900)); return true; })()`);
  let st = await page.eval(jsChat);
  if (st.page === 'chat') ok('打开聊天页');
  else bad('未打开聊天页：' + st.page);
  if (st.msgCount >= 2) ok('历史消息已渲染（' + st.msgCount + ' 条）');
  else bad('历史消息渲染数量异常：' + st.msgCount);
  if (st.sendText === '发送') ok('发送按钮就绪');
  else bad('发送按钮文案异常：' + st.sendText);
  await page.screenshot(path.join(SHOTS, '40-chat-history.png'));

  // ---------- 2. 发送消息 → 流式 → 落库 ----------
  await page.eval(jsFill('.composer-input', '你好呀，今天过得怎么样？'));
  await sleep(150);
  if ((await page.eval(jsClick('.composer-send'))) !== 'ok') bad('点不到发送按钮');
  // 生成中：按钮应变「停止」
  const streaming = await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '停止'; })()`, 3000);
  if (streaming) ok('生成中按钮变为「停止」');
  else bad('生成中按钮未变为「停止」');
  await page.screenshot(path.join(SHOTS, '41-chat-streaming.png'));

  const done = await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '发送'; })()`, 15000);
  if (done) ok('流式生成结束，按钮恢复「发送」');
  else bad('流式生成没有结束（按钮未恢复）');
  await sleep(600);
  st = await page.eval(jsChat);
  if (/演示模式/.test(st.lastBubble)) ok('生成的回复显示在消息列表中');
  else bad('消息列表没有显示生成的回复');
  if (/林夏|你好呀/.test(st.bodyText)) ok('用户消息已上屏');
  else bad('用户消息未上屏');

  const saved = await page.eval(`(async () => {
    const rows = await App.DB.byIndex('messages', 'sessionId', 'sess_1');
    return rows.map(m => ({ role: m.role, status: m.status, content: String(m.content || '').slice(0, 40), variants: (m.variants || []).length }));
  })()`);
  const lastAssistant = [...saved].reverse().find((m) => m.role === 'assistant');
  if (saved.length >= 4) ok('消息已落库（' + saved.length + ' 条）');
  else bad('消息落库数量异常：' + saved.length);
  if (lastAssistant && lastAssistant.content && /演示模式/.test(lastAssistant.content)) ok('assistant 回复已落库：' + lastAssistant.content);
  else bad('assistant 回复未正确落库：' + JSON.stringify(lastAssistant));
  await page.screenshot(path.join(SHOTS, '42-chat-done.png'));

  // ---------- 3. 生成中停止 ----------
  await page.eval(jsFill('.composer-input', '再说一句试试'));
  await sleep(120);
  await page.eval(jsClick('.composer-send'));
  await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '停止'; })()`, 3000);
  await sleep(700);
  await page.eval(jsClick('.composer-send')); // 停止
  const stopped = await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '发送'; })()`, 5000);
  if (stopped) ok('停止后按钮恢复「发送」');
  else bad('停止后按钮未恢复');
  await sleep(500);
  const afterStop = await page.eval(`(async () => {
    const rows = await App.DB.byIndex('messages', 'sessionId', 'sess_1');
    const roles = rows.map(m => m.role);
    const last = rows[rows.length - 1] || {};
    return { count: rows.length, roles: roles, last: { role: last.role, status: last.status, len: String(last.content || '').length } };
  })()`);
  if (afterStop.last.role === 'assistant') ok('停止后保留了已生成的 assistant 消息（长度 ' + afterStop.last.len + '）');
  else bad('停止后最后一条不是 assistant：' + JSON.stringify(afterStop.last));
  if (afterStop.last.status !== 'streaming') ok('停止后没有残留 streaming 状态');
  else bad('停止后消息仍是 streaming 状态');
  st = await page.eval(jsChat);
  if (!st.bodyText.includes('生成中')) ok('界面没有卡在生成中');
  await page.screenshot(path.join(SHOTS, '43-chat-stopped.png'));

  // ---------- 4. 消息操作 → 重新生成（多版本） ----------
  const beforeVariants = await page.eval(`(async () => {
    const rows = (await App.DB.byIndex('messages', 'sessionId', 'sess_1')).filter(m => m.role === 'assistant');
    return (rows[rows.length - 1].variants || []).length;
  })()`);
  if ((await page.eval(jsClickLast('.msg-op'))) !== 'ok') bad('点不到消息操作按钮');
  await sleep(500);
  const sheetText = await page.eval(`(() => (document.querySelector('.sheet') || {}).innerText || '')()`);
  if (/重新生成/.test(sheetText)) ok('消息操作菜单含「重新生成」');
  else bad('消息操作菜单缺少「重新生成」：' + sheetText.slice(0, 80));
  if ((await page.eval(jsClick('.sheet button, .sheet .sheet-item', '重新生成'))) !== 'ok') bad('点不到「重新生成」');
  const regenStarted = await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '停止'; })()`, 5000);
  if (regenStarted) ok('重新生成已开始流式输出');
  else bad('重新生成没有进入生成态');
  await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '发送'; })()`, 15000);
  await sleep(800);
  const afterRegen = await page.eval(`(async () => {
    const rows = (await App.DB.byIndex('messages', 'sessionId', 'sess_1')).filter(m => m.role === 'assistant');
    const last = rows[rows.length - 1];
    return { variants: (last.variants || []).length, len: String(last.content || '').length };
  })()`);
  if (afterRegen.variants > beforeVariants) ok('重新生成产生新版本（variants ' + beforeVariants + ' → ' + afterRegen.variants + '）');
  else bad('重新生成未产生新版本：' + JSON.stringify(afterRegen));
  await page.screenshot(path.join(SHOTS, '44-chat-regenerated.png'));

  // ---------- 5. 附件进入模型请求体（v1.4.4 P0-2） ----------
  const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  await page.eval(`(() => {
    window.__REQ__ = [];
    App.API.chatStream = function (opts) {
      window.__REQ__.push({ model: opts.model, messages: (opts.messages || []).slice() });
      var h = { abort: function () {} };
      setTimeout(function () {
        if (opts.onDelta) opts.onDelta('收到附件了。');
        if (opts.onDone) opts.onDone({ text: '收到附件了。', usage: { in: 5, out: 8 } });
      }, 60);
      return h;
    };
    window.__AICHAT_MOCK_IMAGE__ = { name: 'e2e-pic.png', dataUri: ${JSON.stringify(PNG_1PX)} };
    window.__AICHAT_MOCK_FILE__ = { name: 'e2e-notes.txt', data: '这是 E2E 文件正文：项目进度 42%。' };
    return true;
  })()`);

  // 5a. 图片附件 → image_url parts
  if ((await page.eval(jsClick('.composer-attach'))) !== 'ok') bad('附件：点不到附件按钮');
  await sleep(400);
  if ((await page.eval(jsClick('.sheet-item', '相册图片'))) !== 'ok') bad('附件：点不到「相册图片」');
  if (await waitFor(page, `(() => !!document.querySelector('.composer-attach-chip'))()`, 5000)) ok('附件：图片已加入待发送区');
  else bad('附件：图片未加入待发送区');
  await page.screenshot(path.join(SHOTS, '45-chat-attach-image.png'));
  if ((await page.eval(jsClick('.composer-send'))) !== 'ok') bad('附件：点不到发送按钮');
  if (await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '发送'; })()`, 8000)) ok('附件：图片消息发送完成');
  else bad('附件：图片消息发送未完成');
  await sleep(300);
  const reqs1 = JSON.parse(await page.eval(`JSON.stringify(window.__REQ__ || [])`));
  const imgReq = reqs1[reqs1.length - 1] || {};
  const imgMsgs = imgReq.messages || [];
  const hasImagePart = imgMsgs.some((m) => Array.isArray(m.content) && m.content.some((p) => p && p.type === 'image_url' && p.image_url && p.image_url.url));
  const hasTextPart = imgMsgs.some((m) => Array.isArray(m.content) && m.content.some((p) => p && p.type === 'text' && String(p.text || '').length > 0));
  if (hasImagePart) ok('附件：图片以 image_url parts 进入模型请求体（P0-2）');
  else bad('附件：模型请求体中没有 image_url（P0-2 未生效）');
  if (hasTextPart) ok('附件：图片消息同时保留 text part');
  else bad('附件：图片消息缺少 text part');
  if (Array.isArray(imgReq.messages) && imgReq.messages.some((m) => m.role === 'user')) ok('附件：请求消息角色完整');
  else bad('附件：请求消息缺少 user 角色');

  // 5b. 文件附件 → 文本拼入 content
  if ((await page.eval(jsClick('.composer-attach'))) !== 'ok') bad('附件：第二次点不到附件按钮');
  await sleep(400);
  if ((await page.eval(jsClick('.sheet-item', '文件'))) !== 'ok') bad('附件：点不到「文件」');
  if (await waitFor(page, `(() => !!document.querySelector('.composer-attach-chip'))()`, 5000)) ok('附件：文件已加入待发送区');
  else bad('附件：文件未加入待发送区');
  await page.screenshot(path.join(SHOTS, '46-chat-attach-file.png'));
  if ((await page.eval(jsClick('.composer-send'))) !== 'ok') bad('附件：文件消息点不到发送按钮');
  if (await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '发送'; })()`, 8000)) ok('附件：文件消息发送完成');
  else bad('附件：文件消息发送未完成');
  await sleep(300);
  const reqs2 = JSON.parse(await page.eval(`JSON.stringify(window.__REQ__ || [])`));
  const fileReq = reqs2[reqs2.length - 1] || {};
  const fileMsgs = fileReq.messages || [];
  const fileText = fileMsgs
    .filter((m) => m && m.role === 'user')
    .map((m) => (typeof m.content === 'string' ? m.content : ''))
    .join('\n');
  if (fileText.indexOf('【用户发送的文件：e2e-notes.txt】') >= 0) ok('附件：文件名以文本形式拼入请求体（P0-2）');
  else bad('附件：请求体缺少文件名标记');
  if (fileText.indexOf('这是 E2E 文件正文：项目进度 42%。') >= 0) ok('附件：文件正文以文本形式拼入请求体（P0-2）');
  else bad('附件：请求体缺少文件正文');
  await page.screenshot(path.join(SHOTS, '47-chat-attach-done.png'));

  // ---------- 6. 聊天稳定性：连点防双发 / 流式中菜单 / 续写失败保留原文（v1.4.4 P1-6/7/9/10） ----------
  await page.eval(`(() => {
    window.__CTRL__ = { pending: [] };
    App.API.chatStream = function (opts) {
      var item = { opts: opts, aborted: false };
      item.finish = function (text) {
        if (item.aborted) return;
        if (opts.onDelta) opts.onDelta(text);
        if (opts.onDone) opts.onDone({ text: text, usage: { in: 3, out: 4 } });
      };
      item.fail = function (code, message) {
        if (item.aborted) return;
        if (opts.onError) opts.onError({ code: code || 'server', message: message || 'E2E 模拟失败' });
      };
      item.handle = { abort: function () {
        item.aborted = true;
        if (opts.onError) opts.onError({ code: 'cancel', message: '已取消' });
      } };
      window.__CTRL__.pending.push(item);
      return item.handle;
    };
    return true;
  })()`);

  const lastMsgOpClick = `(() => {
    const msgs = document.querySelectorAll('.msg');
    if (!msgs.length) return 'notfound';
    const op = msgs[msgs.length - 1].querySelector('.msg-op');
    if (!op) return 'notfound';
    op.click();
    return 'ok';
  })()`;

  // 6a. P1-7：同一 tick 内连点发送，只应保存 1 条用户消息、只发起 1 次请求
  await page.eval(jsFill('.composer-input', '连点测试A'));
  const doubleClick = await page.eval(`(() => {
    const b = document.querySelector('.composer-send');
    if (!b) return 'notfound';
    b.click();
    b.click();
    return 'ok';
  })()`);
  if (doubleClick !== 'ok') bad('稳定性：点不到发送按钮');
  const doubleOk = await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '停止'; })()`, 8000);
  const dupCount = await page.eval(`(async () => {
    const rows = await App.DB.byIndex('messages', 'sessionId', 'sess_1');
    return rows.filter(function (m) { return m.role === 'user' && String(m.content || '') === '连点测试A'; }).length;
  })()`);
  const ctrlCount = await page.eval(`(window.__CTRL__.pending || []).length`);
  if (doubleOk) ok('稳定性：连点后进入生成中（防双发路径生效）');
  else bad('稳定性：连点后未进入生成中状态');
  if (dupCount === 1) ok('稳定性：连点只保存 1 条用户消息（P1-7）');
  else bad('稳定性：连点保存了 ' + dupCount + ' 条用户消息');
  if (ctrlCount === 1) ok('稳定性：连点只发起 1 次模型请求（P1-7）');
  else bad('稳定性：连点发起 ' + ctrlCount + ' 次模型请求');

  // 6b. P1-6/P1-10：流式中消息菜单只保留「复制」，不提供删除/编辑
  await page.eval(lastMsgOpClick);
  await sleep(400);
  const menu = await page.eval(`(() => {
    const sheet = document.querySelector('.sheet-wrap.show .sheet');
    if (!sheet) return null;
    return {
      title: (sheet.querySelector('.sheet-head') || {}).textContent || '',
      items: Array.from(sheet.querySelectorAll('.sheet-item')).map(function (b) { return (b.textContent || '').trim(); })
    };
  })()`);
  if (menu && menu.title.indexOf('生成中仅可复制') >= 0) ok('稳定性：流式中菜单标题提示仅可复制（P1-6）');
  else bad('稳定性：流式中菜单标题异常：' + JSON.stringify(menu && menu.title));
  if (menu && menu.items.some(function (t) { return t.indexOf('复制') >= 0; })) ok('稳定性：流式中菜单保留「复制」');
  else bad('稳定性：流式中菜单缺少「复制」');
  if (menu && !menu.items.some(function (t) { return /删除|编辑|重新生成|继续生成/.test(t); })) ok('稳定性：流式中菜单不再提供删除/编辑/重新生成/继续生成（P1-6/P1-10）');
  else bad('稳定性：流式中菜单仍提供危险操作：' + JSON.stringify(menu && menu.items));
  await page.eval(jsClick('.sheet-cancel'));
  await sleep(200);

  // 6c. 结束本次生成，确认内容正常落库
  await page.eval(`(() => { const p = window.__CTRL__.pending[0]; if (p) p.finish('连点回复完成'); return !!p; })()`);
  if (await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '发送'; })()`, 8000)) ok('稳定性：本次生成正常结束');
  else bad('稳定性：本次生成未结束');

  // 6d. P1-9：继续生成失败时保留原文，只清除错误状态
  const beforeContinue = await page.eval(`(async () => {
    const rows = (await App.DB.byIndex('messages', 'sessionId', 'sess_1')).filter(function (m) { return m.role === 'assistant'; });
    const last = rows[rows.length - 1];
    return { content: String(last.content || ''), status: last.status };
  })()`);
  await page.eval(lastMsgOpClick);
  await sleep(400);
  if ((await page.eval(jsClick('.sheet-item', '继续生成'))) !== 'ok') bad('稳定性：点不到「继续生成」');
  await waitFor(page, `(window.__CTRL__.pending || []).length >= 2`, 8000);
  await page.eval(`(() => { const p = window.__CTRL__.pending[1]; if (p) p.fail('server', 'E2E 模拟续写失败'); return !!p; })()`);
  if (await waitFor(page, `(() => { const b = document.querySelector('.composer-send'); return b && (b.textContent || '').trim() === '发送'; })()`, 8000)) ok('稳定性：续写失败后回到可发送状态');
  else bad('稳定性：续写失败后未恢复');
  await sleep(300);
  const afterContinue = await page.eval(`(async () => {
    const rows = (await App.DB.byIndex('messages', 'sessionId', 'sess_1')).filter(function (m) { return m.role === 'assistant'; });
    const last = rows[rows.length - 1];
    return { content: String(last.content || ''), status: last.status, errorText: String(last.errorText || '') };
  })()`);
  if (beforeContinue.content && afterContinue.content === beforeContinue.content) ok('稳定性：续写失败保留原文（P1-9）');
  else bad('稳定性：续写失败后原文被清空/改变：' + JSON.stringify({ before: beforeContinue, after: afterContinue }));
  if (afterContinue.status === 'ok') ok('稳定性：续写失败后消息状态恢复为 ok（只清错误）');
  else bad('稳定性：续写失败后状态异常：' + afterContinue.status);
  await page.screenshot(path.join(SHOTS, '48-chat-batch2-stability.png'));

  console.log('');
  if (problems.length) {
    console.log('结果：' + problems.length + ' 个问题');
    problems.forEach((p, i) => console.log('  ' + (i + 1) + ') ' + p));
    process.exit(1);
  }
  console.log('结果：全部通过');
  process.exit(0);
})().catch((e) => { console.error('E2E 崩溃：', e && e.stack || e); process.exit(2); });
