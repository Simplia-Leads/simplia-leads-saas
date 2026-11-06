# Recorrido comercial: activación y revisión

> **Estado vigente (14 de octubre de 2026):** el motor está activo **para todos los negocios**. Si no hay fila en `qualification_runtime_rollouts`, el motor queda en `enforce` (migración `20261014100000`, que además pasó a `enforce` las filas existentes, incluida la de PRODESEG real). Un negocio sin versión publicada con instantánea del árbol sigue con el asistente normal, nunca con un traspaso; el motor se activa solo en cuanto publique. Para revertir un negocio basta una fila `off`. Estado por negocio y comportamiento completo: [Manual del asistente de ventas](./MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §12. Lo que sigue es el historial del rollout original (12-13 oct).

**Estado al 12 oct 2026:** esquema, funciones Edge, interfaz y ambos flujos n8n instalados en producción. Hay dos filas de `qualification_runtime_rollouts`: PRODESEG real en `off` y Prodeseg Test en `enforce`; `qualification_billing_cutovers` no tiene filas, por lo que el cobro nuevo permanece desactivado. Prodeseg Test publicó v3 con instantánea y raíz P1; sus ramas terminadas permiten continuar hacia agenda por indicación del negocio. El secreto interno se resuelve desde Vault en ambos flujos. Los archivos del lead se deshabilitaron por decisión del usuario hasta disponer de escáner. Ver [comportamiento y cambios](./COMPORTAMIENTO_Y_CAMBIOS_2026-10-12.md).

> **Actualización del 13 de octubre:** Prodeseg Test publicó v4; una derivación ya no depende de un equipo de Chatwoot y se entrega por una cola persistente de correo con reintentos. El `CHECK` que exigía `handoff_team_id` fue retirado. La guía vigente y la reversión están en [Conversaciones y derivaciones](./CONVERSACIONES_Y_DERIVACIONES_2026-10-13.md). Los pasos históricos siguientes explican el rollout original y no deben usarse para configurar un equipo obligatorio.

## Estado de los tres árboles activos (lectura de producción, 12 oct 2026)

| Negocio | Raíz actual | Hallazgo | Estado y siguiente paso |
| --- | --- | --- | --- |
| Coriesgos Corredores de Seguros | Tipo de seguro | «Solo SOAT» termina sin resultado comercial; la pregunta abierta de inversión/plazo tampoco tiene salida explícita. Tiene versión publicada anterior al esquema de instantáneas. | El negocio decide si cada salida califica, deriva o no aplica; publicar una versión revisada con instantánea. |
| PRODESEG | «Hola, ¿cómo puedo ayudarte?» | La raíz fue creada después de la pregunta de producto. Tres preguntas de texto libre piden cédula, correo, ciudad, placa, edad o género junto a datos comerciales. «Otro» y otros finales son ambiguos. Solo hay candidato. | Quitar la bienvenida del árbol; hacer P1 «¿Qué tipo de seguro…?»; mover datos personales a Datos del lead; pedir al negocio el resultado de cada salida y publicar una versión revisada. |
| Prodeseg Test | Tipo de seguro (P1) | Publicada v3 con cinco nodos, preguntas comerciales más naturales y salidas que permiten agenda; sin preguntas personales agrupadas. | `enforce` activo en Test; comprobar conversaciones reales y reservas. No hay hora de corte SQL. |

Ninguna salida histórica `end_branch` se transforma en SQL. La conversión por la nueva regla requiere una salida `qualify`, intención comercial y contacto utilizable. El alta de `qualification_billing_cutovers` se hace por negocio tras revisar el árbol y observar conversaciones reales; aplicar las migraciones no establece una hora de corte.

Se creó y verificó el equipo «Calificación de leads» con un administrador miembro en PRODESEG real (`team_id=14693`) y Prodeseg Test (`team_id=1`); sus filas de rollout tienen `handoff_team_id`. La instancia de Coriesgos respondió HTTP 503 y no permitió verificar un equipo.

## Orden de despliegue

1. Ejecutar `npm run check`, pruebas de paridad y grafo n8n, y `npm run verify:n8n` contra los flujos actuales.
2. Aplicar las migraciones `20261008120000`, `20261011120000` a `20261011170000` y `20261012100000`. El valor de `stage` es `off` si no existe una fila de rollout. La última migración audita las decisiones humanas con motivo comercial y exige que ya esté vigente la hora de corte.
3. Desplegar `qualification-runtime-api` y `lead-file-upload-api` con `--no-verify-jwt`: cada una valida su propio secreto o enlace firmado. Desplegar `lead-file-maintenance-api` con la verificación JWT normal y actualizar `onboarding-bre-api` con su configuración previa `--no-verify-jwt`. La carga de archivos del lead permanece deshabilitada por defecto (`LEAD_FILE_UPLOADS_ENABLED` distinto de `true`) y un campo de archivo activo se rechaza desde la configuración. Antes de reabrirla se necesitan `LEAD_FILE_LINK_SECRET`, `LEAD_FILE_SCANNER_URL` y `LEAD_FILE_SCANNER_TOKEN`, una revisión de seguridad y pruebas con adjuntos reales.
4. Importar los flujos locales de citas y reuniones después de comprobar sus credenciales, activar sus versiones nuevas y repetir `verify:n8n`. El nodo `Resolve Business` obtiene el secreto interno de Vault: la credencial PostgreSQL del flujo necesita permiso de lectura sobre `vault.decrypted_secrets` para ese secreto. No copiar el secreto a un nodo ni al repositorio.
5. Publicar versiones revisadas de los árboles activos. Configurar `qualification_runtime_rollouts.handoff_team_id` con un equipo real de la misma cuenta de Chatwoot. El `CHECK` impide `enforce` sin equipo de derivación.
6. Poner primero `observe` por negocio y contrastar rutas, datos recibidos, derivaciones, reservas y eventos de cobro contra conversaciones reales. Después activar `enforce` por negocio. Crear `qualification_billing_cutovers` solo al aprobar el criterio de elegibilidad y registrar la hora de corte.

El enlace privado admite PDF, JPEG, PNG o WebP, hasta tres archivos de 10 MB por dato. El archivo queda en cuarentena hasta el resultado del escáner. El trabajo horario elimina los archivos 90 días después del cierre de la solicitud; el borrado de organización también encola la eliminación. La carga por chat para documentos corrientes requiere un adaptador de adjuntos de Chatwoot y una prueba con webhooks reales antes de habilitarla. Cédulas y salud se reciben únicamente por enlace privado.

## Pruebas de aceptación por negocio

- Consulta factual aislada: responde con el catálogo y no inicia P1 ni pide datos.
- «Quiero cotizar» o un «sí» tras una invitación explícita: inicia P1; sigue solo la flecha elegida y termina por salida explícita.
- «1» ante un bloque heredado de cuatro datos: no registra ninguno ni abre agenda.
- Pregunta de catálogo entre P2 y P3: responde y conserva P2. Un dato temprano pendiente se retoma después de contestar la duda.
- Dos opciones incompatibles: pide cuál atender primero. Respuesta confusa: reformula una vez y deriva tras el segundo fallo. «Sin respuesta» en pregunta opcional sigue su flecha configurada.
- Derivación: asigna la conversación al equipo configurado y la deja abierta. Sin equipo, `enforce` no se puede habilitar.
- Reserva: consulta autorización antes de ofrecer horarios y antes de insertar; solo confirma al cliente tras persistir y confirmar la solicitud. En reuniones, el evento de calendario precede al registro porque aporta el enlace; si falla el registro, el flujo cancela el evento y avisa al visitante y al equipo.
- Cobro: un solo SQL por conversación, con regla histórica antes del corte y evento explícito después. El período que cruza el corte muestra ambos conteos.
- Calificación humana: un miembro autorizado abre el historial, indica el motivo comercial y confirma. Requiere contacto utilizable, versión publicada y hora de corte vigente; si aún no hay solicitud, la crea con la única configuración del negocio. Si hay varios proyectos y ninguno está vinculado de forma inequívoca a la conversación, la acción no aparece. El motivo y el evento se guardan en la misma transacción. **Estado (2026-11-05):** ningún negocio tiene hora de corte, así que el botón «Marcar SQL» no aparece en ninguno. El error de CORS que también lo impedía ya está corregido (`qualification-runtime-api` v44).

## Reversión

Cambiar el negocio a `off` detiene la nueva lógica en el siguiente mensaje sin borrar solicitudes o auditoría. Restaurar las versiones anteriores de n8n y de las funciones si falla la integración. No eliminar instantáneas ni eventos ya registrados; corregir la decisión y auditarla. Si un evento de calendario quedó sin cita persistida, cancelarlo y avisar al equipo antes de reintentar.
