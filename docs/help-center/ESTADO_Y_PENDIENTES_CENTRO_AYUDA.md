# Estado y pendientes del Centro de Ayuda

**Corte:** 4 de septiembre de 2026 (actualiza el corte del 29 de julio de 2026)  
**Estado global:** FAQs y soporte híbrido (tickets + WhatsApp) en producción; catálogo de videos ampliado de 20 a 26 fichas para cubrir Campañas, Integraciones/Canales, Asistente de Ventas, Catálogo+RAG, Preguntas filtro y Reparto de leads (módulos que no existían el 29 de julio); **los 26 videos están producidos, subidos a R2 y `published`** — solo falta que un `platform_admin` encienda el interruptor global `videos_enabled` desde `/admin` → Soporte → Contenido — ver sección 12.

## 1. Resumen ejecutivo

El sidebar, `/ayuda`, Facturación, Equipo, soporte interno, datos, permisos, CORS y despliegue están implementados. Desde el 29 de julio de 2026 también están en producción: FAQs publicadas (23), el sistema de tickets visible para el cliente ("Mis solicitudes": estado, respuesta, adjuntos, reapertura) y WhatsApp como puerta de entrada adicional con un grupo por empresa. El registro de la decisión que llevó a exponer tickets y WhatsApp ya (en vez de dejarlo para una fase posterior) es `docs/business/SL-PMO-009_...md`.

Lo que falta para activar públicamente Videos guía es contenido: aprobación, grabación, Loom, QA y publicación. Las FAQs ya no tienen ese pendiente — están activas.

Soporte es funcional mediante WhatsApp, formulario, correo y Mis solicitudes. El cliente no ve la dirección interna ni explicaciones del canal ni del SLA.

## 2. Estado por frente

| Frente | Estado | Evidencia | Falta |
|---|---|---|---|
| Sidebar global | Terminado | `CustomerAppShell.tsx` y producción | Mantener |
| Onboarding fuera del sidebar | Terminado | Navegación y `ProtectedRoute` | Mantener regresión |
| `/ayuda` protegida | Terminado | `AppRouter.tsx` | Mantener |
| Tres pestañas | Terminado | `HelpCenterPage.tsx` | Contenido final |
| Mockup Videos guía | Terminado | Producción | Reemplazo automático al activar |
| Mockup Preguntas FAQ | Terminado | Producción | Reemplazo automático al activar |
| Formulario de soporte | Terminado | UI + `submit_support_request`, con categoría y adjuntos | Prueba controlada real con correo productivo |
| Mis solicitudes | Terminado | Cliente ve estado, respuesta, adjuntos y puede reabrir | Operación diaria |
| WhatsApp por empresa | Terminado, en población | `support_channels` + botón condicional en Contactarnos | Cargar el grupo de cada negocio activo (ninguno cargado aún) |
| Ticketing | Terminado | Tablas, API, SLA con pausas y `/admin` | Operación diaria |
| SLA | Terminado | Matriz P0-P3 corregida + pausa/recordatorio/cierre + cron cada 30 min | Monitorear en operación real |
| Control de cierre | Parcial | UI exige nota de resolución | Reforzar la misma regla en backend |
| Correo interno | Terminado | Amazon SES + canal activo | Prueba real y monitoreo |
| CORS | Terminado | `OPTIONS` 200 | Mantener |
| Administración de contenido | Terminado | `/admin` > Soporte > Contenido | Cargar Loom y aprobar videos |
| Administración de canales | Terminado | `/admin` > Soporte > Canales, incluido WhatsApp por empresa | Confirmar destino de correo y poblar grupos de WhatsApp |
| Eventos | Terminado | `help_center_events` | Revisar métricas tras uso |
| Videos | Guiones listos | Plan v2 (sin jerga "BRE") | Revisión, aprobación y grabación |
| FAQs | Publicadas | 23 en producción, cobertura mínima cumplida en las 6 categorías exigidas | Mantenimiento continuo |
| Interruptor de FAQs | Activo | `help_center_settings.faqs_enabled` | Mantener |
| Interruptor de videos | Correctamente apagado | `help_center_settings.videos_enabled` | Activar al cumplir barrera de 12 videos |
| Ajustes | Terminado y en producción | `/ajustes/{cuenta\|notificaciones\|elegir-plan\|facturacion\|equipo}`, Asistente de Ventas separado en `/asistente-de-ventas` | Video 19 y 23 (nuevos) |
| Campañas | Terminado y en producción | `/campanas`, seguimiento automático live; campañas puntuales anunciadas como `Próximamente` dentro de la página | Video 21 (nuevo) |
| Integraciones | Terminado y en producción | `/integraciones`, pestañas Canales (6 canales) y Meta Ads y CAPI (opcional) | Video 22 (nuevo) |
| Catálogo, RAG y preguntas filtro | Terminado y en producción | Módulos dentro de Asistente de Ventas | Videos 24 y 25 (nuevos) |
| Reparto de leads por producto | Terminado y en producción | `Equipo` + cola de `Seguimiento` | Video 26 (nuevo) |

## 3. Terminado

### Producto cliente

- Sidebar desktop y móvil.
- Dashboard, Ayuda, Facturación y Equipo integrados en el shell.
- Ajustes visible como `Próximamente`.
- Onboarding ausente del sidebar.
- Ruta automática al onboarding cuando está pendiente.
- Centro de Ayuda con tres pestañas.
- Mockups claros y orientados al usuario (Videos guía, mientras sigue apagado).
- Formulario sin información interna, con categoría y adjuntos.
- Confirmación mediante código y seguimiento posterior en Mis solicitudes.
- Botón de WhatsApp condicional al canal activo de la empresa.
- Preguntas FAQ publicadas y filtradas por rol.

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
- Envío por Amazon SES.
- SLA.
- Métricas.

### Datos

- 26 videos sembrados en `draft` (20 originales + 6 añadidos el 4 de septiembre de 2026; ver migración `20260904163025_help_videos_catalogo_v3.sql`).
- 23 FAQs `published`, cobertura mínima cumplida en las 6 categorías exigidas.
- Interruptor de FAQs activo; interruptor de videos desactivado.
- Mínimo de videos: 12.
- Canal email activo.
- Canal WhatsApp por empresa: capacidad desplegada, en población (ningún negocio real con grupo cargado todavía).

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

### FAQs — cerrado el 29 de julio de 2026

Ya no es parcial: se depuraron, se agregaron las dos categorías que exigía C08 (`zero_data`, `sql`) y se publicaron 23 FAQs con cobertura mínima de 2 por categoría en las 6 categorías exigidas (Empieza aquí, Dashboard, Datos en cero, SQL, Facturación, Soporte). El interruptor `faqs_enabled` está activo en producción.

### Controles y métricas de ticketing

La UI impide resolver o cerrar sin una nota de resolución, pero `support-api` todavía debe aplicar la misma validación para proteger llamadas directas. El resumen muestra tickets críticos y vencidos; aún no existe alerta específica para P0/P1 sin responsable o próximos a vencer, ni tablero agregado por organización, módulo y categoría.

Definición de terminado:

- Backend rechaza cierre sin nota.
- Prueba automatizada cubre el caso.
- Admin identifica P0/P1 sin responsable y próximos a vencer.
- Métricas se pueden segmentar por organización, módulo y categoría.

## 5. Pendiente de aprobación

### Catálogo

- Confirmar que sean 26 videos (actualizado el 4 de septiembre de 2026, ver `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md` v3.0).
- Confirmar los 12 de lanzamiento (la ola mínima original sigue siendo válida; los 6 videos nuevos entran en una segunda ola).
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
| FAQs `published` | **Cumplido** (23, cobertura mínima en 6 categorías) |
| Prueba real de soporte con correo productivo | Pendiente |
| Roles probados con contenido real | Pendiente con videos |
| Responsive probado con contenido real | Pendiente con videos |
| Destinatario de correo confirmado | Pendiente de prueba |
| Grupos de WhatsApp por empresa | Pendiente de poblar (ninguno cargado aún) |
| Interruptor de FAQs | **Activo** |
| Interruptor de videos | Apagado correctamente |

## 8. Fuera de alcance actual

- Cambio de plan.
- Downgrade.
- Cancelación.
- Cambio de método de cobro.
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
- ~~Existe una base de FAQs aprobada.~~ Cumplido el 29 de julio de 2026.
- El interruptor de videos está activo.
- Todos los roles ven lo correcto con contenido real.
- Soporte registra y notifica, por ticket y por WhatsApp.
- El correo fue probado con un caso controlado real.
- Los grupos de WhatsApp de los negocios activos están cargados.
- Las métricas se registran.
- El equipo conoce el runbook (`OPERACION_SOPORTE_SLA_Y_CANALES.md`).
- La documentación refleja la versión publicada.

Hasta entonces, el estado correcto es:

**FAQs y soporte híbrido (tickets + WhatsApp) operativos en producción; solo el contenido audiovisual (Videos guía) sigue pendiente de aprobación y grabación.**

## 12. Producción del catálogo completo (4-7 de septiembre de 2026)

Se construyó un pipeline reproducible de producción de video (`scripts/video/`, documentado en `PRODUCCION_DE_VIDEOS.md`) que compila cada video directamente desde su ficha en el Markdown: guion parseado por toma, narración generada con Microsoft Edge TTS (gratis, voz "Paloma C"), láminas de marca animadas (4 temas: `aurora`, `spotlight`, `signal`, `pulse`) y grabación real de la aplicación con guía en pantalla (foco, cursor, callouts) ensambladas con ffmpeg.

**Estado real al 9 de septiembre de 2026: los 26 videos están producidos, publicados y en vivo en R2.** El piloto (Video 1, Bienvenida) fue aprobado en estilo antes de escalar al resto. Los videos 2 y 21-26 usan grabación real de la app; el resto mezcla láminas y grabación según lo que cada guion necesita mostrar. Verificando la pantalla real de cada video se encontraron y corrigieron 4 desvíos de guion más (además del ya conocido de 6 vs. 9 tabs del Video 2): el módulo "Catálogo" de Asistente de Ventas se renombró a "Productos" en la UI, ese mismo módulo ganó una sección Documentos (RAG) no documentada, existe una pestaña técnica "Filtros" fácil de confundir con "Preguntas filtro", y el Video 21 no mencionaba el selector real "¿A qué leads?" de Campañas. También se corrigió que Ajustes ya no son rutas de primer nivel sino un solo hub con submenú (incluida la sección "Actividad", nueva y no documentada antes en este catálogo), y que Facturación ahora incluye una sección de Facturas descargables y evidencia de SQL por lead — ver `CLAUDE.md` para el detalle completo. El backend de `support-api` acepta video propio en R2 además de Loom (`tests/features/helpVideoUrlParity.test.mjs`). **R2 se habilitó, se aprobó con una nota de decisión al equipo, y los 26 videos se subieron, registraron y publicaron el 9 de septiembre** (ver `PRODUCCION_DE_VIDEOS.md` §5, incluido un bug real de autenticación que esto destapó y quedó corregido en `publish-video.mjs`). Lo único que sigue pendiente es que un `platform_admin` encienda `help_center_settings.videos_enabled` desde `/admin` → Soporte → Contenido — el mínimo de 12 ya está superado (26).
