# Borrado integral de contactos

**Versión:** 1.1

**Fecha:** 2026-10-22

**Superficie:** `Entrar como administrador > Herramientas de Simplia > Borrado de contactos`

**Estado:** implementado en base de datos, Edge Function y aplicación

## 1. Objetivo

Permitir que el equipo interno de Simplia elimine por completo un contacto de
Chatwoot y su estado operativo en SimpliaLeads. Si la persona vuelve a escribir,
Chatwoot y el asistente deben tratarla como un contacto nuevo, sin conversación,
memoria, cita ni calificación anterior.

No existe una modalidad de «borrar solo el historial». El producto expone una
única acción inequívoca: **borrado integral**.

## 2. Dónde vive y quién puede verlo

Es una tarea excepcional de soporte operativo y siempre necesita el contexto de
un negocio concreto. Por eso:

- el equipo entra primero al negocio desde `/admin > Empresas > Entrar como administrador`;
- dentro de esa app aparece el grupo lateral `Herramientas de Simplia`;
- no aparece en `/admin > Operación` ni en la navegación normal del cliente;
- requiere `manage_operations` o `manage_clients`;
- nunca se muestra a `company_admin`, `company_owner` u `operator`;
- el backend toma la organización del encabezado seguro de view-as y no acepta
  un `organizationId` elegido por el navegador para buscar, previsualizar o borrar.

## 3. Flujo de uso

1. Abrir el negocio correcto mediante `Entrar como administrador`.
2. La página carga automáticamente 20 contactos, ordenados de la actividad más
   reciente a la más antigua. El scroll solicita las páginas siguientes.
3. Opcionalmente filtrar dentro de todo el negocio por nombre, correo, teléfono,
   identificador, ID de contacto o ID de conversación de Chatwoot.
4. Seleccionar un contacto. La ficha muestra sus datos y los metadatos de su
   conversación más reciente, pero deliberadamente no carga mensajes.
5. Revisar la vista previa de conversaciones, mensajes, memoria, citas,
   calificación, archivos, datos operativos e intentos de pago alcanzados.
6. Escribir un motivo de al menos 10 caracteres y la confirmación exacta
   `BORRAR <ID_CONTACTO>`.
7. Completar un step-up MFA de un solo uso.
8. Una segunda persona con `approve_critical_action` aprueba o rechaza la
   solicitud en `/admin > Seguridad > Aprobaciones`.
9. Al aprobar, el backend elimina primero el contacto remoto de Chatwoot y solo
   después ejecuta la purga transaccional local y elimina los archivos privados.

El solicitante no puede aprobar su propia solicitud, salvo la excepción global
de bootstrap de único aprobador ya documentada en el RBAC interno.

## 4. Alcance técnico

La acción elimina o desvincula, según corresponda:

- contacto, conversaciones y mensajes sincronizados de Chatwoot;
- memoria del bot en `public.n8n_*` y su archivo histórico operativo en `cw`;
- citas, seguimientos, respuestas de calificación, clasificaciones, asignaciones
  y eventos de estado;
- solicitudes de calificación, handoffs, alertas y archivos privados asociados;
- eventos de Meta CAPI asociados a las conversaciones;
- intentos de pago no finalizados y sus artefactos;
- ingestión cruda, reporting e inventario de conversaciones;
- snapshots con PII dentro de la bitácora de acciones.

El conteo facturable monotónico de SQLs no se reescribe: se conserva como libro
contable agregado, pero se elimina su enlace al evento de calificación borrado.
La auditoría de la acción crítica también se conserva sin copiar nombre, correo,
teléfono ni contenido de conversación en la solicitud de aprobación.

## 5. Protección financiera

La vista previa y la función transaccional bloquean la operación si existen:

- intentos de pago `paid`, `partially_paid` o `refunded`; o
- documentos de venta ya emitidos o numerados.

Esos casos necesitan un proceso legal/contable de anonimización y no se pueden
resolver mediante un reinicio operativo. La comprobación se repite al ejecutar
la aprobación, antes de tocar Chatwoot, y otra vez dentro de la transacción local
para reducir la ventana de carrera entre la solicitud y su aprobación.

## 6. Orden, idempotencia y concurrencia

- Chatwoot se elimina primero mediante
  `DELETE /api/v1/accounts/{account_id}/contacts/{contact_id}`. Un `404` se trata
  como éxito idempotente porque el objetivo remoto ya no existe.
- La purga local toma un advisory lock por organización+contacto y corre en una
  sola transacción.
- `cw.contact_purge_tombstones` conserva solo IDs técnicos y evita que un sync
  que leyó datos antes del DELETE vuelva a insertar el contacto o sus
  conversaciones.
- Una segunda ejecución local devuelve `alreadyPurged=true`.
- Los archivos de Storage se eliminan después del commit y el resultado queda
  incluido en la evidencia de ejecución de la aprobación.

## 7. Auditoría y privacidad

Eventos principales:

- `contact.purge_requested`, riesgo N3;
- `contact.purged`, riesgo N3;
- eventos normales del motor `approval_request.*`.

La solicitud congelada guarda organización, contacto, IDs de conversación y
conteos, pero no nombre, correo, teléfono ni mensajes. La tombstone sigue la
misma regla.

## 8. Verificación

Pruebas locales y remotas:

```sh
node tests/features/adminContactPurge.test.mjs
node scripts/qa/admin-contact-purge-smoke.mjs
npx deno check supabase/functions/organization-integrations-api/index.ts
npm run check
```

El smoke crea dos organizaciones y contactos 100% sintéticos, comprueba el
aislamiento cruzado, listado reciente, búsqueda, ficha sin mensajes y vista
previa, ejecuta la purga, verifica todas las tablas alcanzadas y demuestra
que una inserción atrasada no puede resucitar la identidad. El fixture se elimina
al finalizar incluso si una aserción falla. No llama al DELETE de un contacto real
en Chatwoot.

## 9. Operación y diagnóstico

- Si la aprobación falla antes del DELETE remoto, no cambia nada local.
- Si Chatwoot responde un error distinto de `404`, la purga local no empieza.
- Si el DELETE remoto funciona y la transacción local falla, la solicitud queda
  en estado `failed`; el contacto ya no existe en Chatwoot y el error se debe
  resolver antes de reintentar la purga local.
- Si un archivo de Storage no se puede eliminar, la ejecución devuelve una
  advertencia con el bucket y la ruta afectados; los registros relacionales y la
  memoria ya permanecen eliminados.
- Para investigar una aparente reaparición, revisar primero
  `cw.contact_purge_tombstones` y después `cw.sync_runs`.

