/* נקודות צחצוח ופרסים: תצוגת הורים (לוח החודש העברי, עריכה, מסירה) והכרטיס של הילד עצמו.
 * הסימונים עצמם נרשמים במסך הצחצוח (brush.js). כאן ההורים רק מתקנים: משלימים או מבטלים סימון של יום,
 * מוסיפים או מורידים נקודות, ומסמנים מסירת פרסים. נקודות צחצוח נפרדות לגמרי מנקודות עבודות הבית. */
const BrushReport = (() => {
  const WEEKDAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
  const PRIZE_LABEL = 'פרס מ״הכל בשקל״';
  const EXTRA_REASONS = ['דמי חנוכה', 'יום הולדת', 'מתנה', 'פרס אחר'];
  const ADD_REASONS = ['שכח לסמן', 'צחצח ולא סימן', 'תיקון'];
  const SUB_REASONS = ['סימן בטעות', 'לא צחצח', 'תיקון'];

  /* ---------- תאריך עברי ---------- */
  // אם הדפדפן לא תומך בלוח העברי, נופלים ללוח הרגיל (חודש גרגוריאני) במקום להישבר
  const HEB = (() => {
    try {
      const f = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' });
      return f.resolvedOptions().calendar === 'hebrew' ? f : null;
    } catch (e) { return null; }
  })();
  const GREG = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });

  function parts(d) {
    const o = {};
    for (const p of (HEB || GREG).formatToParts(d)) if (p.type !== 'literal') o[p.type] = p.value;
    return { day: Number(o.day), month: o.month, year: Number(o.year) };
  }
  const monthKeyOf = (d) => { const p = parts(d); return p.year + '|' + p.month; };

  // גימטריה: 1→א׳, 15→ט״ו, 22→כ״ב, 30→ל׳. שנה (5787) בלי האלפים: תשפ״ז
  function gematria(n) {
    const H = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
    const T = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
    const O = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    let r = H[Math.floor(n / 100) % 10];
    const rest = n % 100;
    if (rest === 15) r += 'טו';
    else if (rest === 16) r += 'טז';
    else r += T[Math.floor(rest / 10)] + O[rest % 10];
    return r.length > 1 ? r.slice(0, -1) + '״' + r.slice(-1) : r + '׳';
  }
  const dayLabel = (p) => (HEB ? gematria(p.day) : String(p.day));
  const yearLabel = (p) => (HEB ? gematria(p.year % 1000) : String(p.year));
  // "כ״ג בחשוון"
  const hebrewDate = (ts) => { const p = parts(new Date(ts)); return `${dayLabel(p)} ב${p.month}`; };

  // כל ימי החודש (העברי) שמכיל את התאריך, מהראשון עד האחרון, גם ימים עתידיים
  function monthWindow(date) {
    const at = (d, k) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k, 12);
    const day = at(date, 0);
    const key = monthKeyOf(day);
    let start = day;
    for (let i = 0; i < 32 && monthKeyOf(at(start, -1)) === key; i++) start = at(start, -1);
    const days = [];
    for (let d = start; monthKeyOf(d) === key && days.length < 32; d = at(d, 1)) days.push(d);
    return { days, start, end: days[days.length - 1], prevDate: at(start, -1), nextDate: at(days[days.length - 1], 1) };
  }

  /* חישוב נקי, בלי DOM: לכל בן משפחה בתוכנית מחזיר את ימי החודש, ספירות ופרסים.
   * offset = 0 החודש הנוכחי, -1 הקודם וכן הלאה. ids = בני משפחה מסוימים (גם מי שלא בתוכנית) */
  function compute(S, now = Date.now(), offset = 0, ids = null) {
    const SL = BrushScreen.SLOTS;
    const t = new Date(now);
    let win = monthWindow(t);
    for (let i = 0; i < -Math.min(0, offset) && i < 120; i++) win = monthWindow(win.prevDate);

    const todayKey = S.periodKey('day', t.getTime());
    const days = win.days.map((d) => {
      const p = parts(d);
      const key = S.periodKey('day', d.getTime());
      const dow = d.getDay();
      return {
        key, dow, label: dayLabel(p), greg: d.getDate(), today: key === todayKey, future: key > todayKey,
        mRest: BrushScreen.rests(dow, 'm'), eRest: BrushScreen.rests(dow, 'e'), // בשבת לא מצחצחים: שישי ערב, שבת בוקר
      };
    });
    const first0 = parts(win.start);
    const head = { name: first0.month, year: yearLabel(first0), title: `${first0.month} ${yearLabel(first0)}` };
    const inMonth = new Set(days.map((d) => d.key));

    // לפני היום הראשון שבו מישהו סימן צחצוח אין מה למדוד (האפליקציה עוד לא הייתה בשימוש)
    let first = null;
    for (const b of S.state.brushes) if (!first || b.day < first) first = b.day;

    // כמה סימונים אפשר היה לעשות עד עכשיו: בוקר וערב, בלי חלונות שבת. היום רק בוקר, ורק אחרי שחלון הבוקר נסגר. עתיד: 0
    let possible = 0;
    for (const d of days) {
      if (!first || d.key < first || d.future) continue;
      if (d.today) possible += t.getHours() >= SL.m.to && !d.mRest ? 1 : 0;
      else possible += (d.mRest ? 0 : 1) + (d.eRest ? 0 : 1);
    }

    const pool = ids ? S.state.members.filter((m) => ids.includes(m.id)) : S.state.members.filter(S.brushTracked);
    const rows = pool.map((m) => {
      const mine = new Set();
      for (const b of S.state.brushes) if (b.memberId === m.id) mine.add(b.day + '_' + b.slot);
      const cells = days.map((d) => ({ ...d, m: mine.has(d.key + '_m'), e: mine.has(d.key + '_e') }));
      const monthCount = cells.reduce((n, c) => n + (c.m ? 1 : 0) + (c.e ? 1 : 0), 0); // סימונים בלוח
      const adjItems = S.state.brushadjs.filter((a) => a.memberId === m.id && inMonth.has(a.day)).sort((a, b) => b.ts - a.ts);
      const adjMonth = adjItems.reduce((n, a) => n + (Number(a.delta) || 0), 0);        // התאמות הורים החודש
      const st = S.prizeStatus(m.id);
      return {
        member: m, days: cells, monthCount, adjMonth, adjItems, monthPoints: Math.max(0, monthCount + adjMonth), possible,
        pct: possible ? Math.min(100, Math.round((100 * monthCount) / possible)) : null,
        ...st, toNext: S.PRIZE_EVERY - st.cycle,
      };
    });
    return {
      rows, possible, first, hasData: first !== null, head, offset: Math.min(0, offset), length: days.length,
      canPrev: first !== null && first < days[0].key, canNext: offset < 0,
    };
  }

  function create(ctx) {
    const { h, S, avatar, icon, toast, askConfirm, render, sheet } = ctx;
    let offset = 0; // 0 = החודש העברי הנוכחי

    const noun = (n, one, many) => (n === 1 ? one : many);
    const points = (n) => (n === 1 ? 'נקודה אחת' : `${n} נקודות`);
    const prizes = (n) => (n === 1 ? 'פרס אחד' : `${n} פרסים`);
    const signed = (n) => (n > 0 ? '+' + n : String(n));

    // פירוט מה מחכה למסירה: "2 מצחצוח · 1 דמי חנוכה"
    function breakdown(res) {
      const out = [];
      if (res.brush > 0) out.push(`${res.brush} מצחצוח`);
      const by = {};
      for (const x of res.extras) by[x.reason] = (by[x.reason] || 0) + 1;
      for (const [reason, n] of Object.entries(by)) out.push(`${n} ${reason}`);
      return out.join(' · ');
    }

    /* ---------- לוח החודש ---------- */
    function calendar(r, onDay) {
      const lead = r.days[0].dow;
      const cells = [];
      for (let i = 0; i < lead; i++) cells.push(h('div', { class: 'bp-day blank', 'aria-hidden': 'true' }));
      for (const d of r.days) {
        const mHide = d.mRest && !d.m;
        const eHide = d.eRest && !d.e;
        const state = (hide, on, name) => (hide ? `${name}: שבת, לא מצחצחים` : `${name} ${on ? 'צחצח' : 'לא סומן'}`);
        const label = `${d.label} (${d.greg}): ${d.future ? 'עוד לא הגיע' : `${state(mHide, d.m, 'בוקר')}, ${state(eHide, d.e, 'ערב')}`}`;
        const inner = [
          h('span', { class: 'n' }, d.label),
          h('span', { class: 'pips' },
            h('i', { class: 'pip m' + (d.m ? ' on' : '') + (mHide ? ' na' : '') }),
            h('i', { class: 'pip e' + (d.e ? ' on' : '') + (eHide ? ' na' : '') })),
        ];
        const cls = 'bp-day' + (d.today ? ' today' : '') + (d.future ? ' future' : '');
        // להורה: לחיצה על יום פותחת עריכה (השלמה או ביטול סימון). ימים עתידיים לא ניתנים לעריכה
        cells.push(onDay && !d.future
          ? h('button', { type: 'button', class: cls + ' edit', 'aria-label': 'עריכת ' + label, title: 'עריכת היום', onclick: () => onDay(d) }, inner)
          : h('div', { class: cls, role: 'img', 'aria-label': label, title: label }, inner));
      }
      return h('div', { class: 'bp-cal' },
        WEEKDAYS.map((w) => h('div', { class: 'bp-dow', 'aria-hidden': 'true' }, w)), cells);
    }

    function pips(r) {
      const out = [];
      for (let i = 0; i < S.PRIZE_EVERY; i++) out.push(h('i', { class: i < r.cycle ? 'on' : '' }));
      return h('span', { class: 'bp-pips', 'aria-hidden': 'true' }, out);
    }

    /* ---------- עריכת יום (הורים): השלמה או ביטול סימון, גם מחוץ לשעות ובשבת ---------- */
    function openDay(r, d, head) {
      const m = r.member;
      let wd = '';
      try { wd = new Date(d.key + 'T12:00:00').toLocaleDateString('he-IL', { weekday: 'long' }); } catch (e) { /* ignore */ }
      const body = h('div');
      const SL = BrushScreen.SLOTS;
      function paint() {
        body.replaceChildren(
          h('p', { class: 'bp-day-note' }, `${m.name}: סמנו מה צוחצח ביום הזה. כל סימון הוא נקודת צחצוח אחת.`),
          ...['m', 'e'].map((s) => {
            const on = S.isBrushed(m.id, d.key, s);
            const rest = s === 'm' ? d.mRest : d.eRest;
            return h('button', {
              type: 'button', class: 'bp-slot' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
              onclick: () => {
                S.setBrush(m.id, d.key, s, !on);
                toast(!on ? `הושלם: צחצוח ${SL[s].label} ל${m.name}` : `בוטל סימון ${SL[s].label} ל${m.name}`);
                paint();
              },
            }, icon(SL[s].icon, 22),
            h('span', { class: 'grow' }, SL[s].label, rest && h('small', null, 'שבת: בדרך כלל לא מצחצחים')),
            h('span', { class: 'st' }, on ? [icon('check', 18), 'סומן'] : 'לא סומן'));
          }),
          h('div', { class: 'sheet-actions' }, h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'סיום')));
      }
      const sh = sheet(`${m.name} · ${wd} ${d.label} ב${head.name}`, body);
      paint();
    }

    /* ---------- הוספה או הורדה של נקודות צחצוח (הורים) ---------- */
    function openAdjust(r, sign) {
      const m = r.member;
      const add = sign > 0;
      const max = add ? 100 : Math.max(1, S.brushPoints(m.id));
      const sel = { n: 1, reason: '' };
      const note = h('div', { class: 'sheet-note' });
      const input = h('input', { type: 'number', min: '1', max: String(max), step: '1', value: 1, 'aria-label': 'כמה נקודות',
        oninput: (e) => { sel.n = Math.round(Number(e.target.value)); paint(); } });
      const chips = h('div', { class: 'chips' });
      const reasonInput = h('input', { type: 'text', maxlength: '40', placeholder: 'סיבה (לא חובה)',
        oninput: (e) => { sel.reason = e.target.value; } });
      const ok = h('button', {
        class: 'btn ' + (add ? 'good' : 'danger'), type: 'button',
        onclick: () => {
          const a = S.addBrushAdj(m.id, sign * sel.n, sel.reason);
          if (!a) return;
          sh.close();
          toast(`${add ? 'נוספו' : 'הורדו'} ${points(sel.n)} ${add ? 'ל' : 'מ'}${m.name}`, { label: 'ביטול', fn: () => S.removeBrushAdj(a.id) });
        },
      }, add ? 'הוספה' : 'הורדה');
      function paint() {
        const valid = sel.n >= 1 && sel.n <= max;
        ok.disabled = !valid;
        const now = S.brushPoints(m.id);
        note.textContent = !valid ? `בחרו מספר בין 1 ל-${max}` : `${m.name} יהיה עם ${points(Math.max(0, now + sign * sel.n))} צחצוח בסך הכל (עכשיו ${now})`;
        chips.replaceChildren(...(add ? ADD_REASONS : SUB_REASONS).map((x) => h('button', {
          type: 'button', class: 'chip' + (sel.reason === x ? ' on' : ''),
          onclick: () => { sel.reason = sel.reason === x ? '' : x; reasonInput.value = sel.reason; paint(); },
        }, x)));
      }
      const sh = sheet(`${add ? 'הוספת' : 'הורדת'} נקודות צחצוח · ${m.name}`, h('div', null,
        h('div', { class: 'field' }, h('label', null, 'כמה נקודות?'),
          h('div', { class: 'stepper' },
            h('button', { type: 'button', 'aria-label': 'פחות', onclick: () => { sel.n = Math.max(1, (sel.n || 1) - 1); input.value = sel.n; paint(); } }, '−'),
            input,
            h('button', { type: 'button', 'aria-label': 'יותר', onclick: () => { sel.n = Math.min(max, (sel.n || 0) + 1); input.value = sel.n; paint(); } }, '+'))),
        h('div', { class: 'field' }, h('label', null, 'סיבה'), chips, reasonInput),
        note,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'ביטול'), ok)));
      paint();
    }

    /* ---------- מסירת פרסים ---------- */
    function announce(batches, who) {
      const list = batches.filter(Boolean);
      const n = list.reduce((s, b) => s + b.count, 0);
      if (!n) { toast('אין פרסים שמחכים למסירה (אולי כבר נמסרו ממכשיר אחר)'); return; }
      toast(`נרשמה מסירה של ${prizes(n)}${who ? ' ל' + who : ''}`, { label: 'ביטול', fn: () => list.forEach((b) => S.undoGive(b)) });
    }
    function giveAllTo(memberId) {
      const res = S.reserved(memberId);
      return S.giveReserved(memberId, res.brush, res.extras.map((x) => x.id));
    }

    // מסירה חלקית: בוחרים כמה מכל סוג (צחצוח / דמי חנוכה / ...)
    function openHandover(memberId) {
      const m = S.member(memberId);
      const res = S.reserved(memberId);
      const groups = [];
      if (res.brush > 0) groups.push({ key: 'brush', label: 'מצחצוח', ids: null, max: res.brush, n: res.brush });
      const by = {};
      for (const x of res.extras) (by[x.reason] ||= []).push(x.id);
      for (const [reason, ids] of Object.entries(by)) groups.push({ key: 'x:' + reason, label: reason, ids, max: ids.length, n: ids.length });
      const body = h('div');
      const total = () => groups.reduce((s, g) => s + g.n, 0);
      function paint() {
        body.replaceChildren(
          ...groups.map((g) => h('div', { class: 'bp-giverow' },
            h('div', { class: 'grow' }, g.label, h('small', null, `מחכים: ${g.max}`)),
            h('div', { class: 'stepper' },
              h('button', { type: 'button', 'aria-label': 'פחות', onclick: () => { g.n = Math.max(0, g.n - 1); paint(); } }, '−'),
              h('b', { class: 'bp-n' }, g.n),
              h('button', { type: 'button', 'aria-label': 'יותר', onclick: () => { g.n = Math.min(g.max, g.n + 1); paint(); } }, '+')))),
          h('div', { class: 'sheet-note' }, total() ? `נמסרים עכשיו: ${prizes(total())}` : 'בחרו כמה נמסרו'),
          h('div', { class: 'sheet-actions' },
            h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'ביטול'),
            h('button', {
              class: 'btn good', type: 'button', disabled: !total(),
              onclick: () => {
                const nb = (groups.find((g) => g.key === 'brush') || { n: 0 }).n;
                const ex = groups.filter((g) => g.ids).flatMap((g) => g.ids.slice(0, g.n));
                sh.close();
                announce([S.giveReserved(memberId, nb, ex)], m.name);
              },
            }, 'נמסרו')));
      }
      const sh = sheet(`מסירת פרסים · ${m.name}`, body);
      paint();
    }

    // הוספת פרסים שאינם מצחצוח (דמי חנוכה וכו'): נשמרים לילד כפרסים שהוא יכול לממש
    function openExtra(preId) {
      const sel = { id: S.member(preId) ? preId : null, n: 1, reason: EXTRA_REASONS[0] };
      const who = h('div', { class: 'chips' });
      const reasons = h('div', { class: 'chips' });
      const note = h('div', { class: 'sheet-note' });
      const input = h('input', { type: 'number', min: '1', max: '50', step: '1', value: 1, 'aria-label': 'כמה פרסים',
        oninput: (e) => { sel.n = Math.round(Number(e.target.value)); paint(); } });
      const custom = h('input', { type: 'text', maxlength: '40', placeholder: 'או כתבו סיבה אחרת',
        oninput: (e) => { sel.reason = e.target.value.trim() || EXTRA_REASONS[0]; paint(); } });
      const ok = h('button', {
        class: 'btn primary', type: 'button',
        onclick: () => {
          const ids = S.addExtraPrizes(sel.id, sel.n, sel.reason);
          if (!ids.length) return;
          sh.close();
          toast(`נוספו ${prizes(ids.length)} (${sel.reason}) ל${S.member(sel.id).name}`, { label: 'ביטול', fn: () => ids.forEach((id) => S.removeExtraPrize(id)) });
        },
      }, 'הוספה');
      function paint() {
        who.replaceChildren(...S.state.members.slice().reverse().map((m) => h('button', {
          type: 'button', class: 'chip avatar-chip' + (sel.id === m.id ? ' on' : ''),
          onclick: () => { sel.id = m.id; paint(); },
        }, avatar(m, 28), m.name)));
        reasons.replaceChildren(...EXTRA_REASONS.map((x) => h('button', {
          type: 'button', class: 'chip' + (sel.reason === x ? ' on' : ''),
          onclick: () => { sel.reason = x; custom.value = ''; paint(); },
        }, x)));
        const valid = !!sel.id && sel.n >= 1 && sel.n <= 50;
        ok.disabled = !valid;
        note.textContent = !sel.id ? 'בחרו למי' : !valid ? 'בחרו מספר בין 1 ל-50'
          : `${S.member(sel.id).name} יקבל/תקבל ${prizes(sel.n)} (${sel.reason}). הם יופיעו כפרסים שמורים למימוש, לא בלוח הצחצוח`;
      }
      const sh = sheet('הוספת פרסים אחרים', h('div', null,
        h('div', { class: 'field' }, h('label', null, 'למי?'), who),
        h('div', { class: 'field' }, h('label', null, 'כמה פרסים?'),
          h('div', { class: 'stepper' },
            h('button', { type: 'button', 'aria-label': 'פחות', onclick: () => { sel.n = Math.max(1, (sel.n || 1) - 1); input.value = sel.n; paint(); } }, '−'),
            input,
            h('button', { type: 'button', 'aria-label': 'יותר', onclick: () => { sel.n = Math.min(50, (sel.n || 0) + 1); input.value = sel.n; paint(); } }, '+'))),
        h('div', { class: 'field' }, h('label', null, 'ממה הפרסים?'), reasons, custom),
        note,
        h('div', { class: 'sheet-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'ביטול'), ok)));
      paint();
    }

    async function undoLastBrushPrize(r) {
      const last = r.given[0];
      if (!last) return;
      if (await askConfirm(`לבטל את מסירת פרס הצחצוח האחרון שנרשמה ל${r.member.name} (${hebrewDate(last.ts)})?`, 'כן, לבטל')) S.removePrize(last.id);
    }

    /* ---------- לשונית צחצוח (הורים) ---------- */
    function kidCard(r, rep) {
      const m = r.member;
      const res = S.reserved(m.id);
      const prize = res.total > 0
        ? h('div', { class: 'bp-prize ready' },
          icon('gift', 22),
          h('div', { class: 'grow' }, `מחכים למסירה: ${prizes(res.total)}`,
            h('small', null, breakdown(res) + (r.cycle > 0 || res.brush > 0 ? ` · עוד ${points(r.toNext)} לפרס הצחצוח הבא` : ''))),
          h('button', { class: 'btn good small', type: 'button', onclick: () => openHandover(m.id) }, 'מסירה'))
        : h('div', { class: 'bp-prize' }, pips(r), h('div', { class: 'grow' }, `עוד ${points(r.toNext)} לפרס`));
      const subParts = [];
      if (r.possible) subParts.push(`${r.monthCount} מתוך ${r.possible} סימונים${r.pct !== null ? ` (${r.pct}%)` : ''}`);
      if (r.adjMonth) subParts.push(`${signed(r.adjMonth)} התאמת הורים`);
      return h('section', { class: 'card bp-card' },
        h('div', { class: 'bp-head' }, avatar(m, 44),
          h('div', { class: 'grow' }, h('b', null, m.name),
            h('small', null, `${points(r.monthPoints)} צחצוח ב${rep.head.name}`),
            subParts.length > 0 && h('small', null, subParts.join(' · '))),
          h('div', { class: 'bp-big', 'aria-hidden': 'true' }, r.monthPoints)),
        prize,
        h('div', { class: 'bp-tools' },
          h('button', { class: 'btn small good', type: 'button', onclick: () => openAdjust(r, 1) }, icon('plus', 16), 'נקודת צחצוח'),
          h('button', { class: 'btn small danger', type: 'button', onclick: () => openAdjust(r, -1), disabled: S.brushPoints(m.id) < 1 }, '−', 'נקודת צחצוח')),
        calendar(r, (d) => openDay(r, d, rep.head)),
        h('p', { class: 'bp-hint' }, 'לחיצה על יום בלוח מאפשרת להשלים או לבטל סימון.'),
        r.adjItems.length > 0 && h('div', { class: 'bp-adjs' }, r.adjItems.slice(0, 4).map((a) => h('div', { class: 'bp-adj' },
          h('b', { dir: 'ltr', class: a.delta > 0 ? 'plus' : 'minus' }, signed(a.delta)),
          h('span', { class: 'grow' }, `${a.reason || 'התאמה'} · ${hebrewDate(a.ts)}`),
          h('button', { class: 'btn small', type: 'button', 'aria-label': 'הסרת התאמה', onclick: () => S.removeBrushAdj(a.id) }, '✕')))),
        h('div', { class: 'bp-foot' },
          h('span', null, `סה״כ ${points(r.total)} צחצוח · ${prizes(r.earned)} הורווחו · ${r.redeemed} נמסרו`),
          r.given.length > 0 && h('button', { class: 'btn small', type: 'button', onclick: () => undoLastBrushPrize(r) }, 'ביטול מסירה אחרונה')));
    }

    function who() {
      // קטנים קודם (הפוך מסדר ההגדרה), כמו במסך הצחצוח
      return S.state.members.slice().reverse().map((m) => {
        const on = S.brushTracked(m);
        return h('button', {
          type: 'button', class: 'chip avatar-chip' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
          title: on ? 'נמצא בתוכנית. לחיצה תסיר' : 'לא בתוכנית. לחיצה תוסיף',
          onclick: () => S.upsertMember({ ...m, brushPrize: !on }),
        }, avatar(m, 28), m.name);
      });
    }

    /* מספר הפרסים שמחכים למסירה, לכולם (לתגית בלשונית) */
    function waiting() {
      return S.state.members.reduce((n, m) => n + S.reserved(m.id).total, 0);
    }

    function view() {
      const rep = compute(S, Date.now(), offset);
      const month = rep.rows.reduce((n, r) => n + r.monthPoints, 0);
      const ready = waiting();
      const littleFirst = rep.rows.slice().reverse();
      const go = (d) => { offset = Math.min(0, offset + d); render(); };
      return [
        h('section', { class: 'card bp-sum' },
          h('h3', null, 'נקודות צחצוח לפי חודש עברי'),
          h('div', { class: 'bp-nav' },
            h('button', { class: 'btn small', type: 'button', disabled: !rep.canPrev, 'aria-label': 'החודש הקודם', onclick: () => go(-1) }, icon('chevR', 18), 'קודם'),
            h('div', { class: 'bp-month', 'aria-live': 'polite' }, rep.head.title,
              h('small', null, offset === 0 ? 'החודש הנוכחי' : (offset === -1 ? 'החודש שעבר' : `לפני ${-offset} חודשים`))),
            h('button', { class: 'btn small', type: 'button', disabled: !rep.canNext, 'aria-label': 'החודש הבא', onclick: () => go(1) }, 'הבא', icon('chevL', 18))),
          h('div', { class: 'bp-stats' },
            h('div', null, h('b', null, month), h('span', null, `נקודות צחצוח ב${rep.head.name}`)),
            h('div', null, h('b', null, ready), h('span', null, noun(ready, 'פרס מחכה למסירה', 'פרסים מחכים למסירה')))),
          h('p', null, `כל ${S.PRIZE_EVERY} נקודות צחצוח (סימון בוקר או ערב) שוות ${PRIZE_LABEL}. הפרסים נספרים על כל הנקודות ולא רק על החודש שמוצג, ולכן פרס שהורווח לא נעלם עד שמסמנים שנמסר. מסירה ופרסים נוספים: בלשונית "פרסים".`),
          h('p', { class: 'bp-note' }, 'בשבת לא מצחצחים: שישי בערב ושבת בבוקר מוסתרים ולא נחשבים החמצה. במוצאי שבת מצחצחים כרגיל.'),
          h('div', { class: 'bp-legend', 'aria-hidden': 'true' },
            h('span', null, h('i', { class: 'pip m on' }), 'בוקר'),
            h('span', null, h('i', { class: 'pip e on' }), 'ערב'),
            h('span', null, h('i', { class: 'pip' }), 'לא סומן')),
          h('div', { class: 'label', style: { margin: '10px 0 6px' } }, 'מי בתוכנית'),
          h('div', { class: 'chips', style: { marginBottom: 0 } }, who())),
        !rep.hasData && h('div', { class: 'card empty', style: { gridColumn: '1 / -1' } },
          'עוד לא סומן אף צחצוח. הסימון נעשה במסך "צחצוח", ובדרך כלל על ידי הילדים עצמם. אפשר גם להשלים ידנית בלחיצה על יום בלוח.'),
        littleFirst.length === 0 && h('div', { class: 'card empty', style: { gridColumn: '1 / -1' } },
          'אף אחד לא בתוכנית כרגע. בחרו למעלה מי משתתף.'),
        littleFirst.map((r) => kidCard(r, rep)),
      ];
    }

    /* ---------- לשונית פרסים (הורים): רשימת קניות ומסירה בלחיצה אחת ---------- */
    function prizesView() {
      const members = S.state.members.slice().reverse().filter((m) => S.brushTracked(m) || S.prizeStatus(m.id).extraWaiting.length || S.prizeStatus(m.id).extraGiven.length);
      const rows = members.map((m) => ({ m, res: S.reserved(m.id), st: S.prizeStatus(m.id) }));
      const total = rows.reduce((n, x) => n + x.res.total, 0);
      const withPrizes = rows.filter((x) => x.res.total > 0);

      async function giveEveryone() {
        const ok = await askConfirm(`לסמן שנמסרו כל ${prizes(total)} לכל הילדים?`, 'כן, נמסרו');
        if (!ok) return;
        announce(withPrizes.map((x) => giveAllTo(x.m.id)), '');
      }
      function groupChips(res) {
        const by = {};
        for (const x of res.extras) (by[x.reason] ||= []).push(x);
        return [
          res.brush > 0 && h('span', { class: 'pz-chip' }, h('b', null, res.brush), 'מצחצוח'),
          ...Object.entries(by).map(([reason, list]) => h('span', { class: 'pz-chip extra' }, h('b', null, list.length), reason,
            h('button', {
              type: 'button', class: 'pz-x', 'aria-label': `הסרת פרס אחד (${reason}) שנוסף בטעות`, title: 'הסרת פרס שנוסף בטעות',
              onclick: async () => { if (await askConfirm(`להסיר פרס אחד (${reason})? הוא לא ייחשב כנמסר.`, 'כן, להסיר')) S.removeExtraPrize(list[list.length - 1].id); },
            }, '✕'))),
        ];
      }

      return [
        h('section', { class: 'card pz-sum' },
          h('h3', null, 'פרסים למסירה'),
          h('div', { class: 'bp-stats' },
            h('div', null, h('b', null, total), h('span', null, noun(total, 'פרס לקנות', 'פרסים לקנות'))),
            h('div', null, h('b', null, withPrizes.length), h('span', null, noun(withPrizes.length, 'ילד/ה', 'ילדים')))),
          withPrizes.length > 0
            ? h('p', { class: 'pz-list' }, withPrizes.map((x) => `${x.m.name}: ${x.res.total}`).join(' · '))
            : h('p', null, 'אין פרסים שמחכים כרגע.'),
          h('div', { class: 'actions' },
            h('button', { class: 'btn good', type: 'button', disabled: !total, onclick: giveEveryone }, icon('gift', 18), total ? `מסרתי לכולם (${total})` : 'מסרתי לכולם'),
            h('button', { class: 'btn', type: 'button', onclick: () => openExtra() }, icon('plus', 18), 'הוספת פרס אחר')),
          h('p', { class: 'bp-hint' }, 'קונים את הפרסים, ומסמנים "מסרתי" פעם אחת. אפשר לבטל מיד אחרי הסימון. פרסים אחרים (דמי חנוכה, יום הולדת) נשמרים כאן ולא בלוח הצחצוח.')),
        rows.map(({ m, res, st }) => h('section', { class: 'card pz-card' },
          h('div', { class: 'bp-head' }, avatar(m, 44),
            h('div', { class: 'grow' }, h('b', null, m.name),
              h('small', null, `נמסרו עד היום: ${st.redeemed} מצחצוח · ${st.extraGiven.length} אחרים`)),
            h('div', { class: 'bp-big', 'aria-label': `${res.total} למסירה` }, res.total)),
          res.total > 0
            ? h('div', { class: 'pz-chips' }, groupChips(res))
            : h('p', { class: 'bp-hint' }, S.brushTracked(m) ? `אין כרגע פרסים למסירה. עוד ${points(S.PRIZE_EVERY - st.cycle)} לפרס צחצוח הבא.` : 'אין כרגע פרסים למסירה.'),
          h('div', { class: 'actions' },
            h('button', { class: 'btn small good', type: 'button', disabled: !res.total, onclick: () => announce([giveAllTo(m.id)], m.name) }, res.total ? `מסרתי הכל (${res.total})` : 'מסרתי הכל'),
            h('button', { class: 'btn small', type: 'button', disabled: !res.total, onclick: () => openHandover(m.id) }, 'מסירה חלקית'),
            h('button', { class: 'btn small', type: 'button', onclick: () => openExtra(m.id) }, icon('plus', 16), 'פרס אחר')))),
      ];
    }

    /* ---------- הכרטיס של הילד עצמו (קריאה בלבד) ---------- */
    function progress(memberId) {
      const m = S.member(memberId);
      if (!m) return h('div');
      const rep = compute(S, Date.now(), 0, [memberId]);
      const r = rep.rows[0];
      const res = S.reserved(memberId);
      let prize = null;
      if (res.total > 0) {
        prize = h('div', { class: 'bp-prize ready' }, icon('gift', 22),
          h('div', { class: 'grow' }, res.total === 1 ? `מחכה לך פרס!` : `מחכים לך ${res.total} פרסים!`,
            h('small', null, breakdown(res) + ' · ספרו להורים כדי לקבל')));
      } else if (S.brushTracked(m)) {
        prize = h('div', { class: 'bp-prize' }, pips(r), h('div', { class: 'grow' }, `עוד ${points(r.toNext)} ל${PRIZE_LABEL}`));
      }
      return h('section', { class: 'card bp-card bp-me', 'aria-label': `ההתקדמות של ${m.name}` },
        h('div', { class: 'bp-head' }, avatar(m, 44),
          h('div', { class: 'grow' }, h('b', null, `ההתקדמות של ${m.name}`),
            h('small', null, `${rep.head.title} · ${r.monthPoints === 0 ? 'עוד אין נקודות צחצוח החודש' : points(r.monthPoints) + ' צחצוח'}`)),
          h('div', { class: 'bp-big', 'aria-hidden': 'true' }, r.monthPoints)),
        prize,
        calendar(r),
        h('div', { class: 'bp-foot' }, h('span', null, `סה״כ ${points(r.total)} צחצוח${r.redeemed + r.extraGiven.length > 0 ? ` · קיבלת ${prizes(r.redeemed + r.extraGiven.length)}` : ''}`)));
    }

    return { view, prizesView, waiting, progress };
  }

  return { create, compute, gematria, hebrewDate, monthWindow, hasHebrewCalendar: !!HEB };
})();
