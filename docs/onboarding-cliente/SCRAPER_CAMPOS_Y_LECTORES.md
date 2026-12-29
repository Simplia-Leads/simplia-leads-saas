# Scraper del onboarding: qué extrae, quién lo lee y qué se ofrece como sede

> **Versión 1.0, 2026-12-21** (bloque 8 del plan del 2026-12-20). Código: `workers/onboarding-bre/app/` (worker en Python) y `supabase/functions/onboarding-bre-api/`. Complementa `PREGUNTAS_Y_DATOS_POR_RUTA.md` §1 puntos 15 a 20 (sedes dentro de las respuestas) y el apartado «Onboarding BRE worker» de `CLAUDE.md`.

## 1. Qué cambió en este bloque

- **El scraper ya no extrae zonas ni referencias geográficas por sede.** Se quitaron del catálogo del worker (`field_catalog.py`) `visible_sectors` y `location_references` (de 102 a 100 campos). Las sedes se declaran marcando una respuesta de «Qué preguntar antes» como sede, y las «Referencias» de esa sede las escribe el negocio.
- **La IA que generaba zonas y referencias por sede ya no existe** (`buildDetailedLocationReferencesWithAi`, secreto `BRE_GEO_ENRICHER_MODEL`; se quitó en el bloque 2). En este bloque se quitó lo que quedaba **colgado** de ella en la función y en la pantalla:
  - el compilador del prompt ya no arma el apartado `REFERENCIAS GEOGRÁFICAS PARA MATCH INTERNO` (alias, ciudades, sectores y «ficha geográfica enriquecida» por sede) ni dice «usa las referencias enriquecidas»: ahora compara con `SEDES Y UBICACIONES`. El **mapa interno de cobertura y sede más cercana** se conserva (usa nombre, dirección y zona horaria de la sede): solo se pinta su encabezado si hay mapa;
  - se quitó el modo «preguntar ciudad primero» de la estrategia de sedes (`ask_city_first`): dependía de las ciudades que generaba esa IA y desde el bloque 2 era inalcanzable. Con más de 3 sedes se listan y se pide elegir; si el negocio necesita saber la ciudad, la pregunta va en su árbol;
  - la función ya no lee `bre.location_references` ni devuelve `references` en las sedes; el navegador ya no conoce `BreLocationReferenceV1`, `saveLocations` ni la sección «Referencias generadas por sede» de la revisión de Simplia;
  - el texto de la pregunta frecuente de respaldo del normalizador ya no remite al «bloque operativo de citas» (esa pantalla ya no existe).
- **`bre.location_references` se borró** (decisión del dueño, 2026-12-22; migración `20261222130000`): nadie la llenaba ni la leía desde que se retiró esa IA, y arrastrarla obligaba a decidirla en cada copia a pruebas y a cargarla en los tipos. Sus filas eran referencias geográficas que generó un modelo para una función que ya no existe, no evidencia legal ni de cobro. La migración `20261222130000` la borró en los dos entornos (en producción, el 2026-12-29), y salió del plan de copia. **No confundirla con el campo «Referencias» de la sede**, que sí se conserva y llega al asistente (§siguiente).
- **Lo demás guardado no se borró.** Las filas `visible_sectors` y `location_references` de `bre.context_fields` de proyectos viejos siguen ahí: la función las **filtra** (`RETIRED_CONTEXT_FIELD_KEYS` en `onboarding-bre-api`) al armar el proyecto, al generar y al recompilar desde Ajustes, así que no se muestran ni llegan al compilador ni al AI Brain.
- Los `purpose` `geo_enricher_refresh_on_generate` y `geo_enricher_settings_update` **siguen en el CHECK** de `bre.ai_runs` por las filas históricas; la función ya no los emite (`aiRunPurposeParity.test.mjs`).

## 2. Cómo se ofrecen las sedes que el scraper encontró

Cuando el negocio marca una respuesta como sede en «Qué preguntar antes» (solo **citas**, solo en el **onboarding**), el bloque de la sede ofrece un botón por cada sede encontrada: «Usar «Sede X» que encontramos en tu información» (`AnswerLocationBlock`, hasta 4). **Es una sugerencia, nunca un autoguardado**: `applyLocationSuggestion` corre en el clic y el negocio revisa y confirma. Si el scraper no encontró nada, no se pinta ni el encabezado.

Lee el mismo camino que ya usaban las pantallas de Sedes y Agenda: `project.contextFields` →

`QualifyingStep` → `buildSuggestedLocationsFromContext` (`onboardingBreModel.ts`) → `LocationSuggestion` → `unusedLocationSuggestions` (quita las que ya están en el árbol, sin repetir nombre).

Campos que lee: `possible_agencies`, `possible_branches` (nombres), `visible_addresses` (ubicación), `hours_by_location`, `special_hours`, `location_hours` (horario), `google_maps_links` (enlace y, de su texto, nombre, ubicación y horario). **Ya no trae referencias**: antes copiaba al campo «Referencias» las líneas de `location_references`, `visible_sectors` y la línea cruda del enlace de Maps.

Dos detalles que se corrigieron aquí: un horario sin ningún día abierto (lo que sale cuando el scraper no encontró horario) se trata como «no encontré horario» y parte del estándar lunes a viernes, en vez de dejar la sede «cerrada siempre» y obligar a abrir los días a mano. En Ajustes → Asistente de Ventas no hay sugerencia (el proyecto ya está configurado), y `qualifyingScreens.test.mjs` lo fija.

## 3. Inventario de campos que extrae el scraper

El worker (`normalizer.py`) le pide a un modelo (`BRE_NORMALIZATION_MODEL`, `gpt-5.4`) que llene el catálogo de `field_catalog.py` a partir de los documentos públicos, y guarda cada campo en `bre.context_fields` con su evidencia. **100 campos hoy** (11 «dinámicos» obligatorios más 89).

**Quién lee un campo.** Hay tres lectores y solo el primero «decide algo»:

1. **Código** (compilador del prompt, validaciones, sugerencia de sedes, detección del país legal, respaldo de FAQs del worker).
2. **Una persona**: «Revisa lo que encontramos» del onboarding (`GapsStep`) y «Datos del negocio» de Ajustes (`BusinessContextForm`) muestran **todo campo encontrado**, agrupado por categoría (Ajustes omite los que ya tienen su módulo: tono, FAQs y restricciones). Solo los 11 dinámicos se confirman uno a uno.
3. **El AI Brain**: `buildOperationalAssetsWithAi` le manda **todos** los campos como `context` (también los `not_found`, con valor vacío) y le pide filtros, compuertas, LOPDP, plantillas y FAQs estructurados. El compilador determinístico arma el prompt: lo que el modelo «lee» no llega al texto salvo por esas decisiones.

| Categoría | Campos | Lector de código |
|---|---|---|
| Identidad (13) | `commercial_name`, `business_description`, `country` | **Compilador** (`commercial_name`, `country`), **dinámicos** de la revisión; `country` además alimenta el país legal, el huso del archivador (`archive-onboarding-live-data`) y la sugerencia de huso de Agenda. `business_description` solo se revisa. |
| | `legal_name`, `business_summary`, `history_trajectory`, `mission`, `vision`, `purpose`, `slogan`, `primary_city_zone`, `coverage_scope`, `primary_language` | **Ninguno** (revisión y AI Brain) |
| Clasificación (6) | `industry` | Compilador y revisión |
| | `subindustry`, `business_category`, `business_type`, `market_segment`, `target_customer_type` | **Ninguno** |
| Oferta (16) | `primary_offers`, `value_proposition`, `benefits`, `general_restrictions` | Compilador y revisión (`general_restrictions` además se edita en Ajustes con `restrictions.ts`) |
| | `services` | Compilador (respaldo de `primary_offers`), respaldo de FAQs del worker |
| | `products` | Respaldo de FAQs del worker (solo decide si se añade la pregunta de servicios) |
| | `offer_categories`, `plans_packages_memberships`, `differentiators`, `offer_features`, `guarantees`, `requirements`, `commercial_conditions`, `promotions`, `discounts`, `bonuses_incentives` | **Ninguno** |
| ICP (9) | `ideal_customer_profile` | Compilador y revisión |
| | `customer_entity_type`, `customer_needs`, `customer_pains`, `purchase_motivations`, `probable_objections`, `customer_urgency`, `education_required`, `human_advisory_required` | **Ninguno** |
| Comunicación (9) | `communication_tone` | Compilador y revisión |
| | `formality_level`, `communication_style`, `frequent_words`, `recurring_sales_phrases`, `emoji_usage_visible`, `language_complexity`, `customer_closeness`, `sales_style` | **Ninguno** (el estilo y los emojis los elige el negocio en «Tono y emojis») |
| FAQs (8) | `faqs` | Compilador (plantillas de FAQ) y revisión; se edita en Ajustes |
| | `visible_faqs`, `common_customer_questions`, `commercial_objections`, `pre_advance_information`, `repeated_topics`, `frequently_explained_conditions`, `public_answers` | **Ninguno**: el normalizador arma `faqs` aparte y no las usa |
| Ubicaciones (7) | `possible_agencies`, `possible_branches`, `visible_addresses`, `location_hours`, `google_maps_links` | **Sugerencia de sedes** (§2) |
| | `visible_cities`, `possible_locations` | **País legal** (`resolveDataProtectionRecommendation` y su copia del navegador, `dataProtectionRecommendations.ts`) |
| Horarios (5) | `hours_by_location`, `special_hours` | **Sugerencia de sedes** (§2) |
| | `visible_hours`, `service_days`, `visible_non_working_days` | **Ninguno** |
| Contactos (9) | `phones`, `whatsapp`, `emails`, `contact_forms`, `contact_links`, `calls_to_action`, `official_social_networks`, `public_booking_links`, `primary_conversion_channel` | **Ninguno** (los canales se conectan en Integraciones) |
| Marketing (11) | `published_content_types`, `promotion_types`, `most_promoted_offers`, `frequent_topics`, `campaign_style`, `social_proof`, `testimonials`, `reviews`, `success_cases`, `certifications_endorsements`, `mentioned_brands_partners_clients` | **Ninguno** |
| Legal (7) | `applicable_legal_country` | **País legal** (primer lector) |
| | `privacy_policy`, `terms_conditions`, `legal_notices`, `data_processing_text`, `personal_data_forms`, `visible_consent_texts` | **Ninguno** (el texto de protección de datos sale de la recomendación por país, no de lo que publica el negocio) |

Además, la sugerencia de huso de Agenda (`inferIanaTimezoneFromContext`) y `resolveAppointmentTimezone` buscan nombres de país o ciudad en el texto de **cualquier** campo, sin depender de una clave.

**Resultado: 23 campos tienen un lector de código y 77 solo se muestran a una persona y llegan como contexto al AI Brain.** La cifra no dice «77 inútiles»: el modelo puede apoyarse en ellos para redactar FAQs y plantillas, y una persona puede corregirlos. Lo que no se sabe sin una corrida real (y por eso no se tocó) es cuánto cambia la calidad de lo que genera el AI Brain si no los recibe.

### Otras salidas del scraper

| Salida | Quién la lee |
|---|---|
| `extractedText` y `title` de cada documento (`bre.source_documents`) | El normalizador (hasta 120 000 caracteres por corrida) y la evidencia de cada campo (`bre.field_evidence`) |
| `metadata` de cada documento (Open Graph y JSON-LD de la página, `site_spider.py::_metadata`) | **Nadie la usa para decidir.** Se guarda y `get_worker_normalization_documents` la devuelve al worker, pero `normalizer.py` solo mira texto, título y URL |
| `rawContent` (HTML o JSON crudo, hasta 2 MB por documento, bucket `bre-raw`) | **Nadie lo descarga.** Solo lo borra la purga por antigüedad de `claim_worker_job` y el borrado de negocio |
| `discoveredSources` (enlaces sociales o de contacto que halló el sitio) | `register_discovered_sources`: se encolan para rastrearlos como fuentes nuevas |
| `pagesProcessed`, `errorCode`, `errorMessage` por fuente | Pantalla de fuentes y `bre-scrape-stall-sweep` |

## 4. Reglas que quedan

- **Un campo que alguien lee no puede salir del catálogo del worker sin avisar**: `tests/features/scraperSinZonas.test.mjs` comprueba que cada clave de las listas de la sugerencia de sedes y del país legal siga en `field_catalog.py`. Si el scraper deja de extraerla, la sugerencia se queda vacía y no hay ningún error.
- **Un campo retirado se agrega a `RETIRED_CONTEXT_FIELD_KEYS`** (y se quita de `field_catalog.py` y de `CONTEXT_FIELD_LABELS`) para que las filas de proyectos viejos no vuelvan a la pantalla ni al AI Brain. La prueba cuenta que los tres puntos de lectura (proyecto, generar, recompilar desde Ajustes) lo apliquen.
- **No confundir** `bre.qualifying_options.location_references` (el «Referencias» que escribe el negocio en una sede, columna viva, validada a 500 caracteres) con `bre.location_references` (tabla de la IA eliminada) ni con la clave `location_references` del scraper.

## 5. Pendiente: lo que decide el dueño

Nada de esto se tocó; cada punto tiene su razón y su riesgo:

1. **Quitar del catálogo del worker los 77 campos sin lector de código** (o solo los de las categorías Marketing, Legal publicado, Contactos y los 7 de FAQs duplicadas). Ganancia: menos tokens de salida en cada análisis (el modelo llena todo el catálogo) y una pantalla de revisión menos larga. Riesgo: no se mide aquí cuánto aportan al AI Brain; probarlo exige correr análisis y generaciones reales (con costo, necesita aprobación).
2. **No mandar al AI Brain los campos `not_found` ni vacíos**: hoy recibe las 100 filas aunque la mayoría esté vacía (`params.fields.map` en `buildOperationalAssetsWithAi`). Es la misma decisión de arriba pero sin tocar el scraper.
3. **Dejar de guardar `metadata` y `rawContent`**: nadie los lee. Pero `rawContent` es la evidencia cruda de lo que el scraper vio (puede importar en una disputa) y `extruct` y `jsonLd` cuestan CPU; decidir si la evidencia se conserva con otra forma.
4. **Las filas `visible_sectors` / `location_references` de `bre.context_fields`**: ya nadie las lee y la función las filtra. Siguen ahí porque son el rastro de lo que el scraper vio en proyectos viejos, y borrarlas no libera casi nada. **La tabla `bre.location_references` ya se borró** (decisión del dueño, 2026-12-22; §1), a cambio de dejar comprobado que el campo «Referencias» que escribe el negocio sí llega al asistente.
5. **Mover o bajar el texto que sigue diciendo «bloque operativo»** en la pregunta frecuente de horarios del normalizador (`La agenda real se confirma en el bloque operativo correspondiente`): ya es genérico, pero conviene releerlo cuando se toque el normalizador.
6. **Corrida real de verificación** (con aprobación y costo): analizar un sitio con sedes y comprobar de punta a punta que marcar una respuesta como sede ofrece las sedes encontradas, y generar un asistente de citas con más de 3 sedes para leer el prompt resultante (ya no pregunta ciudad primero). No se ejecutó: llama a modelos de IA.
