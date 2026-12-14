# Espera de respuesta por negocio

## Qué controla

En **Asistente de Ventas → Disponibilidad del asistente**, cada negocio puede definir cuánto espera el asistente después de recibir un mensaje antes de responder. Esa ventana agrupa mensajes consecutivos de la misma conversación para contestarlos juntos. El valor recomendado y predeterminado es **90 segundos**; se admiten enteros de **10 a 180 segundos**. Un valor menor da una respuesta más rápida, pero aumenta la posibilidad de contestar antes de que el cliente termine de escribir.

Este ajuste es común a los objetivos **citas** y **reuniones**. Cambia de inmediato para mensajes nuevos, sin generar ni publicar una versión del prompt. Una ejecución que ya alcanzó el nodo de espera conserva el tiempo que leyó al entrar. No modifica las pausas de aproximadamente dos segundos entre fragmentos de una respuesta larga.

## Contrato técnico

- `bre.projects.response_wait_seconds`: entero `NOT NULL DEFAULT 90`, con restricción `10..180`. Cada negocio usa su proyecto activo; los existentes quedan en 90 al aplicar la migración.
- `onboarding-bre-api`: `get_bot_settings` devuelve `responseWaitSeconds`; `update_response_wait` exige administrador del negocio, valida el rango y registra `response_wait_updated` en `bre.audit_logs`. Es un ajuste de ejecución, por lo que no crea versión de prompt.
- En **ambos** workflows de n8n, `Resolve Business` selecciona el valor del proyecto resuelto a partir de la integración y cuenta Chatwoot del webhook. `Wait_0s` evalúa ese valor para esa ejecución. Si faltara un valor, usa 90; el rango también está protegido en la expresión.
- El script `scripts/n8n_set_business_response_wait.mjs` inspecciona, respalda y aplica únicamente las modificaciones necesarias en citas y reuniones. `scripts/n8n_set_wait_seconds.mjs --perfil-normal` conserva la expresión por negocio al restaurar otros tiempos operativos.

## Verificación operativa

1. Guardar un valor distinto de 90 en un negocio de prueba y volver a cargar la pantalla; debe persistir. Un valor fuera de 10..180 debe rechazarse.
2. Comprobar que `Resolve Business` devuelve el valor de **ese negocio** y que `Wait_0s` contiene la expresión dinámica en citas y reuniones.
3. Enviar dos mensajes seguidos dentro de la ventana y observar una sola respuesta. Probar luego un negocio sin ajuste manual y comprobar 90 segundos. No usar conversaciones reales para pruebas de velocidad.
4. Si se revierte el workflow, restaurar el JSON guardado en `scripts/.n8n_backups/`; la columna de base de datos es aditiva y puede permanecer sin afectar el valor anterior de 90.
