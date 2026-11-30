// Conexión con Instagram (API oficial de Meta, camino "Facebook Login").
// Acciones (POST JSON { action, ... } o GET ?action=):
//   ping       → qué está configurado (no pide clave)
//   status     → cuenta conectada
//   setup      → convierte un token de Graph API Explorer en un token de Página que no vence
//   discover   → lee el perfil público de otra cuenta de empresa/creador (business discovery)
//   container  → crea un contenedor (imagen, historia, reel, item de carrusel o carrusel)
//   check      → estado de un contenedor (IN_PROGRESS, FINISHED, ERROR…)
//   publish    → publica un contenedor y devuelve el link
//   sign       → link firmado temporal para archivos de un Blob privado
//   cleanup    → borra los archivos temporales subidos a Vercel Blob
const { cors, authorized, readBody, graph, studioPass, passInfo, clientCtx } = require('./_lib');
const { AsyncLocalStorage } = require('async_hooks');
// Si el pedido trae "client", se usa la cuenta de ese local (Página que te compartieron) en vez de la tuya
const CTX = new AsyncLocalStorage();
const TOKEN = () => { const c = CTX.getStore(); return c ? c.token : process.env.IG_PAGE_TOKEN; };

const unent = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
async function igPublic(user){
  const ctl = () => AbortSignal.timeout(9000);
  // 1) el JSON que usa la web de Instagram (trae bio, logo, datos de contacto y las últimas fotos)
  try {
    const r = await fetch(`https://i.instagram.com/api/v1/users/web_profile_info/?username=${user}`, { signal: ctl(), headers: {
      'x-ig-app-id': '936619743392459', 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0', 'Accept-Language': 'es-AR,es;q=0.9' } });
    if (r.ok) {
      const u = ((await r.json()).data || {}).user;
      if (u) {
        let addr = ''; try { const a = JSON.parse(u.business_address_json || '{}'); addr = [a.street_address, a.city_name].filter(Boolean).join(', '); } catch {}
        const edges = ((u.edge_owner_to_timeline_media || {}).edges || []).map(e => e.node);
        return { source: 'public', username: u.username, name: u.full_name, biography: u.biography, website: u.external_url, profile_picture_url: u.profile_pic_url_hd || u.profile_pic_url,
          category: u.category_name || u.business_category_name || '', phone: u.business_phone_number || u.public_phone_number || '', address: addr, private: !!u.is_private,
          media: { data: edges.slice(0, 12).map(n => ({ media_type: n.is_video ? 'VIDEO' : 'IMAGE', media_url: n.display_url, thumbnail_url: n.thumbnail_src || n.display_url, caption: (((n.edge_media_to_caption || {}).edges || [])[0] || { node: { text: '' } }).node.text })) } };
      }
    }
  } catch {}
  // 1b) el mismo JSON desde www (otra ruta, a veces responde distinto)
  try {
    const r = await fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${user}`, { signal: ctl(), headers: {
      'x-ig-app-id': '936619743392459', 'X-Requested-With': 'XMLHttpRequest', Referer: `https://www.instagram.com/${user}/`, 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36', 'Accept-Language': 'es-AR,es;q=0.9' } });
    if (r.ok) { const u = ((await r.json()).data || {}).user; if (u) return { source: 'public', username: u.username, name: u.full_name, biography: u.biography, website: u.external_url, profile_picture_url: u.profile_pic_url_hd || u.profile_pic_url, category: u.category_name || '', phone: u.business_phone_number || '', address: '', private: !!u.is_private, media: { data: ((u.edge_owner_to_timeline_media || {}).edges || []).slice(0, 12).map(e => ({ media_type: e.node.is_video ? 'VIDEO' : 'IMAGE', media_url: e.node.display_url, caption: (((e.node.edge_media_to_caption || {}).edges || [])[0] || { node: { text: '' } }).node.text })) } }; }
  } catch {}
  // 2) las etiquetas de la página (nombre y foto de perfil)
  const r = await fetch(`https://www.instagram.com/${user}/`, { signal: ctl(), headers: { 'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Accept-Language': 'es-AR,es;q=0.9' } });
  const html = await r.text();
  const meta = k => unent((html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]+content=["']([^"']*)`, 'i')) || [])[1]);
  const title = meta('og:title'), desc = meta('og:description');
  if (!title && !desc) { const x = new Error('Instagram no dejó ver el perfil de @' + user + ' desde el servidor.'); x.code = 'blocked'; throw x; }
  const name = (title.match(/^(.*?)\s*\(@/) || [])[1] || '';
  const bio = (desc.match(/[“"](.+)[”"]\s*$/) || [])[1] || '';
  return { source: 'og', username: user, name, biography: bio, profile_picture_url: meta('og:image'), media: { data: [] } };
}
const IGID = () => { const c = CTX.getStore(); if (c) { if (!c.ig) throw new Error('Ese local no tiene un Instagram profesional vinculado a su Página.'); return c.ig; } return process.env.IG_USER_ID; };
// Página de Facebook del mismo token (el token de Página "es" la Página: /me la devuelve)
let FBP = null;
async function fbPage() {
  if (FBP && FBP.token === TOKEN()) return FBP;
  const me = await graph('/me', { fields: 'id,name,link', access_token: TOKEN() });
  const id = String((!CTX.getStore() && process.env.FB_PAGE_ID) || me.id).replace(/["'\s]/g, '');
  FBP = { id, name: me.name, link: me.link, token: TOKEN() };
  return FBP;
}
async function fbPermalink(id) { try { const j = await graph('/' + id, { fields: 'permalink_url', access_token: TOKEN() }); return j.permalink_url ? (/^https?:/.test(j.permalink_url) ? j.permalink_url : 'https://www.facebook.com' + j.permalink_url) : null; } catch { return null; } }

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const body = req.method === 'POST' ? await readBody(req) : {};
  const action = body.action || (req.query && req.query.action) || 'ping';

  if (action === 'ping') {
    return res.json({
      ok: true,
      ig: !!(TOKEN() && IGID()),
      igToken: !!TOKEN(), igUserId: !!IGID(),
      env: process.env.VERCEL_ENV || null,
      version: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null,
      vars: Object.keys(process.env).filter(k => /^(IG_|META_|STUDIO_|GOOGLE_|BLOB_)/.test(k)).sort(),
      metaApp: !!(process.env.META_APP_ID && process.env.META_APP_SECRET),
      metaInfo: { idLen: String(process.env.META_APP_ID || '').trim().length, secretLen: String(process.env.META_APP_SECRET || '').trim().length },
      google: !!process.env.GOOGLE_PLACES_KEY,
      tts: true,
      ttsPremium: { openai: !!process.env.OPENAI_API_KEY, eleven: !!process.env.ELEVENLABS_API_KEY, fish: !!process.env.FISH_API_KEY },
      blob: !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID),
      blobMode: (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) ? 'presigned' : null,
      oidc: !!(req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN),
      blobToken: (() => { const t = process.env.BLOB_READ_WRITE_TOKEN; if (!t) return null; return { formato: /^vercel_blob_rw_[A-Za-z0-9]+_[A-Za-z0-9]+$/.test(t), comillas: /["']/.test(t), espacios: /\s/.test(t), igual: t.includes('='), largo: t.length, mismoStore: !!process.env.BLOB_STORE_ID && t.split('_')[3] === String(process.env.BLOB_STORE_ID).replace(/^store_/, '') }; })(),
      protected: !!studioPass(),
      pass: passInfo()
    });
  }
  if (!authorized(req)) return res.status(401).json({ error: 'Clave del estudio incorrecta.' });

  try {
    if (action === 'setup') {
      const id = String(process.env.META_APP_ID || '').replace(/["'\s]/g, ''), secret = String(process.env.META_APP_SECRET || '').replace(/["'\s]/g, '');
      if (!id || !secret) throw new Error('Faltan META_APP_ID y META_APP_SECRET en Vercel.');
      if (!body.token) throw new Error('Pegá el token de Graph API Explorer.');
      let long;
      try { long = await graph('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: id, client_secret: secret, fb_exchange_token: body.token.trim() }); }
      catch (e) { if (/client secret/i.test(e.message)) throw new Error('La clave secreta de Meta (META_APP_SECRET) no coincide con la app ' + id + '. Copiala de nuevo desde Configuración de la app → Básica (tocá Mostrar), cargala en Vercel y hacé Redeploy.'); throw e; }
      const pages = await graph('/me/accounts', { fields: 'name,access_token,instagram_business_account{id,username}', access_token: long.access_token });
      const out = (pages.data || []).map(p => ({ page: p.name, pageToken: p.access_token, igId: p.instagram_business_account && p.instagram_business_account.id, igUser: p.instagram_business_account && p.instagram_business_account.username }));
      if (!out.length) throw new Error('El token no ve ninguna Página. Revisá que hayas dado el permiso pages_show_list y elegido tu Página.');
      return res.json({ pages: out });
    }

    if (body.client && body.client !== 'yo') { const c = await clientCtx(req, body.client); return CTX.run(c, () => acciones(req, res, body, action)); }
    if (!TOKEN() || !IGID()) throw new Error('Instagram todavía no está conectado (faltan IG_PAGE_TOKEN e IG_USER_ID en Vercel).');
    return await acciones(req, res, body, action);
  } catch (e) {
    return res.status(400).json({ error: e.message, code: e.code || undefined, meta: e.meta || undefined });
  }
};

async function acciones(req, res, body, action) {
  try {

    if (action === 'status') {
      const me = await graph('/' + IGID(), { fields: 'username,name,profile_picture_url,followers_count,media_count', access_token: TOKEN() });
      let limit = null; try { limit = await graph('/' + IGID() + '/content_publishing_limit', { fields: 'quota_usage,config', access_token: TOKEN() }); } catch {}
      let scopes = null;
      try {
        const id = String(process.env.META_APP_ID || '').replace(/["'\s]/g, ''), secret = String(process.env.META_APP_SECRET || '').replace(/["'\s]/g, '');
        if (id && secret) { const d = await graph('/debug_token', { input_token: TOKEN(), access_token: id + '|' + secret }); scopes = (d.data && d.data.scopes) || null; }
      } catch {}
      const need = ['instagram_basic', 'instagram_content_publish', 'instagram_manage_insights', 'pages_read_engagement', 'pages_show_list', 'pages_manage_posts'];
      let fb = null; try { const p = await fbPage(); fb = { id: p.id, name: p.name, link: p.link || null, canPost: scopes ? scopes.includes('pages_manage_posts') && scopes.includes('pages_read_engagement') : null }; } catch (e) { fb = { error: e.message }; }
      return res.json({ ...me, limit: limit && limit.data && limit.data[0], scopes, missing: scopes ? need.filter(x => !scopes.includes(x)) : null, fb });
    }

    if (action === 'public') {
      // perfil público de Instagram sin permisos de Meta (respaldo cuando business discovery no anda)
      const user = String(body.username || '').replace(/^@/, '').trim();
      if (!/^[A-Za-z0-9._]{1,30}$/.test(user)) throw new Error('Usuario de Instagram inválido.');
      return res.json(await igPublic(user));
    }

    if (action === 'discover') {
      const user = String(body.username || '').replace(/^@/, '').trim();
      if (!/^[A-Za-z0-9._]{1,30}$/.test(user)) throw new Error('Usuario de Instagram inválido.');
      const mediaFields = 'caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}';
      const full = `business_discovery.username(${user}){username,name,biography,website,profile_picture_url,followers_count,media_count,media.limit(18){${mediaFields}}}`;
      const lite = `business_discovery.username(${user}){username,biography,website,followers_count,media_count,media.limit(18){caption,media_type,media_url,permalink}}`;
      let j;
      const perm = e => e && ((e.meta && (e.meta.code === 10 || e.meta.code === 200)) || /permission/i.test(e.message));
      const permErr = () => { const x = new Error('PERMISO: tu token de Instagram no tiene el permiso instagram_manage_insights, que Meta pide para leer otras cuentas. Generá el token de nuevo con ese permiso (GUIA-INSTAGRAM.md, paso 5), convertilo y reemplazá IG_PAGE_TOKEN en Vercel.'); x.code = 'perm'; return x; };
      try { j = await graph('/' + IGID(), { fields: full, access_token: TOKEN() }); }
      catch (e) {
        if (perm(e)) throw permErr();
        if (/not.*(business|creator)|cannot be found|does not exist|No.*user|110/i.test(e.message)) { const x = new Error(`@${user} no es una cuenta de empresa o creador (o no existe). Instagram solo deja leer cuentas profesionales.`); x.code = 'personal'; throw x; }
        try { j = await graph('/' + IGID(), { fields: lite, access_token: TOKEN() }); } catch (e2) { if (perm(e2)) throw permErr(); throw e2; }
      }
      return res.json(j.business_discovery || {});
    }

    if (action === 'container') {
      // kind: image | story | reel | item | carousel
      const p = { access_token: TOKEN() };
      const k = body.kind;
      if (k === 'image') { p.image_url = body.url; p.caption = body.caption || ''; }
      else if (k === 'item') { p.image_url = body.url; p.is_carousel_item = 'true'; }
      else if (k === 'story') { p.media_type = 'STORIES'; if (body.video) p.video_url = body.url; else p.image_url = body.url; }
      else if (k === 'reel') { p.media_type = 'REELS'; p.video_url = body.url; p.caption = body.caption || ''; p.share_to_feed = body.shareToFeed === false ? 'false' : 'true'; }
      else if (k === 'carousel') { p.media_type = 'CAROUSEL'; p.children = (body.children || []).join(','); p.caption = body.caption || ''; }
      else throw new Error('Tipo de contenido desconocido.');
      // texto alternativo (accesibilidad): solo imágenes del feed y del carrusel
      if ((k === 'image' || k === 'item') && body.alt) p.alt_text = String(body.alt).slice(0, 1000);
      const j = await graph('/' + IGID() + '/media', p, 'POST');
      return res.json({ id: j.id });
    }

    if (action === 'check') {
      const j = await graph('/' + body.id, { fields: 'status_code,status', access_token: TOKEN() });
      return res.json(j);
    }

    if (action === 'publish') {
      const j = await graph('/' + IGID() + '/media_publish', { creation_id: body.id, access_token: TOKEN() }, 'POST');
      let link = null; try { const m = await graph('/' + j.id, { fields: 'permalink', access_token: TOKEN() }); link = m.permalink; } catch {}
      return res.json({ id: j.id, permalink: link });
    }

    /* ---------- Facebook (Página) ---------- */
    if (action === 'fb_photo') {
      // published=false sube la foto sin publicarla (para carrusel o historia)
      const pg = await fbPage(); const pub = body.published !== false;
      const p = { url: body.url, access_token: TOKEN(), published: pub ? 'true' : 'false' };
      if (pub && body.caption) p.message = String(body.caption);
      const j = await graph('/' + pg.id + '/photos', p, 'POST');
      return res.json({ id: j.id, postId: j.post_id || null, permalink: pub ? await fbPermalink(j.post_id || j.id) : null });
    }
    if (action === 'fb_feed') {
      // post con varias fotos (equivalente al carrusel)
      const pg = await fbPage();
      const p = { message: String(body.caption || ''), access_token: TOKEN() };
      (body.photoIds || []).slice(0, 10).forEach((id, i) => { p['attached_media[' + i + ']'] = JSON.stringify({ media_fbid: id }); });
      const j = await graph('/' + pg.id + '/feed', p, 'POST');
      return res.json({ id: j.id, permalink: await fbPermalink(j.id) });
    }
    if (action === 'fb_story_photo') {
      const pg = await fbPage();
      const j = await graph('/' + pg.id + '/photo_stories', { photo_id: body.photoId, access_token: TOKEN() }, 'POST');
      return res.json({ id: j.post_id || null });
    }
    if (action === 'fb_video') {
      // Reel o historia en video: empezar, subir desde el link y terminar
      const pg = await fbPage(); const edge = body.kind === 'story' ? 'video_stories' : 'video_reels';
      const st = await graph('/' + pg.id + '/' + edge, { upload_phase: 'start', access_token: TOKEN() }, 'POST');
      const up = await fetch(st.upload_url || ('https://rupload.facebook.com/video-upload/' + require('./_lib').GRAPH.split('/').pop() + '/' + st.video_id), { method: 'POST', headers: { Authorization: 'OAuth ' + TOKEN(), file_url: body.url } });
      const uj = await up.json().catch(() => ({}));
      if (!up.ok || !uj.success) throw new Error('Facebook no pudo bajar el video' + (uj.debug_info && uj.debug_info.message ? ': ' + uj.debug_info.message : ''));
      return res.json({ videoId: st.video_id });
    }
    if (action === 'fb_video_status') {
      const j = await graph('/' + body.videoId, { fields: 'status', access_token: TOKEN() });
      return res.json(j.status || {});
    }
    if (action === 'fb_video_finish') {
      const pg = await fbPage();
      if (body.kind === 'story') {
        const j = await graph('/' + pg.id + '/video_stories', { video_id: body.videoId, upload_phase: 'finish', access_token: TOKEN() }, 'POST');
        return res.json({ id: j.post_id || null });
      }
      const j = await graph('/' + pg.id + '/video_reels', { video_id: body.videoId, upload_phase: 'finish', video_state: 'PUBLISHED', description: String(body.caption || ''), access_token: TOKEN() }, 'POST');
      return res.json({ id: body.videoId, permalink: 'https://www.facebook.com/reel/' + body.videoId, ok: !!j.success });
    }

    if (action === 'sign') {
      // Blob privado: link firmado temporal para que Instagram pueda descargar el archivo
      const u = new URL(String(body.url || ''));
      if (!/blob\.vercel-storage\.com$/.test(u.hostname)) throw new Error('URL de almacenamiento inválida.');
      const pathname = decodeURIComponent(u.pathname.replace(/^\//, ''));
      const { issueSignedToken, presignUrl } = require('@vercel/blob');
      const validUntil = Date.now() + 60 * 60 * 1000;
      const oidcT = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN;
      const token = await issueSignedToken({ ...(oidcT ? { oidcToken: String(oidcT) } : process.env.BLOB_READ_WRITE_TOKEN ? { token: process.env.BLOB_READ_WRITE_TOKEN } : {}), pathname, operations: ['get'], validUntil });
      const { presignedUrl } = await presignUrl(token, { operation: 'get', pathname, access: 'private', validUntil });
      return res.json({ url: presignedUrl });
    }

    if (action === 'cleanup') {
      const urls = (body.urls || []).filter(u => /blob\.vercel-storage\.com/.test(u));
      if (urls.length && (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)) { const { del } = require('@vercel/blob'); const oidcT = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN; await del(urls, oidcT ? { oidcToken: String(oidcT) } : {}); }
      return res.json({ deleted: urls.length });
    }

    return res.status(400).json({ error: 'Acción desconocida' });
  } catch (e) {
    return res.status(400).json({ error: e.message, code: e.code || undefined, meta: e.meta || undefined });
  }
}
