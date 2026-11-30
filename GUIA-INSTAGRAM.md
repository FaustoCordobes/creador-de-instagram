# Conectar tu Instagram (una sola vez, ~25 minutos)

Esto habilita:
- **🚀 Subir directo a IG**: publica carrusel, post, historia y reel en **tu** cuenta.
- **Leer un local desde su link de Instagram**: logo, bio, web y últimas fotos (solo cuentas de empresa o creador).

Se usa la API oficial de Meta. Tu app de Meta queda en **modo desarrollo**: como sos el administrador, funciona con tu cuenta sin pasar por revisión de Meta.

> Los menús de Meta cambian seguido. Si un nombre no coincide exacto, buscá el más parecido o mandá captura.

**Antes de empezar:** tu Instagram tiene que ser **profesional** (empresa o creador). Si no lo es: Instagram → Configuración → *Tipo de cuenta y herramientas* → *Cambiar a cuenta profesional*.

---

## 1. Crear una Página de Facebook

1. Entrá a <https://www.facebook.com/pages/create>.
2. Nombre: **F-C Web Studio** · Categoría: *Diseñador de sitios web* (o similar) → **Crear página**. No hace falta completar nada más.

## 2. Vincular tu Instagram a la Página

Cualquiera de estos caminos:
- **Desde la Página de Facebook:** cambiá a la Página (tu foto arriba a la derecha → la Página) → Configuración → *Cuentas vinculadas* → **Instagram** → Conectar cuenta.
- **Desde Meta Business Suite** (<https://business.facebook.com>): Configuración → Cuentas de Instagram → Conectar.

Iniciá sesión con tu Instagram cuando lo pida y aceptá todo.

## 3. Crear la app de Meta

1. Entrá a <https://developers.facebook.com/apps> (con tu Facebook). Si es la primera vez, registrate como desarrollador (gratis).
2. **Crear app** → caso de uso: **Otro** → tipo: **Empresa** (Business). Nombre: *Estudio IG*.
3. En el panel de la app, agregá el producto **Instagram** y elegí **"API con inicio de sesión de Facebook"** (*API setup with Facebook login*).
4. Andá a **Configuración de la app → Básica** y copiá:
   - **Identificador de la app** → será `META_APP_ID`
   - **Clave secreta de la app** (tocá *Mostrar*) → será `META_APP_SECRET`

## 4. Preparar Vercel

1. En <https://vercel.com> → tu proyecto → **Storage → Create Database → Blob** → nombre `estudio-ig`, acceso **Public** → **Create** → conectalo al proyecto.
   (Agrega solo `BLOB_READ_WRITE_TOKEN`. Ahí se guardan un rato las imágenes para que Instagram las descargue; la app las borra después de publicar.)
2. **Settings → Environment Variables**, agregá:

| Variable | Valor |
|---|---|
| `STUDIO_PASSWORD` | una clave que elijas (la vas a escribir en la app) |
| `META_APP_ID` | el identificador del paso 3 |
| `META_APP_SECRET` | la clave secreta del paso 3 |

3. **Deployments → ⋯ → Redeploy**.

## 5. Generar el token

1. Abrí **Graph API Explorer**: <https://developers.facebook.com/tools/explorer>.
2. Arriba a la derecha, en *Meta App*, elegí **Estudio IG**.
3. En *User or Page* elegí **Get User Access Token**.
4. En *Permissions* agregá estos 7:
   - `pages_show_list`
   - `pages_read_engagement`
   - `pages_manage_posts` ← necesario para publicar también en tu Página de Facebook
   - `instagram_basic`
   - `instagram_content_publish`
   - `instagram_manage_insights` ← necesario para que "Un local" lea el Instagram de otros negocios
   - `business_management`
   - Si tu Página está dentro de un Business Manager, sumá también `ads_read`.
5. **Generate Access Token** → aceptá, y cuando pregunte elegí **tu Página** y **tu Instagram**.
6. Copiá el token largo que aparece (empieza con `EAA…`).

## 6. Convertirlo y terminar

1. Abrí tu app publicada → pestaña **🚀 Subir a IG** → escribí tu **Clave del estudio**.
2. A la derecha, en **Convertir mi token**, pegá el token y tocá **Convertir**.
3. Te muestra dos valores: copialos a Vercel como `IG_PAGE_TOKEN` e `IG_USER_ID`.
4. **Redeploy**. Listo: la pestaña muestra "Conectado como @tucuenta".

El token de Página que se genera **no vence**. Si algún día deja de andar (por ejemplo, si cambiás la contraseña de Facebook), repetí los pasos 5 y 6.

---

## 7. Si "Un local" muestra "(#10) Application does not have permission for this action"

Tu conexión se hizo sin el permiso `instagram_manage_insights`, que Meta pide para leer cuentas de otros negocios (business discovery). Publicar en tu cuenta sigue andando; solo hay que regenerar el token:

1. Si en Graph API Explorer no aparece `instagram_manage_insights`: en developers.facebook.com → tu app → **Casos de uso** → el de Instagram → **Personalizar** → **Agregar** `instagram_manage_insights` (y `ads_read` si está).
2. Repetí el **paso 5** con todos los permisos de la lista (incluido `instagram_manage_insights`).
3. Repetí el **paso 6**: Convertir → copiá el nuevo `IG_PAGE_TOKEN` y reemplazá el viejo en Vercel (`IG_USER_ID` queda igual).
4. **Redeploy**. En la pestaña 🚀 Subir a IG ya no tiene que aparecer el aviso de permiso faltante.

Ojo: solo se pueden leer cuentas **de empresa o creador**. Si el local tiene Instagram personal, cargá la bio y las fotos a mano.

## Cómo publicar

Pestaña **🚀 Subir a IG** → marcá **dónde** (Instagram, Facebook, WhatsApp) y **qué** (carrusel, post, historia, reel) → **Publicar ahora** → tocá de nuevo para confirmar. Al terminar te deja el link de cada publicación.

- **Facebook** usa la misma conexión que Instagram (tu Página). El carrusel sale como un post con varias fotos; el post, como foto; la historia y el reel, igual que en Instagram.
- **WhatsApp** no tiene forma oficial de publicar solo en Estados ni Canales, y las apps que lo hacen son las que hacen bloquear números. El estudio te deja el archivo y el texto listos: tocás **📲 Abrir WhatsApp**, elegís WhatsApp → *Mi estado* (o tu canal) y publicás vos.

## Para que no te bloqueen ni te tomen por robot

- Todo pasa por la **conexión oficial de Meta** (la de esta guía). Nunca uses apps que pidan tu contraseña de Instagram, ni "bots" de WhatsApp.
- Activá la **verificación en dos pasos** en Facebook, Instagram y WhatsApp, y usá siempre el mismo celular y la misma compu.
- Publicá **1 o 2 veces por día** como mucho. El estudio espera unos segundos entre una red y otra, te avisa si ya publicaste varias veces hoy y si repetís el mismo texto.
- No cambies el nombre de la Página, la contraseña y el celular de la cuenta el mismo día: de a un cambio por vez.
- **Número nuevo de WhatsApp Business**: completá el perfil (foto, horario, descripción), usalo unos días con charlas normales antes de difundir, y nunca mandes mensajes a gente que no te escribió primero.
- El botón **📥 Traer de Instagram** usa tu sesión: el estudio lo limita a 5 por día con 2 minutos entre uno y otro. Si Instagram te pide verificar, dejalo de usar unos días.

## Límites que ponen Instagram y Facebook

- Solo cuentas **profesionales**; hasta **50 publicaciones cada 24 horas** (un carrusel cuenta como una).
- Las historias se publican **sin stickers** (link, encuesta, ubicación).
- El reel sale sin música; si querés una canción de Instagram, subilo desde la app.
- Facebook: hasta **30 reels por día**; historias en video de 3 a 60 segundos.
- Se publica siempre en **tu** cuenta. Para la cuenta de un local, descargá los archivos y subilos desde su celu.

## Si algo falla

| Mensaje | Qué hacer |
|---|---|
| *Clave del estudio incorrecta* | Escribí la misma clave que `STUDIO_PASSWORD`. |
| *El token no ve ninguna Página* | En el paso 5 faltó `pages_show_list` o no elegiste la Página. |
| *no tiene un Instagram vinculado* | Repetí el paso 2. |
| *(#10)* o error de permisos | Generá el token de nuevo con **todos los permisos** del paso 5. |
| *falta el permiso para publicar (pages_manage_posts)* | Repetí los pasos 5 y 6 sumando `pages_manage_posts`. |
| *No pude cargar el módulo de subida* | Revisá tu conexión y que el Blob esté creado (paso 4). |
| *Instagram rechazó el archivo* | Probá de nuevo; si sigue, mandá captura del mensaje. |

## Prueba para locales 2 (ficha de marca, campañas, calendario y fotos IA)

Quinto botón arriba en el estudio. Por local:

1. **Ficha de marca**: pegá la web y/o el Instagram del local y tocá *Analizar*. Saca logo, colores, letras, fotos, productos, rubro, tono y público. Revisá y corregí.
2. **Campañas**: elegí el objetivo (o "Mezcla") y tocá *Armar 5 ideas*. Cada idea trae diseño de post y de historia y textos para Instagram, Facebook y WhatsApp. Sin `OPENAI_API_KEY` usa plantillas gratis por rubro; con la clave, escribe la IA.
3. **Calendario**: elegí cuántas publicaciones por semana, días y horarios, *Armar la semana* y aprobá cada una. Lo aprobado queda en una cola en tu servidor y sale solo a su hora (con 45 minutos mínimo entre publicaciones de la misma cuenta).
4. **Fotos con IA**: subís la foto del producto, elegís una escena y genera fotos de estudio (necesita `OPENAI_API_KEY`, se paga por foto).

**Publicar en la cuenta de un local (sin pedirle contraseñas):** el local te agrega a su Página de Facebook (Meta Business Suite → Configuración → Personas) y su Instagram tiene que ser profesional y estar vinculado a esa Página. Después, en *Calendario → Conectar cuentas de locales*, pegás un token de Graph API Explorer (como en el paso 5) y listo: el token de Página se guarda cifrado en tu almacén de Vercel.

**Reloj de la cola:** GitHub Actions lo llama cada 30 minutos (`.github/workflows/cola.yml`); además Vercel lo llama una vez por día y el estudio abierto lo llama cada 5 minutos.
