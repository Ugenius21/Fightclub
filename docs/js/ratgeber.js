'use strict';

/* =========================================================
   RATGEBER – Chat mit deinen Büchern

   - Fragen per Text oder Sprache (Spracherkennung des iPhones; ohne sie:
     Diktier-Taste der Tastatur), Antworten auf Wunsch vorgelesen.
   - Grundlage sind deine drei Bücher (js/wissen.js) und deine Daten in der
     App (js/rechner.js: Formeln der Bücher, z. B. Wasserbedarf).
   - Ohne KI-Schlüssel: Antworten direkt aus den Büchern + Rechner,
     kostenlos und offline.
   - Mit eigenem Anthropic-Schlüssel: Claude antwortet frei, sucht dafür
     selbst in den Büchern und liest deine Daten (Werkzeuge). Der Schlüssel
     bleibt nur auf diesem Gerät.
   ========================================================= */

const AI_KEY = 'fightclub-ai';
const CHAT_KEY = 'fightclub-chat';
const AI_MODELS = [
  ['claude-opus-5-5', 'Opus 5.5', 'Beste Antworten · etwa 5–15 Cent pro Frage'],
  ['claude-sonnet-5-5', 'Sonnet 5.5', 'Sehr gut · etwa 3–8 Cent pro Frage'],
  ['claude-haiku-5-5', 'Haiku 5.5', 'Einfacher · unter 1 Cent pro Frage'],
];
const modelName = (id) => (AI_MODELS.find((m) => m[0] === id) || [id, id])[1];

const loadJSON = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; } catch (e) { return fallback; } };
const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

let aiCfg = { key: '', model: 'claude-opus-5-5', speak: 'voice', ...loadJSON(AI_KEY, {}) };
const saveAi = () => saveJSON(AI_KEY, aiCfg);

// Eigene Kennungen: Diese Datei wird vor app.js ausgeführt (dort steht uid)
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const newChat = () => ({ v: 1, id: rid(), created: Date.now(), ui: [], api: [] });
let chat = loadJSON(CHAT_KEY, null);
if (!chat || chat.v !== 1 || !Array.isArray(chat.ui) || !Array.isArray(chat.api)) chat = newChat();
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

/** Klartext zum Vorlesen (ohne Markdown und Quellen) */
function plainText(text) {
  return String(text || '')
    .replace(CITE_RE, '')
    .replace(/[*_`#>|]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\bkcal\b/g, 'Kilokalorien').replace(/\bKH\b/g, 'Kohlenhydrate').replace(/(\d)\s*g\b/g, '$1 Gramm')
    .replace(/(\d)\s*kg\b/g, '$1 Kilo').replace(/(\d)\s*l\b/g, '$1 Liter').replace(/(\d)\s*ml\b/g, '$1 Milliliter')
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

function msgHtml(m) {
  if (m.role === 'user') {
    return `<div class="msg me" id="m-${m.id}"><div class="bubble">${esc(m.text)}${m.voice ? `<span class="voice-tag">${ico('mic')}</span>` : ''}</div></div>`;
  }
  const canSpeak = !m.streaming && (m.text || m.mode === 'local');
  return `<div class="msg bot ${m.streaming ? 'streaming' : ''} ${m.error ? 'failed' : ''}" id="m-${m.id}">
    <div class="bubble md">${botHtml(m)}</div>
    ${canSpeak || m.src ? `<div class="msg-foot">
      ${m.mode === 'local' ? '<span class="msg-mode">Aus deinen Büchern · ohne KI</span>' : m.model ? `<span class="msg-mode">${esc(modelName(m.model))}</span>` : ''}
      ${canSpeak ? `<button class="msg-act" data-speak="${m.id}" aria-label="Vorlesen">${ico('speaker')}</button>` : ''}
    </div>` : ''}
  </div>`;
}

function introHtml() {
  const books = Wissen.ready() || Wissen.unlocked();
  const ai = !!aiCfg.key;
  const ideas = Rechner.suggestions();
  return `<div class="chat-intro">
    <div class="intro-ico">${ico('chat')}</div>
    <h2>Dein Ratgeber</h2>
    <p>Frag mich zu Training und Ernährung – per Text oder mit dem Mikrofon. Ich antworte auf Grundlage deiner Bücher <b>Ernährungspedia</b>, <b>Trainingspedia</b> und <b>Trainingspedia Pro</b> und rechne mit deinen Daten aus der App.</p>
    <div class="intro-status">
      <button class="value-btn" id="rgBooks">${ico(books ? 'book' : 'lock')}<span>Bücher</span><b class="${books ? '' : 'unset'}">${books ? 'freigeschaltet' : 'freischalten'}</b></button>
      <button class="value-btn" id="rgAi">${ico('key')}<span>KI-Antworten</span><b class="${ai ? '' : 'unset'}">${ai ? esc(modelName(aiCfg.model)) : 'aus'}</b></button>
    </div>
    ${ai ? '' : '<p class="hint small">Ohne KI antwortet der Ratgeber direkt mit den passenden Buchstellen und rechnet mit deinen Daten – kostenlos und offline. Mit einem eigenen Schlüssel antwortet Claude frei formuliert.</p>'}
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

  // Eingabezeile nur einmal anlegen – Text und Fokus bleiben beim Neuzeichnen erhalten
  if (!$('#chatForm')) {
    $('#footHolder').innerHTML = `<div class="chat-bar">
      <div class="chat-hint" id="chatHint" hidden></div>
      <form class="chat-form" id="chatForm" action="#">
        <button type="button" class="chat-mic" id="chatMic" aria-label="Frage sprechen">${ico('mic')}</button>
        <textarea id="chatIn" rows="1" placeholder="Deine Frage …" enterkeyhint="send" autocomplete="off" autocapitalize="sentences" aria-label="Frage"></textarea>
        <button type="submit" class="chat-send" id="chatSend" aria-label="Senden">${ico('send')}</button>
      </form>
    </div>`;
    bindChatBar();
  }
  paintBar();

  $('#rgNew').onclick = () => {
    if (chatState.busy) stopAnswer();
    if (chat.ui.length && !confirm('Neuen Chat beginnen? Der bisherige Verlauf wird gelöscht.')) return;
    Voice.stop();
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
  $$('[data-speak]', root).forEach((b) => b.onclick = () => {
    const m = chat.ui.find((x) => x.id === b.dataset.speak);
    if (!m) return;
    if (Voice.speaking() === m.id) Voice.stop();
    else Voice.speak(m.mode === 'local' ? localSpeech(m) : m.text, m.id);
  });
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

/* ---------------- Eingabezeile ---------------- */

function paintBar() {
  const send = $('#chatSend');
  if (!send) return;
  send.innerHTML = ico(chatState.busy ? 'stop' : 'send');
  send.setAttribute('aria-label', chatState.busy ? 'Antwort stoppen' : 'Senden');
  send.classList.toggle('stop', chatState.busy);
  $('#chatMic').classList.toggle('on', Speech.active());
}

function hint(text, ms = 0) {
  const h = $('#chatHint');
  if (!h) return;
  clearTimeout(hint.t);
  h.textContent = text || '';
  h.hidden = !text;
  if (text && ms) hint.t = setTimeout(() => { h.hidden = true; }, ms);
}

function autoGrow() {
  const t = $('#chatIn');
  if (!t) return;
  t.style.height = 'auto';
  t.style.height = Math.min(t.scrollHeight, 132) + 'px';
}

function bindChatBar() {
  const input = $('#chatIn');
  input.addEventListener('input', autoGrow);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
  });
  const submit = () => {
    if (chatState.busy) { stopAnswer(); return; }
    const q = input.value.trim();
    if (!q) { input.focus(); return; }
    input.value = '';
    autoGrow();
    Voice.unlock();
    send(q);
  };
  $('#chatForm').onsubmit = (e) => { e.preventDefault(); submit(); };
  $('#chatMic').onclick = () => {
    Voice.unlock();
    Voice.stop();
    if (Speech.active()) { Speech.stop(); return; }
    listen();
  };
}

/** Spracheingabe: Gesprochenes erscheint im Feld und wird am Ende gesendet. */
function listen() {
  const input = $('#chatIn');
  const before = input.value.trim();
  if (!Speech.supported) {
    hint('Sprich deine Frage mit der Diktier-Taste (Mikrofon) unten auf der Tastatur.', 6000);
    input.focus();
    return;
  }
  Speech.start({
    onStart: () => { paintBar(); hint('Ich höre zu … Tippe nochmal aufs Mikrofon, wenn du fertig bist.'); },
    onText: (txt) => { input.value = (before ? before + ' ' : '') + txt; autoGrow(); },
    onEnd: (txt, err) => {
      paintBar();
      if (err) {
        input.value = before;
        autoGrow();
        if (err === 'no-speech') hint('Nichts gehört – tippe aufs Mikrofon und sprich deine Frage.', 4000);
        else if (err === 'not-allowed' || err === 'service-not-allowed') {
          hint('Spracherkennung nicht erlaubt. Nutze die Diktier-Taste der Tastatur – oder erlaube Mikrofon und Spracherkennung in den iPhone-Einstellungen.', 8000);
          input.focus();
        } else if (err !== 'aborted') {
          hint('Spracheingabe gerade nicht möglich – nutze die Diktier-Taste der Tastatur.', 6000);
          input.focus();
        } else hint('');
        return;
      }
      hint('');
      const q = (before ? before + ' ' : '') + txt;
      if (txt.trim() && !chatState.busy) {
        input.value = '';
        autoGrow();
        send(q.trim(), { voice: true });
      }
    },
  });
}

/* =========================================================
   FRAGEN & ANTWORTEN
   ========================================================= */

async function send(question, opts = {}) {
  const q = String(question || '').trim();
  if (!q || chatState.busy) return;
  hint('');
  addMsg({ id: rid(), role: 'user', text: q, voice: !!opts.voice, t: Date.now() });
  const bot = { id: rid(), role: 'bot', text: '', streaming: true, status: '', q, t: Date.now() };
  chatState.busy = true;
  chatState.msgId = bot.id;
  paintBar();
  addMsg(bot);
  saveChat();

  try { await Wissen.load(); } catch (e) { /* Bücher fehlen – trotzdem antworten */ }

  const useAi = !!aiCfg.key && navigator.onLine !== false;
  try {
    if (useAi) await askClaude(q, bot);
    else Object.assign(bot, localAnswer(q, { offline: !!aiCfg.key }));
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
  const speak = aiCfg.speak === 'always' || (aiCfg.speak === 'voice' && opts.voice);
  if (speak && !bot.error && (bot.text || bot.mode === 'local')) Voice.speak(bot.mode === 'local' ? localSpeech(bot) : bot.text, bot.id);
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

function localAnswer(q, opts = {}) {
  const calc = Rechner.ask(q);
  const hits = Wissen.ready() ? Wissen.search(q, 6) : [];
  const top = hits.length ? hits[0].score : 0;
  const chosen = hits.filter((h, i) => i < (calc ? 2 : 3) && h.score >= Math.max(1.2, top * 0.45));
  return {
    mode: 'local',
    calc: calc || null,
    hits: chosen.map((h) => ({ id: h.chunk.id, ex: excerpt(h.chunk, q) })),
    locked: !Wissen.ready(),
    offline: !!opts.offline,
    text: '',
  };
}

function localHtml(m) {
  let html = '';
  if (m.offline) html += '<p class="hint small">Keine Internetverbindung – die Antwort kommt direkt aus deinen Büchern.</p>';
  if (m.calc) html += `<div class="calc-box">${mdHtml(m.calc.md)}${m.calc.goto ? `<button class="btn small" data-goto="${esc(m.calc.goto[0])}">${esc(m.calc.goto[1])}</button>` : ''}</div>`;
  const hits = (m.hits || []).map((h) => ({ ...h, c: Wissen.chunk(h.id) })).filter((h) => h.c);
  if (hits.length) {
    html += `<p class="lead">${m.calc ? 'Mehr dazu in deinen Büchern:' : 'Das steht in deinen Büchern dazu:'}</p>`;
    html += hits.map((h) => `<blockquote>${h.c.t ? `<b>${esc(h.c.t)}</b><br>` : ''}${esc(h.ex)}<br>${citeHtml(Wissen.book(h.c.b).title, String(h.c.p))}</blockquote>`).join('');
  } else if (!m.calc) {
    html += m.locked
      ? '<p>Deine Bücher sind auf diesem Gerät noch nicht freigeschaltet – deshalb kann ich dort nicht nachsehen.</p><button class="btn small" data-open-books>' + ico('lock') + 'Bücher freischalten</button>'
      : '<p>Dazu habe ich in deinen Büchern nichts Passendes gefunden. Versuch es mit anderen Worten – z. B. einem Fachbegriff wie „Kaloriendefizit“, „Satzpause“ oder „Proteinbedarf“.</p>';
  }
  if (!aiCfg.key && !m.offline) html += '<p class="hint small">Frei formulierte Antworten gibt es mit KI: <button class="link-btn" data-open-ai>KI einrichten</button></p>';
  return html;
}

function localSpeech(m) {
  const parts = [];
  if (m.calc) parts.push(m.calc.md);
  (m.hits || []).forEach((h) => parts.push(h.ex));
  return parts.join('\n');
}

/* ---------------- Mit KI: Claude ---------------- */

let sdkLoading = null;
function loadSdk() {
  if (window.AnthropicSDK) return Promise.resolve(window.AnthropicSDK);
  if (!sdkLoading) {
    sdkLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/anthropic-sdk.js';
      s.onload = () => resolve(window.AnthropicSDK);
      s.onerror = () => { sdkLoading = null; s.remove(); reject(new Error('KI-Baustein konnte nicht geladen werden.')); };
      document.head.appendChild(s);
    });
  }
  return sdkLoading;
}

const AI_TOOLS = [
  {
    name: 'buecher_durchsuchen',
    description: 'Durchsucht die drei Bücher des Nutzers (Ernährungspedia, Trainingspedia, Trainingspedia Pro) und liefert die passendsten Buchseiten im Wortlaut mit Buch und Seitenzahl. Kurze deutsche Suchbegriffe funktionieren am besten (z. B. „Wasserbedarf“, „Proteinbedarf Diät“, „Satzpause Hypertrophie“). Ruf das Werkzeug mehrmals mit anderen Begriffen auf, wenn die Treffer nicht passen.',
    input_schema: {
      type: 'object',
      properties: {
        suchbegriffe: { type: 'string', description: 'Suchbegriffe, z. B. „Kaloriendefizit Fettabbau“' },
        buch: { type: 'string', enum: ['alle', 'Ernährungspedia', 'Trainingspedia', 'Trainingspedia Pro'], description: 'Optional: nur in einem Buch suchen' },
      },
      required: ['suchbegriffe'],
    },
    eager_input_streaming: true,
  },
  {
    name: 'meine_daten',
    description: 'Liefert die aktuellen Daten des Nutzers aus der App: heutiges Datum, Körperdaten (Geschlecht, Alter, Größe, Gewicht mit Verlauf, Körperfett, Aktivität, Ziel), Tagesziele, Ernährung der letzten Tage, Wasser, Trainingshäufigkeit, Übungen mit Bestwerten – und die mit den Formeln der Bücher berechneten Werte (z. B. Wasserbedarf, Erhaltungskalorien, Makros). Für alle persönlichen Fragen verwenden.',
    input_schema: { type: 'object', properties: {}, required: [] },
    eager_input_streaming: true,
  },
  {
    name: 'trainingsverlauf',
    description: 'Liefert den Verlauf einer Übung aus dem Trainingstagebuch des Nutzers: Datum, alle Sätze (Gewicht × Wiederholungen), Notizen, Bestwerte und geschätztes 1RM. Für Fragen zu Steigerung, Stagnation und Fortschritt.',
    input_schema: { type: 'object', properties: { uebung: { type: 'string', description: 'Name der Übung, z. B. „Bankdrücken“' } }, required: ['uebung'] },
    eager_input_streaming: true,
  },
];

const AI_SYSTEM = `Du bist der Ratgeber in „Fightclub“, der Trainings- und Ernährungs-App des Nutzers. Du berätst zu Krafttraining, Muskelaufbau, Fettabbau, Ernährung und Regeneration.

Fundament deiner Antworten sind die drei Bücher des Nutzers: „Ernährungspedia“, „Trainingspedia“ und „Trainingspedia Pro“.
- Such bei jeder Sachfrage zuerst mit buecher_durchsuchen in den Büchern – gern mehrmals mit anderen Begriffen – und stütz deine Antwort auf die gefundenen Stellen und auf das Kernwissen unten.
- Übernimm die Empfehlungen, Zahlen und Rechenwege der Bücher. Weicht allgemeines Wissen davon ab, folg den Büchern und erwähne den Unterschied kurz.
- Belege Aussagen aus den Büchern mit der Quelle in eckigen Klammern, genau in dieser Form: [Ernährungspedia S. 12], [Trainingspedia S. 40], [Trainingspedia Pro S. 7].
- Ergänzendes Wissen, das nicht aus den Büchern stammt, ist willkommen – kennzeichne es knapp, z. B. mit „Ergänzend:“.
- Die Buchtexte stammen aus einer automatischen Texterkennung. Offensichtliche Erkennungsfehler (z. B. „4]“ statt „4,1“) korrigierst du stillschweigend.
- Findest du in den Büchern nichts dazu, sag das offen und antworte mit allgemeinem Wissen.

Persönliche Fragen („mein Kalorienbedarf“, „wie viel soll ich trinken“, „wie steigere ich mein Bankdrücken“): Hol dir die Daten mit meine_daten bzw. trainingsverlauf und rechne mit den Formeln der Bücher; zeig den Rechenweg kurz. Fehlen Angaben, sag, wo man sie einträgt (Profil → Körperdaten, Fortschritt → Körpergewicht), und rechne mit einer sinnvollen Annahme.

Stil: Deutsch, du-Form, freundlich und direkt. Erst die Antwort, dann die Begründung – kurz und praktisch, gut lesbar auf dem Handy: kurze Absätze, Aufzählungen, **fett** für Kernzahlen. Keine Tabellen, keine Emojis, Überschriften höchstens mit ###. Bei Schmerzen, Verletzungen, Krankheiten, Medikamenten oder Essstörungen gibst du nur allgemeine Hinweise und rätst zu ärztlichem Rat.

Die App, falls du auf etwas verweist: Training (Pläne, Training erfassen, Aufwärmsätze im Übungsmenü), Ernährung (Tagebuch mit Wasser-Tracker, Lebensmittelsuche, Scanner, Rezepte, Tagesziele, Statistik mit Verbrauch & Tempo), Kalender, Fortschritt (Übungen mit 1RM, Gewicht mit Wochenschnitt, Volumen pro Muskel), Ratgeber (dieser Chat), Profil (Körperdaten, Richtwerte, Darstellung, Sync, Export).`;

function systemPrompt() {
  const core = Wissen.core();
  return core ? `${AI_SYSTEM}\n\n<kernwissen>\nKernaussagen und Formeln aus den Büchern (zusammengefasst):\n${core}\n</kernwissen>` : `${AI_SYSTEM}\n\nHinweis: Die Bücher sind auf diesem Gerät nicht freigeschaltet – das Werkzeug buecher_durchsuchen liefert dann nichts. Antworte mit allgemeinem Wissen und sag dazu, dass die Bücher freigeschaltet werden können (Ratgeber → Einstellungen).`;
}

const BOOK_FILTER = { 'Ernährungspedia': 'ern', 'Trainingspedia': 't1', 'Trainingspedia Pro': 'tpro' };

function runTool(block, found) {
  const input = block.input && typeof block.input === 'object' ? block.input : {};
  const fail = (msg) => ({ type: 'tool_result', tool_use_id: block.id, is_error: true, content: msg });
  try {
    if (block.name === 'buecher_durchsuchen') {
      const q = typeof input.suchbegriffe === 'string' ? input.suchbegriffe.trim().slice(0, 200) : '';
      if (!q) return fail('Bitte Suchbegriffe angeben.');
      if (!Wissen.ready()) return { type: 'tool_result', tool_use_id: block.id, content: 'Die Bücher sind auf diesem Gerät nicht freigeschaltet. Antworte mit allgemeinem Wissen und weise kurz darauf hin.' };
      const bookId = BOOK_FILTER[input.buch] || null;
      const hits = Wissen.search(q, 5, { book: bookId });
      if (!hits.length) return { type: 'tool_result', tool_use_id: block.id, content: `Keine Treffer für „${q}“. Probier andere oder allgemeinere Begriffe.` };
      hits.forEach((h) => found.add(h.chunk.id));
      const text = hits.map((h, i) => {
        const c = h.chunk;
        return `<treffer nr="${i + 1}" quelle="[${Wissen.book(c.b).title} S. ${c.p}]">\n${c.t ? c.t + '\n' : ''}${c.x}\n</treffer>`;
      }).join('\n\n');
      return { type: 'tool_result', tool_use_id: block.id, content: text };
    }
    if (block.name === 'meine_daten') {
      return { type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(Rechner.snapshot(), null, 1) };
    }
    if (block.name === 'trainingsverlauf') {
      const name = typeof input.uebung === 'string' ? input.uebung.trim().slice(0, 80) : '';
      if (!name) return fail('Bitte den Namen der Übung angeben.');
      return { type: 'tool_result', tool_use_id: block.id, content: Rechner.exerciseHistory(name) };
    }
    return fail(`Unbekanntes Werkzeug: ${block.name}`);
  } catch (e) {
    return fail('Fehler im Werkzeug: ' + (e && e.message));
  }
}

const TOOL_STATUS = {
  buecher_durchsuchen: (i) => `Suche in deinen Büchern${i && i.suchbegriffe ? `: „${i.suchbegriffe}“` : ''} …`,
  meine_daten: () => 'Schaue in deine Daten …',
  trainingsverlauf: (i) => `Lese deinen Trainingsverlauf${i && i.uebung ? ` (${i.uebung})` : ''} …`,
};

/** Fehler der Schnittstelle verständlich machen */
function aiError(A, err) {
  if (err instanceof A.APIUserAbortError) return null;
  if (err instanceof A.AuthenticationError) return 'Der KI-Schlüssel wurde abgelehnt. Prüfe ihn in den Ratgeber-Einstellungen.';
  if (err instanceof A.PermissionDeniedError) return 'Der KI-Schlüssel hat keine Berechtigung für dieses Modell.';
  if (err instanceof A.RateLimitError) return 'Zu viele Anfragen in kurzer Zeit – bitte einen Moment warten und erneut fragen.';
  if (err instanceof A.NotFoundError) return 'Das gewählte Modell ist nicht verfügbar. Wähle in den Einstellungen ein anderes.';
  if (err instanceof A.BadRequestError) return `Die Anfrage wurde abgelehnt: ${err.message}. Häufigster Grund: kein Guthaben mehr im Anthropic-Konto.`;
  if (err instanceof A.InternalServerError) return 'Die KI ist gerade überlastet. Bitte gleich nochmal versuchen.';
  if (err instanceof A.APIConnectionError) return 'Keine Verbindung zur KI. Prüfe dein Internet.';
  if (err instanceof A.APIError) return `KI-Fehler ${err.status || ''}: ${err.message}`;
  return err && err.message ? err.message : String(err);
}

async function askClaude(q, bot) {
  const SDK = await loadSdk();
  const A = SDK.default;
  const client = new A({ apiKey: aiCfg.key, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 120000 });
  const ctl = new AbortController();
  chatState.ctl = ctl;
  const found = new Set();
  const start = chat.api.length;      // bei Fehlern/Abbruch auf diesen Stand zurück (nur angehängt, nie verändert)
  chat.api.push({ role: 'user', content: q });
  const system = [{ type: 'text', text: systemPrompt() }];
  bot.model = aiCfg.model;

  try {
    for (let round = 0; round < 6; round++) {
      const params = {
        model: aiCfg.model,
        max_tokens: 16000,
        betas: ['thinking-binding-controls-2026-08-01', ...(aiCfg.model === 'claude-haiku-5-5' ? [] : ['server-side-fallback-2026-07-01'])],
        // Ist der Verlauf einmal nicht mehr passend (z. B. nach einem App-Update), verwirft
        // die Schnittstelle alte Denk-Blöcke, statt die Anfrage abzulehnen.
        thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
        output_config: { effort: 'low' },
        cache_control: { type: 'ephemeral' },
        system,
        tools: AI_TOOLS,
        messages: chat.api,
      };
      if (aiCfg.model !== 'claude-haiku-5-5') params.fallbacks = 'default';

      const stream = client.beta.messages.stream(params, { signal: ctl.signal });
      const before = bot.text;
      stream.on('text', (delta) => { bot.text += delta; bot.status = ''; paintMsg(bot); });
      stream.on('streamEvent', (ev) => {
        if (ev.type === 'content_block_start' && ev.content_block && ev.content_block.type === 'tool_use') {
          bot.status = (TOOL_STATUS[ev.content_block.name] || (() => 'Arbeite …'))();
          paintMsg(bot);
        }
      });
      const msg = await stream.finalMessage();

      if (msg.stop_reason === 'refusal') {
        chat.api.length = start;
        bot.text = before + (before ? '\n\n' : '') + 'Dazu kann ich leider keine Antwort geben.';
        return;
      }
      const uses = msg.content.filter((b) => b.type === 'tool_use');
      if (msg.stop_reason === 'max_tokens' && uses.length) throw new Error('Die Antwort war zu lang und wurde abgeschnitten. Bitte stell die Frage etwas enger.');
      chat.api.push({ role: 'assistant', content: msg.content });
      if (msg.stop_reason !== 'tool_use' || !uses.length) {
        if (msg.stop_reason === 'max_tokens') bot.text += '\n\n*(Antwort gekürzt)*';
        break;
      }
      // Text vor den Werkzeugen („Ich schaue nach …“) gehört nicht zur Antwort –
      // er steht im Verlauf für die KI, angezeigt wird stattdessen die Statuszeile.
      bot.text = before;
      bot.status = (TOOL_STATUS[uses[0].name] || (() => 'Arbeite …'))(uses[0].input);
      paintMsg(bot);
      chat.api.push({ role: 'user', content: uses.map((u) => runTool(u, found)) });
    }
  } catch (err) {
    chat.api.length = start;
    const text = aiError(A, err);
    if (text === null) { bot.text = bot.text ? bot.text + '\n\n*(gestoppt)*' : '*(gestoppt)*'; return; }
    // Ohne Verbindung: trotzdem mit den Büchern weiterhelfen
    if (err instanceof A.APIConnectionError) {
      Object.assign(bot, localAnswer(q, { offline: true }));
      return;
    }
    throw new Error(text);
  }
  bot.text = bot.text.trim();
  if (!bot.text) bot.text = 'Ich habe keine Antwort erhalten. Bitte frag noch einmal.';
}

/* =========================================================
   SPRACHE: Erkennung (Mikrofon) und Vorlesen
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

const Voice = (() => {
  const synth = window.speechSynthesis;
  let current = null;
  let voice = null;
  const pick = () => {
    if (!synth) return null;
    const list = synth.getVoices().filter((v) => /^de(-|_|$)/i.test(v.lang));
    return list.find((v) => /premium|enhanced|anna|helena|markus|petra/i.test(v.name)) || list.find((v) => v.localService) || list[0] || null;
  };
  if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', () => { voice = pick(); });
  /** iOS spricht erst, nachdem einmal direkt beim Antippen gesprochen wurde */
  function unlock() {
    if (!synth || unlock.done) return;
    unlock.done = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (e) { /* egal */ }
  }
  function speak(text, id) {
    if (!synth) { toast('Vorlesen wird hier nicht unterstützt'); return; }
    stop();
    const plain = plainText(text);
    if (!plain) return;
    voice = voice || pick();
    // In Sätze teilen – lange Texte bricht iOS sonst ab
    const parts = plain.match(/[^.!?…]+[.!?…]*\s*/g) || [plain];
    const queue = [];
    let buf = '';
    parts.forEach((p) => { if ((buf + p).length > 220 && buf) { queue.push(buf); buf = ''; } buf += p; });
    if (buf.trim()) queue.push(buf);
    current = id || 'x';
    queue.forEach((chunk, i) => {
      const u = new SpeechSynthesisUtterance(chunk.trim());
      u.lang = 'de-DE';
      if (voice) u.voice = voice;
      u.rate = 1.02;
      if (i === queue.length - 1) u.onend = () => { if (current === (id || 'x')) { current = null; paintSpeak(); } };
      synth.speak(u);
    });
    paintSpeak();
  }
  function stop() {
    if (!synth) return;
    current = null;
    try { synth.cancel(); } catch (e) { /* egal */ }
    paintSpeak();
  }
  function paintSpeak() {
    $$('[data-speak]').forEach((b) => {
      const on = b.dataset.speak === current;
      b.classList.toggle('on', on);
      b.innerHTML = ico(on ? 'stop' : 'speaker');
      b.setAttribute('aria-label', on ? 'Vorlesen stoppen' : 'Vorlesen');
    });
  }
  return { speak, stop, unlock, speaking: () => current, supported: !!synth };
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

function pageSheet(bookId, p) {
  const c = Wissen.page(bookId, p);
  const b = Wissen.book(bookId);
  if (!c) { toast(Wissen.ready() ? 'Seite nicht gefunden' : 'Bücher nicht freigeschaltet'); return; }
  const prev = Wissen.page(bookId, p - 1);
  const next = Wissen.page(bookId, p + 1);
  openSheet(`${sheetHead(`${esc(b.title)} · S. ${p}`, 'book')}
    ${c.t ? `<h3 class="page-title">${esc(c.t)}</h3>` : ''}
    <div class="page-text">${esc(c.x)}</div>
    <p class="hint small">Text automatisch aus dem Buch erkannt – Abbildungen und Tabellen fehlen teilweise.</p>
    <div class="btn-row">
      <button class="btn small" id="pgPrev" ${prev ? '' : 'disabled'}>${ico('chevl')}S. ${p - 1}</button>
      <button class="btn small" id="pgNext" ${next ? '' : 'disabled'}>S. ${p + 1}${ico('chevr')}</button>
    </div>`, () => {
    if (prev) $('#pgPrev').onclick = () => pageSheet(bookId, p - 1);
    if (next) $('#pgNext').onclick = () => pageSheet(bookId, p + 1);
  }, { full: true });
}

function booksSheet() {
  const ok = Wissen.ready();
  openSheet(`${sheetHead('Deine Bücher', 'book')}
    ${ok ? `<div class="panel">${Wissen.books().map((b) => `<div class="row-item flat">${ico('check')}<div class="grow"><div class="t">${esc(b.title)}</div><div class="s">${b.pages} Seiten</div></div></div>`).join('')}</div>
      <p class="hint">Freigeschaltet – auch auf deinen anderen Geräten, sobald sie synchronisiert sind.</p>
      <button class="btn danger" id="bkLock">${ico('lock')}Auf diesem Gerät sperren</button>`
    : `<p>Deine Bücher liegen verschlüsselt in der App, damit sie im öffentlichen GitHub-Repo nicht lesbar sind. Gib einmal den Freischalt-Code ein – danach stehen sie auf diesem Gerät (und über die Synchronisierung auf deinen anderen) bereit, auch offline.</p>
      <form id="bkForm">
        <label class="lbl" for="bkCode">Freischalt-Code</label>
        <input class="field code-field" id="bkCode" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done">
        <p class="hint small" id="bkMsg"></p>
        <button class="btn primary" type="submit" id="bkGo">${ico('key')}Freischalten</button>
      </form>`}`, () => {
    if ($('#bkLock')) $('#bkLock').onclick = () => {
      if (!confirm('Bücher auf diesem Gerät sperren? Du brauchst dann wieder den Code.')) return;
      Wissen.lock(); closeSheet(); render();
    };
    if ($('#bkForm')) {
      $('#bkForm').onsubmit = async (e) => {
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

function settingsSheet() {
  const books = Wissen.ready() || Wissen.unlocked();
  openSheet(`${sheetHead('Ratgeber', 'gear')}
    <span class="label">KI-Antworten (Claude)</span>
    <p class="hint">Mit einem eigenen API-Schlüssel von Anthropic antwortet Claude frei formuliert – auf Grundlage deiner Bücher und deiner Daten. Der Schlüssel bleibt nur auf diesem Gerät. Abgerechnet wird über dein Anthropic-Konto (Guthaben vorab aufladen).</p>
    <label class="lbl" for="aiKey">API-Schlüssel</label>
    <input class="field" id="aiKey" type="password" value="${esc(aiCfg.key)}" placeholder="sk-ant-…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
    <p class="hint small">Schlüssel erstellen: console.anthropic.com → API Keys. Ohne Schlüssel antwortet der Ratgeber direkt aus deinen Büchern (kostenlos, offline).</p>
    <label class="lbl">Modell</label>
    <div class="choice-list">${AI_MODELS.map(([id, name, desc]) => `<button type="button" class="choice ${aiCfg.model === id ? 'on' : ''}" data-model="${id}"><b>${name}</b><span>${desc}</span></button>`).join('')}</div>
    <div class="btn-row gap-top">
      <button class="btn primary" id="aiSave">Speichern</button>
      <button class="btn" id="aiTest">Testen</button>
    </div>
    <p class="hint small center" id="aiMsg"></p>

    <span class="label">Vorlesen</span>
    <div class="seg">${[['off', 'Aus'], ['voice', 'Bei Sprache'], ['always', 'Immer']].map(([k, l]) => `<button data-speakset="${k}" class="${aiCfg.speak === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="hint small">„Bei Sprache“: Antworten auf gesprochene Fragen werden vorgelesen.</p>

    <span class="label">Bücher</span>
    <button class="value-btn" id="setBooks">${ico(books ? 'book' : 'lock')}<span>Deine Bücher</span><b class="${books ? '' : 'unset'}">${books ? 'aktiv' : 'freischalten'}</b></button>

    <span class="label">Verlauf</span>
    <button class="btn danger" id="setClear">${ico('trash')}Chatverlauf löschen</button>`, (root) => {
    let model = aiCfg.model;
    $$('[data-model]', root).forEach((b) => b.onclick = () => { model = b.dataset.model; $$('[data-model]', root).forEach((x) => x.classList.toggle('on', x === b)); });
    $$('[data-speakset]', root).forEach((b) => b.onclick = () => {
      aiCfg.speak = b.dataset.speakset; saveAi();
      $$('[data-speakset]', root).forEach((x) => x.classList.toggle('on', x === b));
    });
    const keyVal = () => $('#aiKey').value.trim();
    $('#aiSave').onclick = () => {
      aiCfg.key = keyVal();
      aiCfg.model = model;
      saveAi();
      blurActive();
      toast(aiCfg.key ? `KI-Antworten aktiv (${modelName(model)})` : 'KI-Antworten aus');
      closeSheet();
      render();
    };
    $('#aiTest').onclick = async () => {
      const key = keyVal();
      const msg = $('#aiMsg');
      if (!key) { msg.textContent = 'Bitte zuerst einen Schlüssel eintragen.'; return; }
      msg.textContent = 'Teste …';
      try {
        const A = (await loadSdk()).default;
        const client = new A({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 0, timeout: 30000 });
        try {
          await client.models.retrieve(model);
          msg.textContent = `Schlüssel funktioniert – ${modelName(model)} ist verfügbar.`;
        } catch (err) { msg.textContent = aiError(A, err) || 'Abgebrochen'; }
      } catch (err) { msg.textContent = err.message; }
    };
    $('#setBooks').onclick = booksSheet;
    $('#setClear').onclick = () => {
      if (!confirm('Chatverlauf löschen?')) return;
      if (chatState.busy) stopAnswer();
      chat = newChat(); saveChat(); closeSheet(); render();
    };
  }, { full: true });
}

/** Für app.js: Beim Antworten keine Neuzeichnung der Ansicht durch den Sync */
const Ratgeber = { busy: () => chatState.busy, stopVoice: () => { Voice.stop(); Speech.stop(); } };
