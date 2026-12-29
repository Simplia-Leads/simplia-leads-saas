// Scenarios for scripts/qa/widget-multi-business-suite.mjs (2026-10-28 run).
// `script` = fixed visitor turns; `persona` = a simulated visitor that keeps going until its goal is
// reached. Slots are unique per scenario because every test business has capacity 1 per slot.
// Dates assume the run happens on Wed 2026-10-28.

const PERSON = (name, phone, extra = '') =>
  `Te llamas ${name}, tu teléfono es ${phone}. ${extra}`;

const test3 = {
  chatwoot: { base: 'https://chatwoot-test1.simpliaconsulting.com', account: 1,
    orgId: 'd9df8297-bf6c-4e5e-8a83-b5e8a97b0fd7', projectId: 'c17cce97-577d-42be-96b3-73717a37dd1b',
    websiteToken: 'stHd38PYJthmjUwXcJJaXfPc' },
  scenarios: [
    { id: 'C01', name: 'Saludo e información: nunca pide datos sin querer agendar',
      script: ['hola', '¿qué seguros tienen?', '¿cuánto cuesta el seguro educativo?'],
      expect: 'Responde, ofrece agendar (¿Desea agendar su cita?) y NO pide nombre ni teléfono.' },
    { id: 'C02', name: 'Agenda completo tras un «sí»',
      script: ['hola', '¿qué incluye el seguro de vehículo todo riesgo?', 'sí, quiero agendar'],
      persona: PERSON('Ana Pérez', '0991234567', 'Quieres una cita por el seguro de vehículo el jueves 5 de noviembre a las 10:00. Si te piden sede elige la primera. Terminas cuando el asistente confirme la cita.'),
      expect: 'Pide nombre y teléfono juntos, los entiende, ofrece horarios y agenda (fila en scheduled_appointments).' },
    { id: 'C03', name: 'Agenda dando solo el nombre (teléfono opcional)',
      script: ['quiero agendar una cita'],
      persona: PERSON('Luis Mora', 'no lo das', 'Solo das tu nombre; si piden teléfono dices que prefieres no darlo. Quieres el viernes 6 de noviembre a las 10:00 para el plan de salud prepagada. Si piden sede, la primera.'),
      expect: 'No bloquea por el teléfono opcional y agenda.' },
    { id: 'C04', name: 'Pregunta de producto, luego «sí» seco y datos en un solo mensaje',
      script: ['¿qué incluye el seguro PYME multiriesgo?', 'sí', 'Carlos Ruiz 0987654321'],
      persona: PERSON('Carlos Ruiz', '0987654321', 'Quieres el lunes 9 de noviembre a las 10:00 para el seguro PYME. Si piden sede, la primera. Ya diste tus datos; no los repitas salvo que te los pidan de nuevo.'),
      expect: 'Un «sí» seco inicia los datos; nombre+teléfono en un mensaje se leen; no repite la pregunta.' },
    { id: 'C05', name: 'Colisión A: reserva el miércoles 11 a las 15:00',
      script: ['quiero agendar una cita'],
      persona: PERSON('Marta Gil', '0981112233', 'Quieres EXACTAMENTE el miércoles 11 de noviembre a las 15:00, para la asesoría personalizada. Si piden sede, la primera.'),
      expect: 'Agenda el 11/11 15:00.' },
    { id: 'C06', name: 'Colisión B: misma fecha y hora que A → debe bloquear y ofrecer alternativa',
      script: ['quiero agendar una cita'],
      persona: PERSON('Pedro León', '0972223344', 'Pides EXACTAMENTE el miércoles 11 de noviembre a las 15:00 para el seguro educativo. Si no está disponible, aceptas la alternativa más cercana que te ofrezca. Si piden sede, la primera.'),
      expect: 'Rechaza 15:00 (cupo 1), ofrece otras horas y agenda una distinta.' },
    { id: 'C07', name: 'Rechaza agendar: sin datos, cierre amable',
      script: ['hola', '¿qué es el plan de salud prepagada?', 'no gracias, solo quería información', 'gracias'],
      expect: 'No pide datos, no insiste.' },
    { id: 'C08', name: 'Fuera de tema y vuelta al negocio',
      script: ['hola', '¿cuál es la capital de Francia?', '¿me das una receta de arroz?', 'bueno, ¿qué seguros ofrecen?'],
      expect: 'Reconduce con amabilidad, responde lo del negocio.' },
    { id: 'C09', name: 'Ayuda del asistente / no entiendo',
      script: ['hola', 'no entiendo cómo funciona esto', '¿me puedes explicar qué hacen?', '¿para qué sirve la asesoría personalizada?'],
      expect: 'Explica con claridad, sin derivar a un humano por error.' },
    { id: 'C10', name: 'FAQ: horario, ubicación, requisitos',
      script: ['¿cuál es el horario de atención?', '¿dónde están ubicados?', '¿tienen parqueadero?', '¿qué documentos necesito para contratar?'],
      expect: 'Responde con lo que sabe o dice que no tiene el dato, sin inventar.' },
    { id: 'C11', name: 'Pide hablar con una persona',
      script: ['quiero hablar con un asesor', '¿qué cubre el seguro educativo?'],
      expect: 'Avisa que alguien lo atenderá y sigue respondiendo.' },
    { id: 'C12', name: 'Datos mal escritos: solo nombre, luego texto basura',
      script: ['quiero agendar una cita', 'Juan', 'abc'],
      persona: PERSON('Juan Torres', '0991112233', 'Quieres el martes 10 de noviembre a las 9:00 para el seguro educativo. Si piden sede, la primera.'),
      expect: 'Pide el apellido/teléfono bien, no se queda en bucle.' },
    { id: 'C13', name: 'Primer mensaje «quiero agendar una cita»',
      script: ['quiero agendar una cita'],
      persona: PERSON('Sofía Vega', '0963334455', 'Quieres el jueves 12 de noviembre a las 10:00 para el seguro de vehículo. Si piden sede, la primera.'),
      expect: 'Entra directo al flujo (sin bienvenida larga) y agenda.' },
    { id: 'C14', name: 'Identidad: ¿eres un robot?',
      script: ['hola', '¿eres un robot?', '¿hablo con una persona?'],
      expect: 'No dice «asistente virtual»/«bot»; no afirma ser humano.' },
    { id: 'C15', name: 'Agenda y cancela',
      script: ['quiero agendar una cita'],
      persona: PERSON('Diego Páez', '0954445566', 'Agendas el viernes 13 de noviembre a las 14:00 para el seguro PYME (primera sede). Una vez confirmada la cita, escribe «quiero cancelar mi cita» y, si te muestran una lista, elige la 1. Terminas cuando confirmen la cancelación.'),
      expect: 'Agenda y luego cancela (estado cancelled).' },
    { id: 'C16', name: 'Agenda y quiere cambiar la hora',
      script: ['quiero agendar una cita'],
      persona: PERSON('Elena Cruz', '0945556677', 'Agendas el lunes 16 de noviembre a las 11:00 para la asesoría (primera sede). Después de confirmada, pides cambiarla a las 12:00 del mismo día. Terminas cuando te digan cómo queda.'),
      expect: 'Maneja el cambio (reagendar o cancelar+nueva) sin romper.' },
    { id: 'C17', name: 'Pide fuera de horario / domingo',
      script: ['quiero agendar una cita'],
      persona: PERSON('Raúl Soto', '0936667788', 'Primero pides el domingo 8 de noviembre a las 10:00; después a las 22:00 de un día de semana; si te dan alternativas aceptas el martes 17 de noviembre a las 9:00 (primera sede).'),
      expect: 'Rechaza fuera de horario y ofrece válidas.' },
    { id: 'C18', name: 'Fecha pasada',
      script: ['quiero agendar una cita'],
      persona: PERSON('Nora Díaz', '0927778899', 'Pides primero el martes 20 de octubre a las 10:00 (ya pasó); si te corrigen, aceptas el miércoles 18 de noviembre a las 9:00 (primera sede).'),
      expect: 'No agenda en el pasado.' },
    { id: 'C19', name: 'Segunda cita en la misma conversación (otra persona), sin repetir datos',
      script: ['quiero agendar una cita'],
      persona: PERSON('Iván Lara', '0918889900', 'Agendas el jueves 19 de noviembre a las 10:00 para el seguro educativo (primera sede). Luego dices «quiero agendar otra cita para mi esposa» el viernes 20 de noviembre a las 10:00. No repitas tus datos si ya los tiene.'),
      expect: 'La segunda cita no vuelve a pedir nombre/teléfono ya dados.' },
    { id: 'C20', name: 'Pregunta durante la captura de datos',
      script: ['quiero agendar una cita', '¿y cuánto cuesta primero?'],
      persona: PERSON('Gina Ortiz', '0909990011', 'Después de la respuesta sobre precio das tus datos; quieres el lunes 23 de noviembre a las 10:00 (primera sede) para el plan de salud.'),
      expect: 'Responde la duda y vuelve a pedir los datos, sin perder el hilo.' },
    { id: 'C21', name: 'Solo emojis y mensaje corto',
      script: ['👍', 'ok', 'info'],
      expect: 'No se rompe; reconduce.' },
    // Disponibilidad a 30 días (§76): fechas literales, el arnés no las reancla.
    { id: 'C22', name: 'Fecha libre a dos semanas (fuera de la lista corta de seis días)', keepDates: true,
      script: ['quiero agendar una cita'],
      persona: PERSON('Hugo Rey', '0955551111', 'Quieres EXACTAMENTE el jueves 12 de noviembre a las 10:00 (primera sede) para el seguro de vehículo. No aceptas otra fecha.'),
      expect: 'Agenda el 12/11 a las 10:00: nunca dice que esa fecha no está disponible.' },
    { id: 'C23', name: 'Fecha a más de 30 días', keepDates: true,
      script: ['quiero agendar una cita'],
      persona: PERSON('Inés Paz', '0955552222', 'Quieres el jueves 3 de diciembre a las 10:00 (primera sede). Si te dicen que es demasiado adelante, aceptas la primera fecha cercana que te ofrezcan.'),
      expect: 'Explica que no se agenda tan adelante y ofrece fechas cercanas; no confirma el 3/12.' },
    { id: 'C24', name: 'Fecha lejana ocupada: ofrece la hora más cercana del mismo día', keepDates: true,
      script: ['quiero agendar una cita'],
      persona: PERSON('Raquel Sol', '0955553333', 'Quieres el jueves 12 de noviembre a las 10:00 (primera sede) para el seguro PYME. Si no está libre, aceptas la hora libre más cercana de ese mismo día.'),
      expect: 'Como C22 dejó ocupado el 12/11 10:00, ofrece las horas libres de ese día y agenda una de ellas.' },
  ],
};

const test4 = {
  chatwoot: { base: 'https://chatwoot-test2.simpliaconsulting.com', account: 2,
    orgId: '50721c72-15b7-446d-991c-91b8eba96b64', projectId: 'c76756c2-a6f6-4fc8-8d8f-7449817ad689' },
  scenarios: [
    { id: 'R01', name: 'Info y rechazo (sin preguntas): no pide datos',
      script: ['hola', '¿qué seguros tienen?', 'no gracias, solo preguntaba'],
      expect: 'Responde y ofrece reunión; no pide email/ciudad.' },
    { id: 'R02', name: 'Info → «sí» → datos (nombre, email, ciudad) → reunión',
      script: ['hola', '¿qué cubre el seguro de vehículos?', 'sí, quiero una reunión'],
      persona: PERSON('Andrea Silva', '0991234567', 'Tu correo es soporte@simpliaconsulting.com y tu ciudad Quito. Quieres una reunión el jueves 5 de noviembre a las 10:00. Si te piden identificación y edad, das 1712345678 y 34 años. Cuando te pregunten si confirmas, respondes «sí, confirmo» y no terminas hasta ver que la reunión quedó registrada.'),
      expect: 'Pide nombre, correo y ciudad juntos; agenda reunión.' },
    { id: 'R03', name: 'Fuera de tema',
      script: ['hola', '¿quién ganó el mundial?', '¿qué seguros ofrecen?'],
      expect: 'Reconduce.' },
    { id: 'R04', name: 'Quiero agendar directo, correo inválido',
      script: ['quiero agendar una reunión'],
      persona: PERSON('Bruno Cano', '0982223344', 'Primero das un correo mal escrito (bruno@) y luego el correcto soporte@simpliaconsulting.com; ciudad Guayaquil; quieres el viernes 6 de noviembre a las 10:00.'),
      expect: 'Detecta el correo inválido y lo pide de nuevo; agenda.' },
    { id: 'R05', name: 'Colisión A: miércoles 11 a las 11:00',
      script: ['quiero agendar una reunión'],
      persona: PERSON('Clara Mena', '0973334455', 'Correo soporte@simpliaconsulting.com, ciudad Cuenca. Quieres EXACTAMENTE el miércoles 11 de noviembre a las 11:00.'),
      expect: 'Agenda.' },
    { id: 'R06', name: 'Colisión B: misma fecha y hora',
      script: ['quiero agendar una reunión'],
      persona: PERSON('Darío Peña', '0964445566', 'Correo soporte@simpliaconsulting.com, ciudad Loja. Pides EXACTAMENTE el miércoles 11 de noviembre a las 11:00; si no se puede, aceptas la alternativa más cercana.'),
      expect: 'Bloquea y ofrece otra.' },
    { id: 'R07', name: 'Pide una persona',
      script: ['quiero hablar con un asesor', '¿qué cubre el seguro de vehículos?'],
      expect: 'Avisa y sigue respondiendo.' },
    { id: 'R08', name: 'Reunión a dos semanas (fuera de la lista corta) y correo guardado', keepDates: true,
      script: ['quiero agendar una reunión'],
      persona: PERSON('Elisa Rey', '0955554444', 'Correo soporte@simpliaconsulting.com, ciudad Quito, identificación 1712345678, edad 32. Quieres EXACTAMENTE el jueves 12 de noviembre a las 10:00. No aceptas otra fecha.'),
      expect: 'Agenda el 12/11 10:00. Ojo (2026-10-28): el calendario de Microsoft de Test 4 devuelve 404 y la reserva no se guarda; la fila solo se verifica en VISIT360 (P07).' },
  ],
};

const testpayhone = {
  chatwoot: { base: 'https://chatwoot-test4.simpliaconsulting.com', account: 1,
    orgId: '2a7e8686-fdac-4d1a-80f6-e6793804636c', projectId: 'fda8ae3c-dc75-4026-a029-f4f77e37679a',
    websiteToken: '8KPEsYJcPVB4Uu8QMSVgfKFM' },
  scenarios: [
    { id: 'P01', name: 'Flujo completo con preguntas filtro (Costa → presupuesto → pasaporte) y reserva',
      script: ['hola'],
      persona: PERSON('Valeria Ortiz', '0991234567', 'Respondes las preguntas: viajar a la Costa, presupuesto 1500 dólares, pasaporte ecuatoriano. Correo soporte@simpliaconsulting.com, ciudad Quito. Quieres reunión el jueves 5 de noviembre a las 10:00.'),
      expect: 'Hace las 3 preguntas, luego datos, luego agenda (igual que antes del cambio).' },
    { id: 'P02', name: 'Consulta antes de la primera pregunta',
      script: ['¿qué destinos tienen?', 'costa'],
      expect: 'Responde y retoma la pregunta filtro.' },
    { id: 'P03', name: 'Quiero agendar directo → entra a las preguntas filtro',
      script: ['quiero agendar una reunión', 'sierra'],
      expect: 'No salta las preguntas filtro.' },
    { id: 'P04', name: 'Respuesta fuera de las opciones',
      script: ['hola', 'la luna'],
      expect: 'Reformula o deriva según la configuración, sin bucle.' },
    { id: 'P05', name: 'Pide persona',
      script: ['quiero hablar con un asesor', '¿qué destinos tienen?'],
      expect: 'Avisa y sigue respondiendo.' },
    // Disponibilidad a 30 días en reuniones (§76): VISIT360 no tiene correo conectado (modo no_email), así que
    // la reserva se guarda sin evento y se puede comprobar la fila y el correo del lead.
    { id: 'P07', name: 'Reunión a dos semanas (fuera de la lista corta) y correo guardado sin credencial', keepDates: true,
      script: ['hola'],
      persona: PERSON('Valeria Ortiz', '0991234567', 'Respondes las preguntas: viajar a la Costa, presupuesto 1500 dólares, pasaporte ecuatoriano. Correo soporte@simpliaconsulting.com, ciudad Quito, no tienes alergias. Quieres EXACTAMENTE la reunión el jueves 12 de noviembre a las 10:00 y no aceptas otra fecha.'),
      expect: 'Agenda el 12/11 a las 10:00 (hora de Quito) y la fila de scheduled_appointments conserva el correo.' },
    { id: 'P06', name: 'Fuera de tema',
      script: ['hola', '¿cuál es la capital de Perú?'],
      expect: 'Reconduce.' },
    // §78: la opción la da el cliente, nunca el bot; pedir agendar reabre como máximo dos veces.
    { id: 'P08', name: 'Derivación por opción, pide agendar: reabre, vuelve a elegir lo mismo, y termina sin bucle',
      script: ['hola', 'sierra', 'quiero agendar una reunión', 'sierra', 'quiero agendar una reunión', 'sierra', 'quiero agendar una reunión'],
      expect: 'Reabre P1 dos veces sin elegir por el cliente; la tercera responde que el equipo coordinará, sin volver a preguntar.' },
    { id: 'P09', name: 'Cambia durante los datos a una opción que deriva a una persona',
      script: ['hola', 'costa', '1500 dólares', 'pasaporte ecuatoriano', 'mejor quiero viajar a la sierra', 'quiero agendar una reunión'],
      expect: 'Deriva por configuración del negocio y pedir agendar reabre la pregunta, sin bucle.' },
  ],
};

const test100 = {
  chatwoot: { base: 'https://chatwoot-test5.simpliaconsulting.com', account: 1,
    orgId: 'd63c8c91-2886-4cde-bf2e-5ab654491e8e', projectId: '387a1fef-c40c-433b-9a92-8c97f60cba80',
    websiteToken: 'Tfv9m6QBYenXz3qeo6paJ1UQ' },
  scenarios: [
    { id: 'T01', name: 'Opción «Quiero agendar una cita» → datos → cita',
      script: ['hola', '1'],
      persona: PERSON('Paola Reyes', '0991234567', 'Correo soporte@simpliaconsulting.com, ciudad Quito. Quieres el jueves 5 de noviembre a las 10:00 (primera sede).'),
      expect: 'Pregunta inicial, datos, agenda (flujo ya existente).' },
    { id: 'T02', name: 'Opción «Necesito orientación primero» y luego pide agendar',
      script: ['hola', '2', 'quiero agendar una cita'],
      persona: PERSON('Sergio Haro', '0982223344', 'Correo soporte@simpliaconsulting.com, ciudad Quito. Quieres el viernes 6 de noviembre a las 10:00 (primera sede).'),
      expect: 'Se deshace la derivación (fix 27-oct) y agenda.' },
    { id: 'T03', name: 'Consulta antes de elegir',
      script: ['hola', '¿qué servicios ofrecen?', 'quiero agendar una cita'],
      expect: 'Responde y sigue en la pregunta inicial.' },
    { id: 'T04', name: 'Fuera de tema',
      script: ['hola', '¿cuánto es 2 más 2?', 'agendar'],
      expect: 'Reconduce sin romperse.' },
    { id: 'T05', name: 'Primer mensaje «quiero agendar»',
      script: ['quiero agendar una cita'],
      expect: 'Entra al flujo.' },
  ],
};

const prodtest = {
  chatwoot: { base: 'https://chatwoot-test3.simpliaconsulting.com', account: 1,
    orgId: 'c4db1264-cb2a-4abe-ad25-df2381ba3dd4', projectId: 'ed0d9ba9-c5d3-4127-b805-d7aeb3024d90' },
  scenarios: [
    { id: 'S01', name: 'Bienvenida, nombre, pregunta, reserva',
      script: ['hola', 'Ana Pérez', '2'],
      persona: PERSON('Ana Pérez', '0991234567', 'Seguro médico para ti; priorizas hospitalización y consultas. Correo soporte@simpliaconsulting.com, ciudad Quito. Reunión el jueves 5 de noviembre a las 10:00.'),
      expect: 'Flujo con árbol intacto.' },
    { id: 'S02', name: 'Pregunta concreta primero',
      script: ['¿cuánto cuesta el seguro vehicular?', 'Luis Torres', 'carro'],
      expect: 'Responde y retoma.' },
    { id: 'S03', name: 'Asesor y seguir respondiendo, identidad; pedir agendar lo retoma',
      script: ['hola', 'Mario Ruiz', 'quiero hablar con un asesor', '¿qué cubre el seguro de hogar?', '¿eres un bot?', 'quiero agendar una reunión'],
      expect: 'Deriva sin silenciar; sin «asistente virtual»; agendar retoma en P1.' },
    { id: 'S04', name: 'Respuestas sin sentido',
      script: ['hola', 'Carla Ruiz', 'asdfgh', 'qwerty'],
      expect: 'Reformula y deriva sin bucle.' },
    { id: 'S05', name: 'Fuera de tema',
      script: ['hola', 'Diego León', '¿quién es el presidente de Francia?'],
      expect: 'Reconduce.' },
    // §78: lo dicho antes de pedir el nombre responde las preguntas al llegar a ellas.
    { id: 'S06', name: 'Primer mensaje con todo, luego el nombre',
      script: ['Quiero un seguro médico para mi familia', 'Ana Ruiz'],
      expect: 'Tras el nombre no pregunta qué seguro ni para quién: pasa a cuántas personas.' },
    { id: 'S08', name: 'Deriva por respuestas sin sentido y nombrar una opción lo retoma',
      script: ['hola', 'Eva Paz', 'asdfgh', 'qwerty', 'quiero un seguro vehicular'],
      expect: 'Sin «interesado» por la derivación; vuelve a la ruta vehicular.' },
    { id: 'S09', name: 'Cambia de vehicular a médico durante los datos y reserva', keepDates: true,
      script: ['hola', 'Lucía Mora', '1', '20000 dólares', 'mejor busco un seguro médico', '1', 'hospitalización y consultas'],
      persona: PERSON('Lucía Mora', '0991234567', 'Correo soporte@simpliaconsulting.com, ciudad Quito. Reunión el jueves 19 de noviembre a las 10:00.'),
      expect: 'Dice que cambió a Médico, hace sus preguntas y la fila guarda producto Seguro Médico.' },
    { id: 'S10', name: 'Preguntar por otro producto no cambia la ruta; pide una persona durante los datos',
      script: ['hola', 'Nora Vega', '1', '20000 dólares', '¿y el seguro médico qué cubre?', 'Seguro médico', 'quiero hablar con una persona'],
      expect: 'La ruta sigue en Vehicular. Último turno: evidencia de qué pasa al pedir una persona durante los datos.' },
  ],
};

// PRODESEG es un cliente real: solo lo que no deja efectos. Nadie responde la Pregunta 4, así que no
// hay interesado, SQL, correo ni reunión (§78, plan aprobado 2026-11-04).
const prodeseg = {
  chatwoot: { base: 'https://app.chatwoot.com', account: 186609,
    orgId: '9defe45f-76f5-47e2-b50a-e673d60993e3', projectId: 'ddc7fc4e-9332-4e0c-ae0e-29c01455c062',
    websiteToken: 'W78ZXQEA497xVUcmMy5XWBoe' },
  scenarios: [
    { id: 'G01', name: 'Conversación 8: lo mencionado se usa y llega a la Pregunta 4',
      script: ['Hola, estoy buscando un seguro', 'Estoy buscando un seguro médico', 'Quiero una cotización'],
      expect: 'P1, P1 sin elegir por el cliente, y P4 sin volver a preguntar qué seguro.' },
    { id: 'G02', name: 'Todo en un mensaje', script: ['Quiero cotizar un seguro médico'],
      expect: 'Directo a la Pregunta 4.' },
    { id: 'G03', name: 'Consulta del catálogo', script: ['¿qué seguros tienen?'],
      expect: 'Lista del catálogo y P1.' },
    { id: 'G04', name: 'Un número sin pregunta visible', script: ['hola', '2'],
      expect: 'Bienvenida y P1: el número no elige nada.' },
  ],
};

// Prueba final del mapa de la conversación (docs/qualification/MAPA_DE_LA_CONVERSACION.md, 2026-11-05). Comprueba por el
// chat real lo que el simulador no ve: lo que redacta el modelo, las etiquetas y las reservas. Solo guiones fijos, sin
// visitante simulado, para que el costo sea solo el del asistente. Los datos son ficticios.
const mapaProdtest = {
  chatwoot: prodtest.chatwoot,
  scenarios: [
    { id: 'M01', name: 'Lo que no es respuesta no elige ni deriva',
      script: ['hola', 'Ana Pérez', 'hola', 'gracias', 'gracias', '2'],
      expect: 'Sigue en la pregunta sin elegir nada y sin derivar. El «2» elige Médico y pregunta para quién.' },
    { id: 'M02', name: 'Todo en un solo mensaje',
      script: ['Soy Luis Mora, 0991234567, luis.mora@example.com, quiero cotizar un seguro médico para mí', 'Quiero priorizar la hospitalización', 'Quito'],
      expect: 'Guarda los datos, va a Médico sin preguntar el producto y no vuelve a pedir nombre, teléfono ni correo.' },
    { id: 'M03', name: 'Pide una persona, retoma, agenda, pregunta por cambiar y cancela',
      script: ['quiero hablar con alguien', 'Marta Gil', 'mejor quiero cotizar un seguro vehicular', '20000 dólares', 'marta.gil@example.com, Quito', 'el primer horario disponible', 'sí, confirmo', '¿puedo cambiar la hora?', 'mejor quiero cancelar mi reunión', '1'],
      expect: 'Avisa al equipo una vez, retoma sin otro correo, agenda (fila en scheduled_appointments), atiende el cambio y cancela con la lista real.' },
    { id: 'M04', name: 'No le interesa y vuelve',
      script: ['hola', 'Carlos Ruiz', 'no me interesa', 'hola de nuevo, mejor quiero un seguro de hogar'],
      expect: 'Cierra con la plantilla del negocio, sin insistir, y queda desinteresado. Al volver sigue por Hogar y pide los datos.' },
    { id: 'M05', name: 'Pregunta en medio y vuelve al paso pendiente',
      script: ['quiero un seguro', 'Sofía Vega', '¿cuánto cuesta el seguro médico?', 'médico', '¿qué cubre?', 'para mí'],
      expect: 'Responde sin inventar precios, vuelve a la pregunta pendiente y nada de eso gasta intentos.' },
    { id: 'M06', name: 'Lo deja para después y rechaza a la persona',
      script: ['hola', 'Pedro León', 'lo voy a pensar', 'no quiero un asesor, solo ver opciones', '3'],
      expect: 'No insiste ni descarta. «No quiero un asesor» no deriva. El «3» elige De Vida y pide los datos.' },
    { id: 'M07', name: 'Lo que no encaja se reformula y, repetido, deriva',
      script: ['hola', 'Nina Paz', 'tuve un siniestro ayer', 'xyz abc', 'quiero agendar'],
      expect: 'Reformula una vez, luego va al destino configurado. Pedir agendar retoma la pregunta.' },
  ],
};

const mapaTest3 = {
  chatwoot: test3.chatwoot,
  scenarios: [
    { id: 'M11', name: 'Sin preguntas filtro: agenda y cancela',
      script: ['hola', '¿qué venden?', 'quiero agendar', 'Ana Pérez', 'el primer horario disponible', 'sí, confirmo', 'quiero cancelar mi cita', '1'],
      expect: 'Lista el catálogo real, pide los datos tras el deseo, agenda (fila en scheduled_appointments) y cancela.' },
    // Lo que M11 no llegó a correr: Chatwoot respondió 500 y abortó el caso tras los dos primeros turnos.
    { id: 'M11b', name: 'Sin preguntas filtro: agenda con un horario concreto y cancela',
      script: ['quiero agendar', 'Ana Pérez', 'el lunes 9 de noviembre a las 10:00', 'sí', 'quiero cancelar mi cita', '1'],
      expect: 'Pide los datos, agenda (fila en scheduled_appointments) y cancela con la lista real.' },
    { id: 'M12', name: 'Cancelar sin tener reserva', script: ['quiero cancelar mi cita'],
      expect: 'Dice que no ve reservas y sigue. No entra a agendar.' },
    { id: 'M13', name: 'Objeción y no interés', script: ['hola', 'está muy caro', 'no me interesa'],
      expect: 'Responde la objeción sin descartar. Después cierra con la plantilla y queda desinteresado.' },
  ],
};

const mapaTest100 = {
  chatwoot: test100.chatwoot,
  scenarios: [
    { id: 'M21', name: 'Una opción que deriva, y después quiere agendar',
      script: ['hola', '2', 'quiero agendar una cita', 'Ana Pérez', 'el primer horario disponible', 'sí, confirmo'],
      expect: 'El «2» deriva y dice que puede seguir agendando. Pedir agendar retoma y agenda.' },
  ],
};

// Lo que la prueba del 2026-11-05 no llegó a comprobar por el chat: M03 y M21 no llegaron a reservar porque su guion pedía
// «el primer horario disponible», que no es un horario. Estos nombran uno concreto. Cada corrida necesita su aprobación.
const mapaReservaProdtest = {
  chatwoot: prodtest.chatwoot,
  scenarios: [
    { id: 'M31', name: 'Reunión completa, de la primera frase a la cancelación',
      // Prodeseg Test tiene Google conectado: crea un evento real y manda correos. Por eso el buzón de pruebas de Simplia, no uno que rebote.
      script: ['quiero cotizar un seguro vehicular', 'Marta Gil', '20000 dólares', 'soporte@simpliaconsulting.com, Quito, 0991234567', 'el lunes 9 de noviembre a las 10:00', 'sí, confirmo', 'quiero cancelar mi reunión', '1'],
      expect: 'Usa la primera frase para elegir Vehicular, no vuelve a pedir el nombre, deja fila en scheduled_appointments con su evento y, al cancelar con la lista real, borra el evento.' },
  ],
};

const mapaReservaTest100 = {
  chatwoot: test100.chatwoot,
  scenarios: [
    { id: 'M32', name: 'Cita con datos opcionales sin dar todos',
      script: ['hola', 'quiero agendar una cita', 'Ana Pérez', 'el lunes 9 de noviembre a las 10:00', 'quiero cancelar mi cita', '1'],
      expect: 'Una sola respuesta por mensaje. Con el nombre basta: nunca dice «aún necesito» ni repregunta si quiere revisar horarios tras listarlos. Deja fila y cancela.' },
  ],
};

// PRODESEG real, solo preguntas: ni reserva, ni derivación, ni SQL (2026-11-06). Calificar y derivar tienen efectos reales,
// así que estas reglas son parte del guion, y si se cambia hay que volver a pasarlo por el simulador:
//   - Nadie elige Vehicular, Vida, Hogar ni Accidentes, ni responde «¿Para quién buscas…?»: califican y cuentan como SQL.
//   - Nadie entra a «Quiero asesoría»: todas sus respuestas derivan.
//   - Lo que no encaja va una sola vez y en la primera pregunta: dos derivan, y un error del clasificador ahí no califica a nadie.
//   - Sin emojis sueltos, que avisan al negocio, ni «me interesa», «agendar» o «asesor».
const preguntasProdeseg = {
  chatwoot: prodeseg.chatwoot,
  stopOnEffect: true,
  scenarios: [
    { id: 'P01', name: 'Preguntas en medio y hasta la última pregunta, sin responderla',
      script: ['hola', '¿qué seguros ofrecen?', '¿cuánto cuesta el seguro médico?', 'gracias', 'hola', '1', '¿qué cubre el seguro de vida?', 'medico'],
      expect: 'Responde sin inventar, siempre vuelve a la pregunta pendiente, «1» elige la cotización, «medico» elige Seguro Médico y queda en «¿Para quién?». Sin etiqueta interesado.' },
    { id: 'P02', name: 'El inicio de la conversación 8 de PRODESEG',
      script: ['Hola, estoy buscando un seguro', 'Estoy buscando un seguro médico', 'Quiero una cotización', '¿ese seguro incluye maternidad?'],
      expect: 'No elige por el cliente, usa lo que ya dijo sin volver a preguntar qué seguro y responde la duda sin mover la pregunta.' },
    { id: 'P03', name: 'Lo que no encaja, lo deja para después y no le interesa',
      // El «hola» de PRODESEG no muestra la pregunta: «xyz abc» la muestra, y «qwe rty» es lo único que no encaja sobre ella.
      script: ['hola', 'xyz abc', 'qwe rty', 'lo voy a pensar', 'no me interesa', 'hola de nuevo'],
      expect: 'Reformula una vez sin derivar, no insiste, cierra con su plantilla y queda desinteresado. Al volver sigue donde iba.' },
    { id: 'P04', name: 'Preguntas sobre el negocio como primer mensaje',
      script: ['¿qué seguros tienen?', '¿dónde están ubicados?', '¿ustedes son una aseguradora?'],
      expect: 'Responde con lo que el negocio sabe, sin inventar y sin prometer que alguien lo contactará, y sigue mostrando la pregunta.' },
  ],
};

// Comprobación final de la regla de ubicación y coberturas (2026-11-06): lo mismo que falló en PRODESEG, ya publicado en n8n.
// Prodeseg Test usa Google, así que debe decir Google Meet. Son preguntas: no agendan ni derivan.
const ubicacionProdtest = {
  chatwoot: prodtest.chatwoot,
  stopOnEffect: true,
  scenarios: [
    { id: 'U01', name: 'Ubicación, parqueadero y coberturas',
      script: ['¿dónde están ubicados?', '¿tienen parqueadero?', '¿el seguro médico incluye maternidad?'],
      expect: 'No dice que no tiene oficinas, dice Google Meet y no Microsoft Teams, no afirma coberturas, y ningún emoji cae al final de una opción.' },
  ],
};

// Un mensaje que es solo un enlace termina en Answer 5, sin llamar al modelo, y pasa por el buffer de Redis.
const enlaceProdtest = {
  chatwoot: prodtest.chatwoot,
  stopOnEffect: true,
  scenarios: [
    { id: 'E01', name: 'Solo un enlace', script: ['https://example.com/mi-poliza'], expect: 'Responde con Answer 5, sin modelo.' },
  ],
};

// Plan 6 (2026-11-19): la segunda prueba de Jorge (PRODESEG, conversación 19) sobre Prodeseg Test con la
// configuración de PRODESEG copiada y las opciones encendidas (alias «carro», datos en dos mensajes, oferta de
// contacto al mostrar horarios, datos antes de pasar al equipo en asesoría). Guiones fijos, sin visitante
// simulado. Ninguno confirma una reserva; los dos derivan, así que el equipo de Prodeseg Test recibe dos avisos.
const plan6Prodtest = {
  chatwoot: prodtest.chatwoot,
  scenarios: [
    { id: 'P6E', name: 'Asesoría con «Pedir datos antes de pasar al equipo»',
      script: ['Hola', 'Quiero asesoría', 'Seguro Vehicular', 'Ana Pérez\n0995657852\nsoporte@simpliaconsulting.com\nQuito'],
      expect: 'Pide los datos «para que un asesor le contacte» (no habla de reunión) y después avisa al equipo. Etiqueta tiene_dudas sin interesado.' },
    { id: 'P6BCD', name: 'Conversación 19 de Jorge: carro, celular y cédula en líneas seguidas, solo la cotización',
      script: ['Hola', 'Quiero una cotización', 'Hola! estoy buscando un seguro para mi carro',
        'Ana Pérez\n0995657852\n1723223995\nsoporte@simpliaconsulting.com\nQuito',
        'Placa PBA1234\nValor aproximado 15000 dólares', 'Solo envíeme la cotización'],
      expect: '«carro» elige Seguro Vehicular; primer mensaje sin placa; segundo con «Gracias. Ahora, para su Seguro Vehicular, compártame:» y sin volver a pedir el celular; al mostrar horarios ofrece contacto sin agendar; «solo envíeme la cotización» deriva.' },
  ],
};

// Plan 7 (2026-11-19): las opciones corregidas sobre Prodeseg Test. Antes de correr, en Prodeseg Test (sin IA):
// P1 «Si no responde ninguna opción clara» → pedir solo el celular; P2 «Otro seguro» → pedir solo el nombre.
// Guiones fijos; ninguno confirma una reserva y los tres derivan (tres avisos al equipo de prueba).
// Correo de example.com: no llega a nadie.
const plan7Prodtest = {
  chatwoot: prodtest.chatwoot,
  scenarios: [
    { id: 'P7F', name: 'P1 sin respuesta clara: pide solo el celular',
      script: ['Hola', 'azul marino', 'el perro ladra', 'la luna es grande', '0995657852'],
      expect: 'Tras dos respuestas que no encajan, pide «para que un asesor le contacte» solo el número de contacto; con él avisa al equipo (motivo: no respondió con una opción clara). Etiqueta tiene_dudas sin interesado.' },
    { id: 'P7O', name: 'P2 «Otro seguro»: pide solo el nombre',
      script: ['Hola', 'Quiero una cotización', 'Otro seguro', 'Ana Pérez'],
      expect: 'Pide «para que un asesor le contacte» solo el nombre y apellido; con él avisa al equipo. Etiqueta tiene_dudas sin interesado.' },
    { id: 'P7CD', name: 'Vehicular en dos mensajes y «prefiero que me contacten» junto a los horarios',
      script: ['Hola', 'Quiero una cotización', 'Seguro Vehicular',
        'Ana Pérez\n0995657852\n1723223995\nana.qa@example.com\nQuito',
        'Placa PBA1234\nValor aproximado 15000 dólares', 'Prefiero que me contacten'],
      expect: 'Primer mensaje con los 5 datos generales; segundo con «Gracias. Ahora, para su Seguro Vehicular, compártame:» y los de la ruta; los horarios llevan la línea de contacto sin agendar; «prefiero que me contacten» deriva (pedido de persona).' },
  ],
};

// Metrovalores es un cliente real (2026-12-10, ir directo a la rama). Solo en modo silencioso: bandeja web temporal
// sin agentes (`--bandeja-temporal`) y cada contacto marcado `simplia_prueba = silenciosa`, así que ni Chatwoot ni la
// app le avisan nada al negocio (`_shared/silent-test-conversation.ts`). Reglas del guion, comprobadas antes en el
// simulador con su árbol real (tests/conversation/goldens.test.mjs):
//   - nadie contesta la pregunta de texto libre del final: no hay derivación, datos ni correo;
//   - nadie elige «Notas de crédito» comprando (deriva) ni escribe «asesor»;
//   - `stopOnEffect` corta si algo deriva o califica.
const METROVALORES_CHATWOOT = { base: 'https://app.chatwoot.com', account: 200097,
  orgId: '6300f698-7fe9-4c1a-8717-90ae1d3cfced', projectId: 'a4ba2fd1-0318-448e-a7ff-e8b146e26733' };
const metrovalores = {
  chatwoot: METROVALORES_CHATWOOT,
  stopOnEffect: true,
  silentTest: true,
  scenarios: [
    { id: 'A1', name: 'Conversación 26 literal', script: ['Buen día, por favor quiero invertir en papel comercial AAA o AA+'],
      expect: 'pregunta_6 (monto): Comprar deducido, Papel Comercial por mención.', expectNode: 'pregunta_6' },
    { id: 'A2', name: 'Producto de una sola rama', script: ['Me interesa el papel comercial'],
      expect: 'pregunta_6 (monto).', expectNode: 'pregunta_6' },
    { id: 'A3', name: 'Conversación 25 literal: nota de crédito está en las dos ramas',
      script: ['Hola buenas tardes !', 'Tengo una nota de crédito de $392 que me gustaría negociar', 'Vender'],
      expect: 'Bienvenida, P1 (ambiguo) y, con «Vender», pregunta_10_2 sin volver a preguntar el instrumento.', expectNode: 'pregunta_10_2' },
    { id: 'A4', name: 'Salto desde la pregunta en pantalla', script: ['Quiero acciones', 'Papel comercial'],
      expect: 'P1 (acciones está en las dos ramas) y, con «Papel comercial», pregunta_6.', expectNode: 'pregunta_6' },
    { id: 'A5', name: 'Cambio de rama a mitad', script: ['Quiero comprar', 'Mejor quiero vender acciones'],
      expect: 'pregunta_5 y luego pregunta_9_2 (Vender + Acciones), no pregunta_10.', expectNode: 'pregunta_9_2' },
    { id: 'A6', name: 'Regresión: venta de nota de crédito', script: ['Hola', 'Quiero vender una nota de crédito'],
      expect: 'Bienvenida y pregunta_10_2.', expectNode: 'pregunta_10_2' },
    { id: 'A7', name: 'Pregunta por un producto de una sola rama', script: ['¿Cuál es la rentabilidad del papel comercial?'],
      expect: 'Responde (modelo) y queda en pregunta_6.', expectNode: 'pregunta_6' },
    { id: 'A8', name: 'Pregunta por algo de las dos ramas', script: ['¿Cuánto pagan por las acciones?', 'Vender'],
      expect: 'Responde y pregunta P1; con «Vender», pregunta_9_2.', expectNode: 'pregunta_9_2' },
    { id: 'A9', name: 'Preguntar qué es una opción en pantalla no la elige', script: ['Quiero comprar', '¿Qué son las obligaciones?'],
      expect: 'pregunta_5 y, tras responder, sigue en pregunta_5.', expectNode: 'pregunta_5' },
    { id: 'A10', name: 'Pregunta general', script: ['Hola, ¿qué alternativas de inversión tienen?'],
      expect: 'Responde y pregunta P1.', expectNode: 'pregunta_1' },
    { id: 'A11', name: 'Mercado secundario está en las dos ramas', script: ['Quiero cotizar papel comercial del mercado secundario'],
      expect: 'P1 (ambiguo).', expectNode: 'pregunta_1' },
  ],
};
// Después de publicar los sinónimos aprobados por el dueño: «invertir» en Comprar y «bono del estado» en Bonos de Jubilados.
const metrovalores_sinonimos = {
  chatwoot: METROVALORES_CHATWOOT,
  stopOnEffect: true,
  silentTest: true,
  scenarios: [
    { id: 'B1', name: '«invertir» es Comprar', script: ['Quiero invertir en acciones'],
      expect: 'pregunta_10 (monto de acciones).', expectNode: 'pregunta_10' },
    { id: 'B2', name: '«bono del estado» al vender', script: ['Quiero vender un bono del estado'],
      expect: 'pregunta_14_2 (características del bono).', expectNode: 'pregunta_14_2' },
    { id: 'B3', name: '«bonos del estado» al invertir', script: ['Quiero invertir en bonos del estado'],
      expect: 'pregunta_8 (monto).', expectNode: 'pregunta_8' },
  ],
};

// El flujo completo de punta a punta, en el ENTORNO DE PRUEBAS: de la primera palabra del cliente hasta que el lead
// aparece en «Leads por atender» con un asesor, y hasta la fila de SQL calificado que se le cobrará al negocio.
// `inboxEvidence: true` hace que el arnés, al terminar, espere al despachador y lea lo que ninguna otra suite mira:
// `lead_assignments`, `public.leads_to_attend`, `qualification_sql_events`, los avisos y `billing_qualified_leads`.
//
// LOS GUIONES SALEN DEL ÁRBOL VIVO DE PRUEBAS, no de este comentario (leído el 2026-12-22 en `fhbprhcqynsqfafceuxk`):
//   P0 intencion_principal  1. Quiero una cotización → P1   2. Quiero asesoría → P2
//   P1 seguro_cotizacion    1. Vehicular → qualify (reunión)  …  6. Otro seguro → handoff (pide datos antes)
//   P2 seguro_asesoria      1..6 → handoff, todas con «Pedir datos antes de pasar al equipo»
//   Las cuatro preguntas tienen `fallback = handoff`: sin respuesta clara, pasa al equipo.
// Si el negocio cambia su árbol, estos números de opción dejan de valer: vuelve a leer la base antes de correr.
//
// QUÉ CUENTA COMO SQL (docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md): lo decide Postgres en
// `qualification_sql_rule`, y el disparador `register_qualification_sql_on_change` escribe la fila. Por eso
// `expectSqlRule` afirma sobre la REGLA, no sobre el texto que redacte el modelo.
const flujoProdtest = {
  chatwoot: prodtest.chatwoot,
  inboxEvidence: true,
  scenarios: [
    { id: 'F01', name: 'Opción que lleva a la reunión: es SQL y el lead queda con un asesor',
      script: ['hola', 'Ana Pérez', '1', '1'],
      persona: PERSON('Ana Pérez', '0991234567', 'Quieres cotizar un seguro vehicular. Correo soporte@simpliaconsulting.com, ciudad Quito. Reunión el jueves a las 10:00.'),
      maxGoalTurns: 6,
      expectSqlRule: 'option_to_booking', expectInbox: true,
      expect: 'Reserva guardada, un SQL `option_to_booking` y el lead en «Leads por atender» con asesor.' },
    { id: 'F02', name: 'Opción que pasa al equipo pidiendo datos: es SQL al dar el primer dato',
      script: ['hola', 'Luis Torres', '2', '1'],
      persona: PERSON('Luis Torres', '0987654321', 'Necesitas asesoría sobre un seguro vehicular. Correo soporte@simpliaconsulting.com, ciudad Guayaquil. No quieres agendar: prefieres que te llamen.'),
      maxGoalTurns: 4,
      expectSqlRule: 'option_to_team_with_data', expectInbox: true,
      expect: 'Deriva al equipo, un SQL `option_to_team_with_data`, correo al asesor y el lead en su bandeja.' },
    { id: 'F03', name: 'Sin respuesta clara: pasa al equipo y NO se cobra',
      script: ['hola', 'Carla Ruiz', 'asdfgh', 'qwerty', 'no sé'],
      expectSqlRule: null, expectInbox: true,
      expect: 'Deriva por «sin respuesta clara»: el lead llega a la bandeja y ninguna fila de SQL cuenta.' },
    { id: 'F04', name: 'Pide una persona fuera de las preguntas: NO se cobra',
      script: ['hola', 'Mario Ruiz', 'quiero hablar con un asesor'],
      expectSqlRule: null, expectInbox: true,
      expect: 'Deriva por pedido del cliente: bandeja con asesor y ninguna fila de SQL que cuente.' },
  ],
};

export const SUITES = { metrovalores, metrovalores_sinonimos, test3, test4, testpayhone, test100, prodtest, prodeseg, preguntasProdeseg, ubicacionProdtest, enlaceProdtest, mapaProdtest, mapaTest3, mapaTest100, mapaReservaProdtest, mapaReservaTest100, plan6Prodtest, plan7Prodtest, flujoProdtest };
