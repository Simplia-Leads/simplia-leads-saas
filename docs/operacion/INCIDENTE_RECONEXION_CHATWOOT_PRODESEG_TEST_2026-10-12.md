# Reconexión de Chatwoot de Prodeseg Test — 12 de octubre de 2026

## Qué ocurrió

La ejecución `49254` de Reuniones, iniciada a las 16:29 de Ecuador, recibió un mensaje entrante de la cuenta `1` de una instancia self hosted llamada «Seguros Suarez». La URL del webhook contenía el token de ruta de Prodeseg Test, pero la conexión que constaba en `organization_chatwoot_accounts` seguía apuntando a la cuenta `165009` de Chatwoot Cloud. `Resolve Business` no devolvió un negocio y el guardián `BUSINESS_RESOLVED_GATE` detuvo la ejecución. No se llegó al control `bot_enabled`; tampoco se usaron datos de otro negocio ni se respondió al visitante.

Las ejecuciones posteriores `49306` y `49330` llegaron desde la cuenta Cloud `165009`, resolvieron Prodeseg Test con `bot_enabled=false` y terminaron sin respuesta. El interruptor del asistente funciona para la conexión registrada.

## Por qué no se pudo cambiar la conexión

El formulario de administración aceptó la URL self hosted y el número de cuenta, pero `organization-integrations-api` rechazó el token por una comprobación previa del texto `role`/`permissions` en `GET /api/v1/profile`. La representación del perfil puede variar por versión. La operación que la integración realmente necesita es administrar los webhooks de esa cuenta.

## Corrección

- La validación mantiene la comprobación de que el token pertenece a la cuenta y usa `GET /api/v1/accounts/{id}/webhooks` como prueba efectiva del permiso. Si Chatwoot devuelve 403, hay que usar el API access token de un usuario administrador de la cuenta. No se elude el permiso de Chatwoot.
- La [política de Webhooks de Chatwoot](https://github.com/chatwoot/chatwoot/blob/develop/app/policies/webhook_policy.rb) exige rol administrador para listar, crear, actualizar y borrar estos webhooks.
- El formulario explica dónde obtener el token correcto.
- Al reemplazar una conexión, la API conserva la referencia y el token anteriores. Tras verificar los webhooks de la instancia nueva, intenta retirar las URLs antiguas de sincronización y bot para que no sigan provocando errores de enrutamiento. Un fallo de limpieza se presenta como advertencia.

## Verificación pendiente de la instancia

La cuenta self hosted todavía requiere una reconexión exitosa desde Admin con URL completa, cuenta `1` y un token que pueda administrar webhooks. No cambiar la fila de conexión directamente en la base de datos: ese atajo omite la validación, los secretos y la creación de webhooks. Tras guardar, confirmar `chatwoot_base_url`/`chatwoot_account_id`, el estado `bot_enabled=false` y una ejecución entrante que llegue al fin limpio del flujo.
