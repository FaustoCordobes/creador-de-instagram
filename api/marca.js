// Ficha de marca de un local a partir de su web (Prueba para locales 2).
// Lee la portada y sus hojas de estilo y saca nombre, logo, colores, tipografías, textos,
// contacto, rubro, tono y público. Si hay OPENAI_API_KEY y se pide ai:true, la IA afina tono,
// público, productos y propuesta. Idea tomada de DNA Studio (MIT, github.com/moesaif/dna-studio).
//   POST { url, ai }  → ficha
const { cors, authorized, readBody, fetchText, aiJSON, clean } = require('./_lib');

const ent = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
const strip = h => ent(String(h || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<svg[\s\S]*?<\/svg>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const meta = (html, re) => { const m = html.match(new RegExp('<meta[^>]+(?:name|property)\\s*=\\s*["\'](?:' + re + ')["\'][^>]*>', 'i')); if (!m) return ''; const c = m[0].match(/content\s*=\s*["']([^"']*)["']/i); return c ? ent(c[1]).trim() : ''; };
const abs = (u, base) => { if (!u || !String(u).trim()) return null; try { return new URL(ent(u), base).href; } catch { return null; } };
const uniq = a => [...new Set(a.filter(Boolean))];

/* ---------- colores ---------- */
function toRgb(c) {
  c = c.trim().toLowerCase();
  let m = c.match(/^#([0-9a-f]{3,8})$/);
  if (m) { let h = m[1]; if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split('').map(x => x + x).join(''); if (h.length !== 6 && h.length !== 8) return null; if (h.length === 8 && parseInt(h.slice(6), 16) < 128) return null; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
  m = c.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (m) { if (m[4] != null && parseFloat(m[4]) < (m[4].endsWith('%') ? 50 : 0.5)) return null; return [+m[1], +m[2], +m[3]].map(v => Math.min(255, v)); }
  return null;
}
const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
function hsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; const s = mx === mn ? 0 : (l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn)); return { s, l }; }
const dist = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
function colores(css, themeColor) {
  const score = new Map();
  const add = (raw, w) => { const rgb = toRgb(raw); if (!rgb) return; const k = hex(rgb); score.set(k, (score.get(k) || 0) + w); };
  if (themeColor) add(themeColor, 25);
  // variables con nombre de marca pesan más
  for (const m of css.matchAll(/--[\w-]*(primary|brand|accent|main|secondary|color-1|principal|marca)[\w-]*\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\))/gi)) add(m[2], 8);
  for (const m of css.matchAll(/(background(?:-color)?|color|border(?:-[a-z]+)?-color|fill|stroke)\s*:\s*[^;}]*?(#[0-9a-f]{3,8}\b|rgba?\([^)]*\))/gi)) add(m[2], /background/i.test(m[1]) ? 2 : 1);
  const all = [...score.entries()].map(([k, v]) => ({ hex: k, rgb: toRgb(k), n: v })).sort((a, b) => b.n - a.n);
  const marca = [], neutros = [];
  for (const c of all) {
    const { s, l } = hsl(c.rgb);
    const lista = (s < 0.14 || l > 0.94 || l < 0.07) ? neutros : marca;
    if (lista.some(x => dist(x.rgb, c.rgb) < 38)) continue;
    lista.push(c);
  }
  const out = marca.slice(0, 5).map((c, i) => ({ hex: c.hex, usage: ['primary', 'secondary', 'accent', 'accent', 'accent'][i] }));
  const fondo = neutros.find(c => hsl(c.rgb).l > 0.85), texto = neutros.find(c => hsl(c.rgb).l < 0.3);
  return { colors: out, fondo: fondo ? fondo.hex : '#ffffff', texto: texto ? texto.hex : '#1a1a1a' };
}

/* ---------- tipografías ---------- */
const GENERICAS = /^(inherit|initial|unset|sans-serif|serif|monospace|cursive|fantasy|system-ui|-apple-system|blinkmacsystemfont|segoe ui|roboto|helvetica( neue)?|arial|ui-sans-serif|ui-serif|ui-monospace|apple color emoji|segoe ui emoji|segoe ui symbol|noto color emoji|var\(.*|font ?awesome.*|fa[- ].*|material (icons|symbols).*|dashicons|icomoon|eicons|swiper-icons|slick|revicons|glyphicons.*|times new roman|courier new|verdana|tahoma|georgia)$/i;
function fuentes(html, css) {
  const google = [];
  for (const m of html.matchAll(/fonts\.googleapis\.com\/css2?\?([^"'\s>]+)/gi)) {
    for (const f of ent(m[1]).split('&')) { const v = f.match(/^family=([^:&]+)/); if (v) google.push(decodeURIComponent(v[1].replace(/\+/g, ' ')).split('|')[0]); }
  }
  const cnt = new Map(), titulos = new Map();
  for (const m of css.matchAll(/([^{}]*)\{[^{}]*?font-family\s*:\s*([^;}]+)/gi)) {
    const sel = m[1], fams = m[2].split(',').map(x => x.trim().replace(/^["']|["']$/g, '')).filter(x => x && !GENERICAS.test(x));
    if (!fams.length) continue;
    const f = fams[0]; cnt.set(f, (cnt.get(f) || 0) + 1);
    if (/(^|[\s,])h[1-3]\b|title|titulo|heading|hero/i.test(sel)) titulos.set(f, (titulos.get(f) || 0) + 1);
  }
  const orden = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const fams = uniq([...google, ...orden]).slice(0, 6);
  const head = [...titulos.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || fams[0] || '';
  const body = orden.find(f => f !== head) || fams.find(f => f !== head) || head;
  const g = new Set(google.map(x => x.toLowerCase()));
  return { fonts: fams.map(f => ({ family: f, google: g.has(f.toLowerCase()) })), heading: head, body };
}

/* ---------- rubro, tono, público ---------- */
const RUBROS = [
  ['cafe', 'Cafetería', /caf[eé]\b|cafeter|espresso|brunch|merienda|medialuna/i],
  ['panaderia', 'Panadería y pastelería', /panader|pasteler|torta|facturas|confiter|reposter/i],
  ['heladeria', 'Heladería', /helader|helado/i],
  ['gastro', 'Gastronomía', /restaur|resto\b|parrilla|pizz|hamburgues|sushi|carta|men[uú]\b|platos|cocina|comida|bodeg[oó]n|delivery|cervecer|tragos|bar\b/i],
  ['belleza', 'Belleza y estética', /peluquer|barber|est[eé]tica|u[ñn]as|manicur|spa\b|depilaci|maquillaj|cejas|pesta[ñn]as|cosmet/i],
  ['moda', 'Ropa y accesorios', /ropa|indumentaria|moda|calzado|zapat|zapatill|remera|jean|lencer|accesorios|carteras|joyer/i],
  ['fitness', 'Gimnasio y deporte', /gimnasio|gym\b|fitness|crossfit|entrenam|pilates|yoga|funcional|deporte/i],
  ['salud', 'Salud', /consultorio|odontol|dentist|kinesiol|psicol|nutricion|m[eé]dic|cl[ií]nica|fisioterap|[oó]ptica/i],
  ['mascotas', 'Mascotas', /veterinar|mascota|perro|gato|pet ?shop|alimento balanceado/i],
  ['turismo', 'Turismo y alojamiento', /caba[ñn]as|hotel|hoster|hostel|alojamiento|departamentos? (de )?alquiler|excursi|turismo|trekking|rafting|esqu[ií]|ski/i],
  ['hogar', 'Hogar y construcción', /ferreter|corral[oó]n|muebl|deco(raci[oó]n)?\b|pintur|sanitari|construcci|carpinter|herrer/i],
  ['autos', 'Autos y talleres', /taller|mec[aá]nic|neum[aá]tic|gomer[ií]a|lubricentro|autos?\b|repuestos/i],
  ['tecno', 'Tecnología', /celular|inform[aá]tica|computaci|notebook|t[eé]cnico|reparaci[oó]n de|electr[oó]nica|gamer/i],
  ['servicios', 'Servicios profesionales', /abogad|estudio jur[ií]dico|contador|contable|inmobiliar|seguros|arquitect|fot[oó]graf|dise[ñn]o|marketing|consultor/i],
  ['comercio', 'Comercio', /tienda|almac[eé]n|kiosco|librer|jugueter|regal|vinoteca|dietética|farmacia|super(mercado)?/i]
];
const PUBLICO = {
  cafe: 'Vecinos y turistas que buscan un lugar lindo para desayunar o merendar', panaderia: 'Familias del barrio y gente que compra para compartir',
  heladeria: 'Familias, chicos y parejas que salen a pasear', gastro: 'Personas que salen a comer o piden delivery, vecinos y turistas',
  belleza: 'Mujeres y hombres de 18 a 55 que se cuidan y reservan turno', moda: 'Personas de 18 a 45 que siguen tendencias y compran por Instagram',
  fitness: 'Personas de 18 a 50 que quieren entrenar y sentirse mejor', salud: 'Pacientes de la zona que buscan atención de confianza',
  mascotas: 'Familias con perros y gatos', turismo: 'Turistas que planean su viaje y buscan dónde quedarse o qué hacer',
  hogar: 'Familias y profesionales que arreglan o equipan la casa', autos: 'Dueños de autos de la zona', tecno: 'Personas que necesitan arreglar o comprar tecnología',
  servicios: 'Personas y negocios que necesitan un profesional de confianza', comercio: 'Vecinos y clientes de la zona'
};
const CIUDADES = ['San Martín de los Andes', 'Junín de los Andes', 'Villa La Angostura', 'San Carlos de Bariloche', 'Bariloche', 'Neuquén', 'Aluminé', 'Zapala', 'Cipolletti', 'General Roca', 'El Bolsón', 'Esquel', 'Mendoza', 'Córdoba', 'Rosario', 'Mar del Plata', 'La Plata', 'Buenos Aires', 'CABA', 'Salta', 'Tucumán', 'Ushuaia'];
const STOP = new Set('para con los las del que una por como más mas este esta estos estas todo todos nuestro nuestra nuestros nuestras sobre desde hasta cuando donde porque también tambien muy sus son hay ser tiene tienen puede pueden hacer cada entre otro otros otra otras días dias horario horarios contacto inicio home menu menú copyright derechos reservados whatsapp instagram facebook ubicación ubicacion llamanos escribinos política politica privacidad cookies'.split(' '));
function tono(t) {
  const n = t.length || 1, per = re => ((t.match(re) || []).length / n) * 1000;
  const voseo = per(/\b(vos|ten[eé]s|quer[eé]s|pod[eé]s|ven[ií]|escribinos|reserv[aá]|ped[ií]|mir[aá]|conoc[eé]|aprovech[aá])\b/gi);
  const usted = per(/\b(usted|ustedes|su (empresa|negocio|hogar)|le ofrecemos|cont[aá]ctenos)\b/gi);
  const excl = per(/!/g), emoji = per(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu);
  const premium = per(/\b(premium|exclusiv|lujo|boutique|gourmet|de autor|alta gama|sofistic)/gi);
  const tecnico = per(/\b(t[eé]cnic|especialista|profesional|certificad|garant[ií]a|matr[ií]cula)/gi);
  const formality = Math.max(10, Math.min(90, 50 + usted * 12 - voseo * 8 + premium * 5));
  const energy = Math.max(10, Math.min(95, 35 + excl * 6 + emoji * 8));
  const warmth = Math.max(15, Math.min(95, 50 + voseo * 8 - usted * 8 + emoji * 4));
  let label = 'Cercano', desc = 'Cálido y directo, de vos, como habla el dueño del local.';
  if (premium > 1) { label = 'Premium'; desc = 'Cuidado y elegante, pocas palabras y mucha calidad.'; }
  else if (formality >= 62) { label = 'Profesional'; desc = 'Serio y confiable, explica bien y transmite experiencia.'; }
  else if (energy >= 65) { label = 'Divertido'; desc = 'Con energía, emojis y humor, ideal para promos.'; }
  else if (tecnico > 1.5) { label = 'Experto'; desc = 'Habla con conocimiento y da tranquilidad.'; }
  return { label, descripcion: desc, formality: Math.round(formality), energy: Math.round(energy), warmth: Math.round(warmth) };
}
function productos(html) {
  const out = [];
  for (const line of html.replace(/<\/(li|p|div|h\d|td|tr|article)>/gi, '\n').split('\n').map(strip)) {
    const m = line.match(/^(.{3,60}?)\s*[-–:]?\s*\$\s?([\d.,]{2,9})\b/);
    if (m && !/env[ií]o|total|desde|cuotas/i.test(m[1])) out.push({ nombre: m[1].trim(), precio: '$' + m[2] });
    if (out.length >= 8) break;
  }
  return out;
}

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!authorized(req)) return res.status(401).json({ error: 'Clave del estudio incorrecta.' });
  const body = await readBody(req);
  let input = String(body.url || '').trim();
  const soloTexto = !input && body.texto;
  if (!input && !soloTexto) return res.status(400).json({ error: 'Falta la web del local.' });
  if (input && !/^https?:\/\//i.test(input)) input = 'https://' + input;
  try {
    // Sin web (por ejemplo, solo Instagram): se analiza el texto de la bio y las publicaciones
    const main = soloTexto ? { url: '', text: '<title>' + String(body.nombre || '').replace(/[<>]/g, '') + '</title><body><p>' + String(body.texto).slice(0, 8000).replace(/[<>]/g, ' ') + '</p></body>' } : await fetchText(input);
    if (!main.text) throw new Error('La web no cargó' + (main.status ? ' (error ' + main.status + ')' : '') + '.');
    const html = main.text, base = main.url || 'https://local.invalid/';
    // hojas de estilo (hasta 4) + estilos en línea
    const links = [...html.matchAll(/<link[^>]+rel\s*=\s*["'][^"']*stylesheet[^"']*["'][^>]*>/gi)].map(m => (m[0].match(/href\s*=\s*["']([^"']+)["']/i) || [])[1]).map(h => abs(h, base)).filter(u => u && !/fonts\.googleapis|font-?awesome|bootstrap(\.min)?\.css|cdnjs|jsdelivr|unpkg/i.test(u)).slice(0, 4);
    const hojas = soloTexto ? [] : await Promise.all(links.map(u => fetchText(u, { max: 600000, timeout: 5000, accept: 'text/css,*/*' }).then(r => r.text).catch(() => '')));
    const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n') + '\n' + [...html.matchAll(/style\s*=\s*"([^"]*)"/gi)].map(m => '{' + m[1] + '}').join('\n') + '\n' + hojas.join('\n');

    const title = ent((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '').trim();
    const name = meta(html, 'og:site_name|application-name') || title.split(/\s[|\-–—:·]\s/)[0].trim() || new URL(base).hostname.replace(/^www\./, '');
    const tagline = meta(html, 'description|og:description');
    const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
    const attr = (tag, a) => ent((tag.match(new RegExp('\\s' + a + '\\s*=\\s*["\']([^"\']+)["\']', 'i')) || [])[1] || '');
    const logos = uniq([
      ...imgs.filter(t => /logo|brand|marca/i.test(t)).map(t => abs(attr(t, 'src') || attr(t, 'data-src'), base)),
      ...[...html.matchAll(/<link[^>]+rel\s*=\s*["'](?:apple-touch-icon|icon|shortcut icon)["'][^>]*>/gi)].map(m => abs((m[0].match(/href\s*=\s*["']([^"']+)["']/i) || [])[1], base)),
      abs(meta(html, 'og:image'), base)
    ]).slice(0, 6);
    const images = uniq([abs(meta(html, 'og:image'), base), ...imgs.filter(t => !/logo|icon|avatar|sprite|pixel|flag|payment|tarjeta/i.test(t)).map(t => abs(attr(t, 'src') || attr(t, 'data-src') || (attr(t, 'srcset').split(/\s/)[0]), base))])
      .filter(u => /^https?:/.test(u) && !/\.svg(\?|$)|data:|\.gif(\?|$)/i.test(u)).slice(0, 16);

    const c = colores(css, meta(html, 'theme-color'));
    const f = fuentes(html, css);
    const text = strip(html).slice(0, 6000);
    const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map(m => strip(m[1])).filter(x => x && x.length < 140).slice(0, 12);
    const hrefs = [...html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)].map(m => ent(m[1]));
    const contacto = {
      tel: uniq(hrefs.filter(h => /^tel:/i.test(h)).map(h => decodeURIComponent(h.slice(4)).trim()))[0] || '',
      whatsapp: uniq(hrefs.map(h => (h.match(/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)\+?(\d{8,15})/i) || [])[1]))[0] || '',
      email: uniq(hrefs.filter(h => /^mailto:/i.test(h)).map(h => h.slice(7).split('?')[0]))[0] || '',
      instagram: uniq(hrefs.filter(h => /instagram\.com\/[^/?]+/i.test(h) && !/\/p\/|share/i.test(h)).map(h => h.split('?')[0].replace(/\/$/, '')))[0] || '',
      facebook: uniq(hrefs.filter(h => /facebook\.com\/[^/?]+/i.test(h) && !/sharer|plugins|share/i.test(h)).map(h => h.split('?')[0].replace(/\/$/, '')))[0] || ''
    };
    const todo = (title + ' ' + tagline + ' ' + headings.join(' ') + ' ' + text).slice(0, 8000);
    const r = RUBROS.map(([k, l, re]) => ({ k, l, n: (todo.match(new RegExp(re.source, 'gi')) || []).length })).sort((a, b) => b.n - a.n)[0];
    const rubroKey = r && r.n ? r.k : 'comercio', rubro = r && r.n ? r.l : 'Comercio';
    const ciudad = CIUDADES.find(x => new RegExp(x.replace(/ /g, '\\s+'), 'i').test(todo)) || '';
    const cuenta = new Map();
    for (const w of todo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-zñ]{5,}/g) || []) if (!STOP.has(w)) cuenta.set(w, (cuenta.get(w) || 0) + 1);
    const palabras = [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
    const ficha = {
      ok: true, url: soloTexto ? '' : base, name, tagline, logos, images, colors: c.colors, fondo: c.fondo, texto: c.texto,
      fonts: f.fonts, heading: f.heading, body: f.body, headings, text: text.slice(0, 2500), contacto,
      rubro, rubroKey, ciudad, tono: tono(todo), publico: { principal: PUBLICO[rubroKey] || PUBLICO.comercio, edad: '', intereses: [], dolores: [] },
      palabras, productos: productos(html), propuesta: tagline, ai: false
    };
    if (body.ai && clean(process.env.OPENAI_API_KEY)) {
      try {
        const a = await aiJSON('Sos estratega de marketing para comercios de Argentina. Respondés solo JSON válido, en español rioplatense.',
          `Analizá este local a partir de su web y devolvé JSON con: {"rubro": "rubro corto", "rubroKey": uno de [${RUBROS.map(x => x[0]).join(',')}], "propuesta": "qué ofrece y por qué elegirlo, 1 frase", "tono": {"label": "Cercano|Profesional|Divertido|Premium|Experto", "descripcion": "cómo habla, 1 frase", "formality": 0-100, "energy": 0-100, "warmth": 0-100}, "publico": {"principal": "1 frase", "edad": "ej 25-45", "intereses": [3 a 5], "dolores": [3 a 5 problemas que el local les resuelve]}, "palabras": [8 palabras clave], "productos": [hasta 6 {"nombre","beneficio","precio"(si aparece)}], "ciudad": "si se sabe"}.
Nombre: ${name}
Descripción: ${tagline}
Títulos: ${headings.join(' | ')}
Texto: ${text.slice(0, 3500)}`, { maxTokens: 1200 });
        Object.assign(ficha, {
          rubro: a.rubro || ficha.rubro, rubroKey: RUBROS.some(x => x[0] === a.rubroKey) ? a.rubroKey : ficha.rubroKey, propuesta: a.propuesta || ficha.propuesta,
          tono: a.tono && a.tono.label ? a.tono : ficha.tono, publico: a.publico && a.publico.principal ? a.publico : ficha.publico,
          palabras: Array.isArray(a.palabras) && a.palabras.length ? a.palabras : ficha.palabras,
          productos: Array.isArray(a.productos) && a.productos.length ? a.productos : ficha.productos, ciudad: a.ciudad || ficha.ciudad, ai: true
        });
      } catch (e) { ficha.aiError = e.message; }
    }
    return res.json(ficha);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
};
module.exports.RUBROS = RUBROS.map(([k, l]) => ({ k, l }));
