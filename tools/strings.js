/* Writes app/res/values-xx/strings.xml from the same texts that the page uses. Run after changing app/assets/i18n. */
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '../app/assets/i18n'), res = path.join(__dirname, '../app/res');
global.I18N = {};
for (const f of fs.readdirSync(dir)) if (f !== 'index.js') (0, eval)(fs.readFileSync(path.join(dir, f), 'utf8'));
const x = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/(['"\\])/g, '\\$1');
for (const l of Object.keys(I18N)) {
  /* Android still names the Indonesian folder "in". */
  const d = path.join(res, l === 'en' ? 'values' : 'values-' + (l === 'id' ? 'in' : l));
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'strings.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">${x(I18N[l].app)}</string>\n    <string name="webview">${x(I18N[l].webview)}</string>\n</resources>\n`);
}
