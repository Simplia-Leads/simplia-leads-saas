# Solicitud gerencial: Supabase Pro y respaldos de SimpliaLeads

**Fecha:** 21 de agosto de 2026  
**Sistema:** SimpliaLeads  
**Ambiente evaluado:** Producción actual con cuentas QA  
**Objetivo:** aprobar la compra minima necesaria para operar con respaldo administrado y menor riesgo operativo

## 1. Resumen ejecutivo

Hoy SimpliaLeads **no cuenta todavia con backups administrados activos de Supabase** y **tampoco tiene automatizado el respaldo externo nocturno fuera del servidor principal**.  

En otras palabras, la afirmacion "copias de seguridad programadas fuera del servidor principal" **todavia no aplica como capacidad operativa cerrada** al estado actual del sistema.

La compra minima recomendada en esta fase es **solo Supabase Pro**.

No se solicita por ahora:

- Compute Small
- PITR (Point-in-Time Recovery)
- Cloudflare Workers Paid
- Cloudflare R2 pago
- GitHub Actions pago adicional

## 2. Que existe hoy y que falta

| Tema | Estado al 21-08-2026 | Comentario |
|---|---|---|
| Base productiva en Supabase | Activa | El sistema funciona y la estabilizacion principal ya fue desplegada |
| Backups diarios administrados por Supabase | **No activos** | La API de gestion consultada hoy no devuelve backups disponibles |
| PITR | **No activo** | Sigue deshabilitado |
| Backup externo fuera de Supabase | **Existe el flujo tecnico, pero no esta automatizado** | Hay workflow y Worker preparados, pero el cron nocturno sigue deshabilitado |
| Validacion de integridad del backup externo | Parcialmente comprobada | Ya se valido cifrado, checksum y subida; falta dejarlo automatizado y con restauracion periodica formal |
| Respaldo de archivos de Storage | Depende del backup externo | Supabase no incluye los objetos de Storage dentro del backup de base de datos |

## 3. Problema actual

El riesgo actual no es que la app no funcione; el riesgo es de **recuperacion ante incidente**.

Si hoy hubiera una perdida fuerte de datos:

- no hay evidencia de backups diarios administrados disponibles en el proyecto actual;
- PITR no esta habilitado;
- el respaldo externo todavia no corre de forma automatica cada noche;
- los archivos de Storage requieren respaldo aparte, porque el backup de base de datos de Supabase no los incluye.

Esto significa que el sistema esta mucho mejor a nivel funcional, pero **todavia no llega al estandar de operacion segura que describe el punto de "Backups programados fuera del servidor principal"**.

## 4. Compra solicitada

### Supabase Pro

**Precio oficial de lista:** **USD 25/mes**  
**Fecha de verificacion de precio:** 21 de agosto de 2026  
**Fuente oficial:** [Supabase Pricing](https://supabase.com/pricing)

Incluye lo relevante para este caso:

- backups diarios administrados por Supabase;
- retencion de 7 dias para esos backups;
- proyecto pensado para produccion;
- soporte por correo;
- el primer compute Micro queda cubierto con el credito mensual incluido del plan.

## 5. Por que si conviene comprar Supabase Pro

Comprar Supabase Pro resuelve la parte mas importante y mas inmediata del riesgo:

1. habilita **backups diarios administrados** por Supabase;
2. evita depender solo de un mecanismo externo propio;
3. reduce el riesgo de quedar sin recuperacion basica si falla una automatizacion interna;
4. deja la base en un plan apropiado para produccion.

Para SimpliaLeads, esta es la compra con mejor relacion impacto/costo en este momento.

## 6. Lo que Supabase Pro no resuelve por si solo

Supabase Pro **no resuelve todo el problema de respaldos**.

Segun la documentacion oficial de Supabase:

- los backups diarios **no incluyen los objetos guardados por Storage**;
- si en el futuro se quisiera recuperar "a un minuto exacto", haria falta PITR;
- aunque exista backup diario, sigue siendo recomendable mantener un respaldo externo propio.

Fuentes oficiales:

- [Database Backups - Supabase Docs](https://supabase.com/docs/guides/platform/backups)
- [Database Backups - Supabase Features](https://supabase.com/features/database-backups)

## 7. Lo que no se recomienda comprar ahora

### Compute Small

**No se recomienda comprarlo ahora.**

Motivo:

- hoy no es requisito para que la aplicacion funcione estable;
- solo seria obligatorio si se decidiera habilitar PITR;
- primero conviene activar Pro y observar metricas reales.

### PITR

**No se recomienda comprarlo ahora.**

**Precio oficial aproximado:** **USD 100/mes** para 7 dias de retencion.  
**Fuente oficial:** [Supabase Backups](https://supabase.com/docs/guides/platform/backups)

Motivo:

- sube mucho el costo mensual;
- en esta fase la prioridad aprobable es pasar de "sin backup administrado confirmado" a "con backup diario administrado";
- PITR es una mejora importante, pero no la compra minima indispensable hoy.

## 8. Impacto economico recomendado

| Concepto | Decision recomendada | Costo mensual estimado |
|---|---|---:|
| Supabase Pro | Aprobar | USD 25 |
| Compute Small | No aprobar por ahora | USD 0 |
| PITR 7 dias | No aprobar por ahora | USD 0 |
| Cloudflare R2/Workers adicional | No aprobar por ahora | USD 0 estimado en la escala actual |
| GitHub Actions adicional | No aprobar por ahora | USD 0 estimado en la escala actual |
| **Total recomendado ahora** |  | **USD 25/mes** |

## 9. Decision recomendada para gerencia

Se recomienda aprobar **Supabase Pro inmediatamente** y **no aprobar por ahora** el resto de ampliaciones.

Esto deja a SimpliaLeads en un punto razonable de costo/control:

- mejora la recuperacion base con backups diarios administrados;
- mantiene el costo mensual contenido;
- evita sobredimensionar gasto antes de necesitar PITR o mayor compute;
- permite luego completar la automatizacion del backup externo como segunda capa.

## 10. Estado real del punto "Backups"

Si hoy se presentara el checklist de la app, el punto correcto seria:

> **Backups: parcialmente cumplido.**  
> Existe la preparacion tecnica del respaldo externo, pero al 21 de agosto de 2026 aun no esta automatizado el respaldo nocturno fuera del servidor principal, y el proyecto actual tampoco muestra backups administrados activos de Supabase.

## 11. Proximo paso despues de la aprobacion

Si gerencia aprueba Supabase Pro, el orden recomendado es:

1. activar Supabase Pro;
2. confirmar desde el dashboard/API que ya existen backups diarios disponibles;
3. mantener PITR apagado;
4. dejar Micro, sin subir a Small;
5. terminar la automatizacion del backup externo nocturno para cubrir tambien Storage.

## 12. Evidencia utilizada

- Consulta operativa del proyecto el **21-08-2026**: el estado devolvio `backups: null` y `pitr_enabled: false`.
- Documentacion oficial de precios de Supabase: [https://supabase.com/pricing](https://supabase.com/pricing)
- Documentacion oficial de backups de Supabase: [https://supabase.com/docs/guides/platform/backups](https://supabase.com/docs/guides/platform/backups)

