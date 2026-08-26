# Evidencia QA — Test 4 · Muebles Valencia (flujo reuniones)

**Fecha:** 2026-08-25
**Negocio:** Test 4 Leads SaaS · Muebles Valencia (`organization_id 00010130-9d58-41fa-a394-411feb942458`,
`bre_project_id 2cd01495-ebfb-4262-834d-e96021f3ea04`)
**Objetivo:** `meetings` (reuniones online, no cita presencial) · **Sin árbol de preguntas filtro configurado**
(0 filas en `bre.qualifying_questions`) · Catálogo: 5 muebles (Sofá modular Milano, Mesa de comedor Roble
Nórdico, Armario empotrado a medida, Proyecto de interiorismo, Montaje a domicilio) · Canal: Telegram · Cuenta
Chatwoot 2.
**Ver también:** `docs/operacion/EVIDENCIA_QA_REPARTO_PRODUCTO_TEST3_2026-08-25.md` §6 (misma sesión, mismos
3 bugs corregidos, contexto completo de metodología).

Este documento recoge la primera verificación real de Test 4 — nunca se había probado ni regenerado su
prompt/matcher desde que se creó (v16, 2026-08-18, anterior a toda la reclasificación SQL, el árbol de
preguntas filtro y la auditoría del 2026-08-24/25).

---

## 1. Regeneración del bot

`scripts/regenerate_bot_version.mjs gerencia+test4@simpliaconsulting.com 2cd01495-ebfb-4262-834d-e96021f3ea04`
— candidato creado y publicado como **v17** (`bre.prompt_versions`/`bre.matcher_versions`, ambos
`published_at 2026-08-25 21:00:15`). Verificado por SQL antes de probar nada de comportamiento conversacional.

## 2. Hallazgo crítico: el bot no contestaba nada

El primer intento de conversación no obtuvo respuesta en 120s. Verificado en `n8n`: las ejecuciones sí
corrían y terminaban en `success` en 3-5 segundos (mucho más rápido que un turno real con LLM), pero se
cortaban justo después de `QUALIFYING_BLOQUEANTE_NODES` — nunca llegaban a `RAG_GATE` ni a `BOT_OPENAI_CHAT`.

**Causa:** `QUALIFYING_BLOQUEANTE_NODES` (nodo del §47, añadido esa misma tarde por otra sesión) es un SELECT
en Postgres que devuelve 0 filas cuando el negocio no tiene preguntas bloqueantes (el caso de Test 4, que no
tiene ningún árbol). Sin `alwaysOutputData: true`, n8n no propaga ningún item cuando la consulta devuelve 0
filas, así que TODO lo que sigue en la cadena nunca se ejecuta — el bot queda mudo, sin ningún error visible
(la ejecución reporta `success`).

**Impacto real verificado:** se comprobó por SQL que ningún negocio REAL (no de prueba) en producción carecía
de una pregunta bloqueante durante la ventana de exposición (~90 minutos desde que se desplegó el §47), así
que el impacto en clientes reales fue cero — pero cualquier negocio nuevo que activara este flujo sin árbol,
o con árbol sin preguntas bloqueantes, se habría quedado sin bot funcional.

**Fix:** `alwaysOutputData: true` en `QUALIFYING_BLOQUEANTE_NODES`, mismo patrón ya usado por `RAG_SEARCH`
para el caso "sin catálogo". Aplicado y verificado en los dos workflows
(`scripts/n8n_fix_qualifying_bloqueante_silences_bot.mjs`). Confirmado con una conversación nueva justo
después del fix: el bot volvió a responder con normalidad.

## 3. Conversación real — escenarios verificados (memoria intacta, un solo proceso)

| Turno | Mensaje | Resultado |
|---|---|---|
| 1 | "Hola, buenas tardes" | Bienvenida normal, `bienvenida` |
| 2 | "Me interesa" | Respuesta genérica pidiendo más detalle — **NO marca `interesado`** (interés ambiguo, sin intención comercial explícita) |
| 3 | "¿En qué ciudad están ubicados?" | Responde con las 2 sedes reales (Móstoles/Madrid, Silla/Valencia) — **NO marca `interesado`** |
| 4 | "Hola, mi nombre es Laura Mendez, me interesa el Sofá modular Milano, quiero que me llamen para coordinar" | Pide correo y ciudad para poder coordinar la reunión — matched_template `PLANTILLA_DATOS_REUNION` → **`interesado` SÍ se aplica** (`sql_reason: "Intencion comercial explicita detectada"`) |

Confirma el mismo comportamiento ya verificado en Test 3 (interés ambiguo y preguntas de ubicación NO
inflan el SQL count; intención comercial explícita SÍ lo hace), esta vez en un negocio **sin árbol de
preguntas filtro** — `PLANTILLA_LEAD_CALIFICADO` correctamente NUNCA aparece (está gateada en
`hasQualifyingTree`), confirmando que el gate funciona en ambas direcciones.

## 4. Reunión completa de punta a punta — verificado

Conversación real, memoria intacta en un solo proceso (Marta Sol, conversación 14): interés explícito en un
producto real del catálogo ("Sofá modular Milano") → el bot pide ciudad/país para resolver zona horaria →
correo electrónico → fecha y hora en lenguaje natural ("El próximo martes a las 10am") → confirmación real:

> ✅ 📅 Listo, Marta Sol. Su reunión ha sido registrada correctamente.
> martes, 1 de septiembre de 2026 a las 10:00, hora de Quito, Ecuador · Para el equipo: 2026-09-01 a las
> 17:00, hora del negocio · Plataforma: Google Meet · Invitación enviada a marta.sol@example.com

Verificado por SQL: fila real en `scheduled_appointments` (`17:00:00`, `status='scheduled'`, `product='Sofa
modular Milano'` — canonicalizado correctamente contra el catálogo), etiquetas finales `{cita_agendada,
interesado}` (nunca se pierde el `interesado`, gracias al fix de `N8N_WORKFLOW.md §49`), y
`lead_sql_classifications`/`lead_appointment_status_events` con la secuencia completa
`interesado → pending_data → scheduled`.

## 5. Qué queda pendiente para Test 4

- No se probó la fuga parcial de instrucción interna (§6.3 del documento de Test 3) específicamente en
  reuniones — es la misma cadena de prompt compilado, así que es razonable esperar el mismo comportamiento,
  pero no se confirmó directamente en este negocio.
- No se verificó el envío real de los 2 correos (cliente + negocio) ni la creación real del evento de
  Calendar más allá de lo que el propio mensaje de confirmación reporta — verificar el buzón/calendario real
  queda fuera del alcance de esta sesión.

## 5. Estado dejado en Test 4

Las 4 conversaciones de prueba (11, 12, 13 y la que quedó esperando la ejecución 23360) se dejan tal cual,
sin borrar — son de prueba, sirven de evidencia histórica.
