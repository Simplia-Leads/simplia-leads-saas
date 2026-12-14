-- Supabase Pro (2026-12-09): 8 GB de disco por proyecto.
-- docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md §4.1.
--
-- `public.database_capacity_status()` compara el tamaño de la base con
-- `billing_settings.log_retention.database_limit_mb`, y `cron-heartbeat-monitor`
-- avisa al 70 % y al 85 %. El valor sembrado (500) era el límite del plan
-- gratuito: en Pro avisaría de más.
--
-- Vale igual para producción y para pruebas, que están en la misma organización.
-- Solo sube el valor, nunca lo baja: si alguien lo fijó más alto a mano (por
-- ejemplo, después de ampliar el disco), se respeta. En una base sin la fila no
-- hace nada.

update public.billing_settings
   set value = coalesce(value, '{}'::jsonb) || jsonb_build_object('database_limit_mb', 8192),
       updated_at = now()
 where key = 'log_retention'
   and coalesce((value ->> 'database_limit_mb')::numeric, 500) < 8192;
