// עזרים משותפים לבדיקות הדפדפן. ראו tests/run.sh
const fs = require('fs');
const mod = process.env.PLAYWRIGHT_MODULE || (fs.existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const { chromium } = require(mod);
const exe = process.env.CHROMIUM || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
module.exports = {
  chromium,
  exe: exe ? { executablePath: exe } : {},
  BASE: process.env.BASE || 'http://localhost:8766/',
  KEY: process.env.KEY || 'test-family-key-123456',
  pad: (n) => String(n).padStart(2, '0'),
  // סינון רעש שלא קשור לאפליקציה (גופן חיצוני, 401 מכוונים)
  noise: /fonts\.g|ERR_|Failed to load resource|401/,
};
