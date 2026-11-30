// Ideas de campaña con IA para un local (Prueba para locales 2). Solo funciona si hay OPENAI_API_KEY;
// sin clave, el estudio usa sus plantillas gratis.
//   POST { action: 'campanas', ficha, objetivo, n, extra }  → { concepts: [...] }
const { cors, authorized, readBody, aiJSON, clean } = require('./_lib');

const SISTEMA = `Sos un community manager argentino que escribe para comercios chicos. Escribís en español rioplatense (voseo), con frases cortas, concretas y naturales, como las diría el dueño del local. Nada de frases de IA ("llevá tu negocio al siguiente nivel", "descubrí", "experiencia única", "no te lo pierdas"). Sin inventar precios, premios ni datos que no estén en la ficha. Respondés solo JSON válido.`;

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!authorized(req)) return res.status(401).json({ error: 'Clave del estudio incorrecta.' });
  const b = await readBody(req);
  try {
    if (!clean(process.env.OPENAI_API_KEY)) return res.status(400).json({ error: 'Sin OPENAI_API_KEY: uso las plantillas gratis.', code: 'noai' });
    if (b.action !== 'campanas') return res.status(400).json({ error: 'Acción desconocida' });
    const f = b.ficha || {}, n = Math.max(1, Math.min(8, +b.n || 5));
    const ficha = {
      nombre: f.name, rubro: f.rubro, ciudad: f.ciudad, propuesta: f.propuesta || f.tagline, tono: f.tono, publico: f.publico,
      productos: (f.productos || []).slice(0, 8), palabras: (f.palabras || []).slice(0, 10), contacto: f.contacto && { whatsapp: f.contacto.whatsapp, tel: f.contacto.tel }
    };
    const j = await aiJSON(SISTEMA, `FICHA DEL LOCAL: ${JSON.stringify(ficha)}
OBJETIVO DE LA CAMPAÑA: ${String(b.objetivo || 'vender más').slice(0, 200)}
${b.extra ? 'PEDIDO EXTRA: ' + String(b.extra).slice(0, 400) : ''}

Armá ${n} ideas de publicación distintas entre sí. Devolvé {"concepts":[...]} donde cada una es:
{"titulo": "nombre interno de la idea (3-5 palabras)",
 "idea": "qué se muestra y por qué funciona (1 frase)",
 "layout": "foto" | "titular" | "oferta" | "cita" | "lista",
 "etiqueta": "kicker de 1-3 palabras en mayúsculas (ej: NUEVO, PROMO, DOMINGOS)",
 "titular": "texto grande de la imagen, máximo 6 palabras",
 "bajada": "texto chico de la imagen, máximo 12 palabras",
 "items": ["3 ítems cortos, solo si layout es lista"],
 "oferta": "solo si layout es oferta y la ficha lo permite (ej: 2x1, 15% OFF); si no, vacío",
 "cta": "llamado a la acción de 2-4 palabras",
 "ig": "texto del posteo de Instagram: gancho en la primera línea, 2-4 líneas, 1-3 emojis, sin hashtags",
 "hashtags": ["4-5 hashtags útiles, incluí la ciudad si se sabe"],
 "fb": "texto para Facebook, más conversacional, puede invitar a comentar",
 "wa": "texto para el Estado de WhatsApp, 1-2 líneas, sin hashtags",
 "historia": {"titular": "máx 5 palabras", "bajada": "máx 10 palabras"}}
Variá los layouts. Usá el tono de la ficha.`, { maxTokens: 3500 });
    const concepts = (Array.isArray(j.concepts) ? j.concepts : []).slice(0, n);
    if (!concepts.length) throw new Error('La IA no devolvió ideas. Probá de nuevo.');
    return res.json({ concepts, ai: true });
  } catch (e) {
    return res.status(400).json({ error: e.message, code: e.code || undefined });
  }
};
