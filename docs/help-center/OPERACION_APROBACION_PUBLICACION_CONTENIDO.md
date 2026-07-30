# Operación de aprobación y publicación de contenido

**Objetivo:** convertir los guiones técnicos en contenido comercial aprobado, grabarlo, publicarlo sin exponer borradores y mantenerlo vigente.

## 1. Principios

1. La infraestructura puede estar desplegada con el contenido apagado.
2. Ningún video llega al cliente mientras siga en `draft`.
3. Un guion correcto técnicamente todavía necesita revisión comercial.
4. Los videos futuros no se graban sin pantalla final.
5. La publicación es gradual y reversible.
6. El Word y el Markdown deben permanecer sincronizados.
7. La UI cliente no comunica decisiones internas.

## 2. Roles operativos

| Rol | Responsabilidad |
|---|---|
| Responsable técnico | Verifica rutas, nombres, permisos, límites y secuencia real |
| Responsable comercial | Convierte el lenguaje técnico a una explicación clara y orientada a valor |
| Jefatura | Aprueba catálogo, guiones, prioridades y orden de lanzamiento |
| Presentador | Graba voz y pantalla según la versión aprobada |
| Editor | Recorta, protege datos y asegura calidad visual y sonora |
| Platform admin | Carga metadatos, URLs, estados y activa el centro |
| Soporte | Revisa dudas repetidas y propone mejoras |
| Producto | Mantiene contenido alineado con cambios de interfaz |

Una persona puede cumplir varios roles, pero la aprobación final no debe inferirse por haber grabado el video.

## 3. Estados editoriales

| Estado técnico | Uso |
|---|---|
| `draft` | En revisión, sin visibilidad cliente |
| `future` | Tema definido, pero pantalla o alcance no está terminado |
| `published` | Aprobado y visible para los roles configurados |
| `archived` | Retirado sin borrar trazabilidad |

Para gestión interna se recomienda añadir en la matriz de producción una columna editorial:

- `Pendiente de revisión técnica`.
- `Pendiente de ajuste comercial`.
- `Pendiente de aprobación`.
- `Aprobado para grabar`.
- `Grabado`.
- `En QA`.
- `Listo para publicar`.
- `Publicado`.
- `Regrabar`.

Esa columna no reemplaza el estado productivo y no se muestra al cliente.

## 4. Flujo por video

### Paso 1. Revisión técnica

Verificar:

- Que la ruta y pantalla existan.
- Que el rol mencionado tenga permiso.
- Que la secuencia coincida con la app.
- Que no se prometa una función futura.
- Que no se soliciten credenciales eliminadas.
- Que Chatwoot no aparezca en ningún momento como configuración del cliente (WhatsApp sí es un canal de contacto visible: un botón en Contactarnos, no una configuración que el cliente realiza).
- Que OpenAI no se solicite al negocio.
- Que la duración estimada no supere cinco minutos.

Salida: guion técnicamente correcto.

### Paso 2. Ajuste comercial

Convertir:

- “La función realiza X” en “Aquí puedes lograr Y”.
- Términos técnicos en lenguaje cotidiano.
- Listas extensas en pasos simples.
- Advertencias internas en instrucciones útiles.

No cambiar:

- Límites reales.
- Nombres de campos.
- Permisos.
- Dependencias.
- Condiciones de uso.

Salida: guion comercialmente claro sin perder exactitud.

### Paso 3. Aprobación de jefatura

La aprobación debe cubrir:

- Título.
- Objetivo.
- Audiencia.
- Duración.
- Narración.
- Acciones en pantalla.
- Orden de publicación.
- Necesidad de dividir o eliminar el video.

Registrar aprobador, fecha y versión.

### Paso 4. Preparación del entorno

- Usar negocio demo o datos controlados.
- Limpiar notificaciones y pestañas innecesarias.
- Ocultar tokens, IDs, correos, teléfonos y datos reales.
- Definir resolución de grabación.
- Preparar filtros y fechas para que exista información visible.
- Ensayar el recorrido completo una vez.

### Paso 5. Grabación

- Duración entre uno y cinco minutos.
- Una intención principal por video.
- Cursor lento.
- Zoom suficiente para leer.
- Sin silencios largos.
- Sin improvisar decisiones de producto.
- Repetir la toma si se expone información sensible.

### Paso 6. Edición

- Cortar esperas.
- Corregir errores de voz.
- Añadir portada breve si se aprueba una plantilla.
- Normalizar audio.
- Verificar que no haya datos sensibles en ningún fotograma.
- Mantener el contenido conciso.

### Paso 7. Loom

Configuración inicial:

- Alojamiento privado.
- Acceso compatible con usuarios autenticados de SimpliaLeads.
- URL HTTPS `/share/` o `/embed/`.
- Sin contraseña adicional que bloquee el iframe.
- Título consistente.

Convención sugerida:

`SL-HLP-V{NN}-{slug}-v{version}`

Ejemplo:

`SL-HLP-V02-acceso-navegacion-filtros-v1`

### Paso 8. Carga en `/admin`

Completar:

- Título.
- Slug.
- Descripción.
- Categoría.
- Prioridad.
- Duración en segundos.
- URL de Loom.
- Roles.
- Orden.
- `Empieza aquí`, si aplica.
- Transcripción, cuando esté disponible.
- Versión.
- Fecha de revisión.

Mantener en `draft` durante QA.

### Paso 9. QA

Validar:

- Reproducción dentro del modal.
- Enlace externo.
- Audio.
- Resolución.
- Duración.
- Título y descripción.
- Categoría.
- Orden.
- Visibilidad por rol.
- Desktop y móvil.
- Ausencia de datos sensibles.
- Correspondencia con la interfaz actual.

### Paso 10. Publicación

Cambiar a `published` solo después de QA. El interruptor global se activa al final, cuando el conjunto mínimo esté listo.

## 5. Ola mínima de lanzamiento

Propuesta de 12 videos:

| Orden | Video | Motivo |
|---:|---|---|
| 1 | Bienvenida a SimpliaLeads | Contexto general |
| 2 | Acceso, navegación, filtros y exportación | Uso básico |
| 3 | Ruta general del onboarding | Expectativas del alta |
| 4 | Fuentes y contexto del negocio | Calidad de configuración |
| 5 | Objetivo, agenda, sedes y campos del lead | Configuración comercial |
| 6 | Estilo del asistente y generación | Revisión del asistente |
| 7 | Integración Meta Ads Insights | Integración clave |
| 8 | Integración Meta CAPI | Conversión y atribución |
| 10 | Cómo leer Estrategia | Lectura gerencial |
| 13 | Cómo usar Seguimiento | Trabajo diario |
| 18 | Plan, consumo, facturación y pagos | Autogestión administrativa (guion aprobado por jefatura) |
| 20 | Soporte y problemas comunes | Cierre del recorrido |

Esta selección es una propuesta para aprobación. Jefatura puede sustituir videos sin reducir el mínimo de 12.

## 6. Segunda ola

Después del lanzamiento:

- Video 11: Embudo.
- Video 12: Operación.
- Video 14: Conversaciones.
- Video 15: Rendimiento Humano.
- Video 16: Tendencias y Calidad.
- Video 17: Reportes.

Condicional o futuro:

- Video 9: Google Calendar y Gmail, obligatorio para negocios con citas o reuniones.
- Video 19: Equipo y Ajustes; la parte de Ajustes se graba cuando el módulo Ajustes quede habilitado (en construcción, diseño en `docs/ajustes/`).

## 7. Flujo de FAQs

1. Revisar las 17 FAQs sembradas.
2. Compararlas con las 24 candidatas del plan.
3. Eliminar duplicados.
4. Corregir referencias a funciones o canales archivados.
5. Validar respuesta técnica.
6. Ajustar lenguaje comercial.
7. Asignar roles y categoría.
8. Vincular video relacionado cuando exista.
9. Mantener en `draft` durante QA.
10. Publicar el conjunto aprobado.

Antes de activar el Centro debe existir al menos una FAQ publicada. Operativamente se recomienda publicar una base suficiente por categoría, no limitarse al mínimo técnico.

## 8. Operación del soporte

Modelo híbrido vigente desde el 29 de julio de 2026 — detalle operativo completo en `OPERACION_SOPORTE_SLA_Y_CANALES.md`.

### 8.1 Lo que ve el cliente

- Botón de WhatsApp en Contactarnos, si su empresa tiene un grupo activo.
- Selector de módulo y categoría.
- Selector de urgencia.
- Campo para describir lo ocurrido, con opción de adjuntar una captura.
- Botón `Enviar solicitud`.
- Confirmación con código `SUP`.
- "Mis solicitudes": estado del caso, respuesta del equipo y opción de responder/reabrir.

### 8.2 Lo que no ve

- Dirección de correo interna.
- Nombre del responsable.
- Prioridad interna P0-P3.
- Plazos de SLA en horas.
- Notas internas (`is_internal=true`).
- Reglas de escalamiento.

### 8.3 Atención interna

1. Revisar el correo, el grupo de WhatsApp de la empresa y `/admin` > `Soporte`.
2. Si el caso llegó por WhatsApp, registrarlo como ticket con `source_channel='whatsapp_group'`.
3. Abrir el ticket por su código.
4. Asignar responsable.
5. Marcar primera respuesta (`admin_reply_ticket` para responder al cliente; `admin_add_ticket_note` para notas internas).
6. Cambiar estado conforme avance.
7. Agregar notas y adjuntos.
8. Resolver y documentar.
9. Cerrar.
10. Clasificar como FAQ, video, bug o mejora.

### 8.4 Cambio de destinatario

El correo vigente es interno y administrable. Para cambiarlo:

1. Actualizar el canal email activo desde `/admin`.
2. Actualizar `help_center_settings.support_email`.
3. Ejecutar prueba controlada.
4. Confirmar que el correo nuevo recibe el ticket.
5. Verificar que la UI cliente no cambió.
6. Actualizar esta documentación.

No se debe editar el frontend para cambiar el destinatario.

## 9. Revisión continua

Frecuencia sugerida:

| Actividad | Frecuencia |
|---|---|
| Revisar tickets repetidos | Semanal |
| Revisar enlaces de Loom | Mensual |
| Revisar contenido tras cambios de UI | En cada release afectado |
| Revisar roles y permisos | Trimestral |
| Revisar métricas de autoservicio | Mensual |
| Revisar destinatario de soporte | Mensual |

Regla: una duda repetida tres veces entra en evaluación como FAQ, video o mejora.

## 10. Activación inicial

Ya cerrado (29 de julio de 2026): FAQs depuradas, 23 en `published`, cobertura mínima por categoría cumplida, interruptor de FAQs activado.

Checklist restante, solo para Videos guía:

- [ ] 20 guiones revisados técnicamente (v2, sin jerga "BRE").
- [ ] Guiones de la primera ola ajustados a tono comercial.
- [ ] Jefatura aprobó catálogo y primera ola.
- [ ] 12 videos grabados.
- [ ] 12 videos cargados en Loom privado.
- [ ] 12 registros con URL válida.
- [ ] 12 videos en `published`.
- [ ] Roles y categorías revisados con contenido real.
- [ ] Formulario de soporte y botón de WhatsApp probados con correo/grupo real.
- [ ] Destinatario de correo confirmado.
- [ ] Grupos de WhatsApp de los negocios activos cargados.
- [ ] Desktop y móvil probados.
- [ ] Telemetría revisada.
- [ ] Interruptor de videos activado.
- [ ] Revisión posterior a publicación completada.

## 11. Retroceso

Si aparece un problema:

- Archivar el contenido puntual, o
- Desactivar el interruptor global.

El soporte puede mantenerse operativo aun con videos y FAQs apagados. No es necesario retirar la ruta `/ayuda`.

## 12. Control documental

Al cambiar un guion:

1. Editar `scripts/docs_generation/create_help_center_video_plan_docx.py`.
2. Regenerar Markdown y Word.
3. Renderizar el Word.
4. Revisar páginas.
5. Actualizar versión y fecha.
6. Registrar el cambio en el estado.

No mantener correcciones exclusivas en una copia de Word enviada por correo.
