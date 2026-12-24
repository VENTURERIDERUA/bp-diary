const fs = require('node:fs'), path = require('node:path');
const dir = path.resolve(__dirname, '../app/assets/i18n');
global.I18N = {};
for (const f of fs.readdirSync(dir)) if (f !== 'index.js') (0, eval)(fs.readFileSync(path.join(dir, f), 'utf8'));
module.exports = global.I18N;
