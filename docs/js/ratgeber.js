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

// voice: gewählte Stimme (voiceURI) oder 'auto' (beste männliche deutsche Stimme) · rate: Sprechtempo
let aiCfg = { key: '', model: 'claude-opus-5-5', speak: 'voice', voice: 'auto', rate: 0.96, ...loadJSON(AI_KEY, {}) };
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

/** Klartext ohne Markdown und Quellen (z. B. als Vorschau) */
function plainText(text) {
  return String(text || '')
    .replace(CITE_RE, '')
    .replace(/[*_`#>|]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Text fürs Vorlesen: Abkürzungen und Zeichen ausschreiben, Aufzählungen zu ganzen Sätzen
   machen – so liest die Stimme flüssig, ohne an jedem „z. B.“ oder „·“ zu stocken. */
const SPEAK_RULES = [
  [/\bz\.\s?B\./g, 'zum Beispiel'], [/\bd\.\s?h\./g, 'das heißt'], [/\bu\.\s?a\./g, 'unter anderem'], [/\bbzw\./g, 'beziehungsweise'],
  [/\bca\./g, 'circa'], [/\binkl\./g, 'inklusive'], [/\bggf\./g, 'gegebenenfalls'], [/\bevtl\./g, 'eventuell'], [/\busw\./g, 'und so weiter'],
  [/\betc\./g, 'et cetera'], [/\bvgl\./g, 'vergleiche'], [/\bDr\./g, 'Doktor'], [/\bNr\./g, 'Nummer'], [/\bmind\./g, 'mindestens'], [/\bmax\./g, 'maximal'],
  [/\bS\.\s?(\d)/g, 'Seite $1'], [/\bWdh\.?/g, 'Wiederholungen'], [/\bJ\.(?=\s)/g, 'Jahre'], [/\bmin\.(?=\s)/g, 'Minuten'],
  [/\bKFA\b/g, 'Körperfettanteil'], [/\be1RM\b/g, 'geschätztes One-Rep-Max'], [/\b1\s?RM\b/g, 'One-Rep-Max'], [/\bRIR\b/g, 'R I R'], [/\bRPE\b/g, 'R P E'],
  [/\bMEV\b/g, 'M E V'], [/\bMAV\b/g, 'M A V'], [/\bMRV\b/g, 'M R V'], [/\bMV\b/g, 'M V'], [/\bKH\b/g, 'Kohlenhydrate'], [/\bIE\b/g, 'internationale Einheiten'],
  [/\bEPA\b/g, 'E P A'], [/\bDHA\b/g, 'D H A'], [/\bOK\/UK\b/g, 'Oberkörper und Unterkörper'],
  [/(\d)\s?g\/kg\b/g, '$1 Gramm pro Kilo Körpergewicht'], [/(\d)\s?mg\/kg\b/g, '$1 Milligramm pro Kilo'], [/kg\/Woche/g, 'Kilo pro Woche'], [/kg\/Monat/g, 'Kilo pro Monat'],
  [/h\/Woche/g, 'Stunden pro Woche'], [/g\/Tag\b/g, 'Gramm am Tag'],
  [/(\d)\s?kcal\b/g, '$1 Kilokalorien'], [/\bkcal\b/g, 'Kilokalorien'], [/(\d)\s?kg\b/g, '$1 Kilo'], [/(\d)\s?ml\b/g, '$1 Milliliter'], [/(\d)\s?l\b/g, '$1 Liter'],
  [/(\d)\s?mg\b/g, '$1 Milligramm'], [/(\d)\s?g\b/g, '$1 Gramm'], [/(\d)\s?h\b/g, '$1 Stunden'], [/(\d)\s?cm\b/g, '$1 Zentimeter'], [/(\d)\s?%/g, '$1 Prozent'],
  [/(\d)\s?[–-]\s?(\d)/g, '$1 bis $2'], [/(\d)\+/g, '$1 und mehr'], [/−\s?(\d)/g, 'minus $1'], [/(^|\s)\+\s?(\d)/g, '$1plus $2'],
  [/\s?×\s?/g, ' mal '], [/\s?÷\s?/g, ' geteilt durch '], [/\s?=\s?/g, ' gleich '], [/≈\s?/g, 'etwa '], [/Ø\s?/g, 'im Schnitt '],
  [/\s?→\s?/g, ', dann '], [/\s?·\s?/g, ', '], [/\s[–—]\s/g, ', '], [/[„“”"]/g, ''],
];
function speechText(text) {
  const lines = String(text || '').replace(CITE_RE, '').split('\n').map((l) => l
    .replace(/^\s*#{1,6}\s+/, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/[*_`>|]/g, '').trim()).filter(Boolean);
  // Jede Zeile (Aufzählungspunkt, Überschrift) endet als Satz – kurze, natürliche Pause
  let t = lines.map((l) => (/[.!?:;,]$/.test(l) ? l : l + '.')).join(' ');
  for (const [rx, to] of SPEAK_RULES) t = t.replace(rx, to);
  return t.replace(/\s+([.,;:!?])/g, '$1').replace(/([.,;:])(?=[^\s\d])/g, '$1 ').replace(/\s{2,}/g, ' ').trim();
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
    Voice.unlock();
    send(q);
  };
  $('#chatMic').onclick = () => {
    Voice.unlock();
    Voice.stop();
    if (Speech.active()) { Speech.stop(); return; }
    listen('bar');
  };
}

/** Eingabeseite: Feld oben, darunter Sprechen/Fragen und zur Orientierung die letzte Antwort */
function composeSheet() {
  const last = [...chat.ui].reverse().find((m) => m.role === 'bot' && !m.streaming && !m.error && (m.text || m.mode === 'local'));
  const lastText = last ? plainText(last.mode === 'local' ? localSpeech(last) : last.text).slice(0, 320) : '';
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
      Voice.unlock();
      closeSheet();
      send(q);
    };
    input.addEventListener('input', () => { chatDraft = input.value; grow(); paintBar(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
    $('#askSend', root).onclick = submit;
    $('#askMic', root).onclick = () => {
      Voice.unlock();
      Voice.stop();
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

async function send(question, opts = {}) {
  const q = String(question || '').trim();
  if (!q || chatState.busy) return;
  hint('');
  const prevUser = [...chat.ui].reverse().find((m) => m.role === 'user');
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
    else Object.assign(bot, localAnswer(q, { offline: !!aiCfg.key, prev: prevUser && prevUser.text }));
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

/** Folgefrage wie „Und im Aufbau?“ – das Thema kommt aus der vorigen Frage */
const FOLLOW_UP = /^\s*(und|aber|also|was ist mit|wie ist es mit|wie sieht es (mit|bei|im|in|aus)|was wenn|gilt das auch)\b/i;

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
    offline: !!opts.offline,
    text: '',
  };
}

function localHtml(m) {
  let html = '';
  if (m.offline) html += '<p class="hint small">Keine Internetverbindung – die Antwort kommt direkt aus deinen Büchern.</p>';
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
  if (!aiCfg.key && !m.offline) html += '<p class="hint small">Frei formulierte Antworten gibt es mit KI: <button class="link-btn" data-open-ai>KI einrichten</button></p>';
  return html;
}

/** Vorlesen ohne KI: Rechnung und Kernaussagen (sauberer Text) – sonst der beste Buchauszug */
function localSpeech(m) {
  const parts = [];
  if (m.calc) parts.push(m.calc.md);
  (m.facts || []).forEach((f) => parts.push(f));
  if (!parts.length && m.hits && m.hits[0]) parts.push(m.hits[0].ex);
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
  // Bekannte deutsche Stimmen (Apple, Microsoft, Google). Spielerei-Stimmen bleiben außen vor.
  const MALE = /\b(yannick|markus|martin|viktor|stefan|conrad|killian|florian|jonas|ralf|hans|klaus|bernd|christoph|kasper|lukas|reiner)\b/i;
  const FEMALE = /\b(anna|helena|petra|marlene|vicki|steffi|katja|hedda|amala|elke|gisela|klarissa|louisa|maja|tanja|seraphina|ingrid|sandra|google deutsch)\b/i;
  const NOVELTY = /\b(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph)\b/i;
  const quality = (v) => { const s2 = `${v.voiceURI} ${v.name}`; return /premium/i.test(s2) ? 3 : /enhanced|erweitert|natural|neural|online/i.test(s2) ? 2 : 1; };
  const gender = (v) => (MALE.test(v.name) ? 'm' : FEMALE.test(v.name) ? 'f' : '');
  const list = () => (synth ? synth.getVoices().filter((v) => /^de([-_]|$)/i.test(v.lang) && !NOVELTY.test(v.name)) : []);
  /** Beste Stimme: männlich vor unbekannt vor weiblich, dann Premium > Erweitert > Standard, Gerätestimme, Deutschland */
  const score = (v) => (gender(v) === 'm' ? 1000 : gender(v) === 'f' ? 0 : 400) + quality(v) * 100 + (v.localService ? 20 : 0) + (/^de[-_]DE/i.test(v.lang) ? 10 : 0);
  const best = () => list().sort((a, b) => score(b) - score(a))[0] || null;
  const chosen = () => {
    if (aiCfg.voice && aiCfg.voice !== 'auto') {
      const v = list().find((x) => x.voiceURI === aiCfg.voice || x.name === aiCfg.voice);
      if (v) return v;
    }
    return best();
  };
  const label = (v) => {
    const tags = [gender(v) === 'm' ? 'männlich' : gender(v) === 'f' ? 'weiblich' : '', ['', 'Standard', 'Erweitert', 'Premium'][quality(v)], /AT/i.test(v.lang) ? 'Österreich' : /CH/i.test(v.lang) ? 'Schweiz' : '', v.localService === false ? 'online' : ''];
    return tags.filter(Boolean).join(' · ');
  };
  const listeners = [];
  if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', () => listeners.forEach((fn) => fn()));

  /** iOS spricht erst, nachdem einmal direkt beim Antippen gesprochen wurde */
  function unlock() {
    if (!synth || unlock.done) return;
    unlock.done = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch (e) { /* egal */ }
  }

  /** In Abschnitte teilen: Gerätestimmen bekommen große Stücke (keine Pausen mitten im
      Gedanken), Online-Stimmen kurze (Chrome bricht lange Texte dort nach ~15 s ab). */
  function pieces(text, max) {
    const sentences = text.split(/(?<=[.!?…])\s+(?=\S)/);
    const out = [];
    let buf = '';
    sentences.forEach((x) => { if (buf && (buf + ' ' + x).length > max) { out.push(buf); buf = ''; } buf = buf ? buf + ' ' + x : x; });
    if (buf.trim()) out.push(buf);
    return out;
  }

  function speak(text, id, opts = {}) {
    if (!synth) { toast('Vorlesen wird hier nicht unterstützt'); return; }
    const plain = opts.raw ? String(text) : speechText(text);
    if (!plain) return;
    const v = opts.voice || chosen();
    const parts = pieces(plain, v && v.localService === false ? 190 : 2500);
    const key = id || 'x';
    const go = () => {
      current = key;
      parts.forEach((chunk, i) => {
        const u = new SpeechSynthesisUtterance(chunk);
        u.lang = (v && v.lang) || 'de-DE';
        if (v) u.voice = v;
        u.rate = opts.rate || aiCfg.rate || 0.96;
        u.pitch = 1;
        if (i === parts.length - 1) u.onend = u.onerror = () => { if (current === key) { current = null; paintSpeak(); } };
        synth.speak(u);
      });
      paintSpeak();
    };
    // Läuft noch etwas, kurz warten – sonst verschluckt iOS den Anfang
    if (synth.speaking || synth.pending) { current = null; synth.cancel(); setTimeout(go, 90); } else go();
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
  return {
    speak, stop, unlock, speaking: () => current, supported: !!synth,
    voices: () => list().sort((a, b) => score(b) - score(a)), chosen, best, label, gender, quality,
    onVoices: (fn) => listeners.push(fn),
  };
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

/* ---------- Stimme wählen ---------- */
const RATES = [[0.88, 'Ruhig'], [0.96, 'Normal'], [1.06, 'Zügig']];
const VOICE_SAMPLE = 'Hallo, ich bin dein Ratgeber. Frag mich alles zu Training und Ernährung – zum Beispiel, wie viel Wasser du am Tag trinken solltest.';

function drawVoices() {
  // Kann schon während des Ladens kommen (Gerät meldet seine Stimmen) – dann gibt es noch nichts zu zeichnen
  const el = document.getElementById('voiceList');
  if (!el) return;
  const vs = Voice.voices();
  const auto = Voice.best();
  const hintEl = $('#voiceHint');
  if (!vs.length) {
    el.innerHTML = '<p class="hint">Auf diesem Gerät ist keine deutsche Stimme verfügbar.</p>';
    if (hintEl) hintEl.textContent = '';
    return;
  }
  el.innerHTML = [`<button type="button" class="choice ${aiCfg.voice === 'auto' || !vs.some((v) => v.voiceURI === aiCfg.voice) ? 'on' : ''}" data-voice="auto"><b>Automatisch</b><span>${auto ? `${esc(auto.name)} · ${esc(Voice.label(auto))}` : '–'}</span></button>`,
    ...vs.map((v) => `<button type="button" class="choice ${aiCfg.voice === v.voiceURI ? 'on' : ''}" data-voice="${esc(v.voiceURI)}"><b>${esc(v.name)}</b><span>${esc(Voice.label(v)) || 'Stimme'}</span></button>`)].join('');
  $$('[data-voice]', el).forEach((b) => b.onclick = () => {
    aiCfg.voice = b.dataset.voice;
    saveAi();
    $$('[data-voice]', el).forEach((x) => x.classList.toggle('on', x === b));
    Voice.unlock();
    Voice.speak(VOICE_SAMPLE, 'probe');
  });
  const male = vs.filter((v) => Voice.gender(v) === 'm');
  if (hintEl) {
    hintEl.textContent = !male.length
      ? 'Auf diesem Gerät ist noch keine männliche deutsche Stimme installiert. So bekommst du eine: iPhone-Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen → Deutsch → eine männliche Stimme wie „Yannick“ oder „Markus“ laden (am besten „Premium“ oder „Erweitert“). Danach die App einmal neu öffnen.'
      : Math.max(...male.map(Voice.quality)) < 2
        ? 'Tipp für eine natürlichere Stimme: iPhone-Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen → Deutsch → bei „Yannick“ oder „Markus“ die Version „Premium“ oder „Erweitert“ laden. Danach die App einmal neu öffnen.'
        : '';
  }
}
Voice.onVoices(drawVoices);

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
    <label class="lbl">Stimme</label>
    <div class="choice-list" id="voiceList"></div>
    <p class="hint small" id="voiceHint"></p>
    <label class="lbl">Tempo</label>
    <div class="seg">${RATES.map(([r, l]) => `<button data-rate="${r}" class="${Math.abs((aiCfg.rate || 0.96) - r) < 0.01 ? 'on' : ''}">${l}</button>`).join('')}</div>
    <button class="btn" id="voiceTest">${ico('speaker')}Probe hören</button>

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
    drawVoices();
    $$('[data-rate]', root).forEach((b) => b.onclick = () => {
      aiCfg.rate = Number(b.dataset.rate); saveAi();
      $$('[data-rate]', root).forEach((x) => x.classList.toggle('on', x === b));
      Voice.unlock();
      Voice.speak(VOICE_SAMPLE, 'probe');
    });
    $('#voiceTest').onclick = () => { Voice.unlock(); if (Voice.speaking() === 'probe') Voice.stop(); else Voice.speak(VOICE_SAMPLE, 'probe'); };
    $('#setClear').onclick = () => {
      if (!confirm('Chatverlauf löschen?')) return;
      if (chatState.busy) stopAnswer();
      chat = newChat(); saveChat(); closeSheet(); render();
    };
  }, { full: true });
}

/** Für app.js: Beim Antworten keine Neuzeichnung der Ansicht durch den Sync */
const Ratgeber = { busy: () => chatState.busy, stopVoice: () => { Voice.stop(); Speech.stop(); } };
