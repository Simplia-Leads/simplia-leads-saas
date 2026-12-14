# Solicitud gerencial: Supabase Pro para SimpliaLeads

**Versión:** 2.1 · **Fecha:** 9 de diciembre de 2026
**Pedido:** aprobar el plan Pro de Supabase, **US$35 al mes**.
**Para qué:** respaldos, capacidad y un entorno de pruebas.

## 1. Resumen

Supabase es donde vive SimpliaLeads: la base de datos con la información de todos los clientes, los inicios de sesión y los procesos automáticos. Hoy está en el plan gratuito.

Se pide aprobar el plan Pro, **US$35 al mes, casi fijo**. Cierra tres riesgos que existen hoy:

1. **Producción no tiene ningún respaldo.** Si se borra o se daña algo, no hay de dónde recuperarlo.
2. **La base ya se quedó sin recursos.** El 2026-12-01 se saturó y la app se cayó para todos los clientes, y el plan gratuito no deja agrandar el servidor.
3. **No hay dónde probar.** Cada cambio se prueba en producción, donde están los clientes reales.

## 2. Estado comprobado (2026-12-09)

| Tema | Estado | Evidencia |
|---|---|---|
| Respaldos de Supabase | **Ninguno.** El plan gratuito no los incluye | [Documentación de respaldos](https://supabase.com/docs/guides/platform/backups) |
| Respaldo externo propio | **Nunca se ejecutó.** `.github/workflows/supabase-offsite-backup.yml` solo arranca a mano y no tiene ninguna corrida | `gh run list --workflow supabase-offsite-backup.yml` sin resultados |
| Recuperación al minuto (PITR) | No activa | — |
| Tamaño de la base | 167 MB, con un tope de 500 MB | `pg_database_size` |
| Servidor | Nano: 0,5 GB de memoria; no se puede agrandar en el plan gratuito | — |
| Capacidad | El 2026-12-01 la base se saturó y la app se cayó para todos | [Incidente](../operacion/INCIDENTE_SATURACION_BD_2026-12-01.md) |
| Dónde se prueban los cambios | En producción, con los clientes reales | [Entorno de pruebas](../operacion/ENTORNO_DE_PRUEBAS.md) |

## 3. Qué se compra y cuánto cuesta

| Concepto | US$ al mes |
|---|---:|
| Plan Pro, para toda la organización | 25 |
| Servidor de producción (Micro, 1 GB) | 10 |
| Servidor del proyecto de pruebas (Micro, 1 GB) | 10 |
| Crédito de cómputo que trae Pro | −10 |
| **Total** | **35** |

**Cómo se cobra:**
- **El plan:** 25 fijos, por adelantado.
- **Los servidores:** cada proyecto es un servidor propio, cobrado por hora a mes vencido. Por eso el total varía unos centavos según los días del mes.
- **El uso no se cobra aparte** mientras el tope de gasto esté encendido, y en Pro viene encendido. Eso incluye tráfico, usuarios, archivos y disco. Si se pasa de lo incluido, Supabase avisa y restringe en vez de cobrar.
- **Lo incluido en Pro:**
  - para toda la organización: 250 GB de tráfico, 100 000 usuarios activos y 100 GB de archivos;
  - por proyecto: 8 GB de disco.
- **Forma de pago:** tarjeta de crédito, en dólares, cobrada desde Singapur, así que la tarjeta debe aceptar pagos internacionales. Los impuestos dependen de la dirección de facturación y salen aparte en la factura.
- **Antes de crear el proyecto de pruebas** son US$25: el crédito cubre el servidor de producción.
- **Cómo crece:** por escalones del servidor de producción, no por cliente. Small sube el total a 40 y Medium a 85. Se cambia en minutos, cobrado por hora, solo cuando la base lo pida.

## 4. Qué resuelve

1. **Respaldos diarios administrados**, con 7 días de retención, a partir del primer día. Solo cubren la base de datos; los archivos de Storage van aparte (ver §6).
2. **Capacidad:**
   - producción pasa de Nano a Micro al mismo precio, con el doble de memoria;
   - puede subir a Small o Medium en minutos;
   - el tope de la base sube de 500 MB a 8 GB;
   - los proyectos de Pro nunca se pausan.
3. **Entorno de pruebas:** un segundo proyecto, aparte de producción, con los negocios de prueba (Prodeseg Test, Test 100, Test 4 y testpayhone). Todo cambio se prueba ahí primero. A producción solo van directo los arreglos urgentes; lo demás sube cuando el dueño dice «a producción». Lo primero que se probará ahí es el cambio grande: una etiqueta por conversación, bandejas nuevas y aprobaciones.

## 5. Por qué no hacerlo gratis

Supabase permite hasta dos proyectos gratis por persona, contando todas las organizaciones donde esa persona es dueña o administradora. Así que el proyecto de pruebas podría intentarse en el plan gratuito. No se recomienda:

- **Los límites del plan gratuito son de toda la organización.** Lo que gaste pruebas se descuenta de lo de producción. Si se superan, Supabase restringe todos los proyectos de la organización, producción incluida: pausa, solo lectura o error 402.
- **Un proyecto gratuito se pausa** tras 7 días con poca actividad, y el de pruebas se usará a ratos.
- **Producción seguiría** sin respaldos y sin poder agrandar el servidor.
- **No se pueden mezclar** proyectos gratis y pagados en una misma organización.

## 6. Lo que Pro no resuelve, y lo que no se compra ahora

- **Archivos de Storage:** los respaldos diarios no los incluyen. Conviene igual un respaldo externo propio como segunda capa. Para activar el programado de `supabase-offsite-backup.yml` faltan sus credenciales dedicadas y una prueba de restauración.
- **PITR**, la recuperación al minuto: unos US$100 al mes con 7 días. No se compra ahora; el respaldo diario alcanza.
- **Small para producción:** US$5 más al mes, un total de 40. Es opcional y se decide con las métricas reales ([capacidad](../architecture/ESCALABILIDAD_Y_CAPACIDAD.md) §4).
- **Lo demás del entorno de pruebas:**
  - n8n y Chatwoot de pruebas: US$0, porque van en el mismo servidor de Vultr. Antes se mide si la memoria alcanza; si no, agrandar ese servidor sí costaría más.
  - OpenAI de pruebas: según uso, con un tope mensual (por ejemplo, US$20).

## 7. Pasos después de aprobar

1. **Quien paga pasa la organización «Simplia Leads SaaS» a Pro:** *Billing → Change subscription plan → Pro*, con la tarjeta. Son US$25 al mes, y Supabase muestra el monto antes de confirmar. El tope de gasto (*Spend Cap*) viene encendido y se deja así.
   - Solo un *Owner* o un *Administrator* de la organización puede cambiar el plan o la tarjeta. A quien no tenga acceso, se le invita como *Administrator*.
2. **Comprobar los respaldos:** en *Database → Backups* ya deben aparecer los respaldos diarios.
3. **Crear el proyecto de pruebas** ([`ENTORNO_DE_PRUEBAS.md`](../operacion/ENTORNO_DE_PRUEBAS.md) §7, Fase 2).
   - La tarjeta queda guardada en la organización, y los US$10 de su servidor se le cobran solos.
   - En una organización Pro no puede haber proyectos gratis, por eso este cuesta.
   - Los 25 del plan se cobran al mejorar; los servidores, en la factura siguiente. Por eso el primer mes puede salir distinto de 35.
4. **Producción, de Nano a Micro**, de noche (*Project Settings → Compute and Disk*): mismo precio y unos minutos de reinicio.
5. **Subir `database_limit_mb` a 8 GB**, para que el monitor de capacidad avise contra el tope nuevo ([retención y capacidad](../operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md)).

## 8. Fuentes

Documentación oficial de Supabase, consultada el 2026-12-09:
- [About billing](https://supabase.com/docs/guides/platform/billing-on-supabase)
- [Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq)
- [Project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)
- [Database backups](https://supabase.com/docs/guides/platform/backups)

También se consultó producción en vivo el mismo día.

## Control del documento

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-08-21 | Pedido de Supabase Pro por los respaldos (US$25 al mes) |
| 2.0 | 2026-12-09 | US$35 al mes: suma la capacidad (incidente del 2026-12-01) y el proyecto de pruebas, por qué no hacerlo gratis y el estado comprobado de los respaldos |
| 2.1 | 2026-12-09 | Pasos: quién puede pagar (*Owner* o *Administrator*), la tarjeta guardada que paga el proyecto de pruebas y por qué el primer mes puede salir distinto |
