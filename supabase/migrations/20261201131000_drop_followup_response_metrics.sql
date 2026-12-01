-- La migración 20261201130000 intentó borrar followup_response_metrics con la firma de su primera versión
-- (uuid, text[], integer). La viva es la de 20261126180000/20261127110000, con rango de fechas, así que aquel
-- `drop ... if exists` no borró nada (comprobado en producción el 2026-12-01). Esta es la firma real.
--
-- La reemplaza team_lead_performance (Operación); sus tarjetas salieron de Seguimiento el 2026-12-01 y ninguna
-- pantalla la llama.
drop function if exists public.followup_response_metrics(uuid, timestamptz, timestamptz, text[]);
