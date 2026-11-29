/* E2E: App.Saves 存档 / 读档 / 以存档开新对话（模块级 + 聊天页 UI）
 * 用法：node scripts/e2e-saves.js 9222 http://127.0.0.1:8321
 */
'use strict';
const path = require('path');
const { CdpPage } = require('./cdp.js');

const CDP_PORT = Number(process.argv[2] || 9222);
const APP_URL = (process.argv[3] || 'http://127.0.0.1:8321').replace(/\/$/, '');
const ORIGIN = new URL(APP_URL).origin;
const SHOTS = path.join(__dirname, '..', 'build', 'shots');
const fs = require('fs');
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });

let page;
let pass = 0, fail = 0;
const problems = [];
function ok(name, extra) { pass++; console.log('  ✓ ' + name + (extra ? '  → ' + extra : '')); }
function bad(name, extra) { fail++; problems.push(name + (extra ? ' → ' + extra : '')); console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitFor(expr, timeout = 10000, interval = 120) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeout) {
    try {
      const v = await page.eval(expr);
      last = v;
      if (v) return v;
    } catch (e) { last = String(e && e.message || e); }
    await sleep(interval);
  }
  return false;
}
async function evalJSON(expr) {
  const raw = await page.eval(`(async () => {
    try { return JSON.stringify(await (async () => (` + expr + `))()); }
    catch (e) { return JSON.stringify({ __error: String((e && e.message) || e) }); }
  })()`);
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

const SEED = `
(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await App.DB.clearAll(); localStorage.clear();
  await wait(120);
  const now = Date.now();
  await App.DB.put('providers', { id:'prov_guide', name:'示例引导 API', baseUrl:'https://api.example.com/v1', defaultModel:'gpt-4o-mini', role:'guide', isDefault:false, createdAt: now });
  await App.DB.put('providers', { id:'prov_chat', name:'我的聊天 API', baseUrl:'https://api.example.com/v1', defaultModel:'gpt-4o', role:'chat', isDefault:true, createdAt: now });
  await App.DB.put('characters', { id:'char_save', name:'林夏', type:'companion', gender:'female', personality:'开朗直率', habits:'爱聊吃的', background:'书店店员', worldviewId:'', firstMessage:'首选问候：今天也来啦？', alternateGreetings:['备选一：我带了你的爱吃的那家。'], systemPrompt:'', avatar:'', fieldOrigin:{}, createdAt: now, updatedAt: now });
  await App.DB.put('sessions', { id:'sess_save', title:'林夏', characterId:'char_save', personaId:'', presetId:'', model:'gpt-4o', providerId:'prov_chat', pinned:false, unread:0, isGenerating:false, greetingIndex:0, lastText:'', lastRole:'', lastAt: now, createdAt: now, updatedAt: now });
  await App.DB.bulkPut('messages', [
    { id:'m1', sessionId:'sess_save', role:'assistant', content:'首选问候：今天也来啦？', variantIndex:0, isActive:true, status:'ok', createdAt: now - 3000 },
    { id:'m2', sessionId:'sess_save', role:'user', content:'嗯，来看看书。', variantIndex:0, isActive:true, status:'ok', createdAt: now - 2000 },
    { id:'m3', sessionId:'sess_save', role:'assistant', content:'今天进了一批旧唱片，要不要看看？', variantIndex:0, isActive:true, status:'ok', createdAt: now - 1000 }
  ]);
  await App.DB.settings.set('onboarding_completed', true);
  await App.DB.settings.set('chat_provider_id', 'prov_chat');
  await App.DB.settings.set('guide_provider_id', 'prov_guide');
  await App.DB.settings.set('last_tab', 'chatList');
  return 'seeded';
})()
`;

(async () => {
  page = await CdpPage.connect(CDP_PORT);
  await page.init();
  page.on('console', () => {});
  console.log('\n[E2E] 存档 / 读档 / 新开对话');
  await page.navigate('about:blank', 200);
  try { await page.clearStorage(ORIGIN); } catch (e) {}
  await page.navigate(APP_URL + '/index.html?fresh=' + Date.now(), 2600);
  await page.eval(SEED);
  await page.navigate(APP_URL + '/index.html?seed=' + Date.now(), 3200);
  await waitFor(`!!(window.App && App.Saves && App.DB)`, 10000);

  /* 1. 模块级：存档 */
  const snap = await evalJSON(`(async () => {
    const s = await App.Saves.snapshot('sess_save', { name: '书店存档' });
    const list = await App.Saves.list({ sessionId: 'sess_save' });
    return { id: s.id, name: s.name, count: s.messages.length, listLen: list.length, characterId: s.characterId };
  })()`);
  if (snap && snap.id && snap.count === 3 && snap.listLen === 1) ok('存档快照包含 3 条消息并可列出', JSON.stringify(snap));
  else bad('存档失败', JSON.stringify(snap));
  const saveId = snap && snap.id;

  /* 2. 再发两条消息后读档 */
  await page.eval(`(async () => {
    const now = Date.now();
    await App.DB.bulkPut('messages', [
      { id:'m4', sessionId:'sess_save', role:'user', content:'这条应该被回档丢掉', variantIndex:0, isActive:true, status:'ok', createdAt: now },
      { id:'m5', sessionId:'sess_save', role:'assistant', content:'这条也会被回档丢掉', variantIndex:0, isActive:true, status:'ok', createdAt: now + 10 }
    ]);
    return 'added';
  })()`);
  const beforeRestore = await evalJSON(`App.DB.byIndex('messages','sessionId','sess_save').then(a => a.length)`);
  if (beforeRestore === 5) ok('读档前会话有 5 条消息');
  else bad('读档前消息数异常', String(beforeRestore));

  const restored = await evalJSON(`(async () => {
    const r = await App.Saves.restore('${saveId}');
    const msgs = await App.DB.byIndex('messages','sessionId','sess_save');
    msgs.sort((a,b)=>a.createdAt-b.createdAt);
    const ses = await App.DB.get('sessions','sess_save');
    return { count: msgs.length, contents: msgs.map(m=>m.content), unread: ses.unread, lastText: ses.lastText };
  })()`);
  if (restored && restored.count === 3 && restored.contents[1] === '嗯，来看看书。') ok('读档后消息回到 3 条且内容一致');
  else bad('读档后消息不一致', JSON.stringify(restored));
  if (restored && restored.unread === 0) ok('读档后未读数清零');
  else bad('读档后未读数未清零', String(restored && restored.unread));

  /* 3. 以存档开新对话 */
  const newSess = await evalJSON(`(async () => {
    const s = await App.Saves.newFromSave('${saveId}');
    const msgs = await App.DB.byIndex('messages','sessionId',s.id);
    return { id: s.id, characterId: s.characterId, count: msgs.length, same: s.id === 'sess_save' };
  })()`);
  if (newSess && newSess.id && newSess.id !== 'sess_save' && newSess.count === 3 && newSess.characterId === 'char_save') {
    ok('以存档开新对话：新会话 + 3 条消息', JSON.stringify(newSess));
  } else bad('以存档开新对话失败', JSON.stringify(newSess));

  /* 4. 重命名 + 删除 */
  const renamed = await evalJSON(`(async () => {
    await App.Saves.rename('${saveId}', '改过的名字');
    const s = await App.Saves.get('${saveId}');
    return s.name;
  })()`);
  if (renamed === '改过的名字') ok('存档可重命名');
  else bad('重命名失败', String(renamed));

  /* 5. 聊天页 UI：菜单入口可见（存档 / 存档点） */
  await page.eval(`App.Router.push('chat', { sessionId: 'sess_save' })`);
  await waitFor(`!!document.querySelector('.msg-list .msg')`, 8000);
  const menuOk = await evalJSON(`(async () => {
    const btn = document.querySelector('.nav-action');
    if (!btn) return { ok:false, reason:'no .nav-action' };
    btn.click();
    await new Promise(r=>setTimeout(r, 400));
    const texts = Array.from(document.querySelectorAll('.sheet-item')).map(e => (e.textContent||'').trim());
    const all = texts.join(' | ');
    const hasSave = all.indexOf('存档') >= 0;
    const hasPoints = all.indexOf('存档点') >= 0;
    return { ok: hasSave && hasPoints, texts };
  })()`).catch(e => ({ ok: false, reason: String(e && e.message || e) }));
  if (menuOk && menuOk.ok) ok('会话菜单含「存档」与「存档点」');
  else bad('会话菜单缺少存档入口', JSON.stringify(menuOk));

  /* ==================================================================
   * 6. 群聊存档：发言人保留 / 群聊开新对话 / 8 人上限（P1-11/12/13）
   * ================================================================== */
  console.log('\n[6] 群聊存档 / 群聊开新对话 / 8 人上限');
  await page.eval(`(async () => {
    const now = Date.now();
    const names = ['苏晚','阿澈','小满','青禾','老宋','阿岚','小北','叶知','阿武'];
    for (let i = 0; i < names.length; i++) {
      const id = 'gchar_' + String.fromCharCode(97 + i); // gchar_a..gchar_i
      await App.DB.put('characters', { id, name: names[i], type: i % 2 ? 'assistant' : 'companion', gender:'female', personality:'性格' + i, habits:'', background:'', worldviewId:'', firstMessage:'', alternateGreetings:[], systemPrompt:'', avatar:'', fieldOrigin:{}, createdAt: now, updatedAt: now });
    }
    const ids3 = ['gchar_a','gchar_b','gchar_c'];
    await App.DB.put('groups', { id:'grp_save', name:'周末闲聊群', characterIds: ids3.slice(), avatar:'', createdAt: now, updatedAt: now });
    await App.DB.put('sessions', { id:'gsess_save', kind:'group', title:'周末闲聊群', characterId:'', characterIds: ids3.slice(), groupId:'grp_save', personaId:'', presetId:'', model:'gpt-4o', providerId:'prov_chat', pinned:false, unread:0, isGenerating:false, greetingIndex:-1, scene:'', lorebookIds:['lb_keep'], lastText:'', lastRole:'', lastAt: now, createdAt: now, updatedAt: now });
    await App.DB.bulkPut('messages', [
      { id:'gm1', sessionId:'gsess_save', role:'assistant', content:'苏晚：晚上好呀。', speakerName:'苏晚', characterId:'gchar_a', variantIndex:0, isActive:true, status:'ok', createdAt: now - 3000 },
      { id:'gm2', sessionId:'gsess_save', role:'user', content:'我刚到家。', variantIndex:0, isActive:true, status:'ok', createdAt: now - 2000 },
      { id:'gm3', sessionId:'gsess_save', role:'assistant', content:'阿澈：欢迎回来。', speakerName:'阿澈', characterId:'gchar_b', variantIndex:0, isActive:true, status:'ok', createdAt: now - 1000 }
    ]);
    await App.DB.put('lorebooks', { id:'lb_keep', name:'群设定', entries:[], createdAt: now, updatedAt: now });
    const ids8 = names.slice(0,8).map((_,i) => 'gchar_' + String.fromCharCode(97 + i));
    await App.DB.put('groups', { id:'grp_g8', name:'八人群', characterIds: ids8.slice(), avatar:'', createdAt: now, updatedAt: now });
    await App.DB.put('sessions', { id:'sess_g8', kind:'group', title:'八人群', characterId:'', characterIds: ids8.slice(), groupId:'grp_g8', personaId:'', presetId:'', model:'gpt-4o', providerId:'prov_chat', pinned:false, unread:0, isGenerating:false, greetingIndex:-1, scene:'', lorebookIds:[], lastText:'', lastRole:'', lastAt: now, createdAt: now, updatedAt: now });
    const ids7 = ids8.slice(0,7);
    await App.DB.put('groups', { id:'grp_g7', name:'七人群', characterIds: ids7.slice(), avatar:'', createdAt: now, updatedAt: now });
    await App.DB.put('sessions', { id:'sess_g7', kind:'group', title:'七人群', characterId:'', characterIds: ids7.slice(), groupId:'grp_g7', personaId:'', presetId:'', model:'gpt-4o', providerId:'prov_chat', pinned:false, unread:0, isGenerating:false, greetingIndex:-1, scene:'', lorebookIds:[], lastText:'', lastRole:'', lastAt: now, createdAt: now, updatedAt: now });
    return 'seeded-group';
  })()`);

  /* 6.1 群聊存档保留 kind / 成员 / 发言人（P1-11） */
  const gSnap = await evalJSON(`(async () => {
    const s = await App.Saves.snapshot('gsess_save', { name: '群聊存档' });
    const list = await App.Saves.list({ sessionId: 'gsess_save' });
    return { id:s.id, kind:s.kind, characterId:s.characterId, ids:s.characterIds, groupId:s.groupId, lb:s.lorebookIds, listLen:list.length,
             spk:s.messages.map(m=>m.speakerName||''), cids:s.messages.map(m=>m.characterId||'') };
  })()`);
  const gSaveId = gSnap && gSnap.id;
  const gSnapOk = gSnap && gSnap.kind === 'group' && gSnap.characterId === '' &&
    Array.isArray(gSnap.ids) && gSnap.ids.length === 3 && gSnap.groupId === 'grp_save' &&
    Array.isArray(gSnap.lb) && gSnap.lb.indexOf('lb_keep') >= 0 && gSnap.listLen === 1 &&
    gSnap.spk[0] === '苏晚' && gSnap.spk[2] === '阿澈' && gSnap.cids[0] === 'gchar_a';
  if (gSnapOk) ok('群聊存档保存 kind/成员/发言人（P1-11）', JSON.stringify(gSnap));
  else bad('群聊存档字段不完整', JSON.stringify(gSnap));

  /* 6.2 旧群聊存档（无 kind / 无发言人字段）读档时按成员名单兜底（P1-11） */
  const legacy = await evalJSON(`(async () => {
    const s = await App.Saves.get('${gSaveId}');
    const old = JSON.parse(JSON.stringify(s));
    old.id = 'save_legacy_group';
    delete old.kind; delete old.characterIds; delete old.groupId; delete old.lorebookIds;
    old.messages = old.messages.map(m => { const c = JSON.parse(JSON.stringify(m)); delete c.characterId; delete c.speakerName; return c; });
    await App.DB.put('saves', old);
    const r = await App.Saves.restore('save_legacy_group');
    const msgs = await App.DB.byIndex('messages','sessionId','gsess_save');
    msgs.sort((a,b)=>a.createdAt-b.createdAt);
    return { count: r.count, spk: msgs.map(m=>m.speakerName||''), cids: msgs.map(m=>m.characterId||'') };
  })()`);
  if (legacy && legacy.count === 3 && legacy.spk[0] === '苏晚' && legacy.spk[2] === '阿澈') ok('旧存档读档按正文补回发言人', JSON.stringify(legacy));
  else bad('旧存档发言人兜底失败', JSON.stringify(legacy));

  /* 6.3 以群聊存档开新对话（P1-12，含无 kind 的旧存档兜底） */
  const gNew = await evalJSON(`(async () => {
    const s = await App.Saves.newFromSave('${gSaveId}');
    const msgs = await App.DB.byIndex('messages','sessionId',s.id);
    msgs.sort((a,b)=>a.createdAt-b.createdAt);
    const s2 = await App.Saves.newFromSave('save_legacy_group');
    const msgs2 = await App.DB.byIndex('messages','sessionId',s2.id);
    return { id:s.id, kind:s.kind, cid:s.characterId, ids:s.characterIds, gid:s.groupId, lb:s.lorebookIds, count:msgs.length, spk:msgs.map(m=>m.speakerName||''),
             legacyKind:s2.kind, legacyIds:s2.characterIds, legacyCount:msgs2.length };
  })()`);
  const gNewOk = gNew && gNew.kind === 'group' && gNew.cid === '' &&
    Array.isArray(gNew.ids) && gNew.ids.length === 3 && gNew.gid === 'grp_save' && Array.isArray(gNew.lb) &&
    gNew.count === 3 && gNew.spk[0] === '苏晚' &&
    gNew.legacyKind === 'group' && gNew.legacyIds && gNew.legacyIds.length === 3 && gNew.legacyCount === 3;
  if (gNewOk) ok('以群聊存档开新对话（旧存档按源会话兜底）', JSON.stringify(gNew));
  else bad('群聊存档开新对话失败', JSON.stringify(gNew));

  /* 6.4 模块级 8 人上限（P1-13）：create 与 addMembers 双层校验 */
  const limit = await evalJSON(`(async () => {
    const G = App.Group;
    const ids9 = ['gchar_a','gchar_b','gchar_c','gchar_d','gchar_e','gchar_f','gchar_g','gchar_h','gchar_i'];
    let err9 = '', errAdd = '';
    try { await G.create({ name:'超限群', characterIds: ids9 }); } catch (e) { err9 = String((e && e.message) || e); }
    const g8 = await G.create({ name:'恰好八人', characterIds: ids9.slice(0,8) });
    try { await G.addMembers(g8.session, ['gchar_i']); } catch (e) { errAdd = String((e && e.message) || e); }
    return { limit: G.MAX_MEMBERS, err9: err9, errAdd: errAdd };
  })()`);
  if (limit && limit.limit === 8 && limit.err9.indexOf('8') >= 0 && limit.errAdd.indexOf('8') >= 0) ok('create/addMembers 双层 8 人上限', JSON.stringify(limit));
  else bad('8 人上限模块校验失败', JSON.stringify(limit));

  /* 6.5 新建群聊页：选满 8 人后其余角色置灰、再点不增加（P1-13 UI） */
  await page.eval(`App.Router.push('groupCreate')`);
  await waitFor(`!!document.querySelector('.group-create-page .group-member-item')`, 8000);
  const createUi = await evalJSON(`(async () => {
    const rows = Array.prototype.slice.call(document.querySelectorAll('.group-create-page .group-member-item'));
    for (let i = 0; i < 8 && i < rows.length; i++) rows[i].click();
    await new Promise(r=>setTimeout(r, 150));
    const countA = (document.querySelector('.group-count') || {}).textContent || '';
    const disabled = document.querySelectorAll('.group-create-page .group-member-item.disabled').length;
    const dis = document.querySelector('.group-create-page .group-member-item.disabled');
    if (dis) dis.click();
    await new Promise(r=>setTimeout(r, 150));
    const countB = (document.querySelector('.group-count') || {}).textContent || '';
    return { countA: countA, countB: countB, disabled: disabled, rows: rows.length };
  })()`);
  if (createUi && createUi.disabled >= 1 && createUi.countA.indexOf('已达上限 8 人') >= 0 && createUi.countA.indexOf('已选 8 人') >= 0 && createUi.countB.indexOf('已选 8 人') >= 0) {
    ok('新建群聊页 8 人上限禁用态与提示', JSON.stringify(createUi));
  } else bad('新建群聊页 8 人上限 UI 未生效', JSON.stringify(createUi));

  /* 6.6 群管理页：已满 8 人时点「添加成员」给提示且不再打开选择器（P1-13 UI） */
  await page.eval(`App.Router.push('groupManage', { sessionId: 'sess_g8' })`);
  await waitFor(`!!document.querySelector('.group-manage-page .group-add-btn')`, 8000);
  const manageUi = await evalJSON(`(async () => {
    const add = document.querySelector('.group-manage-page .group-add-btn');
    add.click();
    await new Promise(r=>setTimeout(r, 400));
    const pickers = document.querySelectorAll('.group-picker-item').length;
    const txt = (document.body.innerText || '');
    const tips = txt.indexOf('已达上限') >= 0 || txt.indexOf('最多') >= 0;
    return { pickers: pickers, tips: tips };
  })()`);
  if (manageUi && manageUi.pickers === 0 && manageUi.tips) ok('群管理页 8 人上限提示且不打开选择器', JSON.stringify(manageUi));
  else bad('群管理页 8 人上限未生效', JSON.stringify(manageUi));

  /* 6.7 群管理页选择器：剩余名额选满后未选角色置灰、再选不增加（P1-13 UI） */
  await page.eval(`App.Router.push('groupManage', { sessionId: 'sess_g7' })`);
  await waitFor(`!!document.querySelector('.group-manage-page .group-add-btn')`, 8000);
  const pickerUi = await evalJSON(`(async () => {
    const add = document.querySelector('.group-manage-page .group-add-btn');
    add.click();
    await new Promise(r=>setTimeout(r, 500));
    const rows = Array.prototype.slice.call(document.querySelectorAll('.group-picker-item'));
    if (!rows.length) return { error: 'no picker rows' };
    rows[0].click();
    await new Promise(r=>setTimeout(r, 200));
    const hint1 = (document.querySelector('.group-picker-hint') || {}).textContent || '';
    const disabled = document.querySelectorAll('.group-picker-item.disabled').length;
    const dis = document.querySelector('.group-picker-item.disabled');
    if (dis) dis.click();
    await new Promise(r=>setTimeout(r, 200));
    const hint2 = (document.querySelector('.group-picker-hint') || {}).textContent || '';
    const selected = document.querySelectorAll('.group-picker-item.selected').length;
    App.UI.closeTopOverlay && App.UI.closeTopOverlay();
    return { hint1: hint1, hint2: hint2, disabled: disabled, selected: selected, rows: rows.length };
  })()`);
  if (pickerUi && pickerUi.disabled >= 1 && pickerUi.hint1.indexOf('已达上限') >= 0 && pickerUi.selected === 1) {
    ok('群管理页选择器剩余名额达上限置灰与提示', JSON.stringify(pickerUi));
  } else bad('群管理页选择器 8 人上限 UI 未生效', JSON.stringify(pickerUi));
  await page.eval(`App.Router.push('chatList')`);
  await sleep(300);

  await page.screenshot(path.join(SHOTS, '99-saves-menu.png'));
  await page.eval(`App.UI.closeTopOverlay && App.UI.closeTopOverlay()`);

  console.log('\n========== 存档 E2E 结果 ==========');
  console.log('通过 ' + pass + ' / ' + (pass + fail));
  if (problems.length) { console.log('问题：'); problems.forEach(p => console.log(' - ' + p)); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('\n[E2E] 崩溃：', e && e.stack || e); process.exit(2); });

