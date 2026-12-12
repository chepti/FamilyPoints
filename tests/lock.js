// מצב הורה על מכשיר משותף עם ילדים: חייב להיסגר. פעילות של ילדים לא מאריכה אותו, ויציאה מאזור ההורים נועלת.
const { chromium, exe, BASE } = require('./lib');
const assert = require('assert');
const NOW = new Date(2026, 9, 25, 10, 0);
(async () => {
  const b = await chromium.launch(exe);
  const errs = [];
  const state = () => ({ v: 2, onboarded: true,
    members: [{ id: 'dad', name: 'אבא', role: 'parent', color: '#5a8dee', avatar: '', o: 1 }, { id: 'kid', name: 'דני', role: 'kid', color: '#2a9d8f', avatar: '', o: 2 }],
    tasks: [{ id: 't1', title: 'הוצאת זבל', emoji: '🗑️', points: 3, period: 'day', times: 1, assignees: [], team: false, o: 1 }],
    completions: [], brushes: [], prizes: [], brushadjs: [], extras: [], settings: { pin: '4321', requireApproval: true }, sync: { on: false, rev: 0, n: 0, dirty: {} } });
  async function fresh() {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.clock.install({ time: NOW });
    await p.addInitScript(([k, s]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, s); }, ['familypoints.v1', JSON.stringify(state())]);
    await p.goto(BASE + '#/admin');
    return { c, p };
  }
  const code = async (p) => { await p.locator('.gate input[type=password]').fill('4321'); await p.getByRole('button', { name: 'כניסה' }).click(); await p.waitForSelector('.tabs'); };
  const open = (p) => p.locator('.tabs').count().then((n) => n > 0);
  const closed = async (p, ms = 6000) => { await p.waitForSelector('.gate input[type=password]', { timeout: ms }); };
  const wait = (p) => p.waitForTimeout(80);
  const unlocked = async () => { const x = await fresh(); await x.p.waitForSelector('.gate'); await code(x.p); return x; };

  // 1. ילדים נוגעים במסך (מחוץ לאזור ההורים) כל 40 שניות: לא מאריך. חייב להיסגר אחרי כשתי דקות
  let { c, p } = await unlocked();
  for (let i = 0; i < 6; i++) { await p.clock.fastForward('00:40'); await wait(p); await p.mouse.click(8, 8); }   // נגיעה בכותרת, מחוץ לאזור ההורים
  await closed(p);
  console.log('PASS 1  taps outside the parents area (kids using the screen) do not keep parent mode open'); await c.close();

  // 2. יציאה מאזור ההורים נועלת מיד
  ({ c, p } = await unlocked());
  await p.locator('.tab', { hasText: 'בית' }).click(); await p.waitForSelector('.board');
  await p.locator('.tab', { hasText: 'הורים' }).click();
  await closed(p);
  console.log('PASS 2  leaving the parents area locks it immediately'); await c.close();

  // 3. חוסר פעילות באזור ההורים: נסגר אחרי 2 דקות, ולא לפני
  ({ c, p } = await unlocked());
  await p.clock.fastForward('01:40'); await wait(p);
  assert.ok(await open(p), 'still open before the idle limit');
  await p.clock.fastForward('00:40'); await closed(p);
  console.log('PASS 3  idle for 2 minutes on the parents screen locks it'); await c.close();

  // 4. פעילות אמיתית של הורה באזור ההורים מאריכה, אבל יש תקרה של 15 דקות
  ({ c, p } = await unlocked());
  for (let i = 1; i <= 10; i++) { await p.clock.fastForward('01:00'); await wait(p); await p.locator('.tabs button', { hasText: i % 2 ? 'משפחה' : 'אישורים' }).click(); }
  assert.ok(await open(p), 'a parent who keeps working stays in for 10 minutes');
  for (let i = 1; i <= 7; i++) { await p.clock.fastForward('01:00'); await wait(p); if (!(await open(p))) break; await p.locator('.tabs button', { hasText: 'אישורים' }).click(); }
  await closed(p);
  console.log('PASS 4  parent activity extends the session, with a hard 15 minute cap'); await c.close();

  // 5. רענון הדף נועל
  ({ c, p } = await unlocked());
  await p.reload(); await closed(p);
  console.log('PASS 5  reloading the page locks it'); await c.close();

  // 6. המסך כבה או עוברים לאפליקציה אחרת ליותר מ-30 שניות: נועל
  ({ c, p } = await unlocked());
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.clock.fastForward('00:45');
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await closed(p);
  console.log('PASS 6  screen off / app switched away for over 30 seconds locks it'); await c.close();

  // 7. כפתור "נקודות עבודות בית" בעמוד האישי מבקש קוד בכל פעם, גם אם הוזן הרגע
  ({ c, p } = await unlocked());
  await p.goto(BASE + '#/m/kid'); await p.waitForSelector('.profile');
  await p.locator('.bonus-btn').click(); await p.locator('.sheet input[type=password]').fill('4321'); await p.getByRole('button', { name: 'כניסה' }).click();
  await p.waitForSelector('.sheet .chip.avatar-chip'); await p.locator('.sheet').getByRole('button', { name: 'ביטול' }).click();
  await p.locator('.bonus-btn').click();
  await p.waitForSelector('.sheet input[type=password]');
  console.log('PASS 7  points button on a personal page asks for the code every single time'); await c.close();

  // 8. מצב עריכה במשימות: דורש קוד, ויציאה מהעמוד מכבה אותו ונועל
  ({ c, p } = await fresh());
  await p.goto(BASE + '#/tasks'); await p.waitForSelector('.task');
  await p.locator('button[aria-pressed]', { hasText: /עריכה/ }).first().click();
  await p.locator('.sheet input[type=password]').fill('4321'); await p.getByRole('button', { name: 'כניסה' }).click();
  await p.waitForFunction(() => document.querySelector('button[aria-pressed="true"]'));
  await p.locator('.tab', { hasText: 'בית' }).click(); await p.waitForSelector('.board');
  await p.locator('.tab', { hasText: 'משימות' }).click(); await p.waitForSelector('.task');
  assert.equal(await p.locator('button[aria-pressed="true"]').count(), 0, 'edit mode is off after leaving the page');
  await p.locator('button[aria-pressed]', { hasText: /עריכה/ }).first().click();
  await p.waitForSelector('.sheet input[type=password]');
  console.log('PASS 8  tasks edit mode needs the code and turns off (and locks) when leaving the page'); await c.close();

  // 9. אחרי הגדרת קוד בפעם הראשונה: יציאה נועלת
  const f = await fresh(); await f.p.evaluate(() => { const s = JSON.parse(localStorage.getItem('familypoints.v1')); s.settings.pin = ''; localStorage.setItem('familypoints.v1', JSON.stringify(s)); });
  await f.p.reload(); await f.p.waitForSelector('.pin-form');
  const [a, d] = await f.p.locator('.pin-form input[type=password]').all(); await a.fill('4321'); await d.fill('4321'); await f.p.getByRole('button', { name: /שמירת קוד/ }).click(); await f.p.waitForSelector('.tabs');
  await f.p.locator('.tab', { hasText: 'בית' }).click(); await f.p.locator('.tab', { hasText: 'הורים' }).click(); await closed(f.p);
  console.log('PASS 9  right after setting the code, leaving the parents area locks it'); await f.c.close();

  console.log(errs.length ? 'PAGE ERRORS:\n' + errs.join('\n') : 'ALL OK, no page errors');
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
