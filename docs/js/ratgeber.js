'use strict';

/* =========================================================
   RATGEBER – Chat mit deinen Büchern

   - Fragen per Text oder Mikrofon (Spracherkennung des iPhones; ohne sie:
     Diktier-Taste der Tastatur).
   - Grundlage sind deine drei Bücher (js/wissen.js) und deine Daten in der
     App (js/rechner.js: Formeln der Bücher und Trainingsauswertung).
   - Ohne KI: Antworten direkt aus den Büchern + Rechner, kostenlos und offline.
   - Mit KI (Google Gemini): Gemini wertet deine Trainings- und Ernährungsdaten
     aus und antwortet frei formuliert auf Grundlage der Bücher. Die Anfrage läuft
     über deine eigene Supabase-Funktion „ratgeber“ – nur dort liegt der
     API-Schlüssel, nie in der App (supabase/functions/ratgeber/index.ts).
   ========================================================= */

const AI_KEY = 'fightclub-ai';
const CHAT_KEY = 'fightclub-chat';
const AI_NAME = 'Gemini 3.8 Flash';

const loadJSON = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; } catch (e) { return fallback; } };
const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

// KI an/aus. Frühere Versionen hatten hier einen eigenen Anthropic-Schlüssel gespeichert –
// der wird nicht mehr gebraucht und deshalb vom Gerät entfernt.
let aiCfg = (() => {
  const old = loadJSON(AI_KEY, {}) || {};
  const cfg = { v: 2, on: old.v === 2 && !!old.on };
  if (old.v !== 2) saveJSON(AI_KEY, cfg);
  return cfg;
})();
const saveAi = () => saveJSON(AI_KEY, aiCfg);

// Eigene Kennungen: Diese Datei wird vor app.js ausgeführt (dort steht uid)
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const newChat = () => ({ v: 2, id: rid(), created: Date.now(), ui: [], api: [] });
let chat = loadJSON(CHAT_KEY, null);
if (chat && chat.v === 1 && Array.isArray(chat.ui)) {
  // Verlauf aus Version 15 (Claude): Anzeige bleibt, der KI-Verlauf beginnt für Gemini neu
  chat.v = 2;
  chat.api = [];
  saveJSON(CHAT_KEY, chat);
}
if (!chat || chat.v !== 2 || !Array.isArray(chat.ui) || !Array.isArray(chat.api)) chat = newChat();
function saveChat() {
  if (saveJSON(CHAT_KEY, chat)) return;
  // Speicher voll (sehr langer Chat): Verlauf für die KI kürzen – sie beginnt dann neu, die Anzeige bleibt
  chat.api = [];
  saveJSON(CHAT_KEY, chat);
}

const chatState = { busy: false, ctl: null, msgId: null, status: '' };

/* =========================================================
   ANZEIGE
   ========================================================= */

const BOOK_IDS = [['Trainingspedia Pro', 'tpro'], ['Ernährungspedia', 'ern'], ['Trainingspedia', 't1']];
const CITE_RE = /\[(Ernährungspedia|Trainingspedia Pro|Trainingspedia)[,:]?\s*(?:S\.|Seiten?|S)\s*([\d\s,.–-]+?)\]/g;

/** Quellenangabe → antippbarer Knopf (öffnet die Buchseite) */
function citeHtml(title, pagesRaw) {
  const id = (BOOK_IDS.find(([t]) => t === title) || [])[1];
  const pages = [];
  String(pagesRaw).split(/[,\s]+/).forEach((part) => {
    const m = /^(\d+)(?:[–-](\d+))?$/.exec(part.replace(/\.$/, ''));
    if (m) pages.push(Number(m[1]));
  });
  if (!id || !pages.length) return `[${title} S. ${pagesRaw}]`;
  return pages.map((p) => `<button class="cite" data-cite="${id}:${p}">${ico('book')}${title} · S. ${p}</button>`).join(' ');
}

/** Kleines, sicheres Markdown: Absätze, Listen, Überschriften, fett/kursiv, Quellen-Knöpfe */
function mdHtml(text) {
  const inline = (s) => s
    .replace(/\*\*([^*]+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(„"])\*([^*\s][^*]*?)\*(?=[\s).,;:!?“"]|$)/g, '$1<i>$2</i>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(CITE_RE, (m, t, p) => citeHtml(t, p));
  let html = '';
  let para = [];
  let list = null;
  const flushPara = () => { if (para.length) { html += `<p>${inline(para.join('<br>'))}</p>`; para = []; } };
  const flushList = () => { if (list) { html += `<${list.t}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.t}>`; list = null; } };
  for (const raw of esc(text).split('\n')) {
    const l = raw.replace(/\s+$/, '');
    let m;
    if (!l.trim() || /^\s*(-{3,}|\*{3,})\s*$/.test(l)) { flushPara(); flushList(); continue; }
    if ((m = /^\s{0,3}#{1,6}\s+(.*)$/.exec(l))) { flushPara(); flushList(); html += `<h4>${inline(m[1])}</h4>`; continue; }
    if ((m = /^\s*[-*•]\s+(.*)$/.exec(l))) { flushPara(); if (!list || list.t !== 'ul') { flushList(); list = { t: 'ul', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(l))) { flushPara(); if (!list || list.t !== 'ol') { flushList(); list = { t: 'ol', items: [] }; } list.items.push(m[1]); continue; }
    if (list && /^\s{2,}\S/.test(raw)) { list.items[list.items.length - 1] += ' ' + l.trim(); continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) {   // Tabellenzeile → schlichte Zeile
      if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue;
      flushList(); para.push(l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()).join(' · '));
      continue;
    }
    flushList();
    para.push(l.trim());
  }
  flushPara(); flushList();
  return html;
}

/** Klartext ohne Markdown und Quellen (z. B. als Vorschau) */
function plainText(text) {
  return String(text || '')
    .replace(CITE_RE, '')
    .replace(/[*_`#>|]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function botHtml(m) {
  if (m.mode === 'local') return localHtml(m);
  const body = m.text ? mdHtml(m.text) : '';
  const cursor = m.streaming ? '<span class="typing-dots"><i></i><i></i><i></i></span>' : '';
  const status = m.streaming && m.status ? `<div class="msg-status">${esc(m.status)}</div>` : '';
  const err = m.error ? `<div class="msg-error">${esc(m.error)}</div>${m.q ? `<button class="btn small retry" data-retry="${m.id}">${ico('refresh')}Nochmal fragen</button>` : ''}` : '';
  return `${status}${body}${!body && m.streaming ? cursor : ''}${err}`;
}

/** Herkunft einer Antwort (unter der Sprechblase) */
function modeLabel(m) {
  if (m.mode === 'local') return 'Aus deinen Büchern · ohne KI';
  if (/^claude/.test(m.model || '')) return 'Claude';   // Antworten aus Version 15
  return m.model ? `${AI_NAME} · KI` : '';
}

function msgHtml(m) {
  if (m.role === 'user') {
    return `<div class="msg me" id="m-${m.id}"><div class="bubble">${esc(m.text)}${m.voice ? `<span class="voice-tag">${ico('mic')}</span>` : ''}</div></div>`;
  }
  const label = m.streaming ? '' : modeLabel(m);
  return `<div class="msg bot ${m.streaming ? 'streaming' : ''} ${m.error ? 'failed' : ''}" id="m-${m.id}">
    <div class="bubble md">${botHtml(m)}</div>
    ${label ? `<div class="msg-foot"><span class="msg-mode">${esc(label)}</span></div>` : ''}
  </div>`;
}

function introHtml() {
  const books = Wissen.ready() || Wissen.unlocked();
  const ai = aiCfg.on;
  const ideas = Rechner.suggestions();
  return `<div class="chat-intro">
    <div class="intro-ico">${ico('chat')}</div>
    <h2>Dein Ratgeber</h2>
    <p>Frag mich zu Training und Ernährung – per Text oder mit dem Mikrofon. Ich antworte auf Grundlage deiner Bücher <b>Ernährungspedia</b>, <b>Trainingspedia</b> und <b>Trainingspedia Pro</b> und werte deine Daten aus der App aus.</p>
    <div class="intro-status">
      <button class="value-btn" id="rgBooks">${ico(books ? 'book' : 'lock')}<span>Bücher</span><b class="${books ? '' : 'unset'}">${books ? 'freigeschaltet' : 'freischalten'}</b></button>
      <button class="value-btn" id="rgAi">${ico('zap')}<span>KI-Antworten</span><b class="${ai ? '' : 'unset'}">${ai ? 'Gemini' : 'aus'}</b></button>
    </div>
    ${ai ? '' : '<p class="hint small">Ohne KI antwortet der Ratgeber direkt mit den passenden Buchstellen und rechnet mit deinen Daten – kostenlos und offline. Mit KI wertet Google Gemini dein Training aus und antwortet frei formuliert.</p>'}
    <div class="res-title">Zum Beispiel</div>
    <div class="idea-list">${ideas.map((q) => `<button class="idea" data-ask="${esc(q)}">${esc(q)}</button>`).join('')}</div>
  </div>`;
}

const nearBottom = () => { const v = $('#view'); return v.scrollHeight - v.scrollTop - v.clientHeight < 80; };
const toBottom = (smooth) => {
  const v = $('#view');
  if (smooth && v.scrollTo && !reducedMotion()) v.scrollTo({ top: v.scrollHeight, behavior: 'smooth' });
  else v.scrollTop = v.scrollHeight;
};

function viewRatgeber() {
  setHeader('Ratgeber', `<button class="top-chip" id="rgNew" aria-label="Neuer Chat">${ico('plus')}</button><button class="top-chip" id="rgSet" aria-label="Ratgeber-Einstellungen">${ico('gear')}</button>`);
  const v = $('#view');
  v.innerHTML = `<div class="chat" id="chatList">${chat.ui.length ? chat.ui.map(msgHtml).join('') : introHtml()}</div>`;

  // Leiste unten nur einmal anlegen (bleibt beim Neuzeichnen stehen)
  if (!$('#chatForm')) {
    $('#footHolder').innerHTML = `<div class="chat-bar">
      <div class="chat-hint" id="chatHint" hidden></div>
      <div class="chat-form" id="chatForm">
        <button type="button" class="chat-mic" id="chatMic" aria-label="Frage sprechen">${ico('mic')}</button>
        <button type="button" class="chat-field" id="chatField" aria-label="Frage eintippen"><span id="chatFieldText"></span></button>
        <button type="button" class="chat-send" id="chatSend" aria-label="Senden">${ico('send')}</button>
      </div>
    </div>`;
    bindChatBar();
  }
  paintBar();

  $('#rgNew').onclick = () => {
    if (chatState.busy) stopAnswer();
    if (chat.ui.length && !confirm('Neuen Chat beginnen? Der bisherige Verlauf wird gelöscht.')) return;
    chat = newChat();
    saveChat();
    render();
  };
  $('#rgSet').onclick = settingsSheet;
  if ($('#rgBooks')) $('#rgBooks').onclick = booksSheet;
  if ($('#rgAi')) $('#rgAi').onclick = settingsSheet;
  $$('[data-ask]', v).forEach((b) => b.onclick = () => send(b.dataset.ask));
  bindMsgButtons(v);
  requestAnimationFrame(() => toBottom(false));

  // Bücher im Hintergrund laden (für schnelle erste Antwort)
  if (!Wissen.ready() && Wissen.unlocked()) Wissen.load().then(() => { if (current().view === 'ratgeber' && !chat.ui.length) render(); }).catch(() => {});
}

function bindMsgButtons(root) {
  $$('[data-retry]', root).forEach((b) => b.onclick = () => {
    const i = chat.ui.findIndex((x) => x.id === b.dataset.retry);
    const m = chat.ui[i];
    if (!m || !m.q || chatState.busy) return;
    // Frage und fehlgeschlagene Antwort entfernen, dann neu fragen
    const from = i > 0 && chat.ui[i - 1].role === 'user' ? i - 1 : i;
    chat.ui.splice(from, i - from + 1);
    saveChat();
    render();
    send(m.q);
  });
  $$('[data-open-ai]', root).forEach((b) => b.onclick = settingsSheet);
  $$('[data-open-books]', root).forEach((b) => b.onclick = booksSheet);
  $$('[data-goto]', root).forEach((b) => b.onclick = () => Rechner.goto(b.dataset.goto));
}

/** Nur die geänderte Nachricht neu zeichnen (beim Mitschreiben der Antwort) */
let paintQueued = null;
function paintMsg(m) {
  paintQueued = m;
  if (paintMsg.raf) return;
  paintMsg.raf = requestAnimationFrame(() => {
    paintMsg.raf = 0;
    const msg = paintQueued;
    const el = msg && $(`#m-${msg.id}`);
    if (!el) return;
    const stick = nearBottom();
    el.outerHTML = msgHtml(msg);
    const fresh = $(`#m-${msg.id}`);
    if (fresh) bindMsgButtons(fresh);
    if (stick) toBottom(false);
  });
}

function addMsg(m) {
  chat.ui.push(m);
  const list = $('#chatList');
  if (!list || current().view !== 'ratgeber') return;
  if (chat.ui.length === 1) list.innerHTML = '';
  list.insertAdjacentHTML('beforeend', msgHtml(m));
  bindMsgButtons($(`#m-${m.id}`));
  toBottom(true);
}

/* ---------------- Eingabe ----------------
   Auf dem iPhone deckt die Tastatur das untere Bildschirmdrittel ab – ein Textfeld in der
   unteren Leiste wäre beim Tippen verdeckt. Getippt wird deshalb wie überall in der App auf
   einer oben verankerten Eingabeseite: Das Feld steht über der Tastatur, das Eingetippte ist
   immer zu sehen. Unten bleiben Mikrofon, „Deine Frage …“ und Senden/Stopp. */

let chatDraft = '';   // angefangene Frage (bleibt beim Schließen der Eingabeseite erhalten)

function paintBar() {
  const send = $('#chatSend');
  if (send) {
    send.innerHTML = ico(chatState.busy ? 'stop' : 'send');
    send.setAttribute('aria-label', chatState.busy ? 'Antwort stoppen' : chatDraft.trim() ? 'Senden' : 'Frage eintippen');
    send.classList.toggle('stop', chatState.busy);
    const ft = $('#chatFieldText');
    ft.textContent = chatDraft.trim() || 'Deine Frage …';
    ft.classList.toggle('ph', !chatDraft.trim());
  }
  $$('#chatMic, #askMic').forEach((b) => b.classList.toggle('on', Speech.active()));
  const ask = $('#askSend');
  if (ask) ask.disabled = chatState.busy;
}

function hint(text, ms = 0) {
  const h = $('#chatHint');
  if (!h) return;
  clearTimeout(hint.t);
  h.textContent = text || '';
  h.hidden = !text;
  if (text && ms) hint.t = setTimeout(() => { h.hidden = true; }, ms);
}
function askHint(text, ms = 0) {
  const h = $('#askHint');
  if (!h) return;
  clearTimeout(askHint.t);
  h.textContent = text || '';
  if (text && ms) askHint.t = setTimeout(() => { h.textContent = ''; }, ms);
}

function bindChatBar() {
  $('#chatField').onclick = () => composeSheet();
  $('#chatSend').onclick = () => {
    if (chatState.busy) { stopAnswer(); return; }
    const q = chatDraft.trim();
    if (!q) { composeSheet(); return; }
    chatDraft = '';
    send(q);
  };
  $('#chatMic').onclick = () => {
    if (Speech.active()) { Speech.stop(); return; }
    listen('bar');
  };
}

/** Eingabeseite: Feld oben, darunter Sprechen/Fragen und zur Orientierung die letzte Antwort */
function composeSheet() {
  const last = [...chat.ui].reverse().find((m) => m.role === 'bot' && !m.streaming && !m.error && (m.text || m.mode === 'local'));
  const lastText = last ? plainText(last.mode === 'local' ? localPlain(last) : last.text).slice(0, 320) : '';
  openSheet(`${sheetHead('Frage an den Ratgeber', 'chat')}
    <textarea id="askIn" class="field ask-in" rows="2" placeholder="Deine Frage …" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" aria-label="Frage">${esc(chatDraft)}</textarea>
    <div class="ask-actions">
      <button type="button" class="btn ask-mic" id="askMic">${ico('mic')}Sprechen</button>
      <button type="button" class="btn primary" id="askSend">${ico('send')}Fragen</button>
    </div>
    <p class="hint small ask-hint" id="askHint"></p>
    ${lastText ? `<div class="ask-last"><span class="res-title">Letzte Antwort</span><p>${esc(lastText)}${lastText.length >= 320 ? ' …' : ''}</p></div>` : ''}`, (root) => {
    const input = $('#askIn', root);
    const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, Math.max(96, Math.round(window.innerHeight * 0.26))) + 'px'; };
    const submit = () => {
      const q = input.value.trim();
      if (!q) { input.focus(); return; }
      if (chatState.busy) { askHint('Einen Moment – die letzte Antwort ist noch nicht fertig.', 4000); return; }
      chatDraft = '';
      closeSheet();
      send(q);
    };
    input.addEventListener('input', () => { chatDraft = input.value; grow(); paintBar(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
    $('#askSend', root).onclick = submit;
    $('#askMic', root).onclick = () => {
      if (Speech.active()) { Speech.stop(); return; }
      listen('sheet');
    };
    paintBar();
    grow();
    input.focus();
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* egal */ }
  }, { full: true, cls: 'ask-sheet', onClose: () => { if (Speech.active()) Speech.stop(); setTimeout(paintBar, 0); } });
}

/** Spracheingabe: Gesprochenes erscheint im Feld (Leiste oder Eingabeseite) und wird am Ende gesendet. */
function listen(where) {
  const inSheet = where === 'sheet' && !!$('#askIn');
  const input = inSheet ? $('#askIn') : null;
  const before = (inSheet ? input.value : chatDraft).trim();
  const say = inSheet ? askHint : hint;
  const show = (txt) => {
    const full = (before ? before + ' ' : '') + txt;
    if (inSheet) { input.value = full; input.dispatchEvent(new Event('input')); } else { chatDraft = full; paintBar(); }
  };
  if (!Speech.supported) {
    if (!inSheet) composeSheet();
    askHint('Tippe zum Sprechen auf das Mikrofon der Tastatur (Diktieren).', 8000);
    return;
  }
  Speech.start({
    onStart: () => { paintBar(); say('Ich höre zu … Tippe nochmal aufs Mikrofon, wenn du fertig bist.'); },
    onText: show,
    onEnd: (txt, err) => {
      paintBar();
      if (err) {
        if (inSheet) { input.value = before; input.dispatchEvent(new Event('input')); } else { chatDraft = before; paintBar(); }
        if (err === 'no-speech') say('Nichts gehört – tippe aufs Mikrofon und sprich deine Frage.', 4000);
        else if (err === 'not-allowed' || err === 'service-not-allowed') say('Spracherkennung nicht erlaubt. Nutze das Mikrofon der Tastatur (Diktieren) – oder erlaube Mikrofon und Spracherkennung in den iPhone-Einstellungen.', 8000);
        else if (err !== 'aborted') say('Spracheingabe gerade nicht möglich – nutze das Mikrofon der Tastatur (Diktieren).', 6000);
        else say('');
        return;
      }
      say('');
      const q = ((before ? before + ' ' : '') + txt).trim();
      if (txt.trim() && !chatState.busy) {
        chatDraft = '';
        if (inSheet) closeSheet();
        send(q, { voice: true });
        paintBar();
      }
    },
  });
}

/* =========================================================
   FRAGEN & ANTWORTEN
   ========================================================= */

/** Warum die KI gerade nicht gefragt werden kann (oder null) */
function aiBlocker() {
  if (navigator.onLine === false) return 'Keine Internetverbindung – die Antwort kommt direkt aus deinen Büchern.';
  if (!Sync.configured()) return 'Für KI-Antworten fehlt die Supabase-Verbindung (docs/config.js) – die Antwort kommt direkt aus deinen Büchern.';
  if (!Sync.user()) return 'Für KI-Antworten melde dich an (Profil → Anmelden). Bis dahin antwortet der Ratgeber direkt aus deinen Büchern.';
  return null;
}

async function send(question, opts = {}) {
  const q = String(question || '').trim();
  if (!q || chatState.busy) return;
  hint('');
  const prevUser = [...chat.ui].reverse().find((m) => m.role === 'user');
  const prev = prevUser && prevUser.text;
  addMsg({ id: rid(), role: 'user', text: q, voice: !!opts.voice, t: Date.now() });
  const bot = { id: rid(), role: 'bot', text: '', streaming: true, status: '', q, t: Date.now() };
  chatState.busy = true;
  chatState.msgId = bot.id;
  paintBar();
  addMsg(bot);
  saveChat();

  try { await Wissen.load(); } catch (e) { /* Bücher fehlen – trotzdem antworten */ }

  const blocked = aiCfg.on ? aiBlocker() : null;
  try {
    if (aiCfg.on && !blocked) await askGemini(q, bot, prev);
    else Object.assign(bot, localAnswer(q, { prev, note: blocked || '' }));
  } catch (err) {
    bot.error = err.message || String(err);
  }
  bot.streaming = false;
  bot.status = '';
  chatState.busy = false;
  chatState.ctl = null;
  chatState.msgId = null;
  saveChat();
  if (current().view === 'ratgeber') { paintMsg(bot); paintBar(); }
  setTimeout(flushPendingRender, 0);
}

function stopAnswer() {
  if (chatState.ctl) chatState.ctl.abort();
}

/* ---------------- Ohne KI: Bücher + Rechner ---------------- */

/** Der Absatz einer Buchseite, der am besten zur Frage passt (als kurzer Auszug).
    Fließtext mit den Suchwörtern zählt, Reste von Grafiken und Überschriften kaum. */
function excerpt(chunk, q, max = 420) {
  const qs = [...new Set(Wissen.tokens(q))];
  const paras = chunk.x.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (!paras.length) return '';
  const hits = (l) => { const ts = Wissen.tokens(l); return qs.filter((w) => ts.some((t) => t.startsWith(w) || w.startsWith(t))).length; };
  const junk = (l) => (l.match(/[[\]{}|]|\bDA\b|NEIN/g) || []).length + (l === l.toUpperCase() ? 2 : 0);
  let best = 0, bestScore = -Infinity;
  paras.forEach((l, i) => {
    const s = hits(l) * 3 + Math.min(l.length, 300) / 100 - junk(l) * 1.5 - (l.length < 40 ? 2 : 0);
    if (s > bestScore) { bestScore = s; best = i; }
  });
  let out = '';
  for (let i = best; i < paras.length && out.length < max; i++) {
    if (i > best && junk(paras[i]) > 1) break;
    out += (out ? ' ' : '') + paras[i];
  }
  return out.length > max ? out.slice(0, max).replace(/\s+\S*$/, '') + ' …' : out;
}

/** Folgefrage wie „Und im Aufbau?“ – das Thema kommt aus der vorigen Frage */
const FOLLOW_UP = /^\s*(und|aber|also|was ist mit|wie ist es mit|wie sieht es (mit|bei|im|in|aus)|was wenn|gilt das auch)\b/i;

/** opts: prev (vorige Frage), note (Hinweis über der Antwort), retry (Knopf „Nochmal mit KI“), fix (Knopf zu den Einstellungen) */
function localAnswer(q, opts = {}) {
  const follow = opts.prev && FOLLOW_UP.test(q) ? opts.prev : null;
  const query = follow ? `${q} ${follow}` : q;
  const calc = Rechner.ask(q, follow);
  const ready = Wissen.ready();
  const facts = ready ? Wissen.facts(query, calc ? 2 : 3) : [];
  const hits = ready ? Wissen.search(query, 6) : [];
  const top = hits.length ? hits[0].score : 0;
  const n = calc || facts.length ? 2 : 3;
  const chosen = hits.filter((h, i) => i < n && h.score >= Math.max(1.2, top * 0.45));
  return {
    mode: 'local',
    calc: calc || null,
    facts: facts.map((f) => f.fact.text.replace(/\n/g, ' ')),
    hits: chosen.map((h) => ({ id: h.chunk.id, ex: Wissen.sentences(h.chunk, query) || excerpt(h.chunk, query) })),
    locked: !ready,
    note: opts.note || '',
    retry: !!opts.retry,
    fix: !!opts.fix,
    text: '',
  };
}

function localHtml(m) {
  let html = '';
  const note = m.note || (m.offline ? 'Keine Internetverbindung – die Antwort kommt direkt aus deinen Büchern.' : '');
  if (note) {
    html += `<p class="hint small ai-note">${esc(note)}${m.retry && m.q ? ` <button class="link-btn" data-retry="${m.id}">Nochmal mit KI fragen</button>` : ''}${m.fix ? ` <button class="link-btn" data-open-ai>KI-Einstellungen</button>` : ''}</p>`;
  }
  if (m.calc) html += `<div class="calc-box">${mdHtml(m.calc.md)}${m.calc.goto ? `<button class="btn small" data-goto="${esc(m.calc.goto[0])}">${esc(m.calc.goto[1])}</button>` : ''}</div>`;
  const facts = m.facts || [];
  if (facts.length) html += `<p class="lead">${m.calc ? 'Dazu aus deinen Büchern:' : 'Aus deinen Büchern:'}</p>${mdHtml(facts.map((f) => '- ' + f).join('\n'))}`;
  const hits = (m.hits || []).map((h) => ({ ...h, c: Wissen.chunk(h.id) })).filter((h) => h.c);
  if (hits.length) {
    html += `<p class="lead">${m.calc || facts.length ? 'Nachlesen:' : 'Das steht in deinen Büchern dazu:'}</p>`;
    html += hits.map((h) => `<blockquote>${h.c.t ? `<b>${esc(h.c.t)}</b><br>` : ''}${esc(h.ex)}<br>${citeHtml(Wissen.book(h.c.b).title, String(h.c.p))}</blockquote>`).join('');
  } else if (!m.calc && !facts.length) {
    html += m.locked
      ? '<p>Deine Bücher sind auf diesem Gerät noch nicht freigeschaltet – deshalb kann ich dort nicht nachsehen.</p><button class="btn small" data-open-books>' + ico('lock') + 'Bücher freischalten</button>'
      : '<p>Dazu habe ich in deinen Büchern nichts Passendes gefunden. Versuch es mit anderen Worten – z. B. einem Fachbegriff wie „Kaloriendefizit“, „Satzpause“ oder „Proteinbedarf“.</p>';
  }
  if (!aiCfg.on && !note) html += '<p class="hint small">Frei formulierte Antworten und Auswertungen gibt es mit KI: <button class="link-btn" data-open-ai>KI einrichten</button></p>';
  return html;
}

/** Kurzfassung einer Antwort ohne KI (Vorschau auf der Eingabeseite) */
function localPlain(m) {
  const parts = [];
  if (m.calc) parts.push(m.calc.md);
  (m.facts || []).forEach((f) => parts.push(f));
  if (!parts.length && m.hits && m.hits[0]) parts.push(m.hits[0].ex);
  return parts.join('\n');
}

/* ---------------- Mit KI: Google Gemini über die eigene Supabase-Funktion ----------------
   Der kostenlose Tarif erlaubt nur wenige Anfragen am Tag. Deshalb bekommt Gemini schon mit
   der Frage alles Nötige mit (Daten, Trainingsauswertung, Rechenergebnis, passende Buchseiten)
   und antwortet meist in einer einzigen Anfrage. Die Werkzeuge sind nur für Nachfragen da. */

const AI_ROUNDS = 3;          // höchstens 2 Werkzeug-Runden, dann muss die Antwort kommen
const AI_HISTORY = 16;        // Einträge im KI-Verlauf (8 Fragen mit Antworten)
const AI_DEEP = /auswert|\bwerte?\b.*\baus\b|analys|bewert|beurteil|einschatz|empfehl|plan|fortschritt|stagn|plateau|verbesser|optimier|steiger|zyklus|periodis|warum|vergleich/;
const TOOL_NAME = /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/;

const AI_TOOLS = [{
  functionDeclarations: [
    {
      name: 'buecher_durchsuchen',
      description: 'Durchsucht die drei Bücher des Nutzers (Ernährungspedia, Trainingspedia, Trainingspedia Pro) und liefert die passendsten Buchseiten im Wortlaut mit Buch und Seitenzahl. Nur nutzen, wenn die mitgeschickten Buchstellen nicht reichen. Kurze deutsche Suchbegriffe funktionieren am besten (z. B. „Deload Dauer“, „Proteinbedarf Diät“).',
      parameters: {
        type: 'object',
        properties: {
          suchbegriffe: { type: 'string', description: 'Suchbegriffe, z. B. „Kaloriendefizit Fettabbau“' },
          buch: { type: 'string', enum: ['alle', 'Ernährungspedia', 'Trainingspedia', 'Trainingspedia Pro'], description: 'Optional: nur in einem Buch suchen' },
        },
        required: ['suchbegriffe'],
      },
    },
    {
      name: 'trainingsverlauf',
      description: 'Liefert den kompletten Verlauf einer Übung aus dem Trainingstagebuch: Datum, alle Sätze (Gewicht × Wiederholungen), Notizen, Bestwerte und geschätztes 1RM.',
      parameters: { type: 'object', properties: { uebung: { type: 'string', description: 'Name der Übung, z. B. „Bankdrücken“' } }, required: ['uebung'] },
    },
    {
      name: 'trainingsanalyse',
      description: 'Liefert die Trainingsauswertung für einen anderen Zeitraum als die mitgeschickten 8 Wochen (Einheiten pro Woche, Sätze pro Muskel, Verlauf jeder Übung, Deload).',
      parameters: { type: 'object', properties: { wochen: { type: 'integer', description: 'Zeitraum in Wochen, 2 bis 52' } }, required: ['wochen'] },
    },
  ],
}];

const AI_SYSTEM = `Du bist der Ratgeber in „Fightclub“, der Trainings- und Ernährungs-App des Nutzers. Du berätst zu Krafttraining, Muskelaufbau, Fettabbau, Ernährung und Regeneration – und wertest dafür seine Daten aus.

Fundament deiner Antworten sind die drei Bücher des Nutzers: „Ernährungspedia“, „Trainingspedia“ und „Trainingspedia Pro“.
- Mit jeder Frage bekommst du einen Block <kontext>: heutiges Datum, die Daten des Nutzers (<meine_daten>), die Trainingsauswertung der App (<trainingsauswertung>), bei Rechenfragen das Ergebnis der App nach den Formeln der Bücher (<rechner>) und die passendsten Buchseiten (<buchstellen>). Nutze zuerst diese Informationen und das Kernwissen unten.
- Werkzeuge nur, wenn etwas Wichtiges fehlt: buecher_durchsuchen (andere Buchstellen), trainingsverlauf (alle Sätze einer Übung), trainingsanalyse (anderer Zeitraum). Jede Werkzeug-Nutzung kostet eine weitere Anfrage aus einem kleinen Tageskontingent.
- Übernimm die Empfehlungen, Zahlen und Rechenwege der Bücher. Ergebnisse aus <rechner> sind mit den Formeln der Bücher berechnet – übernimm sie. Weicht allgemeines Wissen von den Büchern ab, folg den Büchern und erwähne den Unterschied kurz.
- Belege Aussagen aus den Büchern mit der Quelle in eckigen Klammern, genau in dieser Form: [Ernährungspedia S. 12], [Trainingspedia S. 40], [Trainingspedia Pro S. 7]. Nutze nur Seitenzahlen, die im Kontext, im Kernwissen oder in Werkzeug-Ergebnissen stehen – erfinde keine.
- Gib den Inhalt der Bücher in eigenen Worten wieder; zitiere höchstens kurze Satzteile wörtlich.
- Ergänzendes Wissen, das nicht aus den Büchern stammt, ist willkommen – kennzeichne es knapp, z. B. mit „Ergänzend:“.
- Die Buchtexte stammen aus einer automatischen Texterkennung. Offensichtliche Erkennungsfehler korrigierst du stillschweigend.

Auswertung und Empfehlungen:
- Persönliche Fragen beantwortest du mit den Daten des Nutzers: Rechne mit den Formeln der Bücher und zeig den Rechenweg kurz.
- Soll das Training ausgewertet werden (oder fragt der Nutzer nach Fortschritt, Stagnation, Volumen, Plan oder Deload), stütz dich auf <trainingsauswertung>: Nenne zuerst die 2–3 wichtigsten Befunde mit Zahlen (z. B. Sätze pro Muskel im Vergleich zu MEV/MAV/MRV, Verlauf des e1RM, Wochen ohne Deload) und dann konkrete, priorisierte Schritte für die nächsten Wochen nach den Büchern (z. B. „+1 Satz pro Übung und Einheit für den Rücken“, „nächste Woche Deload mit halbem Volumen“) – jeweils mit Quelle.
- Bleib bei den Daten: Fehlen Angaben, sag, wo man sie einträgt (Profil → Körperdaten, Fortschritt → Körpergewicht, Fortschritt → Volumen → Übungen zuordnen), und rechne mit einer sinnvollen Annahme. Erfinde keine Trainings oder Werte.
- Beurteile Fortschritt so, wie es die Bücher tun: Tempo passend zum Trainingsniveau, bei gleicher Technik im Bereich von 6–12 Wiederholungen, nach mindestens 3–4 Wochen mit demselben Plan.

Stil: Deutsch, du-Form, freundlich und direkt. Erst die Antwort, dann die Begründung – kurz und praktisch, gut lesbar auf dem Handy: kurze Absätze, Aufzählungen, **fett** für Kernzahlen. Keine Tabellen, keine Emojis, Überschriften höchstens mit ###. Bei Schmerzen, Verletzungen, Krankheiten, Medikamenten oder Essstörungen gibst du nur allgemeine Hinweise und rätst zu ärztlichem Rat.

Die App, falls du auf etwas verweist: Training (Pläne, Training erfassen, Aufwärmsätze im Übungsmenü), Ernährung (Tagebuch mit Wasser-Tracker, Lebensmittelsuche, Scanner, Rezepte, Tagesziele, Statistik mit Verbrauch & Tempo), Kalender, Fortschritt (Übungen mit 1RM, Gewicht mit Wochenschnitt, Volumen pro Muskel), Ratgeber (dieser Chat), Profil (Körperdaten, Richtwerte, Darstellung, Sync, Export).`;

/** Systemanweisung: bleibt für alle Fragen gleich (Gemini kann sie dann zwischenspeichern) */
function systemPrompt() {
  const core = Wissen.core();
  return core
    ? `${AI_SYSTEM}\n\n<kernwissen>\nKernaussagen und Formeln aus den Büchern (zusammengefasst):\n${core}\n</kernwissen>`
    : `${AI_SYSTEM}\n\nHinweis: Die Bücher sind auf diesem Gerät nicht freigeschaltet – es gibt keine Buchstellen, und buecher_durchsuchen liefert nichts. Antworte mit allgemeinem Wissen und sag dazu, dass die Bücher freigeschaltet werden können (Ratgeber → Einstellungen).`;
}

const bookPassage = (c, n) => `<buchseite nr="${n}" quelle="[${Wissen.book(c.b).title} S. ${c.p}]">\n${c.t ? c.t + '\n' : ''}${c.x.length > 2600 ? c.x.slice(0, 2600) + ' …' : c.x}\n</buchseite>`;

/** Alles, was Gemini zur Frage braucht – mitgeschickt, damit meist eine Anfrage reicht */
function contextFor(q, prev) {
  const follow = prev && FOLLOW_UP.test(q) ? prev : null;
  const query = follow ? `${q} ${follow}` : q;
  const parts = [`Heute: ${fmtDateLong(todayStr())}`];
  // Jeder Teil für sich: Scheitert einer (z. B. an ungewöhnlichen Daten), geht die Frage trotzdem raus
  const add = (tag, fn) => { try { const v = fn(); if (v) parts.push(`<${tag}>\n${v}\n</${tag}>`); } catch (e) { /* Teil fehlt */ } };
  add('rechner', () => { const calc = Rechner.ask(q, follow); return calc && calc.md; });
  add('meine_daten', () => JSON.stringify(Rechner.snapshot()));
  add('trainingsauswertung', () => Rechner.trainingReport(8));
  if (Wissen.ready()) {
    const hits = Wissen.search(query, 5);
    parts.push(hits.length ? `<buchstellen>\n${hits.map((h, i) => bookPassage(h.chunk, i + 1)).join('\n')}\n</buchstellen>` : '<buchstellen>Keine passenden Buchseiten gefunden.</buchstellen>');
  }
  return `<kontext>\n${parts.join('\n\n')}\n</kontext>`;
}

const BOOK_FILTER = { 'Ernährungspedia': 'ern', 'Trainingspedia': 't1', 'Trainingspedia Pro': 'tpro' };

/** Werkzeug ausführen → functionResponse (mit derselben id wie der Aufruf) */
function runTool(fc) {
  const args = fc.args && typeof fc.args === 'object' ? fc.args : {};
  const reply = (key, value) => ({ name: fc.name, ...(fc.id ? { id: fc.id } : {}), response: { [key]: value } });
  try {
    if (fc.name === 'buecher_durchsuchen') {
      const q = typeof args.suchbegriffe === 'string' ? args.suchbegriffe.trim().slice(0, 200) : '';
      if (!q) return reply('error', 'Bitte Suchbegriffe angeben.');
      if (!Wissen.ready()) return reply('result', 'Die Bücher sind auf diesem Gerät nicht freigeschaltet. Antworte mit allgemeinem Wissen und weise kurz darauf hin.');
      const hits = Wissen.search(q, 4, { book: BOOK_FILTER[args.buch] || null });
      if (!hits.length) return reply('result', `Keine Treffer für „${q}“. Probier andere oder allgemeinere Begriffe.`);
      return reply('result', hits.map((h, i) => bookPassage(h.chunk, i + 1)).join('\n\n'));
    }
    if (fc.name === 'trainingsverlauf') {
      const name = typeof args.uebung === 'string' ? args.uebung.trim().slice(0, 80) : '';
      if (!name) return reply('error', 'Bitte den Namen der Übung angeben.');
      return reply('result', Rechner.exerciseHistory(name));
    }
    if (fc.name === 'trainingsanalyse') {
      return reply('result', Rechner.trainingReport(Math.max(2, Math.min(52, Math.round(Number(args.wochen)) || 8))));
    }
    return reply('error', `Unbekanntes Werkzeug: ${fc.name}`);
  } catch (e) {
    return reply('error', 'Fehler im Werkzeug: ' + (e && e.message));
  }
}

const TOOL_STATUS = {
  buecher_durchsuchen: (a) => `Suche in deinen Büchern${a && a.suchbegriffe ? `: „${a.suchbegriffe}“` : ''} …`,
  trainingsverlauf: (a) => `Lese deinen Trainingsverlauf${a && a.uebung ? ` (${a.uebung})` : ''} …`,
  trainingsanalyse: (a) => `Werte dein Training aus${a && a.wochen ? ` (${a.wochen} Wochen)` : ''} …`,
};
const toolStatus = (fc) => (TOOL_STATUS[fc.name] || (() => 'Arbeite …'))(fc.args);

const aiErr = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });
const ratgeberUrl = () => (window.FIGHTCLUB_CONFIG && window.FIGHTCLUB_CONFIG.ratgeberUrl) || Sync.functionUrl('ratgeber');

/** Anfrage an die Supabase-Funktion „ratgeber“ (mit Login-Token). Fehler → aiErr mit code */
async function callRatgeber(body, signal) {
  let res;
  try {
    const headers = { ...(await Sync.functionHeaders()), 'Content-Type': 'application/json' };
    res = await fetch(ratgeberUrl(), { method: 'POST', headers, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal && signal.aborted) throw e;
    if (/angemeldet|Sitzung/i.test((e && e.message) || '')) throw aiErr('auth', e.message);
    throw aiErr('network', 'Der Ratgeber-Server ist nicht erreichbar.');
  }
  if (!res.ok) {
    let j = null;
    try { j = await res.json(); } catch (e) { /* kein JSON */ }
    const er = (j && j.error && typeof j.error === 'object') ? j.error : {};
    const code = er.code || (res.status === 404 ? 'missing' : res.status === 401 ? 'jwt' : 'http');
    throw aiErr(code, er.message || (j && j.message) || `Fehler ${res.status}`, { status: res.status, retryAfter: er.retryAfter, daily: er.daily });
  }
  return res;
}

/** Eine Runde: Antwort von Gemini Stück für Stück lesen (Server-Sent Events).
    Liefert die Teile so, wie sie kamen (mit Denk-Signaturen), aufeinanderfolgende Texte zusammengefasst. */
async function geminiRound(body, signal, onText) {
  const res = await callRatgeber(body, signal);
  const parts = [];
  let finish = '';
  let blocked = false;
  const plain = (p) => p && typeof p.text === 'string' && Object.keys(p).length === 1;
  const add = (p) => {
    if (plain(p) && !p.text) return;
    const last = parts[parts.length - 1];
    if (plain(p) && plain(last)) last.text += p.text;
    else parts.push({ ...p });
  };
  const handle = (json) => {
    if (json.error) throw aiErr(json.error.status === 'RESOURCE_EXHAUSTED' ? 'quota' : 'upstream', json.error.message || 'Fehler bei Gemini');
    if (json.promptFeedback && json.promptFeedback.blockReason) blocked = true;
    const c = json.candidates && json.candidates[0];
    if (!c) return;
    if (c.finishReason) finish = c.finishReason;
    ((c.content && c.content.parts) || []).forEach((p) => {
      if (!p || typeof p !== 'object') return;
      if (!p.thought && typeof p.text === 'string' && p.text) onText(p.text);
      add(p);
    });
  };
  const flush = (ev) => {
    const data = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
    if (!data || data === '[DONE]') return;
    let json;
    try { json = JSON.parse(data); } catch (e) { return; }
    handle(json);
  };
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    let r;
    try { r = await reader.read(); } catch (e) { if (signal.aborted) throw e; throw aiErr('cut', 'Verbindung unterbrochen.'); }
    if (r.done) break;
    buf += dec.decode(r.value, { stream: true });
    let m;
    while ((m = /\r?\n\r?\n/.exec(buf))) {
      flush(buf.slice(0, m.index));
      buf = buf.slice(m.index + m[0].length);
    }
  }
  buf += dec.decode();
  if (buf.trim()) flush(buf);
  return { parts, finish, blocked };
}

/** Verständliche Meldung zu einem Fehler: { note, retry, fix } */
function aiProblem(err) {
  const c = err.code;
  const later = 'Hier die Antwort direkt aus deinen Büchern.';
  if (c === 'quota' && err.daily) return { note: `Das kostenlose Tageskontingent von Gemini ist aufgebraucht. Google setzt es um Mitternacht pazifischer Zeit zurück (bei uns meist um 9 Uhr). ${later}` };
  if (c === 'quota' || c === 'rate') return { note: `Gemini ist gerade ausgelastet (zu viele Anfragen pro Minute)${err.retryAfter ? ` – in etwa ${Math.ceil(err.retryAfter)} Sekunden geht es wieder` : ''}. ${later}`, retry: true };
  if (c === 'auth') return { note: `Deine Anmeldung ist abgelaufen – melde dich unter Profil neu an. ${later}` };
  if (c === 'forbidden') return { note: `Dein Konto ist für die KI nicht freigegeben: Trag deine E-Mail-Adresse in Supabase beim Secret ALLOWED_EMAILS ein. ${later}`, fix: true };
  if (c === 'config') return { note: `Der Ratgeber-Server ist noch nicht fertig eingerichtet: ${err.message} ${later}`, fix: true };
  if (c === 'key') return { note: `Google hat den Gemini-Schlüssel abgelehnt – prüfe das Secret GEMINI_API_KEY in Supabase. ${later}`, fix: true };
  if (c === 'model') return { note: `Das Modell gemini-3.8-flash ist für deinen Schlüssel nicht verfügbar. ${later}`, fix: true };
  if (c === 'region') return { note: `Gemini ist am Standort des Servers nicht verfügbar. ${later}`, fix: true };
  if (c === 'missing') return { note: `Die Supabase-Funktion „ratgeber“ ist noch nicht eingerichtet (Anleitung in der README). ${later}`, fix: true };
  if (c === 'jwt') return { note: `Supabase hat das Login-Token abgelehnt. Schalte bei der Funktion „ratgeber“ die Option „Verify JWT“ aus (die Funktion prüft die Anmeldung selbst). ${later}`, fix: true };
  if (c === 'origin') return { note: `Diese App-Adresse ist auf dem Server nicht freigegeben (Secret ALLOWED_ORIGINS). ${later}`, fix: true };
  if (c === 'too_large') return { note: `Der Chat ist zu lang geworden – beginne oben mit Plus einen neuen Chat. ${later}` };
  if (c === 'bad_request') return { note: `Gemini hat die Anfrage abgelehnt (${err.message}). Beginne am besten einen neuen Chat. ${later}`, retry: true };
  if (c === 'network') {
    return navigator.onLine === false
      ? { note: 'Keine Internetverbindung – die Antwort kommt direkt aus deinen Büchern.' }
      : { note: `Der Ratgeber-Server ist nicht erreichbar. Ist die Supabase-Funktion „ratgeber“ eingerichtet? ${later}`, retry: true, fix: true };
  }
  return { note: `Gemini ist gerade nicht erreichbar (${err.message}). ${later}`, retry: true };
}

async function askGemini(q, bot, prev) {
  const ctl = new AbortController();
  chatState.ctl = ctl;
  bot.model = 'gemini';
  bot.status = 'Werte deine Daten aus …';
  paintMsg(bot);
  const turn = [{ role: 'user', parts: [{ text: `${contextFor(q, prev)}\n\nFrage: ${q}` }] }];
  const level = AI_DEEP.test(foldText(q)) ? 'medium' : 'low';
  const fallback = (p) => Object.assign(bot, localAnswer(q, { prev, note: p.note, retry: p.retry, fix: p.fix }));
  let answer = '';
  let finish = '';
  try {
    for (let round = 0; round < AI_ROUNDS; round++) {
      const last = round === AI_ROUNDS - 1;
      const before = bot.text;
      const out = await geminiRound({
        systemInstruction: { parts: [{ text: systemPrompt() }] },
        contents: [...chat.api, ...turn],
        tools: AI_TOOLS,
        toolConfig: { functionCallingConfig: { mode: last ? 'NONE' : 'AUTO' } },
        generationConfig: { maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: level } },
      }, ctl.signal, (delta) => { bot.text += delta; bot.status = ''; paintMsg(bot); });
      finish = out.finish;
      if (out.blocked) { bot.text = before; finish = 'BLOCKED'; break; }
      const calls = out.parts.filter((p) => p.functionCall && TOOL_NAME.test(p.functionCall.name || ''));
      answer = out.parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('');
      if (!calls.length || last) break;
      // Werkzeuge: Zwischentext („Ich schaue nach …“) gehört nicht zur Antwort – stattdessen Statuszeile
      turn.push({ role: 'model', parts: out.parts }, { role: 'user', parts: calls.map((p) => ({ functionResponse: runTool(p.functionCall) })) });
      bot.text = before;
      bot.status = toolStatus(calls[0].functionCall);
      paintMsg(bot);
    }
  } catch (err) {
    if (ctl.signal.aborted || (err && err.name === 'AbortError')) {
      bot.text = bot.text.trim() ? bot.text.trim() + '\n\n*(gestoppt)*' : '*(gestoppt)*';
      return;
    }
    if (err.code === 'cut' && bot.text.trim().length > 200) {   // Verbindung mitten in der Antwort weg: das Bisherige behalten
      bot.text = bot.text.trim() + '\n\n*(Verbindung unterbrochen – die Antwort ist unvollständig)*';
      return;
    }
    fallback(aiProblem(err.code === 'cut' ? aiErr('network', err.message) : err));
    return;
  }
  bot.text = bot.text.trim();
  if (finish === 'BLOCKED' || /^(SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII)$/.test(finish)) {
    if (!bot.text) { bot.text = 'Dazu kann ich leider keine Antwort geben.'; return; }
  }
  if (finish === 'RECITATION' && bot.text.length < 200) {
    fallback({ note: 'Gemini hat die Antwort abgebrochen, weil sie zu nah am Buchtext war. Hier die passenden Stellen aus deinen Büchern.', retry: true });
    return;
  }
  if (!bot.text) { fallback({ note: 'Gemini hat keine Antwort geliefert. Hier die Antwort direkt aus deinen Büchern.', retry: true }); return; }
  if (finish === 'RECITATION') bot.text += '\n\n*(Antwort abgebrochen – sie war zu nah am Buchtext. Lies die Stelle über die Quellen nach.)*';
  else if (finish === 'MAX_TOKENS') bot.text += '\n\n*(Antwort gekürzt)*';
  // KI-Verlauf kompakt: Frage und fertige Antwort (ohne Kontext und Werkzeug-Runden)
  chat.api.push({ role: 'user', parts: [{ text: q }] }, { role: 'model', parts: [{ text: (answer || bot.text).trim() }] });
  if (chat.api.length > AI_HISTORY) chat.api.splice(0, chat.api.length - AI_HISTORY);
}

/** Verbindung prüfen (Einstellungen): Anmeldung, Server, Schlüssel und Modell – ohne Kontingent zu verbrauchen */
async function pingRatgeber() {
  const why = aiBlocker();
  if (why) throw aiErr('setup', why.replace(/ –.*$| Bis dahin.*$/, ''));
  const res = await callRatgeber({ action: 'ping' });
  return res.json();
}

/* =========================================================
   SPRACHE: Erkennung (Mikrofon)
   ========================================================= */

const Speech = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  function start(cb) {
    stop();
    let finalText = '';
    let interim = '';
    let error = null;
    try {
      rec = new SR();
    } catch (e) { cb.onEnd('', 'not-supported'); return; }
    rec.lang = 'de-DE';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => cb.onStart && cb.onStart();
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      cb.onText((finalText + interim).trim());
    };
    rec.onerror = (e) => { error = e.error || 'error'; };
    rec.onend = () => {
      const text = (finalText || interim).trim();
      rec = null;
      cb.onEnd(text, text ? null : error || 'no-speech');
    };
    try { rec.start(); } catch (e) { rec = null; cb.onEnd('', 'not-allowed'); }
  }
  function stop() { if (rec) { try { rec.stop(); } catch (e) { /* schon beendet */ } } }
  return { supported: !!SR, start, stop, active: () => !!rec };
})();

/* =========================================================
   DIALOGE: Buchseite, Freischalten, Einstellungen
   ========================================================= */

/** Quellen-Knopf irgendwo in der App: Buchseite öffnen (Bücher bei Bedarf erst laden oder freischalten) */
function openCite(bookId, p) {
  if (Wissen.ready()) { pageSheet(bookId, p); return; }
  if (!Wissen.unlocked()) { booksSheet(); return; }
  Wissen.load().then(() => pageSheet(bookId, p)).catch(() => toast('Bücher konnten nicht geladen werden'));
}
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-cite]');
  if (!b) return;
  const [bk, p] = b.dataset.cite.split(':');
  openCite(bk, Number(p));
});

/* ---------- Buchseite: so wie im Buch (Seitenbild), wahlweise als Text ---------- */
const pageState = { zoom: false, text: false };

function pageSheet(bookId, p) {
  if (!Wissen.ready()) { toast('Bücher nicht freigeschaltet'); return; }
  const b = Wissen.book(bookId);
  const total = b.pages || 0;
  if (p < 1 || (total && p > total)) return;
  const c = Wissen.page(bookId, p);   // erkannter Text (fehlt bei Titel und Inhaltsverzeichnis)
  openSheet(`${sheetHead(`${esc(b.title)} · S. ${p}`, 'book')}
    <div class="page-view ${pageState.zoom ? 'zoom' : ''}" id="pgView">
      <div class="page-frame" id="pgFrame"><div class="page-load"><span class="spin"></span>Seite wird geladen …</div></div>
    </div>
    <div class="page-tools">
      <button class="btn small" id="pgPrev" ${p > 1 ? '' : 'disabled'} aria-label="Vorherige Seite">${ico('chevl')}${p > 1 ? p - 1 : ''}</button>
      <button class="ibtn ${pageState.zoom ? 'on' : ''}" id="pgZoom" aria-label="${pageState.zoom ? 'Verkleinern' : 'Vergrößern'}">${ico(pageState.zoom ? 'minus' : 'plus')}</button>
      ${c ? `<button class="ibtn ${pageState.text ? 'on' : ''}" id="pgText" aria-label="Als Text anzeigen">${ico('note')}</button>` : ''}
      <button class="btn small" id="pgNext" ${!total || p < total ? '' : 'disabled'} aria-label="Nächste Seite">${!total || p < total ? p + 1 : ''}${ico('chevr')}</button>
    </div>
    ${c && c.t ? `<p class="hint small center page-chapter">${esc(c.t)}</p>` : ''}
    <div class="page-text" id="pgTextBox" ${pageState.text && c ? '' : 'hidden'}>${c ? esc(c.x) : ''}</div>`, (root) => {
    const view = $('#pgView', root);
    const frame = $('#pgFrame', root);
    const go = (to) => { if (to >= 1 && (!total || to <= total)) pageSheet(bookId, to); };
    Wissen.pageImage(bookId, p).then((url) => {
      if (!frame.isConnected) return;
      frame.innerHTML = `<img class="page-img" id="pgImg" src="${url}" alt="${esc(b.title)}, Seite ${p}">`;
      $('#pgImg', root).onclick = () => setZoom(!pageState.zoom);
      if (!total || p < total) Wissen.pageImage(bookId, p + 1).catch(() => {});   // nächste Seite schon vorbereiten
    }).catch(() => {
      if (!frame.isConnected) return;
      frame.innerHTML = `<div class="page-load">${navigator.onLine === false ? 'Ohne Internet ist dieses Seitenbild noch nicht auf dem Gerät. Unter „Deine Bücher“ lassen sich alle Seiten für unterwegs speichern.' : 'Das Seitenbild konnte nicht geladen werden.'}</div>`;
      const box = $('#pgTextBox', root);
      if (box && c) box.hidden = false;
    });
    const setZoom = (on) => {
      pageState.zoom = on;
      view.classList.toggle('zoom', on);
      const z = $('#pgZoom', root);
      z.classList.toggle('on', on);
      z.innerHTML = ico(on ? 'minus' : 'plus');
      z.setAttribute('aria-label', on ? 'Verkleinern' : 'Vergrößern');
    };
    $('#pgZoom', root).onclick = () => setZoom(!pageState.zoom);
    if ($('#pgText', root)) $('#pgText', root).onclick = () => {
      pageState.text = !pageState.text;
      $('#pgText', root).classList.toggle('on', pageState.text);
      $('#pgTextBox', root).hidden = !pageState.text;
    };
    $('#pgPrev', root).onclick = () => go(p - 1);
    $('#pgNext', root).onclick = () => go(p + 1);
    // Blättern durch Wischen (nicht im vergrößerten Modus – dort wird verschoben)
    let x0 = null, y0 = null;
    view.addEventListener('touchstart', (e) => { if (pageState.zoom || e.touches.length !== 1) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    view.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - x0, dy = t.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 50) go(dx < 0 ? p + 1 : p - 1);
    }, { passive: true });
  }, { full: true, cls: 'page-sheet' });
}

const PAGES_MB = 31;   // alle Seitenbilder zusammen (ca.)
let pageDownload = null;

function booksSheet() {
  const ok = Wissen.ready();
  openSheet(`${sheetHead('Deine Bücher', 'book')}
    ${ok ? `<div class="panel">${Wissen.books().map((b) => `<div class="row-item flat book-row">${ico('book')}<div class="grow"><div class="t">${esc(b.title)}</div><div class="s">${b.pages} Seiten</div></div><button class="btn small" data-read="${b.id}">Lesen</button></div>`).join('')}</div>
      <p class="hint">Freigeschaltet – auch auf deinen anderen Geräten, sobald sie synchronisiert sind. Mit „Lesen“ blätterst du durchs Buch, so wie es im PDF aussieht.</p>
      <span class="label">Für unterwegs</span>
      <p class="hint" id="pgStore">Seitenbilder auf diesem Gerät: …</p>
      <button class="btn" id="pgSave">${ico('download')}Alle Seiten offline speichern (ca. ${PAGES_MB} MB)</button>
      <div class="gap"></div>
      <button class="btn danger" id="bkLock">${ico('lock')}Auf diesem Gerät sperren</button>`
    : `<p>Deine Bücher liegen verschlüsselt in der App, damit sie im öffentlichen GitHub-Repo nicht lesbar sind. Gib einmal den Freischalt-Code ein – danach stehen sie auf diesem Gerät (und über die Synchronisierung auf deinen anderen) bereit, auch offline.</p>
      <form id="bkForm">
        <label class="lbl" for="bkCode">Freischalt-Code</label>
        <input class="field code-field" id="bkCode" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done">
        <p class="hint small" id="bkMsg"></p>
        <button class="btn primary" type="submit" id="bkGo">${ico('key')}Freischalten</button>
      </form>`}`, (root) => {
    $$('[data-read]', root).forEach((btn) => btn.onclick = () => pageSheet(btn.dataset.read, 1));
    const store = $('#pgStore', root);
    const showStored = () => Wissen.pagesStored().then((n) => {
      if (!store.isConnected || pageDownload) return;
      const total = Wissen.pageTotal();
      store.textContent = n >= total ? `Alle ${total} Seiten sind auf diesem Gerät – auch ohne Internet lesbar.` : `Seitenbilder auf diesem Gerät: ${n} von ${total}. Angesehene Seiten werden automatisch aufgehoben.`;
      const save = $('#pgSave', root);
      if (save) save.hidden = n >= total;
    });
    if (store) showStored();
    if ($('#pgSave', root)) $('#pgSave', root).onclick = async () => {
      const save = $('#pgSave', root);
      if (pageDownload) { pageDownload.stop = true; return; }
      pageDownload = { stop: false };
      save.innerHTML = `${ico('stop')}Abbrechen`;
      const res = await Wissen.downloadPages((d, t) => { if (store.isConnected) store.textContent = `Speichere Seiten … ${d} von ${t}`; }, () => pageDownload.stop);
      const stopped = pageDownload.stop;
      pageDownload = null;
      if (save.isConnected) save.innerHTML = `${ico('download')}Alle Seiten offline speichern (ca. ${PAGES_MB} MB)`;
      if (res.failed) toast(`${res.failed} Seiten konnten nicht geladen werden – später nochmal versuchen`);
      else if (!stopped) toast('Alle Seiten offline gespeichert');
      if (store.isConnected) showStored();
    };
    if ($('#bkLock', root)) $('#bkLock', root).onclick = () => {
      if (!confirm('Bücher auf diesem Gerät sperren? Du brauchst dann wieder den Code.')) return;
      Wissen.lock(); closeSheet(); render();
    };
    if ($('#bkForm', root)) {
      $('#bkForm', root).onsubmit = async (e) => {
        e.preventDefault();
        const code = $('#bkCode').value;
        $('#bkGo').disabled = true;
        $('#bkMsg').textContent = 'Prüfe den Code …';
        try {
          await Wissen.unlock(code);
          blurActive();
          toast('Bücher freigeschaltet');
          closeSheet();
          render();
        } catch (err) {
          $('#bkMsg').textContent = err.message || 'Freischalten fehlgeschlagen.';
          $('#bkGo').disabled = false;
        }
      };
      $('#bkCode').focus();
    }
  }, { full: true });
}

/* ---------- Einstellungen ---------- */

function settingsSheet() {
  const books = Wissen.ready() || Wissen.unlocked();
  openSheet(`${sheetHead('Ratgeber', 'gear')}
    <span class="label">KI-Antworten (Google Gemini)</span>
    <div class="seg" id="aiSeg">${[['off', 'Aus'], ['on', 'An']].map(([k, l]) => `<button data-ai="${k}" class="${(aiCfg.on ? 'on' : 'off') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="hint">Mit KI wertet <b>${AI_NAME}</b> deine Trainings- und Ernährungsdaten aus und antwortet frei formuliert – auf Grundlage deiner Bücher, mit Seitenangaben zum Nachlesen. Der API-Schlüssel liegt sicher auf deinem Supabase-Server (Funktion „ratgeber“), nicht in der App. Dafür musst du in der App angemeldet sein.</p>
    <button class="btn" id="aiTest">${ico('check')}Verbindung testen</button>
    <p class="hint small center" id="aiMsg"></p>
    <p class="hint small">Kostenloser Tarif von Google: nur wenige Anfragen pro Minute und pro Tag (bei Gemini 3.8 Flash derzeit etwa 20 am Tag). Eine Frage braucht meist eine Anfrage, mit Nachschlagen zwei bis drei. Ist das Kontingent aufgebraucht, antwortet der Ratgeber direkt aus deinen Büchern. Im kostenlosen Tarif darf Google die Anfragen – deine Frage, Buchauszüge sowie deine Trainings- und Ernährungsdaten – zur Verbesserung seiner Dienste verwenden.</p>

    <span class="label">Bücher</span>
    <button class="value-btn" id="setBooks">${ico(books ? 'book' : 'lock')}<span>Deine Bücher</span><b class="${books ? '' : 'unset'}">${books ? 'aktiv' : 'freischalten'}</b></button>

    <span class="label">Verlauf</span>
    <button class="btn danger" id="setClear">${ico('trash')}Chatverlauf löschen</button>`, (root) => {
    const msg = $('#aiMsg', root);
    let testing = 0;
    const test = async () => {
      const run = ++testing;
      msg.textContent = 'Teste die Verbindung …';
      try {
        const r = await pingRatgeber();
        if (run !== testing || !msg.isConnected) return;
        msg.textContent = `Verbindung steht: ${r && r.name ? r.name : AI_NAME} ist bereit. Der Schlüssel liegt sicher auf dem Server.`;
      } catch (err) {
        if (run !== testing || !msg.isConnected) return;
        msg.textContent = err.code === 'setup' ? err.message : aiProblem(err).note.replace(/ Hier die Antwort direkt aus deinen Büchern\.$/, '');
      }
    };
    $$('[data-ai]', root).forEach((b) => b.onclick = () => {
      aiCfg.on = b.dataset.ai === 'on';
      saveAi();
      $$('[data-ai]', root).forEach((x) => x.classList.toggle('on', x === b));
      if (aiCfg.on) test(); else msg.textContent = 'KI-Antworten aus – der Ratgeber antwortet direkt aus deinen Büchern.';
    });
    $('#aiTest', root).onclick = test;
    $('#setBooks', root).onclick = booksSheet;
    $('#setClear', root).onclick = () => {
      if (!confirm('Chatverlauf löschen?')) return;
      if (chatState.busy) stopAnswer();
      chat = newChat(); saveChat(); closeSheet(); render();
    };
  }, { full: true, onClose: () => { if (current().view === 'ratgeber' && !chatState.busy) setTimeout(render, 0); } });
}

/** Für app.js: Beim Antworten keine Neuzeichnung der Ansicht durch den Sync; beim Verlassen Mikrofon aus */
const Ratgeber = { busy: () => chatState.busy, leave: () => Speech.stop() };
