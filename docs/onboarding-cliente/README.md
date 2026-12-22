# `onboarding-cliente/` — Alta de un negocio nuevo después del pago

Qué se le pide al cliente **antes** de su configuración inicial, y cómo se conduce la sesión en la que
la llena. Cubre el tramo que va desde *pago aprobado* hasta *asistente generado y activación pedida*.

| Documento | Audiencia | Qué es | Estado |
|---|---|---|---|
| `ONBOARDING_PRODUCTO_Y_OPERACION.md` | **Equipo** | Documento canónico de lo que está en producción: recorrido completo, permisos, revisión técnica de admin, conexiones por pantallas, contratos, seguridad, QA, despliegue y rollback | 🟢 |
| `KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md` / `.docx` | **Cliente** | SL-ONB-001 v1.7. **El paquete completo que recibe el negocio**: qué preparar bloque por bloque, las ramas citas/reuniones, la guía de cálculo de ticket/LTV/CAC, los requisitos reales de Meta para WhatsApp/Facebook/Instagram, los checklists de credenciales, qué paso de la plataforma corresponde a cada sección (§0.5) y —en el Anexo B— las guías paso a paso | 🟢 |
| `GUIA_QUE_NECESITAS_ARRANQUE_SL-ONB-004_v1.0.html` | **Cliente** | SL-ONB-004 v1.0. **Lo primero que se le manda al negocio**, apenas firma: qué temas y qué datos se le van a pedir, para que los tenga listos. **No se escribe nada en él** — solo se marcan los temas resueltos. 8 bloques y 25 temas, cada uno con «qué tienes que tener listo», y los **cinco videos guía** de las cuentas que hay que crear antes: OpenAI, Google (Gmail + Calendar), Microsoft 365 (Outlook + Teams), Meta Ads y Meta CAPI, servidos desde `guias/v1/*-completo.mp4` en R2. Los videos del panel no van aquí, a propósito: no ayudan a preparar nada. Publicado en `https://claude.ai/artifact/6Be1UV5oZTufZuQ2dr3iYB` | 🟢 |
| `FORMULARIO_DATOS_ARRANQUE_SL-ONB-003_v3.0.html` | **Cliente** | SL-ONB-003 v3.0. **Versión interactiva del kit** y la forma recomendada de entregarlo: un **formulario que el negocio llena antes de la sesión** con los mismos datos que pide el wizard, con ramas condicionales (citas/reuniones, Gmail/Outlook, país fuera de Ecuador, canales de Meta), filas que se agregan y se quitan (FAQ, productos, árbol de preguntas, sedes, equipo), etiquetas Obligatorio / Recomendado / Opcional / Solo citas / Solo reuniones / Solo fuera de Ecuador, los videos de integraciones y del panel embebidos desde R2, y un botón que exporta todo como texto **más un bloque JSON** para cargarlo sin teclear. No pide ninguna clave. Se publica en `https://claude.ai/artifact/1UV1PAMZfGxQQwuiRu5LYb`: este HTML es la fuente, se edita aquí y se republica sobre esa misma URL. Ver §0.6 del kit | 🟢 |
| `GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0.md` / `.docx` | **Interna** | SL-ONB-002 v1.2. Gate de entrada, agenda de los 120 minutos, guion de conducción con plan B por bloque, acta que se llena en vivo (con el registro de preguntas **y respuestas** del cliente) y métricas de mejora continua | 🟢 |
| `../../public/plantillas/Plantilla_Catalogo_SimpliaLeads.xlsx` | **Cliente** | Solo productos y servicios, en el formato exacto que consume el producto | 🟢 |
| `guias-simples-integraciones/` (9 `.html` + índice) | **Cliente** | Una página simple por integración (Meta Ads, Meta CAPI, Gmail, Outlook, WhatsApp, Telegram, Facebook, Instagram, TikTok) — qué es, para qué sirve, qué tener listo y paso a paso, en lenguaje llano. Desde el 2026-10-15 son también las guías «Ver guía paso a paso» dentro de la app (diapositivas + clips desde R2). Ver el `README.md` de esa carpeta | 🟢 |
| `SCRAPER_CAMPOS_Y_LECTORES.md` | **Equipo** | v1.0. Qué extrae el scraper (100 campos de `field_catalog.py`, más documentos, `metadata` y `rawContent`), **quién lee cada uno** (23 con lector de código, 77 solo a la vista y al AI Brain), cómo se ofrecen las sedes encontradas al marcar una respuesta como sede y qué decide el dueño quitar | 🟢 |
| `REDISENO_ONBOARDING_UI_UX.md` | **Equipo** | v1.1. Rediseño de la configuración inicial, en producción desde el 2026-10-15: 3 partes, nombres de pasos, `?paso=`, borradores locales, calculadora, «¿Te ayudo?» sin IA, las 9 guías dentro de la app y los **25 clips por pantalla** grabados con dos negocios ficticios que se conservan (Clínica Buena Vida y Estudio Contable Horizonte; §8: cómo regrabar y cómo mantener vivas sus cuentas) | 🟢 |
| `Future_1_Meta_Campaigns_Insights_Guia.md` / `.docx` | **Interna** | Validación técnica (Postman) de Meta Ads/Insights: cuenta publicitaria, token de larga duración, endpoints `/campaigns` e `/insights`. Fuente de `GUIA_META_ADS.html` | 🟢 |
| `Future_2_Meta_CAPI_Email_Events_Guia.md` / `.docx` | **Interna** | Validación técnica (Postman) de Meta CAPI: dataset, evento `Schedule`, hashing de `user_data`, Test Events. Fuente de `GUIA_META_CAPI.html` | 🟢 |
| `Guia_Chatwoot_Cloud_Integraciones_RedesSociales_General.md` / `.docx` | **Interna** | Runbook operativo de Chatwoot Cloud para conectar Facebook/Instagram/WhatsApp/TikTok. Fuente de las 4 guías de canales sociales | 🟢 |

## Por qué la plantilla vive en `public/` y no aquí

Porque tiene **dos consumidores y debe ser un solo archivo**: la app la sirve para que el editor de
catálogo ofrezca "Descarga la plantilla de Excel"
(`src/shared/ui/catalog/CatalogEditor.tsx`, constante `CATALOG_TEMPLATE_URL`), e Implementación adjunta
ese mismo archivo al correo de T-7. **El nombre no lleva versión a propósito**: la URL de descarga tiene
que ser estable, o los correos ya enviados quedan apuntando a un enlace roto. La versión va dentro del
archivo, en la hoja «Instrucciones».

## Alcance y forma de la plantilla: una hoja, sin título, sin ejemplos

La plantilla es **el archivo que el negocio sube en el paso "Productos y servicios"**, en la sección
"Documentos". Sedes, preguntas filtro y datos internos **no van ahí**: se tipean en otros pasos del
wizard, así que se recogen en el kit (§4, §6.5 y §7.1) como tablas para llenar.

Su forma no es estética, la dicta `extract_xlsx` en `workers/onboarding-bre/app/catalog.py`, y las tres
reglas se rompen solas si alguien "mejora" el diseño:

1. **Recorre TODAS las hojas.** La v1.0 tenía una hoja "Instrucciones" y el extractor la indexaba
   entera: el bot podía responderle a un cliente con nuestro propio texto de ayuda. Las instrucciones
   viven ahora en **comentarios de celda**, que `iter_rows(values_only=True)` no lee.
2. **Toma la primera fila como cabecera** y repite `cabecera: valor` en cada fila. La v1.0 tenía un
   título decorativo en la fila 1, así que cada producto se guardaba como
   `Productos y servicios: Ortodoncia invisible | : Servicio | : USD…` — **sin un solo nombre de
   columna**. La cabecera va en la fila 1 y no se le pone nada encima.
3. **Todo lo que tenga datos se indexa.** Las filas de ejemplo de la v1.0 convertían en vendedor de
   ortodoncia a cualquier negocio que olvidara borrarlas. Los ejemplos van en los comentarios.

Las cabeceras se escriben limpias, sin asteriscos ni paréntesis, porque **son literalmente el texto que
lee el bot**. Lo obligatorio se marca con color de relleno, no con `*`.

**La ayuda viaja por dos canales que la ingesta no lee**, porque escribirla en una celda es exactamente
lo que no se puede hacer:

- **Mensaje de entrada** (`DataValidation.prompt`) en las 8 columnas: salta solo al seleccionar la
  celda. Es el que descubre quien nunca pasa el mouse por una cabecera. Excel lo corta en **255
  caracteres**, y el generador lo verifica.
- **Comentario de celda** en cada título: la explicación larga con ejemplos, al pasar el mouse.

`Tipo` y `Moneda` además son listas desplegables, así que ahí no hay forma de escribir un valor inválido.

**Cómo verificar un cambio en la plantilla** (no hay test automático):

```py
import sys; sys.path.insert(0, "workers/onboarding-bre")
from app.catalog import extract_xlsx
print(extract_xlsx(open("public/plantillas/Plantilla_Catalogo_SimpliaLeads.xlsx","rb").read()))
```

Debe devolver **un** bloque, de la hoja `Productos y servicios`, con líneas de la forma
`Nombre: … | Tipo: … | Categoria: …`. Con la plantilla vacía lanza `UnsupportedDocumentError`, que es lo
correcto: escribe dos filas de prueba antes de comprobarlo.

## Reglas de mantenimiento

1. **Los `.md` son la fuente canónica.** Los `.docx` se regeneran con
   `python scripts/docs_generation/generate_onboarding_cliente_docs.py` y el `.xlsx` con
   `python scripts/docs_generation/build_catalog_template_xlsx.py`. **Nunca editar el Word ni el Excel a mano**:
   el siguiente que regenere pisa el cambio. (Si el script falla con `PermissionError`, es que el archivo
   está abierto en Word o Excel: ciérralo y vuelve a correrlo.)
2. **El kit y el guion se editan juntos.** Si cambia lo que se le pide al cliente, cambia lo que se
   conduce en la sesión.
3. **Los límites numéricos se verifican antes de reenviar el kit a un cliente nuevo.** Los del catálogo
   (60 fichas, 20 archivos, 20 MB por archivo, 50 MB en total) son configurables en caliente desde
   `billing_settings.bre_catalog_limits`; los valores por defecto viven en `src/domain/bre/catalog.ts`
   (`CATALOG_DEFAULT_LIMITS`). Los del árbol de preguntas filtro están en
   `src/domain/bre/qualifyingTree.ts` y los de datos internos en `src/domain/business/internalBusinessData.ts`.
4. **Los guiones de video del Anexo B no están en el catálogo del Centro de Ayuda.** Si alguno se
   publica ahí, se registra regenerando `docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md`
   con su script, nunca copiando la ficha.

## Videos: se reutilizan los del producto, no se graban nuevos

El kit enlaza los **4 videos que ya están dentro del onboarding**, en el paso "Activación", cada uno
desde la sección que le corresponde (§11.1 Google, §11.2 OpenAI, §11.4 Meta Ads, §11.5 Meta CAPI) y
listados en su Anexo B. Lo único que cambia es *cuándo* los ve el cliente: antes de la sesión, no
cuando ya está atascado en la pantalla.

**Las URLs están duplicadas**: en `src/features/onboarding-bre/` y en el
`.md` del kit, y **nada verifica que coincidan**. Si se cambia un video en la app, hay que cambiarlo
también en el kit y regenerar el `.docx`.

**Desde 2026-10-07 también están duplicadas una tercera vez**, en las 4 de las 8
`guias-simples-integraciones/*.html` que sí tienen video (Meta Ads, Meta CAPI, Gmail, Outlook) —
mismo riesgo de desincronización, sin verificación automática tampoco ahí.

Las áreas sin video (canales de Meta, cómo llenar el kit, preguntas filtro, datos internos) están
listadas en el Anexo A del guion interno, con el criterio para decidir cuál grabar primero: el que más
aparezca en las actas, no el que parezca más obvio.

## Pendientes conocidos

- **Capturas propias de los flujos de Meta.** Hoy el kit enlaza a las guías oficiales de Chatwoot y Meta,
  que traen sus propias imágenes. Capturas de Simplia envejecen rápido (Meta rediseña esas pantallas
  varias veces al año), así que por ahora se enlaza en vez de duplicar.
- **Ensayo cronometrado de los 120 minutos** y contraste campo por campo del kit contra el wizard en vivo.

## Relación con otros documentos

- **Supersede operativamente** el §7 "Reunión de alta MVP" de
  `docs/journey/SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md` (📄 histórico): esa reunión era de
  45-60 minutos, se centraba en *enseñar el dashboard* y es anterior al wizard de configuración inicial.
  Para el alta de un negocio nuevo manda esta carpeta.
- `docs/catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md` — el detalle técnico de por qué el índice del
  catálogo va en el prompt y el detalle por búsqueda, y el modelo del árbol condicional.
- `docs/integraciones/CANALES_DE_CHATWOOT.md` §4 — el runbook de Simplia para conectar Facebook,
  Instagram y TikTok cuando el cliente los pide en la sesión, y la explicación de por qué esos tres no
  se pueden crear por API.
- `docs/integraciones/META_ADS_Y_CAPI.md` — configuración de Meta Ads y CAPI después del alta.
- `docs/integraciones/CORREO_Y_CALENDARIO_MICROSOFT365.md` — Google vs. Microsoft 365 para correo/calendario, entregabilidad de Outlook.
- `docs/help-center/` — los videos del producto y la operación de soporte posterior al alta.
- `docs/business/SL-PMO-013` y `SL-PMO-014` — por qué los canales de Meta son asistidos y por qué Meta
  Ads/CAPI son opcionales.

## Fuentes externas citadas en el kit

Los requisitos de canales no los pone Simplia, así que el kit enlaza a la fuente oficial y esta carpeta
guarda de dónde salieron (revisadas el 2026-08-20):

- [Chatwoot — WhatsApp channel](https://www.chatwoot.com/hc/user-guide/articles/1677832735-how-to-setup-a-whats_app-channel)
  y [flujo manual](https://www.chatwoot.com/hc/user-guide/articles/1756799850-how-to-setup-a-whats_app-channel-manual-flow):
  un número no puede estar atado a otro flujo de alta salvo migración.
- [Meta — Phone numbers](https://developers.facebook.com/docs/whatsapp/phone-numbers): *"Numbers already
  in use with WhatsApp cannot be registered unless they are deleted first"*, deben poder recibir SMS o
  llamada, no se admiten códigos cortos, y los 1-800 deben aceptar llamadas internacionales.
- [Chatwoot — Facebook channel](https://www.chatwoot.com/hc/user-guide/articles/1677778588-how-to-setup-a-facebook-channel):
  *"Enable all permissions shown in the list"*.
- [Chatwoot — Instagram channel](https://www.chatwoot.com/hc/user-guide/articles/1744361165-how-to-setup-an-instagram-channel-via-instagram-login):
  cuenta profesional y permiso de acceso a mensajes.

## Hallazgos de producto abiertos que este proceso expone

Detectados al levantar el kit contra el wizard real. No se corrigen aquí; se registran para el backlog
y el acta los marca cuando reaparecen en una sesión:

1. **No hay un campo "correo para avisos de cita agendada".** Se piden 3 correos (dudas, errores,
   cancelaciones) y el aviso al negocio usa el `bot_events_email` legado, derivado como
   `error_email || doubts_email || cancellation_email`
   (`src/infrastructure/supabase/OrganizationSettingsClient.ts`).
2. **La zona horaria por sede se captura pero no se guarda**: `appointmentTimezone` viaja en el payload
   y el `insert` de `save_locations` no incluye la columna.
3. **No existe anticipación mínima ni espacio entre citas.** Lo único parametrizable en la agenda es
   intervalo, cupos, duración (solo reuniones) y notas.
4. El paso "Datos internos" tiene un botón que dice **"Guardar y continuar a objetivo"** cuando en
   realidad lleva a "Productos y servicios". Confunde en la sesión.
