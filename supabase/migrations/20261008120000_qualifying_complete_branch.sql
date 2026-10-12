-- La calificación termina por transición explícita (fin de rama o descarte),
-- nunca por un número arbitrario de preguntas. Conservamos la columna legacy
-- para compatibilidad con versiones anteriores del cliente.
alter table bre.qualifying_config
    alter column ask_all_questions set default true;

comment on column bre.qualifying_config.ask_all_questions is
    'Compatibilidad histórica; el nuevo motor ignora este valor y termina por una salida explícita.';

comment on column bre.qualifying_config.max_questions_per_conversation is
    'Columna legacy conservada para clientes antiguos. No limita el recorrido de preguntas filtro.';
