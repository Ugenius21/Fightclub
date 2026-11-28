'use strict';

/* =========================================================
   RECHNER – Formeln und Richtwerte aus deinen Büchern

   Ernährungspedia: Wasserbedarf, Verbrauch aus Gewicht und Tagebuch,
   Tempo von Diät und Aufbau, Protein-Stufen, Fett, Kohlenhydrate,
   Kalorienanpassungen, Wochenschnitt beim Wiegen, Supplemente.
   Trainingspedia: Sätze pro Muskel und Woche (MV/MEV/MAV/MRV),
   1RM-Formeln, Deloads, Frequenz.
   Trainingspedia Pro: Aufwärmschema, Satzpausen, Planwahl.

   Die Zahlen stehen hier selbst, damit die App auch ohne freigeschaltete
   Bücher rechnen kann; die Seitenangaben verweisen auf die Bücher.
   Lädt vor app.js und nutzt deren Hilfsfunktionen erst zur Laufzeit.
   ========================================================= */

const Rechner = (() => {
  const E = 'Ernährungspedia', T = 'Trainingspedia', P = 'Trainingspedia Pro';
  /** Quelle im Chat-Format (wird dort zum antippbaren Knopf) */
  const src = (b, p) => `[${b} S. ${p}]`;
  /** Quellen-Knopf für die übrigen Ansichten */
  const srcBtn = (b, p) => citeHtml(b, String(p));

  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const round = (x, step = 1) => Math.round(x / step) * step;
  const kgTxt = (x, d = 1) => `${fmtNum(x, d)} kg`;
  const kcalTxt = (x) => `${fmtNum(round(x, 10), 0)} kcal`;
  const mondayOf = (ds) => addDays(ds, -((parseDate(ds).getDay() + 6) % 7));
  const shortRange = (monday) => `${fmtDate(monday, false)}–${fmtDate(addDays(monday, 6), false)}`;
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* privat */ } };

  /* =========================================================
     KÖRPERDATEN
     ========================================================= */

  const ACTIVITY = [
    ['low', 1.2, 'Wenig aktiv', 'Sitzende Tätigkeit, kaum Bewegung im Alltag'],
    ['light', 1.375, 'Leicht aktiv', 'Überwiegend sitzend, 1–3 Trainings pro Woche'],
    ['moderate', 1.55, 'Mäßig aktiv', '3–5 Trainings pro Woche oder viel auf den Beinen'],
    ['high', 1.725, 'Sehr aktiv', '6–7 Trainings pro Woche oder körperliche Arbeit'],
    ['very', 1.9, 'Extrem aktiv', 'Schwere körperliche Arbeit und tägliches Training'],
  ];
  // Trainingsniveau nach Fortschrittstempo und empfohlene Zunahme pro Monat in % [Ernährungspedia S. 15–16]
  const LEVELS = [
    ['beginner', 'Anfänger', 'Du steigerst dich von Einheit zu Einheit', 1, 1.5],
    ['intermediate', 'Fortgeschritten', 'Du steigerst dich von Woche zu Woche bis Monat zu Monat', 0.5, 1],
    ['advanced', 'Profi', 'Du steigerst dich nur noch von Monat zu Monat bis Jahr zu Jahr', 0.5, 0.5],
  ];
  const GOALS = [['diet', 'Diät'], ['maintain', 'Halten'], ['bulk', 'Aufbau']];
  const goalName = (g) => (GOALS.find((x) => x[0] === g) || [g, ''])[1];
  const BODY_DEFAULT = { sex: '', birthYear: null, height: null, kfa: null, activity: 'moderate', goal: '', level: '', plant: false, endurance: 0 };
  const body = () => ({ ...BODY_DEFAULT, ...((data.settings && data.settings.body) || {}) });
  const ageOf = (b) => (b.birthYear ? new Date().getFullYear() - b.birthYear : null);

  /* =========================================================
     GEWICHT – immer mit Durchschnittswerten [Ernährungspedia S. 47–54]
     ========================================================= */

  const weights = () => data.weights.filter((w) => w.kg > 0).sort((a, b) => a.date.localeCompare(b.date));

  /** Aktuelles Gewicht = Schnitt der letzten 7 Tage bis zur letzten Messung */
  function weightNow() {
    const ws = weights();
    if (!ws.length) return null;
    const last = ws[ws.length - 1];
    const recent = ws.filter((w) => w.date >= addDays(last.date, -6));
    return { kg: mean(recent.map((w) => w.kg)), last: last.kg, date: last.date, n: recent.length };
  }

  /** Kalenderwochen (Mo–So) mit Messungen, neueste zuerst */
  function weekAverages(count = 8) {
    const map = new Map();
    weights().forEach((w) => {
      const m = mondayOf(w.date);
      if (!map.has(m)) map.set(m, []);
      map.get(m).push(w.kg);
    });
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, count)
      .map(([monday, ks]) => ({ monday, n: ks.length, avg: mean(ks), min: Math.min(...ks), max: Math.max(...ks) }));
  }

  /* =========================================================
     VERBRAUCH aus deinen Daten [Ernährungspedia S. 13–14]
     Gewicht gleich → Verbrauch = Ø Zufuhr; Zunahme → Zufuhr − kg/Woche × 1000;
     Abnahme → Zufuhr + kg/Woche × 1000.
     ========================================================= */

  const FULL_DAY = 800;   // Tage mit weniger kcal gelten als unvollständig getrackt

  function balance() {
    const ws = weights();
    const days = foodByDate();
    const end = addDays(todayStr(), -1);   // heute ist meist noch nicht fertig getrackt
    let info = null;
    for (const n of [3, 2]) {
      const start = addDays(end, -7 * n + 1);
      const win = (i) => ws.filter((w) => w.date >= addDays(start, 7 * i) && w.date <= addDays(start, 7 * i + 6)).map((w) => w.kg);
      const a = win(0), b = win(n - 1);
      const tracked = Object.keys(days).filter((d) => d >= start && d <= end && days[d].kcal >= FULL_DAY);
      const need = Math.ceil(7 * n * 0.7);
      info = { weeks: n, from: start, to: end, wA: a.length, wB: b.length, tracked: tracked.length, need };
      if (a.length >= 3 && b.length >= 3 && tracked.length >= need) {
        const intake = mean(tracked.map((d) => days[d].kcal));
        const perWeek = (mean(b) - mean(a)) / (n - 1);
        return { ok: true, ...info, intake, perWeek, avgA: mean(a), avgB: mean(b), maintenance: intake - perWeek * 1000 };
      }
    }
    return { ok: false, ...info };   // Stand der 2-Wochen-Prüfung
  }

  /** Startwert ohne eigene Daten: Mifflin-St-Jeor × Aktivität (nicht aus den Büchern –
      die Ernährungspedia empfiehlt dafür einen Verbrauchsrechner [S. 13]) */
  function estimate(b, kg) {
    const age = ageOf(b);
    if (!b.sex || !b.height || !age || !kg) return null;
    const bmr = 10 * kg + 6.25 * b.height - 5 * age + (b.sex === 'f' ? -161 : 5);
    const act = ACTIVITY.find((x) => x[0] === b.activity) || ACTIVITY[2];
    return { bmr, act, kcal: bmr * act[1] };
  }

  /* =========================================================
     ZIELE: Tempo, Kalorien, Makros [Ernährungspedia S. 15–30, 56–59]
     ========================================================= */

  // Maximale Abnahme pro Woche in % des Körpergewichts nach KFA [Ernährungspedia S. 17]
  const DIET_BANDS = [[5, 10, 0.5, 0.7], [10, 15, 0.7, 1.0], [15, 20, 1.0, 1.2], [20, 30, 1.2, 1.5]];
  function dietRate(kfa) {
    if (!(kfa > 0)) return null;
    const k = Math.min(30, Math.max(5, kfa));
    const [a, z, lo, hi] = DIET_BANDS.find(([x, y]) => k >= x && k <= y);
    // unteres Ende einer KFA-Spanne → unteres Ende der Rate (KFA 11 % → ca. 0,7 %)
    return { pct: Math.round((lo + (hi - lo) * (k - a) / (z - a)) * 100) / 100, band: [a, z, lo, hi] };
  }

  // Protein: Start 1,6 g/kg, je zutreffendem Faktor eine Stufe weiter [Ernährungspedia S. 30]
  const PROTEIN_STEPS = [1.6, 2.0, 2.2, 2.4, 2.8, 3.2];
  function proteinFactors(b, goal) {
    const f = [];
    const age = ageOf(b);
    if (age != null && age >= 30) f.push('Alter ab 30');
    if (b.kfa > 0 && b.kfa <= 12) f.push('Körperfett bis 12 %');
    if (goal === 'diet') f.push('Kaloriendefizit');
    if (b.plant) f.push('überwiegend pflanzliche Proteinquellen');
    if (b.endurance >= 3) f.push('intensives Ausdauertraining');
    return f;
  }

  /** Alles, was sich aus Körperdaten, Gewicht und Tagebuch berechnen lässt.
      goal überschreibt das eingetragene Ziel (z. B. „… in der Diät?“). */
  function plan(goalOverride) {
    const b = body();
    const w = weightNow();
    const kg = w ? w.kg : null;
    const goal = goalOverride || b.goal || 'maintain';
    const bal = balance();
    const est = kg ? estimate(b, kg) : null;
    const maint = bal.ok ? { kcal: bal.maintenance, src: 'data' } : est ? { kcal: est.kcal, src: 'estimate' } : null;
    const out = { b, w, kg, goal, goalSet: !!b.goal || !!goalOverride, bal, est, maint, delta: 0 };
    if (!kg) return out;

    if (goal === 'diet') {
      const r = dietRate(b.kfa);
      const pct = r ? r.pct : 0.7;
      const kgWeek = kg * pct / 100;
      out.rate = { pct, kgWeek, band: r && r.band, assumed: !r };
      out.delta = -round(kgWeek * 1000, 10);   // kg Fett × 7000 kcal ÷ 7 Tage [S. 17]
    } else if (goal === 'bulk') {
      const lv = LEVELS.find((x) => x[0] === b.level);
      const L = lv || LEVELS[1];
      const pct = (L[3] + L[4]) / 2;
      const kgMonth = kg * pct / 100;
      out.rate = { pct, kgMonth, kgWeek: kgMonth * 7 / 30, level: L, assumed: !lv };
      // 1 kg Muskel + Aufbaukosten = 2800 kcal, ÷ 30 Tage, plus 50–100 kcal Puffer [S. 58]
      out.delta = round(kgMonth * 2800 / 30 + 75, 10);
      const highFat = b.kfa > 0 && b.kfa >= (b.sex === 'f' ? 27 : 20);
      if (highFat) out.recomp = true;   // Aufbau auch ohne Überschuss möglich [S. 16]
    }

    const factors = proteinFactors(b, goal);
    const pkg = PROTEIN_STEPS[Math.min(5, factors.length)];
    const fkg = goal === 'diet' ? 0.7 : 1.0;   // Diät 0,5–0,7, Aufbau 0,7–1,2 g/kg [S. 25]
    out.protein = { perKg: pkg, g: round(kg * pkg, 5), factors };
    out.fat = { perKg: fkg, g: round(kg * fkg, 5) };
    out.water = kg / 20;   // 1 l pro 20 kg [S. 66]
    if (maint) {
      const kcal = round(maint.kcal + out.delta, 10);
      if (goal !== 'diet' && out.fat.g * 9.3 < kcal * 0.2) { out.fat.g = Math.ceil(kcal * 0.2 / 9.3 / 5) * 5; out.fat.raised = true; }   // mind. 20 % aus Fett [S. 59]
      out.kcal = kcal;
      out.carbs = { g: Math.max(0, round((kcal - out.protein.g * 4.1 - out.fat.g * 9.3) / 4.1, 5)) };
      out.fiber = [round(kcal / 100), round(kcal / 50)];   // 10–20 g je 1000 kcal [S. 25]
    }
    return out;
  }

  function goalSuggestion() {
    const p = plan();
    if (!p.kcal) return null;
    return { kcal: p.kcal, p: p.protein.g, c: p.carbs.g, f: p.fat.g };
  }

  /** Abgleich Ist-Tempo mit Ziel und Kalorienanpassung [Ernährungspedia S. 55–59] */
  function advice(p) {
    const bal = p.bal;
    if (!bal || !bal.ok || !p.kg) return null;
    const actual = bal.perWeek;
    const kcalPerKg = p.goal === 'bulk' ? 700 : 1000;   // Diät: 7000 kcal/kg ÷ 7; Aufbau: 4900 kcal/kg (Muskel/Fett je zur Hälfte) ÷ 7
    let target = 0;
    if (p.goal === 'diet') target = -p.rate.kgWeek;
    else if (p.goal === 'bulk') target = p.rate.kgWeek;
    const diff = actual - target;
    const tol = p.goal === 'maintain' ? 0.1 : Math.max(0.05, Math.abs(target) * 0.25);
    const kcal = round(Math.abs(diff) * kcalPerKg, 10);
    const carbs = round(kcal / 4.1, 5);
    if (Math.abs(diff) <= tol) return { cls: 'ok', text: 'Das passt zu deinem Ziel – mach weiter so.' };
    const wait = 'Laut Ernährungspedia erst anpassen, wenn auch die nächste Woche und der Trend nicht passen.';
    if (p.goal === 'diet') {
      return diff > 0
        ? { cls: 'warn', kcal: -kcal, text: `Du nimmst langsamer ab als geplant. ${wait} Dann die Kalorien um ca. ${fmtNum(kcal, 0)} kcal senken – am einfachsten über Kohlenhydrate (≈ ${fmtNum(carbs, 0)} g).` }
        : { cls: 'warn', kcal, text: `Du nimmst schneller ab als empfohlen – das kostet eher Muskulatur. Erhöhe die Kalorien um ca. ${fmtNum(kcal, 0)} kcal (≈ ${fmtNum(carbs, 0)} g Kohlenhydrate).` };
    }
    if (p.goal === 'bulk') {
      return diff < 0
        ? { cls: 'warn', kcal, text: `Du nimmst langsamer zu als geplant. ${wait} Dann die Kalorien um ca. ${fmtNum(kcal, 0)} kcal erhöhen – meist über Kohlenhydrate (≈ ${fmtNum(carbs, 0)} g).` }
        : { cls: 'warn', kcal: -kcal, text: `Du nimmst schneller zu als empfohlen – der Zuwachs ist dann vor allem Fett. Senke die Kalorien um ca. ${fmtNum(kcal, 0)} kcal.` };
    }
    return actual > 0
      ? { cls: 'warn', kcal: -kcal, text: `Dein Gewicht steigt um ${kgTxt(actual, 2)} pro Woche. Zum Halten etwa ${fmtNum(kcal, 0)} kcal weniger essen.` }
      : { cls: 'warn', kcal, text: `Dein Gewicht sinkt um ${kgTxt(-actual, 2)} pro Woche. Zum Halten etwa ${fmtNum(kcal, 0)} kcal mehr essen.` };
  }

  /* =========================================================
     WASSER – 1 l pro 20 kg Körpergewicht [Ernährungspedia S. 66–67]
     ========================================================= */

  const ALCOHOL = /\b(bier|pils|weizen|weissbier|radler|wein|weisswein|rotwein|sekt|prosecco|champagner|schnaps|wodka|vodka|whisky|whiskey|rum|gin|likor|cocktail|aperol|spritz|cidre|tequila|korn|obstler|ouzo|sake|alkohol)\b/;
  const waterGoal = () => { const w = weightNow(); return w ? round(w.kg / 20 * 1000, 50) : null; };

  /** Getrunkenes eines Tages: eigene Einträge + Getränke aus dem Tagebuch (ml, ohne Alkohol) */
  function waterDay(date) {
    const rec = data.water.find((w) => w.id === 'wa-' + date);
    const own = rec ? rec.ml || 0 : 0;
    const drinks = data.food
      .filter((e) => e.date === date && e.unit === 'ml' && e.amount > 0 && !ALCOHOL.test(foldText(`${e.name || ''} ${e.brand || ''}`)))
      .reduce((a, e) => a + e.amount, 0);
    return { own, drinks: Math.round(drinks), total: own + Math.round(drinks), goal: waterGoal() };
  }

  function setWater(date, ml) {
    const id = 'wa-' + date;
    let rec = data.water.find((w) => w.id === id);
    if (!rec) { rec = { id, date, ml: 0 }; data.water.push(rec); }
    rec.ml = Math.max(0, Math.min(15000, Math.round(ml)));
    touch(rec);
    save();
  }

  function waterCardHtml(date) {
    const d = waterDay(date);
    const pct = d.goal ? Math.min(100, (d.total / d.goal) * 100) : 0;
    return `<section class="panel water" id="waterCard">
      <div class="water-top">
        <span class="water-ico">${ico('drop')}</span>
        <button class="grow water-info" id="waterInfo" aria-label="Wasser: Details">
          <span class="t">Wasser</span>
          <span class="s">${d.goal ? `Ziel ${fmtNum(d.goal / 1000, 1)} l · 1 l pro 20 kg` : 'Ziel: Gewicht eintragen'}</span>
          ${d.drinks ? `<span class="s">inkl. ${fmtNum(d.drinks, 0)} ml aus dem Tagebuch</span>` : ''}
        </button>
        <b class="water-num">${fmtNum(d.total / 1000, 2)}<small>${d.goal ? ` / ${fmtNum(d.goal / 1000, 1)}` : ''} l</small></b>
      </div>
      <div class="hp water-hp"><i class="${d.goal && d.total >= d.goal ? 'done' : ''}" style="width:${pct}%"></i></div>
      <div class="water-btns">
        <button class="btn small" data-water="-250" aria-label="250 ml weniger" ${d.own ? '' : 'disabled'}>${ico('minus')}</button>
        <button class="btn small" data-water="250">${ico('plus')}250 ml</button>
        <button class="btn small" data-water="500">${ico('plus')}500 ml</button>
      </div>
    </section>`;
  }

  function bindWater(root, date) {
    const card = $('#waterCard', root);
    if (!card) return;
    $$('[data-water]', card).forEach((b) => b.onclick = () => {
      const d = waterDay(date);
      setWater(date, d.own + Number(b.dataset.water));
      const fresh = waterDay(date);
      card.outerHTML = waterCardHtml(date);
      bindWater(root, date);
      if (fresh.goal && d.total < fresh.goal && fresh.total >= fresh.goal) toast('Wasserziel erreicht');
    });
    $('#waterInfo', card).onclick = () => waterSheet(date);
  }

  function waterSheet(date) {
    const w = weightNow();
    const d = waterDay(date);
    const label = date === todayStr() ? 'heute' : fmtDate(date);
    openSheet(`${sheetHead('Wasser', 'drop')}
      <div class="panel md">
        <p>Richtwert: <b>1 Liter Flüssigkeit pro 20 kg Körpergewicht</b>${w ? ` – bei ${kgTxt(w.kg)} also <b>${fmtNum(w.kg / 20, 1)} l</b> am Tag` : ''}.</p>
        <ul>
          <li>Danach an Schweiß und Urin anpassen: etwa 5-mal am Tag Wasserlassen (ideal je einmal vor und nach dem Training), der Urin sollte hell sein.</li>
          <li>Alle nicht-alkoholischen Getränke zählen mit, auch Kaffee oder Cola Zero. Getränke aus dem Tagebuch (in ml) rechnet die App automatisch dazu.</li>
          <li>Musst du nachts oft raus, trink mehr in der ersten Tageshälfte.</li>
        </ul>
        ${srcBtn(E, 66)} ${srcBtn(E, 67)}
      </div>
      <p class="hint">${label[0].toUpperCase() + label.slice(1)}: ${fmtNum(d.own, 0)} ml eingetragen${d.drinks ? ` + ${fmtNum(d.drinks, 0)} ml Getränke aus dem Tagebuch` : ''}.</p>
      <button class="btn" id="waSet">${ico('edit')}Menge für ${esc(label)} eintragen</button>
      ${w ? '' : `<button class="btn primary" id="waWeight">${ico('scale')}Gewicht eintragen</button>`}`, () => {
      $('#waSet').onclick = () => {
        const tmp = { ml: d.own || null };
        Keypad.open({
          owner: current().view,
          fields: [{ key: 'ml', label: 'Wasser', unit: 'ml', decimals: 0, int: true, step: 250, get: () => tmp.ml, set: (x) => { tmp.ml = x == null ? null : Math.round(x); } }],
          title: () => `<b>Wasser</b> · ${esc(label)}`,
          okLabel: 'Speichern',
          onCancel: () => {},
          validate: () => (tmp.ml != null && tmp.ml > 15000 ? 'Bitte höchstens 15 000 ml' : ''),
          onDone: () => { setWater(date, tmp.ml || 0); toast('Gespeichert'); render(); },
        });
      };
      if ($('#waWeight')) $('#waWeight').onclick = () => { closeSheet(); goto('weight'); };
    });
  }

  /* =========================================================
     VOLUMEN – Sätze pro Muskel und Woche [Trainingspedia S. 33–37]
     ========================================================= */

  // [Schlüssel, Name, MV, MEV, MAV von, MAV bis, MRV] nach Dr. Mike Israetel
  const MUSCLES = [
    ['back', 'Rücken', 8, 10, 14, 22, 25],
    ['chest', 'Brust', 8, 10, 12, 20, 22],
    ['delt_front', 'Schulter vorne', 0, 0, 6, 8, 12],
    ['delt_side', 'Schulter seitlich & hinten', 0, 8, 16, 22, 26],
    ['glutes', 'Gesäß', 0, 0, 4, 12, 16],
    ['hams', 'Beinbeuger', 4, 6, 10, 16, 20],
    ['quads', 'Quadrizeps', 6, 8, 12, 18, 20],
    ['traps', 'Nacken (Trapez)', 0, 0, 12, 20, 26],
    ['biceps', 'Bizeps', 5, 8, 14, 20, 26],
    ['triceps', 'Trizeps', 4, 6, 10, 14, 18],
    ['calves', 'Waden', 6, 8, 12, 16, 20],
    ['abs', 'Bauch', 0, 0, 16, 20, 25],
  ];
  const muscle = (k) => MUSCLES.find((m) => m[0] === k);
  // Übungsname (vereinfacht geschrieben) → Hauptmuskel. Reihenfolge zählt: „Beincurl“ vor „Curl“.
  const MUSCLE_RULES = [
    ['hams', /beinbeug|beincurl|leg ?curl|hamstring|rumanisch|\brdl\b|stiff|gestreckte?s? bein|nordic|glute ham/],
    ['calves', /wade|calf|calves/],
    ['abs', /bauch|crunch|plank|sit ?up|beinheben|leg raise|knee raise|ab ?roll|ab wheel|russian twist|hollow|rumpf|\bcore\b|unterarmstutz/],
    ['traps', /shrug|nacken|trapez|schulterheb/],
    ['glutes', /hip ?thrust|glute|gesass|abdukt|beckenheb|\bpo\b|frog pump/],
    ['triceps', /trizeps|triceps|french ?press|skull|push ?down|kickback|enges bank|close ?grip|bankdips|bank dips|uberkopf|overhead ext/],
    ['biceps', /bizeps|biceps|curl|hammer/],
    ['delt_side', /seitheb|lateral|face ?pull|reverse|hintere schulter|rear delt|aufrechtes rudern|upright/],
    ['delt_front', /schulterdr|military|overhead press|\bohp\b|frontheb|front raise|arnold|nackendr|shoulder press|schulterpresse/],
    ['chest', /bankdr|bench|butterfly|fliegende|\bflys?\b|brust|chest|liegestu|push ?up|crossover|pec|\bdips\b/],
    ['back', /rudern|\brow\b|rows|latz|lat pull|pulldown|klimmz|pull ?up|chin ?up|kreuzheb|deadlift|pullover|rucken|hyperext|t ?bar|uberzug/],
    ['quads', /kniebeug|squat|beinpress|leg press|beinstreck|leg ext|ausfallschritt|lunge|hackenschmidt|hack|bulgar|step ?up|sissy|goblet/],
  ];

  function autoMuscle(name) {
    const f = ' ' + foldText(name) + ' ';
    for (const [m, rx] of MUSCLE_RULES) if (rx.test(f)) return m;
    return null;
  }
  /** Hauptmuskel einer Übung: eigene Zuordnung, sonst automatisch. null = nicht zählen, undefined = unbekannt */
  function muscleOf(name) {
    const own = (data.settings.muscles || {})[norm(name)];
    if (own) return own === 'none' ? null : own;
    return autoMuscle(name) || undefined;
  }

  function volume(days = 7, end = todayStr()) {
    const from = addDays(end, -(days - 1));
    const sets = {};
    MUSCLES.forEach((m) => { sets[m[0]] = 0; });
    const unknown = new Map();
    data.workouts.forEach((w) => {
      if (w.date < from || w.date > end) return;
      w.entries.forEach((e) => {
        const n = e.sets.filter((s) => s.r > 0).length;
        if (!n) return;
        const m = muscleOf(e.name);
        if (m && sets[m] != null) sets[m] += n;
        else if (m === undefined) {
          const u = unknown.get(norm(e.name)) || { name: e.name, n: 0 };
          u.n += n;
          unknown.set(norm(e.name), u);
        }
      });
    });
    return { sets, unknown: [...unknown.values()], from, to: end };
  }

  /** Einordnung der Satzzahl: [Klasse, Kurztext] */
  function zone(m, n) {
    const [, , mv, mev, lo, hi, mrv] = m;
    if (n >= mrv) return ['mrv', 'am MRV'];
    if (n > hi) return ['high', 'über MAV'];
    if (n >= lo) return ['mav', 'im MAV'];
    if (mev > 0 && n >= mev) return ['low', 'über MEV'];
    if (mev === 0) return ['ind', n ? 'unter MAV' : 'über Grundübungen'];
    if (n >= mv) return ['mv', 'Erhalt'];
    return ['under', 'unter MV'];
  }

  const volState = { days: 7 };

  function volRow(m, n) {
    const [, name, mv, mev, lo, hi, mrv] = m;
    const S = Math.max(mrv + 4, Math.ceil(n) + 2);
    const pc = (x) => Math.min(100, (Math.min(x, S) / S) * 100);
    const z = zone(m, n);
    const zoneSpan = (cls, a, b) => (b > a ? `<i class="${cls}" style="left:${pc(a).toFixed(1)}%;width:${(pc(b) - pc(a)).toFixed(1)}%"></i>` : '');
    return `<div class="vol-row">
      <div class="vol-top"><span class="vol-name">${name}</span><span class="vol-st ${z[0]}">${z[1]}</span><b>${fmtNum(n, 1)}</b></div>
      <div class="vol-bar">${zoneSpan('z1', mev, lo)}${zoneSpan('z2', lo, hi)}${zoneSpan('z3', hi, mrv)}${zoneSpan('z4', mrv, S)}<b style="width:${pc(n).toFixed(1)}%"></b></div>
      <div class="vol-ref">MV ${mv} · MEV ${mev} · MAV ${lo}–${hi} · MRV ${mrv}+</div>
    </div>`;
  }

  function viewVolume(el) {
    const days = volState.days;
    const v = volume(days);
    const div = days / 7;
    const any = Object.values(v.sets).some((n) => n > 0) || v.unknown.length;
    el.innerHTML = `
      <div class="seg">${[[7, 'Letzte 7 Tage'], [28, 'Ø 4 Wochen']].map(([d, l]) => `<button data-vdays="${d}" class="${d === days ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${any ? '' : `<div class="empty"><div class="big">${ico('training')}</div><p>${data.workouts.length ? 'In diesem Zeitraum gibt es kein gespeichertes Training.' : 'Sobald du ein Training gespeichert hast, siehst du hier deine Sätze pro Muskel und Woche.'}</p></div>`}
      <div class="panel vol">${MUSCLES.map((m) => volRow(m, v.sets[m[0]] / div)).join('')}</div>
      <div class="vol-legend small"><span><i class="z1"></i>über MEV</span><span><i class="z2"></i>MAV</span><span><i class="z3"></i>über MAV</span><span><i class="z4"></i>MRV</span></div>
      ${v.unknown.length ? `<span class="label">Nicht zugeordnet</span>
        ${v.unknown.map((u) => `<button class="row-item" data-assign="${esc(u.name)}"><div class="grow"><div class="t">${esc(u.name)}</div><div class="s">${u.n} ${u.n === 1 ? 'Satz' : 'Sätze'} · antippen zum Zuordnen</div></div><span class="chev">${ico('chevr')}</span></button>`).join('')}` : ''}
      <button class="btn" id="volMap">${ico('edit')}Übungen den Muskeln zuordnen</button>
      <p class="hint small">Sätze pro Muskel und Woche, gezählt nur beim Hauptmuskel einer Übung. Richtwerte nach Dr. Mike Israetel für Sätze mit 8–20 Wdh. und 1–4 Wdh. vor dem Muskelversagen. MV = Erhalt, MEV = minimal wirksam, MAV = bester Bereich, MRV = gerade noch regenerierbar. In der Diät sinkt das MRV und das MV steigt.</p>
      <p>${srcBtn(T, 34)} ${srcBtn(T, 36)} ${srcBtn(P, 47)}</p>`;
    $$('[data-vdays]', el).forEach((b) => b.onclick = () => { volState.days = Number(b.dataset.vdays); render(); });
    $$('[data-assign]', el).forEach((b) => b.onclick = () => assignSheet(b.dataset.assign));
    $('#volMap', el).onclick = mappingSheet;
  }

  function knownExercises() {
    const names = new Map();
    data.plans.forEach((p) => p.exercises.forEach((e) => names.set(norm(e.name), e.name)));
    data.workouts.forEach((w) => w.entries.forEach((e) => { if (!names.has(norm(e.name))) names.set(norm(e.name), e.name); }));
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'de'));
  }

  function mappingSheet() {
    const list = knownExercises();
    const own = data.settings.muscles || {};
    openSheet(`${sheetHead('Übungen zuordnen', 'edit')}
      <p class="hint">Gezählt wird nur der Muskel, der die Hauptarbeit leistet – beim Bankdrücken also die Brust, nicht Trizeps oder Schulter.</p>
      ${list.length ? list.map((n) => {
        const m = muscleOf(n);
        const label = m ? muscle(m)[1] : m === null ? 'nicht gezählt' : 'nicht erkannt';
        return `<button class="row-item" data-assign="${esc(n)}"><div class="grow"><div class="t">${esc(n)}</div><div class="s">${label}${own[norm(n)] ? ' · eigene Zuordnung' : ''}</div></div><span class="chev">${ico('chevr')}</span></button>`;
      }).join('') : '<p class="hint">Noch keine Übungen vorhanden.</p>'}`, (root) => {
      $$('[data-assign]', root).forEach((b) => b.onclick = () => assignSheet(b.dataset.assign, mappingSheet));
    }, { full: true });
  }

  function assignSheet(name, after) {
    const cur = (data.settings.muscles || {})[norm(name)] || '';
    const auto = autoMuscle(name);
    openSheet(`${sheetHead(esc(name), 'training')}
      <p class="hint">Welcher Muskel leistet bei dieser Übung die Hauptarbeit?</p>
      <div class="choice-list">
        <button class="choice ${!cur ? 'on' : ''}" data-mus=""><b>Automatisch</b><span>${auto ? muscle(auto)[1] : 'nicht erkannt – wird nicht gezählt'}</span></button>
        ${MUSCLES.map((m) => `<button class="choice ${cur === m[0] ? 'on' : ''}" data-mus="${m[0]}"><b>${m[1]}</b></button>`).join('')}
        <button class="choice ${cur === 'none' ? 'on' : ''}" data-mus="none"><b>Nicht zählen</b><span>z. B. Cardio, Mobilität, Aufwärmen</span></button>
      </div>`, (root) => {
      $$('[data-mus]', root).forEach((b) => b.onclick = () => {
        const map = { ...(data.settings.muscles || {}) };
        if (b.dataset.mus) map[norm(name)] = b.dataset.mus; else delete map[norm(name)];
        data.settings.muscles = map;
        touchSettings(); save();
        if (after) after(); else { closeSheet(); render(); }
      });
    }, { full: true });
  }

  /* =========================================================
     DELOAD – alle 4–8 Wochen, reaktiv bei Anzeichen [Trainingspedia S. 56–67]
     ========================================================= */

  function trainingStreak() {
    const per = new Map();
    data.workouts.forEach((w) => {
      const m = mondayOf(w.date);
      per.set(m, (per.get(m) || 0) + w.entries.reduce((a, e) => a + e.sets.length, 0));
    });
    const thisMon = mondayOf(todayStr());
    const cur = per.get(thisMon) ? 1 : 0;
    const full = [];   // abgeschlossene Wochen ohne Lücke, neueste zuerst
    for (let m = addDays(thisMon, -7); per.get(m) && full.length < 60; m = addDays(m, -7)) full.push({ monday: m, sets: per.get(m) });
    if (!full.length) return { weeks: cur, deload: null };
    const sorted = full.map((x) => x.sets).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const i = full.findIndex((x) => x.sets < median * 0.6);   // deutlich leichtere Woche = Deload
    return { weeks: cur + (i < 0 ? full.length : i), deload: i >= 0 ? full[i].monday : null };
  }

  const DELOAD_HIDE = 'fightclub-deload-hide';
  function deloadHintHtml() {
    const s = trainingStreak();
    if (s.weeks < 6 || lsGet(DELOAD_HIDE) === mondayOf(todayStr())) return '';
    return `<div class="panel tip" id="deloadTip">
      <span class="tip-ico">${ico('info')}</span>
      <div class="grow">
        <b>Zeit für einen Deload?</b>
        <p>Seit <b>${s.weeks} Wochen</b> trainierst du ohne leichtere Woche. Die Trainingspedia empfiehlt alle 4–8 Wochen einen Deload: etwa 7 Tage mit rund halbem Volumen – früher, wenn Kraft, Schlaf oder Motivation nachlassen.</p>
        ${srcBtn(T, 57)} ${srcBtn(T, 60)}
      </div>
      <button class="ibtn ghost" id="deloadHide" aria-label="Hinweis für diese Woche ausblenden">${ico('x')}</button>
    </div>`;
  }
  function bindDeload(root) {
    const b = $('#deloadHide', root);
    if (b) b.onclick = () => { lsSet(DELOAD_HIDE, mondayOf(todayStr())); const t = $('#deloadTip', root); if (t) t.remove(); };
  }

  /* =========================================================
     KRAFT: 1RM [Trainingspedia S. 75], Aufwärmen [Trainingspedia Pro S. 26]
     ========================================================= */

  const epley = (w, r) => (r <= 1 ? w : w * (1 + r / 30));
  const brzycki = (w, r) => (r <= 1 ? w : w * 36 / (37 - r));
  const lander = (w, r) => (r <= 1 ? w : (100 * w) / (101.3 - 2.67123 * r));
  /** Bester 1RM-Schätzwert (Epley) aus Sätzen bis 10 Wdh. – sonst aus allen Sätzen */
  function e1rm(sets) {
    const valid = (sets || []).filter((s) => s.w > 0 && s.r >= 1);
    const ok = valid.filter((s) => s.r <= 10);
    const use = ok.length ? ok : valid;
    return use.length ? Math.max(...use.map((s) => epley(s.w, s.r))) : 0;
  }

  const WARM_HEAVY = [[10, 20], [8, 40], [6, 60], [4, 80], [1, 90]];
  const WARM_LIGHT = [[10, 30], [7, 60], [3, 90]];
  const plate = (w) => (w >= 20 ? round(w, 2.5) : Math.round(w));
  function warmup(work, reps) {
    const heavy = !(reps >= 10);
    return { heavy, sets: (heavy ? WARM_HEAVY : WARM_LIGHT).map(([r, pct]) => ({ r, pct, w: work ? plate((work * pct) / 100) : null })) };
  }

  /** Arbeitsgewicht einer Übung: aus dem laufenden Training, sonst vom letzten Mal */
  function workSet(entry) {
    const pick = (sets) => {
      const ws = (sets || []).filter((s) => s.w > 0);
      if (!ws.length) return null;
      const w = Math.max(...ws.map((s) => s.w));
      return { w, r: (ws.find((s) => s.w === w) || {}).r || null };
    };
    const now = pick(entry.sets);
    if (now) return now;
    const last = lastEntryFor(entry.name);
    return last ? pick(last.entry.sets) : null;
  }

  function warmupSheet(entry, first = true) {
    const ws = workSet(entry);
    const st = { first, work: ws ? ws.w : null, reps: ws ? ws.r : null };
    const content = () => {
      if (!st.work) return '<p>Trag zuerst ein Arbeitsgewicht ein – dann rechne ich dir die Aufwärmsätze aus.</p>';
      if (!st.first) {
        return `<p>Bei allen weiteren Übungen reichen <b>1–2 Sätze à 4–8 Wiederholungen</b> mit 50–70 % des Arbeitsgewichts – sofern Muskeln und Gelenke schon vorher belastet wurden:</p>
          <div class="warm-list"><div class="warm-row"><span class="nr">1</span><span>4–8 ×</span><b>${kgTxt(plate(st.work * 0.5), 2)}</b><span class="hint">50 %</span></div>
          <div class="warm-row"><span class="nr">2</span><span>4–8 ×</span><b>${kgTxt(plate(st.work * 0.7), 2)}</b><span class="hint">70 %</span></div></div>`;
      }
      const w = warmup(st.work, st.reps);
      return `<p>${w.heavy ? 'Schweres Gewicht (4–8 Wdh.)' : 'Leichtes Gewicht (ab 10 Wdh.)'} – danach geht es mit den Arbeitssätzen los:</p>
        <div class="warm-list">${w.sets.map((s, i) => `<div class="warm-row"><span class="nr">${i + 1}</span><span>${s.r} ×</span><b>${kgTxt(s.w, 2)}</b><span class="hint">${s.pct} %</span></div>`).join('')}</div>`;
    };
    const draw = (root) => {
      $('#warmBody', root).innerHTML = content();
      $('#warmW', root).textContent = st.work ? kgTxt(st.work, 2) + (st.reps ? ` × ${st.reps}` : '') : '–';
      $$('[data-wfirst]', root).forEach((b) => b.classList.toggle('on', (b.dataset.wfirst === '1') === st.first));
    };
    openSheet(`${sheetHead(`Aufwärmen · ${esc(entry.name)}`, 'zap')}
      <div class="seg"><button data-wfirst="1">Erste Übung</button><button data-wfirst="0">Weitere Übung</button></div>
      <div class="warm-work"><span class="hint">Arbeitsgewicht</span><button class="ibtn" data-wstep="-2.5" aria-label="2,5 kg weniger">${ico('minus')}</button><b id="warmW"></b><button class="ibtn" data-wstep="2.5" aria-label="2,5 kg mehr">${ico('plus')}</button></div>
      <div id="warmBody"></div>
      <p class="hint small">Behandle Aufwärmsätze wie Arbeitssätze – gleiche saubere Technik. Ist dir kalt, wärm dich vorher zusätzlich allgemein auf. Aufwärmsätze zählen nicht zum Trainingsvolumen.</p>
      <p>${srcBtn(P, 26)}</p>`, (root) => {
      $$('[data-wfirst]', root).forEach((b) => b.onclick = () => { st.first = b.dataset.wfirst === '1'; draw(root); });
      $$('[data-wstep]', root).forEach((b) => b.onclick = () => { st.work = Math.max(2.5, (st.work || 20) + Number(b.dataset.wstep)); draw(root); });
      draw(root);
    });
  }

  /* =========================================================
     AUSWERTUNGEN für die Ansichten
     ========================================================= */

  /** Profil: Richtwerte nach den Büchern */
  function valuesHtml() {
    const p = plan();
    if (!p.kg) return `<p class="hint">Trag dein Körpergewicht ein (Fortschritt → Körpergewicht) – dann rechnet die App Wasserbedarf, Kalorien und Makros nach der Ernährungspedia aus.</p>`;
    const rows = [[ico('drop'), 'Wasser', `${fmtNum(p.water, 1)} l`, '1 l pro 20 kg']];
    if (p.maint) rows.push([ico('zap'), 'Verbrauch', kcalTxt(p.maint.kcal), p.maint.src === 'data' ? 'aus deinen Daten' : 'Schätzung']);
    if (p.kcal) rows.push([ico('target'), `Ziel ${goalName(p.goal)}`, kcalTxt(p.kcal), p.rate ? (p.goal === 'diet' ? `bis −${kgTxt(p.rate.kgWeek, 2)}/Woche` : `+${kgTxt(p.rate.kgMonth, 2)}/Monat`) : 'Gewicht halten']);
    rows.push([ico('food'), 'Protein', `${fmtNum(p.protein.g, 0)} g`, `${fmtNum(p.protein.perKg, 1)} g/kg`]);
    if (p.kcal) rows.push([ico('calc'), 'Fett · KH', `${fmtNum(p.fat.g, 0)} · ${fmtNum(p.carbs.g, 0)} g`, `Ballaststoffe ${p.fiber[0]}–${p.fiber[1]} g`]);
    return `<div class="vals">${rows.map(([i, k, v, s]) => `<div class="val-row">${i}<div class="grow"><div class="t">${k}</div><div class="s">${s}</div></div><b>${v}</b></div>`).join('')}</div>
      ${p.kcal ? `<button class="btn small" id="valsApply">${ico('check')}Als Tagesziele übernehmen</button>` : `<p class="hint small">Für Kalorien und Makros fehlen noch Körperdaten (Geschlecht, Geburtsjahr, Größe) – oder 2 Wochen Gewicht und Tagebuch.</p>`}
      <p class="hint small">Berechnet mit den Formeln der Ernährungspedia${p.maint && p.maint.src === 'estimate' ? '; der Verbrauch ist ein Startwert per Schätzformel und wird genauer, sobald 2 Wochen Gewicht und Tagebuch vorliegen' : ''}.</p>`;
  }

  /** Ernährung → Statistik: Verbrauch & Tempo */
  function balanceHtml() {
    const p = plan();
    const bal = p.bal;
    let html = '';
    if (bal.ok) {
      const adv = advice(p);
      html = `<div class="bal-top"><div class="grow"><div class="hint">Dein Verbrauch</div><div class="num readout">${withUnit(kcalTxt(bal.maintenance))}</div>
          <div class="hint small">aus ${bal.weeks} Wochen Gewicht und Tagebuch</div></div></div>
        <div class="bal-lines">
          <div><span>Ø Zufuhr</span><b>${kcalTxt(bal.intake)}</b></div>
          <div><span>Gewicht</span><b>${fmtSigned(bal.perWeek, 2)} kg/Woche</b></div>
          ${p.rate ? `<div><span>Ziel (${goalName(p.goal)})</span><b>${p.goal === 'diet' ? '−' : '+'}${fmtNum(p.rate.kgWeek, 2)} kg/Woche</b></div>` : p.goalSet ? '<div><span>Ziel</span><b>Halten</b></div>' : ''}
        </div>
        ${adv ? `<div class="bal-advice ${adv.cls}">${esc(adv.text)}</div>` : ''}`;
    } else {
      html = `<p>Sobald du <b>2 Wochen</b> regelmäßig wiegst (mind. 3× pro Woche) und an mindestens 10 von 14 Tagen vollständig trackst, berechnet die App hier deinen echten Verbrauch – mit der Methode der Ernährungspedia.</p>
        <p class="hint small">Bisher: ${bal.wA} + ${bal.wB} Wiegungen in den beiden Wochen · ${bal.tracked} von 14 Tagen getrackt (ab ${FULL_DAY} kcal).</p>
        ${p.est ? `<p class="hint small">Startwert per Schätzformel: <b>${kcalTxt(p.est.kcal)}</b> (Grundumsatz ${kcalTxt(p.est.bmr)} × ${fmtNum(p.est.act[1], 3)} für „${p.est.act[2]}“).</p>` : ''}`;
    }
    return `<span class="label">Verbrauch & Tempo</span>
      <div class="panel balance">${html}
        <p class="cites">${srcBtn(E, 13)} ${srcBtn(E, 55)}</p>
        <button class="btn small" id="balGoals">${ico('target')}Tagesziele</button>
      </div>`;
  }
  function bindBalance(root) {
    const b = $('#balGoals', root);
    if (b) b.onclick = () => goalsSheet({ suggest: true });
  }

  /** Fortschritt → Körpergewicht: Wochenschnitte [Ernährungspedia S. 47–54] */
  function weekAvgHtml() {
    const wk = weekAverages(8);
    if (!wk.length) return '';
    const goal = body().goal;
    const invert = goal !== 'bulk';
    const thisMon = mondayOf(todayStr());
    const rows = wk.map((w, i) => {
      const prev = wk[i + 1] && wk[i + 1].monday === addDays(w.monday, -7) ? wk[i + 1] : null;
      const d = prev ? w.avg - prev.avg : null;
      const cls = d == null || Math.abs(d) < 0.05 || goal === 'maintain' || !goal ? '' : (invert ? d < 0 : d > 0) ? 'up' : 'down';
      return `<div class="wk-row"><span class="wk-date">${shortRange(w.monday)}${w.monday === thisMon ? ' <small>läuft</small>' : ''}</span>
        <b>${fmtNum(w.avg, 1)}</b><span class="wk-d ${cls}">${d == null ? '' : fmtSigned(d, 1)}</span><span class="wk-n">${w.n}×</span></div>`;
    }).join('');
    return `<span class="label">Wochenschnitt</span>
      <div class="panel weeks"><div class="wk-row head"><span>Woche</span><span>Ø kg</span><span>±</span><span>Werte</span></div>${rows}</div>
      <p class="hint small">Wiege dich täglich unter gleichen Bedingungen – morgens nach der Toilette, nüchtern, gleiche Waage – und vergleiche ganze Wochen miteinander. Einzelne Tage schwanken durch Wasser; in der Diät hilft auch der Blick auf die Tiefstwerte, im Aufbau auf die Höchstwerte.</p>
      <p>${srcBtn(E, 47)} ${srcBtn(E, 52)}</p>`;
  }

  /* =========================================================
     TRAININGSAUSWERTUNG – Häufigkeit, Volumen, Progression, Deload
     Empfehlungen nach Trainingspedia (S. 14, 34–37, 48, 57–62, 72, 94)
     und Trainingspedia Pro (S. 7–8, 12–13, 21–22, 46–47)
     ========================================================= */

  const repSets = (e) => (e.sets || []).filter((s) => s.r > 0);
  const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
  const pctTxt = (x, d = 0) => `${fmtNum(x * 100, d)} %`;
  const STATUS = { neu: 'erst eine Einheit', steigt: 'steigt', haelt: 'hält', stagniert: 'stagniert', sinkt: 'sinkt' };

  /** Verlauf einer Übung (älteste Einheit zuerst): Veränderung, letzter Bestwert, Einordnung.
      Mit Gewicht zählt das geschätzte 1RM (Epley, Sätze bis 10 Wdh.), ohne Gewicht die beste Wiederholungszahl. */
  function exerciseTrend(rows) {
    const weighted = rows.some((r) => r.e1rm > 0);
    const list = weighted ? rows.filter((r) => r.e1rm > 0) : rows;
    const val = (r) => (weighted ? r.e1rm : r.maxReps);
    const n = list.length;
    const out = { n, weighted, unit: weighted ? 'kg' : 'Wdh.', last: list[n - 1] };
    if (n < 2) return { ...out, status: 'neu', change: 0 };
    const k = n >= 6 ? 2 : 1;   // Anfang und Ende gemittelt, damit ein einzelner Ausreißer nicht täuscht
    const a = mean(list.slice(0, k).map(val));
    const b = mean(list.slice(-k).map(val));
    let best = val(list[0]), bestI = 0;
    list.forEach((r, i) => { if (i && val(r) > best * 1.005) { best = val(r); bestI = i; } });   // neuer Bestwert: mehr als 0,5 % darüber
    const since = n - 1 - bestI;
    const daysSince = daysBetween(list[bestI].date, list[n - 1].date);
    const spanDays = daysBetween(list[0].date, list[n - 1].date);
    const change = a ? (b - a) / a : 0;
    let status = 'haelt';
    if (change <= -0.03) status = 'sinkt';
    else if (since >= 3 && daysSince >= 14) status = 'stagniert';
    else if (change >= 0.02) status = 'steigt';
    return { ...out, a, b, best, change, since, daysSince, spanDays, perWeek: spanDays >= 7 ? change / (spanDays / 7) : null, status };
  }

  /** Kennzahlen der letzten „weeks“ Kalenderwochen (inklusive der laufenden) */
  function analyzeTraining(weeks = 8) {
    weeks = Math.max(2, Math.min(52, Math.round(Number(weeks)) || 8));
    const today = todayStr();
    const thisMon = mondayOf(today);
    const from = addDays(thisMon, -7 * (weeks - 1));
    const all = sortedWorkouts().filter((w) => w.date <= today && w.entries.some((e) => repSets(e).length));   // neueste zuerst
    const inWin = all.filter((w) => w.date >= from).reverse();   // älteste zuerst
    const firstEver = all.length ? all[all.length - 1].date : null;
    const setsOf = (w) => w.entries.reduce((n, e) => n + repSets(e).length, 0);

    const weekList = Array.from({ length: weeks }, (_, i) => {
      const monday = addDays(thisMon, -7 * (weeks - 1 - i));
      const list = inWin.filter((w) => mondayOf(w.date) === monday);
      return { monday, sessions: list.length, sets: list.reduce((n, w) => n + setsOf(w), 0), current: monday === thisMon };
    });
    // Schnitt aus den letzten (bis zu 4) abgeschlossenen Wochen seit dem ersten Training
    const done = weekList.filter((w) => !w.current && firstEver && addDays(w.monday, 6) >= firstEver).slice(-4);
    const ref = done.length ? done : weekList.filter((w) => w.current);
    const perWeek = mean(ref.map((w) => w.sessions)) || 0;

    // Sätze und Einheiten pro Muskel und Woche (nur der Hauptmuskel zählt)
    const vFrom = ref[0].monday;
    const vTo = done.length ? addDays(ref[ref.length - 1].monday, 6) : today;
    const sets = {}, hits = {};
    MUSCLES.forEach((m) => { sets[m[0]] = 0; hits[m[0]] = 0; });
    const unknown = new Map();
    all.forEach((w) => {
      if (w.date < vFrom || w.date > vTo) return;
      const seen = new Set();
      w.entries.forEach((e) => {
        const n = repSets(e).length;
        if (!n) return;
        const m = muscleOf(e.name);
        if (m && sets[m] != null) { sets[m] += n; seen.add(m); } else if (m === undefined) unknown.set(norm(e.name), e.name);
      });
      seen.forEach((m) => { hits[m] += 1; });
    });
    const nW = ref.length;
    const muscles = MUSCLES.map((m) => {
      const n = sets[m[0]] / nW;
      const z = zone(m, n);
      return { key: m[0], name: m[1], sets: n, freq: hits[m[0]] / nW, mv: m[2], mev: m[3], lo: m[4], hi: m[5], mrv: m[6], zone: z[0], zoneText: z[1] };
    });

    // Übungen im Zeitraum
    const byEx = new Map();
    inWin.forEach((w) => w.entries.forEach((e) => {
      const rs = repSets(e);
      if (!rs.length) return;
      const weighted = rs.filter((s) => s.w > 0);
      const top = weighted.length ? weighted.reduce((x, s) => (s.w > x.w || (s.w === x.w && s.r > x.r) ? s : x)) : rs.reduce((x, s) => (s.r > x.r ? s : x));
      const k = norm(e.name);
      const x = byEx.get(k) || { name: e.name, rows: [] };
      x.rows.push({ date: w.date, e1rm: e1rm(rs), maxReps: Math.max(...rs.map((s) => s.r)), top, sets: rs.length });
      byEx.set(k, x);
    }));
    const exercises = [...byEx.values()]
      .map((x) => ({ name: x.name, rows: x.rows, muscle: muscleOf(x.name), ...exerciseTrend(x.rows) }))
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'de'));

    const reps = inWin.flatMap((w) => w.entries.flatMap((e) => repSets(e).filter((s) => s.w > 0).map((s) => s.r)));
    const repShare = reps.length ? { n: reps.length, low: reps.filter((r) => r < 5).length / reps.length, mid: reps.filter((r) => r >= 5 && r <= 15).length / reps.length, high: reps.filter((r) => r > 15).length / reps.length } : null;
    const notes = [];
    [...inWin].reverse().forEach((w) => w.entries.forEach((e) => { if (e.note && notes.length < 6) notes.push({ date: w.date, name: e.name, text: String(e.note).slice(0, 160) }); }));

    const b = body();
    const lv = LEVELS.find((x) => x[0] === b.level);
    const bal = balance();
    return {
      weeks, from, today, sessions: inWin.length, sets: inWin.reduce((n, w) => n + setsOf(w), 0), perWeek, refWeeks: nW, partial: !done.length,
      weekList, muscles, unknown: [...unknown.values()], exercises, repShare, notes, streak: trainingStreak(),
      goal: b.goal || '', level: lv ? lv[1] : '', weightTrend: bal.ok ? bal.perWeek : null, firstEver, spanDays: firstEver ? daysBetween(firstEver, today) : 0,
    };
  }

  /** Empfehlungen nach den Büchern (Markdown mit Quellen), wichtigste zuerst */
  function trainingAdvice(a) {
    const out = [];
    const list = (xs) => xs.join(', ');
    /** Höchstens 4 nennen, den Rest zusammenfassen (bleibt auf dem Handy lesbar) */
    const some = (xs) => (xs.length > 4 ? `${list(xs.slice(0, 4))} und ${xs.length - 4} weitere` : list(xs));
    if (!a.sessions) {
      out.push(`In den letzten ${a.weeks} Wochen ist kein Training gespeichert. Wähle einen Plan, der zu deiner Zeit passt: bis 3 Einheiten pro Woche Ganzkörper, 4–5 Push/Pull oder Oberkörper/Unterkörper, 6 auch Push/Pull/Beine ${src(P, 8)}. Am wichtigsten ist ein Plan, den du langfristig durchziehst.`);
      return out;
    }
    const diet = a.goal === 'diet';
    if (a.perWeek < 2) out.push(`Du trainierst im Schnitt **${fmtNum(a.perWeek, 1)}-mal pro Woche**. Für den besten Muskelaufbau jeden Muskel **2–3-mal pro Woche** belasten ${src(T, 94)} – mit 2–3 Einheiten am besten als Ganzkörperplan ${src(P, 8)}.`);

    const stag = a.exercises.filter((x) => x.status === 'stagniert');
    const down = a.exercises.filter((x) => x.status === 'sinkt' && x.n >= 3);
    if (stag.length || down.length) {
      const names = [...stag.map((x) => `${x.name} (seit ${x.since} Einheiten kein neuer Bestwert)`), ...down.map((x) => `${x.name} (${fmtSigned(x.change * 100, 0)} %)`)];
      let t = `**Stagnation**: ${some(names)}. `;
      t += a.level === 'Anfänger'
        ? `Als Anfänger bei Stagnation das Gewicht um **10 %** senken und von dort wieder von Einheit zu Einheit steigern ${src(T, 57)}.`
        : `Nach der Trainingspedia Pro gibt es zwei Fälle: Fühlst du dich dabei **unterfordert**, trainierst du zu wenig – dann mehr bzw. härter trainieren, z. B. **+1 Satz pro Übung und Einheit** ${src(P, 21)}. Fühlst du dich **überfordert**, ist es zu viel – dann das Volumen senken ${src(P, 12)} ${src(P, 13)}.`;
      if (a.streak.weeks >= 4) t += ` Nach ${a.streak.weeks} Wochen ohne leichtere Woche kann auch Erschöpfung dahinterstecken: Stagnation nach Wochen mit Fortschritt ist ein Zeichen für Overreaching ${src(T, 48)} – dann zuerst ein Deload.`;
      if (diet) t += ` In der Diät ist es schon ein Erfolg, die Kraft zu halten – das Training anfangs kaum ändern ${src(P, 46)}.`;
      out.push(t);
    }

    const under = a.muscles.filter((m) => m.mev > 0 && m.sets > 0 && m.sets < m.mev).sort((x, y) => x.sets / x.mev - y.sets / y.mev);
    const none = a.muscles.filter((m) => m.mev > 0 && m.sets === 0);
    const over = a.muscles.filter((m) => m.sets >= m.mrv);
    const once = a.muscles.filter((m) => m.sets >= Math.max(4, m.mev) && m.freq > 0 && m.freq < 1.5);
    if (under.length) out.push(`**Zu wenig Volumen** (unter dem MEV): ${some(under.map((m) => `${m.name} ${fmtNum(m.sets, 1)} Sätze pro Woche (MEV ${m.mev}, MAV ${m.lo}–${m.hi})`))} ${src(T, 34)}. Steigere schrittweise um **1 Satz pro Übung und Einheit** ${src(P, 21)} – Ziel ist zunächst der untere MAV-Bereich ${src(T, 36)}.`);
    if (over.length) out.push(`**Am oder über dem MRV**: ${some(over.map((m) => `${m.name} ${fmtNum(m.sets, 1)} Sätze pro Woche (MRV ${m.mrv})`))}. Mehr ist dort kaum regenerierbar – 1 Satz pro Übung und Einheit weniger ${src(P, 21)} oder einen Deload einplanen ${src(T, 60)}.${diet ? ` In der Diät sinkt das MRV zusätzlich ${src(P, 47)}.` : ''}`);
    if (once.length) out.push(`${some(once.map((m) => m.name))} trainierst du nur etwa **einmal pro Woche** – verteile die Sätze besser auf 2–3 Einheiten ${src(T, 94)}. Solange es bei einmal bleibt, Volumenänderungen dort mit dem Faktor 2–3 multiplizieren ${src(P, 22)}.`);
    if (none.length) out.push(`**Nicht trainiert**: ${some(none.map((m) => m.name))}${a.unknown.length ? ` – oder die Übungen dafür sind noch keinem Muskel zugeordnet (${list(a.unknown.slice(0, 4))}; Fortschritt → Volumen)` : ''}. Richtwerte pro Woche: ${list(none.slice(0, 3).map((m) => `${m.name} MEV ${m.mev}, MAV ${m.lo}–${m.hi}`))} ${src(T, 34)}.`);

    if (a.streak.weeks >= 6) out.push(`Seit **${a.streak.weeks} Wochen** ohne leichtere Woche: Zeit für einen **Deload** – rund eine Woche ${src(T, 62)} mit etwa **halbem Volumen** ${src(T, 58)}; geplant alle 4–8 Wochen, früher bei Anzeichen von Overreaching ${src(T, 60)}.${diet ? ` In der Diät am besten mit einem Diet Break kombinieren ${src(P, 47)}.` : ''}`);
    else if (a.streak.weeks >= 4) out.push(`Seit ${a.streak.weeks} Wochen ohne leichtere Woche – plane in den nächsten Wochen einen Deload ein (alle 4–8 Wochen) ${src(T, 60)}.`);

    if (a.repShare && a.repShare.n >= 20) {
      if (a.repShare.low > 0.5) out.push(`Über die Hälfte deiner Sätze hat **unter 5 Wiederholungen**. Für Muskelaufbau haben sich 70–85 % vom 1RM bewährt ${src(T, 72)} – etwa 5–15 Wiederholungen; die Volumen-Richtwerte gelten für 8–20 Wdh. ${src(T, 34)}.`);
      else if (a.repShare.high > 0.5) out.push(`Über die Hälfte deiner Sätze hat **mehr als 15 Wiederholungen**. Bewährt haben sich 70–85 % vom 1RM ${src(T, 72)}, also eher 5–15 Wiederholungen.`);
    }
    const up = a.exercises.filter((x) => x.status === 'steigt' && x.n >= 3);
    if (up.length) out.push(`**Fortschritt**: ${list(up.slice(0, 4).map((x) => `${x.name} ${fmtSigned(x.change * 100, 0)} %`))}. Passt das Tempo zu deinem Trainingsniveau, das **Volumen beibehalten** ${src(P, 13)} – Fortgeschrittene steigern sich etwa von Woche zu Woche, Anfänger von Einheit zu Einheit ${src(T, 14)}.`);
    if (a.spanDays < 21) out.push(`Für eine belastbare Bewertung einen Plan mindestens **3–4 Wochen** durchziehen und den Fortschritt im Bereich **6–12 Wiederholungen** bei gleicher Technik beurteilen ${src(P, 7)}.`);
    if (!out.length) out.push(`Alles im Rahmen: Volumen passend, keine Stagnation. Bewerte nach jedem Zyklus (3–4 Wochen plus Deload) erneut ${src(P, 7)}.`);
    return out;
  }

  /** Auswertung als Text für die KI: Zahlen, Einordnung und die Hinweise der App */
  function trainingReport(weeks = 8) {
    const a = analyzeTraining(weeks);
    const L = [`Trainingsauswertung der letzten ${a.weeks} Kalenderwochen (${fmtDate(a.from)} bis ${fmtDate(a.today)}):`];
    if (!a.sessions) {
      L.push(`- Keine Trainings in diesem Zeitraum gespeichert${a.firstEver ? ` (letztes Training vor dem Zeitraum, erstes überhaupt am ${fmtDate(a.firstEver)})` : ' (noch gar keine Trainings)'}.`);
      return L.join('\n');
    }
    L.push(`- Einheiten: ${a.sessions} (${a.sets} Arbeitssätze), Ø ${fmtNum(a.perWeek, 1)} pro Woche (${a.partial ? 'nur laufende Woche' : `letzte ${a.refWeeks} abgeschlossene Wochen`}); erstes Training überhaupt: ${fmtDate(a.firstEver)}`);
    L.push(`- Pro Woche ab Montag (Einheiten/Sätze): ${a.weekList.map((w) => `${fmtDate(w.monday, false)} ${w.sessions}/${w.sets}${w.current ? ' (läuft)' : ''}`).join(' · ')}`);
    L.push(`- Wochen ohne Deload: ${a.streak.weeks}${a.streak.deload ? ` (letzte leichte Woche ab ${fmtDate(a.streak.deload)})` : ''}`);
    L.push(`- Ziel: ${a.goal ? goalName(a.goal) : 'nicht eingetragen'} · Trainingsniveau: ${a.level || 'nicht eingetragen'}${a.weightTrend != null ? ` · Körpergewicht ${fmtSigned(a.weightTrend, 2)} kg pro Woche` : ''}`);
    L.push(`- Sätze pro Muskel und Woche (Ø ${a.partial ? 'laufende Woche' : `${a.refWeeks} Wochen`}, nur Hauptmuskel) · Einheiten pro Woche mit dem Muskel · Einordnung nach Israetel:`);
    a.muscles.forEach((m) => L.push(`  ${m.name}: ${fmtNum(m.sets, 1)} Sätze · ${fmtNum(m.freq, 1)}× · ${m.zoneText} (MV ${m.mv}, MEV ${m.mev}, MAV ${m.lo}–${m.hi}, MRV ${m.mrv})`));
    if (a.unknown.length) L.push(`  Nicht zugeordnet (nicht gezählt): ${a.unknown.join(', ')}`);
    L.push('- Übungen (Einheiten · Verlauf im Zeitraum · letzte Einheit):');
    a.exercises.slice(0, 18).forEach((x) => {
      const t = x.last.top;
      const top = `${t.w > 0 ? `${fmtNum(t.w, 2)} kg × ` : ''}${t.r}`;
      const trend = x.n < 2 ? STATUS.neu
        : `${x.weighted ? `e1RM ${fmtNum(x.a, 1)} → ${fmtNum(x.b, 1)} kg` : `beste Wdh. ${fmtNum(x.a, 0)} → ${fmtNum(x.b, 0)}`} (${fmtSigned(x.change * 100, 1)} %${x.perWeek != null ? `, ${fmtSigned(x.perWeek * 100, 1)} % pro Woche` : ''}), ${STATUS[x.status]}${x.status === 'stagniert' ? ` seit ${x.since} Einheiten/${x.daysSince} Tagen` : ''}`;
      L.push(`  ${x.name}: ${x.n}× · ${trend} · zuletzt ${fmtDate(x.last.date)}: ${x.last.sets} Sätze, bester Satz ${top}`);
    });
    if (a.repShare) L.push(`- Wiederholungen der Sätze mit Gewicht: ${pctTxt(a.repShare.low)} unter 5 · ${pctTxt(a.repShare.mid)} 5–15 · ${pctTxt(a.repShare.high)} über 15`);
    if (a.notes.length) L.push(`- Letzte Notizen: ${a.notes.map((n) => `${fmtDate(n.date, false)} ${n.name}: „${n.text}“`).join(' · ')}`);
    L.push('- Hinweise der App nach den Büchern:');
    trainingAdvice(a).forEach((t) => L.push(`  • ${t.replace(/\*\*/g, '')}`));
    return L.join('\n');
  }

  /* =========================================================
     RATGEBER: Rechen-Antworten ohne KI
     ========================================================= */

  const fold = (q) => ' ' + foldText(q) + ' ';
  /** Gewicht und Wiederholungen aus einer Frage („100 kg × 8“, „100 kg 8 Wdh.“) */
  function parseLift(q) {
    const s = String(q).replace(/(\d),(\d)/g, '$1.$2');
    const m = /(\d+(?:\.\d+)?)\s*(?:kg)?\s*[x×*]\s*(\d{1,2})\b/i.exec(s);
    if (m) return { w: Number(m[1]), r: Number(m[2]) };
    const w = /(\d+(?:\.\d+)?)\s*(?:kg|kilo)/i.exec(s);
    const r = /(\d{1,2})\s*(?:wdh|wiederholung|reps?\b|mal\b)/i.exec(s);
    return { w: w ? Number(w[1]) : null, r: r ? Number(r[1]) : null };
  }
  /** Übung aus dem Tagebuch, die in der Frage vorkommt (längster Treffer) */
  function findExercise(q) {
    const f = fold(q);
    let best = null;
    knownExercises().forEach((n) => {
      const k = foldText(n);
      if (k.length < 3) return;
      const stemK = k.replace(/(en|n|e|s)$/, '');
      if ((f.includes(' ' + k) || f.includes(' ' + stemK)) && (!best || k.length > foldText(best).length)) best = n;
    });
    return best;
  }
  function bestSetOf(name) {
    let best = null;
    data.workouts.forEach((w) => w.entries.forEach((e) => {
      if (norm(e.name) !== norm(name)) return;
      e.sets.forEach((s) => {
        if (!(s.w > 0 && s.r >= 1 && s.r <= 10)) return;
        const v = epley(s.w, s.r);
        if (!best || v > best.v) best = { w: s.w, r: s.r, v, date: w.date };
      });
    }));
    return best;
  }
  const goalFromText = (f) => (/diat|abnehm|defizit|fettabbau|definition|\bcut/.test(f) ? 'diet' : /aufbau|zunehm|masse|bulk|uberschuss/.test(f) ? 'bulk' : /halten|erhalt/.test(f) ? 'maintain' : null);
  let ownQuestion = '';   // bei Folgefragen: die neue Frage selbst (ihr Ziel hat Vorrang)
  const goalOf = (q) => goalFromText(fold(ownQuestion)) || goalFromText(fold(q));
  const need = (what) => (what === 'weight' ? ['weight', 'Gewicht eintragen'] : ['body', 'Körperdaten eintragen']);

  function askWarmup(q) {
    let { w, r } = parseLift(q);
    let from = '';
    if (!w) {
      const ex = findExercise(q);
      const last = ex && lastEntryFor(ex);
      const ws = last && workSet({ name: ex, sets: last.entry.sets });
      if (ws) { w = ws.w; r = r || ws.r; from = ` (dein letzter Arbeitssatz bei ${ex})`; }
    }
    const wu = warmup(w, r);
    const head = w
      ? `**Aufwärmen für die erste Übung** – Arbeitsgewicht **${kgTxt(w, 2)}**${r ? ` × ${r}` : ''}${from}, ${wu.heavy ? 'schweres Gewicht (4–8 Wdh.)' : 'leichtes Gewicht (ab 10 Wdh.)'}:`
      : '**Aufwärmen für die erste Übung** (Prozent vom Arbeitsgewicht):';
    const list = wu.sets.map((s, i) => `${i + 1}. ${s.r} × ${s.w ? `**${kgTxt(s.w, 2)}** (${s.pct} %)` : `**${s.pct} %**`}`).join('\n');
    const alt = w ? '' : `\n\nBei leichterem Gewicht (ab 10 Wdh.): 10 × 30 % → 7 × 60 % → 3 × 90 %. Nenn mir dein Arbeitsgewicht, z. B. „Aufwärmen 100 kg 6 Wdh.“ – dann rechne ich es aus.`;
    const later = `Bei jeder weiteren Übung reichen 1–2 Sätze à 4–8 Wdh. mit **50–70 %**${w ? ` (${kgTxt(plate(w * 0.5), 2)} bis ${kgTxt(plate(w * 0.7), 2)})` : ''}. Behandle Aufwärmsätze wie Arbeitssätze – gleiche saubere Technik ${src(P, 26)}.`;
    return { md: `${head}\n${list}${alt}\n\n${later}` };
  }

  function askOrm(q) {
    let { w, r } = parseLift(q);
    let note = '';
    if (!(w && r)) {
      const ex = findExercise(q);
      const best = ex && bestSetOf(ex);
      if (best) { w = best.w; r = best.r; note = `Dein bester Satz bei ${ex}: ${kgTxt(w, 2)} × ${r} (${fmtDate(best.date)}).\n`; }
    }
    if (!(w && r)) {
      return { md: `Dein 1RM schätzt du aus einem Satz bis zum Muskelversagen mit **höchstens 10 Wiederholungen** ${src(T, 75)}:\n- Epley: Gewicht × (1 + Wdh. ÷ 30)\n- Brzycki: Gewicht × 36 ÷ (37 − Wdh.)\n- Lander: 100 × Gewicht ÷ (101,3 − 2,67123 × Wdh.)\n\nSchreib z. B. „1RM 100 kg 8 Wdh.“ – dann rechne ich es dir aus.` };
    }
    const vals = [['Epley', epley(w, r)], ['Brzycki', brzycki(w, r)], ['Lander', lander(w, r)]];
    const avg = mean(vals.map((v) => v[1]));
    return {
      md: `${note}**Geschätztes 1RM: ca. ${kgTxt(round(avg, 0.5), 1)}** aus ${kgTxt(w, 2)} × ${r} ${src(T, 75)}\n${vals.map(([n, v]) => `- ${n}: ${kgTxt(v, 1)}`).join('\n')}${r > 10 ? '\n\nAchtung: Über 10 Wiederholungen werden die Formeln ungenau – am besten einen schwereren Satz nehmen.' : ''}\n\nDie meisten Arbeitssätze liegen bei **70–85 % vom 1RM** – für dich ${kgTxt(plate(avg * 0.7), 1)} bis ${kgTxt(plate(avg * 0.85), 1)} ${src(T, 72)}.`,
    };
  }

  function askWater() {
    const w = weightNow();
    const base = `Richtwert: **1 Liter Flüssigkeit pro 20 kg Körpergewicht** – 60 kg → 3 l, 100 kg → 5 l ${src(E, 66)}.`;
    if (!w) return { md: `${base}\nTrag dein Gewicht ein, dann rechne ich deinen Wert aus.`, goto: need('weight') };
    const d = waterDay(todayStr());
    return {
      md: `Bei **${kgTxt(w.kg)}**${w.n > 1 ? ' (Ø der letzten Tage)' : ''} sind das **${fmtNum(w.kg / 20, 1)} Liter am Tag**. ${base}\nHeute bisher: **${fmtNum(d.total / 1000, 2)} l**${d.drinks ? ` (davon ${fmtNum(d.drinks, 0)} ml Getränke aus dem Tagebuch)` : ''}.\n- Danach an Schweiß und Urin anpassen: etwa 5-mal am Tag Wasserlassen, Urin hell ${src(E, 67)}\n- Alle nicht-alkoholischen Getränke zählen mit, auch Kaffee oder Cola Zero\n- Musst du nachts oft raus, trink mehr in der ersten Tageshälfte`,
      goto: ['water', 'Zum Wasser-Tracker'],
    };
  }

  function bodyMissing(p) {
    const b = p.b;
    const miss = [];
    if (!b.goal) miss.push('Ziel');
    if (!b.birthYear) miss.push('Geburtsjahr');
    if (!(b.kfa > 0)) miss.push('Körperfett');
    return miss;
  }

  function askProtein(q) {
    const p = plan(goalOf(q));
    const scale = `Start bei 1,6 g/kg, für jeden zutreffenden Faktor eine Stufe weiter: 1,6 → 2,0 → 2,2 → 2,4 → 2,8 → 3,2 g/kg. Faktoren: Alter ab 30, Körperfett bis 12 %, Kaloriendefizit, geringe Proteinqualität (z. B. vegan), intensives Ausdauertraining ${src(E, 30)}.`;
    const meals = `- Pro Mahlzeit etwa 40–45 g hochwertiges Protein (3–4 g Leucin) ${src(E, 29)}, verteilt auf 3–4 eiweißreiche Mahlzeiten ${src(E, 71)}\n- An Tagen mit intensivem Ausdauertraining: 5–10 g extra pro Stunde ${src(E, 30)}`;
    if (!p.kg) return { md: `${scale}\n${meals}\n\nTrag dein Gewicht ein, dann rechne ich deinen Bedarf aus.`, goto: need('weight') };
    const f = p.protein.factors;
    const miss = bodyMissing(p);
    return {
      md: `**${fmtNum(p.protein.g, 0)} g Protein am Tag** – ${fmtNum(p.protein.perKg, 1)} g pro kg bei ${kgTxt(p.kg)}${p.goal === 'diet' ? ' in der Diät' : p.goal === 'bulk' ? ' im Aufbau' : ''}.\n${scale}\n${f.length ? `Bei dir trifft zu: ${f.join(', ')}.` : 'Bei dir trifft keiner der Faktoren zu.'}\n${meals}${miss.length ? `\n\nFür eine genauere Rechnung fehlen noch: ${miss.join(', ')}.` : ''}`,
      goto: miss.length ? need('body') : ['goals-calc', 'Als Tagesziele übernehmen'],
    };
  }

  function maintText(p) {
    if (p.bal.ok) {
      const b = p.bal;
      return `**Dein Verbrauch: ca. ${kcalTxt(b.maintenance)}** – berechnet aus deinen letzten ${b.weeks} Wochen ${src(E, 13)}:\n- Ø Zufuhr: ${kcalTxt(b.intake)} (${b.tracked} getrackte Tage)\n- Gewicht (Wochenschnitt): ${fmtSigned(b.perWeek, 2)} kg pro Woche\n- Rechnung: ${fmtNum(round(b.intake, 10), 0)} ${b.perWeek > 0 ? '−' : '+'} ${fmtNum(Math.abs(b.perWeek), 2)} × 1000 = ${fmtNum(round(b.maintenance, 10), 0)} kcal`;
    }
    if (p.est) {
      return `**Geschätzter Verbrauch: ca. ${kcalTxt(p.est.kcal)}** – Startwert per Schätzformel (Grundumsatz ${kcalTxt(p.est.bmr)} × ${fmtNum(p.est.act[1], 3)} für „${p.est.act[2]}“). Das ist ergänzendes Wissen; die Ernährungspedia empfiehlt, so einen Startwert nach 1–2 Wochen mit deinen eigenen Daten zu korrigieren: Bleibt dein Gewicht gleich, ist deine Ø Zufuhr dein Verbrauch ${src(E, 13)}. Das macht die App automatisch (Ernährung → Statistik), sobald genug Daten da sind.`;
    }
    return null;
  }

  function targetText(p) {
    if (!p.kcal) return '';
    if (p.goal === 'diet') {
      return `**Ziel Diät: ca. ${kcalTxt(p.kcal)}** – höchstens ${fmtNum(p.rate.pct, 2)} % des Körpergewichts pro Woche${p.rate.assumed ? ' (Körperfett unbekannt – ich nehme 0,7 % an)' : ` bei ${fmtNum(p.b.kfa, 0)} % Körperfett`} = ${kgTxt(p.rate.kgWeek, 2)} pro Woche → Defizit ${fmtNum(-p.delta, 0)} kcal am Tag (kg × 7000 kcal ÷ 7) ${src(E, 17)}.`;
    }
    if (p.goal === 'bulk') {
      return `**Ziel Aufbau: ca. ${kcalTxt(p.kcal)}** – ${p.rate.level[1]}: ${fmtNum(p.rate.pct, 2)} % des Körpergewichts pro Monat${p.rate.assumed ? ' (Niveau nicht eingetragen – ich nehme „Fortgeschritten“ an)' : ''} = ${kgTxt(p.rate.kgMonth, 2)} pro Monat → Überschuss ${fmtNum(p.delta, 0)} kcal am Tag (kg × 2800 kcal ÷ 30 + 50–100 kcal Puffer) ${src(E, 58)}.${p.recomp ? ` Bei deinem Körperfettanteil geht Muskelaufbau auch ohne Überschuss ${src(E, 16)}.` : ''}`;
    }
    return `**Ziel Halten: ca. ${kcalTxt(p.kcal)}**${p.goalSet ? '' : ' (kein Ziel eingetragen – Diät, Halten oder Aufbau legst du in den Körperdaten fest)'}.`;
  }

  function macroText(p) {
    if (!p.kcal) return '';
    return `**Makros:** Protein **${fmtNum(p.protein.g, 0)} g** (${fmtNum(p.protein.perKg, 1)} g/kg) · Fett **${fmtNum(p.fat.g, 0)} g** (${fmtNum(p.fat.perKg, 1)} g/kg${p.fat.raised ? ', angehoben auf 20 % der Kalorien' : ''}) · Kohlenhydrate **${fmtNum(p.carbs.g, 0)} g** (der Rest) · Ballaststoffe ${p.fiber[0]}–${p.fiber[1]} g ${src(E, 25)}\nRechnung: Kalorien = 4,1 × (Protein + Kohlenhydrate) + 9,3 × Fett ${src(E, 21)}.`;
  }

  function askKcal(q) {
    const p = plan(goalOf(q));
    if (!p.kg) return { md: `So ermittelst du deinen Verbrauch nach der Ernährungspedia: 1–2 Wochen lang unter gleichen Bedingungen wiegen und tracken. Bleibt das Gewicht gleich, ist deine Ø Zufuhr dein Verbrauch; bei Zunahme ziehst du kg pro Woche × 1000 ab, bei Abnahme addierst du es ${src(E, 13)}.\nTrag dein Gewicht ein, dann rechne ich mit deinen Daten.`, goto: need('weight') };
    const m = maintText(p);
    if (!m) return { md: `Für eine Rechnung brauche ich entweder 2 Wochen Gewicht und Tagebuch (dann nach der Methode der Ernährungspedia ${src(E, 13)}) oder deine Körperdaten (Geschlecht, Geburtsjahr, Größe) für einen Startwert.`, goto: need('body') };
    return { md: [m, targetText(p), macroText(p)].filter(Boolean).join('\n\n'), goto: p.kcal ? ['goals-calc', 'Als Tagesziele übernehmen'] : need('body') };
  }

  function askMacros(q) {
    const p = plan(goalOf(q));
    const table = `Richtwerte pro kg Körpergewicht ${src(E, 25)}:\n- Aufbau: Protein 1,6–2,2 g, Fett 0,7–1,2 g\n- Diät: Protein 2,0–3,2 g, Fett 0,5–0,7 g\n- Kohlenhydrate: die restlichen Kalorien · Ballaststoffe 10–20 g je 1000 kcal · Alkohol 0 g`;
    if (!p.kg) return { md: `${table}\n\nTrag dein Gewicht ein, dann rechne ich deine Makros aus.`, goto: need('weight') };
    if (!p.kcal) return { md: `${table}\n\nFür dich: Protein **${fmtNum(p.protein.g, 0)} g**, Fett **${fmtNum(p.fat.g, 0)} g**. Für die Kohlenhydrate brauche ich deinen Verbrauch – dafür fehlen noch Körperdaten.`, goto: need('body') };
    return { md: `${macroText(p)}\n\n${targetText(p)}\n\n${table}`, goto: ['goals-calc', 'Als Tagesziele übernehmen'] };
  }

  function askRate(q) {
    const p = plan(goalOf(q));
    const tableDiet = `Diät – höchstens pro Woche ${src(E, 17)}: KFA 20–30 %: 1,2–1,5 % · 15–20 %: 1,0–1,2 % · 10–15 %: 0,7–1,0 % · 5–10 %: 0,5–0,7 % des Körpergewichts.`;
    const tableBulk = `Aufbau – pro Monat ${src(E, 15)}: Anfänger 1–1,5 % · Fortgeschrittene 0,5–1 % · Profis 0,5 % des Körpergewichts.`;
    let own = '';
    if (p.kg && p.rate && p.goal === 'diet') own = `**Für dich: bis ${kgTxt(p.rate.kgWeek, 2)} pro Woche** (${fmtNum(p.rate.pct, 2)} %${p.rate.assumed ? ', Körperfett unbekannt' : ''}).\n\n`;
    if (p.kg && p.rate && p.goal === 'bulk') own = `**Für dich: ca. ${kgTxt(p.rate.kgMonth, 2)} pro Monat** (${p.rate.level[1]}, ${fmtNum(p.rate.pct, 2)} %).\n\n`;
    const adv = advice(p);
    return { md: `${own}${tableDiet}\n${tableBulk}${adv ? `\n\nDein Ist-Tempo: ${fmtSigned(p.bal.perWeek, 2)} kg pro Woche – ${adv.text}` : ''}`, goto: p.kg ? (p.goalSet ? ['stats', 'Verbrauch & Tempo ansehen'] : need('body')) : need('weight') };
  }

  const MUSCLE_WORDS = [
    ['back', /rucken|\blat\b|latissimus/], ['chest', /brust/], ['delt_front', /vordere schulter|schulter vorn|frontdelt/],
    ['delt_side', /seitliche schulter|hintere schulter|schulter|delt/], ['glutes', /gesass|\bpo\b|glute/], ['hams', /beinbeuger|hamstring/],
    ['quads', /quadri|beinstrecker|oberschenkel|\bbeine\b/], ['traps', /nacken|trapez/], ['biceps', /bizeps/], ['triceps', /trizeps/],
    ['calves', /wade/], ['abs', /bauch|\babs\b/],
  ];

  function askVolume(q) {
    const f = fold(q);
    const v = volume(7);
    const hit = MUSCLE_WORDS.find(([, rx]) => rx.test(f));
    if (hit) {
      const m = muscle(hit[0]);
      const n = v.sets[m[0]];
      return {
        md: `**${m[1]}: MV ${m[2]} · MEV ${m[3]} · MAV ${m[4]}–${m[5]} · MRV ${m[6]}+ Sätze pro Woche** ${src(T, 34)}\nDeine letzten 7 Tage: **${n} ${n === 1 ? 'Satz' : 'Sätze'}** – ${zone(m, n)[1]}.\n- MV = Erhalt, MEV = minimal wirksam, MAV = bester Bereich für Muskelaufbau, MRV = gerade noch regenerierbar\n- Gilt für Sätze mit 8–20 Wdh. und 1–4 Wdh. vor dem Muskelversagen; gezählt wird nur der Hauptmuskel einer Übung\n- Im Zyklus steigern: MAV unten → Mitte → oben → MRV, danach Deload ${src(T, 36)}`,
        goto: ['volume', 'Volumen ansehen'],
      };
    }
    const lines = MUSCLES.map((m) => `- ${m[1]}: ${v.sets[m[0]]} (MAV ${m[4]}–${m[5]}) – ${zone(m, v.sets[m[0]])[1]}`).join('\n');
    return {
      md: `**Deine Sätze pro Muskel in den letzten 7 Tagen** – Richtwerte nach Dr. Mike Israetel ${src(T, 34)}:\n${lines}${v.unknown.length ? `\n\nNicht zugeordnet: ${v.unknown.map((u) => u.name).join(', ')}.` : ''}\n\nMAV = bester Bereich für Muskelaufbau. Insgesamt sind 5–23 schwere Sätze pro Muskel und Woche üblich ${src(T, 39)}.`,
      goto: ['volume', 'Volumen ansehen'],
    };
  }

  function askDeload() {
    const s = trainingStreak();
    const own = s.weeks ? `Du trainierst seit **${s.weeks} ${s.weeks === 1 ? 'Woche' : 'Wochen'}** ohne leichtere Woche${s.weeks >= 6 ? ' – ein Deload wäre bald sinnvoll' : ''}.\n\n` : '';
    return {
      md: `${own}Laut Trainingspedia:\n- Den Deload-Zeitraum grob vorplanen (alle **4–8 Wochen**) und darin reaktiv deloaden, sobald Anzeichen von Overreaching auftreten ${src(T, 60)}\n- Deload = leichte Woche, meist **ca. 7 Tage** mit etwa **halbem Volumen** – besser als eine komplette Pause ${src(T, 62)}\n- Anfänger brauchen kein Overreaching; ihr Deload ist eher etwas weniger Gewicht (ca. 10 %) ${src(T, 57)}\n- In der Diät den Deload am besten mit einem Diet Break verbinden ${src(P, 47)}`,
    };
  }

  function askRest() {
    return { md: `**Satzpausen** ${src(P, 27)}:\n- 1–5 Wiederholungen: **4–6 Minuten**\n- 6–20 Wiederholungen: **3–5 Minuten**\n\nWeiter erst, wenn Atem und Puls sich halbwegs normalisiert haben und du für den nächsten Satz fokussiert bist. Bei Aufwärmsätzen reicht deutlich weniger. Zeit sparen kannst du mit Supersätzen aus Übungen, die unterschiedliche Muskeln belasten.` };
  }

  function askPlan() {
    const from = addDays(mondayOf(todayStr()), -28);
    const n = data.workouts.filter((w) => w.date >= from && w.date < mondayOf(todayStr())).length;
    const per = n / 4;
    const own = n ? `Du trainierst im Schnitt **${fmtNum(per, 1)}-mal pro Woche** (letzte 4 Wochen).\n\n` : '';
    return {
      md: `${own}Planwahl nach Trainingspedia Pro ${src(P, 8)}:\n- Bis 3 Einheiten pro Woche: **Ganzkörperplan**\n- 4–5 Einheiten: **Push/Pull** oder **Oberkörper/Unterkörper**\n- 6 Einheiten: zusätzlich **Push/Pull/Beine** möglich\n\nJeden Muskel **2–3-mal pro Woche** trainieren ${src(T, 94)}. Am wichtigsten ist ein Plan, den du langfristig durchziehst.`,
    };
  }

  function askWeight() {
    const wk = weekAverages(3);
    let own = '';
    if (wk.length) {
      own = `Deine Wochenschnitte: ${wk.map((w) => `${shortRange(w.monday)}: **${kgTxt(w.avg)}** (${w.n}×)`).join(' · ')}.\n\n`;
      const p = plan();
      if (p.bal.ok) own += `Tempo der letzten ${p.bal.weeks} Wochen: **${fmtSigned(p.bal.perWeek, 2)} kg pro Woche**.\n\n`;
    }
    return {
      md: `${own}Richtig wiegen nach der Ernährungspedia ${src(E, 47)}:\n- Täglich, immer gleich: morgens, nach der Toilette, nüchtern, gleiche Waage, gleiche Kleidung\n- Wochenschnitt bilden und ganze Wochen vergleichen (diese mit der letzten; wegen Wasserschwankungen manchmal auch mit der vorletzten)\n- Trend der letzten 2–3 Werte beachten; in der Diät die Tiefstwerte, im Aufbau die Höchstwerte vergleichen ${src(E, 52)}`,
      goto: wk.length ? ['weight', 'Gewichtsverlauf ansehen'] : need('weight'),
    };
  }

  const SUPPS = [
    [/kreatin|creatin/, (kg) => `**Kreatin-Monohydrat:** 0,05–0,1 g pro kg und Tag${kg ? ` – für dich **${fmtNum(kg * 0.05, 1)}–${fmtNum(kg * 0.1, 1)} g**` : ''}; Zeitpunkt egal, keine Kur nötig`],
    [/vitamin d|\bd3\b/, (kg) => `**Vitamin D3:** 20–80 IE pro kg und Tag${kg ? ` – für dich **${fmtNum(round(kg * 20, 100), 0)}–${fmtNum(round(kg * 80, 100), 0)} IE**` : ''}, mit einer fetthaltigen Mahlzeit; nur nötig bei zu wenig Sonne`],
    [/koffein|coffein|kaffee/, (kg) => `**Koffein:** 1–3 mg/kg gegen Müdigkeit, 4–6 mg/kg zur Leistung vor dem Training${kg ? ` – für dich **${fmtNum(kg * 1, 0)}–${fmtNum(kg * 3, 0)} mg** bzw. **${fmtNum(kg * 4, 0)}–${fmtNum(kg * 6, 0)} mg**` : ''}`],
    [/omega|fischol|\bepa\b|\bdha\b/, () => '**EPA & DHA (Fischöl):** 1,2–1,8 g am Tag – unnötig, wenn du 2–3-mal pro Woche fetten Fisch isst'],
    [/beta ?alanin/, () => '**Beta-Alanin:** 3–5 g am Tag (Kraftausdauer)'],
    [/citrullin/, () => '**Citrullin-Malat:** 6–8 g vor dem Training (Pump)'],
  ];
  function askSupps(q) {
    const f = fold(q);
    const w = weightNow();
    const kg = w ? w.kg : null;
    const hits = SUPPS.filter(([rx]) => rx.test(f));
    const list = (hits.length ? hits : SUPPS).map(([, fn]) => `- ${fn(kg)}`).join('\n');
    return { md: `${hits.length ? '' : '**Sinnvolle Supplemente laut Ernährungspedia:**\n'}${list}\n\nDosierungen nach der Ernährungspedia ${src(E, 96)} ${src(E, 97)}. Mängel klärst du am besten per Blutbild beim Arzt.`, ...(kg ? {} : { goto: need('weight') }) };
  }

  /** Training auswerten – insgesamt oder für eine Übung („Wie steigere ich mein Bankdrücken?“) */
  function askTraining(q) {
    const a = analyzeTraining(8);
    const advice = trainingAdvice(a);
    // Übung aus der Frage – genau („Bankdrücken“) oder über ein Teilwort („Kreuzheben“ → „Rumänisches Kreuzheben“)
    const words = foldText(q).split(/[^a-z0-9]+/).filter((w) => w.length >= 6);
    const loose = a.exercises.find((e) => foldText(e.name).split(/[^a-z0-9]+/).some((t) => t.length >= 6 && words.some((w) => t === w || t.startsWith(w) || w.startsWith(t))));
    const ex = findExercise(q) || (loose && loose.name);
    const x = ex && a.exercises.find((e) => norm(e.name) === norm(ex));
    if (ex && !x) return { md: `**${ex}** hast du in den letzten ${a.weeks} Wochen nicht trainiert – dazu kann ich noch nichts auswerten.\n\nSo beurteilst du Fortschritt: einen Plan mindestens 3–4 Wochen durchziehen und die Leistung im Bereich 6–12 Wiederholungen bei gleicher Technik vergleichen ${src(P, 7)}.` };
    if (x) {
      const m = x.muscle ? a.muscles.find((y) => y.key === x.muscle) : null;
      const rows = x.rows.slice(-6).map((r) => `- ${fmtDate(r.date, false)}: ${r.top.w > 0 ? `${kgTxt(r.top.w, 2)} × ` : ''}${r.top.r}${x.weighted ? ` · e1RM ${kgTxt(r.e1rm, 1)}` : ''} (${r.sets} Sätze)`).join('\n');
      const head = x.n < 2 ? `**${x.name}**: erst eine Einheit in den letzten ${a.weeks} Wochen.`
        : `**${x.name}: ${STATUS[x.status]}** – ${x.weighted ? `e1RM ${kgTxt(x.a, 1)} → **${kgTxt(x.b, 1)}**` : `beste Wiederholungen ${fmtNum(x.a, 0)} → **${fmtNum(x.b, 0)}**`} (${fmtSigned(x.change * 100, 1)} %) in ${x.n} Einheiten${x.status === 'stagniert' ? `, seit ${x.since} Einheiten kein neuer Bestwert` : ''}.`;
      const tips = [];
      if (x.status === 'stagniert' || x.status === 'sinkt') {
        tips.push(a.level === 'Anfänger'
          ? `Als Anfänger: Gewicht um **10 %** senken${x.weighted ? ` (auf ca. ${kgTxt(plate(x.last.top.w * 0.9), 2)})` : ''} und wieder von Einheit zu Einheit steigern ${src(T, 57)}.`
          : `Unterfordert? Dann **+1 Satz pro Übung und Einheit** ${src(P, 21)}. Überfordert (schlechter Schlaf, wenig Motivation, Gelenke)? Dann weniger Volumen ${src(P, 12)} ${src(P, 13)}.`);
        if (a.streak.weeks >= 4) tips.push(`Seit ${a.streak.weeks} Wochen ohne Deload – Stagnation nach Wochen mit Fortschritt deutet auf Overreaching hin ${src(T, 48)}; dann zuerst eine leichte Woche mit etwa halbem Volumen ${src(T, 58)}.`);
        if (a.goal === 'diet') tips.push(`In der Diät ist es schon ein Erfolg, die Kraft zu halten ${src(P, 46)}.`);
      } else if (x.status === 'steigt') {
        tips.push(`Läuft: Volumen beibehalten, solange die Progression zu deinem Niveau passt ${src(P, 13)} – Fortgeschrittene steigern sich etwa von Woche zu Woche, Anfänger von Einheit zu Einheit ${src(T, 14)}.`);
      } else {
        tips.push(`Langfristig ist mehr Gewicht bei gleicher, sauberer Technik die beste Progression – beurteile sie im Bereich 6–12 Wiederholungen ${src(P, 7)}. Bleibt sie aus und du fühlst dich unterfordert: +1 Satz pro Übung und Einheit ${src(P, 21)}.`);
      }
      if (m) tips.push(`${m.name}: **${fmtNum(m.sets, 1)} Sätze pro Woche** (${m.zoneText}; MEV ${m.mev}, MAV ${m.lo}–${m.hi}, MRV ${m.mrv}) ${src(T, 34)}${m.freq > 0 && m.freq < 1.5 ? ` – nur etwa 1× pro Woche, besser 2–3× ${src(T, 94)}` : ''}.`);
      return { md: `${head}\n${rows}\n\n**Empfehlung nach deinen Büchern:**\n${tips.map((t) => `- ${t}`).join('\n')}`, goto: ['volume', 'Volumen ansehen'] };
    }
    if (!a.sessions) return { md: advice[0] };
    const st = (s) => a.exercises.filter((e) => e.status === s && e.n >= 2).map((e) => e.name);
    const facts = [
      `**${a.sessions} Einheiten** in ${a.weeks} Wochen, im Schnitt **${fmtNum(a.perWeek, 1)} pro Woche**`,
      st('steigt').length ? `Fortschritt: ${st('steigt').slice(0, 5).join(', ')}` : '',
      st('stagniert').concat(st('sinkt')).length ? `Stagnation: ${st('stagniert').concat(st('sinkt')).slice(0, 5).join(', ')}` : '',
      `Wochen ohne Deload: ${a.streak.weeks}`,
    ].filter(Boolean);
    return {
      md: `**Deine Trainingsauswertung** (letzte ${a.weeks} Wochen):\n${facts.map((f) => `- ${f}`).join('\n')}\n\n**Empfehlungen nach deinen Büchern:**\n${advice.slice(0, 5).map((t) => `- ${t}`).join('\n')}`,
      goto: ['volume', 'Volumen ansehen'],
    };
  }

  // Reihenfolge zählt: spezielle Fragen zuerst
  const INTENTS = [
    [/aufwarm|warm ?up|einwarm|warme? (ich )?mich|warmen/, askWarmup],
    [/\b1 ?rm\b|maximalkraft|maximalgewicht|one ?rep|wiederholungsmaximum|\be1rm\b/, askOrm],
    [/kreatin|creatin|vitamin d|\bd3\b|koffein|coffein|omega|fischol|\bepa\b|\bdha\b|beta ?alanin|citrullin|supplement|nahrungserganzung/, askSupps],
    [/(wasser|trink|flussigkeit|hydr)(?!.*(einlager|schwank|whoosh))/, askWater],
    [/protein|eiweiss|leucin/, askProtein],
    [/makro|kohlenhydrat|\bkh\b|\bcarbs?\b|nahrstoffverteil|wie viel fett|fett (soll|sollte|brauch|am tag|pro tag)|ballaststoff/, askMacros],
    [/verbrauch|grundumsatz|gesamtumsatz|erhaltungskalor|kalorienbedarf|kalorienziel|\btdee\b|defizit|uberschuss|wie viele? kalorien (soll|brauch|darf|muss|ess)|kalorien (fur|zum|beim|in der) (abnehm|zunehm|diat|aufbau|halten)/, askKcal],
    [/wie schnell|tempo|pro woche (ab|zu)nehm|(ab|zu)nehm\w* pro (woche|monat)|wie viel (kann|soll|sollte|darf) ich (ab|zu)nehmen|abnahmerate|zunahmerate/, askRate],
    [/volumen| satze\b|\bsets\b|\bmev\b|\bmrv\b|\bmav\b|satzanzahl|satzzahl/, askVolume],
    [/deload|entlastungswoche|leichte woche/, askDeload],
    [/satzpause|pausenzeit|pause zwischen|wie lange pause|pausen? (zwischen|bei|nach)|pausier/, askRest],
    [/trainingsplan|welcher plan|\bsplit\b|ganzkorper|push ?pull|oberkorper|wie oft (soll|sollte|kann|muss) ich (pro woche )?trainieren|trainingsfreq|trainingstage/, askPlan],
    [/wochenschnitt|gewichtsverlauf|mein gewicht|nehme ich (ab|zu)|wiegen|waage/, askWeight],
    [/auswert|analys|bewert|beurteil|einschatz|fortschritt|stagnier|plateau|nicht (mehr )?weiter|nicht voran|steiger\w* ich|verbesser\w* ich|wie (lauft|steht|lief|entwickelt sich) (es|mein)|mein training|meine trainings/, askTraining],
  ];

  /** Rechen-Antwort zu einer Frage oder null: { md, goto?: [ziel, text] }.
      prev: vorige Frage – für Folgefragen wie „Und im Aufbau?“ */
  function ask(q, prev) {
    const run = (text) => {
      const f = fold(text);
      for (const [rx, fn] of INTENTS) if (rx.test(f)) { const r = fn(text); if (r) return r; }
      return null;
    };
    try {
      ownQuestion = '';
      const r = run(q);
      if (r || !prev) return r;
      ownQuestion = q;
      return run(`${q} ${prev}`);
    } catch (e) {
      return null;   // Rechner-Fehler: dann nur die Bücher
    } finally {
      ownQuestion = '';
    }
  }

  function suggestions() {
    return [
      'Werte mein Training aus und gib mir Empfehlungen',
      'Wie viel Wasser sollte ich am Tag trinken?',
      'Wie hoch ist mein Kalorienverbrauch?',
      'Wie viel Protein brauche ich?',
      'Wie viele Sätze pro Woche für die Brust?',
      'Wie wärme ich mich für 100 kg Kniebeugen auf?',
    ];
  }

  /* =========================================================
     DATEN FÜR DIE KI (Werkzeuge meine_daten, trainingsverlauf)
     ========================================================= */

  function snapshot() {
    const p = plan();
    const b = p.b;
    const today = todayStr();
    const days = foodByDate();
    const act = ACTIVITY.find((x) => x[0] === b.activity);
    const lv = LEVELS.find((x) => x[0] === b.level);
    const st = data.settings;
    const v = volume(7);
    const streak = trainingStreak();
    const exercises = new Map();
    sortedWorkouts().forEach((w) => w.entries.forEach((e) => {
      const k = norm(e.name);
      const x = exercises.get(k) || { name: e.name, zuletzt: w.date, einheiten: 0, best: 0, bestSatz: '' };
      x.einheiten += 1;
      const r = e1rm(e.sets);
      if (r > x.best) { x.best = r; const s = e.sets.find((y) => y.w > 0 && epley(y.w, y.r) === r) || e.sets[0]; x.bestSatz = s ? `${fmtNum(s.w, 2)} kg × ${s.r} (${w.date})` : ''; }
      exercises.set(k, x);
    }));
    const n28 = data.workouts.filter((w) => w.date > addDays(today, -28)).length;
    const wd = waterDay(today);
    const unset = 'nicht eingetragen';
    return {
      heute: `${today} (${WEEKDAYS[parseDate(today).getDay()]})`,
      koerperdaten: {
        geschlecht: b.sex === 'm' ? 'männlich' : b.sex === 'f' ? 'weiblich' : unset,
        alter: ageOf(b) || unset,
        groesse_cm: b.height || unset,
        koerperfett_prozent: b.kfa > 0 ? b.kfa : unset,
        aktivitaet: act ? `${act[2]} (${act[3]})` : unset,
        ziel: b.goal ? goalName(b.goal) : unset,
        trainingsniveau: lv ? `${lv[1]} (${lv[2]})` : unset,
        pflanzliche_proteinquellen: !!b.plant,
        ausdauer_stunden_pro_woche: b.endurance || 0,
      },
      gewicht: p.w ? {
        aktuell_kg_schnitt_7_tage: +p.w.kg.toFixed(1),
        letzte_messung: { datum: p.w.date, kg: p.w.last },
        wochenschnitte: weekAverages(8).map((w) => ({ woche_ab: w.monday, schnitt_kg: +w.avg.toFixed(2), messungen: w.n, min: w.min, max: w.max })),
      } : unset,
      tagesziele_in_der_app: { kcal: st.kcalGoal, protein_g: st.proteinGoal, kohlenhydrate_g: st.carbsGoal, fett_g: st.fatGoal },
      ernaehrung_letzte_14_tage: Array.from({ length: 14 }, (_, i) => addDays(today, -i)).filter((d) => days[d])
        .map((d) => ({ datum: d, kcal: Math.round(days[d].kcal), protein_g: Math.round(days[d].p), kohlenhydrate_g: Math.round(days[d].c), fett_g: Math.round(days[d].f), eintraege: days[d].items.length })),
      wasser_heute: { getrunken_ml: wd.total, davon_aus_tagebuch_ml: wd.drinks, ziel_ml: wd.goal },
      berechnet_mit_den_buechern: p.kg ? {
        wasserbedarf_liter: +(p.water).toFixed(1),
        verbrauch_kcal: p.bal.ok
          ? { wert: round(p.bal.maintenance, 10), methode: `aus Gewicht und Tagebuch der letzten ${p.bal.weeks} Wochen (Ernährungspedia S. 13)`, zufuhr_schnitt: round(p.bal.intake, 10), gewicht_kg_pro_woche: +p.bal.perWeek.toFixed(2) }
          : p.est ? { wert: round(p.est.kcal, 10), methode: 'Startwert per Schätzformel Mifflin-St Jeor × Aktivitätsfaktor (nicht aus den Büchern)', grundumsatz: round(p.est.bmr, 10), faktor: p.est.act[1] } : 'zu wenig Daten (Körperdaten oder 2 Wochen Gewicht + Tagebuch fehlen)',
        ziel: p.goalSet ? goalName(p.goal) : 'kein Ziel eingetragen, gerechnet mit Halten',
        tempo: p.rate ? (p.goal === 'diet' ? `${p.rate.pct} % pro Woche = ${p.rate.kgWeek.toFixed(2)} kg/Woche${p.rate.assumed ? ' (KFA unbekannt, 0,7 % angenommen)' : ''}` : `${p.rate.pct} % pro Monat = ${p.rate.kgMonth.toFixed(2)} kg/Monat (${p.rate.level[1]}${p.rate.assumed ? ', angenommen' : ''})`) : 'halten',
        ziel_kcal: p.kcal || 'nicht berechenbar',
        protein_g: p.protein.g, protein_g_pro_kg: p.protein.perKg, protein_faktoren: p.protein.factors,
        fett_g: p.fat.g, kohlenhydrate_g: p.carbs ? p.carbs.g : 'nicht berechenbar',
        ballaststoffe_g: p.fiber ? `${p.fiber[0]}–${p.fiber[1]}` : 'nicht berechenbar',
        abgleich: advice(p) ? advice(p).text : 'noch nicht möglich',
      } : 'Körpergewicht fehlt',
      training: {
        einheiten_letzte_28_tage: n28,
        wochen_ohne_deload: streak.weeks,
        saetze_pro_muskel_letzte_7_tage: Object.fromEntries(MUSCLES.map((m) => [m[1], `${v.sets[m[0]]} (MV ${m[2]}, MEV ${m[3]}, MAV ${m[4]}–${m[5]}, MRV ${m[6]})`])),
        nicht_zugeordnete_uebungen: v.unknown.map((u) => u.name),
        uebungen: [...exercises.values()].slice(0, 20).map((x) => ({ name: x.name, zuletzt: x.zuletzt, einheiten: x.einheiten, bester_satz: x.bestSatz, e1rm_kg: +x.best.toFixed(1) })),
      },
    };
  }

  function exerciseHistory(name) {
    const q = foldText(name);
    const all = knownExercises();
    const exact = all.find((n) => foldText(n) === q);
    const loose = all.filter((n) => { const k = foldText(n); return k.includes(q) || q.includes(k); });
    const ex = exact || loose[0];
    if (!ex) return `Keine Übung „${name}“ im Trainingstagebuch. Vorhandene Übungen: ${all.join(', ') || 'keine'}.`;
    const rows = [];
    sortedWorkouts().forEach((w) => w.entries.forEach((e) => { if (norm(e.name) === norm(ex)) rows.push({ date: w.date, sets: e.sets, note: e.note }); }));
    if (!rows.length) return `„${ex}“ steht im Plan, wurde aber noch nie trainiert.`;
    const best = Math.max(...rows.flatMap((r) => r.sets.map((s) => s.w || 0)));
    const bestE = Math.max(...rows.map((r) => e1rm(r.sets)));
    const perm = getNote(ex);
    const lines = rows.slice(0, 25).map((r) => `${r.date}: ${r.sets.map((s) => `${fmtNum(s.w, 2)} kg × ${s.r}`).join(', ')} · e1RM ${fmtNum(e1rm(r.sets), 1)} kg${r.note ? ` · Notiz: ${r.note}` : ''}`);
    return [
      `Übung: ${ex}${loose.length > 1 && !exact ? ` (weitere passende: ${loose.slice(1).join(', ')})` : ''}`,
      `Einheiten: ${rows.length}, erste am ${rows[rows.length - 1].date}`,
      `Höchstes Gewicht: ${fmtNum(best, 2)} kg · bestes geschätztes 1RM (Epley, Sätze bis 10 Wdh.): ${fmtNum(bestE, 1)} kg`,
      perm ? `Dauerhafte Notiz: ${perm}` : '',
      `Hauptmuskel für die Volumenzählung: ${(() => { const m = muscleOf(ex); return m ? muscle(m)[1] : m === null ? 'wird nicht gezählt' : 'nicht zugeordnet'; })()}`,
      'Verlauf (neueste zuerst):',
      ...lines,
    ].filter(Boolean).join('\n');
  }

  /* =========================================================
     KÖRPERDATEN-DIALOG (Profil)
     ========================================================= */

  function bodySummary() {
    const b = body();
    return b.goal ? goalName(b.goal) : b.sex || b.height ? 'unvollständig' : null;
  }

  function bodySheet() {
    const b = body();
    const tmp = { ...b };
    const w = weightNow();
    const seg = (key, opts) => `<div class="seg" data-bseg="${key}">${opts.map(([v, l]) => `<button type="button" data-bval="${v}" class="${String(tmp[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const choices = (key, opts) => `<div class="choice-list" data-bseg="${key}">${opts.map(([v, l, d]) => `<button type="button" class="choice ${tmp[key] === v ? 'on' : ''}" data-bval="${v}"><b>${l}</b><span>${d}</span></button>`).join('')}</div>`;
    const num = (id, label, val, mode, ph) => `<div><label class="lbl" for="${id}">${label}</label><input class="field" id="${id}" inputmode="${mode}" autocomplete="off" value="${val == null || !val ? '' : String(val).replace('.', ',')}" placeholder="${ph}"></div>`;
    openSheet(`${sheetHead('Körperdaten', 'profile')}
      <p class="hint">Damit rechnet die App mit den Formeln deiner Bücher: Wasserbedarf, Kalorien, Makros und das Tempo von Diät oder Aufbau. Die Daten bleiben in deinem Konto.</p>
      <label class="lbl">Ziel</label>${seg('goal', GOALS)}
      <label class="lbl">Geschlecht</label>${seg('sex', [['m', 'Mann'], ['f', 'Frau']])}
      <div class="field-row">${num('bYear', 'Geburtsjahr', tmp.birthYear, 'numeric', 'z. B. 1990')}${num('bHeight', 'Größe in cm', tmp.height, 'numeric', 'z. B. 180')}</div>
      <div class="field-row">${num('bKfa', 'Körperfett in %', tmp.kfa, 'decimal', 'optional')}${num('bEnd', 'Ausdauer h/Woche', tmp.endurance || null, 'decimal', '0')}</div>
      <p class="hint small">Körperfett ist freiwillig – damit wird das Diät-Tempo genauer. Ausdauer meint intensives Training wie Laufen oder Radfahren, keine Spaziergänge.</p>
      <label class="lbl">Trainingsniveau</label>${choices('level', LEVELS)}
      <label class="lbl">Alltag & Training</label>${choices('activity', ACTIVITY.map(([v, , l, d]) => [v, l, d]))}
      <label class="lbl">Proteinquellen</label>${seg('plant', [['false', 'Gemischt / tierisch'], ['true', 'Überwiegend pflanzlich']])}
      <p class="hint small">Körpergewicht: ${w ? `${kgTxt(w.kg)} (Ø der letzten Tage)` : 'noch nicht eingetragen'} – das trägst du unter Fortschritt → Körpergewicht ein.</p>
      <button class="btn primary" id="bSave">Speichern</button>`, (root) => {
      $$('[data-bseg]', root).forEach((g) => $$('[data-bval]', g).forEach((btn) => btn.onclick = () => {
        const key = g.dataset.bseg;
        const raw = btn.dataset.bval;
        tmp[key] = key === 'plant' ? raw === 'true' : raw;
        $$('[data-bval]', g).forEach((x) => x.classList.toggle('on', x === btn));
      }));
      const read = (id) => { const s = $('#' + id, root).value.trim().replace(',', '.'); if (!s) return null; const n = Number(s); return isFinite(n) ? n : NaN; };
      $('#bSave').onclick = () => {
        const year = read('bYear'), height = read('bHeight'), kfa = read('bKfa'), end = read('bEnd');
        const now = new Date().getFullYear();
        if (year != null && (Number.isNaN(year) || year < now - 100 || year > now - 10)) { toast('Bitte ein gültiges Geburtsjahr eingeben'); return; }
        if (height != null && (Number.isNaN(height) || height < 120 || height > 230)) { toast('Bitte die Größe in cm eingeben (120–230)'); return; }
        if (kfa != null && (Number.isNaN(kfa) || kfa < 3 || kfa > 60)) { toast('Körperfett bitte zwischen 3 und 60 %'); return; }
        if (end != null && (Number.isNaN(end) || end < 0 || end > 40)) { toast('Ausdauer bitte in Stunden pro Woche (0–40)'); return; }
        data.settings.body = { ...tmp, birthYear: year ? Math.round(year) : null, height: height ? Math.round(height) : null, kfa: kfa || null, endurance: end || 0 };
        touchSettings(); save();
        blurActive();
        toast('Körperdaten gespeichert');
        closeSheet();
        render();
      };
    }, { full: true });
  }

  /* =========================================================
     NAVIGATION aus dem Ratgeber
     ========================================================= */

  function goto(target) {
    if (target === 'body') return bodySheet();
    if (target === 'goals' || target === 'goals-calc') return goalsSheet({ suggest: target === 'goals-calc' });
    if (target === 'water') { foodState.tab = 'diary'; foodState.date = todayStr(); return switchTab('food'); }
    if (target === 'stats') { foodState.tab = 'stats'; return switchTab('food'); }
    if (target === 'weight') { progressState.tab = 'weight'; return switchTab('progress'); }
    if (target === 'volume') { progressState.tab = 'volume'; return switchTab('progress'); }
    return null;
  }

  return {
    ask, suggestions, snapshot, exerciseHistory, goto, analyzeTraining, trainingAdvice, trainingReport,
    plan, e1rm, epley, warmup, waterDay, setWater, dietRate, volume, muscleOf, trainingStreak, weekAverages, goalSuggestion,
    bodySheet, bodySummary, valuesHtml, waterCardHtml, bindWater, waterSheet, balanceHtml, bindBalance, weekAvgHtml,
    viewVolume, warmupSheet, deloadHintHtml, bindDeload, MUSCLES,
  };
})();
