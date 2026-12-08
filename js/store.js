/* מאגר הנתונים: נשמר ב-localStorage, ומסונכרן לשרת דרך Sync (js/sync.js) כשמחוברים. */
const Store = (() => {
  const KEY = 'familypoints.v1';
  const listeners = [];
  let persistent = true;

  const SAMPLE_TASKS = [
    { title: 'ניקוי המקרר', emoji: '🧊', points: 20, period: 'month', times: 1, team: true },
    { title: 'שטיפת רצפה (ספונג׳ה)', emoji: '🧽', points: 10, period: 'week', times: 1, team: true },
    { title: 'שאיבת אבק', emoji: '🌀', points: 8, period: 'week', times: 1, team: false },
    { title: 'ניקוי שירותים', emoji: '🚽', points: 10, period: 'week', times: 1, team: false },
    { title: 'הוצאת הזבל', emoji: '🗑️', points: 3, period: 'day', times: 1, team: false },
    { title: 'סידור החדר', emoji: '🛏️', points: 4, period: 'day', times: 1, team: false },
    { title: 'פריקת מדיח', emoji: '🍽️', points: 4, period: 'day', times: 1, team: false },
    { title: 'הכנת שולחן לארוחה', emoji: '🍴', points: 3, period: 'day', times: 1, team: true },
    { title: 'קיפול כביסה', emoji: '👕', points: 6, period: 'week', times: 3, team: true },
    { title: 'השקיית הצמחים', emoji: '🪴', points: 3, period: 'week', times: 1, team: false },
    { title: 'ניקוי חלונות', emoji: '🪟', points: 15, period: 'month', times: 1, team: true },
    { title: 'סידור ארון נעליים', emoji: '👟', points: 6, period: 'month', times: 1, team: false },
  ];

  const defaultSettings = () => ({ pin: '', requireApproval: true });

  function defaults() {
    return {
      v: 2,
      onboarded: false,
      members: [],
      tasks: [],
      completions: [],
      brushes: [], // צחצוח שיניים: {id, memberId, day, slot: 'm'|'e', ts}
      prizes: [], // פרסי צחצוח שנמסרו: {id: memberId_pN, memberId, n, ts}
      brushadjs: [], // התאמות הורים לנקודות צחצוח: {id, memberId, delta (+/-), reason, day, ts}
      extras: [], // פרסים נוספים שאינם מצחצוח (דמי חנוכה וכו'), כל אחד רשומה: {id, memberId, reason, ts, given: 0|ts}
      settings: defaultSettings(),
      // מצב סנכרון: on = מחוברים לשרת, rev = הגרסה האחרונה שקיבלנו,
      // dirty = רשומות ששונו כאן ועוד לא נשלחו
      sync: { on: false, rev: 0, n: 0, dirty: {} },
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const base = defaults();
        const s = Object.assign(base, parsed, {
          settings: Object.assign(defaultSettings(), parsed.settings || {}),
          sync: Object.assign(base.sync, parsed.sync || {}),
        });
        // נתונים ישנים (גרסה 1) לא ידעו על סדר: משלימים לפי מיקום במערך
        s.members.forEach((m, i) => { if (m.o == null) m.o = i + 1; });
        s.tasks.forEach((t, i) => { if (t.o == null) t.o = i + 1; });
        s.v = 2;
        return s;
      }
    } catch (e) {
      persistent = false;
    }
    return defaults();
  }

  let state = load();

  function persist(notify = true) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      persistent = false;
    }
    if (notify) listeners.forEach((fn) => fn());
  }
  const save = () => persist(true);

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- מעקב שינויים לסנכרון ---------- */
  function mark(t, id, del = false) {
    const s = state.sync;
    if (!s.on) return;
    s.n += 1;
    s.dirty[t + ':' + id] = { n: s.n, del };
  }
  // סוג רשומה לא מוכר (מגרסה חדשה יותר של האפליקציה) מתעלמים ממנו, לא מערבבים אותו ברשימה אחרת
  const listFor = (t) => ({ member: state.members, task: state.tasks, completion: state.completions, brush: state.brushes, prize: state.prizes, brushadj: state.brushadjs, extra: state.extras }[t] || null);
  const lookup = (t, id) => {
    if (t === 'settings') return state.settings;
    const list = listFor(t);
    return list ? list.find((x) => x.id === id) : undefined;
  };
  const byOrder = (a, b) => (a.o - b.o) || (a.id < b.id ? -1 : 1);
  const sortAll = () => { state.members.sort(byOrder); state.tasks.sort(byOrder); };

  function hasDirty() { return Object.keys(state.sync.dirty).length > 0; }

  function collectDirty() {
    const changes = [];
    const sent = {};
    for (const [key, e] of Object.entries(state.sync.dirty)) {
      const [t, id] = key.split(':');
      sent[key] = e.n;
      const rec = e.del ? null : lookup(t, id);
      changes.push(rec ? { t, id, d: rec } : { t, id, del: 1 });
    }
    return { changes, sent };
  }

  function applyRecord(r) {
    if (r.t === 'settings') {
      if (!r.del) state.settings = Object.assign(defaultSettings(), r.d);
      return;
    }
    const list = listFor(r.t);
    if (!list) return;
    const i = list.findIndex((x) => x.id === r.id);
    if (r.del) { if (i >= 0) list.splice(i, 1); return; }
    if (i >= 0) list[i] = r.d; else list.push(r.d);
  }

  /* תשובת שרת: מנקים מה שנשלח, ומיישמים שינויים של אחרים (לא דורסים מה שעוד לא נשלח) */
  function applySync(res, sent) {
    const s = state.sync;
    const acks = res.acks || {};
    for (const [key, n] of Object.entries(sent || {})) {
      if (s.dirty[key] && s.dirty[key].n === n) delete s.dirty[key];
    }
    let applied = 0;
    for (const r of res.changes || []) {
      const key = r.t + ':' + r.id;
      if (acks[key] === r.rev) continue; // ההד של הכתיבה שלנו עצמנו
      if (s.dirty[key]) continue; // שינינו שוב בזמן שהבקשה בדרך
      applyRecord(r);
      applied++;
    }
    s.rev = Math.max(s.rev, res.rev || 0);
    sortAll();
    persist(applied > 0);
    return applied;
  }

  function syncOn(on) {
    state.sync.on = on;
    if (!on) { state.sync.dirty = {}; state.sync.rev = 0; }
    persist(false);
  }

  function markAllDirty() {
    state.members.forEach((m) => mark('member', m.id));
    state.tasks.forEach((t) => mark('task', t.id));
    state.completions.forEach((c) => mark('completion', c.id));
    state.brushes.forEach((b) => mark('brush', b.id));
    state.prizes.forEach((p) => mark('prize', p.id));
    state.brushadjs.forEach((a) => mark('brushadj', a.id));
    state.extras.forEach((x) => mark('extra', x.id));
    mark('settings', 'main');
    persist(false);
  }

  function replaceFromRemote(res) {
    const sync = state.sync;
    state = defaults();
    state.sync = Object.assign(state.sync, { on: sync.on });
    applySync(res, {});
    state.onboarded = state.members.length > 0;
    persist(true);
  }

  /* ---------- זמן ותקופות ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  function weekStart(d) {
    const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    s.setDate(s.getDate() - s.getDay()); // השבוע מתחיל ביום ראשון
    return s;
  }
  function periodKey(period, ts) {
    const d = new Date(ts);
    // "ערב שבת" מתאפסת בכל יום: כל ערב (גם ערב חג באמצע השבוע) מקבל רשימה טרייה
    if (period === 'day' || period === 'erev') return dayKey(d);
    if (period === 'week') return dayKey(weekStart(d));
    if (period === 'month') return monthKey(d);
    if (period === 'year') return String(d.getFullYear());
    return 'once';
  }
  function windowStart(win, now = Date.now()) {
    const d = new Date(now);
    if (win === 'week') return weekStart(d).getTime();
    if (win === 'month') return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    return 0;
  }

  /* ---------- שליפות ---------- */
  const member = (id) => state.members.find((m) => m.id === id);
  const task = (id) => state.tasks.find((t) => t.id === id);

  function taskStatus(t, now = Date.now()) {
    // "לפי צורך": תמיד פתוחה, בלי הגבלת פעמים. count = כמה פעמים סומנה החודש (להצגה בלבד)
    if (t.period === 'any') {
      const mk = periodKey('month', now);
      const mine = state.completions.filter((c) => c.taskId === t.id);
      return {
        count: mine.filter((c) => periodKey('month', c.ts) === mk).length,
        pending: mine.filter((c) => c.status === 'pending').length,
        times: 1,
        done: false,
      };
    }
    const key = periodKey(t.period, now);
    const live = state.completions.filter(
      (c) => c.taskId === t.id && periodKey(t.period, c.ts) === key
    );
    const times = t.period === 'once' ? 1 : t.times;
    return {
      count: live.length,
      pending: live.filter((c) => c.status === 'pending').length,
      times,
      done: live.length >= times,
    };
  }

  const roundPts = (n) => Math.round(n * 10) / 10;

  function pointsFor(memberId, win, now = Date.now()) {
    const from = windowStart(win, now);
    let sum = 0;
    for (const c of state.completions) {
      if (c.status === 'approved' && c.ts >= from && c.members.includes(memberId)) {
        sum += c.pointsEach;
      }
    }
    return roundPts(sum);
  }

  function pending() {
    return state.completions.filter((c) => c.status === 'pending');
  }

  /* ---------- פעולות ---------- */
  function addCompletion(taskId, memberIds, now = Date.now()) {
    const t = task(taskId);
    if (!t || !memberIds.length) return null;
    const allParents = memberIds.every((id) => (member(id) || {}).role === 'parent');
    const status = !state.settings.requireApproval || allParents ? 'approved' : 'pending';
    const c = {
      id: uid(),
      taskId,
      title: t.title,
      emoji: t.emoji,
      points: t.points,
      ts: now,
      members: memberIds.slice(),
      pointsEach: roundPts(t.points / memberIds.length),
      status,
    };
    state.completions.push(c);
    mark('completion', c.id);
    save();
    return c;
  }

  // נקודות ידניות מההורים (בונוס): רשומה רגילה שמאושרת מיד, בלי משימה מאחוריה
  function addBonus(memberId, points, reason, now = Date.now()) {
    const p = roundPts(Number(points));
    if (!member(memberId) || !p || Math.abs(p) > 500) return null;
    const c = {
      id: uid(), taskId: 'bonus', title: (reason || '').trim() || (p > 0 ? 'בונוס מההורים' : 'הורדת נקודות'), emoji: '',
      points: p, ts: now, members: [memberId], pointsEach: p, status: 'approved',
    };
    state.completions.push(c);
    mark('completion', c.id);
    save();
    return c;
  }

  function setCompletionStatus(id, status) {
    const c = state.completions.find((x) => x.id === id);
    if (c) { c.status = status; mark('completion', id); save(); }
  }

  function removeCompletion(id) {
    state.completions = state.completions.filter((c) => c.id !== id);
    mark('completion', id, true);
    save();
  }

  function upsertMember(m) {
    if (m.o == null) m.o = Date.now();
    const i = state.members.findIndex((x) => x.id === m.id);
    if (i >= 0) state.members[i] = m; else state.members.push(m);
    mark('member', m.id);
    sortAll();
    save();
  }

  function deleteMember(id) {
    state.members = state.members.filter((m) => m.id !== id);
    mark('member', id, true);
    state.tasks.forEach((t) => {
      if (t.assignees.includes(id)) {
        t.assignees = t.assignees.filter((a) => a !== id);
        mark('task', t.id);
      }
    });
    save();
  }

  function upsertTask(t) {
    if (t.o == null) t.o = Date.now();
    const i = state.tasks.findIndex((x) => x.id === t.id);
    if (i >= 0) state.tasks[i] = t; else state.tasks.push(t);
    mark('task', t.id);
    sortAll();
    save();
  }

  function deleteTask(id) {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    mark('task', id, true);
    save();
  }

  function addSampleTasks() {
    const base = Date.now();
    SAMPLE_TASKS.forEach((s, i) => {
      const t = { id: uid(), assignees: [], o: base + i, ...s };
      state.tasks.push(t);
      mark('task', t.id);
    });
    sortAll();
    save();
  }

  /* ---------- צחצוח שיניים ---------- */
  // מזהה קבוע לכל (בן משפחה, יום, בוקר/ערב): שני מכשירים שמסמנים אותו דבר לא יוצרים כפילות
  const brushId = (memberId, day, slot) => `${memberId}_${day}_${slot}`;
  const isBrushed = (memberId, day, slot) => state.brushes.some((b) => b.id === brushId(memberId, day, slot));

  function setBrush(memberId, day, slot, on, now = Date.now()) {
    const id = brushId(memberId, day, slot);
    const i = state.brushes.findIndex((b) => b.id === id);
    if (on) {
      if (i >= 0) return;
      state.brushes.push({ id, memberId, day, slot, ts: now });
      mark('brush', id);
    } else {
      if (i < 0) return;
      state.brushes.splice(i, 1);
      mark('brush', id, true);
    }
    save();
  }

  /* ---------- פרסי צחצוח ---------- */
  const PRIZE_EVERY = 5; // כל 5 צחצוחים = פרס (למשל מ"הכל בשקל")
  // מי בתוכנית הפרסים: ילדים כברירת מחדל, הורים רק אם סומנו. ההורה משנה את זה בתצוגת הצחצוח
  const brushTracked = (m) => (m.brushPrize === undefined ? m.role !== 'parent' : !!m.brushPrize);

  /* נקודות צחצוח: נפרדות לגמרי מנקודות עבודות הבית. כל סימון בוקר/ערב = נקודה, ועוד התאמות ההורים (פלוס/מינוס) */
  const adjsOf = (memberId) => state.brushadjs.filter((a) => a.memberId === memberId);
  const brushPoints = (memberId) => Math.max(0,
    state.brushes.filter((b) => b.memberId === memberId).length + adjsOf(memberId).reduce((n, a) => n + (Number(a.delta) || 0), 0));

  // התאמה ידנית של ההורים: שכחו לסמן (+) או סומן בטעות (−). נקודה אחת = התאמה של 1
  function addBrushAdj(memberId, delta, reason = '', now = Date.now()) {
    const d = Math.round(Number(delta));
    if (!member(memberId) || !d || Math.abs(d) > 100) return null;
    const a = { id: uid(), memberId, delta: d, reason: String(reason || '').trim().slice(0, 40), day: periodKey('day', now), ts: now };
    state.brushadjs.push(a);
    mark('brushadj', a.id);
    save();
    return a;
  }
  function removeBrushAdj(id) {
    const i = state.brushadjs.findIndex((a) => a.id === id);
    if (i < 0) return;
    state.brushadjs.splice(i, 1);
    mark('brushadj', id, true);
    save();
  }

  const byTime = (a, b) => (a.ts - b.ts) || (a.id < b.id ? -1 : 1);

  // הזכאות לפרס נספרת על כל נקודות הצחצוח (לא רק על החודש המוצג), וההורה מסמן "נמסר". אחרת פרס שהורווח מוקדם היה נעלם
  function prizeStatus(memberId) {
    const total = brushPoints(memberId);
    const given = state.prizes.filter((p) => p.memberId === memberId).sort((a, b) => b.n - a.n);
    const earned = Math.floor(total / PRIZE_EVERY);
    const extras = state.extras.filter((x) => x.memberId === memberId).sort(byTime);
    return {
      total, earned, redeemed: given.length, available: Math.max(0, earned - given.length), cycle: total % PRIZE_EVERY, given,
      extraWaiting: extras.filter((x) => !x.given), extraGiven: extras.filter((x) => x.given),
    };
  }

  // מה מחכה למסירה לבן משפחה: פרסי צחצוח (רק למי שבתוכנית) + פרסים נוספים (לכל אחד)
  function reserved(memberId) {
    const m = member(memberId);
    const st = prizeStatus(memberId);
    const brush = m && brushTracked(m) ? st.available : 0;
    return { brush, extras: st.extraWaiting, total: brush + st.extraWaiting.length, status: st };
  }

  // פרסים נוספים (דמי חנוכה, יום הולדת...): לא נספרים בלוח הצחצוח. כל פרס הוא רשומה נפרדת
  function addExtraPrizes(memberId, count, reason = '', now = Date.now()) {
    const n = Math.round(Number(count));
    if (!member(memberId) || !(n >= 1) || n > 50) return [];
    const why = String(reason || '').trim().slice(0, 40) || 'פרס נוסף';
    const ids = [];
    for (let i = 0; i < n; i++) {
      const x = { id: uid(), memberId, reason: why, ts: now, given: 0 };
      state.extras.push(x);
      mark('extra', x.id);
      ids.push(x.id);
    }
    save();
    return ids;
  }
  function removeExtraPrize(id) {
    const i = state.extras.findIndex((x) => x.id === id);
    if (i < 0) return;
    state.extras.splice(i, 1);
    mark('extra', id, true);
    save();
  }

  // מסירה: כמה פרסי צחצוח (לפי הסדר) + פרסים נוספים מסוימים. מסומנת בבת אחת, ומחזירה "אצווה" לביטול.
  // מזהי פרסי הצחצוח קבועים (memberId_pN) והפרסים הנוספים נבחרים מהישן לחדש, אז שני הורים שמוסרים במקביל לא יוצרים כפל
  function giveReserved(memberId, nBrush, extraIds = [], now = Date.now()) {
    if (!member(memberId)) return null;
    const st = prizeStatus(memberId);
    const nb = Math.max(0, Math.min(Math.round(Number(nBrush) || 0), reserved(memberId).brush));
    const ex = extraIds.filter((id) => st.extraWaiting.some((x) => x.id === id));
    if (nb + ex.length === 0) return null;
    const prizeIds = [];
    for (let i = 1; i <= nb; i++) {
      const n = st.redeemed + i;
      const id = `${memberId}_p${n}`;
      if (state.prizes.some((p) => p.id === id)) continue;
      state.prizes.push({ id, memberId, n, ts: now });
      mark('prize', id);
      prizeIds.push(id);
    }
    for (const id of ex) {
      const x = state.extras.find((y) => y.id === id);
      x.given = now;
      mark('extra', id);
    }
    save();
    return { memberId, prizeIds, extraIds: ex, count: prizeIds.length + ex.length };
  }
  function undoGive(batch) {
    if (!batch) return;
    for (const id of batch.prizeIds) {
      const i = state.prizes.findIndex((p) => p.id === id);
      if (i >= 0) { state.prizes.splice(i, 1); mark('prize', id, true); }
    }
    for (const id of batch.extraIds) {
      const x = state.extras.find((y) => y.id === id);
      if (x && x.given) { x.given = 0; mark('extra', id); }
    }
    save();
  }

  // מסירה של פרס צחצוח אחד (תאימות לאחור)
  function addPrize(memberId, now = Date.now()) {
    const b = giveReserved(memberId, 1, [], now);
    return b ? state.prizes.find((p) => p.id === b.prizeIds[0]) || null : null;
  }

  function removePrize(id) {
    const i = state.prizes.findIndex((p) => p.id === id);
    if (i < 0) return;
    state.prizes.splice(i, 1);
    mark('prize', id, true);
    save();
  }

  // כמה שינויים מחכים לשליחה (לתצוגת "אין חיבור")
  const pendingCount = () => Object.keys(state.sync.dirty).length;

  function setSettings(patch) {
    Object.assign(state.settings, patch);
    mark('settings', 'main');
    save();
  }

  function finishOnboarding(members) {
    const base = Date.now();
    state.members = members.map((m, i) => ({ ...m, o: base + i }));
    state.members.forEach((m) => mark('member', m.id));
    state.onboarded = true;
    save();
  }

  function exportJSON() {
    const { sync, ...rest } = state;
    return JSON.stringify(rest, null, 2);
  }

  function importJSON(text) {
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.members) || !Array.isArray(parsed.tasks) ||
        !Array.isArray(parsed.completions)) {
      throw new Error('הקובץ לא נראה כמו גיבוי של האפליקציה');
    }
    const old = { member: state.members, task: state.tasks, completion: state.completions, brush: state.brushes, prize: state.prizes, brushadj: state.brushadjs, extra: state.extras };
    const sync = state.sync;
    const next = Object.assign(defaults(), parsed, {
      settings: Object.assign(defaultSettings(), parsed.settings || {}),
    });
    next.sync = sync;
    next.members.forEach((m, i) => { if (m.o == null) m.o = i + 1; });
    next.tasks.forEach((t, i) => { if (t.o == null) t.o = i + 1; });
    state = next;
    // רשומות שהיו וכבר לא בגיבוי נמחקות גם אצל כולם
    for (const [t, list] of Object.entries(old)) {
      list.forEach((x) => { if (!lookup(t, x.id)) mark(t, x.id, true); });
    }
    markAllDirty();
    save();
  }

  /* מוחק הכל. כשמחוברים לסנכרון זה נמחק גם אצל שאר המשפחה */
  function reset() {
    const sync = state.sync;
    const tomb = (t, list) => list.forEach((x) => { sync.n += 1; sync.dirty[t + ':' + x.id] = { n: sync.n, del: true }; });
    if (sync.on) {
      tomb('member', state.members);
      tomb('task', state.tasks);
      tomb('completion', state.completions);
      tomb('brush', state.brushes);
      tomb('prize', state.prizes);
      tomb('brushadj', state.brushadjs);
      tomb('extra', state.extras);
    }
    state = defaults();
    state.sync = sync;
    persist(true);
  }

  return {
    get state() { return state; },
    get persistent() { return persistent; },
    onChange: (fn) => listeners.push(fn),
    uid, member, task, taskStatus, pointsFor, pending, roundPts,
    periodKey, windowStart,
    addCompletion, addBonus, setCompletionStatus, removeCompletion,
    upsertMember, deleteMember, upsertTask, deleteTask,
    addSampleTasks, setSettings, finishOnboarding,
    exportJSON, importJSON, reset,
    isBrushed, setBrush, brushTracked, brushPoints, prizeStatus, reserved, addPrize, removePrize, PRIZE_EVERY,
    addBrushAdj, removeBrushAdj, addExtraPrizes, removeExtraPrize, giveReserved, undoGive,
    // סנכרון
    hasDirty, pendingCount, collectDirty, applySync, syncOn, markAllDirty, replaceFromRemote,
  };
})();
