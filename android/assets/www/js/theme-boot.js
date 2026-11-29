/* 首屏主题预置（从 index.html 内联脚本外置，满足 CSP script-src 'self'）
   避免打开时闪白/闪黑；正式值在 IndexedDB 中，此处只读快速缓存。ES5。 */
(function () {
  try {
    var t = localStorage.getItem('aichat.theme') || 'light';
    if (t === 'dark' || t === 'amoled' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
    }
  } catch (e) { /* 忽略：隐私模式/存储禁用时走默认 light */ }
})();
