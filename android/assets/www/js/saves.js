/* ============================================================================
 * App.Saves —— 会话存档 / 读档 / 以存档开新对话
 * ----------------------------------------------------------------------------
 * 数据表：saves（IndexedDB v3，由 db.js 建表）
 *   { id, name, note, sessionId, characterId, title,
 *     providerId, model, presetId, personaId, greetingIndex,
 *     kind, characterIds, groupId, lorebookIds,
 *     messages: [...], createdAt }
 *
 * 设计要点：
 * - 存档是「消息快照」，不引用原消息 id；读档 / 开新对话时消息会分配新 id。
 * - 存档不保存 API Key（Key 本来就不在 DB 里）。
 * - 读档只覆盖当前会话的消息与关键配置，不动 characterId。
 * - 消息快照保留 characterId / speakerName（群聊发言人，P1-11）；kind/characterIds/groupId
 *   用于「以存档开新对话」还原群聊（P1-12）。
 * ========================================================================== */
(function (global) {
  'use strict';

  var App = global.App = global.App || {};
  var U = App.Util;
  var D = App.DB;

  var MAX_SAVES_PER_SESSION = 60;
  var MAX_SAVES_TOTAL = 300;

  function now() { return (U && U.now) ? U.now() : Date.now(); }

  function cloneMessage(m) {
    var out = {
      sessionId: m.sessionId,
      role: m.role || 'assistant',
      content: m.content || '',
      variantIndex: m.variantIndex || 0,
      isActive: m.isActive !== false,
      status: m.status || 'ok',
      errorText: m.errorText || '',
      tokensIn: m.tokensIn || 0,
      tokensOut: m.tokensOut || 0,
      createdAt: m.createdAt || now()
    };
    // P1-11（V14-01）：群聊消息的发言人字段随快照一起存档，读档后不再退化为「角色」
    if (m.characterId) out.characterId = m.characterId;
    if (m.speakerName) out.speakerName = m.speakerName;
    if (m.attachments && m.attachments.length) out.attachments = JSON.parse(JSON.stringify(m.attachments));
    if (m.variants && m.variants.length) out.variants = JSON.parse(JSON.stringify(m.variants));
    if (m.model) out.model = m.model;
    if (m.usage) out.usage = JSON.parse(JSON.stringify(m.usage));
    return out;
  }

  function freshMessages(sessionId, list) {
    return (list || []).map(function (m) {
      var copy = cloneMessage(m);
      copy.id = U.uid('msg');
      copy.sessionId = sessionId;
      return copy;
    });
  }

  function uniqIds(list) {
    var out = [];
    var seen = {};
    (Array.isArray(list) ? list : []).forEach(function (v) {
      var id = String(v || '').trim();
      if (!id || seen[id]) return;
      seen[id] = true;
      out.push(id);
    });
    return out;
  }

  // P1-11（V14-01）：老存档没有 characterId/speakerName 字段。群聊时按成员名单 + 正文
  // 「名字：」前缀尽量还原发言人；还原不了就保持原样（界面回退显示「角色」，不伪造发言人）。
  function fillLegacySpeakers(messages, members) {
    if (!Array.isArray(messages) || !messages.length) return;
    var list = Array.isArray(members) ? members : [];
    if (!list.length) return;
    var byName = {};
    list.forEach(function (m) {
      if (!m || !m.id || !m.name) return;
      byName[String(m.name).replace(/\s+/g, '').trim()] = m;
    });
    messages.forEach(function (msg) {
      if (!msg || msg.role !== 'assistant') return;
      if (msg.characterId && msg.speakerName) return;
      var text = String(msg.content || '');
      var at = text.indexOf('：');
      if (at < 0) at = text.indexOf(':');
      if (at <= 0 || at > 20) return;
      var name = text.slice(0, at).replace(/\s+/g, '').trim();
      var hit = byName[name];
      if (!hit) return;
      if (!msg.characterId) msg.characterId = hit.id;
      if (!msg.speakerName) msg.speakerName = hit.name;
      var rest = text.slice(at + 1).replace(/^\s+/, '');
      if (rest) msg.content = rest;
    });
  }

  // 读档时给旧存档兜底：用当前会话的群成员名单还原发言人
  function legacySpeakersAsync(messages, session) {
    if (!Array.isArray(messages) || !messages.length) return Promise.resolve();
    var G = App.Group;
    if (!G || typeof G.membersOf !== 'function' || !session) return Promise.resolve();
    return Promise.resolve(G.membersOf(session)).then(function (members) {
      fillLegacySpeakers(messages, members);
      return null;
    }).catch(function () { return null; });
  }

  function lastActive(list) {
    var arr = (list || []).filter(function (m) { return m.isActive !== false && m.status !== 'error'; });
    return arr.length ? arr[arr.length - 1] : null;
  }

  function previewOf(msg) {
    if (!msg) return '';
    if (App.ChatKit && typeof App.ChatKit.previewMessage === 'function') {
      try { return App.ChatKit.previewMessage(msg, 60) || ''; } catch (e) { /* ignore */ }
    }
    var text = String(msg.content || '').replace(/\s+/g, ' ').trim();
    if (msg.attachments && msg.attachments.length) {
      var names = msg.attachments.map(function (a) { return a && a.kind === 'file' ? '［文件］' + (a.name || '') : '［图片］'; });
      text = (text ? text + ' ' : '') + names.join(' ');
    }
    return text.slice(0, 60);
  }

  var S = {};

  /* 给会话打一个存档 */
  S.snapshot = function (sessionId, opts) {
    opts = opts || {};
    if (!sessionId) return Promise.reject(new Error('缺少会话'));
    return Promise.all([D.get('sessions', sessionId), D.byIndex('messages', 'sessionId', sessionId)])
      .then(function (arr) {
        var session = arr[0];
        var messages = (arr[1] || []).slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
        if (!session) throw new Error('会话不存在');
        if (!messages.length && !opts.allowEmpty) throw new Error('这个会话还没有消息，暂时不能存档');
        if (messages.length > 800) messages = messages.slice(-800);
        var name = String(opts.name || '').trim() || defaultName(session);
        var last = lastActive(messages);
        // V14-11（数据-19）：存档数量上限真正生效（此前常量定义了但从未校验）
        return Promise.all([
          D.byIndex('saves', 'sessionId', session.id),
          D.count('saves')
        ]).then(function (cnts) {
          var inSession = (cnts[0] || []).length;
          var totalCount = Number(cnts[1]) || 0;
          if (inSession >= MAX_SAVES_PER_SESSION) {
            throw new Error('这个会话最多保存 ' + MAX_SAVES_PER_SESSION + ' 个存档，请先删除一些旧存档');
          }
          if (totalCount >= MAX_SAVES_TOTAL) {
            throw new Error('本机存档总数最多 ' + MAX_SAVES_TOTAL + ' 个，请先删除一些旧存档');
          }
          return D.put('saves', {
            id: U.uid('save'),
            name: name.slice(0, 40),
            note: String(opts.note || '').slice(0, 200),
            sessionId: session.id,
            characterId: session.characterId || '',
            // P1-12（V14-02）：记住会话类型与群成员，供「以存档开新对话」还原群聊
            kind: session.kind || (session.groupId ? 'group' : ''),
            characterIds: Array.isArray(session.characterIds) ? session.characterIds.slice() : [],
            groupId: session.groupId || '',
            lorebookIds: Array.isArray(session.lorebookIds) ? session.lorebookIds.slice() : [],
            title: session.title || '',
            providerId: session.providerId || '',
            model: session.model || '',
            presetId: session.presetId || '',
            personaId: session.personaId || '',
            greetingIndex: typeof session.greetingIndex === 'number' ? session.greetingIndex : 0,
            messages: messages.map(cloneMessage),
            createdAt: now()
          }).then(function (rec) {
            return rec;
          });
        });
      });
  };

  function defaultName(session) {
    var d = new Date();
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    return (session.title || '会话') + ' · ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  S.list = function (opts) {
    opts = opts || {};
    var p;
    if (opts.sessionId) p = D.byIndex('saves', 'sessionId', opts.sessionId);
    else if (opts.characterId) p = D.byIndex('saves', 'characterId', opts.characterId);
    else p = D.all('saves');
    return Promise.resolve(p).then(function (list) {
      return (list || []).slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    });
  };

  S.get = function (id) { return D.get('saves', id); };

  S.remove = function (id) { return D.del('saves', id); };

  S.rename = function (id, name) {
    return D.get('saves', id).then(function (rec) {
      if (!rec) throw new Error('存档不存在');
      rec.name = String(name || '').trim().slice(0, 40) || rec.name;
      return D.put('saves', rec);
    });
  };

  /* 读档：覆盖当前会话的消息与配置（单事务，P1-5） */
  S.restore = function (saveId) {
    return S.get(saveId).then(function (save) {
      if (!save) throw new Error('存档不存在');
      return D.get('sessions', save.sessionId).then(function (session) {
        if (!session) throw new Error('原会话已被删除，无法读档');
        var restored = freshMessages(save.sessionId, save.messages);
        var isGroup = save.kind === 'group' || session.kind === 'group' || !!session.groupId;
        // P1-11（V14-01）：旧存档没有发言人字段，群聊读档时按成员名单兜底还原
        return legacySpeakersAsync(restored, isGroup ? session : null).then(function () {
          var last = lastActive(restored);
          session.providerId = save.providerId || session.providerId;
          session.model = save.model || session.model;
          session.presetId = save.presetId || session.presetId;
          session.personaId = save.personaId || session.personaId;
          session.greetingIndex = save.greetingIndex;
          session.unread = 0;
          session.isGenerating = false;
          session.lastText = previewOf(last);
          session.lastRole = last ? last.role : '';
          session.lastAt = last ? last.createdAt : now();
          session.updatedAt = now();
          return D.byIndex('messages', 'sessionId', save.sessionId).then(function (rows) {
            var oldIds = (rows || []).map(function (m) { return m.id; });
            // 删除旧消息 + 写入存档消息 + 更新会话放在同一个事务里：
            // 任一步失败 IndexedDB 都会整体回滚，不会出现「旧消息删了、新消息没写进去」。
            return D.writeTx(['messages', 'sessions'], function (tx) {
              var mos = tx.store('messages');
              oldIds.forEach(function (id) { if (id) mos.delete(id); });
              restored.forEach(function (m) { mos.put(m); });
              tx.store('sessions').put(session);
            }).then(function () {
              return { session: session, count: restored.length, save: save };
            });
          });
        });
      });
    });
  };

  /* 以某个存档为起点，开一个新对话 */
  S.newFromSave = function (saveId) {
    return S.get(saveId).then(function (save) {
      if (!save) throw new Error('存档不存在');
      // P1-12（V14-02）：旧存档没有 kind 字段，回退到原会话判断是不是群聊
      return D.get('sessions', save.sessionId).then(function (source) {
        var isGroup = save.kind === 'group' || !!(source && (source.kind === 'group' || source.groupId));
        return isGroup ? newGroupChatFromSave(save, source) : newSingleChatFromSave(save);
      });
    });
  };

  function newSingleChatFromSave(save) {
    return D.get('characters', save.characterId).then(function (character) {
      if (!character) throw new Error('角色已被删除，无法开新对话');
      var ts = now();
      var session = {
        id: U.uid('sess'),
        title: character.name || save.title || '新会话',
        characterId: save.characterId,
        personaId: save.personaId || '',
        presetId: save.presetId || '',
        model: save.model || '',
        providerId: save.providerId || '',
        pinned: false,
        unread: 0,
        isGenerating: false,
        greetingIndex: save.greetingIndex,
        lastText: '',
        lastRole: '',
        lastAt: ts,
        createdAt: ts,
        updatedAt: ts
      };
      var msgs = freshMessages(session.id, save.messages);
      return D.put('sessions', session).then(function (saved) {
        if (!msgs.length) return saved;
        return D.bulkPut('messages', msgs).then(function () {
          var last = lastActive(msgs);
          saved.lastText = previewOf(last);
          saved.lastRole = last ? last.role : '';
          saved.lastAt = last ? last.createdAt : ts;
          saved.updatedAt = ts;
          return D.put('sessions', saved);
        });
      });
    });
  }

  /* P1-12（V14-02）：群聊存档「以此开新对话」——还原 kind/characterIds/groupId/lorebookIds，允许 characterId 为空 */
  function newGroupChatFromSave(save, source) {
    var ids = uniqIds(save.characterIds);
    var groupP = save.groupId ? Promise.resolve(D.get('groups', save.groupId)).catch(function () { return null; }) : Promise.resolve(null);
    return groupP.then(function (savedGroup) {
      if (!ids.length && savedGroup && Array.isArray(savedGroup.characterIds)) ids = uniqIds(savedGroup.characterIds);
      if (!ids.length && source) ids = uniqIds(source.characterIds);
      if (!ids.length) throw new Error('群聊存档缺少成员信息，无法开新对话');
      return Promise.all(ids.map(function (id) { return D.get('characters', id); })).then(function (chars) {
        var members = [];
        (chars || []).forEach(function (c) { if (c && c.id) members.push(c); });
        if (members.length < 2) throw new Error('群成员角色不足 2 位（可能已被删除），无法开新对话');
        var memberIds = members.map(function (c) { return c.id; });
        var ts = now();
        var title = String(save.title || (savedGroup && savedGroup.name) || (source && source.title) || '群聊').trim() || '群聊';
        var group = savedGroup;
        var groupReady;
        if (!group || !group.id) {
          // 原群记录被删了就补一个，保证群聊页与群管理页仍能读到群名/成员
          group = {
            id: U.uid('grp'),
            name: title,
            characterIds: memberIds.slice(),
            avatar: '',
            createdAt: ts,
            updatedAt: ts
          };
          groupReady = Promise.resolve(D.put('groups', group));
        } else {
          groupReady = Promise.resolve(group);
        }
        return groupReady.then(function (savedGroupRec) {
          var g = savedGroupRec && savedGroupRec.id ? savedGroupRec : group;
          var session = {
            id: U.uid('sess'),
            kind: 'group',
            title: title,
            characterId: '',
            characterIds: memberIds.slice(),
            groupId: g.id,
            personaId: save.personaId || '',
            presetId: save.presetId || '',
            model: save.model || '',
            providerId: save.providerId || '',
            pinned: false,
            unread: 0,
            isGenerating: false,
            greetingIndex: -1,
            scene: '',
            lorebookIds: Array.isArray(save.lorebookIds) ? save.lorebookIds.slice() : [],
            lastText: '',
            lastRole: '',
            lastAt: ts,
            createdAt: ts,
            updatedAt: ts
          };
          var msgs = freshMessages(session.id, save.messages);
          fillLegacySpeakers(msgs, members);
          var last = lastActive(msgs);
          session.lastText = previewOf(last);
          session.lastRole = last ? last.role : '';
          session.lastAt = last ? last.createdAt : ts;
          return D.writeTx(['sessions', 'messages'], function (tx) {
            tx.store('sessions').put(session);
            var mos = tx.store('messages');
            msgs.forEach(function (m) { mos.put(m); });
          }).then(function () {
            return session;
          });
        });
      });
    });
  }

  /* 存档占用统计（用于限制与 UI 提示） */
  S.count = function (opts) {
    return S.list(opts || {}).then(function (list) { return list.length; });
  };

  S.MAX_SAVES_PER_SESSION = MAX_SAVES_PER_SESSION;
  S.MAX_SAVES_TOTAL = MAX_SAVES_TOTAL;

  App.Saves = S;
})(window);
