# Evidencia QA de estabilización — 20 de agosto de 2026

**Entorno:** productivo con cinco organizaciones exclusivamente de prueba  
**Ventana ejecutada:** 20 de agosto de 2026, 22:15–23:05 UTC  
**Estado al cierre del día:** pruebas críticas aprobadas; observación de 72 horas en curso  

Este documento no contiene contraseñas, tokens ni secretos. Las credenciales usadas durante la intervención deben rotarse antes de incorporar clientes reales.

## 1. Resultado ejecutivo

Se probaron en vivo los cinco Chatwoot autohospedados, el webhook de SimpliaLeads, Supabase y el dashboard desplegado en Cloudflare. Se encontró y corrigió una incompatibilidad concreta con el formato de webhooks de las versiones autohospedadas de Chatwoot. Después del despliegue, los cinco negocios procesaron altas/bajas de etiquetas en menos de diez segundos y conservaron aislamiento tenant-safe.

También se ejecutó de extremo a extremo un lead real sintético por WebWidget: mensaje entrante, respuesta del bot, cambio automático de etiquetas, visualización en dashboard, transición manual a cita y eliminación en origen. La reconciliación retiró todo el contenido en 9 minutos y 15 segundos y conservó únicamente una tombstone mínima.

## 2. Correcciones aplicadas en producción

Archivo modificado: `supabase/functions/chatwoot-label-webhook/index.ts`.

- Se agregó soporte para eventos `conversation_*` cuya conversación viene serializada en la raíz del JSON, formato observado en las cinco instalaciones autohospedadas.
- Se agregó lectura de `changed_attributes` cuando Chatwoot lo envía como arreglo de objetos.
- Se usa la hora real de `updated_at.current_value` para `occurred_at`, en lugar de confundirla con la fecha de creación de la conversación.
- Se aceptan tipos de mensaje textuales `incoming` y `outgoing`, además de los valores numéricos `0` y `1`.
- Se mantuvieron la resolución por integración/organización, la validación del account ID y las claves idempotentes tenant-safe.

La Edge Function fue desplegada en el proyecto productivo y el empaquetado remoto terminó correctamente.

### Corrección adicional descubierta por el lint remoto

El control final `supabase db lint --linked --level error` detectó tres problemas y permitió corregirlos antes del cierre:

- se retiraron `cw.refresh_dashboard_discovery(bigint)` y `cw.prune_dashboard_settings_labels(bigint)`, dos RPC legacy ya revocadas y sin callers que todavía asumían un `account_id` global;
- `public.cleanup_stale_checkout_requests()` dejó de usar una tabla temporal que el analizador no podía resolver;
- se confirmó que Supabase bloquea correctamente el borrado SQL directo de `storage.objects`; la limpieza se trasladó a `cleanup-expired-trials`, que usa `supabase.storage.from(bucket).remove(paths)` y después anonimiza la base;
- se retiró el cron SQL roto `cleanup-stale-checkout-requests`; queda un único cron `cleanup-expired-trials`, autenticado mediante service role;
- la Edge Function corregida fue desplegada y la RPC se probó dentro de una transacción con rollback.

Resultado final del linter remoto: **cero errores** en los esquemas `bre`, `cw`, `extensions` y `public`.

## 3. Paridad final de inventario

| Organización QA | Account ID operativo | Chatwoot | `cw.conversations_current_v2` | Último sync |
|---|---:|---:|---:|---|
| QA1 | 1 | 4 | 4 | `success`, inventario completo |
| QA2 | 3 | 3 | 3 | `success`, inventario completo |
| QA3 | 4 | 3 | 3 | `success`, inventario completo |
| QA4 | 2 | 4 | 4 | `success`, inventario completo |
| QA5 | 5 | 3 | 3 | `success`, inventario completo |

Observación importante: el número que aparece en la URL entregada por un usuario no siempre era la cuenta operativa del negocio. QA2, QA3, QA4 y QA5 usan respectivamente los account IDs 3, 4, 2 y 5. El registro de integraciones de SimpliaLeads ya apuntaba a esos valores correctos.

La evidencia de las 23:00 UTC mostró en los cinco casos:

- `status=success`;
- `error_message=null`;
- `inventory_complete=true`;
- `scan_complete=true`;
- diez etiquetas estándar descubiertas por organización;
- cero diferencias no explicadas entre Chatwoot y el modelo nuevo.

## 4. Prueba de etiquetas y tiempo real

Se creó temporalmente la etiqueta `codex_e2e_20260820` en las cinco cuentas y se añadió y retiró sin reemplazar las etiquetas originales.

| Organización QA | Latencia observada del evento corregido |
|---|---:|
| QA1 | 1,212 s |
| QA2 | 0,553 s |
| QA3 | 0,547 s |
| QA4 | 0,573 s |
| QA5 | 0,571 s |

En QA4 también se verificó por navegador que una etiqueta desconocida aparecía como badge y filtraba el listado de conversaciones sin despliegue adicional. Después de la prueba:

- la etiqueta temporal fue eliminada de las cinco instalaciones;
- no queda en los catálogos `cw.label_catalog` ni `cw.label_catalog_v2`;
- las diez etiquetas operativas de cada organización permanecen intactas.

## 5. Prueba E2E de chatbot y dashboard

Se utilizó el WebWidget real de QA4, sin simular escrituras directas en la base.

1. El visitante inició una conversación y envió un mensaje sintético.
2. El evento llegó a Supabase aproximadamente un segundo después.
3. El bot respondió y aplicó `bienvenida`.
4. Tras la respuesta del visitante, el bot continuó y cambió la etapa a `interesado`.
5. La conversación apareció en el dashboard y sobrevivió a recarga.
6. La etiqueta dinámica se mostró y funcionó como filtro.
7. Al pasar el lead sintético a `cita_agendada`, el dashboard mostró:

   - **Hitos acumulados:** el lead permaneció contado como calificado y también como cita;
   - **Etapa actual:** dejó de contar como calificado y pasó a cita.

Esto reproduce y aclara la discrepancia de las capturas originales: ambos números son válidos, pero corresponden a dos preguntas distintas. El modo predeterminado queda en Hitos acumulados.

## 6. Prueba de eliminación y tombstone

La conversación sintética QA4 `#16` se eliminó de Chatwoot por su endpoint administrativo a las **22:50:52,028 UTC**. La versión de la interfaz de agente probada no muestra una acción de eliminación de conversación en su menú; el endpoint genera el mismo caso de ausencia en origen que debe detectar SimpliaLeads.

| Momento | Evidencia |
|---|---|
| 22:55:05 UTC | Primer inventario completo: `consecutive_missing_scans=1`; la conversación todavía se conserva por seguridad |
| 23:00:06,631 UTC | Segundo inventario completo: se crea la tombstone y se ejecuta el borrado |
| Tiempo total | **9 min 14,6 s**, dentro del SLO de 10 minutos |

Resultado después de la segunda pasada:

- `cw.conversations_current_v2`: 0 filas para la conversación;
- `cw.messages_v2`: 0 filas, se retiraron 7 mensajes;
- `cw.conversation_label_events_v2`: 0 filas, se retiraron 4 eventos;
- `cw.raw_ingest_v2`: 0 filas, se retiraron 24 payloads;
- `cw.conversation_source_tombstones`: 1 fila mínima con razón `missing_from_complete_inventory`;
- dashboard QA4: volvió a 3 leads del período, 1 calificado acumulado y 2 citas;
- pestaña Conversaciones QA4: volvió a 3 resultados del período y ya no muestra el lead sintético.

La tombstone no contiene texto de mensajes, nombre, teléfono, correo ni payload de Chatwoot.

## 7. Aislamiento multiempresa

Se enviaron mensajes privados sintéticos a conversaciones con el mismo ID numérico en distintas instalaciones. Cada mensaje se guardó con su propia combinación `organization_id + chatwoot_message_id + chatwoot_conversation_id`; ninguno sobrescribió datos de otro negocio.

Al terminar se eliminaron las cinco notas de Chatwoot y se verificó cero residuo del marcador sintético en:

- `cw.messages` y `cw.messages_v2`;
- `cw.raw_ingest` y `cw.raw_ingest_v2`;
- payload y preview de `cw.conversations_current_v2`.

## 8. Verificaciones de código y navegador

`npm run check` aprobó el 20 de agosto:

- TypeScript de la SPA;
- lint Deno de 62 archivos;
- chequeo completo de tipos de 19 Edge Functions;
- todas las pruebas unitarias de dominio, aplicación, features e infraestructura;
- build Vite de producción (3.545 módulos).

El worker Onboarding BRE también se probó en el runtime declarado por su contenedor: **Python 3.12**, dependencias de `requirements.txt` y `PYTHONPATH=/worker`. Resultado: **30 pruebas aprobadas en 10,42 s**. La primera recolección con un volumen de Windows no incorporó `/worker` al path y produjo solo errores de importación; se corrigió el comando de ejecución y no hubo fallos funcionales.

El navegador automatizado recorrió login, dashboard, cambio de modo KPI, conversaciones y filtro de etiqueta. La consola de SimpliaLeads terminó con **0 errores y 0 warnings**. Chatwoot QA4 mostró un único `404` en `/enterprise/api/v1/accounts/2/limits`; corresponde a una consulta de funcionalidades Enterprise en una instalación self-hosted y no afectó los flujos probados.

El Worker de Cloudflare respondió HTTP `200` en el control final de las 23:31 UTC.

### Prueba RLS negativa con sesiones reales

Se autenticaron dos usuarios reales de la app, QA4 y QA5, y se consultó directamente el REST de `cw.conversations_current_v2` con sus JWT:

| Sesión | Filas propias visibles | Organizaciones distintas visibles | Consulta explícita al otro negocio |
|---|---:|---:|---:|
| QA4 | 4 | 1 | 0 filas |
| QA5 | 3 | 1 | 0 filas |

La prueba de lectura cross-tenant quedó aprobada. Falta todavía una prueba negativa de escritura diseñada para no tocar datos reales y la certificación del mecanismo platform-admin view-as.

## 9. Limpieza QA realizada

- conversación WebWidget sintética eliminada;
- contacto huérfano sintético eliminado;
- cinco etiquetas temporales eliminadas;
- cinco notas privadas temporales eliminadas;
- cero marcador `CODEX_E2E_PRIVATE_20260820` en las tablas operativas verificadas;
- se conserva solamente la tombstone técnica de la conversación eliminada, como exige el diseño.

## 10. Qué sigue pendiente

No se declara finalizada la estabilización hasta completar:

1. la observación automatizada hasta el domingo 23 de agosto;
2. compra y verificación de Supabase Pro;
3. rotación de todas las credenciales compartidas y MFA administrativo;
4. automatización del backup externo nocturno y restauración completa DB + Storage en proyecto aislado;
5. prueba negativa RLS de escritura y prueba de view-as del platform admin; la lectura cross-tenant QA4↔QA5 ya fue aprobada;
6. fallos controlados de paginación, `429`, `500`, timeout e inventario parcial;
7. E2E de los módulos no cubiertos en esta sesión: seguimiento, importación, venta manual, onboarding, asistente, integraciones, campañas, reportes, ayuda, facturación, pagos, admin y view-as;
8. certificación específica del transporte Telegram en las cinco cuentas.

Para Telegram no hace falta compartir el acceso personal del usuario. Basta con enviar un mensaje único de prueba a cada bot conectado e indicar la hora aproximada; SimpliaLeads puede verificar por API y base que llegó al tenant correcto, que respondió el bot, que cambió etiquetas y que se reflejó en el dashboard.

## 11. Monitoreo activo

La automatización existente **Observación 72h SimpliaLeads** quedó ampliada y activa cada seis horas. Vigila paridad 4/3/3/4/3, syncs completos, webhooks recientes, tombstones inesperadas, señales cross-tenant, Workers, asesor de Supabase, activación de Pro y estado del backup externo. Es estrictamente de solo lectura y emitirá el resumen final al terminar la ventana.
