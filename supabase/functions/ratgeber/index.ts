// =========================================================================
// Fightclub · Ratgeber-Endpunkt (Supabase Edge Function „ratgeber“)
//
// Leitet die Fragen aus dem Ratgeber an Google Gemini weiter. Der Gemini-
// API-Schlüssel liegt nur hier als Secret GEMINI_API_KEY – nie in der App,
// nie im Repository, nie im Browser.
//
// Schutz:
//  - Nur angemeldete Benutzer: Das Login-Token der App wird bei jeder Anfrage
//    bei Supabase Auth geprüft (deshalb „Verify JWT“ für diese Funktion aus).
//  - Nur freigegebene Konten: Secret ALLOWED_EMAILS (deine E-Mail-Adresse,
//    mehrere mit Komma getrennt). Fehlt es, antwortet die Funktion niemandem.
//  - Nur erlaubte Web-Adressen (CORS): ALLOWED_ORIGINS, Standard
//    https://ugenius21.github.io
//  - Festes Modell: GEMINI_MODEL, Standard gemini-3.8-flash. Die App kann es
//    nicht ändern.
//  - Feld- und Größenprüfung: nur Text und eigene Werkzeug-Aufrufe – keine
//    Dateien, keine Google-Suche, keine Code-Ausführung, begrenzte Länge.
//  - Bremse gegen Endlosschleifen: höchstens 20 Anfragen pro Minute und Konto.
//  - Es wird nichts protokolliert: keine Fragen, Antworten oder Tokens.
//
// Einrichtung: README → „Ratgeber mit KI (Google Gemini, kostenlos)“.
// Die Datei ist bewusst ohne Abhängigkeiten geschrieben, damit sie sich im
// Supabase-Dashboard direkt in den Editor kopieren lässt.
// =========================================================================

const env = (k: string) => (Deno.env.get(k) ?? '').trim();

const GEMINI_KEY = env('GEMINI_API_KEY');
const MODEL = /^[a-z0-9][a-z0-9.-]{2,80}$/i.test(env('GEMINI_MODEL')) ? env('GEMINI_MODEL') : 'gemini-3.8-flash';
const SUPABASE_URL = env('SUPABASE_URL').replace(/\/+$/, '');
const ANON_KEY = env('SUPABASE_ANON_KEY');
const ALLOWED_EMAILS = env('ALLOWED_EMAILS').toLowerCase().split(/[\s,;]+/).filter(Boolean);
const ALLOWED_ORIGINS = (env('ALLOWED_ORIGINS') || 'https://ugenius21.github.io')
  .split(/[\s,;]+/).map((o) => o.replace(/\/+$/, '')).filter(Boolean);
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/';

const LIMIT = {
  body: 1_500_000, // Zeichen pro Anfrage (Verlauf inklusive)
  contents: 80, // Einträge im Verlauf
  parts: 64, // Teile pro Eintrag
  text: 120_000, // Zeichen pro Textteil
  system: 120_000, // Zeichen Systemanweisung
  tools: 16, // Werkzeuge
  toolSchema: 8_000, // Zeichen pro Werkzeug-Beschreibung
  signature: 200_000, // Zeichen pro Denk-Signatur
  maxOutput: 16_384, // Tokens pro Antwort (inklusive Denken)
  perMinute: 20, // Anfragen pro Minute und Konto
};

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/;
const ID_RE = /^[\w.:-]{1,200}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

class BadRequest extends Error {}

/* ---------------- Antworten ---------------- */

const originAllowed = (o: string) => ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(o);

function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = { Vary: 'Origin' };
  if (origin && originAllowed(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type, x-client-info';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}

function reply(cors: Record<string, string>, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

const fail = (cors: Record<string, string>, status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  reply(cors, status, { error: { code, message, ...extra } });

/* ---------------- Anmeldung ---------------- */

/** Login-Token bei Supabase Auth prüfen. null = ungültig, 'down' = Auth nicht erreichbar */
async function verifyUser(req: Request): Promise<{ id: string; email: string } | null | 'down'> {
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{20,8192})$/.exec(req.headers.get('authorization') ?? '');
  if (!m) return null;
  // Der öffentliche Schlüssel der App (publishable/anon) identifiziert nur das Projekt –
  // entscheidend ist das Token. SUPABASE_URL kommt immer aus der Server-Umgebung.
  const fromApp = req.headers.get('apikey') ?? '';
  const apikey = /^[A-Za-z0-9._-]{20,1024}$/.test(fromApp) ? fromApp : ANON_KEY;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey, Authorization: `Bearer ${m[1]}` } });
    if (r.status >= 500) return 'down';
    if (!r.ok) return null;
    const u = await r.json();
    if (!isObj(u) || typeof u.id !== 'string') return null;
    return { id: u.id, email: String(u.email ?? '').toLowerCase() };
  } catch {
    return 'down';
  }
}

/** Bremse pro Konto (pro Server-Instanz, als Schutz gegen Schleifen) */
const recent = new Map<string, number[]>();
function rateOk(id: string): boolean {
  const now = Date.now();
  const list = (recent.get(id) ?? []).filter((t) => now - t < 60_000);
  const ok = list.length < LIMIT.perMinute;
  if (ok) list.push(now);
  if (recent.size > 1000) recent.clear();
  recent.set(id, list);
  return ok;
}

/* ---------------- Anfrage prüfen ---------------- */

function cleanPart(p: unknown): Record<string, unknown> | null {
  if (!isObj(p)) throw new BadRequest('Ungültiger Teil im Verlauf.');
  const out: Record<string, unknown> = {};
  if (typeof p.text === 'string') {
    if (p.text.length > LIMIT.text) throw new BadRequest('Text zu lang.');
    out.text = p.text;
  }
  if (p.thought === true) out.thought = true;
  if (p.functionCall !== undefined) {
    const f = p.functionCall;
    if (!isObj(f) || typeof f.name !== 'string' || !NAME_RE.test(f.name)) throw new BadRequest('Ungültiger Werkzeug-Aufruf.');
    out.functionCall = { name: f.name, args: isObj(f.args) ? f.args : {}, ...(typeof f.id === 'string' && ID_RE.test(f.id) ? { id: f.id } : {}) };
  }
  if (p.functionResponse !== undefined) {
    const f = p.functionResponse;
    if (!isObj(f) || typeof f.name !== 'string' || !NAME_RE.test(f.name)) throw new BadRequest('Ungültige Werkzeug-Antwort.');
    out.functionResponse = {
      name: f.name,
      response: isObj(f.response) ? f.response : { result: String(f.response ?? '') },
      ...(typeof f.id === 'string' && ID_RE.test(f.id) ? { id: f.id } : {}),
    };
  }
  // Denk-Signaturen unverändert zurückgeben – Gemini prüft sie bei Werkzeug-Aufrufen
  if (typeof p.thoughtSignature === 'string' && p.thoughtSignature.length <= LIMIT.signature) out.thoughtSignature = p.thoughtSignature;
  const kinds = ['text', 'functionCall', 'functionResponse'].filter((k) => k in out).length;
  if (kinds > 1) throw new BadRequest('Ein Teil darf nur Text oder einen Werkzeug-Aufruf enthalten.');
  if (!kinds) return out.thoughtSignature ? { text: '', thoughtSignature: out.thoughtSignature } : null;   // z. B. Bilder: nicht erlaubt, entfällt
  return out;
}

function cleanContents(list: unknown) {
  if (!Array.isArray(list) || !list.length) throw new BadRequest('Es fehlt die Frage.');
  if (list.length > LIMIT.contents) throw new BadRequest('Der Verlauf ist zu lang.');
  const out: { role: string; parts: Record<string, unknown>[] }[] = [];
  for (const c of list) {
    if (!isObj(c) || (c.role !== 'user' && c.role !== 'model') || !Array.isArray(c.parts)) throw new BadRequest('Ungültiger Eintrag im Verlauf.');
    if (c.parts.length > LIMIT.parts) throw new BadRequest('Zu viele Teile in einem Eintrag.');
    const parts = c.parts.map(cleanPart).filter((x): x is Record<string, unknown> => !!x);
    if (parts.length) out.push({ role: c.role, parts });
  }
  if (!out.length || out[out.length - 1].role !== 'user') throw new BadRequest('Die letzte Nachricht muss vom Benutzer kommen.');
  return out;
}

function cleanSystem(s: unknown) {
  if (!isObj(s) || !Array.isArray(s.parts)) return null;
  const parts = s.parts.filter((p) => isObj(p) && typeof p.text === 'string').map((p) => ({ text: String((p as Record<string, unknown>).text) }));
  if (parts.reduce((n, p) => n + p.text.length, 0) > LIMIT.system) throw new BadRequest('Systemanweisung zu lang.');
  return parts.length ? { parts } : null;
}

/** Nur eigene Funktionen der App – Google-Suche, Code-Ausführung usw. bleiben aus */
function cleanTools(t: unknown) {
  if (!Array.isArray(t)) return null;
  const decls: Record<string, unknown>[] = [];
  for (const tool of t) {
    if (!isObj(tool) || !Array.isArray(tool.functionDeclarations)) continue;
    for (const d of tool.functionDeclarations) {
      if (!isObj(d) || typeof d.name !== 'string' || !NAME_RE.test(d.name)) throw new BadRequest('Ungültiges Werkzeug.');
      const decl: Record<string, unknown> = { name: d.name, description: String(d.description ?? '').slice(0, 2000) };
      if (isObj(d.parameters)) {
        if (JSON.stringify(d.parameters).length > LIMIT.toolSchema) throw new BadRequest('Werkzeug-Beschreibung zu groß.');
        decl.parameters = d.parameters;
      }
      decls.push(decl);
    }
  }
  if (decls.length > LIMIT.tools) throw new BadRequest('Zu viele Werkzeuge.');
  return decls.length ? [{ functionDeclarations: decls }] : null;
}

function cleanToolConfig(c: unknown) {
  const mode = isObj(c) && isObj(c.functionCallingConfig) ? c.functionCallingConfig.mode : null;
  return typeof mode === 'string' && ['AUTO', 'ANY', 'NONE', 'VALIDATED'].includes(mode) ? { functionCallingConfig: { mode } } : null;
}

function cleanGeneration(g: unknown) {
  const max = isObj(g) && Number.isInteger(g.maxOutputTokens) ? Math.min(Math.max(Number(g.maxOutputTokens), 256), LIMIT.maxOutput) : 8192;
  const lv = isObj(g) && isObj(g.thinkingConfig) ? g.thinkingConfig.thinkingLevel : null;
  // temperature & Co. sind bei Gemini 3 veraltet und werden nicht weitergegeben
  return { maxOutputTokens: max, thinkingConfig: { thinkingLevel: typeof lv === 'string' && ['low', 'medium', 'high'].includes(lv) ? lv : 'low' } };
}

function buildPayload(b: Record<string, unknown>) {
  const payload: Record<string, unknown> = { contents: cleanContents(b.contents) };
  const system = cleanSystem(b.systemInstruction);
  if (system) payload.systemInstruction = system;
  const tools = cleanTools(b.tools);
  if (tools) {
    payload.tools = tools;
    const tc = cleanToolConfig(b.toolConfig);
    if (tc) payload.toolConfig = tc;
  }
  payload.generationConfig = cleanGeneration(b.generationConfig);
  return payload;
}

/* ---------------- Fehler von Gemini verständlich weitergeben ---------------- */

async function geminiError(cors: Record<string, string>, r: Response) {
  let e: Record<string, unknown> = {};
  try {
    const j = await r.json();
    if (isObj(j) && isObj(j.error)) e = j.error;
  } catch { /* kein JSON */ }
  const message = String(e.message ?? `Fehler ${r.status}`).slice(0, 600);
  const details = Array.isArray(e.details) ? e.details.filter(isObj) : [];
  const reason = String(details.map((d) => d.reason).find(Boolean) ?? '');
  const retry = details.find((d) => String(d['@type'] ?? '').includes('RetryInfo'));
  const retryAfter = retry ? Math.ceil(parseFloat(String(retry.retryDelay ?? ''))) || undefined : undefined;
  const quotaIds = details.flatMap((d) => (Array.isArray(d.violations) ? d.violations : []))
    .map((v) => (isObj(v) ? `${v.quotaId ?? ''} ${v.quotaMetric ?? ''}` : '')).join(' ');
  let code = 'upstream';
  if (r.status === 429) code = 'quota';
  else if (/location is not supported/i.test(message)) code = 'region';
  else if (reason === 'API_KEY_INVALID' || r.status === 401 || r.status === 403 || /api key/i.test(message)) code = 'key';
  else if (r.status === 404) code = 'model';
  else if (r.status >= 500) code = 'overloaded';
  else if (r.status === 400) code = 'bad_request';
  console.error(`gemini ${r.status} ${code}`); // ohne Inhalte
  const status = code === 'quota' ? 429 : code === 'overloaded' ? 503 : 502;
  return fail(cors, status, code, message, {
    ...(retryAfter ? { retryAfter } : {}),
    ...(code === 'quota' ? { daily: /PerDay/i.test(quotaIds) } : {}),
  });
}

/* ---------------- Ablauf ---------------- */

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const cors = corsHeaders(origin);
  if (origin && !originAllowed(origin)) return fail(cors, 403, 'origin', 'Diese Web-Adresse darf den Ratgeber nicht verwenden (ALLOWED_ORIGINS).');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(cors, 405, 'method', 'Nur POST ist erlaubt.');

  if (!GEMINI_KEY) return fail(cors, 500, 'config', 'Auf dem Server fehlt das Secret GEMINI_API_KEY.');
  if (!SUPABASE_URL) return fail(cors, 500, 'config', 'Auf dem Server fehlt SUPABASE_URL.');
  if (!ALLOWED_EMAILS.length) return fail(cors, 403, 'config', 'Auf dem Server fehlt das Secret ALLOWED_EMAILS (deine E-Mail-Adresse).');

  const user = await verifyUser(req);
  if (user === 'down') return fail(cors, 503, 'auth_down', 'Die Anmeldung lässt sich gerade nicht prüfen. Bitte gleich nochmal versuchen.');
  if (!user) return fail(cors, 401, 'auth', 'Nicht angemeldet oder Sitzung abgelaufen.');
  if (!ALLOWED_EMAILS.includes('*') && !ALLOWED_EMAILS.includes(user.email)) return fail(cors, 403, 'forbidden', 'Dieses Konto ist für den Ratgeber nicht freigegeben (ALLOWED_EMAILS).');
  if (!rateOk(user.id)) return fail(cors, 429, 'rate', 'Zu viele Anfragen in kurzer Zeit – bitte einen Moment warten.', { retryAfter: 30 });

  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) return fail(cors, 415, 'bad_request', 'Content-Type muss application/json sein.');
  if (Number(req.headers.get('content-length') ?? 0) > LIMIT.body * 4) return fail(cors, 413, 'too_large', 'Die Anfrage ist zu groß.');
  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > LIMIT.body) return fail(cors, 413, 'too_large', 'Die Anfrage ist zu groß. Beginne einen neuen Chat.');
    body = JSON.parse(raw);
  } catch {
    return fail(cors, 400, 'bad_request', 'Die Anfrage ist kein gültiges JSON.');
  }
  if (!isObj(body)) return fail(cors, 400, 'bad_request', 'Leere Anfrage.');

  // Test aus den Einstellungen: Ist der Schlüssel gültig und das Modell verfügbar?
  // (Fragt nur die Modell-Info ab – verbraucht kein Kontingent für Antworten.)
  if (body.action === 'ping') {
    try {
      const r = await fetch(`${GEMINI}${MODEL}`, { headers: { 'x-goog-api-key': GEMINI_KEY } });
      if (!r.ok) return geminiError(cors, r);
      const m = await r.json().catch(() => ({}));
      return reply(cors, 200, { ok: true, model: MODEL, name: isObj(m) && typeof m.displayName === 'string' ? m.displayName : MODEL });
    } catch {
      return fail(cors, 502, 'upstream', 'Gemini ist gerade nicht erreichbar.');
    }
  }

  let payload: Record<string, unknown>;
  try {
    payload = buildPayload(body);
  } catch (e) {
    return fail(cors, 400, 'bad_request', e instanceof BadRequest ? e.message : 'Ungültige Anfrage.');
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${GEMINI}${MODEL}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
      body: JSON.stringify(payload),
      signal: req.signal, // Bricht die App ab, stoppt auch Gemini
    });
  } catch {
    if (req.signal.aborted) return new Response(null, { status: 499, headers: cors });
    return fail(cors, 502, 'upstream', 'Gemini ist gerade nicht erreichbar.');
  }
  if (!upstream.ok || !upstream.body) return geminiError(cors, upstream);

  // Antwort unverändert durchreichen (Server-Sent Events, Stück für Stück)
  return new Response(upstream.body, {
    status: 200,
    headers: { ...cors, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
});
