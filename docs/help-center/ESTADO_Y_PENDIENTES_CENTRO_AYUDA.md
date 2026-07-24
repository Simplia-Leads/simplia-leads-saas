# Estado y pendientes del Centro de Ayuda

**Corte:** 23 de julio de 2026  
**Estado global:** desarrollo estructural terminado; lanzamiento editorial pendiente

## 1. Resumen ejecutivo

El sidebar, `/ayuda`, Facturación, Equipo, soporte interno, datos, permisos, CORS y despliegue están implementados. La aplicación puede permanecer así mientras jefatura revisa los guiones porque los clientes no reciben borradores.

Lo que falta para activar públicamente Videos guía y Preguntas FAQ es contenido: aprobación, grabación, Loom, QA y publicación.

Soporte ya es funcional mediante formulario y correo. El cliente no ve la dirección interna ni explicaciones del canal.

## 2. Estado por frente

| Frente | Estado | Evidencia | Falta |
|---|---|---|---|
| Sidebar global | Terminado | `CustomerAppShell.tsx` y producción | Mantener |
| Onboarding fuera del sidebar | Terminado | Navegación y `ProtectedRoute` | Mantener regresión |
| `/ayuda` protegida | Terminado | `AppRouter.tsx` | Mantener |
| Tres pestañas | Terminado | `HelpCenterPage.tsx` | Contenido final |
| Mockup Videos guía | Terminado | Producción | Reemplazo automático al activar |
| Mockup Preguntas FAQ | Terminado | Producción | Reemplazo automático al activar |
| Formulario de soporte | Terminado | UI + `submit_support_request` | Prueba controlada real |
| Ticketing | Terminado | Tablas, API y `/admin` | Operación diaria |
| Control de cierre | Parcial | UI exige nota de resolución | Reforzar la misma regla en backend |
| Correo interno | Terminado | Resend + canal activo | Prueba real y monitoreo |
| CORS | Terminado | `OPTIONS` 200 | Mantener |
| Administración de contenido | Terminado | `/admin` > Soporte > Contenido | Cargar Loom y aprobar |
| Administración de canales | Terminado | `/admin` > Soporte > Canales | Confirmar destino |
| Eventos | Terminado | `help_center_events` | Revisar métricas tras uso |
| Videos | Guiones listos | Plan v2.0 | Revisión, aprobación y grabación |
| FAQs | Borradores listos | 17 semillas + 24 candidatas | Depurar, aprobar y publicar |
| Interruptor global | Correctamente apagado | `help_center_settings` | Activar al cumplir barrera |
| Ajustes | Diseñado, en construcción | Sidebar deshabilitado; diseño canónico en `docs/ajustes/` | Implementar fases B-D del plan del módulo |
| Campañas / Integraciones | Futuro | Ítems `Próximamente` del sidebar (solo admins); specs en `docs/outbound/` | Desarrollar cuando toque su fase del roadmap |

## 3. Terminado

### Producto cliente

- Sidebar desktop y móvil.
- Dashboard, Ayuda, Facturación y Equipo integrados en el shell.
- Ajustes visible como `Próximamente`.
- Onboarding ausente del sidebar.
- Ruta automática al onboarding cuando está pendiente.
- Centro de Ayuda con tres pestañas.
- Mockups claros y orientados al usuario.
- Formulario sin información interna.
- Confirmación mediante código.

### Backend

- `support-api`.
- Preflight CORS.
- Autenticación por JWT.
- Autorización de `platform_admin`.
- Filtro por rol.
- Estados de contenido.
- Barrera de activación.
- Ticketing.
- Historial.
- Adjuntos privados.
- Canal email administrable.
- Envío Resend.
- SLA.
- Métricas.

### Datos

- 20 videos sembrados en `draft`.
- 17 FAQs sembradas en `draft`.
- Interruptor desactivado.
- Mínimo 12.
- Canal email activo.
- WhatsApp archivado.

### Calidad

- `npm run check` aprobado.
- Build productivo aprobado.
- Ruta de Ayuda visible en producción.
- Copy cliente depurado.
- CORS corregido.

## 4. Parcial

### Prueba real de correo

La lógica está desplegada, pero no se generó un ticket ficticio en producción durante la validación final. Se evitó enviar ruido al correo real.

Definición de terminado:

- Enviar un caso controlado.
- Confirmar código SUP.
- Confirmar fila de ticket.
- Confirmar actividad.
- Confirmar correo.
- Cerrar y marcar el caso como prueba.

### QA con contenido publicado

Los mockups fueron revisados, pero todavía no existen 12 Loom aprobados para probar el conjunto real.

Definición de terminado:

- Publicar en entorno controlado.
- Probar roles.
- Probar buscador.
- Probar categorías.
- Probar reproductor.
- Probar desktop y móvil.
- Volver a `draft` si aún no se lanza.

### FAQs

Las 17 semillas son base técnica, no aprobación editorial. Al menos una referencia heredada a WhatsApp debe corregirse antes de publicar.

Definición de terminado:

- Revisar las 17.
- Comparar con las 24 candidatas.
- Eliminar contradicciones.
- Aprobar por categoría.

### Controles y métricas de ticketing

La UI impide resolver o cerrar sin una nota de resolución, pero `support-api` todavía debe aplicar la misma validación para proteger llamadas directas. El resumen muestra tickets críticos y vencidos; aún no existe alerta específica para P0/P1 sin responsable o próximos a vencer, ni tablero agregado por organización, módulo y categoría.

Definición de terminado:

- Backend rechaza cierre sin nota.
- Prueba automatizada cubre el caso.
- Admin identifica P0/P1 sin responsable y próximos a vencer.
- Métricas se pueden segmentar por organización, módulo y categoría.

## 5. Pendiente de aprobación

### Catálogo

- Confirmar que sean 20 videos.
- Confirmar los 12 de lanzamiento.
- Confirmar el orden.
- Confirmar qué video graba cada responsable.

### Guiones

Para cada video:

- Validación técnica.
- Ajuste comercial.
- Aprobación de jefatura.
- Versión aprobada.
- Fecha y aprobador.

### FAQs

- Preguntas finales.
- Respuestas finales.
- Roles.
- Categorías.
- Vínculos con videos.

## 6. Pendiente de producción

- Grabar 12 videos.
- Editar.
- Ocultar datos sensibles.
- Subir a Loom.
- Obtener URLs válidas.
- Cargar metadatos.
- Cargar transcripciones si se aprueban.
- Ejecutar QA.
- Publicar.

## 7. Pendiente para lanzamiento

| Requisito | Estado |
|---|---|
| 12 videos aprobados | Pendiente |
| 12 videos grabados | Pendiente |
| 12 URLs Loom | Pendiente |
| 12 registros `published` | Pendiente |
| Al menos una FAQ `published` | Pendiente |
| Prueba real de soporte | Pendiente |
| Roles probados | Pendiente con contenido real |
| Responsive probado | Pendiente con contenido real |
| Destinatario confirmado | Pendiente de prueba |
| Interruptor global | Apagado correctamente |

## 8. Fuera de alcance actual

- Cambio de plan.
- Downgrade.
- Cancelación.
- Cambio de método de cobro.
- Ajustes funcionales.
- Chatbot de soporte.
- WhatsApp activo.
- Alertas automáticas de SLA.
- Publicación sin aprobación.

## 9. Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Grabar una pantalla que cambie | Media | Medio | Confirmar estabilidad antes de grabar |
| Publicar FAQ heredada incorrecta | Media | Alto | Revisión editorial obligatoria |
| Exponer datos en video | Media | Alto | Datos demo y revisión cuadro a cuadro |
| URL Loom sin permiso | Media | Alto | QA dentro y fuera del modal |
| Correo no entregado | Baja/Media | Alto | Ticket primero, nota de error y prueba controlada |
| Cierre directo sin resolución | Baja | Medio | Validación backend pendiente y UI ya protegida |
| Activar con contenido incompleto | Baja | Alto | Barrera backend |
| Rol ve contenido indebido | Baja | Alto | Prueba por rol |
| Documentos divergen | Media | Medio | Generador único |

## 10. Próximas acciones

Orden recomendado:

1. Jefatura revisa el plan Word v2.0.
2. Producto registra observaciones por video.
3. Tecnología corrige exactitud.
4. Comercial ajusta tono.
5. Jefatura aprueba primera ola.
6. Se asignan grabaciones.
7. Se producen los 12 Loom.
8. Se depuran y aprueban FAQs.
9. Se cargan contenidos en `/admin`.
10. Se ejecuta QA.
11. Se prueba un ticket real.
12. Se activa el Centro de Ayuda.
13. Se monitorean métricas y tickets.

## 11. Definición de finalización

Este alcance se considera completamente lanzado cuando:

- El sidebar y las rutas continúan estables.
- Existen 12 videos aprobados y reproducibles.
- Existe una base de FAQs aprobada.
- El interruptor está activo.
- Todos los roles ven lo correcto.
- Soporte registra y notifica.
- El correo fue probado.
- Las métricas se registran.
- El equipo conoce el runbook.
- La documentación refleja la versión publicada.

Hasta entonces, el estado correcto es:

**Infraestructura terminada, soporte operativo y contenido audiovisual pendiente de aprobación.**
