// Cola del calendario (Prueba para locales 2): lo que aprobaste se publica solo, de a poco.
//   POST { action: 'add', item }   → agrega una publicación aprobada (imágenes ya subidas al almacén)
//   POST { action: 'list' }        → todas las publicaciones de la cola
//   POST { action: 'remove', id }  → la saca de la cola (y borra sus imágenes si no salió)
//   POST { action: 'now', id }     → la publica ya
//   GET  ?action=run               → publica lo que ya tocaba (lo llama el reloj automático; no pide clave
//                                    porque solo publica lo que vos ya aprobaste para esa hora)
const { cors, authorized, readBody, readJSON, updateJSON, signGet, delBlobs, clientCtx } = require('./_lib');
const { ctxYo, igPost, fbPost, wait } = require('./_meta');

const PATH = 'estudio/cola.json', VACIA = { items: [] };
const ESPACIO_MIN = 45 * 60 * 1000;   // mínimo entre dos publicaciones de la misma cuenta
const POR_VUELTA = 2;                 // máximo de publicaciones por vuelta del reloj
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const limpio = it => { const { urls, ...r } = it; return { ...r, nImgs: (urls || []).length, preview: it.preview || null }; };

async function publicar(req, it) {
  const ctx = it.client && it.client !== 'yo' ? await clientCtx(req, it.client) : await ctxYo();
  const urls = [];
  for (const u of it.urls) urls.push(await signGet(req, u, 90));
  const res = {};
  const redes = [['ig', it.redes && it.redes.ig, igPost, it.caption], ['fb', it.redes && it.redes.fb, fbPost, it.fbText || it.caption]];
  let primera = true;
  for (const [k, on, fn, txt] of redes) {
    if (!on) continue;
    if (!primera) await wait(4000 + Math.random() * 6000); // que no salga todo en el mismo segundo
    primera = false;
    try { res[k] = await fn(ctx, { tipo: it.tipo, urls, caption: txt, alt: it.alt }); }
    catch (e) { res[k] = { error: e.message }; }
  }
  return res;
}

async function correr(req, soloId) {
  const ahora = Date.now();
  // 1) elegir y marcar (para que otra vuelta al mismo tiempo no publique lo mismo)
  const elegidas = await updateJSON(req, PATH, VACIA, db => {
    const ultima = {};
    for (const it of db.items) if (it.publicadoAt) ultima[it.client] = Math.max(ultima[it.client] || 0, Date.parse(it.publicadoAt));
    const out = [];
    for (const it of db.items.sort((a, b) => Date.parse(a.when) - Date.parse(b.when))) {
      const trabado = it.estado === 'publicando' && ahora - Date.parse(it.lockAt || 0) > 10 * 60 * 1000;
      if (!(it.estado === 'pendiente' || trabado)) continue;
      if (soloId ? it.id !== soloId : Date.parse(it.when) > ahora) continue;
      if (!soloId && ahora - (ultima[it.client] || 0) < ESPACIO_MIN) continue;
      if (out.length >= (soloId ? 1 : POR_VUELTA) || out.some(x => x.client === it.client)) continue;
      it.estado = 'publicando'; it.lockAt = new Date().toISOString(); it.intentos = (it.intentos || 0) + 1;
      out.push({ ...it });
    }
    return out;
  });
  const hechos = [];
  for (const it of elegidas) {
    let r; try { r = await publicar(req, it); } catch (e) { r = { error: e.message }; }
    const ok = Object.values(r).some(x => x && !x.error) && !r.error;
    await updateJSON(req, PATH, VACIA, db => {
      const x = db.items.find(y => y.id === it.id); if (!x) return;
      x.resultados = r; x.estado = ok ? 'publicado' : (x.intentos >= 3 ? 'error' : 'pendiente');
      if (!ok && x.estado === 'pendiente') x.when = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      if (ok) x.publicadoAt = new Date().toISOString();
      // publicadas de más de 30 días: se borran de la lista
      const lim = Date.now() - 30 * 86400000;
      db.items = db.items.filter(y => !(y.estado === 'publicado' && Date.parse(y.publicadoAt) < lim));
    });
    if (ok || it.intentos >= 3) { try { await delBlobs(req, it.urls); } catch {} }
    hechos.push({ id: it.id, ok, resultados: r });
  }
  return hechos;
}

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const body = req.method === 'POST' ? await readBody(req) : {};
  const action = body.action || (req.query && req.query.action) || 'list';
  try {
    if (action === 'run') return res.json({ ok: true, hechos: await correr(req) });
    if (!authorized(req)) return res.status(401).json({ error: 'Clave del estudio incorrecta.' });

    if (action === 'list') {
      const db = await readJSON(req, PATH, VACIA);
      return res.json({ items: db.items.map(limpio) });
    }
    if (action === 'add') {
      const i = body.item || {};
      if (!Array.isArray(i.urls) || !i.urls.length || !i.urls.every(u => /^https:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(u))) throw new Error('Faltan las imágenes subidas.');
      if (!['post', 'historia', 'carrusel'].includes(i.tipo)) throw new Error('Tipo de publicación inválido.');
      if (!i.redes || !(i.redes.ig || i.redes.fb)) throw new Error('Elegí Instagram o Facebook.');
      const when = new Date(i.when || Date.now()); if (isNaN(when)) throw new Error('Fecha inválida.');
      const item = {
        id: id(), client: String(i.client || 'yo'), clientName: String(i.clientName || '').slice(0, 80), local: String(i.local || '').slice(0, 60),
        when: when.toISOString(), tipo: i.tipo, urls: i.urls.slice(0, 10), redes: { ig: !!i.redes.ig, fb: !!i.redes.fb },
        caption: String(i.caption || '').slice(0, 2200), fbText: String(i.fbText || '').slice(0, 5000), alt: String(i.alt || '').slice(0, 900),
        titulo: String(i.titulo || '').slice(0, 80), preview: /^data:image\/jpeg;base64,/.test(i.preview || '') && i.preview.length < 60000 ? i.preview : null,
        estado: 'pendiente', creado: new Date().toISOString()
      };
      await updateJSON(req, PATH, VACIA, db => { db.items.push(item); });
      return res.json({ item: limpio(item) });
    }
    if (action === 'remove') {
      let borrar = null;
      await updateJSON(req, PATH, VACIA, db => { const x = db.items.find(y => y.id === body.id); if (x && x.estado !== 'publicando') { borrar = x.estado === 'publicado' ? null : x.urls; db.items = db.items.filter(y => y !== x); } });
      if (borrar) { try { await delBlobs(req, borrar); } catch {} }
      return res.json({ ok: true });
    }
    if (action === 'now') {
      const h = await correr(req, String(body.id || ''));
      if (!h.length) throw new Error('No se pudo publicar ahora (¿ya salió o se está publicando?).');
      return res.json(h[0]);
    }
    return res.status(400).json({ error: 'Acción desconocida' });
  } catch (e) {
    return res.status(400).json({ error: e.message, code: e.code || undefined });
  }
};
