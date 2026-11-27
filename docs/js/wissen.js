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
  let fidx = null;     // Kernaussagen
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

  /* ---------- Seitenbilder (wie in den PDFs) ----------
     Jede Buchseite liegt als Bild verschlüsselt in wissen/seiten/<buch>-<seite>.bin:
     "FCP1" | IV (12 Byte) | AES-256-GCM(WebP) – mit demselben Schlüssel wie die Texte.
     Geladen wird erst beim Ansehen; der Service Worker hebt angesehene Seiten auf. */
  const PAGE_CACHE = 'fightclub-seiten-1';
  let imgKey = null;
  const imgUrls = new Map();   // Seite → Bild-Adresse (die letzten 16)

  async function pageKey() {
    if (imgKey) return imgKey;
    const b64 = storedKey();
    if (!b64) throw new Error('Bücher nicht freigeschaltet');
    imgKey = await crypto.subtle.importKey('raw', fromB64(b64), 'AES-GCM', false, ['decrypt']);
    return imgKey;
  }
  const pageUrl = (bookId, p) => `wissen/seiten/${bookId}-${p}.bin`;

  /** Seitenbild als Adresse für <img> */
  async function pageImage(bookId, p) {
    const id = `${bookId}-${p}`;
    if (imgUrls.has(id)) return imgUrls.get(id);
    const r = await fetch(pageUrl(bookId, p));
    if (!r.ok) throw new Error('Seite nicht gefunden (HTTP ' + r.status + ')');
    const f = new Uint8Array(await r.arrayBuffer());
    if (String.fromCharCode(f[0], f[1], f[2], f[3]) !== 'FCP1') throw new Error('Seitenbild unbekannt');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: f.subarray(4, 16) }, await pageKey(), f.subarray(16));
    const url = URL.createObjectURL(new Blob([plain], { type: 'image/webp' }));
    imgUrls.set(id, url);
    if (imgUrls.size > 16) { const [k, u] = imgUrls.entries().next().value; imgUrls.delete(k); URL.revokeObjectURL(u); }
    return url;
  }

  const pageTotal = () => (kb ? kb.books.reduce((a, b) => a + (b.pages || 0), 0) : 0);
  /** Wie viele Seitenbilder schon auf dem Gerät liegen */
  async function pagesStored() {
    if (!window.caches) return 0;
    try { return (await (await caches.open(PAGE_CACHE)).keys()).length; } catch (e) { return 0; }
  }
  /** Alle Seitenbilder für unterwegs laden. onProgress(fertig, gesamt); stop() → true bricht ab */
  async function downloadPages(onProgress, stop) {
    const list = kb ? kb.books.flatMap((b) => Array.from({ length: b.pages || 0 }, (_, i) => pageUrl(b.id, i + 1))) : [];
    const cache = window.caches ? await caches.open(PAGE_CACHE) : null;
    let done = 0, failed = 0;
    const queue = [...list];
    const worker = async () => {
      while (queue.length && !stop()) {
        const u = queue.shift();
        try {
          if (!(cache && await cache.match(u))) {
            const r = await fetch(u);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            if (cache) await cache.put(u, r.clone());
            await r.arrayBuffer();
          }
          done += 1;
        } catch (e) { failed += 1; }
        onProgress(done, list.length, failed);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return { done, failed, total: list.length };
  }

  function lock() {
    imgKey = null;
    imgUrls.forEach((u) => URL.revokeObjectURL(u));
    imgUrls.clear();
    kb = null; idx = null; fidx = null; loading = null;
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

  /** Suchindex (BM25) über beliebige Einträge: Text + Überschrift (zählt dreifach) */
  function buildIndex(items, textOf, titleOf) {
    const N = items.length;
    const docs = items.map((it) => {
      const tf = new Map();
      const add = (t, w) => tf.set(t, (tf.get(t) || 0) + w);
      tokens(textOf(it)).forEach((t) => add(t, 1));
      tokens(titleOf(it) || '').forEach((t) => add(t, 3));
      let len = 0;
      tf.forEach((n) => { len += n; });
      return { tf, len };
    });
    const df = new Map();
    docs.forEach((d) => d.tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
    const avg = docs.reduce((a, d) => a + d.len, 0) / Math.max(1, N);
    const idf = new Map();
    df.forEach((n, t) => idf.set(t, Math.log(1 + (N - n + 0.5) / (n + 0.5))));
    return { items, docs, idf, avg, terms: [...df.keys()], titles: items.map((it) => new Set(tokens(titleOf(it) || ''))) };
  }

  /* Kernaussagen: die zusammengefassten Formeln und Regeln der Bücher (sauberer Text mit
     Quellen) – je Aufzählungspunkt eine Aussage, mit Thema und Buch. */
  const CITE = /\s*\[(?:Ernährungspedia|Trainingspedia Pro|Trainingspedia)[^\]]*\]/g;
  function parseCore(core) {
    const facts = [];
    let book = '', topic = '', cur = null;
    String(core || '').split('\n').forEach((raw) => {
      const l = raw.trim();
      if (!l) return;
      if (/^(ERNÄHRUNGSPEDIA|TRAININGSPEDIA)/.test(l)) { book = /PRO$/.test(l) ? 'Trainingspedia Pro' : /^ERN/.test(l) ? 'Ernährungspedia' : 'Trainingspedia'; topic = ''; cur = null; return; }
      if (/^Weitere Kapitel/.test(l)) { cur = null; return; }   // nur Kapitel-Verweise
      if (l.startsWith('- ')) {
        const body = l.slice(2);
        // Aufzählung von Kapiteln mit Seitenzahlen, aber ohne eigene Aussage überspringen
        if ((body.match(CITE) || []).length >= 3 && !/\d/.test(body.replace(CITE, ''))) { cur = null; return; }
        cur = { book, topic, text: body };
        facts.push(cur);
        return;
      }
      if (/^\s{2,}/.test(raw) && cur) { cur.text += '\n' + l; return; }
      if (l.length > 70) { cur = { book, topic, text: l }; facts.push(cur); return; }   // längere Zeile ohne Aufzählungszeichen
      topic = l.replace(CITE, '');
      cur = null;
    });
    return facts;
  }

  function use(k) {
    kb = k;
    // Erste Seite eines Kapitels (dort steht meist die Erklärung des Begriffs)
    k.chunks.forEach((c, i) => { const prev = k.chunks[i - 1]; c.first = !prev || prev.b !== c.b || prev.t !== c.t; });
    idx = buildIndex(k.chunks, (c) => c.x, (c) => c.t);
    kb.facts = parseCore(k.core);
    fidx = buildIndex(kb.facts, (f) => f.text.replace(CITE, ''), (f) => f.topic);
  }

  /** Begriffe aus dem Index, die zu einem Suchwort passen – mit Gewicht. */
  function expand(ix, q) {
    const out = new Map();
    const put = (t, w) => { if (ix.idf.has(t) && (out.get(t) || 0) < w) out.set(t, w); };
    put(q, 1);
    if (q.length >= 4) {
      for (const t of ix.terms) {
        if (t === q) continue;
        if (t.startsWith(q)) put(t, 0.75);                         // Wasser → Wasserbedarf
        else if (q.length >= 5 && t.includes(q)) put(t, 0.55);     // Bedarf → Wasserbedarf
        else if (t.length >= 5 && q.startsWith(t)) put(t, 0.6);   // Proteinbedarf → Protein
      }
    }
    return out;
  }

  /** BM25 mit Wortformen, Fachbegriff-Synonymen und Vorrang für Treffer, die alle Suchwörter enthalten */
  function rank(ix, query, keep, bonus) {
    const base = [...new Set(tokens(query))];
    if (!base.length) return [];
    const groups = base.map((q) => {
      const m = expand(ix, q);
      (SYN[q] || []).forEach((s) => expand(ix, stem(s)).forEach((w, t) => { if ((m.get(t) || 0) < w * 0.7) m.set(t, w * 0.7); }));
      return m;
    }).filter((m) => m.size);
    if (!groups.length) return [];
    const k1 = 1.4, b = 0.7;
    const scored = [];
    ix.docs.forEach((d, i) => {
      const it = ix.items[i];
      if (keep && !keep(it)) return;
      let score = 0, covered = 0, inTitle = false;
      for (const g of groups) {
        g.forEach((w, t) => { if (w >= 0.75 && ix.titles[i].has(t)) inTitle = true; });
        let best = 0;
        g.forEach((w, t) => {
          const tf = d.tf.get(t);
          if (!tf) return;
          const s = w * ix.idf.get(t) * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * d.len / ix.avg));
          if (s > best) best = s;
          score += s * 0.35;   // weitere passende Formen zählen etwas mit
        });
        if (best) { covered += 1; score += best; }
      }
      if (!score) return;
      score *= 0.4 + 0.6 * (covered / groups.length);   // Treffer, die alle Suchwörter enthalten, nach vorn
      if (bonus) score *= bonus(it, inTitle);
      scored.push({ item: it, score, covered: covered / groups.length });
    });
    scored.sort((a, b2) => b2.score - a.score);
    return scored;
  }

  /** Buchseiten zu einer Frage, beste zuerst: [{chunk, score}] */
  function search(query, limit = 5, opts = {}) {
    if (!kb || !idx) return [];
    return rank(idx, query, opts.book ? (c) => c.b === opts.book : null, (c, inTitle) => (inTitle && c.first ? 1.35 : 1))   // Kapitelanfang zum Begriff bevorzugen
      .slice(0, limit).map((r) => ({ chunk: r.item, score: r.score }));
  }

  /** Kernaussagen zu einer Frage: [{fact, score, covered}] – nur deutliche Treffer */
  function facts(query, limit = 3) {
    if (!kb || !fidx) return [];
    const all = rank(fidx, query);
    if (!all.length) return [];
    const full = all.filter((r) => r.covered >= 0.99);
    const pool = full.length ? full : all.filter((r) => r.covered >= 0.5);
    if (!pool.length) return [];
    const top = pool[0].score;
    return pool.filter((r, i) => i < limit && r.score >= top * 0.7 && r.score >= 2.5)
      .map((r) => ({ fact: r.item, score: r.score, covered: r.covered }));
  }

  /** Die Sätze einer Buchseite, die am besten zur Frage passen (in Original-Reihenfolge) */
  function sentences(c, query, max = 2, maxLen = 340) {
    const qs = [...new Set(tokens(query))];
    const list = [];
    c.x.split(/\n+/).forEach((para, pi) => {
      (para.match(/[^.!?]+(?:[.!?]+["“”]?|$)/g) || []).forEach((raw) => {
        const t = raw.trim();
        if (t.length < 25 || t.length > 420) return;
        const letters = (t.match(/[A-Za-zÄÖÜäöüß]/g) || []).length;
        if (letters / t.length < 0.6 || /\[|\]|\bDA\b|NEIN|-->/.test(t)) return;   // Reste von Grafiken und Ablaufplänen
        const ts = tokens(t);
        const hits = qs.filter((w) => ts.some((x) => x.startsWith(w) || w.startsWith(x))).length;
        list.push({ t, pi, hits, i: list.length });
      });
    });
    const best = list.filter((s) => s.hits).sort((a, b) => b.hits - a.hits || a.i - b.i).slice(0, max).sort((a, b) => a.i - b.i);
    let out = '';
    for (const s of best) { if (out && out.length + s.t.length > maxLen) break; out += (out ? ' ' : '') + s.t; }
    return out.length > maxLen ? out.slice(0, maxLen).replace(/\s+\S*$/, '') + ' …' : out;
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
    load, unlock, lock, search, facts, sentences, book, chunk, page, bookByTitle, tokens,
    pageImage, pageTotal, pagesStored, downloadPages, PAGE_CACHE,
    ready: () => !!kb,
    unlocked: () => !!kb || !!storedKey(),
    core: () => (kb && kb.core) || '',
    books: () => (kb ? kb.books : []),
  };
})();
