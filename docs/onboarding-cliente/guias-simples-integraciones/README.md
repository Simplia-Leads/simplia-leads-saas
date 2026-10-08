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

Página única por tema, en una sola columna, con la paleta real de Brand V2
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
