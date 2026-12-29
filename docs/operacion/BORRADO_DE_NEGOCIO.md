# Borrado de un negocio (purga de organización)

| Campo | Valor |
|---|---|
| Estado | 🟢 Vivo |
| Versión | 1.2 |
| Fecha | 2026-12-14 |
| Ámbito | `public.purge_organization_data`, `admin_delete_organization`, `cleanup-expired-trials` |
| Fuentes de verdad | `supabase/migrations/20260812140000_purge_organization_data_root.sql`, `20260812150000_purge_legal_acceptances_by_reference.sql`, `20260813180000_purge_organization_data_catalog.sql` (la lógica completa), `20260820130000_chatwoot_tenant_safe_v2.sql` y `20261120120000_email_campaigns.sql` (el contenedor), `supabase/functions/_shared/organization-purge.ts`, `tests/features/organizationPurgeCoverage.test.mjs` |

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-12 | Primera versión. |
| 1.1 | 2026-11-20 | El contenedor también devuelve las imágenes de las plantillas de correo (bucket `campaign-email-assets`, Campañas por correo). Estructura contenedor + lógica completa documentada en §7. |
| 1.2 | 2026-12-14 | `partner_referrals` bloqueaba el borrado con una llave `restrict`: §4 bis. La llave pasa a `set null`, el nombre del negocio se congela en la fila y la guarda ahora revisa también las llaves bloqueantes. |

## 1. Qué es

Eliminar por completo un negocio de SimpliaLeads: sus datos operativos, de facturación,
sus secretos, sus archivos y su usuario. Hay **dos caminos y una sola función**:

| Camino | Quién lo dispara | Dónde |
|---|---|---|
| Manual | `platform_admin` | `/admin` → Suscripciones → detalle → "Eliminar negocio" (escribir el nombre para confirmar) → acción `admin_delete_organization` de `organization-integrations-api` |
| Automático | cron | `cleanup-expired-trials`, que purga pruebas gratuitas abandonadas o impagas |

Los dos llaman a `public.purge_organization_data(uuid)`. **Cualquier cambio en esa función
afecta a los dos**, y el automático corre solo, sin nadie mirando.

## 2. Qué borra

Todo lo del negocio: tablas de `public` (tenencia, suscripción, facturación, soporte,
canales, campañas, notificaciones), el archivo histórico de `cw.*` (por `organization_id` y
por `chatwoot_account_id`), las tablas en vivo del bot (`n8n_chat_histories`,
`scheduled_appointments`, `n8n_followups_sent`, `n8n_error_logs`), todo `bre.*` por cascada,
los secretos del Vault (`org:<uuid>:*`), los objetos de Storage (`bre-raw`, `bre-catalog`,
`payment-proofs`, `tax-documents`, `support-attachments` y, desde 2026-11-20, las imágenes de
las plantillas de correo en `campaign-email-assets`), y
el usuario de `auth.users` **si ese negocio era su única organización** y no es
`platform_admin`.

Devuelve `jsonb` con forma `{"<bucket>": ["<ruta>", …]}`: SQL no puede borrar objetos de
Storage, así que los devuelve para que la Edge Function los elimine.

## 3. Qué NO borra, a propósito

**La memoria antiabuso.** `trial_identity_registry` conserva la huella del correo. Borrarla
convertiría el borrado de un negocio en un **reset gratuito de la prueba**: quemar el trial,
pedir "bórrenme la cuenta" y volver a registrarse, indefinidamente. Contradice SL-PMO-012.

Lo que sí se arregló es que dejara de ser un huérfano mudo: la fila se marca con
`last_outcome = 'organization_purged'` y se deja un evento en `trial_lifecycle_events`, para
que en `/admin` se vea por qué perdió su organización.

**Para desbloquear ese correo** hay una acción pensada para esto:
`/admin` → Pruebas → "Excepción administrativa" (`admin_reactivate_trial` por email). Sólo
funciona si la fila ya no tiene organización — exactamente el estado en que la deja el purge.

**El referido de partner.** `partner_referrals` guarda el pago al partner que trajo al negocio
(monto, cuenta bancaria, comprobante, decisión). Al borrar el negocio su `organization_id` queda
en null y la fila se conserva, con el nombre del negocio congelado en `organization_name` (§4 bis).

**Chatwoot.** La cuenta del negocio vive en Chatwoot (Cloud o self-hosted) y no se elimina
por API. `cleanup-expired-trials` sí intenta quitar los webhooks de Simplia y, si no puede,
reporta `chatwoot_account_manual_deletion_required`. La cuenta en sí se borra a mano desde el
panel de Chatwoot.

## 4. El bug que originó este documento (2026-08-12)

`purge_organization_data` sólo borraba lo que el grafo de claves foráneas lleva en `CASCADE`.
**Diez tablas cuelgan de `public.organizations` con `on delete set null`**, así que sus filas
no se iban: se quedaban con `organization_id = null`, sin dueño y sin forma de saber a quién
pertenecieron.

En Storage era peor: la función sólo devolvía las rutas de `bre-raw`, y eso era lo único que
la Edge Function borraba. Los comprobantes de pago (`payment-proofs`), los PDF de factura
(`tax-documents`) y los adjuntos de soporte (`support-attachments`) de un negocio eliminado
se quedaban en el bucket para siempre — datos personales de un negocio que ya no existe.

Evidencia en producción, tras eliminar dos negocios de prueba: 2 filas huérfanas en
`trial_identity_registry`, 10 en `trial_lifecycle_events` y 5 en `legal_acceptances`.

**Evidencia de que el arreglo funciona**, al eliminar el negocio de prueba más grande (2026-08-12):
la respuesta devolvió `deletedStorageObjects: 13` repartidos en los cuatro buckets
(`bre-raw` 3, `tax-documents` 3, `payment-proofs` 1, `support-attachments` 6). Con la versión
anterior se habrían borrado únicamente los 3 de `bre-raw`, dejando **10 archivos huérfanos**.
El barrido posterior sobre `public`/`cw`/`bre` devolvió cero filas huérfanas.

**Por qué no lo detectaba nada:** `npm run typecheck` y `typecheck:functions` no leen SQL, y
el camino sólo corre cuando alguien borra un negocio de verdad. Lo cubre ahora
`tests/features/organizationPurgeCoverage.test.mjs`, un test de cobertura al estilo de
`aiRunPurposeParity`: si aparece una tabla nueva que referencia `organizations` con
`set null` y el purge no la resuelve, el test falla.

## 4 bis. Una llave `restrict` impedía borrar cualquier negocio referido (2026-12-14)

**El fallo, en producción.** Al aprobar «Eliminar negocio» para Prodeseg Test, la ejecución de
la aprobación devolvió:

```
update or delete on table "organizations" violates foreign key constraint
"partner_referrals_organization_id_fkey" on table "partner_referrals"
```

`public.partner_referrals` colgaba de `organizations` con `on delete restrict` y el purge nunca
toca esa tabla, así que **ningún** negocio con un referido de partner se podía borrar. La
transacción deshizo todo: nada quedó a medias (se comprobó que el negocio seguía `active`, con
sus conversaciones y miembros intactos), y la solicitud de aprobación quedó en `failed` con su
`execution_error`.

**Por qué la fila no se borra.** `partner_referrals` es el registro del programa de referidos:
datos del partner, su cuenta bancaria, el monto de la recompensa, el comprobante y la decisión
de pago. Es evidencia de dinero que salió, igual que `audit_events`, y tiene que sobrevivir al
borrado del negocio.

**El arreglo** (migración `20261214130000_partner_referrals_survive_org_delete.sql`):

- la llave pasa a `on delete set null`, como las otras diez de ese tipo, y `organization_id`
  deja de ser `not null`;
- la columna nueva `partner_referrals.organization_name` **congela el nombre del negocio**, con
  un disparador `before insert or update` que lo rellena venga de donde venga la escritura. Sin
  eso un referido pagado quedaría sin decir qué cliente trajo ese partner, porque `/admin` →
  Partners resolvía el nombre con un join a `organizations`;
- `partners-api` y `PartnersClient.ts` leen ese nombre congelado cuando el embed no devuelve
  nada, y el correo de decisión al partner ya no consulta el plan si el negocio no existe.

**Por qué no lo detectaba nada.** La guarda `organizationPurgeCoverage` solo miraba las llaves
`on delete set null`, que dejan huérfanos. Una llave `restrict` no deja huérfanos: **impide el
borrado entero**, y nadie la vigilaba. La guarda ahora recorre cada `references organizations(id)`
de las migraciones y falla si alguna es `restrict` o `no action` sin declararse en
`BLOCKING_FK_ALLOWED` (hoy vacío). Se comprobó que falla sin esta migración.

**Evidencia de que el arreglo funciona** (producción, el mismo 2026-12-14, al borrar los 4
negocios que se mudan al entorno de pruebas — Prodeseg Test, Test 100, Test 4 y testpayhone):

| Comprobación | Resultado |
|---|---|
| Aprobaciones `delete_organization` ejecutadas | 4 |
| Negocios restantes | 5, los esperados |
| Referido de Prodeseg Test | conservado: `paid`, US$120, `organization_id` en null y `organization_name = 'Prodeseg Test'` |
| Filas huérfanas en las 116 tablas con `organization_id` de `public`/`cw`/`bre` | **0** del borrado de hoy |

Las 11 huérfanas que sigue habiendo en `trial_cleanup_events` son todas anteriores (la más
reciente del 2026-11-13) y son el caso de §5.3, no de este borrado.

## 5. Hallazgos secundarios (los que costaron tiempo)

### 5.1 `legal_acceptances` no se alcanza por `organization_id`

Esa columna **no se rellena nunca**. Las 5 filas de producción estaban en `null`, incluidas
las de dos negocios vivos: la aceptación se captura ANTES de que exista la organización (en
el checkout público o en el alta de prueba) y nada la vincula después. El vínculo real es el
par `(source, source_reference)`, texto libre sin FK:

```
source = 'checkout'     → source_reference = checkout_intents.id
source = 'trial_signup' → source_reference = trial_registration_requests.id
```

Se descubrió porque la fila del negocio de prueba `sdfsd` **sobrevivió al purge que se
acababa de arreglar**. Corregido en `20260812150000`, resolviendo también por referencia.

**Límite conocido y aceptado:** si la solicitud de prueba ya se borró
(`trial_registration_requests` se vacía al consumirse), la aceptación de un alta por trial
queda inalcanzable desde la organización — no hay ninguna columna que las una. Cerrarlo exige
rellenar `organization_id` al convertir el alta, que es un cambio del flujo de registro, no
de este borrado.

### 5.2 El cambio de contrato tenía DOS llamadores, no uno

La función pasó de devolver `text[]` a devolver `jsonb`. Se actualizó
`organization-integrations-api` y **se olvidó `cleanup-expired-trials`** — el cron, que corre
solo. Habría purgado la base y fallado al limpiar Storage, registrando el fallo en
`trial_cleanup_events` sin que nadie lo mirara.

Por eso el parseo del contrato vive en `supabase/functions/_shared/organization-purge.ts` y
no duplicado en cada función, y por eso `parsePurgeStorageTargets` **acepta las dos formas**
(array legacy y objeto por bucket): la migración y el despliegue de las Edge Functions no son
atómicos entre sí, y un desfase en cualquiera de los dos sentidos no debe dejar el borrado
roto. El test lo verifica en ambos llamadores.

### 5.3 `trial_cleanup_events` referencia la organización SIN clave foránea

Al borrar el negocio, el id queda **colgando** (apuntando a nada), no en `null`. Un barrido
que busque huérfanos por `organization_id is null` no lo encuentra. Además,
`cleanup-expired-trials` inserta su fila de auditoría *después* de purgar, así que esa fila
nace colgada a propósito: es su evidencia de que purgó el negocio X.

Para buscar huérfanos de verdad hay que comparar contra `organizations`, no contra `null`:

```sql
select count(*) from public.<tabla> x
where x.organization_id is not null
  and not exists (select 1 from public.organizations o where o.id = x.organization_id);
```

## 6. Runbook

### Borrar un negocio
1. `/admin` → Suscripciones → abrir el negocio → "Eliminar negocio", escribir el nombre exacto.
2. La respuesta trae `deletedStorageObjects` y `deletedStorageByBucket`. Si viene `warning`,
   un bucket falló: la base ya está limpia, revisar Storage a mano.
3. Si el negocio tenía Chatwoot, borrar su cuenta desde el panel de Chatwoot.

### Verificar que no quedó nada
Barrido sobre toda tabla con `organization_id` en `public`, `cw` y `bre`:

```sql
create or replace function pg_temp.orphan_sweep()
returns table(tabla text, huerfanos bigint)
language plpgsql as $$
declare r record; n bigint;
begin
  for r in
    select c.table_schema s, c.table_name t
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.column_name = 'organization_id'
      and c.table_schema in ('public','cw','bre')
      and tb.table_type = 'BASE TABLE'
  loop
    execute format(
      'select count(*) from %I.%I x where x.organization_id is not null
        and not exists (select 1 from public.organizations o where o.id = x.organization_id)',
      r.s, r.t) into n;
    if n > 0 then tabla := r.s||'.'||r.t; huerfanos := n; return next; end if;
  end loop;
end $$;

select coalesce((select string_agg(tabla||'='||huerfanos, ', ') from pg_temp.orphan_sweep()),
                'NINGUNO') as filas_huerfanas;
```

### Liberar un correo bloqueado para la prueba gratuita
`/admin` → Pruebas → "Excepción administrativa", por email. No borrar la fila de
`trial_identity_registry` a mano: para eso está la acción, y borrarla pierde el rastro.

## 7. Al tocar esta función

- **Son dos funciones.** Desde `20260820130000`, la lógica completa (todos los `delete` y el
  armado de rutas) vive en `purge_organization_data_legacy_20260820`, cuya última versión es
  `20260813180000`. `public.purge_organization_data` es un contenedor que protege las cuentas
  de Chatwoot compartidas y, desde `20261120120000`, lee las rutas de `campaign_email_assets`
  **antes** de llamar a la lógica completa (la cascada borra esa tabla) y las suma al resultado.
  `organizationPurgeCoverage` revisa las dos.
- Es la **misma** para el borrado manual y para el cron de pruebas. Probar los dos.
- Toda tabla nueva que referencie `organizations` con `set null` hay que resolverla en el
  purge o declararla en `DELIBERATELY_PRESERVED` del test, con su motivo.
- **Ninguna llave hacia `organizations` puede ser `restrict` o `no action`**: no deja huérfanos,
  impide el borrado completo (§4 bis). O es `cascade`, o es `set null` resuelta en el purge.
- Si cambia el contrato de salida, actualizar `_shared/organization-purge.ts` y **los dos**
  llamadores, y desplegarlos junto con la migración: entre `db push` y `functions deploy` hay
  una ventana en la que producción tiene la función SQL nueva y las Edge Functions viejas.
- Regenerar `supabase/functions/_shared/database.types.ts` si cambia la firma.
