# Despliegue de la prueba gratuita

Este flujo es aditivo. Los checkouts prepagados existentes conservan
`checkout_kind = legacy_prepaid_signup`; solamente `/register` crea nuevas
altas de prueba.

> **Actualizado 2026-08-06 (SL-PMO-012)**: desde esa fecha `/register` ya NO
> pide RUC ni ningún identificador fiscal — la llave antifraude es el correo
> normalizado (con canonización `googlemail.com` → `gmail.com`), reforzada
> por una lista de dominios desechables, un límite por IP y Cloudflare
> Turnstile opcional. Cualquier mención de "RUC" o `ruc_fingerprint` en las
> secciones de abajo describe el diseño **anterior** a ese cambio; el diseño
> vigente está en `docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md`.
> El resto de este runbook (orden de despliegue, banderas de seguridad,
> pruebas de limpieza) sigue vigente sin cambios.

## Protecciones iniciales

La migración deja estas dos protecciones activas:

- `free_trial.enabled = false`: `/register` no acepta nuevas pruebas.
- `free_trial.cleanup_audit_only = true`: el cron detecta y audita candidatos,
  pero no reclama ni purga organizaciones.

La oferta pública también exige `legal_version_approved = true`. Por lo tanto,
habilitar solamente `enabled` no es suficiente para abrir el registro.

## Orden de despliegue

1. Crear un valor aleatorio y estable de al menos 32 bytes para
   `TRIAL_IDENTITY_PEPPER`. Guardarlo únicamente como Supabase Secret.

   ```sh
   npx supabase secrets set TRIAL_IDENTITY_PEPPER=<valor-seguro>
   ```

   No rotarlo sin implementar doble lectura de fingerprints anteriores.

2. Aplicar, en este orden:

   - `20260724160000_free_trial_lifecycle.sql`
   - `20260724161000_free_trial_cleanup_cron.sql`

3. Desplegar las funciones modificadas/nuevas:

   - `payments-onboarding-api`
   - `organization-integrations-api`
   - `cleanup-expired-trials`
   - `chatwoot-proxy`
   - `meta-capi`
   - `meta-campaign-insights`
   - `generate-ai-report`
   - `send-billing-reminders`

4. Confirmar que Vault tiene la llave con que entran los cron
   (`public.cron_service_headers()`, migraciones `20261211120000` y
   `20261224130000`): `cron_service_key`, la `sb_secret_…` del proyecto. No
   hay respaldo: sin ella, cada cron falla con «Falta Vault secret
   cron_service_key». `cleanup-expired-trials` la comprueba con
   `verifyServiceCaller`, que solo acepta la llave exacta; la llave pública
   del navegador (`anon` o `sb_publishable_…`) se rechaza.

5. Ejecutar `supabase/scripts/whitebox_billing_invariants.sql`. El resultado
   válido es cero filas. Antes de validar las restricciones `NOT VALID` de
   n8n, corregir cualquier fila histórica sin `organization_id` o
   `bre_project_id`.

6. Crear una organización efímera y recorrer:

   - registro y confirmación;
   - onboarding;
   - solicitud de activación;
   - fallo de sincronización (no debe iniciar las 120 horas);
   - sincronización correcta (debe iniciar una sola vez);
   - checkout de conversión por transferencia;
   - revisión, rechazo y nueva gracia;
   - aprobación y creación única de suscripción, perfil y documento fiscal.

7. Probar limpieza sin borrar:

   ```json
   {
     "audit_only": true
   }
   ```

   La respuesta debe indicar `auditOnly: true` y `wouldPurge: true` para el
   candidato sintético. Revisar también `trial_cleanup_events`; sus detalles no
   deben contener RUC, correo ni otra PII legible.

8. Aprobar jurídicamente el documento `SL-LEGAL-TRIAL` vigente y registrar esa
   aprobación operativa:

   ```sql
   update public.billing_settings
   set value = jsonb_set(value, '{legal_version_approved}', 'true'::jsonb, true),
       updated_at = now()
   where key = 'free_trial';
   ```

9. Desplegar el frontend y habilitar nuevas altas:

   ```sql
   update public.billing_settings
   set value = jsonb_set(value, '{enabled}', 'true'::jsonb, true),
       updated_at = now()
   where key = 'free_trial';
   ```

10. Mantener la limpieza en auditoría hasta verificar el primer candidato
    sintético completo. Después activar el purgado automático:

    ```sql
    update public.billing_settings
    set value = jsonb_set(value, '{cleanup_audit_only}', 'false'::jsonb, true),
        updated_at = now()
    where key = 'free_trial';
    ```

## Verificaciones de aceptación

Una prueba no convertida no debe tener filas en
`organization_subscriptions` ni `organization_billing_profiles`. Una
conversión debe tener exactamente una de cada una, un pago aprobado y un
`tax_documents` asociado.

El reloj de onboarding se calcula desde `auth.users.email_confirmed_at`. Una
cuenta creada que nunca confirma se convierte en candidata a limpieza a las
24 horas. La espera `activation_pending` no consume onboarding. La prueba
empieza solamente después de que `admin_save_chatwoot_credentials` obtiene una
sincronización dirigida exitosa.

Un pago `pending_review` nunca puede ser reclamado por limpieza. Si se envía
durante las 120 horas, el dashboard sigue operativo hasta el vencimiento. Si
se rechaza o se solicita información, la nueva gracia termina 25 horas después
del mayor valor entre el momento de revisión y el fin de la prueba.

PayPhone sigue siendo un primer cobro no tokenizado. La tarjeta solamente se
muestra cuando `active_payment_provider.online` contiene `payphone`.

## Diferenciación trial vs pagado (SL-PMO-011)

El onboarding y el prompt del bot son idénticos en trial y en pagado — no
verificar diferencias ahí. Lo que sí debe confirmarse, con una organización
real en `plan_tier = 'trial'` (`select public.organization_plan_tier(id) from
organizations`):

- Agendar una cita/reunión por chat: el bot confirma, crea el evento de
  Google Calendar y envía los dos correos (lead + negocio) con normalidad,
  pero `select count(*) from public.scheduled_appointments where
  bre_project_id = '<project>'` **no aumenta** y no sale ningún evento a Meta
  CAPI. Ver `N8N_WORKFLOW.md §17` para el detalle del corte
  (`TRIAL_PERSIST_GATE`).
- Tendencias → tabla de Meta Ads Insights bloqueada con candado.
  `/integraciones` → pestaña "Meta Ads y CAPI" bloqueada con candado, **y el
  403 real del backend**: `save_config` de `meta-campaign-insights` y
  `save_config`/`test_event` de `meta-capi` deben rechazarse aunque se llamen
  desde devtools (SL-PMO-014). `get_config` y `revoke_token` siguen abiertos a
  propósito. Mover un lead a mano no dispara eventos CAPI.
  (El acordeón "Configurar API CAPI" de Seguimiento ya no existe.)
- `/integraciones`: Telegram conectable (tope de 1 — un segundo intento debe
  rechazarse con 403 desde el backend, no solo desde la UI); Sitio web
  bloqueado con candado + CTA a `/ajustes/elegir-plan`.
- Asistente de Ventas: "Disponibilidad del asistente" (kill switch + horario) funciona
  con normalidad; "Configuración del asistente" bloqueada — un intento
  directo de `publish_prompt_version`/`update_bot_settings_module` contra
  `onboarding-bre-api` debe devolver 403.
- Panel de conversación (en las **tres** pestañas que muestran el historial:
  Conversaciones, Seguimiento y Calidad): el historial se ve completo, pero
  el composer aparece bloqueado y no hay forma de cambiar el estado ni de
  marcar "Seguimiento manual". **Prueba de seguridad obligatoria**: llamar a
  mano `POST chatwoot-proxy { method:"POST",
  path:"/conversations/<id>/messages", data:{...} }` con el JWT del usuario
  en prueba debe devolver **403** — el candado de la UI no cuenta como
  verificación. Ver `docs/conversaciones/PANEL_DE_CONVERSACION.md`.
- Al convertir la prueba a pago (`organization_subscriptions` pasa a
  `active`), las cinco superficies de arriba deben desbloquearse sin
  necesidad de reconectar nada — `organization_plan_tier` se resuelve en
  vivo, no queda cacheado.

Ver `docs/business/SL-PMO-011_...md` para la matriz completa,
`docs/integraciones/CANALES_DE_CHATWOOT.md` para el runbook de
canales y `docs/conversaciones/PANEL_DE_CONVERSACION.md` para el panel de
atención.

## Monitoreo

`trial_lifecycle_events` permite medir:

- `trial_registration_created`
- `trial_account_created`
- `onboarding_started`
- `activation_requested`
- `activation_sync_failed`
- `trial_started`
- `payment_submitted_for_review`
- `converted_to_paid`
- `registration_abandoned`
- `trial_purged`

`trial_cleanup_events` registra candidatos de auditoría, resultados de purga y
fallos usando únicamente fingerprints y códigos técnicos.

## Pausa segura

Para detener nuevas altas y cualquier eliminación sin revertir migraciones:

```sql
update public.billing_settings
set value = jsonb_set(
        jsonb_set(value, '{enabled}', 'false'::jsonb, true),
        '{cleanup_audit_only}', 'true'::jsonb, true
    ),
    updated_at = now()
where key = 'free_trial';
```
