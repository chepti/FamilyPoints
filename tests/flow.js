// הזרימה הכללית: הרשמה, סימון משימה בלחיצה אחת, ביטול, עבודה משותפת, קוד הורים, אישור, וסנכרון בין שני מכשירים
const { chromium, exe, BASE, KEY, noise } = require('./lib');
const assert = require('assert');
(async () => {
  const b = await chromium.launch(exe);
  const errs = [];
  const mk = async () => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !noise.test(m.text())) errs.push(m.text()); });
    return { c, p };
  };
  const tab = (p, t) => p.locator('.tab', { hasText: t });
  const task = (p, t) => p.locator('.task', { hasText: t });
  const A = await mk(); const p = A.p;

  // --- הרשמה (שרת הסנכרון קיים: עובדים מקומית עד שמתחברים) ---
  await p.goto(BASE); await p.waitForSelector('input[type=password]');
  await p.getByText('בלי סנכרון').click();
  const ins = p.locator('.ob-row input');
  for (const [i, n] of [[2, 'נועם'], [3, 'מיכל'], [4, 'יובל']]) await ins.nth(i).fill(n);
  assert.equal(await p.locator('.avatar-btn').nth(2).innerText(), 'נ', 'letter avatar follows the name');
  await p.getByText('מתחילים').click(); await p.waitForSelector('.board');
  assert.equal(await p.locator('.board .row').count(), 5);

  // --- בלי דמות: שואלים פעם אחת. עם דמות: לחיצה אחת, בלי חלון, עם ביטול ---
  await tab(p, 'משימות').click(); await p.waitForSelector('.task');
  await task(p, 'הוצאת הזבל').getByRole('button', { name: 'סיימתי' }).click();
  await p.locator('.pick', { hasText: 'נועם' }).click();
  await p.waitForSelector('.toast');
  assert.match(await p.locator('.toast').first().innerText(), /לאישור/);
  assert.match(await p.locator('.me-btn').innerText(), /נועם/, 'remembered');
  await task(p, 'שאיבת אבק').getByRole('button', { name: 'סיימתי' }).click();
  await p.waitForSelector('.toast >> text=לאישור');
  assert.equal(await p.locator('.overlay').count(), 0, 'no dialog once a person is chosen');
  await p.locator('.toast-act').last().click();
  await p.waitForSelector('.task:has-text("שאיבת אבק")');
  console.log('PASS one-tap completion + undo');

  // --- עבודה משותפת: הניקוד מתחלק ---
  await task(p, 'ניקוי המקרר').getByRole('button', { name: 'ביחד' }).click();
  await p.locator('.pick', { hasText: 'מיכל' }).click(); await p.locator('.pick', { hasText: 'יובל' }).click();
  assert.match(await p.locator('.sheet-note').first().innerText(), /3 עובדים יחד, 6\.7 נקודות/);
  await p.getByRole('button', { name: 'סיימנו' }).click();
  await p.waitForSelector('.toast >> text=לאישור');
  console.log('PASS team split 20/3 = 6.7');

  // --- מצב הורה סגור: חייבים להגדיר קוד, ואז מאשרים ---
  await tab(p, 'הורים').click(); await p.waitForSelector('.gate');
  assert.equal(await p.locator('.tabs').count(), 0, 'parents area is closed until a code is set');
  const [c1, c2] = await p.locator('.pin-form input[type=password]').all();
  await c1.fill('4321'); await c2.fill('4321'); await p.getByRole('button', { name: /שמירת קוד/ }).click();
  await p.waitForSelector('.list-row');
  await p.getByRole('button', { name: 'אשר הכל' }).click();
  await tab(p, 'בית').click(); await p.waitForSelector('.board');
  assert.match(await p.locator('.row', { hasText: 'מיכל' }).innerText(), /6\.7/);
  await p.locator('.row', { hasText: 'נועם' }).click(); await p.waitForSelector('.profile');
  console.log('PASS parent code required, approve all, points on the board and personal page');

  // --- סנכרון: מכשיר ב' מצטרף, הקוד מסונכרן, אישור, אופליין ומחיקה ---
  await p.evaluate((k) => Sync.connect(k, async () => true), KEY);
  await p.waitForFunction(() => Sync.status === 'ok' && !Store.hasDirty());
  const B = await mk(); const q = B.p;
  await q.goto(BASE); await q.waitForSelector('input[type=password]');
  await q.evaluate((k) => Sync.connect(k, async () => true), KEY);
  await q.waitForSelector('.board');
  assert.equal(await q.locator('.board .row').count(), 5, 'device B sees the family');
  assert.equal(await q.evaluate(() => Store.state.settings.pin), '4321', 'parent code synced');
  await tab(q, 'משימות').click();
  await q.locator('.me-btn').click(); await q.locator('.pick', { hasText: 'יובל' }).click();
  await task(q, 'הוצאת הזבל').getByRole('button', { name: 'סיימתי' }).count();       // כבר נעשתה אצל נועם
  await task(q, 'ניקוי חלונות').getByRole('button', { name: 'סיימתי' }).click();
  await tab(p, 'הורים').click();
  await p.waitForSelector('.gate input[type=password]');                                  // יצאנו מאזור ההורים: ננעל
  await p.locator('.gate input[type=password]').fill('4321'); await p.getByRole('button', { name: 'כניסה' }).click();
  await p.waitForFunction(() => document.body.innerText.includes('ניקוי חלונות'), null, { timeout: 25000 });
  await p.getByRole('button', { name: 'אשר', exact: true }).first().click();
  await q.waitForFunction(() => Store.state.completions.some((c) => c.title === 'ניקוי חלונות' && c.status === 'approved'), null, { timeout: 25000 });
  await A.c.setOffline(true);
  await tab(p, 'משימות').click();
  await task(p, 'סידור החדר').getByRole('button', { name: 'סיימתי' }).click();
  await p.waitForTimeout(1200);
  assert.equal(await q.evaluate(() => Store.state.completions.some((c) => c.title === 'סידור החדר')), false, 'not delivered while offline');
  await A.c.setOffline(false); await p.evaluate(() => Sync.syncNow());
  await q.waitForFunction(() => Store.state.completions.some((c) => c.title === 'סידור החדר'), null, { timeout: 25000 });
  console.log('PASS sync: join, parent code synced, pending reaches parent, approval reaches child, offline change delivered');
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'ALL OK, no console errors');
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
