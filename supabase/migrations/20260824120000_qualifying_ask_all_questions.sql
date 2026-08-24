-- Preguntas filtro: "responder todas" y tope hasta el tamaño real del árbol.
--
-- Situación previa: el tope era un número fijo entre 1 y 5 elegido ANTES de
-- armar el árbol, en un desplegable que siempre ofrecía 1..5 aunque el negocio
-- tuviera 2 preguntas (elegir 5 no significaba nada) o 8 (no había forma de
-- pedir que las hiciera todas). Ahora el desplegable se llena con el número real
-- de preguntas y añade "Responder todas".
--
-- Por qué un booleano y no guardar el conteo del momento: el negocio sigue
-- añadiendo y quitando preguntas después de elegir. Guardar "5" porque en ese
-- instante había 5 preguntas dejaría el tope desfasado en silencio en cuanto
-- añadiera la sexta. Con el booleano, "todas" sigue significando todas.
--
-- El CHECK sube de 5 a 20 (= QUALIFYING_MAX_NODES) porque el tope ya puede
-- llegar hasta el número de preguntas del árbol, y el árbol admite 20.

alter table bre.qualifying_config
    add column if not exists ask_all_questions boolean not null default false;

comment on column bre.qualifying_config.ask_all_questions is
    'Recorrer el árbol completo sin techo. Cuando es true, max_questions_per_conversation se ignora.';

alter table bre.qualifying_config
    drop constraint if exists qualifying_config_max_questions_per_conversation_check;

alter table bre.qualifying_config
    add constraint qualifying_config_max_questions_per_conversation_check
    check (max_questions_per_conversation between 1 and 20);

-- `is_required` no cambia de nombre a propósito: la columna ya se llama así en
-- el código, en el compilador y en los tres tests. Lo que cambia es lo que
-- significa de cara al negocio — de "obligatoria antes de agendar" (que no
-- distinguía nada: TODAS las preguntas filtro son previas al agendamiento) a
-- "bloqueante si el cliente no responde ni escoge una opción válida".
comment on column bre.qualifying_questions.is_required is
    'Gate bloqueante: si la respuesta no encaja con ninguna opción, el asistente insiste y no agenda. Si es false, reformula una vez y continúa.';
