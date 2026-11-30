// Utilidades compartidas por las funciones de /api
const GRAPH = 'https://graph.facebook.com/' + (process.env.GRAPH_VERSION || 'v25.0');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-studio-key');
  res.setHeader('Access-Control-Expose-Headers', 'x-igstudio');
  res.setHeader('x-igstudio', '1');
}

// Si definiste STUDIO_PASSWORD en Vercel, todas las acciones sensibles la piden.
const clean = v => String(v || '').replace(/^["'\s]+|["'\s]+$/g, '');
function studioPass() { return clean(process.env.STUDIO_PASSWORD); }
function authorized(req) {
  const pass = studioPass();
  if (!pass) return true;
  const got = clean(req.headers['x-studio-key'] || (req.query && req.query.k) || '');
  return got === pass;
}
// Huella de la clave para diagnosticar sin revelarla
function passInfo() {
  const p = studioPass(); if (!p) return null;
  const h = require('crypto').createHash('sha256').update(p).digest('hex').slice(0, 8);
  return { len: p.length, hash: h };
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = []; for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

async function graph(path, params = {}, method = 'GET') {
  const url = new URL(GRAPH + path);
  let opts = { method };
  if (method === 'GET') Object.entries(params).forEach(([k, v]) => v != null && url.searchParams.set(k, v));
  else { const body = new URLSearchParams(); Object.entries(params).forEach(([k, v]) => v != null && body.set(k, String(v))); opts.body = body; opts.headers = { 'Content-Type': 'application/x-www-form-urlencoded' }; }
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = new Error((j.error && (j.error.error_user_msg || j.error.message)) || ('Meta respondió ' + r.status));
    e.meta = j.error || null; throw e;
  }
  return j;
}


/* ---------- Almacén privado (Vercel Blob) para datos del estudio ---------- */
// Prueba primero el token OIDC del pedido y después la clave del almacén.
function blobCreds(req) {
  const out = [];
  const o = (req && req.headers && req.headers['x-vercel-oidc-token']) || process.env.VERCEL_OIDC_TOKEN;
  if (o) out.push({ oidcToken: String(o) });
  if (process.env.BLOB_READ_WRITE_TOKEN) out.push({ token: process.env.BLOB_READ_WRITE_TOKEN });
  if (!out.length) out.push({});
  return out;
}
async function withBlob(req, fn) {
  let last;
  for (const c of blobCreds(req)) { try { return await fn(c); } catch (e) { last = e; if (!/access|denied|forbidden|credential|token/i.test(e.message)) throw e; } }
  throw last;
}
async function readJSON(req, path, def) {
  const { get } = require('@vercel/blob');
  return withBlob(req, async c => {
    const r = await get(path, { access: 'private', useCache: false, ...c });
    if (!r || !r.stream) return def;
    try { return JSON.parse(await new Response(r.stream).text()); } catch { return def; }
  });
}
async function writeJSON(req, path, data, ifMatch) {
  const { put } = require('@vercel/blob');
  return withBlob(req, c => put(path, JSON.stringify(data), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60, ...(ifMatch ? { ifMatch } : {}), ...c }));
}
// Cambia un JSON del almacén sin pisar cambios hechos al mismo tiempo (reintenta si otro lo tocó)
async function updateJSON(req, path, def, fn) {
  const { get } = require('@vercel/blob');
  for (let i = 0; i < 4; i++) {
    const cur = await withBlob(req, async c => {
      const r = await get(path, { access: 'private', useCache: false, ...c });
      if (!r || !r.stream) return { data: JSON.parse(JSON.stringify(def)), etag: null };
      let data = def; try { data = JSON.parse(await new Response(r.stream).text()); } catch {}
      return { data, etag: r.blob.etag || null };
    });
    const out = await fn(cur.data);
    try { await writeJSON(req, path, cur.data, cur.etag || undefined); return out; }
    catch (e) { if (!/precondition|etag|412/i.test(e.name + ' ' + e.message) || i === 3) throw e; await new Promise(r => setTimeout(r, 300 + Math.random() * 500)); }
  }
}
// Link temporal para que Meta pueda bajar un archivo privado
async function signGet(req, url, minutes = 60) {
  const u = new URL(String(url || ''));
  if (!/\.private\.blob\.vercel-storage\.com$/.test(u.hostname)) return url;
  const pathname = decodeURIComponent(u.pathname.replace(/^\//, ''));
  const { issueSignedToken, presignUrl } = require('@vercel/blob');
  const validUntil = Date.now() + minutes * 60 * 1000;
  return withBlob(req, async c => {
    const token = await issueSignedToken({ ...c, pathname, operations: ['get'], validUntil });
    return (await presignUrl(token, { operation: 'get', pathname, access: 'private', validUntil })).presignedUrl;
  });
}
async function delBlobs(req, urls) {
  urls = (urls || []).filter(u => /blob\.vercel-storage\.com/.test(u));
  if (!urls.length) return 0;
  const { del } = require('@vercel/blob');
  await withBlob(req, c => del(urls, c));
  return urls.length;
}

/* ---------- Cifrado de tokens de los locales ---------- */
const crypto = require('crypto');
function secretKey() {
  const base = clean(process.env.META_APP_SECRET) + '|' + studioPass();
  if (base.length < 10) throw new Error('Faltan META_APP_SECRET y STUDIO_PASSWORD en Vercel.');
  return crypto.createHash('sha256').update('estudio-ig:' + base).digest();
}
function encrypt(text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secretKey(), iv);
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}
function decrypt(box) {
  const [iv, tag, enc] = String(box || '').split('.').map(x => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', secretKey(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
// Cuentas de los locales conectadas (Páginas que te compartieron)
async function loadClients(req) { return readJSON(req, 'estudio/clientes.json', { pages: [] }); }
async function clientCtx(req, id) {
  if (!id || id === 'yo') return null;
  const db = await loadClients(req);
  const p = (db.pages || []).find(x => x.pageId === String(id));
  if (!p) throw new Error('Esa cuenta del local no está conectada. Volvé a conectar las cuentas.');
  return { token: decrypt(p.token), ig: p.igId || null, pageId: p.pageId, name: p.name };
}

/* ---------- Leer webs públicas sin dejar entrar a la red interna ---------- */
const dns = require('dns').promises, net = require('net');
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const l = ip.toLowerCase();
  return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80') || l.startsWith('::ffff:');
}
async function safeUrl(raw) {
  let url; try { url = new URL(raw); } catch { throw new Error('El enlace no es válido.'); }
  if (!/^https?:$/.test(url.protocol)) throw new Error('Solo enlaces http o https.');
  const h = url.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) throw new Error('Ese enlace no es un sitio público.');
  const addrs = net.isIP(h) ? [h] : (await dns.lookup(h, { all: true })).map(a => a.address);
  if (!addrs.length || addrs.some(isPrivateIp)) throw new Error('Ese enlace no es un sitio público.');
  return url;
}
async function fetchText(raw, { max = 1500000, timeout = 8000, hops = 0, accept = 'text/html,*/*' } = {}) {
  const url = await safeUrl(raw);
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { redirect: 'manual', signal: ctrl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; EstudioIG/1.0)', accept, 'accept-language': 'es-AR,es' } });
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) { if (hops >= 4) throw new Error('Demasiadas redirecciones.'); return fetchText(new URL(loc, url).href, { max, timeout, hops: hops + 1, accept }); }
    if (!r.ok) return { url: url.href, status: r.status, text: '' };
    const reader = r.body.getReader(); const chunks = []; let size = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; chunks.push(value); if (size > max) { try { await reader.cancel(); } catch {} break; } }
    return { url: url.href, status: r.status, type: r.headers.get('content-type') || '', text: Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8') };
  } finally { clearTimeout(t); }
}

/* ---------- IA de texto (opcional: solo si hay OPENAI_API_KEY) ---------- */
async function aiJSON(system, user, { maxTokens = 3000 } = {}) {
  const key = clean(process.env.OPENAI_API_KEY);
  if (!key) { const e = new Error('Para usar IA cargá OPENAI_API_KEY en Vercel.'); e.code = 'noai'; throw e; }
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: clean(process.env.OPENAI_TEXT_MODEL) || 'gpt-4o-mini', response_format: { type: 'json_object' }, temperature: 0.8, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(r.status === 401 ? 'La clave de OpenAI no es válida.' : r.status === 429 ? 'OpenAI no tiene saldo o está saturado.' : ((j.error && j.error.message) || 'OpenAI respondió ' + r.status)); e.code = 'aierr'; throw e; }
  try { return JSON.parse(j.choices[0].message.content); } catch { throw new Error('La IA devolvió algo que no pude leer. Probá de nuevo.'); }
}

module.exports = { GRAPH, cors, authorized, readBody, graph, studioPass, passInfo, clean, readJSON, writeJSON, updateJSON, signGet, delBlobs, encrypt, decrypt, loadClients, clientCtx, safeUrl, fetchText, aiJSON };
