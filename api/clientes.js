// Cuentas de los locales (Prueba para locales 2).
// El local te agrega como administrador de su Página de Facebook (con su Instagram vinculado)
// y vos "conectás" con un token de Graph API Explorer: se guardan los tokens de Página cifrados.
//   POST { action: 'list' }               → Páginas conectadas (sin tokens)
//   POST { action: 'sync', token }        → lee todas las Páginas que administrás y las guarda
//   POST { action: 'remove', pageId }     → deja de usar una Página
const { cors, authorized, readBody, graph, clean, encrypt, loadClients, writeJSON } = require('./_lib');

const publico = p => ({ pageId: p.pageId, name: p.name, igId: p.igId || null, igUser: p.igUser || null, picture: p.picture || null, tasks: p.tasks || [], added: p.added });

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!authorized(req)) return res.status(401).json({ error: 'Clave del estudio incorrecta.' });
  const body = await readBody(req);
  try {
    const db = await loadClients(req);
    db.pages = db.pages || [];
    if (body.action === 'list') return res.json({ pages: db.pages.map(publico), updated: db.updated || null });

    if (body.action === 'sync') {
      const id = clean(process.env.META_APP_ID), secret = clean(process.env.META_APP_SECRET);
      if (!id || !secret) throw new Error('Faltan META_APP_ID y META_APP_SECRET en Vercel.');
      if (!body.token) throw new Error('Pegá el token de Graph API Explorer.');
      const long = await graph('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: id, client_secret: secret, fb_exchange_token: String(body.token).trim() });
      const pages = await graph('/me/accounts', { fields: 'name,access_token,tasks,picture{url},instagram_business_account{id,username}', limit: 100, access_token: long.access_token });
      const now = new Date().toISOString();
      const nuevas = (pages.data || []).map(p => ({
        pageId: p.id, name: p.name, token: encrypt(p.access_token), tasks: p.tasks || [],
        picture: p.picture && p.picture.data && p.picture.data.url || null,
        igId: p.instagram_business_account && p.instagram_business_account.id || null,
        igUser: p.instagram_business_account && p.instagram_business_account.username || null,
        added: (db.pages.find(x => x.pageId === p.id) || {}).added || now
      }));
      if (!nuevas.length) throw new Error('El token no ve ninguna Página. Revisá que el local te haya dado acceso a su Página y que hayas tildado pages_show_list.');
      const quitadas = new Set(db.quitadas || []);
      db.pages = nuevas.filter(p => !quitadas.has(p.pageId) || body.all);
      if (body.all) db.quitadas = [];
      db.updated = now;
      await writeJSON(req, 'estudio/clientes.json', db);
      return res.json({ pages: db.pages.map(publico), updated: now });
    }

    if (body.action === 'remove') {
      const pid = String(body.pageId || '');
      db.pages = db.pages.filter(p => p.pageId !== pid);
      db.quitadas = [...new Set([...(db.quitadas || []), pid])];
      await writeJSON(req, 'estudio/clientes.json', db);
      return res.json({ pages: db.pages.map(publico) });
    }
    return res.status(400).json({ error: 'Acción desconocida' });
  } catch (e) {
    return res.status(400).json({ error: e.message, code: e.code || undefined });
  }
};
