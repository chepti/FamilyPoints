const { chromium, exe, BASE, KEY } = require('./lib');
const assert = require('assert');
const URL = BASE;
const pad = (n) => String(n).padStart(2, '0');
const dk = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const NOW = new Date(2026, 9, 25, 10, 0);                           // ראשון 25.10.2026 = י״ד בחשוון
function seed(pin = '') {
  const M = [
    { id: 'dad', name: 'אבא', role: 'parent', color: '#5a8dee', avatar: '', o: 1 },
    { id: 'dani', name: 'דני', role: 'kid', color: '#2a9d8f', avatar: '', o: 2 },
    { id: 'noa', name: 'נועה', role: 'kid', color: '#9b6bd3', avatar: '', o: 3 },
  ];
  const B = []; for (let d = 13; d <= 24; d++) B.push({ id: `dani_${dk(2026, 9, d)}_m`, memberId: 'dani', day: dk(2026, 9, d), slot: 'm', ts: 1 });   // 12 נקודות
  return { v: 2, onboarded: true, members: M, tasks: [{ id: 't1', title: 'הוצאת זבל', emoji: '🗑️', points: 3, period: 'day', times: 1, assignees: [], team: false, o: 1 }],
    completions: [], brushes: B, prizes: [], brushadjs: [], extras: [], settings: { pin, requireApproval: true }, sync: { on: false, rev: 0, n: 0, dirty: {} } };
}
(async () => {
  const b = await chromium.launch(exe);
  const errs = [];
  const open = async (state, hash, { clock = true } = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    if (clock) await p.clock.install({ time: NOW });
    await p.addInitScript(([k, s]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, s); }, ['familypoints.v1', JSON.stringify(state)]);
    await p.goto(URL + hash);
    return { c, p };
  };
  const st = (p, expr, arg) => p.evaluate(expr, arg);
  const toast = async (p) => (await p.locator('.toast').last().innerText()).replace(/\s+/g, ' ');

  // ========== 1. מצב הורה סגור כברירת מחדל: חייבים להגדיר קוד ==========
  const A = await open(seed(''), '#/admin');
  const p = A.p;
  await p.waitForSelector('.gate');
  assert.match(await p.locator('.gate h2').innerText(), /הגדרת קוד הורים/, 'no PIN yet => setup, not open access');
  assert.equal(await p.locator('.tabs').count(), 0, 'parent tabs hidden before a PIN exists');
  const [c1, c2] = await p.locator('.pin-form input[type=password]').all();
  await c1.fill('123'); await c2.fill('123'); await p.getByRole('button', { name: /שמירת קוד/ }).click();
  assert.match(await toast(p), /4 עד 8/, 'too short rejected');
  await c1.fill('4321'); await c2.fill('4320'); await p.getByRole('button', { name: /שמירת קוד/ }).click();
  assert.match(await toast(p), /לא זהים/, 'mismatch rejected');
  assert.equal(await st(p, () => Store.state.settings.pin), '', 'nothing saved yet');
  await c2.fill('4321'); await p.getByRole('button', { name: /שמירת קוד/ }).click();
  await p.waitForSelector('.tabs');
  assert.equal(await st(p, () => Store.state.settings.pin), '4321');
  assert.ok(await p.locator('.lock-chip').count(), 'lock chip visible in parent mode');
  console.log('PASS 1  no PIN => forced setup (validated), then parent mode opens with a lock chip');

  // ========== 2. נעילה ידנית + כניסה עם קוד ==========
  await p.locator('.lock-chip').click();
  await p.waitForSelector('.gate input[type=password]');
  assert.equal(await p.locator('.lock-chip').count(), 0);
  await p.locator('.gate input[type=password]').fill('0000'); await p.getByRole('button', { name: 'כניסה' }).click();
  assert.match(await toast(p), /שגוי/);
  await p.locator('.gate input[type=password]').fill('4321'); await p.getByRole('button', { name: 'כניסה' }).click();
  await p.waitForSelector('.tabs');
  console.log('PASS 2  manual lock, wrong code rejected, right code unlocks');

  // ========== 3. נעילה אוטומטית אחרי חוסר פעילות (שעון מדומה), פעילות מאריכה ==========
  await p.clock.fastForward('01:30'); await p.waitForTimeout(100);
  await p.locator('.tabs button').first().click();                  // פעילות באזור ההורים: מאריכה
  await p.clock.fastForward('01:30'); await p.waitForTimeout(100);
  assert.ok(await p.locator('.tabs').count(), 'still unlocked: parent activity extended the session');
  await p.clock.fastForward('02:30'); await p.waitForSelector('.gate input[type=password]', { timeout: 8000 });
  assert.match(await toast(p), /ננעל/, 'auto-lock announced');
  console.log('PASS 3  auto-locks after 2 idle minutes; parent activity in between extends it');

  // ========== 4. עריכת מצב הורה מהצד של הילדים דורשת קוד ==========
  await p.goto(URL + '#/tasks'); await p.waitForSelector('.task');
  await p.getByRole('button', { name: /מצב עריכה|עריכה/ }).first().click();
  await p.waitForSelector('input.pin-input, .sheet input[type=password]');
  assert.ok(await p.locator('.sheet').count(), 'edit mode asks for the parent code');
  await p.locator('.sheet').getByRole('button', { name: 'ביטול' }).click();
  await p.goto(URL + '#/m/dani'); await p.waitForSelector('.profile');
  await p.locator('.bonus-btn').click(); await p.waitForSelector('.sheet input[type=password]');   // הכפתור קיים אבל מבקש קוד
  assert.equal(await p.locator('.sheet .chip.avatar-chip').count(), 0, 'points dialog not reachable without the code');
  await p.locator('.sheet').getByRole('button', { name: 'ביטול' }).click();
  console.log('PASS 4  kid-side parent actions all ask for the code');

  // ========== 5. הפרדה: נקודות עבודות בית מול נקודות צחצוח ==========
  await p.goto(URL + '#/admin'); await p.locator('.gate input[type=password]').fill('4321'); await p.getByRole('button', { name: 'כניסה' }).click(); await p.waitForSelector('.tabs');
  const choresBefore = await st(p, () => Store.pointsFor('dani', 'all'));
  const brushBefore = await st(p, () => Store.brushPoints('dani'));
  await p.locator('.tabs button', { hasText: 'צחצוח' }).click(); await p.waitForSelector('.bp-card');
  const dani = () => p.locator('.bp-card', { hasText: 'דני' });
  await dani().getByRole('button', { name: /נקודת צחצוח/ }).first().click();          // הוספה
  await p.locator('.sheet .stepper input').fill('3');
  await p.locator('.sheet .chip', { hasText: 'שכח לסמן' }).click();
  await p.locator('.sheet').getByRole('button', { name: 'הוספה' }).click();
  await p.waitForFunction(() => Store.brushPoints('dani') === 15);
  assert.equal(await st(p, () => Store.pointsFor('dani', 'all')), choresBefore, 'chore points untouched by brushing points');
  await dani().getByRole('button', { name: /^−/ }).click();                             // הורדה
  await p.locator('.sheet').getByRole('button', { name: 'הורדה' }).click();
  await p.waitForFunction(() => Store.brushPoints('dani') === 14);
  assert.equal(await st(p, () => Store.reserved('dani').brush), 2, '14 points => 2 prizes (5 each)');
  assert.ok(await dani().locator('.bp-adj').count() >= 2, 'adjustments listed with reasons');
  await dani().locator('.bp-adj', { hasText: 'שכח לסמן' }).getByRole('button', { name: 'הסרת התאמה' }).click();   // מסירים את ה+3
  await p.waitForFunction(() => Store.brushPoints('dani') === 11);
  console.log('PASS 5a brushing points: +3, -1, remove adjustment (12 -> 15 -> 14 -> 11) and chore points unchanged (' + choresBefore + ')');

  // נקודות עבודות בית: הוספה והורדה (הורים)
  await p.locator('.tabs button', { hasText: 'משפחה' }).click();
  await p.getByRole('button', { name: 'הוספת נקודות' }).first().click();
  await p.locator('.sheet .chip', { hasText: 'הוספה' }).first().click();
  await p.locator('.sheet .stepper input').fill('7');
  await p.locator('.sheet .chip.avatar-chip', { hasText: 'דני' }).click();
  await p.locator('.sheet').getByRole('button', { name: 'הוספה' }).last().click();
  await p.waitForFunction((n) => Store.pointsFor('dani', 'all') === n + 7, choresBefore);
  await p.getByRole('button', { name: 'הוספת נקודות' }).first().click();
  await p.locator('.sheet .chip', { hasText: 'הורדה' }).click();
  await p.locator('.sheet .stepper input').fill('3');
  await p.locator('.sheet .chip.avatar-chip', { hasText: 'דני' }).click();
  await p.locator('.sheet').getByRole('button', { name: 'הורדה' }).last().click();
  await p.waitForFunction((n) => Store.pointsFor('dani', 'all') === n + 4, choresBefore);
  assert.equal(await st(p, () => Store.brushPoints('dani')), 11, 'brushing points not affected by chore adjustments');
  console.log('PASS 5b chore points: +7 then -3 by a parent; brushing points unaffected');

  // ========== 6. עריכת יום: השלמה וביטול סימון ==========
  await p.locator('.tabs button', { hasText: 'צחצוח' }).click(); await p.waitForSelector('.bp-card');
  const today = dani().locator('.bp-day.edit.today');
  assert.equal(await dani().locator('.bp-day.future.edit').count(), 0, 'future days are not editable');
  await today.click();
  await p.waitForSelector('.bp-slot');
  assert.equal(await st(p, () => Store.isBrushed('dani', '2026-10-25', 'm')), false);
  await p.locator('.bp-slot', { hasText: 'בוקר' }).click();                              // השלמה
  await p.waitForFunction(() => Store.isBrushed('dani', '2026-10-25', 'm'));
  await p.locator('.bp-slot', { hasText: 'ערב' }).click();
  await p.waitForFunction(() => Store.isBrushed('dani', '2026-10-25', 'e'));
  await p.locator('.bp-slot', { hasText: 'בוקר' }).click();                              // ביטול סימון
  await p.waitForFunction(() => !Store.isBrushed('dani', '2026-10-25', 'm'));
  await p.locator('.sheet').getByRole('button', { name: 'סיום' }).click();
  // שישי בערב: אפשר להשלים גם בשבת, עם הערה
  await dani().locator('.bp-day.edit[aria-label*="(23):"]').click();
  assert.match(await p.locator('.bp-slot', { hasText: 'ערב' }).innerText(), /שבת: בדרך כלל לא מצחצחים/);
  await p.locator('.bp-slot', { hasText: 'ערב' }).click();
  await p.waitForFunction(() => Store.isBrushed('dani', '2026-10-23', 'e'));
  await p.locator('.sheet').getByRole('button', { name: 'סיום' }).click();
  assert.equal(await st(p, () => Store.brushPoints('dani')), 11 + 1 + 1, 'completed marks add points (evening today + Friday evening)');
  console.log('PASS 6  day editor: complete morning/evening, cancel a mark, Shabbat slot allowed for parents; future days locked');

  // ========== 7. פרסים אחרים (דמי חנוכה) נפרדים מלוח הצחצוח ==========
  await p.locator('.tabs button', { hasText: 'פרסים' }).click(); await p.waitForSelector('.pz-sum');
  const brushPrizes = await st(p, () => Store.reserved('dani').brush);                 // 13 נקודות => 2
  await p.getByRole('button', { name: 'הוספת פרס אחר' }).first().click();
  await p.locator('.sheet .chip.avatar-chip', { hasText: 'דני' }).click();
  await p.locator('.sheet .chip', { hasText: 'דמי חנוכה' }).click();
  await p.locator('.sheet .stepper input').fill('3');
  await p.locator('.sheet').getByRole('button', { name: 'הוספה' }).click();
  await p.waitForFunction(() => Store.reserved('dani').extras.length === 3);
  assert.equal(await st(p, () => Store.brushPoints('dani')), 13, 'extra prizes do not change brushing points / calendar');
  assert.equal(await st(p, () => Store.state.brushes.length), 12 + 2, 'no brush records created by extra prizes');
  assert.match(await p.locator('.pz-card', { hasText: 'דני' }).innerText(), /3\s*דמי חנוכה/);
  assert.match(await p.locator('.pz-sum .bp-stats').innerText(), new RegExp(String(brushPrizes + 3)));
  await p.screenshot({ path: require('os').tmpdir() + '/pz1.png', fullPage: true });
  console.log('PASS 7  extra prizes (Hanukkah gelt x3) are tracked separately; total to hand over =', brushPrizes + 3);

  // ========== 8. מסירה בבת אחת, חלקית, ללא כולם, וביטול ==========
  await p.locator('.pz-card', { hasText: 'דני' }).getByRole('button', { name: /^מסרתי הכל/ }).click();
  await p.waitForFunction(() => Store.reserved('dani').total === 0);
  assert.match(await toast(p), /נרשמה מסירה של 5 פרסים/);
  await p.locator('.toast-act').last().click();                                          // ביטול
  await p.waitForFunction(() => Store.reserved('dani').total === 5);
  assert.equal(await st(p, () => Store.state.prizes.length), 0, 'undo removed the brushing prize records');
  await p.locator('.pz-card', { hasText: 'דני' }).getByRole('button', { name: 'מסירה חלקית' }).click();
  await p.locator('.bp-giverow', { hasText: 'מצחצוח' }).getByRole('button', { name: 'פחות' }).click();
  await p.locator('.bp-giverow', { hasText: 'דמי חנוכה' }).getByRole('button', { name: 'פחות' }).click();
  assert.match(await p.locator('.sheet .sheet-note').innerText(), /3 פרסים/);
  await p.locator('.sheet').getByRole('button', { name: 'נמסרו' }).click();
  await p.waitForFunction(() => Store.reserved('dani').total === 2);
  assert.equal(await st(p, () => Store.reserved('dani').brush), 1); assert.equal(await st(p, () => Store.reserved('dani').extras.length), 1);
  await p.getByRole('button', { name: /^מסרתי לכולם/ }).click();                         // כולם בבת אחת
  await p.getByRole('button', { name: 'כן, נמסרו' }).click();
  await p.waitForFunction(() => Store.state.members.every((m) => Store.reserved(m.id).total === 0));
  await p.locator('.toast-act').last().click();
  await p.waitForFunction(() => Store.reserved('dani').total === 2);
  console.log('PASS 8  hand over in one tap, partially, to everyone at once, and undo');

  // ========== 9. הילד רואה את הפרסים השמורים (כולל דמי חנוכה) ובלי כפתורי הורה ==========
  await p.goto(URL + '#/m/dani'); await p.waitForSelector('.pv-side .bp-me');
  const kidText = (await p.locator('.pv-side .bp-me').innerText()).replace(/\s+/g, ' ');
  assert.match(kidText, /מחכים לך 2 פרסים/); assert.match(kidText, /דמי חנוכה/); assert.match(kidText, /מצחצוח/);
  assert.equal(await p.locator('.pv-side .bp-me button').count(), 0, 'read-only for kids');
  assert.match(await p.locator('.tiles-cap').innerText(), /עבודות בית/, 'chore points labelled');
  console.log('PASS 9  kid sees reserved prizes by source, read-only; chore points labelled separately');
  await A.c.close();

  // ========== 10. סנכרון בין שני מכשירים של כל הסוגים החדשים ==========
  const S1 = await open(seed('4321'), '', { clock: false }); const S2 = await open({ v: 2, onboarded: false, members: [], tasks: [], completions: [], brushes: [], settings: { pin: '', requireApproval: true }, sync: { on: false, rev: 0, n: 0, dirty: {} } }, '', { clock: false });
  await S1.p.evaluate((k) => Sync.connect(k, async () => true), KEY);
  await S1.p.waitForFunction(() => Sync.status === 'ok' && !Store.hasDirty());
  await S2.p.waitForSelector('input[type=password]');
  await S2.p.evaluate((k) => Sync.connect(k, async () => true), KEY);
  await S2.p.waitForFunction(() => Store.state.members.length === 3 && Sync.status === 'ok');
  await S1.p.evaluate(() => { Store.addBrushAdj('noa', 4, 'שכח לסמן'); Store.addExtraPrizes('noa', 2, 'יום הולדת'); });
  await S2.p.waitForFunction(() => Store.brushPoints('noa') === 4 && Store.state.extras.length === 2, null, { timeout: 25000 });
  assert.equal(await S2.p.evaluate(() => Store.reserved('noa').extras[0].reason), 'יום הולדת');
  // מכשיר 2 מוסר, מכשיר 1 רואה
  await S2.p.evaluate(() => { const r = Store.reserved('noa'); Store.giveReserved('noa', r.brush, r.extras.map((x) => x.id)); });
  await S1.p.waitForFunction(() => Store.reserved('noa').total === 0, null, { timeout: 25000 });
  // שני מכשירים מוסרים את אותם פרסים בו זמנית (בלי רשת) => לא נספר פעמיים
  await S1.p.evaluate(() => Store.addBrushAdj('noa', 6, 'בונוס')); await S1.p.evaluate(() => Store.addExtraPrizes('noa', 2, 'מתנה'));
  await S2.p.waitForFunction(() => Store.brushPoints('noa') === 10 && Store.reserved('noa').total === 4, null, { timeout: 25000 });   // 10 נק' = 2 פרסי צחצוח + 2 מתנות
  await S1.c.setOffline(true); await S2.c.setOffline(true);
  await S1.p.evaluate(() => { const r = Store.reserved('noa'); Store.giveReserved('noa', r.brush, r.extras.map((x) => x.id)); });
  await S2.p.evaluate(() => { const r = Store.reserved('noa'); Store.giveReserved('noa', r.brush, r.extras.map((x) => x.id)); });
  await S1.c.setOffline(false); await S2.c.setOffline(false);
  await S1.p.evaluate(() => Sync.syncNow()); await S2.p.evaluate(() => Sync.syncNow()); await S1.p.waitForTimeout(2500);
  await S1.p.evaluate(() => Sync.syncNow()); await S2.p.evaluate(() => Sync.syncNow()); await S2.p.waitForTimeout(2500);
  const f = (pg) => pg.evaluate(() => ({ prizes: Store.state.prizes.length, extrasGiven: Store.state.extras.filter((x) => x.given).length, left: Store.reserved('noa').total }));
  const [f1, f2] = [await f(S1.p), await f(S2.p)];
  console.log('concurrent handover ->', JSON.stringify(f1), JSON.stringify(f2));
  assert.deepEqual(f1, f2); assert.equal(f1.left, 0); assert.equal(f1.prizes, 2, 'brushing prizes: exactly 2 (deterministic ids, no double)');
  console.log('PASS 10 adjustments, extra prizes and handovers sync between devices; concurrent handover does not double count');

  console.log(errs.length ? 'PAGE ERRORS:\n' + errs.join('\n') : 'ALL OK, no page errors');
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
