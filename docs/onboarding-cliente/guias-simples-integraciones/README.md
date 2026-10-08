# `guias-simples-integraciones/` — Explicación sencilla de cada integración

8 páginas HTML autocontenidas, una por integración, más un índice (`INDICE_INTEGRACIONES.html`,
[abrir](https://claude.ai/artifact/QB31PYdovFo4qvL8MsZURm)) que agrupa las 8 y enlaza a cada una.
Pensadas para que cualquier dueño de negocio (no técnico) entienda en un minuto qué es, para qué le
sirve y qué tiene que hacer. Mismo tono que el ejemplo de referencia del equipo comercial ("Carlos
quiere comprar una silla"): una situación breve con un cliente ficticio, lenguaje simple, sin jerga
sin explicar.

**v2 (2026-10-07):** cada guía ganó un diagrama de flujo (cómo viaja el dato real), enlaces reales
y clickeables en vez de solo texto (Business Settings, Ads Manager, Events Manager, Google Cloud
Console, Azure Portal, las guías oficiales de Chatwoot/Meta/TikTok, y deep-links a
`leads.simpliaconsulting.com/integraciones` cuando aplica), y una sección "Dudas comunes" con 2-3
preguntas reales sacadas de los documentos técnicos (Future_1/Future_2/Guía Chatwoot Cloud). Esto
fue a propósito para llenar el espacio en blanco que tenía la v1 con contenido útil, no con relleno
visual.

**v3 (2026-10-07):** se agregaron capturas de pantalla **reales** (`assets/*.png`, 7 en total) y
animaciones de entrada suaves (respetan `prefers-reduced-motion`). No hay herramienta de generación
de imágenes disponible en este entorno, así que **ninguna imagen es inventada**:

- `meta-ad-accounts.png` y `meta-system-users.png` — extraídas de las 16 capturas reales incluidas en
  `Future_1_Meta_Campaigns_Insights_Guia.docx` (Business Settings → Ad Accounts / System Users).
- `meta-capi-datasets.png` y `meta-capi-overview-emq.png` — extraídas de las 18 capturas reales de
  `Future_2_Meta_CAPI_Email_Events_Guia.docx` (Events Manager, el mismo 5.0/10 de Event Match Quality
  que se explica en la guía).
- `gmail-api.png` y `calendar-api.png` — capturas tomadas en vivo de las páginas **públicas** (sin
  login) de Gmail API y Google Calendar API en Google Cloud Console.
- `azure-signin.png` — captura tomada en vivo de la pantalla real de inicio de sesión de Microsoft
  para Azure Portal (lo único visible sin credenciales).
- Las capturas de `Future_1`/`Future_2` **no se usaron** en las guías de WhatsApp/Facebook/Instagram
  más allá de `meta-ad-accounts.png` (el portafolio comercial, que sí aplica a los tres) — las
  capturas de `Guia_Chatwoot_Cloud_Integraciones_RedesSociales_General.docx` muestran la consola de
  Chatwoot, que el cliente **nunca ve** (el producto no expone Chatwoot al negocio), así que
  incluirlas habría sido engañoso.
- TikTok se quedó sin captura: ninguna fuente disponible correspondía genuinamente a esa pantalla.

**v4 (2026-10-07):** dos cambios, el visual y uno de contenido real.

- **Paleta y marca reales.** Las 8 guías usaban un acento de color distinto por tema (inventado
  para esta serie, no parte de la identidad del producto). Se retiró por completo: ahora todo
  ícono de acento usa `color-mix(in srgb, var(--navy) …)` o `var(--violet-ink)` — los dos únicos
  colores de Brand V2, nunca una tonalidad propia por guía. Cada página gana una barra superior
  con degradado navy → violeta (con una animación `shimmer` lenta, respeta
  `prefers-reduced-motion`) y el **wordmark real de SimpliaLeads**
  (`public/brand/simplialeads-email-wordmark.png`, el mismo PNG de marca que usan los correos
  transaccionales) embebido como `data:` URI en el encabezado — nunca un logo genérico ni
  inventado. El ícono de cada hero pasa de un color de acento propio a un tratamiento navy con
  halo sutil (`box-shadow`), para que la jerarquía de color sea siempre la misma: navy para la
  identidad, violeta para el acento/CTA.
- **Corrección real de contenido**: `GUIA_FACEBOOK.html`, `GUIA_INSTAGRAM.html` y
  `GUIA_TIKTOK.html` describían el modelo viejo — "lo conecta el equipo de Simplia, pide un
  ticket de soporte, coordina una llamada de 10 minutos". Ese modelo se retiró del producto el
  2026-10-07 (`docs/integraciones/CANALES_DE_CHATWOOT.md` v3.0): los seis canales son
  **autoservicio** desde esa fecha — Facebook/Instagram/TikTok (y WhatsApp como alternativa a su
  formulario) se conectan con un enlace directo a la pantalla real de Chatwoot
  (`prepare_channel_oauth_handoff`/`claim_channel_oauth_handoff`), sin que Simplia intervenga. Las
  tres guías se reescribieron (flujo, checklist, pasos y FAQ) para describir ese mecanismo real;
  `GUIA_WHATSAPP.html` ganó una pregunta de FAQ nueva sobre la alternativa de Embedded Signup; el
  índice (`INDICE_INTEGRACIONES.html`) cambió sus tres etiquetas "Asistido" a "Autoservicio" y
  actualizó las descripciones de tarjeta. Esta corrección existía desde antes solo como una
  afirmación en `CANALES_DE_CHATWOOT.md` ("ya no describen un ticket de soporte") — esta versión
  es la que la hace cierta.
- No hay herramienta de generación de imágenes disponible en este entorno (se confirmó de nuevo
  en esta sesión) — ningún ícono ni imagen nueva es generada por IA; la única imagen nueva es el
  logo real ya existente en el repo.

**v5 (2026-10-08):** cambio de formato — de página con scroll a **deck de diapositivas** (clic/swipe/flechas, sin scroll de página), más dos hallazgos reales resueltos en el camino.

- **Motor de slides compartido**, inyectado en los 9 archivos: cada sección antes apilada en una
  página larga pasa a ser una diapositiva a pantalla completa (`position:fixed`, solo una visible
  a la vez). Navegación por flechas de teclado (← →, Espacio, Home/End), swipe táctil, flechas en
  pantalla, puntos clicables abajo y una barra de progreso navy→violeta arriba. Transición
  cross-fade + desplazamiento leve ("tlan"), reducida a solo fade con `prefers-reduced-motion`.
  Cada guía mantiene su contenido y textos **exactamente iguales** a la v4 — solo cambia el
  continente (de scroll a diapositivas) y la escala tipográfica (más grande, pensada para leerse
  a pantalla completa en vez de en una columna angosta).
- **Portada de cada guía reconstruida alrededor de una captura real** (no solo texto): se agregó
  la imagen ya usada más adelante en "Capturas reales" también en la portada, a modo de vista
  previa — esto resolvió un problema real encontrado en QA visual (ver abajo) y cumple el pedido
  explícito de construir cada diapositiva alrededor de una foto real.
- **2 capturas nuevas, reales**, capturadas en vivo igual que `azure-signin.png`/`gmail-api.png`
  en v3 (pantallas públicas, sin iniciar sesión): `facebook-login.png` (pantalla real de login de
  Facebook, usada en las portadas de Facebook e Instagram, ya que el OAuth de Instagram pasa por
  Facebook) y `tiktok-login.png` (pantalla real de login de TikTok for Business) — cierra el único
  hueco de captura que quedaba desde v3 (TikTok no tenía ninguna).
- **Bug real encontrado y corregido en el camino**: `INDICE_INTEGRACIONES.html` (el padre) seguía
  usando los 8 colores de acento inventados por guía en los íconos de sus tarjetas
  (`style="background:#FBF0DA;color:#B9790D"` y 7 más), nunca actualizados cuando v4 unificó los
  8 hijos a navy/violeta reales — un descuido de la v4, no algo nuevo. Corregido al mismo
  tratamiento navy (`color-mix(in srgb, var(--navy) …)`) que ya usan los hijos.
- **QA visual real encontró y corrigió 3 rondas de "espacio en blanco"**, documentadas aquí porque
  cada una enseña algo real sobre diseñar para una diapositiva de pantalla completa en vez de una
  página con scroll: (1) tipografía pensada para una columna angosta se ve diminuta a pantalla
  completa — se subió la escala de fuentes/íconos específicamente dentro de `.slide`; (2) centrar
  verticalmente un bloque corto dentro de un viewport alto deja espacio vacío **arriba y abajo**
  por igual, lo que se lee como error, no como diseño — se ancló el contenido a una "zona de
  título" consistente cerca del borde superior (`align-items:flex-start` + padding fijo), igual
  que cualquier deck real; (3) incluso con eso, la portada seguía con una banda vacía debajo de
  los pills — resuelta agregando la captura real descrita arriba. Las diapositivas con muy poco
  contenido propio (ej. "Beneficios" con solo 2-3 frases) conservan algo de espacio — es una
  diapositiva "liviana" legítima de un deck real, no un defecto; no se infló con relleno falso.
- **Investigación de generación de imágenes con IA (pedido explícito del usuario)**: no existe
  ningún MCP/plugin/skill de este tipo instalado ni instalable desde esta conversación — se buscó
  exhaustivamente (`ToolSearch`: dall-e, stable diffusion, nano banana, gemini/imagen, flux,
  stability, replicate, midjourney, huggingface, etc.) sin resultado, y `ListAgents` no muestra
  ningún agente con esa capacidad. La única vía real es llamar directamente, por HTTP, a una API
  de pago con una key del usuario. El usuario proveyó 5 keys reales (OpenRouter, Google AI Studio,
  Groq, HuggingFace, una sin identificar) — las 5 se probaron en vivo (no se asumió nada): las 4
  identificadas son keys válidas y reales, pero **ninguna tiene saldo/cuota para generar
  imágenes hoy** (Google AI Studio: cuota 0 en el tier gratuito para modelos de imagen; OpenRouter:
  balance \$0, exige ≥\$1 para salida de imagen/video; HuggingFace: sin créditos de Inference
  Providers prepagados). Groq nunca podría generar imágenes de todos modos — su catálogo completo
  es texto/audio, sin un solo modelo de imagen. La quinta key ("B.AI") no se pudo identificar con
  certeza (se descartaron OpenAI y DeepSeek con llamadas gratuitas de verificación) y no se
  insistió adivinando más proveedores al azar. Conclusión de esta sesión: **sigue sin generarse
  ninguna imagen por IA** — las 2 capturas nuevas de v5 son reales, de la misma forma que todas
  las anteriores. Nota de seguridad aparte (no es un tema de este README, pero queda registrado
  aquí porque salió de esta tarea): esas 5 keys quedaron expuestas en texto plano en el historial
  de la conversación — se recomendó al usuario rotarlas/regenerarlas.

**v6 (2026-10-08):** generación real de imágenes con IA (OpenAI `gpt-image-1`, calidad media) + segunda ronda de UI/UX pedida explícitamente tras ver v5 en vivo.

- **25 ilustraciones reales generadas** (más la de WhatsApp ya validada como prueba en el chat, 26 en total), estilo plano/vectorial, paleta estrictamente navy/violeta de Brand V2, sin texto ni marcas de agua — una por cada slide que antes quedaba solo con texto (flujo/historia, beneficios, requisitos, pasos, preguntas frecuentes, cierre) en las 8 guías + el padre. Varias ilustraciones genéricas (requisitos, pasos, FAQ, cierre) se **reutilizan a propósito** entre guías similares — mismo criterio de diseño que reutilizar un ícono en un design system, no relleno perezoso; las ilustraciones de "Cómo funciona" sí son únicas por guía porque ilustran la escena/personaje real de esa historia (Ana con Meta Ads, Carlos con Meta CAPI/Gmail/WhatsApp, etc.). Costo real: **25 imágenes × \$0.042 (medium, 1024×1024) ≈ \$1.05**, confirmado con el campo `usage` real de la respuesta de la API, no estimado. La API key de OpenAI se usó una sola vez para esta corrida y se borró del disco inmediatamente después, como se pidió explícitamente.
- **Layout reorganizado en dos columnas** en cada slide que tiene imagen: contenido existente a un lado, la ilustración al otro (`'.slide-split'`, con el orden invertido en mobile para que la imagen no empuje el texto hacia abajo). Esto es lo que de verdad llenó el espacio vacío que quedaba en v5 — no relleno decorativo suelto, sino la imagen ocupando la mitad de la pantalla que antes no tenía nada.
- **Tema forzado a claro siempre**: se quitó el bloque `@media (prefers-color-scheme: dark)` de los 9 archivos — ya no cambia a oscuro solo porque el sistema operativo del lector esté en modo oscuro (lo que generó la queja real: "me lo estás poniendo en fondo oscuro"). El toggle explícito de tema del visor de Artifacts (`data-theme="dark"`) se deja intacto por si alguien lo activa a propósito.
- **Logo persistente y más grande**: se sacó de dentro de la diapositiva 1 y pasó a la barra de chrome fija (`'.deck-logo'`, esquina superior izquierda, altura 34px vs. 23-24px antes) — visible en **todas** las diapositivas, no solo la portada.
- **Columna de contenido mucho más ancha**: `max-width` subió de 760-900px a 1100-1180px con `width:92%`, cerrando los márgenes laterales grandes que se reportaron.
- **Bug real encontrado y corregido construyendo el wiring de imágenes**: el primer intento de ubicar el cierre de cada diapositiva con `indexOf('</section>')` encontraba el `</section>` de un `<section class="block">` *anidado* dentro de la diapositiva (heredado de la v4), no el de la diapositiva misma — reventaba limpio en la última diapositiva de cada guía (sin bloque siguiente que delimitara el error), lo cual en realidad salvó al script de escribir contenido mal recortado en las diapositivas anteriores sin que nadie lo notara. Corregido acotando la búsqueda primero al inicio de la *siguiente* diapositiva (o al cierre del deck si es la última) antes de buscar la cola de cierre — nunca de nuevo un `indexOf` sin acotar dentro de HTML con secciones anidadas.

**v7 (2026-10-08):** bug crítico real en producción — las imágenes nunca se subieron — más un segundo ajuste de espacio en blanco.

- **Bug crítico encontrado por el usuario viendo la página publicada real (no una captura local)**: las 26 ilustraciones de IA y las 9 capturas reales existían en disco y el HTML las referenciaba correctamente (`<img src="assets/xxx.png">`), pero **ninguna de las publicaciones de v5/v6 subió esos archivos al artifact publicado** — cada llamada a `Artifact: publish` de toda la sesión pasó únicamente `file_path`, nunca el parámetro `files` que la herramienta exige para adjuntar los assets referenciados. El QA de v5/v6 nunca lo detectó porque se hizo abriendo el HTML en local (`file://`), donde las imágenes cargan directo desde disco sin importar qué se haya "publicado"; solo se hizo visible al abrir la URL real de `claude.ai/artifact/...` en el navegador, donde cada imagen salía como el recuadro roto típico de una imagen no encontrada. Corregido republicando los 9 archivos con `file_path` + `root` (la carpeta `guias-simples-integraciones`, como **ruta absoluta** — pasarlo como ruta relativa concatenó mal y falló con "root no encontrado") + `files` (la lista exacta de cada `assets/*.png` que ese archivo referencia). Verificado leyendo de vuelta, con `Artifact: read`, un archivo de imagen directo desde dos artifacts ya republicados — el contenido real (1.2-1.4 MB, PNG) se recupera correctamente. Una vez subidas, republicaciones posteriores (solo HTML, sin `files`) las conservan automáticamente — no hace falta reenviarlas en cada cambio de texto/CSS.
- **Segunda ronda de "espacio en blanco", esta vez en diapositivas cortas de tarjetas**: la corrección de v5 (`align-items:flex-start`, anclar todo arriba) resolvía el caso de contenido que no cabía, pero dejaba una banda vacía grande **debajo** de cualquier diapositiva más corta que el viewport — visible sobre todo en las 3 diapositivas de tarjetas del índice padre (Meta, Correo, Canales), que el usuario señaló explícitamente viendo la página real a 100% de zoom. Reemplazado por `margin:auto 0` en `.slide-inner` (centrado vertical por auto-margins de flexbox): cuando el contenido es más corto que la pantalla se centra con espacio simétrico arriba/abajo (se lee como diseño, no como error); cuando el contenido es más alto que la pantalla, el auto-margin resuelve a `0` automáticamente (la regla CSS estándar: un margen `auto` solo puede repartir espacio *positivo* sobre-presente) y el comportamiento cae exactamente al anclado-arriba-con-scroll de v5 — verificado en vivo que la diapositiva de cierre del índice (4 tarjetas + imagen, contenido más alto que el viewport) sigue arrancando arriba con scroll, sin regresión. Además, en el índice padre se agrandaron tarjetas/íconos/texto del bloque "tarjetas" (`.slide .card`, `.card-icon`, `.card-title`, `.card-desc`, `.grid`, `.group`) para que las 3 diapositivas más cortas del deck llenen más espacio por sí mismas, no solo por el centrado.
- QA visual repetido tras ambos fixes en 4 archivos representativos (`INDICE_INTEGRACIONES.html` las 4 diapositivas, `GUIA_TIKTOK.html` y `GUIA_META_ADS.html` una muestra cada una) vía `chrome-devtools` en local, más una verificación de contenido real (no solo "publish devolvió éxito") de 2 imágenes ya republicadas, leyéndolas de vuelta del artifact en vivo.

Estas **no reemplazan** la documentación operativa existente — la resumen para
el cliente. La fuente de verdad técnica sigue siendo:

- `docs/integraciones/META_ADS_Y_CAPI.md` (Meta Ads Insights y Meta CAPI)
- `docs/integraciones/CORREO_Y_CALENDARIO_MICROSOFT365.md` (Gmail/Outlook)
- `docs/integraciones/CANALES_DE_CHATWOOT.md` (WhatsApp/Facebook/Instagram/TikTok)
- `docs/onboarding-cliente/KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md` §11 (el kit que ya recibe el cliente)

| Guía | Integración | Obligatoria/Opcional | Conecta | Video dentro del producto | Artifact publicado |
|---|---|---|---|---|---|
| `GUIA_META_ADS.html` | Meta Ads Insights | Opcional | El negocio | [Ver](https://www.loom.com/share/6f4e3e48acad444b86f8cb24f644701b) | [Abrir](https://claude.ai/artifact/LjJoPWeaby61eeaUTXJhWL) |
| `GUIA_META_CAPI.html` | Meta CAPI | Opcional | El negocio | [Ver](https://www.loom.com/share/84096970899c429e84343a47f8c67c7a) | [Abrir](https://claude.ai/artifact/Trxa5xGvjYQ6xybhfUuBah) |
| `GUIA_GMAIL.html` | Google Calendar y Gmail | Obligatoria (o Outlook) | El negocio | [Ver](https://www.loom.com/share/55209fcdd3624b5ebe2bd6494ae81747) | [Abrir](https://claude.ai/artifact/3daQhjarxFid7jVBPN6qFV) |
| `GUIA_OUTLOOK.html` | Microsoft 365 Outlook | Obligatoria (o Gmail) | El negocio | [Ver](https://www.loom.com/share/ca4d5fcf042c40f8bac497715a183942) | [Abrir](https://claude.ai/artifact/Vntet1iPDiqLVkpNHk6kPZ) |
| `GUIA_WHATSAPP.html` | Canal WhatsApp | — | El negocio (autoservicio, formulario) | Sin video todavía | [Abrir](https://claude.ai/artifact/FqyZAoGan4PE5RZgDqKZ6x) |
| `GUIA_FACEBOOK.html` | Canal Facebook | — | El negocio (autoservicio, enlace a Chatwoot) | Sin video todavía | [Abrir](https://claude.ai/artifact/2RZZBARug6LA1LBn78p7et) |
| `GUIA_INSTAGRAM.html` | Canal Instagram | — | El negocio (autoservicio, enlace a Chatwoot) | Sin video todavía | [Abrir](https://claude.ai/artifact/Usn43NLbmbN8mdJza6PPq7) |
| `GUIA_TIKTOK.html` | Canal TikTok | — | El negocio (autoservicio, enlace a Chatwoot) | Sin video todavía | [Abrir](https://claude.ai/artifact/VpBsRq4TBvVLEy8pHzBfWZ) |

Los enlaces de Artifact son privados (solo accesibles para quien los publicó, o con quien se compartan desde el menú "Share" de cada página). Si se vuelve a ejecutar `Artifact: publish` sobre el mismo archivo, el enlace se mantiene y la página se actualiza a la versión nueva.

## Por qué WhatsApp/Facebook/Instagram/TikTok son 4 archivos separados y no uno con secciones

Los seis canales de Chatwoot son autoservicio desde 2026-10-07
(`docs/integraciones/CANALES_DE_CHATWOOT.md` v3.0, §1) — ya no hay una mitad
"asistida por ticket" como antes — pero el **mecanismo de conexión** sigue
siendo distinto: WhatsApp se conecta pegando 4 datos en un formulario (API
directa, validada en el momento); Facebook/Instagram/TikTok se conectan con un
enlace que abre la pantalla real de Chatwoot, porque la API de Chatwoot no
tiene una ruta de creación directa para esos tres (`CANALES_DE_CHATWOOT.md`
§2 — límite real de Chatwoot, verificado contra su código fuente, no una
limitación de SimpliaLeads). Mezclar los cuatro en una sola guía habría
difuminado esa diferencia de mecanismo, que es justo lo que el cliente
necesita entender primero: el camino que sigue en la pantalla depende de cuál
canal eligió.

## Por qué no hay video para los 4 canales sociales

Los 4 videos que sí existen (Google, Microsoft, Meta Ads, Meta CAPI) son los
mismos que ya están embebidos dentro del producto, en el paso "Activación" /
`/integraciones` — se reutilizan, no se graban nuevos (mismo criterio que
`docs/onboarding-cliente/README.md` ya documenta para el Kit de datos
previos). No existe hoy un video equivalente para los canales sociales dentro
del producto, así que estas 4 guías no enlazan ninguno en vez de enlazar uno
no verificado.

## Diseño

Desde v5, cada archivo es un **deck de diapositivas** (clic/swipe/flechas, sin scroll de página)
en vez de una página larga — ver el changelog de v5 arriba para el motor compartido y las 3 rondas
de ajuste de espacio en blanco. Dentro de cada diapositiva, la paleta real de Brand V2
(`docs/brand/BRAND_UI_V2.md`: navy `#071D4F`, violeta `#773AFB`, fondo
`#F5F5F8`) — desde v4, **sin ningún acento de color inventado por guía**: todo
ícono de acento resuelve a navy o violeta vía `color-mix()`/`var(--violet-ink)`,
los dos colores reales del producto. El encabezado lleva el wordmark real de
SimpliaLeads (embebido como `data:` URI, el mismo PNG que usan los correos
transaccionales) y una barra superior con degradado navy → violeta animado
(`prefers-reduced-motion` respetado en todas las animaciones: la barra, el
`stagger` de entrada de cada bloque y el pulso del botón de video). Soporta
tema claro/oscuro del sistema. No intenta replicar el estilo ilustrado "a
crayola" del ejemplo de referencia (son ilustraciones encargadas a mano/IA
generativa de imagen, y sigue sin existir una herramienta de generación de
imágenes en este entorno — confirmado de nuevo en v4) — en su lugar usa
iconos SVG simples y color real de marca para lograr la misma sensación de
simplicidad.

## Mantenimiento

- Si cambia un video dentro del producto, actualizar el enlace aquí también
  (mismo riesgo de desincronización que ya advierte
  `docs/onboarding-cliente/README.md` para el Kit).
- Si cambian los campos/pasos reales de una integración (por ejemplo, el flujo
  de `/integraciones` cambia de nombre o de orden), actualizar la guía
  correspondiente — son resúmenes, así que envejecen si el producto cambia y
  nadie las toca.
- Cada archivo es autocontenido (CSS embebido, sin dependencias entre ellos),
  así que se pueden editar y publicar de forma independiente.
