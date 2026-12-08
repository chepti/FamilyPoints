// מסך הצחצוח של הילדים (חוק שבת, שעון מדומה) והכרטיס "ההתקדמות שלי"
const { chromium, exe, BASE } = require('./lib');
const assert = require('assert');
const at = (y, m, d, h, mi = 0) => new Date(y, m, d, h, mi);       // 23.10.2026 = שישי, 24 = שבת, 25 = ראשון
const pad = (n) => String(n).padStart(2, '0');
const dk = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
(async () => {
  const b = await chromium.launch(exe);
  const errs = [];
  const state = (brushes = [], extra = {}) => ({ v: 2, onboarded: true,
    members: [{ id: 'p', name: 'אבא', role: 'parent', color: '#5a8dee', avatar: '', o: 0 }, { id: 'k', name: 'דני', role: 'kid', color: '#2a9d8f', avatar: '', o: 1 }],   // הקטן (האחרון בהגדרה) נבחר ראשון
    tasks: [], completions: [], brushes, prizes: [], brushadjs: [], extras: [], settings: { pin: '4321', requireApproval: true }, sync: { on: false, rev: 0, n: 0, dirty: {} }, ...extra });
  async function open(time, hash, st) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.clock.install({ time });
    await p.addInitScript(([k, s]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, s); }, ['familypoints.v1', JSON.stringify(st)]);
    await p.goto(BASE + hash);
    return { c, p };
  }
  const screen = async (label, time, wantButton, wantPills, brushes = []) => {
    const { c, p } = await open(time, '#/brush', state(brushes));
    await p.waitForSelector('.br-action .br-big');
    // הקרוסלה מציגה את הילד האחרון בהגדרה ראשון: דני
    const btn = (await p.locator('.br-action .br-big').first().innerText()).trim();
    const pills = (await p.locator('.br-action .br-pill').allInnerTexts()).map((x) => x.trim());
    assert.equal(/צחצחתי/.test(btn), wantButton, `${label}: button (${btn})`);
    assert.deepEqual(pills, wantPills, `${label}: pills`);
    const hint = (await p.locator('.br-action .br-sub').count()) ? await p.locator('.br-action .br-sub').innerText() : '';
    await c.close();
    return { btn, hint };
  };
  await screen('Fri 08:30', at(2026, 9, 23, 8, 30), true, ['בוקר']);
  const fri = await screen('Fri 19:30', at(2026, 9, 23, 19, 30), false, ['בוקר']);
  assert.match(fri.hint, /בשבת לא מצחצחים/);
  await screen('Sat 08:30', at(2026, 9, 24, 8, 30), false, ['ערב']);
  const noon = await screen('Sat 13:00', at(2026, 9, 24, 13), false, ['ערב']);
  assert.ok(!/בשבת לא מצחצחים/.test(noon.hint));
  await screen('Motzei Shabbat 20:30', at(2026, 9, 24, 20, 30), true, ['ערב']);
  await screen('Sun 08:30', at(2026, 9, 25, 8, 30), true, ['בוקר', 'ערב']);
  await screen('Fri 19:30 existing mark', at(2026, 9, 23, 19, 30), false, ['בוקר', 'ערב'], [{ id: 'k_2026-10-23_e', memberId: 'k', day: '2026-10-23', slot: 'e', ts: 1 }]);
  console.log('PASS child screen follows the Shabbat rule at 7 times of the week');

  // ההתקדמות של הילד: ספירה, פרס הבא, מתעדכן מיד אחרי "צחצחתי", פרסים שמורים, בלי כפתורי הורה
  const four = [1, 2, 3, 4].map((i) => ({ id: `k_${dk(2026, 9, 25 - i)}_m`, memberId: 'k', day: dk(2026, 9, 25 - i), slot: 'm', ts: 1 }));
  const { c, p } = await open(at(2026, 9, 25, 8, 30), '#/brush', state(four));
  await p.waitForSelector('.br-progress .bp-me');
  assert.match(await p.locator('.bp-me .bp-head b').innerText(), /ההתקדמות של דני/);
  assert.match(await p.locator('.bp-me .bp-head small').innerText(), /חשוון תשפ״ז/);
  assert.match(await p.locator('.bp-me .bp-prize').innerText(), /עוד נקודה אחת/, '4 of 5 => one more point');
  assert.equal(await p.locator('.bp-me .bp-cal .bp-day:not(.blank)').count(), 30);
  assert.equal(await p.locator('.bp-me button').count(), 0, 'read-only for kids');
  await p.getByRole('button', { name: /צחצחתי/ }).click();
  await p.waitForFunction(() => /מחכה לך פרס/.test(document.querySelector('.bp-me .bp-prize')?.innerText || ''), null, { timeout: 5000 });
  // פרסים נוספים מופיעים לילד עם המקור, וההורה/לא בתוכנית לא רואים שורת פרס צחצוח
  await p.evaluate(() => Store.addExtraPrizes('k', 2, 'דמי חנוכה'));
  await p.waitForFunction(() => /מחכים לך 3 פרסים/.test(document.querySelector('.bp-me .bp-prize')?.innerText || ''));
  assert.match(await p.locator('.bp-me .bp-prize').innerText(), /דמי חנוכה/);
  await p.locator('.br-card', { hasText: 'אבא' }).click();
  await p.waitForFunction(() => /אבא/.test(document.querySelector('.bp-me .bp-head b')?.innerText || ''));
  assert.equal(await p.locator('.bp-me .bp-prize').count(), 0, 'parent is not in the prize program');
  await p.goto(BASE + '#/m/k'); await p.waitForSelector('.profile');
  assert.ok(await p.locator('.pv-side .bp-me').count(), 'personal page shows the card');
  assert.match(await p.locator('.tiles-cap').innerText(), /עבודות בית/);
  await c.close();
  console.log('PASS kid progress card (live update, reserved prizes by source, read-only)');
  console.log(errs.length ? 'PAGE ERRORS:\n' + errs.join('\n') : 'ALL OK, no page errors');
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
