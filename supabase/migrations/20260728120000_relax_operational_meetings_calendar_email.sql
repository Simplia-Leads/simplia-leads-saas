-- El correo de calendario para "reuniones" ya no se pide en el paso
-- "Objetivo operativo" del onboarding: la cuenta de Google (Calendar + Gmail)
-- se conecta después, en "Activación" (ConnectStep -> GoogleCalendarIntegrationCard),
-- vía OAuth propio del negocio. calendar_email queda como columna
-- opcional/legado, ya no obligatoria para objective = 'meetings'.
alter table bre.operational_objectives
    drop constraint if exists operational_meetings_require_email;
