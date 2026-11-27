'use strict';

/* =========================================================
   WISSEN – deine drei Bücher als durchsuchbare Wissensbasis

   Die Texte (Ernährungspedia, Trainingspedia, Trainingspedia Pro) sind
   gekaufte, persönliche E-Books. Damit sie im öffentlichen GitHub-Repo
   nicht lesbar sind, liegen sie dort nur verschlüsselt (wissen/buecher.bin,
   AES-256-GCM). Mit dem Freischalt-Code wird der Schlüssel einmal auf dem
   Gerät abgeleitet und gespeichert – danach geht alles offline.

   Suche: BM25 über die Buchseiten, Umlaute egal, leichte Stammformen,
   zusammengesetzte Wörter („Wasserbedarf“ findet man mit „Wasser“) und
   Fachbegriff-Synonyme (Eiweiß = Protein, Diät = Defizit …).
   ========================================================= */

const Wissen = (() => {
  const FILE = 'wissen/buecher.bin';
  const KEY_LS = 'fightclub-wissen-key';
  const ITER = 250000;

  let kb = null;        // { v, books: [{id, title, short}], chunks: [{id, b, p, t, x}], core }
  let idx = null;
  let loading = null;
  let fileBytes = null;

  const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); };
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  /** Code wie eingetippt: Groß-/Kleinschreibung, Leerzeichen und Bindestriche egal */
  const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  async function file() {
    if (fileBytes) return fileBytes;
    const r = await fetch(FILE);
    if (!r.ok) throw new Error('Wissensdatei nicht gefunden (HTTP ' + r.status + ')');
    const u8 = new Uint8Array(await r.arrayBuffer());
    if (String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'FCW1') throw new Error('Wissensdatei unbekannt');
    fileBytes = u8;
    return u8;
  }

  function storedKey() {
    let k = null;
    try { k = localStorage.getItem(KEY_LS); } catch (e) { /* privat */ }
    return k || (data.settings && data.settings.wissenKey) || null;
  }

  async function decrypt(raw) {
    const f = await file();
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: f.subarray(20, 32) }, key, f.subarray(32));
    const text = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    return JSON.parse(text);
  }

  async function deriveKey(code) {
    const f = await file();
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(normCode(code)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: f.subarray(4, 20), iterations: ITER, hash: 'SHA-256' }, base, 256);
    return new Uint8Array(bits);
  }

  function remember(b64) {
    try { localStorage.setItem(KEY_LS, b64); } catch (e) { /* privat */ }
    // Über die Synchronisierung auch auf deinen anderen Geräten freigeschaltet
    if (data.settings.wissenKey !== b64) { data.settings.wissenKey = b64; touchSettings(); save(); }
  }

  /** Mit dem Freischalt-Code entsperren. Wirft bei falschem Code. */
  async function unlock(code) {
    if (normCode(code).length < 8) throw new Error('Der Code ist zu kurz.');
    const raw = await deriveKey(code);
    let k;
    try { k = await decrypt(raw); } catch (e) {
      if (e && e.name === 'OperationError') throw new Error('Der Code stimmt nicht.');
      throw e;
    }
    use(k);
    loading = Promise.resolve(kb);
    remember(toB64(raw));
    return kb;
  }

  /** Bücher laden, falls schon freigeschaltet (sonst null). */
  function load() {
    if (kb) return Promise.resolve(kb);
    if (loading) return loading;
    const b64 = storedKey();
    if (!b64) return Promise.resolve(null);
    loading = decrypt(fromB64(b64))
      .then((k) => { use(k); try { localStorage.setItem(KEY_LS, b64); } catch (e) { /* privat */ } return kb; })
      .catch((e) => {
        loading = null;
        // Schlüssel passt nicht (mehr) – z. B. neue Bücher-Datei: neu freischalten lassen
        if (e && e.name === 'OperationError') { try { localStorage.removeItem(KEY_LS); } catch (x) { /* egal */ } }
        throw e;
      });
    return loading;
  }

  function lock() {
    kb = null; idx = null; loading = null;
    try { localStorage.removeItem(KEY_LS); } catch (e) { /* egal */ }
    if (data.settings.wissenKey) { delete data.settings.wissenKey; touchSettings(); save(); }
  }

  /* ---------------- Suche ---------------- */

  const STOP = new Set(('der die das den dem des ein eine einer eines einem einen und oder aber doch denn weil wenn dann als wie was wer wo wann warum wieso weshalb welche welcher welches ' +
    'ich du er sie es wir ihr mich dich sich mir dir uns euch mein meine meinen meinem meiner dein deine deinen deinem deiner sein seine ihr ihre unser unsere ' +
    'ist sind war waren wird werden wurde worden bin bist sei seien hat haben habe hast hatte hatten kann kannst konnen soll sollte sollten sollst muss musst mussen darf durfen will willst wollen mochte ' +
    'auf aus bei mit nach von vor zu zum zur im in an am um fur uber unter durch gegen ohne bis seit vom beim ins ans aufs ' +
    'auch noch nur schon sehr mehr viel viele wenig wenige ja nein nicht kein keine keinen keiner dass damit so also man jeder jede jedes alle allem allen aller alles etwas immer ' +
    'gibt geht gut mal bitte eigentlich genau einfach eher ganz gerne hier dort da jetzt heute sagen sag erklar erklaren frage weiss wissen meinst denkst').split(' '));
  const SUFFIXES = ['ungen', 'heiten', 'keiten', 'ung', 'heit', 'keit', 'ern', 'em', 'en', 'er', 'es', 'e', 'n', 's'];

  function stem(w) {
    if (w.length <= 4 || /^\d/.test(w)) return w;
    for (const s of SUFFIXES) if (w.length - s.length >= 4 && w.endsWith(s)) return w.slice(0, -s.length);
    return w;
  }
  const words = (s) => foldText(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w));
  const tokens = (s) => words(s).map(stem);

  // Fachbegriffe, die in den Büchern anders heißen können (gefaltet, Stammform)
  const SYN = {
    eiweiss: ['protein'], protein: ['eiweiss'], proteine: ['eiweiss'],
    kohlenhydrat: ['carb', 'zucker'], kh: ['kohlenhydrat'], carb: ['kohlenhydrat'],
    fett: ['lipid'], wass: ['trink', 'flussigkeit'], trink: ['wass', 'flussigkeit'], flussigkeit: ['wass'],
    abnehm: ['diat', 'defizit', 'fettabbau', 'fettverlust', 'gewichtsverlust'], diat: ['defizit', 'abnehm', 'fettabbau'],
    defizit: ['diat'], zunehm: ['aufbau', 'uberschuss', 'masseaufbau'], aufbauphas: ['uberschuss', 'aufbau'],
    muskelaufbau: ['hypertrophi', 'muskelwachstum'], hypertrophi: ['muskelaufbau'],
    kalori: ['kcal', 'energi'], kcal: ['kalori'], verbrauch: ['erhaltungskalori', 'umsatz'],
    grundumsatz: ['erhaltungskalori', 'umsatz', 'kalorienverbrauch'], erhaltungskalori: ['kalorienverbrauch', 'grundumsatz'],
    satz: ['volum', 'sets'], volum: ['satz'], wiederholung: ['wdh', 'reps'], wdh: ['wiederholung'],
    pause: ['satzpaus', 'regeneration'], regeneration: ['erholung', 'schlaf'], erholung: ['regeneration'],
    deload: ['entlastung'], muskelkat: ['muskelkater'], kreatin: ['creatin'], creatin: ['kreatin'],
    alkohol: ['alkohol'], schlaf: ['regeneration'], gewicht: ['korpergewicht'], waag: ['wieg', 'gewicht'],
    wieg: ['waag'], schritt: ['neat', 'alltagsbewegung'], cardio: ['ausdauer'], ausdau: ['cardio'],
    split: ['trainingsplan', 'trainingssplit'], trainingsplan: ['split'], progression: ['steigerung', 'progressiv'],
    steiger: ['progression'], frequenz: ['haufigkeit'], intensitat: ['rir', 'rpe', 'muskelversagen'],
    versag: ['muskelversagen', 'rir'], technik: ['ausfuhrung'], ausfuhrung: ['technik'],
  };

  function use(k) {
    kb = k;
    // Erste Seite eines Kapitels (dort steht meist die Erklärung des Begriffs)
    k.chunks.forEach((c, i) => { const prev = k.chunks[i - 1]; c.first = !prev || prev.b !== c.b || prev.t !== c.t; });
    const N = k.chunks.length;
    const docs = k.chunks.map((c) => {
      const tf = new Map();
      const add = (t, w) => tf.set(t, (tf.get(t) || 0) + w);
      tokens(c.x).forEach((t) => add(t, 1));
      tokens(c.t || '').forEach((t) => add(t, 3));   // Überschrift zählt dreifach
      let len = 0;
      tf.forEach((n) => { len += n; });
      return { tf, len };
    });
    const df = new Map();
    docs.forEach((d) => d.tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
    const avg = docs.reduce((a, d) => a + d.len, 0) / Math.max(1, N);
    const idf = new Map();
    df.forEach((n, t) => idf.set(t, Math.log(1 + (N - n + 0.5) / (n + 0.5))));
    idx = { docs, idf, avg, terms: [...df.keys()], titles: k.chunks.map((c) => new Set(tokens(c.t || ''))) };
  }

  /** Begriffe aus dem Index, die zu einem Suchwort passen – mit Gewicht. */
  function expand(q) {
    const out = new Map();
    const put = (t, w) => { if (idx.idf.has(t) && (out.get(t) || 0) < w) out.set(t, w); };
    put(q, 1);
    if (q.length >= 4) {
      for (const t of idx.terms) {
        if (t === q) continue;
        if (t.startsWith(q)) put(t, 0.75);                         // Wasser → Wasserbedarf
        else if (q.length >= 5 && t.includes(q)) put(t, 0.55);     // Bedarf → Wasserbedarf
        else if (t.length >= 5 && q.startsWith(t)) put(t, 0.6);   // Proteinbedarf → Protein
      }
    }
    return out;
  }

  /** Buchseiten zu einer Frage, beste zuerst: [{chunk, score}] */
  function search(query, limit = 5, opts = {}) {
    if (!kb || !idx) return [];
    const base = [...new Set(tokens(query))];
    if (!base.length) return [];
    const groups = base.map((q) => {
      const m = expand(q);
      (SYN[q] || []).forEach((s) => expand(stem(s)).forEach((w, t) => { if ((m.get(t) || 0) < w * 0.7) m.set(t, w * 0.7); }));
      return m;
    }).filter((m) => m.size);
    if (!groups.length) return [];
    const k1 = 1.4, b = 0.7;
    const scored = [];
    idx.docs.forEach((d, i) => {
      const c = kb.chunks[i];
      if (opts.book && c.b !== opts.book) return;
      let score = 0, covered = 0, inTitle = false;
      for (const g of groups) {
        g.forEach((w, t) => { if (w >= 0.75 && idx.titles[i].has(t)) inTitle = true; });
        let best = 0;
        g.forEach((w, t) => {
          const tf = d.tf.get(t);
          if (!tf) return;
          const s = w * idx.idf.get(t) * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * d.len / idx.avg));
          if (s > best) best = s;
          score += s * 0.35;   // weitere passende Formen zählen etwas mit
        });
        if (best) { covered += 1; score += best; }
      }
      if (!score) return;
      score *= 0.4 + 0.6 * (covered / groups.length);   // Seiten, die alle Suchwörter enthalten, nach vorn
      if (inTitle && c.first) score *= 1.35;              // Kapitelanfang zum gesuchten Begriff bevorzugen
      scored.push({ chunk: c, score });
    });
    scored.sort((a, b2) => b2.score - a.score);
    return scored.slice(0, limit);
  }

  const book = (id) => (kb && kb.books.find((x) => x.id === id)) || { id, title: id, short: id };
  const chunk = (id) => (kb && kb.chunks.find((c) => c.id === id)) || null;
  const page = (bookId, p) => (kb && kb.chunks.find((c) => c.b === bookId && c.p === p)) || null;
  /** Buch über seinen Titel finden („Ernährungspedia“, „Trainingspedia Pro“ …) */
  const bookByTitle = (title) => {
    const t = foldText(title);
    return (kb && kb.books.find((x) => foldText(x.title) === t)) || null;
  };

  return {
    load, unlock, lock, search, book, chunk, page, bookByTitle, tokens,
    ready: () => !!kb,
    unlocked: () => !!kb || !!storedKey(),
    core: () => (kb && kb.core) || '',
    books: () => (kb ? kb.books : []),
  };
})();
