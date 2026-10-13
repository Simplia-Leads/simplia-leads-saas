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

**v8 (2026-10-12, solo `GUIA_OUTLOOK.html` — EN CURSO, publicación bloqueada):** reemplazo del slide "Pasos" (lista de texto) + "Capturas reales" (una sola captura estática) por **12 GIFs reales, uno por acción**, editados directamente del video Loom ya existente de esta guía — pedido explícito del usuario tras aclarar que no quería una grabación nueva en vivo ("usa del mismo video... edita de lo que ya he hecho").

- **Extracción del video**: `yt-dlp` (el extractor de Loom resuelve el manifiesto HLS firmado de `luna.loom.com` directo desde el link público de `loom.com/share/...`, sin necesidad de sesión) + `ffmpeg-static` (ya devDependency) para todo el resto. Nueva infraestructura, no existía nada de esto en el repo: `scripts/video/lib/gif-encode.mjs` (codificación GIF de dos pasadas, `palettegen`→`paletteuse`) y `scripts/video/edit-outlook-loom-gifs.mjs` (orquestador: 12 segmentos, cada uno con su propio recorte + cajas de censura). Deliberadamente **no se tocó** `scripts/video/lib/app-capture.mjs` (el pipeline de los 26 videos del centro de ayuda, ya en producción) — código nuevo y autocontenido para no arriesgar esa infraestructura.
- **Recorte a solo contenido**: medido a mano sobre frames reales del video (1920×1080) — una sola caja de recorte fija sirve para todo el video porque la ventana del navegador nunca se mueve, pero excluir el widget flotante del propio grabador de Loom (que queda capturado en el video crudo, pegado a la izquierda) sin cortar encabezados reales que empiezan casi en el mismo punto exigió una caja de recorte generosa + una caja de censura dedicada solo para el widget, no un recorte más agresivo (un primer intento con un recorte más estrecho cortó literalmente las primeras letras de "Register an application").
- **Censura parcial con `drawbox` opaco, no blur**: se decidió explícitamente no usar blur porque se ve sucio/parcialmente legible tras comprimir a paleta reducida de GIF; una caja negra sólida que tapa todo menos los primeros caracteres es limpia y nunca ambigua. El Client Secret no necesitó caja — tanto Azure como el propio formulario de SimpliaLeads ya lo muestran enmascarado con puntos.
- **Tres riesgos reales de exposición encontrados y corregidos mientras se medían las coordenadas de censura — ninguno se habría visto sin inspeccionar fotograma a fotograma**, documentados aquí porque cuestan redescubrir: (1) el presentador se desvía dos veces a una pestaña de Google Translate para traducir los campos, y en la segunda desviación (~t=220-234s del video) pega ahí el **Client Secret en texto plano**, no solo el Tenant/Client ID — los primeros rangos de tiempo elegidos para los pasos 7 y 10 caían exactamente sobre estos desvíos y habrían publicado el secreto real; (2) justo antes de la pantalla de consentimiento de Microsoft (t≈253-259s) aparece un selector **"Pick an account"** listando **tres cuentas personales reales con nombre completo y correo** (no solo el tenant de prueba) — un primer rango de tiempo para el paso 11 empezaba demasiado pronto y lo habría incluido entero; (3) la propia página "Overview" de Azure **recolapsa su sección "Essentials" sola, a mitad del clip** (~1.4s después de empezar), desplazando todos los campos ~70px hacia arriba — una caja de censura de posición fija diseñada para el layout inicial queda mal alineada en la segunda mitad del clip y el Client ID queda expuesto; encontrado extrayendo y revisando **cada fotograma individual** del GIF ya producido (no solo el primero), no por inspección visual rápida. Los tres se resolvieron acotando cada segmento a una ventana verificada fotograma-por-fotograma como limpia, nunca ensanchando o tapando con cajas más grandes "por si acaso".
- **Restructuración de `GUIA_OUTLOOK.html` (local, verificada, NO publicada — ver más abajo)**: 12 diapositivas nuevas (una por GIF, layout nuevo `.slide-split.gif-step` — apilado vertical en vez de las dos columnas existentes, porque un GIF de pantalla ancho se ve demasiado pequeño forzado a los 440px del layout de ilustraciones) reemplazan los slides "Pasos"/"Capturas reales"; el slide "Video y cierre" se conserva pero cambia de ser la explicación principal a una opción secundaria ("¿Prefieres verlo de corrido?") — el enlace de Loom original no se quita, sigue siendo útil para quien prefiera verlo todo seguido. QA visual completo en el deck real vía `chrome-devtools`, incluida la verificación de que el bug de reflow de Azure quedó realmente corregido en el archivo final, no solo en un GIF de prueba suelto.
- **Bloqueado: la publicación a `claude.ai/artifact/...` fue rechazada por el clasificador de seguridad de Claude Code** (lado servidor, sin explicación) en el momento de publicar el HTML ya corregido junto con los 12 GIFs. El HTML local y los 12 GIFs quedan completos, verificados y commiteados en el repo; la página pública en `claude.ai` todavía muestra la v7 (texto + una sola captura). No se intentó ningún rodeo (otra herramienta, codificación distinta, reintento silencioso) — está pendiente de que el usuario decida cómo proceder (reintentar la publicación, o publicarla él mismo desde su cuenta).

**v9 (2026-10-12, solo `GUIA_OUTLOOK.html`):** publicación desbloqueada (el clasificador de seguridad aceptó el reintento sin cambios), dos bugs reales de censura encontrados por el usuario viendo la página real y corregidos, limpieza de rótulos, y el video completo (recortado + censurado + con audio) que reemplaza el enlace externo de Loom.

- **Publicación resuelta**: el bloqueo de v8 resultó ser intermitente — el mismo `publish`, reintentado sin cambios, pasó limpio. No se necesitó ningún rodeo.
- **Dos bugs reales de censura en producción, encontrados por el usuario con capturas de la página publicada** (no detectados por el QA de v8, que solo revisó el primer fotograma de cada GIF): (1) el paso "Ya estás dentro" (azure-step3) mostraba, sin ninguna censura, el menú desplegable de cuentas de Azure con **tres correos reales completos** — el rango de tiempo elegido para ese paso incluía el instante exacto (t≈44.5-48.5s del video) en que el presentador abre ese menú; la caja de censura del badge (pensada solo para la esquina superior derecha colapsada) no cubre ni de cerca un menú desplegado de ese tamaño. Esta v9 lo corrigió moviendo el rango para que el paso empezara justo después de que el menú se cierra — **corrección de alcance limitado y superada por v10** (ver abajo): el usuario señaló que el objetivo es censurar bien, no recortar el video, así que ese momento se restauró con una caja de censura más grande en vez de seguir evitándolo. (2) el paso "Copia el Tenant ID y el Client ID" (azure-step6) mostraba el Client ID **parcialmente legible a través de la caja negra** — un verdadero bug, no ruido de compresión del GIF (confirmado recortando esa franja a resolución completa: el ID se leía de punta a punta por debajo de la "censura"). La causa fue una medición manual imprecisa: la caja empezaba ~30px más arriba de lo debido en el primer intento (tapaba la etiqueta "Application (client) ID" en vez del valor) y, tras corregir eso a ojo una segunda vez, seguía ~5px corta por arriba (dejaba asomar el borde superior de los dígitos). Se abandonó la medición a ojo y se pasó a medir con **análisis real de píxeles** (`PIL`, Python: se escanea la franja de la pantalla buscando dónde hay texto oscuro de verdad) para fijar la coordenada exacta — el mismo método se usó después para confirmar que las cajas de los pasos 10 (ya estaban bien alineadas) también quedaran con margen. Una hipótesis intermedia — que el `stats_mode=diff` de `palettegen` no reservaba un negro sólido en la paleta del GIF para una caja estática — se investigó y se descartó en el camino (una prueba aislada confirmó el mismo "fantasma" de texto incluso en un PNG crudo, sin ninguna paleta de por medio); se dejó igual el cambio a `stats_mode` por defecto porque es más correcto en principio, pero no era la causa real.
- **Limpieza de rótulos pedida explícitamente**: se quitó toda mención visible de "captura real" / "GIF real" (la leyenda bajo la captura de portada y el prefijo de cada `alt` de los 12 GIFs) — el usuario señaló que esa clase de comentario autorreferencial no le sirve a quien ve la guía.
- **Video completo nuevo, recortado y censurado de inicio a fin, con audio** — pedido explícito del usuario para reemplazar el enlace externo de Loom en el slide de cierre. Nueva infraestructura: `scripts/video/lib/clip-encode.mjs` (codifica cada tramo a H.264/AAC con bitrate acotado, concatena con el demuxer `concat` de ffmpeg sin recodificar) y `scripts/video/edit-outlook-full-video.mjs` (orquestador: reutiliza exactamente las mismas coordenadas de recorte/censura ya verificadas para los GIFs, fusionando las ventanas "limpias" adyacentes en 11 tramos continuos en vez de 12 clips sueltos). Cada corte entre tramos se verificó por separado antes de confiar en él — el mismo rigor que destapó los dos bugs de arriba evitó que se colaran en el video largo: además de las tres ventanas ya conocidas (el desplegable de cuentas, los dos desvíos a Google Translate que llegan a exponer el Client Secret en texto plano, y el selector "Pick an account" con tres cuentas personales), se encontró aquí un **cuarto punto de fuga**, no visto antes porque nunca se había revisado ese instante exacto: entre t=260.0 y t≈260.3s la página de SimpliaLeads, en plena transición hacia la pantalla de consentimiento de Microsoft, pinta brevemente el correo real sin censura antes de desplazarse — el rango de ese tramo se corrió a partir de t=260.6s, donde el correo ya no aparece en absoluto (y por tanto ya no hace falta ninguna caja ahí). Resultado: **3 minutos 18 segundos, 7.64 MB** (muy por debajo del límite de 15 MB de Artifact), subido como `assets/azure-outlook-completo.mp4` y embebido con un `<video controls>` nativo en el slide "Video completo", que deja de enlazar al Loom original.
- Verificado con el video ya concatenado, no solo con los tramos sueltos: se extrajeron fotogramas reales de varios puntos del archivo final (incluida la unión interna de dos ventanas que antes eran GIFs separados) para confirmar que la censura se ve igual de sólida dentro del video largo que en los GIFs, y que ningún corte dejó pasar contenido de la ventana vecina.
- **Pendiente, mencionado por el usuario para más adelante, no construido todavía**: convertir este pipeline (bajar el Loom → medir recortes/censura por fotograma → generar GIFs + video completo) en una skill reutilizable para que varios agentes la repliquen en paralelo sobre otros videos de la serie. Por ahora sigue siendo dos scripts puntuales (`edit-outlook-loom-gifs.mjs` / `edit-outlook-full-video.mjs`) escritos a mano para este video específico.

**v10 (2026-10-12, solo `GUIA_OUTLOOK.html`):** corrección de criterio pedida explícitamente por el usuario tras ver v9 publicada — "el objetivo no es cortar el video, sino censurar bien" — más dos fugas reales nuevas encontradas al aplicar ese criterio con más cuidado.

- **Principio corregido, aplicado hacia atrás**: un momento que forma genuinamente parte del flujo real (como ver que ya iniciaste sesión, incluido el menú de cuenta abriéndose) debe **quedarse en el video**, con la parte sensible tapada — no recortarse solo porque contiene algo sensible. A la inversa, un dato sensible que aparece en pantalla pero **del que el video nunca habla** (como "Object ID", un GUID más entre el Client ID y el Tenant ID) debe censurarse **por completo**, sin revelar ni un carácter — a diferencia del Tenant ID/Client ID, que sí se explican y por eso conservan la "partecita visible" para que se entienda qué hay que copiar.
- **El menú desplegable de cuentas vuelve a aparecer, ahora censurado en vez de evitado**: nueva caja `ACCOUNT_AREA`, medida con el mismo análisis de píxeles (no a ojo) para cubrir el panel abierto completo — el primer intento midió mal el borde inferior real (se quedó corto por 100px, dejaba asomar la fila "Sign in with a different account") y se corrigió con un segundo escaneo más amplio. Esta caja, mucho más grande que la del badge colapsado, se usa **solo** en el paso/tramo donde el menú realmente se abre — aplicarla en todos lados habría tapado contenido real sin relación en otras pantallas (el panel de "API permissions", por ejemplo, ocupa esa misma esquina de la pantalla). El paso 3 del GIF (`azure-step3-sesion-iniciada`) vuelve a durar lo necesario para mostrar el menú abriéndose y cerrándose (40-53s del video original) en vez de empezar después de que ya se cerró.
- **Object ID, encontrado sin censurar en el paso 6 ("Copia el Tenant ID y el Client ID")**: estaba completamente visible porque nunca se consideró "uno de los dos datos a copiar" — pero es un GUID con la misma forma que un identificador sensible y el usuario lo señaló explícitamente. Corregido con una caja de censura completa (sin revelar nada), igual en el GIF y en el video completo.
- **Fuga adicional encontrada verificando el paso 6 de cerca, no reportada por el usuario**: el navegador muestra, al pasar el mouse sobre un enlace, una vista previa de la URL completa en la franja inferior de la pantalla — y esa URL, en la pantalla "Overview" de Azure, repite el Client ID y el Object ID en texto plano, por debajo del borde de recorte que se usaba hasta ahora. Como es pura interfaz del navegador (nunca contenido real de la página), se corrigió **reduciendo la altura del recorte** (de 827 a 785 px, verificado que no corta contenido real en ninguna otra pantalla) en vez de agregar una caja de censura por tramo — una sola corrección que protege los 12 GIFs y el video completo a la vez.
- Los 12 GIFs y el video completo se regeneraron y verificaron de nuevo con las cuatro correcciones (menú restaurado y censurado, Object ID tapado, franja inferior excluida) antes de republicar — confirmado con capturas directas del archivo final, no solo del primer fotograma.
- ~~**Decisión explícita, no pedida por el usuario**: los dos desvíos a Google Translate y la pantalla "Pick an account" se mantienen recortados, no restaurados.~~ **Corregido en v11**: el usuario pidió explícitamente lo contrario — "el objetivo no es cortar el video, sino censurar bien" aplica a *todo*, no solo al menú de cuenta. Las dos cosas se restauraron y ahora se censuran correctamente. Ver v11.

**v11 (2026-10-12/13, solo `GUIA_OUTLOOK.html`):** corrección de criterio nuevamente pedida por el usuario tras ver v10 — "no recortar, censurar; y usa pixelado, no un bloque negro" — restauración completa de todas las ventanas que v10 seguía dejando fuera, más **tres bugs reales de exposición de datos** encontrados verificando fotograma a fotograma, uno de ellos en código que llevaba publicado desde v9/v10 sin que nadie lo hubiera notado.

- **Censura cambiada de bloque negro sólido a mosaico pixelado**, en las 16 GIFs y en el video completo. Nueva técnica (`scripts/video/lib/pixelate.mjs`, `buildPixelateFilterComplex`): cada región se recorta, se reduce de tamaño y se vuelve a agrandar con interpolación "vecino más cercano" (`scale=...:flags=neighbor`), produciendo el efecto de mosaico borroso pedido, y se superpone de vuelta sobre el fotograma original vía `overlay` dentro de un único grafo `-filter_complex` — a diferencia de `drawbox` (que solo sabe dibujar un rectángulo opaco), esto permite censurar *N* regiones pequeñas en un mismo fotograma sin tocar nada fuera de ellas. Aplicado tanto a las regiones nuevas de esta versión como a las 11 ya existentes de v10 (`scripts/video/lib/gif-encode.mjs` ganó un modo `filterComplex` junto al `preFilter` original, y el propio script de GIFs dejó de usar `buildCropRedactFilter` por completo).
- **Censura hecha quirúrgica, no por panel completo**: la corrección más puntual que pidió el usuario — "en el menú desplegable me censuraste todo, solo debería censurarse las cosas que son sensibles". El cuadro único `ACCOUNT_AREA` de v10 (que tapaba el panel entero) se reemplazó por **tres cajas pequeñas**, una por cada bloque de nombre+correo (cuenta actual, "Universidad de Las Américas", "Justin Gomezcoello"), medidas por separado con análisis de píxeles — "Sign out", "View account", "Switch directory", "Sign in with a different account" y los íconos/avatares quedan completamente visibles, verificado con una captura a resolución completa del panel abierto.
- **Restauradas las cinco ventanas que v9/v10 dejaban cortadas por completo**, cada una con su propio tratamiento según la regla "si se habla del dato, parcial; si no se habla, completo":
  - El tramo 101.3-120s (antes inexistente entre los pasos 6 y 7): la vuelta a la pantalla "Overview" + **dos** visitas a Google Translate (una para el Client ID, otra para el Tenant ID) — nuevo paso GIF `azure-step6b-revisando-ids-traductor.gif` (6 escenas).
  - El tramo 131-139s (antes inexistente entre los pasos 7 y 8): la revelación real del valor del Client Secret en la tabla de Azure, y su copia a Google Translate junto a los otros dos IDs — nuevo paso `azure-step7b-revelar-secreto.gif` (3 escenas).
  - El tramo 215-236s (antes inexistente entre los pasos 9 y 10): SimpliaLeads con el formulario vacío, una segunda visita a la misma pestaña de Translate (que todavía tenía los tres secretos) y el regreso a SimpliaLeads ya con los campos llenándose — nuevo paso `azure-step9b-copiando-credenciales-traductor.gif` (3 escenas).
  - El tramo 248-260.6s (antes inexistente entre los pasos 10 y 11): SimpliaLeads confirmando el guardado, el selector **"Pick an account"** de Microsoft con sus tres cuentas reales (censura completa, no discutido en el tutorial) y el inicio de carga de la pantalla de consentimiento — nuevo paso `azure-step10b-redireccion-autorizacion.gif` (5 escenas).
  - El Tenant/Client ID visibles por una fracción de segundo en el `Resolve Business`/badge superior durante estos mismos tramos.
  - El deck de `GUIA_OUTLOOK.html` pasó de 12 a **16 diapositivas de GIF** (20 bloques numerados en total); cada nueva diapositiva explica en una frase qué se ve y por qué, sin volver a usar el rótulo autorreferencial "GIF real" que ya se había quitado en v9.
- **Transiciones entre escenas resueltas con una ventana de margen, no con un corte exacto** (`scripts/video/lib/scene-timeline.mjs`, `buildBufferedParts`): en vez de adivinar el fotograma exacto donde cambia la pantalla, cada cambio de escena se cubre con una ventana de ±0.5s donde se aplican **las cajas de ambas escenas a la vez** — si el corte manual quedó un poco adelantado o atrasado, la escena real sigue protegida igual. Se adoptó después de encontrar el primer bug real (ver abajo).
- **Tres bugs reales de exposición de datos encontrados verificando fotograma a fotograma, los tres corregidos antes de publicar**:
  1. **Una medición de corte 0.3s más tarde que la transición real** dejó el Client ID, el Object ID, el Tenant ID y el badge superior **completamente sin censurar** durante un instante del nuevo tramo 101.3-120s — encontrado extrayendo cada fotograma del GIF ya generado, no por inspección rápida. Causa real, más profunda que el simple error de medición: el primer diseño de `buildBufferedParts` tenía un bug aritmético que dejaba **huecos reales de 0.5s sin ninguna caja aplicada** entre escenas (verificado con una prueba aislada: la suma de duración de los tramos generados no cuadraba con la duración esperada) — no una imprecisión menor, sino contenido completo sin censurar en el medio. Corregido reescribiendo la función para que las regiones "puras" y las ventanas de transición se solapen simétricamente sin dejar ningún hueco, verificado matemáticamente (duración total exacta, cero huecos) antes de volver a confiar en el resultado visual.
  2. **El badge superior derecho (cuenta/tenant) sin censurar en todo el nuevo paso 7b** (revelación del Client Secret): el conjunto de cajas de esa escena se armó pensando solo en la tabla de secretos y se olvidó el badge, que la pantalla de Azure sigue mostrando igual que en cualquier otra. Corregido agregándolo al conjunto de regiones de esa escena, en el GIF y en el video completo.
  3. **El más grave de los tres: el GIF del paso 7 original (`azure-step7-crear-client-secret.gif`), público desde v8/v9/v10, mostraba el valor real del Client Secret y el Secret ID completos, sin ninguna censura, en sus últimos fotogramas** — el límite de tiempo de ese paso (120-131s) se había fijado pensando que terminaba "justo antes de revelar el secreto", pero el video real ya muestra el secreto creado, revelado y copiado (con el aviso "Update application credentials") para cuando llega a 131s; como ese paso nunca tuvo cajas para la columna "Value"/"Secret ID" (se pensaron solo para el nuevo paso 7b), ese tramo final quedó expuesto en producción durante varias versiones sin que nadie lo notara. Encontrado por una auditoría deliberada de los 11 pasos ya existentes (no reportado por el usuario) después de hallar el bug (2), bajo la sospecha de que la misma clase de error pudiera repetirse en otro lado — fue exactamente ahí donde apareció. Corregido agregando las mismas cajas del paso 7b al paso 7 original (inofensivo durante la mayor parte del clip, donde la tabla todavía está vacía — "Client secrets (0)").
- **Auditoría de seguridad de los 10 pasos restantes** (1,2,4,5,6,8,9,10,11,12): se revisó el último fotograma de cada uno buscando la misma clase de fuga que el bug 3 — ninguno más mostró datos sin censurar.
- **Limpieza de residuos del propio pipeline**: cada corrida de dos pasadas (`palettegen`→`paletteuse`) dejaba un `assets/azure-step*.gif.palette.png` suelto sin borrar — 16 archivos intermedios que habían quedado commiteados sin servir para nada. Borrados, y `gif-encode.mjs` ahora se borra a sí mismo el archivo de paleta al terminar, para que no vuelva a pasar.
- Verificado con capturas reales a resolución completa en cada escena nueva y en cada transición (no solo el primer/último fotograma), y con el archivo ya publicado leído de vuelta vía `Artifact: read` (tamaño y hash confirmados contra el archivo local) antes de dar por cerrada la tarea.

**v12 (2026-10-13, solo `GUIA_GMAIL.html`):** mismo tratamiento de v8-v11 (Outlook) aplicado al video Loom de Google Calendar/Gmail — reutilizando la infraestructura ya construida, sin reinventarla — más varios bugs reales nuevos propios de este video, encontrados solo porque la verificación pasó de muestreo periódico a decodificar fotograma-por-fotograma el GIF ya generado (la lección central de esta versión).

- **Nueva infraestructura mínima, reusando la existente**: `scripts/video/edit-gmail-loom-gifs.mjs` y `scripts/video/edit-gmail-full-video.mjs` (mismo patrón que sus pares `edit-outlook-*`: 12 pasos, crop fijo `{w:1855,h:785,x:65,y:183}` — confirmado que es el mismo entorno de grabación, mismo navegador Opera, misma resolución 1920×1080 — pixelado vía `pixelate.mjs`, GIFs vía `gif-encode.mjs`, video completo vía `clip-encode.mjs`). Cero cambios a las librerías compartidas.
- **A diferencia de Outlook, Google nunca muestra el Client Secret en texto plano** en ningún momento de esta grabación (siempre enmascarado `****9Qes`), así que no hizo falta ningún tratamiento de "revelar una sola vez" — simplificó el mapeo de datos sensibles frente al video de Outlook.
- **Reparto de censura**: valores que el tutorial hace copiar/usar (Client ID del lado de Google Cloud Console, en el breadcrumb/panel de detalle) reciben revelado parcial (primeros 13 caracteres, patrón `nnnnnnnnnnnn-`); el MISMO valor del lado de SimpliaLeads recibe censura **completa** (`SIMPLIALEADS_CLIENTID_FULL`) por riesgo de reflow (ver abajo); nombres/correos personales incidentales (tooltip de cuenta, selector de cuentas, pantalla "no verificada") reciben censura completa.
- **Seis bugs reales de exposición encontrados y corregidos solo en la primera pasada de verificación** (documentados con detalle en los comentarios de ambos scripts): (1) el paso 6 (copiar Client ID) tenía el orden real de pantallas mal asumido — modal→formulario breve→lista#1→detalle#1→parpadeo de pestaña→detalle#2→lista#2, no el modal→detalle→lista simple asumido — corregido con una secuencia de 7 puntos de cambio verificados uno por uno; (2) la caja `PICK_ACCOUNT_FULL` era demasiado angosta — la lista de cuentas hace scroll (reveló "PAOLO BERTINI" y un "Justin Gomezcoello" duplicado por encima del borde viejo) y un correo se extendía más allá del borde horizontal — ensanchada a cubrir toda la altura/ancho relevante; (3) el campo del lado de SimpliaLeads reubica su posición ~110px verticalmente a mitad de la ventana de tiempo asignada, dejando el Client ID real completamente legible en el último fotograma pese a que el muestreo cada 2s parecía limpio — corregido con una caja generosa que cubre ambos estados de layout; (4) y (5) dos fronteras de escena (pasos 10/11 y 5/6) resultaron estar 1.3s y 3.5s más tarde de lo asumido respectivamente, dejando la pantalla "no verificada" y el modal de Client ID recién creado expuestos en la cola del paso anterior — resueltas con el patrón de "unión defensiva" (aplicar ambos conjuntos de regiones a ambos archivos en toda su duración) ya usado en Outlook, y con mover el límite compartido, respectivamente; (6) la frontera entre los pasos 8 y 9 (habilitar Calendar API → pegar credenciales) estaba ~0.6s tarde, exponiendo el formulario de SimpliaLeads con el Client ID viejo sin censura en la cola del paso 8.
- **El bug (6) necesitó DOS correcciones adicionales, y es la causa real de que esta versión exista como lección aparte**: mover el límite a 209.4 (basado en un escaneo directo de `source.mp4` a ese timestamp exacto, que mostraba una pantalla en blanco/cargando, aparentemente segura) **no bastó** — decodificar el ÚLTIMO fotograma real del GIF ya regenerado (no una estimación, el archivo entregable de verdad) seguía mostrando el formulario completamente cargado con el Client ID expuesto. Nunca se explicó del todo la discrepancia entre el escaneo directo del video fuente y el resultado real de la codificación de dos pasadas del GIF en ese punto exacto — en vez de seguir persiguiendo el fotograma exacto, el límite se movió a 207.0, sólidamente dentro de un tramo de "parpadeo de pestaña" ya confirmado limpio por varios fotogramas de margen a cada lado. **Lección operativa para el futuro**: un escaneo del video fuente con `ffmpeg -ss <t> -frames:v 1` NO es intercambiable con el fotograma real que produce el pipeline de dos pasadas (`palettegen`→`paletteuse`) en el mismo instante nominal — la única verificación confiable es decodificar el GIF/video *ya generado* y leer sus fotogramas reales, nunca inferir desde el archivo fuente.
- **Séptimo bug, encontrado reverificando con ese método más estricto después de mover el límite del punto anterior**: con el límite ya en 207→222/222→238, el ÚLTIMO fotograma real del paso 9 seguía limpio, pero el PRIMER fotograma real del paso 10 (su propio inicio, no un parpadeo) mostraba — sostenido por varios fotogramas, no un parpadeo de un solo cuadro — el mismo formulario de SimpliaLeads con un **TERCER** Client ID nunca visto antes (`392362385292-ve026te67s68s36qcrb8l5j5ibtd00p6...`), completamente expuesto, porque el conjunto de censura del paso 10 (pensado solo para el selector de cuentas) no cubre esa zona de la pantalla. La frontera real entre "formulario" y "selector de cuentas" no es un corte limpio en este video — corregido con unión defensiva de las 4 regiones (Client ID de SimpliaLeads + selector de cuentas + los 2 correos de la pantalla "no verificada") aplicadas a la duración completa de AMBOS pasos 9 y 10, cerrando la necesidad de acertar el fotograma exacto.
- **Barrido final de verificación con decodificación completa de fotogramas** (no solo cabeza/cola estimada) en los 12 pasos, incluyendo los que no habían tenido ningún bug hasta ahora: cola del paso 1 (limpio, solo la portada pública de Google Cloud), frontera pasos 3/4 (limpio, continuación directa de la misma pantalla), dos sub-fronteras internas del paso 6 (formulario de creación sin datos aún; página de detalle con el Client ID real parcialmente revelado según política, Client Secret enmascarado — ambos correctos por diseño), cola del paso 11 y cabeza/cola del paso 12 (limpio, incluyendo el spinner de carga final). Ningún bug adicional encontrado en este barrido.
- **Restructuración de `GUIA_GMAIL.html`**: mismo patrón que Outlook — el slide único "Pasos" (lista de texto) y "Capturas reales" (2 imágenes estáticas: `gmail-api.png`, `calendar-api.png`) se reemplazan por **12 diapositivas de GIF** (`.slide-split.gif-step`, reutilizando la clase ya creada para Outlook, sin duplicar CSS); el slide final "Video y cierre" pasa de enlazar al Loom externo a embeber `assets/gcal-gmail-completo.mp4` con un `<video controls>` nativo, igual que Outlook. 18 diapositivas en total (4 de introducción + 12 de pasos + FAQ + video), verificado el balance de etiquetas HTML (121 `<div>` abiertos/cerrados, 34 `<section>` abiertos/cerrados) tras la edición.
- Pendiente de esta sesión: publicar la página actualizada + los 12 GIFs + el video al artifact existente (`https://claude.ai/artifact/3daQhjarxFid7jVBPN6qFV`), con el parámetro `files` explícito para los assets binarios nuevos (la misma lección de v7 de Outlook: sin `files`, las imágenes/el video quedan rotos en la página publicada aunque el HTML los referencie bien).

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
