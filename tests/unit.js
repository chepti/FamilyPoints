// חישובים נקיים בדפדפן אמיתי: חודש עברי, גימטריה, חוק שבת, נקודות צחצוח, פרסים נוספים ומסירה
const { chromium, exe, BASE } = require('./lib');
const assert = require('assert');
(async () => {
  const b = await chromium.launch(exe);
  const p = await (await b.newContext({ locale: 'he-IL' })).newPage();
  await p.goto(BASE); await p.waitForSelector('.ob, input[type=password]');
  const res = await p.evaluate(() => {
    const S = Store, R = BrushReport, out = {};
    out.heb = R.hasHebrewCalendar;
    out.g = [1, 15, 16, 22, 30, 11].map((n) => R.gematria(n));
    out.year = [5787, 5790, 5784].map((y) => R.gematria(y % 1000)).join('|');
    const w = R.monthWindow(new Date(2026, 9, 23, 12));
    out.cheshvan = [w.days.length, w.start.toDateString(), w.end.toDateString()];
    const l = R.monthWindow(new Date(2024, 2, 10, 12));
    out.adarA = [l.days.length, l.start.toDateString(), l.end.toDateString()];
    out.hebrewDate = R.hebrewDate(new Date(2026, 9, 23, 12).getTime());

    const NOW = new Date(2026, 9, 23, 15, 0).getTime();            // שישי י"ב בחשוון תשפ"ז, 15:00
    const day = (m, d) => S.periodKey('day', new Date(2026, m, d, 12).getTime());
    S.state.members = [
      { id: 'dad', name: 'אבא', role: 'parent', color: '#000', avatar: '', o: 1 },
      { id: 'big', name: 'גדול', role: 'kid', color: '#111', avatar: '', o: 2 },
      { id: 'tiny', name: 'קטן', role: 'kid', color: '#222', avatar: '', o: 3 },
    ];
    const B = [];
    const add = (id, m, d, slot) => B.push({ id: `${id}_${day(m, d)}_${slot}`, memberId: id, day: day(m, d), slot, ts: 1 });
    add('tiny', 9, 23, 'm'); add('tiny', 9, 22, 'm'); add('tiny', 9, 22, 'e'); add('tiny', 9, 21, 'm'); add('tiny', 9, 21, 'e'); add('tiny', 9, 12, 'm');   // חשוון: 6
    add('tiny', 9, 11, 'e'); add('tiny', 9, 11, 'm'); add('tiny', 8, 22, 'm');                                                                         // תשרי: 3
    add('big', 9, 20, 'm');
    S.state.brushes = B; S.state.prizes = []; S.state.brushadjs = []; S.state.extras = [];

    const cur = R.compute(S, NOW, 0), prev = R.compute(S, NOW, -1), prev2 = R.compute(S, NOW, -2);
    const t0 = cur.rows.find((r) => r.member.id === 'tiny'), t1 = prev.rows.find((r) => r.member.id === 'tiny');
    out.cur = { title: cur.head.title, len: cur.length, rows: cur.rows.map((r) => r.member.id), count: t0.monthCount, possible: cur.possible,
      pct: t0.pct, firstLabel: t0.days[0].label, todayLabel: t0.days.find((d) => d.today).label, future: t0.days.filter((d) => d.future).length,
      total: t0.total, earned: t0.earned, cycle: t0.cycle, canPrev: cur.canPrev, canNext: cur.canNext };
    out.prev = { title: prev.head.title, count: t1.monthCount, possible: prev.possible, canPrev: prev.canPrev, canNext: prev.canNext };
    out.prev2 = prev2.head.title;
    out.rests = [[5, 'e'], [5, 'm'], [6, 'm'], [6, 'e'], [0, 'm']].map(([d, sl]) => BrushScreen.rests(d, sl));
    const at = (y, m, d, h) => BrushScreen.slotAt(new Date(y, m, d, h, 30));
    out.slots = [at(2026, 9, 23, 8), at(2026, 9, 23, 19), at(2026, 9, 24, 8), at(2026, 9, 24, 20), at(2026, 9, 25, 8)];

    // נקודות צחצוח עם התאמות הורים (נפרד לגמרי מנקודות עבודות הבית)
    out.pts0 = S.brushPoints('tiny');                                   // 9
    const a1 = S.addBrushAdj('tiny', 3, 'שכח'); out.pts1 = S.brushPoints('tiny');   // 12
    S.addBrushAdj('tiny', -1, 'טעות'); out.pts2 = S.brushPoints('tiny'); // 11
    out.adjMonth = R.compute(S, Date.now(), 0, ['tiny']).rows[0].adjMonth;
    out.floor = (() => { S.addBrushAdj('tiny', -100, 'x'); const v = S.brushPoints('tiny'); S.removeBrushAdj(S.state.brushadjs[S.state.brushadjs.length - 1].id); return v; })();
    S.removeBrushAdj(a1.id); out.pts3 = S.brushPoints('tiny');           // 8 (9 - 1)
    out.badAdj = [S.addBrushAdj('nobody', 1), S.addBrushAdj('tiny', 0), S.addBrushAdj('tiny', 101)];

    // פרסים: 8 נקודות => פרס אחד. מוסרים, מבטלים, ומוסיפים פרסים נוספים
    out.res0 = S.reserved('tiny').brush;
    const g1 = S.giveReserved('tiny', 5, []);                           // מוגבל לזכאות: 1
    out.g1 = g1 && g1.prizeIds.length; out.res1 = S.reserved('tiny').total;
    S.undoGive(g1); out.res2 = S.reserved('tiny').total;
    out.extraIds = S.addExtraPrizes('tiny', 3, 'דמי חנוכה').length;
    out.bigExtra = S.addExtraPrizes('tiny', 51, 'x').length;
    const r = S.reserved('tiny'); out.res3 = [r.brush, r.extras.length, r.total];
    const g2 = S.giveReserved('tiny', 1, r.extras.slice(0, 2).map((x) => x.id));
    out.g2 = g2.count; out.res4 = S.reserved('tiny').total;             // 4 - 3 = 1
    const again = S.giveReserved('tiny', 0, g2.extraIds);                // אותם פרסים שוב: לא נספר פעמיים
    out.again = again; S.undoGive(g2); out.res5 = S.reserved('tiny').total;
    out.parentReserved = S.reserved('dad').brush;                         // הורה לא בתוכנית: אין פרסי צחצוח
    out.chores = S.pointsFor('tiny', 'all');
    return out;
  });
  assert.equal(res.heb, true);
  assert.deepEqual(res.g, ['א׳', 'ט״ו', 'ט״ז', 'כ״ב', 'ל׳', 'י״א']);
  assert.equal(res.year, 'תשפ״ז|תש״צ|תשפ״ד');
  assert.deepEqual(res.cheshvan, [30, 'Mon Oct 12 2026', 'Tue Nov 10 2026']);
  assert.deepEqual(res.adarA, [30, 'Sat Feb 10 2024', 'Sun Mar 10 2024']);
  assert.equal(res.hebrewDate, 'י״ב בחשוון');
  const c = res.cur;
  assert.equal(c.title, 'חשוון תשפ״ז'); assert.equal(c.len, 30); assert.deepEqual(c.rows, ['big', 'tiny']);
  assert.equal(c.count, 6); assert.equal(c.possible, 21, '11 past days x2 minus Fri-eve & Sat-morning + today (Friday) morning');
  assert.equal(c.pct, Math.round(100 * 6 / 21));
  assert.equal(c.firstLabel, 'א׳'); assert.equal(c.todayLabel, 'י״ב'); assert.equal(c.future, 18);
  assert.equal(c.total, 9); assert.equal(c.earned, 1); assert.equal(c.cycle, 4); assert.equal(c.canPrev, true); assert.equal(c.canNext, false);
  assert.equal(res.prev.title, 'תשרי תשפ״ז'); assert.equal(res.prev.count, 3); assert.equal(res.prev.possible, 34);
  assert.equal(res.prev.canPrev, false); assert.equal(res.prev.canNext, true);
  assert.ok(res.prev2.endsWith('תשפ״ו'), 'previous Hebrew year');
  assert.deepEqual(res.rests, [true, false, true, false, false]);
  assert.deepEqual(res.slots, ['m', null, null, 'e', 'm']);
  assert.deepEqual([res.pts0, res.pts1, res.pts2, res.pts3], [9, 12, 11, 8], 'brush points = marks + parent adjustments');
  assert.equal(res.adjMonth, 2, 'adjustments counted in the month they were made (+3 -1)');
  assert.equal(res.floor, 0, 'points never go below zero');
  assert.deepEqual(res.badAdj, [null, null, null], 'invalid adjustments rejected');
  assert.equal(res.res0, 1); assert.equal(res.g1, 1, 'giving is capped at what is earned'); assert.equal(res.res1, 0); assert.equal(res.res2, 1, 'undo restores');
  assert.equal(res.extraIds, 3); assert.equal(res.bigExtra, 0, 'more than 50 at once rejected'); assert.deepEqual(res.res3, [1, 3, 4]);
  assert.equal(res.g2, 3); assert.equal(res.res4, 1); assert.equal(res.again, null, 'same extras cannot be handed over twice'); assert.equal(res.res5, 4);
  assert.equal(res.parentReserved, 0); assert.equal(res.chores, 0, 'brushing never creates chore points');
  console.log('UNIT OK');
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
