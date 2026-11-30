// Publicar en Instagram y en la Página de Facebook desde el servidor (lo usa la cola del calendario).
// ctx = { token, ig, pageId }
const { graph } = require('./_lib');
const wait = ms => new Promise(r => setTimeout(r, ms));

async function ctxYo() {
  const token = process.env.IG_PAGE_TOKEN, ig = process.env.IG_USER_ID;
  if (!token) throw new Error('Tu cuenta no está conectada (IG_PAGE_TOKEN).');
  return { token, ig, pageId: String(process.env.FB_PAGE_ID || '').replace(/["'\s]/g, '') || null };
}
async function pageId(ctx) {
  if (ctx.pageId) return ctx.pageId;
  const me = await graph('/me', { fields: 'id', access_token: ctx.token });
  ctx.pageId = me.id; return me.id;
}

/* ---------- Instagram ---------- */
async function igReady(ctx, id, maxMs = 40000) {
  const t0 = Date.now();
  for (;;) {
    const j = await graph('/' + id, { fields: 'status_code,status', access_token: ctx.token });
    if (j.status_code === 'FINISHED') return;
    if (j.status_code === 'ERROR' || j.status_code === 'EXPIRED') throw new Error('Instagram rechazó el archivo' + (j.status ? ': ' + j.status : ''));
    if (Date.now() - t0 > maxMs) throw new Error('Instagram tardó demasiado en procesar la imagen');
    await wait(1500);
  }
}
async function igPublish(ctx, creation) {
  const j = await graph('/' + ctx.ig + '/media_publish', { creation_id: creation, access_token: ctx.token }, 'POST');
  let permalink = null; try { permalink = (await graph('/' + j.id, { fields: 'permalink', access_token: ctx.token })).permalink; } catch {}
  return { id: j.id, permalink };
}
async function igPost(ctx, { tipo, urls, caption, alt }) {
  if (!ctx.ig) throw new Error('Esta cuenta no tiene un Instagram profesional vinculado.');
  const base = { access_token: ctx.token };
  if (tipo === 'historia') {
    const c = await graph('/' + ctx.ig + '/media', { ...base, media_type: 'STORIES', image_url: urls[0] }, 'POST');
    await igReady(ctx, c.id); return igPublish(ctx, c.id);
  }
  if (tipo === 'carrusel' && urls.length > 1) {
    const kids = [];
    for (const u of urls.slice(0, 10)) kids.push((await graph('/' + ctx.ig + '/media', { ...base, image_url: u, is_carousel_item: 'true', ...(alt ? { alt_text: alt } : {}) }, 'POST')).id);
    for (const k of kids) await igReady(ctx, k);
    const p = await graph('/' + ctx.ig + '/media', { ...base, media_type: 'CAROUSEL', children: kids.join(','), caption: caption || '' }, 'POST');
    await igReady(ctx, p.id); return igPublish(ctx, p.id);
  }
  const c = await graph('/' + ctx.ig + '/media', { ...base, image_url: urls[0], caption: caption || '', ...(alt ? { alt_text: alt } : {}) }, 'POST');
  await igReady(ctx, c.id); return igPublish(ctx, c.id);
}

/* ---------- Facebook ---------- */
async function fbLink(ctx, id) { try { const j = await graph('/' + id, { fields: 'permalink_url', access_token: ctx.token }); const p = j.permalink_url; return p ? (/^https?:/.test(p) ? p : 'https://www.facebook.com' + p) : null; } catch { return null; } }
async function fbPost(ctx, { tipo, urls, caption }) {
  const pid = await pageId(ctx), t = ctx.token;
  if (tipo === 'historia') {
    const ph = await graph('/' + pid + '/photos', { url: urls[0], published: 'false', access_token: t }, 'POST');
    const s = await graph('/' + pid + '/photo_stories', { photo_id: ph.id, access_token: t }, 'POST');
    return { id: s.post_id || ph.id, permalink: null };
  }
  if (tipo === 'carrusel' && urls.length > 1) {
    const ids = [];
    for (const u of urls.slice(0, 10)) ids.push((await graph('/' + pid + '/photos', { url: u, published: 'false', access_token: t }, 'POST')).id);
    const p = { message: caption || '', access_token: t };
    ids.forEach((id, i) => { p['attached_media[' + i + ']'] = JSON.stringify({ media_fbid: id }); });
    const j = await graph('/' + pid + '/feed', p, 'POST');
    return { id: j.id, permalink: await fbLink(ctx, j.id) };
  }
  const j = await graph('/' + pid + '/photos', { url: urls[0], message: caption || '', access_token: t }, 'POST');
  return { id: j.post_id || j.id, permalink: await fbLink(ctx, j.post_id || j.id) };
}

module.exports = { ctxYo, igPost, fbPost, wait };
