/* =====================================================================
   Prueba para locales 2 — ficha de marca, campañas, calendario y fotos IA
   Inspirado en cómo trabaja Holo y en DNA Studio (MIT, github.com/moesaif/dna-studio).
   Usa del estudio: api(), blobUpload(), jpegBlob(), toast(), S.server
   ===================================================================== */
(() => {
'use strict';
const $1 = (s, r = document) => r.querySelector(s), $all = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const espera = ms => new Promise(r => setTimeout(r, ms));
const aviso = m => (window.toast ? window.toast(m) : alert(m));
const online = () => { try { return !!(typeof S !== 'undefined' && S && S.server); } catch { return false; } };
const hayIA = () => !!(online() && S.server.ttsPremium && S.server.ttsPremium.openai);
const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);

/* ---------------- datos guardados ---------------- */
const KEY = 'loc2.v1';
let D = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } })() || { locales: [], actual: null, tab: 'ficha' };
function guardar() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { aviso('No pude guardar: la memoria del navegador está llena.'); } }
const L = () => D.locales.find(x => x.id === D.actual) || null;
function nuevoLocal(nombre) {
  const l = { id: uid(), nombre: nombre || 'Local nuevo', ficha: fichaVacia(nombre), fotos: [], logo: null, ideas: [], cuenta: 'yo',
    cal: { porSemana: 3, dias: [1, 2, 3, 4, 5, 6], horas: ['11:00', '19:30'], redes: { ig: true, fb: true }, formato: 'post', slots: [] }, creado: new Date().toISOString() };
  D.locales.push(l); D.actual = l.id; guardar(); return l;
}
function fichaVacia(n) {
  return { name: n || '', propuesta: '', rubro: 'Comercio', rubroKey: 'comercio', ciudad: 'San Martín de los Andes', colors: [{ hex: '#8a5a3b' }, { hex: '#f2c14e' }, { hex: '#2f6b4f' }],
    fondo: '#fffaf3', texto: '#1d1a17', heading: 'Poppins', body: 'Nunito', tono: { label: 'Cercano', formality: 35, energy: 55, warmth: 75, descripcion: '' },
    publico: { principal: '' }, palabras: [], productos: [], contacto: {}, web: '', ig: '' };
}

/* ---------------- fotos en el navegador (IndexedDB) ---------------- */
const IDB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('loc2', 1); r.onupgradeneeded = () => r.result.createObjectStore('fotos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('fotos', mode); const rq = fn(t.objectStore('fotos')); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); }); };
  return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };
})();
const IMG = new Map();
async function imgDe(key) {
  if (!key) return null;
  if (IMG.has(key)) return IMG.get(key);
  const b = await IDB.get(key).catch(() => null); if (!b) return null;
  const im = new Image(); im.src = URL.createObjectURL(b); await im.decode().catch(() => {});
  IMG.set(key, im); return im;
}
async function achicar(blob, max = 1600, tipo = 'image/jpeg') {
  const bm = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
  c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
  c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(b => r({ blob: b, w: c.width, h: c.height }), tipo, 0.9));
}
async function bajar(url) {
  if (/^data:/.test(url)) return (await fetch(url)).blob();
  const r = await fetch('api/fetch?url=' + encodeURIComponent(url));
  if (!r.ok) throw new Error('No pude bajar la imagen');
  const b = await r.blob(); if (!/^image\//.test(b.type)) throw new Error('No es una imagen');
  return b;
}
async function sumarFoto(l, blobOrUrl, origen) {
  const raw = typeof blobOrUrl === 'string' ? await bajar(blobOrUrl) : blobOrUrl;
  const { blob, w, h } = await achicar(raw, 1600);
  if (w < 300 || h < 300) throw new Error('muy chica');
  const id = uid(); await IDB.set(l.id + '/' + id, blob);
  l.fotos.push({ id, origen, w, h }); return id;
}
async function ponerLogo(l, blobOrUrl) {
  const raw = typeof blobOrUrl === 'string' ? await bajar(blobOrUrl) : blobOrUrl;
  const { blob } = await achicar(raw, 600, 'image/png');
  const id = 'logo-' + uid(); await IDB.set(l.id + '/' + id, blob);
  if (l.logo) { IDB.del(l.id + '/' + l.logo).catch(() => {}); IMG.delete(l.id + '/' + l.logo); }
  l.logo = id;
}
// colores principales de una imagen (para cuando no hay web)
async function coloresDeImagen(key) {
  const im = await imgDe(key); if (!im) return [];
  const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data, cubos = new Map();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 30 || mx < 35 || mn > 225) continue;
    const k = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5); const v = cubos.get(k) || { n: 0, r: 0, g: 0, b: 0 }; v.n++; v.r += r; v.g += g; v.b += b; cubos.set(k, v);
  }
  return [...cubos.values()].sort((a, b) => b.n - a.n).slice(0, 3).map(v => ({ hex: '#' + [v.r, v.g, v.b].map(t => Math.round(t / v.n).toString(16).padStart(2, '0')).join('') }));
}

/* ---------------- tipografías ---------------- */
const F_TIT = ['Poppins', 'Montserrat', 'Playfair Display', 'DM Serif Display', 'Bebas Neue', 'Oswald', 'Anton', 'Archivo Black', 'Fredoka', 'Lobster', 'Pacifico', 'Righteous', 'Space Grotesk', 'Raleway', 'Abril Fatface'];
const F_TXT = ['Nunito', 'Inter', 'Lato', 'Open Sans', 'Roboto', 'Poppins', 'Montserrat', 'Work Sans', 'DM Sans', 'Source Sans 3'];
const POR_TONO = { Premium: ['Playfair Display', 'Lato'], Divertido: ['Fredoka', 'Nunito'], Profesional: ['Montserrat', 'Inter'], Cercano: ['Poppins', 'Nunito'], Experto: ['Space Grotesk', 'Inter'] };
const fuentesPedidas = new Set();
async function cargarFuente(f) {
  if (!f) return;
  if (!fuentesPedidas.has(f)) {
    fuentesPedidas.add(f);
    const ln = document.createElement('link'); ln.rel = 'stylesheet';
    ln.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(f).replace(/%20/g, '+') + ':wght@400;700;800&display=swap';
    document.head.appendChild(ln);
    await new Promise(r => { ln.onload = r; ln.onerror = r; setTimeout(r, 4000); });
  }
  try { await Promise.race([Promise.all([document.fonts.load(`700 60px "${f}"`), document.fonts.load(`400 40px "${f}"`)]), espera(3500)]); } catch {}
}

/* ---------------- vocabulario por rubro (plantillas gratis) ---------------- */
const RUBROS = { cafe: 'Cafetería', panaderia: 'Panadería y pastelería', heladeria: 'Heladería', gastro: 'Gastronomía', belleza: 'Belleza y estética', moda: 'Ropa y accesorios', fitness: 'Gimnasio y deporte', salud: 'Salud', mascotas: 'Mascotas', turismo: 'Turismo y alojamiento', hogar: 'Hogar y construcción', autos: 'Autos y talleres', tecno: 'Tecnología', servicios: 'Servicios profesionales', comercio: 'Comercio' };
const VOC = {
  cafe: { c: 'café', pl: 'cafés y medialunas', lug: 'la cafetería', mom: 'la merienda', acc: 'Vení a probarlo', res: 'Reservá tu mesa', e: ['☕', '🥐', '🤎'], t: ['cafe', 'cafeteria', 'merienda'] },
  panaderia: { c: 'pan casero', pl: 'facturas y tortas', lug: 'la panadería', mom: 'el desayuno', acc: 'Pasá a buscar el tuyo', res: 'Encargá tu torta', e: ['🥐', '🍰', '🍞'], t: ['panaderia', 'pasteleria', 'tortas'] },
  heladeria: { c: 'helado', pl: 'helados artesanales', lug: 'la heladería', mom: 'el postre', acc: 'Vení por tu cucurucho', res: 'Pedí tu kilo', e: ['🍦', '🍨', '😋'], t: ['heladeria', 'helado', 'heladoartesanal'] },
  gastro: { c: 'plato', pl: 'platos caseros', lug: 'el restaurante', mom: 'la cena', acc: 'Vení a comer', res: 'Reservá tu mesa', e: ['🍽️', '🔥', '😋'], t: ['gastronomia', 'restaurante', 'dondecomer'] },
  belleza: { c: 'tratamiento', pl: 'cortes, color y tratamientos', lug: 'el salón', mom: 'tu momento', acc: 'Sacá tu turno', res: 'Reservá tu turno', e: ['✨', '💇‍♀️', '💅'], t: ['belleza', 'peluqueria', 'estetica'] },
  moda: { c: 'prenda', pl: 'prendas nuevas', lug: 'el local', mom: 'la temporada', acc: 'Vení a probártela', res: 'Escribinos y te la guardamos', e: ['🛍️', '✨', '👗'], t: ['moda', 'ropa', 'outfit'] },
  fitness: { c: 'clase', pl: 'clases y entrenamientos', lug: 'el gimnasio', mom: 'tu entrenamiento', acc: 'Vení a probar una clase', res: 'Reservá tu clase de prueba', e: ['💪', '🔥', '🏋️'], t: ['gimnasio', 'fitness', 'entrenamiento'] },
  salud: { c: 'consulta', pl: 'consultas y tratamientos', lug: 'el consultorio', mom: 'tu control', acc: 'Pedí tu turno', res: 'Reservá tu turno', e: ['🤍', '✅', '🩺'], t: ['salud', 'bienestar', 'consultorio'] },
  mascotas: { c: 'producto', pl: 'alimentos y accesorios', lug: 'el local', mom: 'el día a día de tu mascota', acc: 'Vení con tu mascota', res: 'Pedí por WhatsApp', e: ['🐶', '🐾', '🐱'], t: ['mascotas', 'perros', 'gatos'] },
  turismo: { c: 'estadía', pl: 'estadías y paseos', lug: 'nuestro lugar', mom: 'tus vacaciones', acc: 'Consultá disponibilidad', res: 'Reservá tus fechas', e: ['🏔️', '🌲', '✨'], t: ['turismo', 'patagonia', 'escapada'] },
  hogar: { c: 'producto', pl: 'herramientas y materiales', lug: 'el local', mom: 'tu próximo proyecto', acc: 'Pasá por el local', res: 'Pedí tu presupuesto', e: ['🛠️', '🏠', '✅'], t: ['hogar', 'ferreteria', 'deco'] },
  autos: { c: 'service', pl: 'services y reparaciones', lug: 'el taller', mom: 'tu próximo viaje', acc: 'Traé tu auto', res: 'Sacá turno', e: ['🚗', '🔧', '✅'], t: ['taller', 'mecanica', 'autos'] },
  tecno: { c: 'equipo', pl: 'reparaciones y accesorios', lug: 'el local', mom: 'tu día a día', acc: 'Traé tu equipo', res: 'Pedí tu presupuesto', e: ['📱', '⚡', '💻'], t: ['tecnologia', 'celulares', 'serviciotecnico'] },
  servicios: { c: 'servicio', pl: 'servicios profesionales', lug: 'el estudio', mom: 'tu próximo paso', acc: 'Escribinos', res: 'Pedí una consulta', e: ['🤝', '✅', '📌'], t: ['servicios', 'profesionales', 'asesoramiento'] },
  comercio: { c: 'producto', pl: 'productos', lug: 'el local', mom: 'tu compra', acc: 'Pasá por el local', res: 'Pedí por WhatsApp', e: ['🛍️', '✨', '📍'], t: ['compralocal', 'tienda', 'comercio'] }
};
const OBJETIVOS = [
  ['vender', 'Vender más'], ['promo', 'Promoción u oferta'], ['nuevo', 'Producto o novedad'], ['confianza', 'Reseñas y confianza'],
  ['conocer', 'Mostrar el local y el equipo'], ['reservas', 'Turnos y reservas'], ['fecha', 'Fecha especial']
];
function proximaFecha(d = new Date()) {
  const y = d.getFullYear(), domingo = (m, n) => { const x = new Date(y, m, 1); x.setDate(1 + ((7 - x.getDay()) % 7) + 7 * (n - 1)); return x; };
  const F = [[new Date(y, 1, 14), 'San Valentín', '¿Ya sabés qué regalar?'], [new Date(y, 2, 8), 'Día de la Mujer', 'Un mimo para ellas'], [new Date(y, 4, 1), 'fin de semana largo', 'Aprovechá el finde largo'],
    [domingo(5, 3), 'Día del Padre', 'Para el mejor papá'], [new Date(y, 6, 10), 'vacaciones de invierno', 'Planes para las vacaciones'], [new Date(y, 6, 20), 'Día del Amigo', 'Para festejar con amigos'],
    [domingo(7, 3), 'Día de las Infancias', 'Para los más chicos'], [new Date(y, 8, 21), 'Día de la Primavera', 'Llegó la primavera'], [domingo(9, 3), 'Día de la Madre', 'Para la mejor mamá'],
    [new Date(y, 11, 24), 'Navidad', 'Regalos y mesa de Navidad'], [new Date(y, 11, 31), 'Fin de Año', 'Despedí el año con nosotros'], [new Date(y + 1, 0, 6), 'temporada de verano', 'Llegó el verano']];
  return F.find(x => x[0] >= new Date(y, d.getMonth(), d.getDate())) || F[F.length - 1];
}

/* plantillas: {layout, et, tit, baj, cta, items, ig, fb, wa, hs:[tit,baj], estrellas} — {n} nombre, {c} cosa, {pl}, {lug}, {mom}, {acc}, {res}, {ciu}, {prod}, {prop}, {of}, {fe}, {fef}, {e0} {e1} {e2} */
const BANCO = {
  vender: [
    { layout: 'foto', et: 'RECOMENDADO', tit: '{Prod} como te gusta', baj: '{prop}', cta: '{acc}', ig: '{e0} {Prod} como te gusta.\n\n{prop}\n\n{acc} en {n}.', fb: '¿Ya probaste nuestro {prod}? {prop}\n\nContanos en los comentarios cuál es tu favorito {e0}', wa: '{e0} {Prod} hoy en {n}. {res} por acá.', hs: ['{Prod} hoy', '{acc} {e0}'] },
    { layout: 'lista', et: 'POR QUÉ ELEGIRNOS', tit: '3 motivos para venir', items: ['Atención de verdad', '{Pl} de calidad', 'Te esperamos en {ciu}'], cta: '{res}', ig: '3 motivos para elegir {n} {e1}\n\n✔ Atención de verdad\n✔ {Pl} de calidad\n✔ Estamos en {ciu}\n\n{res}.', fb: 'Te dejamos 3 motivos para elegirnos: atención de verdad, {pl} de calidad y estamos acá nomás, en {ciu}. ¿Cuál agregarías vos?', wa: '3 motivos para venir a {n} {e1} {res}.', hs: ['¿Por qué {n}?', 'Atención, calidad y cerquita'] },
    { layout: 'titular', et: 'HOY', tit: '¿Planes para {mom}?', baj: '{Pl} en {n}', cta: '{res}', ig: '¿Planes para {mom}? {e2}\n\nEn {n} te esperamos con {pl}.\n\n{res}.', fb: '¿Planes para {mom}? Acá te esperamos con {pl}. Etiquetá a con quién venís {e2}', wa: '¿Planes para {mom}? {Pl} en {n} {e2}', hs: ['¿Planes para hoy?', 'Te esperamos {e2}'] },
    { layout: 'foto', et: 'EL FAVORITO', tit: 'El que todos piden', baj: '{Prod} en {n}', cta: '{acc}', ig: 'El que todos piden {e1}\n\n{Prod}, hecho como siempre en {n}.\n\n{acc}.', fb: 'Este es el que más sale. ¿Ya lo probaste? {e1}', wa: 'El que todos piden: {prod} {e1}', hs: ['El más pedido', '{Prod} {e1}'] }
  ],
  promo: [
    { layout: 'oferta', et: 'PROMO', of: '{of}', tit: '{Ofl}', baj: 'Solo por tiempo limitado', cta: '{acc}', ig: '{e0} PROMO en {n}\n\n{Ofl}.\nSolo por tiempo limitado.\n\n{acc}.', fb: '¡Promo! {Ofl}. Etiquetá a quien tiene que enterarse {e0}', wa: '{e0} PROMO: {ofl}. {res}.', hs: ['PROMO {of}', '{Ofl}'] },
    { layout: 'titular', et: 'ESTA SEMANA', tit: '{Ofl}', baj: 'Aprovechá en {n}', cta: '{res}', ig: 'Esta semana: {ofl} {e1}\n\nAprovechá en {n}, {ciu}.\n\n{res}.', fb: 'Esta semana tenemos {ofl}. ¿Te sumás? {e1}', wa: 'Esta semana: {ofl} en {n} {e1}', hs: ['Esta semana', '{Ofl}'] },
    { layout: 'oferta', et: 'NO TE LA PIERDAS', of: '{of}', tit: '{Prod} con promo', baj: '{Ofl}', cta: '{res}', ig: '{Prod} con promo {e2}\n\n{Ofl} en {n}.\n\n{res}.', fb: '{Prod} con promo: {ofl}. ¿Quién se suma?', wa: '{Prod} con promo: {ofl} {e2}', hs: ['{Prod} con promo', '{Ofl}'] },
    { layout: 'lista', et: 'CÓMO APROVECHARLA', tit: 'La promo en 3 pasos', items: ['Escribinos o vení', 'Pedí la promo', 'Disfrutá {e0}'], cta: '{res}', ig: 'Cómo aprovechar la promo {e0}\n\n1. Escribinos o vení a {n}\n2. Pedí la promo: {ofl}\n3. Disfrutá\n\n{res}.', fb: 'Así de fácil: escribinos o vení, pedí la promo ({ofl}) y listo {e0}', wa: 'Promo: {ofl}. Escribime y te cuento {e0}', hs: ['¿Cómo la aprovecho?', 'Escribinos {e0}'] }
  ],
  nuevo: [
    { layout: 'foto', et: 'NUEVO', tit: 'Llegó {prod}', baj: 'Ya lo tenés en {n}', cta: '{acc}', ig: 'NUEVO en {n} {e1}\n\nLlegó {prod}. Ya lo podés encontrar en {lug}.\n\n{acc}.', fb: '¡Novedad! Llegó {prod}. ¿Qué te parece? {e1}', wa: 'Novedad: llegó {prod} a {n} {e1}', hs: ['NUEVO', 'Llegó {prod}'] },
    { layout: 'titular', et: 'NOVEDAD', tit: 'Algo nuevo en {n}', baj: '{Prod}, para {mom}', cta: '{acc}', ig: 'Tenemos algo nuevo {e2}\n\n{Prod}, pensado para {mom}.\n\n{acc}.', fb: 'Tenemos algo nuevo para {mom}: {prod}. Contanos si lo querés probar {e2}', wa: 'Algo nuevo en {n}: {prod} {e2}', hs: ['Algo nuevo', '{Prod}'] },
    { layout: 'lista', et: 'TE LO CONTAMOS', tit: '{Prod}: lo que tenés que saber', items: ['Es nuevo en {n}', 'Ideal para {mom}', 'Consultanos por WhatsApp'], cta: '{res}', ig: '{Prod}: lo que tenés que saber {e0}\n\n✔ Es nuevo en {n}\n✔ Ideal para {mom}\n✔ Consultanos por WhatsApp\n\n{res}.', fb: 'Todo sobre {prod}, lo nuevo de {n}. ¿Preguntas? Te leemos en los comentarios.', wa: 'Llegó {prod}. Preguntame lo que quieras {e0}', hs: ['¿Ya lo viste?', '{Prod} {e0}'] }
  ],
  confianza: [
    { layout: 'cita', et: 'LO QUE DICEN', tit: '“Volvería mil veces”', baj: 'Un cliente de {n}', cta: 'Gracias por elegirnos', estrellas: true, ig: 'Lo que más nos gusta de nuestro trabajo: que vuelvan {e1}\n\nGracias por cada reseña.\n\n¿Ya nos conocés? {acc}.', fb: 'Gracias a todos los que nos dejan su reseña. ¿Vos qué nos dirías? {e1}', wa: 'Gracias por elegir {n} {e1}', hs: ['Gracias {e1}', 'Por cada reseña'] },
    { layout: 'lista', et: 'NUESTRO COMPROMISO', tit: 'Lo que nunca cambia', items: ['Atención personalizada', '{Pl} de calidad', 'Precios claros'], cta: '{res}', ig: 'Lo que nunca cambia en {n} {e1}\n\n✔ Atención personalizada\n✔ {Pl} de calidad\n✔ Precios claros\n\n{res}.', fb: 'Nuestro compromiso de siempre: atención personalizada, {pl} de calidad y precios claros.', wa: 'En {n}: atención personalizada y calidad de siempre {e1}', hs: ['Lo que no cambia', 'Atención y calidad'] },
    { layout: 'titular', et: 'GRACIAS', tit: 'Gracias por elegirnos', baj: 'Cada visita nos hace mejores', cta: 'Dejanos tu reseña', ig: 'Gracias por elegirnos {e1}\n\nSi ya nos visitaste, nos ayuda un montón tu reseña en Google.\n\n¡Te esperamos de nuevo!', fb: 'Gracias por elegirnos. Si ya viniste, ¿nos dejás tu reseña? Nos ayuda muchísimo {e1}', wa: 'Gracias por elegir {n} {e1} ¿Nos dejás una reseña?', hs: ['Gracias {e1}', '¿Nos dejás tu reseña?'] }
  ],
  conocer: [
    { layout: 'foto', et: 'DETRÁS DE ESCENA', tit: 'Así preparamos todo', baj: 'Con dedicación, todos los días', cta: '{acc}', ig: 'Detrás de escena en {n} {e2}\n\nAsí preparamos todo, con dedicación, todos los días.\n\n{acc}.', fb: '¿Querés ver cómo trabajamos? Esto pasa antes de abrir {e2}', wa: 'Así se trabaja en {n} {e2}', hs: ['Detrás de escena', 'Así trabajamos'] },
    { layout: 'titular', et: 'SOMOS', tit: 'Somos {n}', baj: '{prop}', cta: '{acc}', ig: 'Somos {n} {e0}\n\n{prop}\n\nEstamos en {ciu}. {acc}.', fb: 'Hola, somos {n}. {prop} Si todavía no nos conocés, ¡te esperamos!', wa: 'Somos {n}: {prop} {e0}', hs: ['Somos {n}', '{prop}'] },
    { layout: 'cita', et: 'NUESTRA HISTORIA', tit: '“Hacemos lo que nos gusta”', baj: 'El equipo de {n}', cta: 'Vení a conocernos', ig: 'Hacemos lo que nos gusta, y se nota {e1}\n\nEso es {n}: {prop}\n\nVení a conocernos a {ciu}.', fb: 'Detrás de {n} hay un equipo que hace lo que le gusta. ¡Vení a conocernos!', wa: 'Vení a conocernos a {n} {e1}', hs: ['Nuestra historia', 'Vení a conocernos'] }
  ],
  reservas: [
    { layout: 'titular', et: 'TURNOS', tit: '{Res} sin vueltas', baj: 'Escribinos y lo coordinamos', cta: '{res}', ig: '{Res} sin vueltas {e1}\n\nEscribinos por WhatsApp y lo coordinamos.\n\nTe esperamos en {n}.', fb: 'Ahora es más fácil: escribinos y coordinamos tu {c}. ¿Para cuándo lo querés?', wa: '{Res}: escribime por acá {e1}', hs: ['{Res}', 'Escribinos {e1}'] },
    { layout: 'lista', et: 'ASÍ DE FÁCIL', tit: '{Res} en 3 pasos', items: ['Escribinos', 'Elegí día y horario', 'Listo, te esperamos'], cta: '{res}', ig: '{Res} en 3 pasos {e0}\n\n1. Escribinos\n2. Elegí día y horario\n3. Listo, te esperamos en {n}', fb: '{Res} es así de fácil: escribinos, elegí día y horario, y listo.', wa: '{Res} por acá: decime día y horario {e0}', hs: ['Así de fácil', '{Res}'] },
    { layout: 'foto', et: 'QUEDAN LUGARES', tit: 'Quedan lugares esta semana', baj: '{Pl} en {n}', cta: '{res}', ig: 'Quedan lugares esta semana {e2}\n\n{Res} y asegurate el tuyo.', fb: 'Quedan pocos lugares esta semana. ¿Te guardamos uno?', wa: 'Quedan lugares esta semana en {n} {e2}', hs: ['Quedan lugares', '{Res}'] }
  ],
  fecha: [
    { layout: 'titular', et: '{FE}', tit: '{fef}', baj: 'Te esperamos en {n}', cta: '{res}', ig: '{fef} {e1}\n\nSe viene {fe} y en {n} ya estamos listos.\n\n{res}.', fb: 'Se viene {fe}. ¿Ya tenés planes? Te esperamos {e1}', wa: '{fef}: {n} {e1}', hs: ['{fef}', '{n}'] },
    { layout: 'foto', et: '{FE}', tit: 'Para {fe}', baj: '{Prod} en {n}', cta: '{acc}', ig: 'Para {fe} {e0}\n\n{Prod} en {n}.\n\n{acc}.', fb: '¿Qué van a hacer para {fe}? Nosotros les tenemos {pl} {e0}', wa: 'Para {fe}: {prod} en {n} {e0}', hs: ['Para {fe}', '{Prod}'] },
    { layout: 'oferta', et: '{FE}', of: '{of}', tit: 'Especial {fe}', baj: '{Ofl}', cta: '{res}', ig: 'Especial {fe} {e2}\n\n{Ofl}.\n\n{res}.', fb: 'Especial {fe}: {ofl}. ¡Corré la voz!', wa: 'Especial {fe}: {ofl} {e2}', hs: ['Especial {fe}', '{Ofl}'] }
  ]
};
function rellenar(t, V) { return String(t || '').replace(/\{(\w+)\}/g, (_, k) => V[k] != null ? V[k] : (V[k.toLowerCase()] != null ? cap(V[k.toLowerCase()]) : '')).replace(/\s+([.,!?])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim(); }
function plantillas(l, objetivo, n, oferta) {
  const f = l.ficha, v = VOC[f.rubroKey] || VOC.comercio, fe = proximaFecha();
  const prods = (f.productos || []).map(p => p.nombre).filter(Boolean);
  const ofl = (oferta || '').trim() || 'Preguntanos por la promo de la semana';
  const objs = objetivo === 'mix' ? ['vender', 'promo', 'conocer', 'confianza', 'nuevo', 'reservas', 'fecha'] : [objetivo];
  const out = []; let k = 0, guard = 0;
  const usados = new Set(l.ideas.map(i => i.molde));
  while (out.length < n && guard++ < 60) {
    const obj = objs[k++ % objs.length], banco = BANCO[obj] || BANCO.vender;
    const libres = banco.map((b, i) => [b, obj + i]).filter(([, m]) => !usados.has(m) && !out.some(o => o.molde === m));
    const [b, molde] = (libres.length ? libres : banco.map((b, i) => [b, obj + i]))[Math.floor(Math.random() * (libres.length || banco.length))];
    const prod = prods.length ? prods[(out.length + k) % prods.length] : v.c;
    const V = { n: f.name || l.nombre, c: v.c, pl: v.pl, lug: v.lug, mom: v.mom, acc: v.acc, res: v.res, ciu: f.ciudad || 'la zona', prod, prop: f.propuesta || `${cap(v.pl)} en ${f.ciudad || 'la zona'}`,
      of: (oferta || '').trim().split(/\s+/).slice(0, 2).join(' ').toUpperCase() || 'PROMO', ofl, fe: fe[1], FE: fe[1].toUpperCase(), fef: fe[2], e0: v.e[0], e1: v.e[1], e2: v.e[2] };
    const tags = [...v.t, (f.ciudad || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, ''), (f.name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')].filter(x => x && x.length > 2).slice(0, 5).map(x => '#' + x);
    const contacto = f.contacto && (f.contacto.whatsapp || f.contacto.tel) ? `\n📲 ${f.contacto.whatsapp ? 'WhatsApp ' + f.contacto.whatsapp : f.contacto.tel}` : '';
    out.push({
      id: uid(), molde, objetivo: obj, titulo: rellenar(b.tit, V).slice(0, 40), layout: b.layout, etiqueta: rellenar(b.et, V), titular: rellenar(b.tit, V), bajada: rellenar(b.baj, V),
      items: (b.items || []).map(x => rellenar(x, V)), oferta: b.of ? rellenar(b.of, V) : '', cta: rellenar(b.cta, V), estrellas: !!b.estrellas,
      ig: rellenar(b.ig, V) + contacto, hashtags: tags, fb: rellenar(b.fb, V), wa: rellenar(b.wa, V), historia: { titular: rellenar(b.hs[0], V), bajada: rellenar(b.hs[1], V) }, foto: null, fuente: 'plantilla'
    });
  }
  return out;
}

/* ---------------- diseño (canvas) ---------------- */
function rgb(h) { h = String(h || '#888').replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) || 0); }
function lum(h) { return rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0); }
const tinta = bg => lum(bg) > 0.42 ? '#141414' : '#ffffff';
function mezclar(a, b, t) { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
function paleta(f) {
  const c = (f.colors || []).map(x => x.hex).filter(Boolean);
  const p = c[0] || '#8a5a3b', s = c[1] || mezclar(p, '#000000', 0.35), a = c[2] || c[1] || '#f2c14e';
  return { p, s, a, bg: f.fondo || '#fffaf3', tx: f.texto || '#1d1a17' };
}
function rr(x, X, y, w, h, r) { x.beginPath(); x.moveTo(X + r, y); x.arcTo(X + w, y, X + w, y + h, r); x.arcTo(X + w, y + h, X, y + h, r); x.arcTo(X, y + h, X, y, r); x.arcTo(X, y, X + w, y, r); x.closePath(); }
function cubrir(x, im, X, Y, W, H, r = 0, fondo = '#d9d4cc') {
  x.save(); if (r) { rr(x, X, Y, W, H, r); x.clip(); } else { x.beginPath(); x.rect(X, Y, W, H); x.clip(); }
  if (im && im.width) { const k = Math.max(W / im.width, H / im.height), w = im.width * k, h = im.height * k; x.drawImage(im, X + (W - w) / 2, Y + (H - h) / 2, w, h); }
  else { const g = x.createLinearGradient(X, Y, X + W, Y + H); g.addColorStop(0, fondo); g.addColorStop(1, mezclar(fondo, '#000000', 0.25)); x.fillStyle = g; x.fillRect(X, Y, W, H); }
  x.restore();
}
function partir(x, t, maxW) {
  const out = []; for (const par of String(t || '').split('\n')) {
    let line = ''; for (const w of par.split(/\s+/).filter(Boolean)) { const p = line ? line + ' ' + w : w; if (x.measureText(p).width > maxW && line) { out.push(line); line = w; } else line = p; }
    if (line) out.push(line);
  } return out;
}
function ajustar(x, t, { fam, peso = 800, maxW, maxH, max = 120, min = 30, lh = 1.08 }) {
  for (let s = max; s >= min; s -= 3) {
    x.font = `${peso} ${s}px "${fam}", system-ui, sans-serif`;
    const ls = partir(x, t, maxW);
    if (ls.length * s * lh <= maxH && ls.every(l => x.measureText(l).width <= maxW)) return { s, ls, lh, fam, peso };
  }
  x.font = `${peso} ${min}px "${fam}", system-ui, sans-serif`; const ls = partir(x, t, maxW);
  return { s: min, ls: ls.slice(0, Math.max(1, Math.floor(maxH / (min * lh)))), lh, fam, peso };
}
function escribir(x, a, X, Y, color, align = 'left') {
  x.font = `${a.peso} ${a.s}px "${a.fam}", system-ui, sans-serif`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'top';
  a.ls.forEach((l, i) => x.fillText(l, X, Y + i * a.s * a.lh)); return a.ls.length * a.s * a.lh;
}
const alto = a => a.ls.length * a.s * a.lh;
function pastilla(x, t, X, Y, { bg, fg, fam, s = 34, peso = 800, align = 'left' }) {
  if (!t) return 0;
  x.font = `${peso} ${s}px "${fam}", system-ui, sans-serif`; const w = x.measureText(t).width + s * 1.3, h = s * 1.75;
  const x0 = align === 'center' ? X - w / 2 : X;
  x.fillStyle = bg; rr(x, x0, Y, w, h, h / 2); x.fill();
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, x0 + w / 2, Y + h / 2 + s * 0.04);
  return h;
}
function logoEn(x, im, X, Y, S, fondo = '#ffffff') {
  if (!im) return;
  x.save(); x.fillStyle = fondo; x.shadowColor = 'rgba(0,0,0,.18)'; x.shadowBlur = 18; x.beginPath(); x.arc(X + S / 2, Y + S / 2, S / 2, 0, Math.PI * 2); x.fill(); x.restore();
  const k = Math.min((S * 0.72) / im.width, (S * 0.72) / im.height), w = im.width * k, h = im.height * k;
  x.save(); x.beginPath(); x.arc(X + S / 2, Y + S / 2, S / 2 - 2, 0, Math.PI * 2); x.clip(); x.drawImage(im, X + (S - w) / 2, Y + (S - h) / 2, w, h); x.restore();
}
function estrellas(x, X, Y, s, color) { x.font = `${s}px system-ui, sans-serif`; x.fillStyle = color; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText('★★★★★', X, Y); return s * 1.2; }

// dibuja una pieza: fmt 'post' (1080x1350) o 'story' (1080x1920)
function dibujar(cv, idea, fmt, f, foto, logo) {
  const W = 1080, H = fmt === 'story' ? 1920 : 1350; cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), P = paleta(f), FT = f.heading || 'Poppins', FB = f.body || 'Nunito';
  const M = 80, top = fmt === 'story' ? 210 : M, bot = fmt === 'story' ? 300 : M;
  const T = fmt === 'story' && idea.historia ? { ...idea, titular: idea.historia.titular || idea.titular, bajada: idea.historia.bajada || idea.bajada } : idea;
  const lay = idea.layout || 'foto';
  x.clearRect(0, 0, W, H);
  if (lay === 'foto') {
    cubrir(x, foto, 0, 0, W, H, 0, P.p);
    const g = x.createLinearGradient(0, H * 0.3, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,.85)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    logoEn(x, logo, M, top, 130);
    const tit = ajustar(x, T.titular, { fam: FT, maxW: W - 2 * M, maxH: H * 0.24, max: fmt === 'story' ? 130 : 118 });
    x.font = `400 40px "${FB}"`; const baj = ajustar(x, T.bajada, { fam: FB, peso: 500, maxW: W - 2 * M, maxH: 140, max: 44, min: 28, lh: 1.25 });
    let y = H - bot - 84 - 36 - alto(baj) - 24 - alto(tit) - 76;
    y += pastilla(x, T.etiqueta, M, y, { bg: P.a, fg: tinta(P.a), fam: FB, s: 30 }) + 22;
    y += escribir(x, tit, M, y, '#ffffff') + 20;
    y += escribir(x, baj, M, y, 'rgba(255,255,255,.9)') + 36;
    pastilla(x, T.cta, M, y, { bg: P.p, fg: tinta(P.p), fam: FB, s: 36 });
  } else if (lay === 'titular') {
    x.fillStyle = P.p; x.fillRect(0, 0, W, H);
    x.fillStyle = P.a; x.globalAlpha = 0.9; x.beginPath(); x.arc(W - 40, top + 40, 230, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1;
    x.fillStyle = mezclar(P.p, '#ffffff', 0.12); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { x.beginPath(); x.arc(M + i * 34, H * 0.47 + j * 34, 6, 0, Math.PI * 2); x.fill(); }
    const ink = tinta(P.p); let y = top + 40;
    y += pastilla(x, T.etiqueta, M, y, { bg: ink, fg: P.p, fam: FB, s: 30 }) + 34;
    const tit = ajustar(x, T.titular, { fam: FT, maxW: W - 2 * M - 60, maxH: H * (fmt === 'story' ? 0.27 : 0.25), max: 132 });
    y += escribir(x, tit, M, y, ink) + 22;
    const baj = ajustar(x, T.bajada, { fam: FB, peso: 500, maxW: W - 2 * M, maxH: 120, max: 44, min: 28, lh: 1.25 });
    y += escribir(x, baj, M, y, ink === '#ffffff' ? 'rgba(255,255,255,.88)' : 'rgba(0,0,0,.75)') + 30;
    pastilla(x, T.cta, M, y, { bg: P.a, fg: tinta(P.a), fam: FB, s: 34 });
    const fy = Math.max(y + 130, H * 0.56), fh = H - bot - fy;
    if (fh > 220) { x.save(); x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 30; rr(x, M, fy, W - 2 * M, fh, 36); x.fillStyle = '#000'; x.fill(); x.restore(); cubrir(x, foto, M, fy, W - 2 * M, fh, 36, P.s); }
    logoEn(x, logo, W - M - 120, fmt === 'story' ? H - bot - 120 - 30 : top, 120);
  } else if (lay === 'oferta') {
    const fh = H * (fmt === 'story' ? 0.52 : 0.56);
    cubrir(x, foto, 0, 0, W, fh + 60, 0, P.s);
    x.fillStyle = P.p; x.beginPath(); x.moveTo(0, fh); x.quadraticCurveTo(W / 2, fh - 70, W, fh); x.lineTo(W, H); x.lineTo(0, H); x.closePath(); x.fill();
    logoEn(x, logo, M, top, 120);
    const R = 170, cx = W - M - R + 20, cy = fh - 40;
    x.save(); x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 24; x.fillStyle = P.a; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.fill(); x.restore();
    const of = ajustar(x, idea.oferta || T.etiqueta || 'PROMO', { fam: FT, maxW: R * 1.55, maxH: R * 1.3, max: 110, min: 36, lh: 1 });
    escribir(x, of, cx, cy - alto(of) / 2, tinta(P.a), 'center');
    const ink = tinta(P.p); let y = fh + 70;
    x.font = `800 30px "${FB}"`; x.fillStyle = P.a; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(String(T.etiqueta || '').toUpperCase(), M, y); y += 56;
    const tit = ajustar(x, T.titular, { fam: FT, maxW: W - 2 * M - (fmt === 'story' ? 0 : 40), maxH: (H - bot - y) * 0.5, max: 104 });
    y += escribir(x, tit, M, y, ink) + 18;
    const baj = ajustar(x, T.bajada, { fam: FB, peso: 500, maxW: W - 2 * M, maxH: 110, max: 42, min: 26, lh: 1.25 });
    y += escribir(x, baj, M, y, ink === '#ffffff' ? 'rgba(255,255,255,.88)' : 'rgba(0,0,0,.75)') + 28;
    if (y + 64 < H - bot + 40) pastilla(x, T.cta, M, y, { bg: ink, fg: P.p, fam: FB, s: 34 });
  } else if (lay === 'cita') {
    x.fillStyle = P.bg; x.fillRect(0, 0, W, H);
    x.fillStyle = P.a; x.globalAlpha = 0.18; x.beginPath(); x.arc(W * 0.85, H * 0.86, 330, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1;
    let y = top + (fmt === 'story' ? 160 : 10);
    x.font = `800 30px "${FB}"`; x.fillStyle = P.p; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(String(T.etiqueta || '').toUpperCase(), M, y); y += 60;
    x.font = `800 300px "${FT}", serif`; x.fillStyle = P.a; x.fillText('“', M - 14, y - 70); y += 150;
    if (idea.estrellas) y += estrellas(x, M, y, 64, P.a) + 16;
    const tit = ajustar(x, String(T.titular || '').replace(/^[“"]|[”"]$/g, ''), { fam: FT, maxW: W - 2 * M, maxH: H * (fmt === 'story' ? 0.3 : 0.28), max: fmt === 'story' ? 130 : 110 });
    y += escribir(x, tit, M, y, P.tx) + 26;
    x.font = `600 40px "${FB}"`; x.fillStyle = P.p; x.fillText('— ' + (T.bajada || ''), M, y); y += 80;
    pastilla(x, T.cta, M, y, { bg: P.p, fg: tinta(P.p), fam: FB, s: 32 });
    const S2 = 300; x.save(); x.beginPath(); x.arc(W - M - S2 / 2, H - bot - S2 / 2, S2 / 2 + 10, 0, Math.PI * 2); x.fillStyle = P.a; x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(W - M - S2 / 2, H - bot - S2 / 2, S2 / 2, 0, Math.PI * 2); x.clip(); cubrir(x, foto, W - M - S2, H - bot - S2, S2, S2, 0, P.s); x.restore();
    logoEn(x, logo, M, H - bot - 120, 120);
  } else {
    // lista
    x.fillStyle = P.bg; x.fillRect(0, 0, W, H);
    const fh = H * (fmt === 'story' ? 0.46 : 0.38);
    cubrir(x, foto, 0, 0, W, fh, 0, P.s);
    x.fillStyle = P.bg; x.beginPath(); x.moveTo(0, fh - 50); x.quadraticCurveTo(W / 2, fh + 30, W, fh - 50); x.lineTo(W, fh + 40); x.lineTo(0, fh + 40); x.closePath(); x.fill();
    logoEn(x, logo, M, top, 120);
    let y = fh + 10;
    x.font = `800 30px "${FB}"`; x.fillStyle = P.p; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(String(T.etiqueta || '').toUpperCase(), M, y); y += 54;
    const tit = ajustar(x, T.titular, { fam: FT, maxW: W - 2 * M, maxH: H * 0.17, max: fmt === 'story' ? 112 : 96 });
    y += escribir(x, tit, M, y, P.tx) + 30;
    const items = (idea.items && idea.items.length ? idea.items : [T.bajada]).slice(0, 4);
    for (const it of items) {
      x.fillStyle = P.a; x.beginPath(); x.arc(M + 28, y + 28, 28, 0, Math.PI * 2); x.fill();
      x.fillStyle = tinta(P.a); x.font = `800 32px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('✓', M + 28, y + 30);
      const a = ajustar(x, it, { fam: FB, peso: 600, maxW: W - 2 * M - 90, maxH: fmt === 'story' ? 130 : 100, max: fmt === 'story' ? 52 : 44, min: 28, lh: 1.2 });
      escribir(x, a, M + 84, y + 28 - Math.min(alto(a), 56) / 2, P.tx); y += Math.max(fmt === 'story' ? 96 : 76, alto(a) + 24);
    }
    y += 16; if (y + 64 < H - bot + 30) pastilla(x, T.cta, M, y, { bg: P.p, fg: tinta(P.p), fam: FB, s: 34 });
  }
  return cv;
}
async function piezas(l, idea, fmt) {
  const f = l.ficha; await Promise.all([cargarFuente(f.heading), cargarFuente(f.body)]);
  const fotoId = idea.foto || (l.fotos[0] && l.fotos[0].id);
  const [foto, logo] = await Promise.all([imgDe(fotoId && l.id + '/' + fotoId), imgDe(l.logo && l.id + '/' + l.logo)]);
  return dibujar(document.createElement('canvas'), idea, fmt, f, foto, logo);
}
const aJpeg = cv => new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
function miniatura(cv, w = 150) { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(cv.height * w / cv.width); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); }
function textoIG(i) { return (String(i.ig || '').trim() + (i.hashtags && i.hashtags.length ? '\n\n' + i.hashtags.slice(0, 5).map(h => '#' + String(h).replace(/^#/, '')).join(' ') : '')).slice(0, 2200); }

/* ---------------- interfaz ---------------- */
const CSS = `
body.l2on .wrap{grid-template-columns:1fr}
body.l2on aside>*:not(#modes){display:none!important}
body.l2on #modes{display:grid!important}
body.l2on aside{position:static;max-height:none;border-right:0;border-bottom:1px solid var(--line);padding-bottom:14px}
body.l2on .modes{grid-template-columns:repeat(5,1fr)}
@media (max-width:980px){body.l2on .modes{grid-template-columns:1fr 1fr}}
body.l2on main>*:not(#loc2){display:none!important}
#loc2{max-width:1180px}
.l2top{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
.l2top select{width:auto;min-width:220px}
.l2tabs{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 16px}
.l2grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
@media (max-width:900px){.l2grid{grid-template-columns:1fr}}
.l2sw{display:flex;gap:10px;flex-wrap:wrap}
.l2sw label{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11.5px;color:var(--muted)}
.l2sw input[type=color]{width:54px;height:40px;border:1px solid var(--line);border-radius:10px;background:none;padding:2px;cursor:pointer}
.l2fotos{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px;margin-top:8px}
.l2foto{position:relative;aspect-ratio:1;border-radius:10px;overflow:hidden;background:#0003;border:2px solid transparent;cursor:pointer}
.l2foto img{width:100%;height:100%;object-fit:cover}
.l2foto.sel{border-color:var(--acc)}
.l2foto .x{position:absolute;right:4px;top:4px;background:#000b;color:#fff;border:0;border-radius:99px;width:22px;height:22px;cursor:pointer}
.l2foto .o{position:absolute;left:4px;bottom:4px;background:#000b;color:#fff;font-size:10px;border-radius:99px;padding:1px 6px}
.l2logo{width:96px;height:96px;border-radius:50%;background:#fff;display:grid;place-items:center;overflow:hidden;border:1px solid var(--line)}
.l2logo img{max-width:78%;max-height:78%}
.l2ideas{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.l2idea{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:8px}
.l2idea canvas,.l2idea img.pv{width:100%;border-radius:10px;display:block;background:#0002}
.l2idea h4{margin:0;font:700 14px 'Space Grotesk',sans-serif}
.l2idea .acc{display:flex;gap:6px;flex-wrap:wrap}
.l2idea details{font-size:13px}
.l2idea details label{display:block;font-size:11.5px;color:var(--muted);margin:6px 0 2px}
.l2idea textarea{min-height:70px;font-size:13px}
.l2cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}
@media (max-width:900px){.l2cal{grid-template-columns:1fr 1fr}}
.l2dia{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px;min-height:120px}
.l2dia h5{margin:0 0 6px;font-size:12.5px;color:var(--muted);text-transform:capitalize}
.l2slot{background:var(--panel2);border-radius:10px;padding:6px;margin-bottom:6px;font-size:12px}
.l2slot img{width:100%;border-radius:6px;display:block;margin-bottom:4px}
.l2slot .est{display:inline-block;border-radius:99px;padding:1px 7px;font-size:11px;font-weight:700;background:#ffffff1a}
.l2slot .est.cola{background:#3d6bff33;color:#a9bcff}.l2slot .est.publicado{background:#2fbf7133;color:#9ff0c2}.l2slot .est.error{background:#ff4d4d33;color:#ffb3b3}
.l2slot input[type=time]{width:100%;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:3px 6px;color:inherit;margin:4px 0}
.l2slot .acc{display:flex;gap:4px;flex-wrap:wrap}
.l2slot .acc button{font-size:11px;padding:4px 7px}
.l2dias{display:flex;gap:4px;flex-wrap:wrap}
.l2dias .chip{min-width:34px;text-align:center}
.l2plant{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;margin-top:8px}
.l2plant button{text-align:left;font-size:12.5px;padding:9px 10px;border-radius:10px;background:var(--panel2);border:1px solid var(--line);cursor:pointer}
.l2plant button.on{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset}
.l2box{background:var(--panel2);border-radius:12px;padding:10px 12px;font-size:13px}
.l2box ol{margin:6px 0 0;padding-left:18px}.l2box li{margin:3px 0}
.l2muted{color:var(--muted);font-size:12.5px}
#loc2 input[type=number],#loc2 input[type=time],#loc2 input[type=tel]{width:100%;background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:9px 11px;outline:none;color:inherit;color-scheme:dark}
`;
function montar() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const btn = document.createElement('button'); btn.className = 'mode'; btn.id = 'l2Btn';
  btn.innerHTML = '<b>Prueba para locales 2</b><span>Ficha de marca, campañas, calendario y fotos IA</span>';
  $1('#modes').appendChild(btn);
  const sec = document.createElement('section'); sec.id = 'loc2'; sec.className = 'hidden'; $1('main').prepend(sec);
  btn.onclick = () => abrir(true);
  $all('#modes .mode').forEach(b => { if (b !== btn) b.addEventListener('click', () => abrir(false)); });
}
function abrir(on) {
  document.body.classList.toggle('l2on', on); $1('#loc2').classList.toggle('hidden', !on);
  $1('#l2Btn').classList.toggle('on', on);
  if (on) { $all('#modes .mode').forEach(b => { if (b.id !== 'l2Btn') b.classList.remove('on'); }); if (!D.locales.length) nuevoLocal('Mi primer local'); render(); relojCola(); }
  else if (window.applyMode) { try { applyMode(); } catch {} }
  D.abierto = on; guardar();
}

function render() {
  const l = L() || nuevoLocal();
  const tab = D.tab || 'ficha';
  $1('#loc2').innerHTML = `
  <div class="card">
    <div class="l2top">
      <button class="btn sm" id="l2Volver">← Volver al estudio</button>
      <h2 style="margin:0">Prueba para locales 2</h2>
      <select id="l2Sel">${D.locales.map(x => `<option value="${x.id}" ${x.id === l.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>
      <button class="btn sm" id="l2Nuevo">+ Nuevo local</button>
      <button class="btn sm" id="l2Borrar">Borrar este</button>
      <span class="l2muted">${hayIA() ? '🤖 IA activa (OpenAI)' : online() ? 'Modo gratis (sin IA). Para IA: OPENAI_API_KEY en Vercel.' : 'Sin servidor: andá a tu versión de Vercel para publicar.'}</span>
    </div>
    <div class="l2tabs">${[['ficha', '1 · Ficha de marca'], ['campanas', '2 · Campañas'], ['calendario', '3 · Calendario'], ['fotos', '4 · Fotos con IA']].map(([k, t]) => `<button class="tab ${tab === k ? 'on' : ''}" data-l2tab="${k}">${t}</button>`).join('')}</div>
    <div id="l2Body"></div>
  </div>`;
  $1('#l2Volver').onclick = () => { abrir(false); window.scrollTo(0, 0); };
  $1('#l2Sel').onchange = e => { D.actual = e.target.value; guardar(); render(); };
  $1('#l2Nuevo').onclick = () => { const n = prompt('Nombre del local'); if (n) { nuevoLocal(n.trim()); D.tab = 'ficha'; guardar(); render(); } };
  $1('#l2Borrar').onclick = () => { if (!confirm(`¿Borrar "${l.nombre}" con su ficha, fotos e ideas? (lo que ya está en la cola se publica igual)`)) return; l.fotos.forEach(p => IDB.del(l.id + '/' + p.id).catch(() => {})); D.locales = D.locales.filter(x => x !== l); D.actual = D.locales[0] && D.locales[0].id; guardar(); render(); };
  $all('[data-l2tab]').forEach(b => b.onclick = () => { D.tab = b.dataset.l2tab; guardar(); render(); });
  ({ ficha: vFicha, campanas: vCampanas, calendario: vCalendario, fotos: vFotos }[tab] || vFicha)(l, $1('#l2Body'));
}

/* ---------- 1. ficha ---------- */
function vFicha(l, el) {
  const f = l.ficha, P = paleta(f);
  const fTit = [...new Set([f.heading, ...F_TIT].filter(Boolean))], fTxt = [...new Set([f.body, ...F_TXT].filter(Boolean))];
  el.innerHTML = `
  <div class="l2grid">
    <div>
      <label class="f" style="margin-top:0">Web del local</label>
      <input type="url" id="l2Web" placeholder="https://sulocal.com.ar" value="${esc(f.web)}">
      <label class="f">Instagram del local</label>
      <input type="text" id="l2Ig" placeholder="@sulocal" value="${esc(f.ig)}">
      <label class="chk" style="margin-top:8px"><input type="checkbox" id="l2AiF" ${hayIA() ? 'checked' : 'disabled'}> Afinar tono, público y productos con IA ${hayIA() ? '' : '(necesita OPENAI_API_KEY)'}</label>
      <button class="btn pri" id="l2Analizar" style="width:100%;margin-top:8px">🔎 Analizar y armar la ficha</button>
      <div class="status" id="l2St" role="status" aria-live="polite"></div>
      <p class="hint">Lee la web (colores, letras, logo, fotos, textos, productos) y el Instagram (logo, bio y fotos). Revisá y corregí todo: la lectura automática se equivoca.</p>

      <label class="f">Nombre</label><input type="text" data-f="name" value="${esc(f.name)}">
      <label class="f">Qué ofrece y por qué elegirlo</label><textarea data-f="propuesta">${esc(f.propuesta)}</textarea>
      <div class="row">
        <div><label class="f">Rubro</label><select data-f="rubroKey">${Object.entries(RUBROS).map(([k, v]) => `<option value="${k}" ${f.rubroKey === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div><label class="f">Ciudad</label><input type="text" data-f="ciudad" value="${esc(f.ciudad)}"></div>
      </div>
      <label class="f">Público</label><input type="text" data-f="publico.principal" value="${esc(f.publico && f.publico.principal)}">
      <label class="f">Productos o servicios (uno por línea, con precio si querés)</label>
      <textarea id="l2Prods" placeholder="Café con leche - $2.500">${esc((f.productos || []).map(p => p.nombre + (p.precio ? ' - ' + p.precio : '')).join('\n'))}</textarea>
      <div class="row">
        <div><label class="f">WhatsApp del local</label><input type="text" data-f="contacto.whatsapp" value="${esc(f.contacto && f.contacto.whatsapp)}"></div>
        <div><label class="f">Palabras clave</label><input type="text" id="l2Pal" value="${esc((f.palabras || []).join(', '))}"></div>
      </div>
    </div>
    <div>
      <label class="f" style="margin-top:0">Logo</label>
      <div style="display:flex;gap:12px;align-items:center"><div class="l2logo" id="l2Logo">sin logo</div>
        <div><button class="btn sm" id="l2LogoUp">Subir logo</button> <input type="file" id="l2LogoIn" accept="image/*" hidden>
        <p class="hint" id="l2LogoAlt"></p></div></div>
      <label class="f">Colores</label>
      <div class="l2sw">
        ${['Principal', 'Secundario', 'Acento'].map((t, i) => `<label><input type="color" data-col="${i}" value="${[P.p, P.s, P.a][i]}">${t}</label>`).join('')}
        <label><input type="color" data-f="fondo" value="${P.bg}">Fondo</label><label><input type="color" data-f="texto" value="${P.tx}">Texto</label>
      </div>
      <div class="row">
        <div><label class="f">Letra de títulos</label><select data-f="heading">${fTit.map(x => `<option ${x === f.heading ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
        <div><label class="f">Letra de textos</label><select data-f="body">${fTxt.map(x => `<option ${x === f.body ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      </div>
      <label class="f">Tono</label>
      <select data-f="tono.label">${Object.keys(POR_TONO).map(t => `<option ${f.tono && f.tono.label === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <p class="hint">${esc(f.tono && f.tono.descripcion || '')}</p>
      <label class="f">Fotos del local <span class="l2muted">(${l.fotos.length})</span></label>
      <div><button class="btn sm" id="l2FotoUp">Subir fotos</button><input type="file" id="l2FotoIn" accept="image/*" multiple hidden></div>
      <div class="l2fotos" id="l2Fotos"></div>
      <label class="f">Vista previa</label>
      <canvas id="l2Prev" style="width:100%;max-width:340px;border-radius:12px;display:block"></canvas>
    </div>
  </div>`;
  const setPath = (o, p, v) => { const k = p.split('.'); let t = o; while (k.length > 1) { const a = k.shift(); t[a] = t[a] || {}; t = t[a]; } t[k[0]] = v; };
  $all('[data-f]', el).forEach(i => i.addEventListener('input', () => {
    setPath(f, i.dataset.f, i.value);
    if (i.dataset.f === 'rubroKey') f.rubro = RUBROS[i.value];
    if (i.dataset.f === 'name') { l.nombre = i.value || l.nombre; const o = $1('#l2Sel option:checked'); if (o) o.textContent = l.nombre; }
    if (i.dataset.f === 'tono.label' && POR_TONO[i.value] && confirm('¿Cambiar también las letras al estilo ' + i.value + '?')) { [f.heading, f.body] = POR_TONO[i.value]; guardar(); return render(); }
    guardar(); previa(l);
  }));
  $all('[data-col]', el).forEach(i => i.addEventListener('input', () => { f.colors = f.colors || []; f.colors[+i.dataset.col] = { hex: i.value }; guardar(); previa(l); }));
  $1('#l2Prods').addEventListener('change', e => { f.productos = e.target.value.split('\n').map(s => s.trim()).filter(Boolean).map(s => { const m = s.match(/^(.*?)\s*[-–:]\s*(\$\s?[\d.,]+)\s*$/); return m ? { nombre: m[1], precio: m[2] } : { nombre: s }; }); guardar(); });
  $1('#l2Pal').addEventListener('change', e => { f.palabras = e.target.value.split(',').map(s => s.trim()).filter(Boolean); guardar(); });
  $1('#l2Web').addEventListener('change', e => { f.web = e.target.value.trim(); guardar(); });
  $1('#l2Ig').addEventListener('change', e => { f.ig = e.target.value.trim(); guardar(); });
  $1('#l2Analizar').onclick = () => analizar(l);
  $1('#l2LogoUp').onclick = () => $1('#l2LogoIn').click();
  $1('#l2LogoIn').onchange = async e => { const fi = e.target.files[0]; if (!fi) return; await ponerLogo(l, fi); guardar(); pintarLogo(l); previa(l); };
  $1('#l2FotoUp').onclick = () => $1('#l2FotoIn').click();
  $1('#l2FotoIn').onchange = async e => { for (const fi of e.target.files) { try { await sumarFoto(l, fi, 'subida'); } catch {} } guardar(); pintarFotos(l); previa(l); };
  pintarLogo(l); pintarFotos(l); previa(l);
}
async function pintarLogo(l) {
  const box = $1('#l2Logo'); if (!box) return;
  const im = await imgDe(l.logo && l.id + '/' + l.logo);
  box.innerHTML = im ? `<img src="${im.src}" alt="Logo">` : 'sin logo';
  const alt = $1('#l2LogoAlt');
  if (alt && l.logosAlt && l.logosAlt.length > 1) { alt.innerHTML = 'Otras opciones: ' + l.logosAlt.slice(0, 4).map((u, i) => `<a href="#" data-lg="${i}">${i + 1}</a>`).join(' · '); $all('[data-lg]', alt).forEach(a => a.onclick = async ev => { ev.preventDefault(); try { await ponerLogo(l, l.logosAlt[+a.dataset.lg]); guardar(); pintarLogo(l); previa(l); } catch { aviso('No pude bajar ese logo'); } }); }
}
async function pintarFotos(l) {
  const box = $1('#l2Fotos'); if (!box) return;
  box.innerHTML = l.fotos.map(p => `<div class="l2foto" data-id="${p.id}"><img alt=""><span class="o">${esc(p.origen)}</span><button class="x" title="Quitar">×</button></div>`).join('') || '<p class="l2muted">Todavía no hay fotos. Analizá la web/Instagram o subí fotos.</p>';
  for (const d of $all('.l2foto', box)) { const im = await imgDe(l.id + '/' + d.dataset.id); if (im) $1('img', d).src = im.src; }
  $all('.l2foto .x', box).forEach(b => b.onclick = e => { e.stopPropagation(); const id = b.parentNode.dataset.id; l.fotos = l.fotos.filter(p => p.id !== id); IDB.del(l.id + '/' + id).catch(() => {}); IMG.delete(l.id + '/' + id); guardar(); pintarFotos(l); previa(l); });
}
let prevT = 0;
async function previa(l) {
  const cv = $1('#l2Prev'); if (!cv) return; const t = ++prevT;
  const demo = plantillas(l, 'vender', 1)[0];
  const c = await piezas(l, { ...demo, layout: 'foto' }, 'post'); if (t !== prevT) return;
  cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0);
}
async function analizar(l) {
  const st = $1('#l2St'), say = (m, err) => { st.textContent = m; st.classList.add('show'); st.classList.toggle('err', !!err); };
  if (!online()) return say('Esto funciona en tu versión publicada en Vercel.', true);
  const f = l.ficha, web = $1('#l2Web').value.trim(), igU = $1('#l2Ig').value.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?#]/)[0];
  if (!web && !igU) return say('Poné la web o el Instagram del local.', true);
  f.web = web; f.ig = igU ? '@' + igU : '';
  const btn = $1('#l2Analizar'); btn.disabled = true;
  try {
    let igd = null, m = null;
    if (igU) { say('Leyendo el Instagram…'); try { igd = await api('api/ig', { action: 'public', username: igU }); } catch (e) { say('No pude leer el Instagram (' + e.message + '). Sigo con la web.'); } }
    const url = web || (igd && igd.website) || '';
    const ai = $1('#l2AiF') && $1('#l2AiF').checked;
    if (url) { say('Leyendo la web (colores, letras, textos)…'); try { m = await api('api/marca', { url, ai }); } catch (e) { say('No pude leer la web: ' + e.message); } }
    if (!m && igd) { say('Analizando la bio y las publicaciones…'); const txt = [igd.biography, igd.category, ...((igd.media && igd.media.data) || []).map(x => x.caption || '')].join('\n'); m = await api('api/marca', { texto: txt, nombre: igd.name || igU, ai }).catch(() => null); }
    if (!m && !igd) throw new Error('No pude leer ni la web ni el Instagram.');
    m = m || {};
    Object.assign(f, {
      name: m.name && m.name !== 'local.invalid' ? m.name : (igd && (igd.name || igd.username)) || f.name,
      propuesta: m.propuesta || m.tagline || (igd && igd.biography) || f.propuesta,
      rubroKey: m.rubroKey || f.rubroKey, rubro: m.rubro || f.rubro, ciudad: m.ciudad || f.ciudad,
      tono: m.tono || f.tono, publico: m.publico || f.publico, palabras: m.palabras || f.palabras,
      productos: m.productos && m.productos.length ? m.productos : f.productos,
      contacto: { ...(f.contacto || {}), ...(m.contacto || {}), ...(igd && igd.phone && !(m.contacto && m.contacto.whatsapp) ? { tel: igd.phone } : {}) }
    });
    if (m.colors && m.colors.length) { f.colors = m.colors; f.fondo = m.fondo || f.fondo; f.texto = m.texto || f.texto; }
    const gf = (m.fonts || []).filter(x => x.google).map(x => x.family);
    if (gf.length) { f.heading = gf.includes(m.heading) ? m.heading : gf[0]; f.body = gf.includes(m.body) ? m.body : (gf[1] || POR_TONO[f.tono.label] && POR_TONO[f.tono.label][1] || 'Nunito'); }
    else if (POR_TONO[f.tono && f.tono.label]) [f.heading, f.body] = POR_TONO[f.tono.label];
    l.nombre = f.name || l.nombre;
    // logo y fotos
    const logos = [igd && igd.profile_picture_url, ...(m.logos || [])].filter(Boolean);
    l.logosAlt = logos;
    if (logos.length) { say('Bajando el logo…'); for (const u of logos) { try { await ponerLogo(l, u); break; } catch {} } }
    if (!(m.colors && m.colors.length) && l.logo) { const c = await coloresDeImagen(l.id + '/' + l.logo); if (c.length) f.colors = c; }
    const fotos = [...((igd && igd.media && igd.media.data) || []).filter(x => x.media_type !== 'VIDEO').map(x => x.media_url), ...(m.images || [])].filter(Boolean).slice(0, 12);
    let n = 0;
    for (const u of fotos) { if (l.fotos.length >= 24) break; say(`Bajando fotos… ${n + 1}/${fotos.length}`); try { await sumarFoto(l, u, igd && ((igd.media && igd.media.data) || []).some(x => x.media_url === u) ? 'ig' : 'web'); } catch {} n++; }
    guardar(); render();
    aviso(m.ai ? 'Ficha lista (afinada con IA). Revisala.' : 'Ficha lista. Revisala y corregí lo que haga falta.');
  } catch (e) { say('❌ ' + e.message, true); }
  finally { const b = $1('#l2Analizar'); if (b) b.disabled = false; }
}

/* ---------- 2. campañas ---------- */
function vCampanas(l, el) {
  el.innerHTML = `
  <div class="row" style="flex-wrap:wrap;align-items:flex-end">
    <div style="min-width:220px"><label class="f" style="margin-top:0">Objetivo</label>
      <select id="l2Obj"><option value="mix">Mezcla (recomendado para la semana)</option>${OBJETIVOS.map(([k, t]) => `<option value="${k}" ${l.obj === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div style="min-width:220px"><label class="f" style="margin-top:0">Oferta (opcional, no invento precios)</label><input type="text" id="l2Of" placeholder="Ej: 2x1 en cafés los martes" value="${esc(l.oferta || '')}"></div>
    <div style="min-width:220px"><label class="f" style="margin-top:0">Pedido extra para la IA (opcional)</label><input type="text" id="l2Extra" placeholder="Ej: que hable de la nueva terraza" ${hayIA() ? '' : 'disabled'}></div>
    <div style="flex:0 0 auto"><button class="btn pri" id="l2Gen">✨ Armar 5 ideas</button></div>
  </div>
  <p class="hint">${hayIA() ? 'Las ideas las escribe la IA con la ficha del local.' : 'Modo gratis: ideas armadas con plantillas por rubro y la ficha del local. Editá los textos que quieras.'} Cada idea trae diseño para post y para historia, texto para Instagram, Facebook y WhatsApp.</p>
  <div class="status" id="l2CSt"></div>
  <div class="l2ideas" id="l2Ideas" style="margin-top:12px"></div>`;
  $1('#l2Obj').value = l.obj || 'mix';
  $1('#l2Obj').onchange = e => { l.obj = e.target.value; guardar(); };
  $1('#l2Of').onchange = e => { l.oferta = e.target.value; guardar(); };
  $1('#l2Gen').onclick = () => generar(l);
  pintarIdeas(l);
}
async function generar(l, n = 5, silencio) {
  const st = $1('#l2CSt'), btn = $1('#l2Gen'); if (btn) btn.disabled = true;
  const obj = l.obj || 'mix', oferta = l.oferta || '';
  let nuevas = [];
  try {
    if (hayIA()) {
      if (st) { st.textContent = 'La IA está escribiendo las ideas…'; st.classList.add('show'); }
      try {
        const r = await api('api/ia', { action: 'campanas', ficha: l.ficha, objetivo: (OBJETIVOS.find(o => o[0] === obj) || ['', 'Mezcla de objetivos: vender, promo, confianza, conocer el local'])[1] + (oferta ? '. Oferta real: ' + oferta : ''), n, extra: ($1('#l2Extra') || {}).value || '' });
        nuevas = r.concepts.map(c => ({ id: uid(), objetivo: obj, titulo: c.titulo || c.titular, layout: ['foto', 'titular', 'oferta', 'cita', 'lista'].includes(c.layout) ? c.layout : 'foto', etiqueta: c.etiqueta || '', titular: c.titular || '', bajada: c.bajada || '', items: c.items || [], oferta: c.oferta || '', cta: c.cta || '', ig: c.ig || '', hashtags: (c.hashtags || []).slice(0, 5), fb: c.fb || c.ig || '', wa: c.wa || '', historia: c.historia || null, foto: null, fuente: 'ia' }));
      } catch (e) { if (st) st.textContent = 'La IA no respondió (' + e.message + '). Uso las plantillas.'; }
    }
    if (!nuevas.length) nuevas = plantillas(l, obj, n, oferta);
    // a cada idea, una foto distinta del local
    nuevas.forEach((i, k) => { const usadas = l.ideas.length + k; i.foto = l.fotos.length ? l.fotos[usadas % l.fotos.length].id : null; });
    l.ideas = [...nuevas, ...l.ideas].slice(0, 40); guardar();
    if (st && !silencio) { st.textContent = `Listas ${nuevas.length} ideas nuevas.`; st.classList.add('show'); }
    pintarIdeas(l);
    return nuevas;
  } finally { if (btn) btn.disabled = false; }
}
async function pintarIdeas(l) {
  const box = $1('#l2Ideas'); if (!box) return;
  if (!l.ideas.length) { box.innerHTML = '<p class="l2muted">Todavía no hay ideas. Elegí el objetivo y tocá "Armar 5 ideas".</p>'; return; }
  box.innerHTML = l.ideas.map(i => `
    <div class="l2idea" data-id="${i.id}">
      <canvas data-pv="post"></canvas>
      <h4>${esc(i.titulo || i.titular)} <span class="l2muted">· ${esc((OBJETIVOS.find(o => o[0] === i.objetivo) || ['', 'Mezcla'])[1])}${i.fuente === 'ia' ? ' · IA' : ''}</span></h4>
      <div class="acc">
        <button class="btn sm" data-a="layout" title="Cambiar diseño">🎨 Diseño</button>
        <button class="btn sm" data-a="foto" title="Otra foto">🖼️ Foto</button>
        <button class="btn sm" data-a="ver">📱 Historia</button>
        <button class="btn sm" data-a="bajar">⬇️ Bajar</button>
        <button class="btn sm" data-a="wa">📲 WhatsApp</button>
        <button class="btn sm" data-a="cal">📅 Al calendario</button>
        <button class="btn sm" data-a="del" title="Borrar">🗑️</button>
      </div>
      <details><summary>Editar textos</summary>
        ${[['etiqueta', 'Etiqueta'], ['titular', 'Título de la imagen'], ['bajada', 'Bajada'], ['cta', 'Botón'], ['oferta', 'Oferta (círculo)']].map(([k, t]) => `<label>${t}</label><input type="text" data-k="${k}" value="${esc(i[k])}">`).join('')}
        ${i.layout === 'lista' ? `<label>Ítems (uno por línea)</label><textarea data-k="items">${esc((i.items || []).join('\n'))}</textarea>` : ''}
        <label>Texto Instagram</label><textarea data-k="ig">${esc(i.ig)}</textarea>
        <label>Hashtags</label><input type="text" data-k="hashtags" value="${esc((i.hashtags || []).join(' '))}">
        <label>Texto Facebook</label><textarea data-k="fb">${esc(i.fb)}</textarea>
        <label>Texto WhatsApp</label><textarea data-k="wa">${esc(i.wa)}</textarea>
      </details>
    </div>`).join('');
  for (const card of $all('.l2idea', box)) {
    const i = l.ideas.find(x => x.id === card.dataset.id); let fmt = 'post';
    const redibujar = async () => { const c = await piezas(l, i, fmt); const cv = $1('canvas', card); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); };
    redibujar();
    $all('[data-k]', card).forEach(inp => inp.addEventListener('input', () => {
      const k = inp.dataset.k; i[k] = k === 'items' ? inp.value.split('\n').map(s => s.trim()).filter(Boolean) : k === 'hashtags' ? inp.value.split(/[\s,]+/).filter(Boolean).map(h => h.replace(/^#/, '')) : inp.value;
      if (k === 'titular' || k === 'bajada') i.historia = null;
      guardar(); clearTimeout(card._t); card._t = setTimeout(redibujar, 250);
    }));
    $all('[data-a]', card).forEach(b => b.onclick = async () => {
      const a = b.dataset.a;
      if (a === 'layout') { const L5 = ['foto', 'titular', 'oferta', 'cita', 'lista']; i.layout = L5[(L5.indexOf(i.layout) + 1) % L5.length]; guardar(); redibujar(); }
      if (a === 'foto') { if (!l.fotos.length) return aviso('Subí fotos en la ficha'); const k = l.fotos.findIndex(p => p.id === i.foto); i.foto = l.fotos[(k + 1) % l.fotos.length].id; guardar(); redibujar(); }
      if (a === 'ver') { fmt = fmt === 'post' ? 'story' : 'post'; b.textContent = fmt === 'post' ? '📱 Historia' : '🟦 Post'; redibujar(); }
      if (a === 'bajar') { for (const f of ['post', 'story']) { const c = await piezas(l, i, f); const bl = await aJpeg(c); const u = URL.createObjectURL(bl); const lk = document.createElement('a'); lk.href = u; lk.download = `${(l.nombre || 'local').replace(/\W+/g, '-')}-${f}.jpg`; document.body.appendChild(lk); lk.click(); setTimeout(() => { URL.revokeObjectURL(u); lk.remove(); }, 3000); } try { await navigator.clipboard.writeText(textoIG(i)); aviso('Bajé el post y la historia; el texto quedó copiado'); } catch {} }
      if (a === 'wa') compartirWA(l, i);
      if (a === 'cal') { alCalendario(l, i); }
      if (a === 'del') { l.ideas = l.ideas.filter(x => x !== i); guardar(); card.remove(); }
    });
  }
}
async function compartirWA(l, i) {
  const c = await piezas(l, i, 'story'), bl = await aJpeg(c), file = new File([bl], 'historia.jpg', { type: 'image/jpeg' }), text = i.wa || i.titular;
  try { await navigator.clipboard.writeText(text); } catch {}
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const u = URL.createObjectURL(bl), a = document.createElement('a'); a.href = u; a.download = 'historia-whatsapp.jpg'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(u); a.remove(); }, 3000);
  aviso('Te bajé la historia y copié el texto para el Estado de WhatsApp');
}
function alCalendario(l, i) {
  const c = l.cal, ocupados = new Set(c.slots.map(s => s.when.slice(0, 10)));
  const d = new Date(); d.setDate(d.getDate() + 1);
  for (let k = 0; k < 21 && (ocupados.has(fechaISO(d)) || !c.dias.includes(d.getDay() || 7)); k++) d.setDate(d.getDate() + 1);
  c.slots.push({ id: uid(), ideaId: i.id, when: fechaISO(d) + 'T' + (c.horas[0] || '11:00'), tipo: c.formato === 'historia' ? 'historia' : 'post', estado: 'borrador' });
  guardar(); aviso('Agregada al calendario: ' + d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' }));
}

/* ---------- 3. calendario ---------- */
const fechaISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let CUENTAS = null, COLA = [];
async function cuentas(force) {
  if (CUENTAS && !force) return CUENTAS;
  try { CUENTAS = (await api('api/clientes', { action: 'list' })).pages || []; } catch { CUENTAS = CUENTAS || []; }
  return CUENTAS;
}
async function leerCola() { try { COLA = (await api('api/cola', { action: 'list' })).items || []; } catch {} return COLA; }
function vCalendario(l, el) {
  const c = l.cal;
  el.innerHTML = `
  <div class="l2grid">
    <div>
      <label class="f" style="margin-top:0">¿En qué cuenta se publica?</label>
      <div class="row"><select id="l2Cuenta"><option value="yo">Mi cuenta (F-C Web Studio)</option></select><button class="btn sm" id="l2Conectar" style="flex:0 0 auto">🔗 Conectar cuentas de locales</button></div>
      <div id="l2ConBox" class="l2box hidden" style="margin-top:8px"></div>
      <div class="row">
        <div><label class="f">Publicaciones por semana</label><input type="number" id="l2Por" min="1" max="14" value="${c.porSemana}"></div>
        <div><label class="f">Formato</label><select id="l2Fmt"><option value="post">Post</option><option value="historia">Historia</option><option value="ambos">Post + historia</option></select></div>
      </div>
      <label class="f">Días</label>
      <div class="l2dias">${[[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [7, 'D']].map(([d, t]) => `<span class="chip ${c.dias.includes(d) ? 'on' : ''}" data-dia="${d}">${t}</span>`).join('')}</div>
      <div class="row"><div><label class="f">Horario 1</label><input type="time" id="l2H1" value="${c.horas[0] || '11:00'}"></div><div><label class="f">Horario 2</label><input type="time" id="l2H2" value="${c.horas[1] || '19:30'}"></div></div>
      <label class="f">Redes</label>
      <label class="chk"><input type="checkbox" id="l2RIg" ${c.redes.ig ? 'checked' : ''}> Instagram</label>
      <label class="chk"><input type="checkbox" id="l2RFb" ${c.redes.fb ? 'checked' : ''}> Facebook</label>
      <div class="row" style="margin-top:10px"><button class="btn pri" id="l2Armar">📅 Armar la semana</button><button class="btn" id="l2AprobarT">✅ Aprobar todo</button></div>
      <p class="hint">Aprobás cada publicación con un toque: se sube y queda en la cola. Sale sola a su hora (el reloj revisa cada 30 min), con al menos 45 minutos entre publicaciones de la misma cuenta, para que Meta no lo tome como robot.</p>
      <div class="status" id="l2CalSt"></div>
    </div>
    <div class="l2box">
      <b>Cómo funciona</b>
      <ol><li>Armá la semana: toma ideas de Campañas (y arma más si faltan).</li><li>Revisá cada una (podés cambiar el horario o sacarla).</li><li>Aprobá: se sube y queda en la cola del servidor.</li><li>Se publica sola a su hora, aunque tengas la compu apagada.</li></ol>
      <p class="l2muted" style="margin-bottom:0">Videos y reels se publican desde "Subir a IG" del estudio.</p>
    </div>
  </div>
  <div class="l2cal" id="l2Cal" style="margin-top:14px"></div>`;
  $1('#l2Fmt').value = c.formato || 'post';
  const sync = () => { c.porSemana = Math.max(1, Math.min(14, +$1('#l2Por').value || 3)); c.formato = $1('#l2Fmt').value; c.horas = [$1('#l2H1').value, $1('#l2H2').value]; c.redes = { ig: $1('#l2RIg').checked, fb: $1('#l2RFb').checked }; guardar(); };
  ['#l2Por', '#l2Fmt', '#l2H1', '#l2H2', '#l2RIg', '#l2RFb'].forEach(s => $1(s).addEventListener('change', sync));
  $all('[data-dia]').forEach(ch => ch.onclick = () => { const d = +ch.dataset.dia; c.dias = c.dias.includes(d) ? c.dias.filter(x => x !== d) : [...c.dias, d].sort(); ch.classList.toggle('on'); guardar(); });
  $1('#l2Armar').onclick = () => armarSemana(l);
  $1('#l2AprobarT').onclick = async () => { for (const s of l.cal.slots.filter(s => s.estado === 'borrador' && Date.parse(s.when) > Date.now())) { await aprobar(l, s); } };
  $1('#l2Conectar').onclick = () => conectarBox(l);
  $1('#l2Cuenta').onchange = e => { l.cuenta = e.target.value; guardar(); };
  llenarCuentas(l);
  pintarCal(l);
  leerCola().then(() => pintarCal(l));
}
async function llenarCuentas(l) {
  if (!online()) return;
  const ps = await cuentas(), sel = $1('#l2Cuenta'); if (!sel) return;
  sel.innerHTML = '<option value="yo">Mi cuenta (F-C Web Studio)</option>' + ps.map(p => `<option value="${p.pageId}">${esc(p.name)}${p.igUser ? ' · @' + esc(p.igUser) : ' · sin Instagram'}</option>`).join('');
  sel.value = ps.some(p => p.pageId === l.cuenta) ? l.cuenta : 'yo';
}
function conectarBox(l) {
  const b = $1('#l2ConBox'); b.classList.toggle('hidden');
  b.innerHTML = `
    <b>Publicar en la cuenta de un local (sin pedirle contraseñas)</b>
    <ol>
      <li>El dueño del local entra a <b>Meta Business Suite → Configuración → Personas</b> (o en su Página: <b>Configuración → Acceso a la Página</b>) y te agrega con tu Facebook, con acceso a <b>contenido</b> o total.</li>
      <li>Su Instagram tiene que ser <b>profesional</b> (empresa o creador) y estar <b>vinculado a esa Página</b>.</li>
      <li>Abrí <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noopener">Graph API Explorer</a>, app <b>Estudio</b>, <b>Generate Access Token</b> con los mismos permisos de siempre, y cuando pregunte, marcá también la Página del local.</li>
      <li>Pegá el token acá y tocá <b>Conectar</b>. Se guarda cifrado en tu servidor; el token de Página no vence.</li>
    </ol>
    <textarea id="l2Tok" placeholder="Pegá el token (EAA…)" style="min-height:54px"></textarea>
    <div class="row" style="margin-top:6px"><button class="btn pri" id="l2TokGo">Conectar</button></div>
    <div id="l2TokOut" class="l2muted" style="margin-top:6px"></div>`;
  $1('#l2TokGo').onclick = async () => {
    const out = $1('#l2TokOut'); out.textContent = 'Conectando…';
    try {
      const r = await api('api/clientes', { action: 'sync', token: $1('#l2Tok').value.trim() }); $1('#l2Tok').value = '';
      CUENTAS = r.pages; out.innerHTML = '✅ Conectadas: ' + r.pages.map(p => `<b>${esc(p.name)}</b>${p.igUser ? ' (@' + esc(p.igUser) + ')' : ' (sin Instagram)'}`).join(', ');
      llenarCuentas(l);
    } catch (e) { out.textContent = '❌ ' + e.message; }
  };
}
async function armarSemana(l) {
  const c = l.cal, st = $1('#l2CalSt'); st.classList.add('show');
  if (!c.dias.length) { st.textContent = 'Elegí al menos un día.'; return; }
  const usadas = new Set(c.slots.map(s => s.ideaId));
  let libres = l.ideas.filter(i => !usadas.has(i.id));
  const fechas = []; const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1);
  for (let k = 0; k < 7; k++) { if (c.dias.includes(d.getDay() || 7)) fechas.push(new Date(d)); d.setDate(d.getDate() + 1); }
  const n = c.porSemana, plan = [], porDia = {};
  for (let k = 0; k < n; k++) {
    const f = fechas[Math.floor(k * fechas.length / n) % fechas.length], key = fechaISO(f);
    const j = porDia[key] = (porDia[key] || 0) + 1;
    plan.push({ f, hora: c.horas[(j - 1) % 2] || c.horas[0] || '11:00' });
  }
  if (libres.length < n) { st.textContent = 'Armando más ideas…'; const extra = await generar(l, Math.max(5, n - libres.length), true); libres = [...libres, ...extra]; }
  let k = 0;
  for (const p of plan) {
    const i = libres[k++]; if (!i) break;
    const when = fechaISO(p.f) + 'T' + p.hora;
    if (c.formato === 'ambos') {
      c.slots.push({ id: uid(), ideaId: i.id, when, tipo: 'post', estado: 'borrador' });
      const h2 = c.horas[1] && c.horas[1] !== p.hora ? c.horas[1] : (+p.hora.slice(0, 2) + 3).toString().padStart(2, '0') + p.hora.slice(2);
      c.slots.push({ id: uid(), ideaId: i.id, when: fechaISO(p.f) + 'T' + h2, tipo: 'historia', estado: 'borrador' });
    } else c.slots.push({ id: uid(), ideaId: i.id, when, tipo: c.formato, estado: 'borrador' });
  }
  guardar(); st.textContent = `Listo: ${k} publicaciones en borrador. Revisalas y aprobá.`; pintarCal(l);
}
async function pintarCal(l) {
  const box = $1('#l2Cal'); if (!box) return;
  const c = l.cal, hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  // estado real de la cola del servidor
  for (const s of c.slots) { const q = s.colaId && COLA.find(x => x.id === s.colaId); if (q) { s.estado = q.estado === 'pendiente' || q.estado === 'publicando' ? 'cola' : q.estado; s.res = q.resultados || null; } }
  c.slots = c.slots.filter(s => s.estado !== 'borrador' || Date.parse(s.when) > Date.now() - 86400000);
  guardar();
  const dias = []; for (let k = 0; k < 14; k++) { const d = new Date(hoy); d.setDate(d.getDate() + k); dias.push(d); }
  const usados = dias.filter((d, k) => k < 7 || c.slots.some(s => s.when.startsWith(fechaISO(d))));
  box.innerHTML = usados.map(d => {
    const ss = c.slots.filter(s => s.when.startsWith(fechaISO(d))).sort((a, b) => a.when.localeCompare(b.when));
    return `<div class="l2dia"><h5>${d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })}</h5>${ss.map(s => {
      const i = l.ideas.find(x => x.id === s.ideaId) || { titulo: '(idea borrada)' };
      const link = s.res && ((s.res.ig && s.res.ig.permalink) || (s.res.fb && s.res.fb.permalink));
      const err = s.res && [s.res.ig && s.res.ig.error && 'IG: ' + s.res.ig.error, s.res.fb && s.res.fb.error && 'FB: ' + s.res.fb.error, s.res.error].filter(Boolean).join(' · ');
      return `<div class="l2slot" data-s="${s.id}"><img data-th alt=""><b>${esc(i.titulo || i.titular)}</b><br>
        <span class="est ${s.estado}">${{ borrador: 'Borrador', cola: 'En cola', publicado: 'Publicado', error: 'Error' }[s.estado] || s.estado}</span> <span class="l2muted">${s.tipo}</span>
        ${s.estado === 'borrador' ? `<input type="time" data-h value="${s.when.slice(11, 16)}">` : `<div class="l2muted">${s.when.slice(11, 16)} h</div>`}
        ${err ? `<div class="l2muted" style="color:#ffb3b3">${esc(err)}</div>` : ''}
        <div class="acc">${s.estado === 'borrador' ? '<button class="btn sm pri" data-x="ok">Aprobar</button>' : ''}${s.estado === 'cola' ? '<button class="btn sm" data-x="ya">Publicar ya</button>' : ''}${link ? `<a class="btn sm" href="${esc(link)}" target="_blank" rel="noopener">Ver</a>` : ''}${s.estado !== 'publicado' ? '<button class="btn sm" data-x="del">Quitar</button>' : ''}</div></div>`;
    }).join('') || '<span class="l2muted">—</span>'}</div>`;
  }).join('');
  for (const el of $all('.l2slot', box)) {
    const s = c.slots.find(x => x.id === el.dataset.s), i = l.ideas.find(x => x.id === s.ideaId);
    if (i) piezas(l, i, s.tipo === 'historia' ? 'story' : 'post').then(cv => { const im = $1('[data-th]', el); if (im) im.src = miniatura(cv, 220); });
    const h = $1('[data-h]', el); if (h) h.onchange = () => { s.when = s.when.slice(0, 11) + h.value; guardar(); };
    $all('[data-x]', el).forEach(b => b.onclick = async () => {
      const x = b.dataset.x; b.disabled = true;
      if (x === 'ok') await aprobar(l, s);
      if (x === 'ya') { try { if (!confirm('¿Publicar ahora en la cuenta elegida?')) { b.disabled = false; return; } const r = await api('api/cola', { action: 'now', id: s.colaId }); s.res = r.resultados; s.estado = r.ok ? 'publicado' : 'cola'; aviso(r.ok ? '¡Publicado!' : 'No salió: revisá el error'); } catch (e) { aviso(e.message); } await leerCola(); }
      if (x === 'del') { if (s.colaId) { try { await api('api/cola', { action: 'remove', id: s.colaId }); } catch {} } c.slots = c.slots.filter(y => y !== s); }
      guardar(); pintarCal(l);
    });
  }
}
async function aprobar(l, s) {
  const st = $1('#l2CalSt'), say = m => { if (st) { st.textContent = m; st.classList.add('show'); } };
  if (!online()) return say('Para aprobar y publicar usá tu versión publicada en Vercel.');
  const i = l.ideas.find(x => x.id === s.ideaId); if (!i) return say('La idea de esa publicación se borró.');
  const c = l.cal; if (!c.redes.ig && !c.redes.fb) return say('Elegí Instagram o Facebook.');
  if (Date.parse(s.when) < Date.now() - 60000) return say('Ese horario ya pasó: cambialo antes de aprobar.');
  try {
    say(`Subiendo "${i.titulo || i.titular}"…`);
    const cv = await piezas(l, i, s.tipo === 'historia' ? 'story' : 'post');
    const r = await blobUpload(await aJpeg(cv), (s.tipo === 'historia' ? 'historia' : 'post') + '.jpg', 'image/jpeg');
    const cuenta = l.cuenta || 'yo', cu = (CUENTAS || []).find(p => p.pageId === cuenta);
    const item = { client: cuenta, clientName: cu ? cu.name : 'Mi cuenta', local: l.nombre, when: new Date(s.when).toISOString(), tipo: s.tipo === 'historia' ? 'historia' : 'post', urls: [r.url],
      redes: { ig: c.redes.ig && (cuenta === 'yo' || !!(cu && cu.igId)), fb: c.redes.fb }, caption: textoIG(i), fbText: i.fb || i.ig, alt: [i.titular, i.bajada].filter(Boolean).join('. '), titulo: i.titulo || i.titular, preview: miniatura(cv, 160) };
    if (!item.redes.ig && !item.redes.fb) throw new Error('Esa cuenta no tiene Instagram vinculado y Facebook está desactivado.');
    const q = await api('api/cola', { action: 'add', item });
    s.colaId = q.item.id; s.estado = 'cola'; guardar(); say(`"${i.titulo || i.titular}" quedó en la cola para el ${new Date(s.when).toLocaleString('es-AR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.`);
    await leerCola(); pintarCal(l);
  } catch (e) { say('❌ ' + e.message); }
}
let reloj = null;
function relojCola() {
  if (reloj || !online()) return;
  const vuelta = async () => { if (document.hidden || !document.body.classList.contains('l2on')) return; try { await fetch('api/cola?action=run'); } catch {} if (D.tab === 'calendario' && L()) { await leerCola(); pintarCal(L()); } };
  reloj = setInterval(vuelta, 5 * 60 * 1000);
}

/* ---------- 4. fotos con IA ---------- */
const ESCENAS = [
  ['general', 'Fondo liso con los colores de la marca', 'on a seamless studio background in the brand color {p}, soft gradient, gentle shadow'],
  ['general', 'Mesa de madera con luz natural', 'on a rustic light wood table by a window with soft morning natural light, shallow depth of field'],
  ['general', 'Mármol elegante', 'on a white marble surface with elegant soft shadows, premium minimal look'],
  ['general', 'Patagonia: montaña y lago', 'outdoors on a wooden deck with Patagonian mountains and a blue lake softly blurred in the background, golden hour'],
  ['comida', 'Mesa de café de mañana', 'on a café table with a cup of coffee, croissants and a linen napkin, warm morning light, cozy'],
  ['comida', 'Plato gourmet fondo oscuro', 'plated like a gourmet dish on a dark slate background, dramatic side light, restaurant style'],
  ['comida', 'Picnic al aire libre', 'on a picnic blanket in a sunny garden with flowers, fresh and natural'],
  ['moda', 'Flat lay de moda', 'as a fashion flat lay on a neutral linen background with matching accessories, top view'],
  ['moda', 'Local de ropa', 'displayed in a modern boutique store with warm lights, softly blurred background'],
  ['belleza', 'Spa con toallas y plantas', 'in a calm spa setting with folded white towels, green plants and soft daylight'],
  ['hogar', 'Living nórdico', 'in a bright Scandinavian living room, neutral tones, natural light'],
  ['tecno', 'Escritorio minimalista', 'on a clean minimal desk setup with soft daylight, modern tech style']
];
function vFotos(l, el) {
  el.innerHTML = `
  <div class="l2grid">
    <div>
      <label class="f" style="margin-top:0">1. Foto del producto</label>
      <div class="drop" id="l2PDrop">Tocá para subir una foto del producto (con el celular alcanza)</div><input type="file" id="l2PIn" accept="image/*" hidden>
      <img id="l2PImg" alt="" style="max-width:220px;border-radius:12px;margin-top:8px;display:none">
      <label class="f">2. Escena</label>
      <div class="l2plant" id="l2Esc">${ESCENAS.map((e, k) => `<button data-e="${k}" class="${k === (l.escena || 0) ? 'on' : ''}"><span class="l2muted">${e[0]}</span><br>${esc(e[1])}</button>`).join('')}</div>
      <div class="row"><div><label class="f">Cantidad</label><select id="l2PN"><option>1</option><option selected>2</option><option>3</option><option>4</option></select></div>
        <div><label class="f">Formato</label><select id="l2PSz"><option value="1024x1536">Vertical (post/historia)</option><option value="1024x1024">Cuadrada</option></select></div></div>
      <button class="btn pri" id="l2PGo" style="width:100%;margin-top:10px" ${hayIA() ? '' : 'disabled'}>📸 Generar fotos</button>
      <p class="hint">${hayIA() ? 'Cada foto cuesta unos centavos de dólar en tu cuenta de OpenAI y tarda ~1 minuto. Se guardan en las fotos del local y las podés usar en los diseños.' : 'Necesita OPENAI_API_KEY en Vercel (se paga por foto en tu cuenta de OpenAI). Sin clave, subí fotos reales del local en la ficha.'}</p>
      <div class="status" id="l2PSt"></div>
    </div>
    <div><label class="f" style="margin-top:0">Resultados</label><div class="l2fotos" id="l2PRes"></div></div>
  </div>`;
  let foto = null;
  $1('#l2PDrop').onclick = () => $1('#l2PIn').click();
  $1('#l2PIn').onchange = async e => { const fi = e.target.files[0]; if (!fi) return; const { blob } = await achicar(fi, 1280); foto = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); const im = $1('#l2PImg'); im.src = foto; im.style.display = 'block'; };
  $all('[data-e]').forEach(b => b.onclick = () => { l.escena = +b.dataset.e; guardar(); $all('[data-e]').forEach(x => x.classList.toggle('on', x === b)); });
  $1('#l2PGo').onclick = async () => {
    const st = $1('#l2PSt'); st.classList.add('show');
    if (!foto) { st.textContent = 'Subí primero la foto del producto.'; return; }
    const P = paleta(l.ficha), esc0 = ESCENAS[l.escena || 0], n = +$1('#l2PN').value;
    const prompt = `Professional advertising product photo. Keep the product exactly as it is in the photo (same shape, label, text and colors; do not redraw or change it). Place it ${esc0[2].replace('{p}', P.p)}. Photorealistic, high detail, natural shadows and reflections, subtle accents in the brand colors ${P.p} and ${P.a}. No added text, no added logos, no watermarks.`;
    const btn = $1('#l2PGo'); btn.disabled = true; let hechas = 0;
    try {
      const una = async k => { const r = await api('api/imagen', { image: foto, prompt, size: $1('#l2PSz').value }); const id = await sumarFoto(l, r.img, 'ia'); hechas++; st.textContent = `Lista ${hechas}/${n}…`; const box = $1('#l2PRes'); if (box) { const im = await imgDe(l.id + '/' + id); box.insertAdjacentHTML('afterbegin', `<div class="l2foto"><img src="${im.src}" alt=""><span class="o">ia</span></div>`); } };
      st.textContent = `Generando ${n} foto${n > 1 ? 's' : ''} (tarda ~1 minuto)…`;
      for (let k = 0; k < n; k += 2) await Promise.all([una(k), k + 1 < n ? una(k + 1) : null].filter(Boolean));
      guardar(); st.textContent = `✅ ${hechas} foto${hechas > 1 ? 's' : ''} guardada${hechas > 1 ? 's' : ''} en el local. Ya las podés usar en Campañas.`;
    } catch (e) { guardar(); st.textContent = '❌ ' + e.message; }
    finally { btn.disabled = !hayIA(); }
  };
  (async () => { const box = $1('#l2PRes'); const ia = l.fotos.filter(p => p.origen === 'ia'); box.innerHTML = ia.length ? '' : '<p class="l2muted">Todavía no generaste fotos.</p>'; for (const p of ia) { const im = await imgDe(l.id + '/' + p.id); if (im) box.insertAdjacentHTML('beforeend', `<div class="l2foto"><img src="${im.src}" alt=""><span class="o">ia</span></div>`); } })();
}

/* ---------- arranque ---------- */
window.LOC2 = { render, abrir, plantillas, dibujar, D: () => D };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
