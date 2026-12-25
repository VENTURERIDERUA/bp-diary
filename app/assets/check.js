/* Written for the oldest engines: if app.js could not start, explain what to update. */
(function () {
  if (window.App && window.CSS && CSS.supports && CSS.supports('display', 'grid') && window.HTMLDialogElement) return;
  var l = String(navigator.language || 'en').toLowerCase().split('-')[0], t = I18N[l === 'in' ? 'id' : l] || I18N.en;
  document.body.innerHTML = '<p style="font:20px/1.5 sans-serif;padding:32px;margin:0" dir="auto"></p>';
  document.body.firstChild.textContent = t.webview;
})();
