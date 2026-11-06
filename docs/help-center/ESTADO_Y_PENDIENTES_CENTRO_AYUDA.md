# Estado y pendientes del Centro de Ayuda

**Corte:** 6 de noviembre de 2026, comprobado en la base.

## 1. Resumen

`/ayuda` está en producción con sus tres pestañas: Videos guía, Preguntas FAQ y Soporte. Los dos interruptores están encendidos (`help_center_settings`).

| Dato | Hoy |
|---|---|
| Videos publicados | 26 de 26, en R2 |
| FAQs publicadas | 23, con cobertura mínima en las 6 categorías exigidas |
| Interruptores | `faqs_enabled` y `videos_enabled` encendidos |
| Tickets registrados | 0 |
| Grupos de WhatsApp por empresa | 0 |

Soporte funciona con formulario, correo, «Mis solicitudes» y WhatsApp si la empresa tiene grupo. El cliente no ve la dirección interna ni explicaciones del canal o del SLA.

## 2. Estado por frente

| Frente | Estado | Falta |
|---|---|---|
| Sidebar, `/ayuda`, pestañas | Terminado | — |
| Formulario de soporte y adjuntos | Terminado | Prueba controlada real con correo |
| Mis solicitudes | Terminado | Operación diaria |
| WhatsApp por empresa | Capacidad desplegada | Cargar el grupo de cada negocio activo |
| Ticketing y SLA (P0-P3, pausa, recordatorio, cierre) | Terminado | Monitorear en operación real |
| Control de cierre | Parcial | La UI exige nota; falta en el backend |
| Administración de contenido y canales | Terminado | Confirmar destino de correo |
| Videos | Publicados | **Videos 3 a 6 desactualizados** (§3) |
| FAQs | Publicadas | Mantenimiento |

## 3. Pendiente

### Videos 3 a 6: muestran el onboarding anterior

`videos_enabled` ya está encendido, así que **los clientes ven hoy esos cuatro videos con la interfaz de antes del rediseño del 15 de octubre**. Hay que regrabarlos o retirarlos: `PRODUCCION_DE_VIDEOS.md` §10 tiene las dos opciones. Revisa también los videos 7 a 9, que siguen siendo correctos pero no muestran el botón «Ver guía paso a paso».

### Prueba real de correo

Con 0 tickets, el camino completo nunca se probó con un caso real. Terminado es: enviar un caso controlado, confirmar código SUP, fila, actividad y correo, y cerrarlo marcado como prueba.

### QA con contenido publicado

Probar roles, buscador, categorías y reproductor, en escritorio y móvil.

### Controles y métricas de ticketing

- `support-api` debe rechazar un cierre sin nota de resolución, con prueba automatizada. Hoy solo lo impide la UI.
- Alerta de P0/P1 sin responsable o por vencer.
- Métricas por organización, módulo y categoría.

### WhatsApp

Poblar los grupos de los negocios activos, empezando por PRODESEG.

## 4. Fuera de alcance actual

Cambio de plan, downgrade, cancelación y cambio de método de cobro desde Ayuda, y chatbot de soporte.

## 5. Riesgos

| Riesgo | Mitigación |
|---|---|
| Un video muestra una pantalla que cambió | Revisar el catálogo tras cada rediseño |
| Exponer datos en un video | Datos demo y revisión cuadro a cuadro |
| Correo no entregado | El ticket se crea antes y queda una nota de error |
| Cierre directo sin resolución | UI protegida; validación de backend pendiente |
| Un rol ve contenido indebido | `audience_roles` en la API y prueba por rol |

## 6. Cómo se producen los videos

`scripts/video/` compila cada video desde su ficha: narración con Edge TTS, láminas de marca y grabación real de la app. Runbook: `PRODUCCION_DE_VIDEOS.md`. Las fichas están en `Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md`. `support-api` acepta Loom y R2 (`helpVideoUrlParity`).
