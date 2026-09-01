# Manual de uso de Grafana — SimpliaLeads

**Código:** SL-OBS-001 · v1.0
**Fecha:** 2026-09-01
**Audiencia:** cualquiera que necesite investigar un error real de un usuario, revisar el rendimiento de la app, o entender qué ve/no ve esta herramienta

## 1. Qué es Grafana aquí, en una frase

**Grafana es la ventana a lo que le pasa de verdad a un usuario en su navegador**, en tiempo real: errores de JavaScript que nunca llegaron a un ticket de soporte, cuánto tarda en cargar el Dashboard, y si una petición al backend falló silenciosamente. No es un panel de "métricas de negocio" (eso lo cubre el propio Dashboard de SimpliaLeads) — es observabilidad técnica del producto en sí.

**Por qué existe y qué resuelve que nada más resolvía**: `simplia-leads-saas` (el sitio) corre en Cloudflare Workers en modo "solo archivos estáticos" — no ejecuta código propio por cada visita, así que **no genera ningún registro de lo que pasa después de que el HTML se sirve**. Todo lo interesante (un botón que falla, una pantalla en blanco, una API que tarda 8 segundos) ocurre **dentro del navegador del usuario**, en un lugar que Cloudflare no puede ver. Grafana, mediante una librería instalada en la propia app (Grafana Faro), sí lo ve — porque corre ahí mismo, en el navegador de cada usuario real.

## 2. Dónde entrar

**URL:** `https://jollyreed1761.grafana.net`
**Cómo entrar:** botón "Sign in with Grafana.com", con la cuenta `gerencia@simpliaconsulting.com` (la misma cuenta con la que se creó el stack).

![Pantalla de login de Grafana Cloud](evidencia_manual_grafana_2026-09-01/01_pantalla_login.png)

*Así se ve al entrar por primera vez — captura real tomada el 2026-09-01. Es la puerta única: no hay una URL distinta para cada sección, todo lo de abajo vive dentro de este mismo stack una vez adentro.*

**Datos del stack** (por si hace falta identificarlo entre varios, o dárselo a alguien de soporte de Grafana):

| Dato | Valor |
|---|---|
| Nombre del stack | `jollyreed1761` |
| URL | `jollyreed1761.grafana.net` |
| Instance ID | `1813672` |
| Región | `prod-us-east-3` |
| Plan | Free forever (no es una prueba con vencimiento) |
| App instrumentada | `simplialeads-frontend` (así aparece etiquetado todo el tráfico real) |

## 3. El mapa: dos formas de ver la misma información

Adentro de Grafana hay dos caminos para llegar a lo mismo — conviene saber cuál usar según lo que se busca.

### 3.1 "Frontend Observability" — el camino rápido, hecho para esto

En el menú lateral izquierdo, la app **Frontend Observability** es la vista pensada específicamente para lo que Faro manda: errores de JavaScript agrupados, Core Web Vitals (qué tan rápido se siente la app para un usuario real), sesiones y navegación por página. Es el punto de entrada recomendado para el 90% de las preguntas ("¿hubo errores hoy?", "¿la app se siente lenta?").

![Frontend Observability, con simplialeads-frontend como la única app activa](evidencia_manual_grafana_2026-09-01/02_frontend_observability_lista.png)

*Al entrar a "Observability → Frontend" aparece una sola app activa: `simplialeads-frontend`. Es el único punto de entrada — no hay que buscar entre varias.*

### 3.2 "Explore" — el camino manual, para investigar algo específico

En el menú lateral, **Explore** deja consultar directamente las dos bases de datos donde todo termina guardado:

- **Loki** (logs) — cada evento individual: un error capturado, el inicio de una sesión, una medición de Core Web Vitals. Se filtra por `service_name="simplialeads-frontend"` para ver solo tráfico real de la app (evita mezclar con ruido de otras fuentes del mismo stack).
- **Tempo** (trazas) — el desglose de una petición HTTP específica del navegador hacia Supabase (login, guardar un lead, etc.): cuánto tardó, si falló, y en qué paso. Se llena con uso real de la app — cargar solo la pantalla de login no genera trazas, porque ahí todavía no hay llamadas al backend.

**Cuándo usar cuál**: Frontend Observability para la vista general y el primer vistazo; Explore → Loki cuando se necesita buscar algo puntual (un mensaje de error exacto, un usuario específico, una hora concreta); Explore → Tempo cuando la pregunta es "¿por qué tardó tanto esta acción en particular?".

## 4. Qué muestra cada cosa, en detalle

### 4.1 La vista Overview — el primer vistazo

Al entrar a `simplialeads-frontend`, "Overview" muestra de un vistazo: cuántas cargas de página hubo, cuántos errores de JS, cuántos errores de acciones de usuario, y los 5 Core Web Vitals con su semáforo (verde/ámbar/rojo) contra los umbrales estándar de la industria. Debajo, una tabla de "Page Performance" desglosa esas mismas métricas **por página** — permite ver, por ejemplo, si `/login` carga más lento que el resto.

![Overview de simplialeads-frontend con métricas reales de los últimos 2 días](evidencia_manual_grafana_2026-09-01/03_overview_metricas_reales.png)

*Captura real (2026-09-01, rango "Last 2 days"): 1 carga de página, 0 errores, TTFB 1001ms, FCP 2.38s, LCP 3.14s — ambos "Needs improvement" contra el umbral estándar. La tabla de abajo desglosa por página (`/` y `/login`), y el gráfico "Page Loads & Errors" marca exactamente cuándo ocurrió esa carga.*

### 4.2 Errores de JavaScript

Cada vez que el navegador de un usuario real lanza un error no capturado (una excepción de React, un `TypeError`, una promesa rechazada sin manejar), Faro lo manda automáticamente — sin que nadie tenga que reportarlo. Se ve con: el mensaje del error, en qué página ocurrió, y (si el build tiene sourcemaps) la línea exacta del código fuente, no del bundle minificado.

**Para qué sirve en la práctica**: es la diferencia entre enterarse de un bug porque un cliente escribió a soporte (y quizás nunca lo hizo) y verlo aparecer solo, con el detalle técnico completo, aunque nadie lo haya reportado.

### 4.3 Core Web Vitals

Las métricas estándar de qué tan bien se *siente* usar la app, medidas en el navegador real de cada visitante (no en un laboratorio): qué tan rápido aparece el contenido principal, qué tan rápido responde a la primera interacción, y si algo se mueve inesperadamente en pantalla mientras carga. Es la misma familia de métricas que usa Google para posicionamiento SEO, aplicada aquí para saber cómo se siente el Dashboard de SimpliaLeads para un negocio real usándolo en su propia conexión.

### 4.4 Sesiones y navegación

Cada sesión de un usuario queda agrupada: cuándo entró, por qué páginas navegó, y si tuvo algún error durante esa sesión. Útil para reconstruir "¿qué estaba haciendo el usuario justo antes de que le fallara?" sin tener que pedirle que lo describa por correo.

![Pestaña Sessions con una sesión real registrada](evidencia_manual_grafana_2026-09-01/04_sessions.png)

*El gráfico marca cuándo empezó cada sesión; debajo (fuera de esta captura) hay una tabla con cada sesión individual — su ID, cuántos errores de JS tuvo, y por qué página entró. Clic en cualquiera abre el detalle completo de esa sesión.*

### 4.5 Explore → Loki — el log crudo, para cuando hace falta el detalle exacto

Cada evento que Faro manda queda como una línea de log en Loki, con el filtro `{service_name="simplialeads-frontend"}`. Cada línea trae, sin excepción: el navegador exacto (Chrome 152, Windows 10), la resolución de pantalla, el `session_id`, la página (`page_id`), y — para las mediciones de Core Web Vitals — el valor exacto medido, no redondeado.

![Explore → Loki con la consulta real filtrada por service_name](evidencia_manual_grafana_2026-09-01/05_explore_loki.png)

*Consulta real: `{service_name="simplialeads-frontend"}`, 5 líneas en el rango de 2 días — "Logs volume" muestra dónde se concentran en el tiempo. Esta es la vía para buscar algo puntual que Frontend Observability no desglosa en una tabla (ej. el user-agent exacto de un reporte de un cliente).*

### 4.6 Trazas de red (fetch/XHR hacia Supabase)

Cuando la app llama a Supabase (Auth, PostgREST, una Edge Function), esa llamada queda registrada como una traza: cuánto duró, con qué código de respuesta terminó. Permite ver, por ejemplo, si una acción "lenta" en el Dashboard es lenta porque el navegador tarda en renderizar o porque la llamada al backend tarda en responder — son dos problemas distintos con arreglos distintos. Se consulta en **Explore → Tempo**, mismo patrón que Loki.

## 5. Qué NO muestra Grafana (y dónde sí se ve eso)

Esto es tan importante como lo anterior — usar la herramienta equivocada para la pregunta correcta hace perder tiempo.

| Pregunta | Grafana la responde? | Dónde sí |
|---|---|---|
| "¿Por qué al cliente le falló el botón de guardar?" | **Sí** — es exactamente para esto | Frontend Observability / Explore → Loki |
| "¿Cuánto tardó en cargar el Dashboard para ese usuario?" | **Sí** | Frontend Observability (Core Web Vitals) |
| "¿Qué Edge Function está fallando y con qué frecuencia?" | **No** — el backend (Supabase Edge Functions) todavía no manda nada a Grafana | Logs de Supabase (Dashboard de Supabase → Logs) |
| "¿Cuántos SQLs calificó tal negocio este mes?" | **No** — eso es una métrica de negocio, no de la salud técnica de la app | El propio Dashboard de SimpliaLeads |
| "¿El bot de WhatsApp respondió a tiempo?" | **No** — eso vive en n8n, un sistema completamente aparte | Ver `docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md` |
| "¿Railway/Chatwoot están caídos ahora mismo?" | **No** | `/admin` → Operación (monitoreo de proveedores) |

**La razón técnica de por qué el backend no aparece aquí todavía**: Supabase Edge Functions corre sobre un runtime (Deno) donde la instrumentación estándar de observabilidad no funciona de forma confiable hoy — verificado contra el hilo oficial de la comunidad de Supabase, sigue sin una respuesta definitiva de su parte. No es una limitación de Grafana ni de esta app: es que el lado del backend todavía usa el sistema de logs propio de Supabase, no Grafana. El detalle técnico completo está en `docs/architecture/Decision_Tecnica_Observabilidad_OpenTelemetry_2026-08-28.md`.

## 6. Escenarios prácticos — cómo usarlo cuando pasa algo

**"Un cliente dice que la app se le congeló / le dio pantalla en blanco"**
→ Frontend Observability → filtrar por fecha/hora aproximada que dio el cliente → buscar errores de JavaScript en esa ventana. Si Faro lo capturó, va a aparecer con el mensaje exacto y la página donde ocurrió, sin depender de que el cliente lo describa bien.

**"Quiero saber si hoy hubo más errores de lo normal"**
→ Frontend Observability, vista general — muestra el conteo de errores en el tiempo. Un pico brusco es la señal de que algo se rompió con un despliegue reciente.

**"Una acción específica del Dashboard se siente lenta, ¿es el navegador o el backend?"**
→ Explore → Tempo, buscar la traza de esa llamada — si el tiempo se va en la propia llamada a Supabase, es backend; si la traza es rápida pero la pantalla tarda en reaccionar, es el navegador/render.

**"Quiero confirmar que un despliegue reciente no rompió nada"**
→ Frontend Observability inmediatamente después de desplegar — comparar el conteo de errores de los minutos siguientes contra el período anterior.

## 7. Límites del plan (gratuito, para siempre — no es una prueba)

| Recurso | Límite |
|---|---|
| Series de métricas | 10.000 |
| Logs | 50 GB |
| Trazas | 50 GB |
| Retención de datos | 14 días |
| Usuarios con acceso | 3 |

**A la escala actual de SimpliaLeads (5 negocios de prueba) el uso real está muy por debajo de estos límites.** Si en algún momento se acerca al tope (por ejemplo, al crecer el número de negocios reales), el aviso llega desde el propio Grafana Cloud antes de que se corte nada — no es necesario vigilarlo de forma proactiva hoy.

**Retención de 14 días**: significa que un error de hace más de dos semanas ya no se puede consultar aquí. Para investigaciones de algo más antiguo, la fuente sigue siendo lo que el cliente pueda describir, no Grafana.

## 8. Quién tiene acceso hoy

El plan gratuito permite hasta 3 usuarios. Hoy el acceso vive bajo la cuenta `gerencia@simpliaconsulting.com` — para agregar a alguien más del equipo, se invita desde dentro de Grafana (administración del stack → miembros), sin necesidad de compartir la contraseña de esa cuenta.

## 9. Cobertura de capturas de este manual

Todas las capturas de este documento son reales, tomadas el 2026-09-01 con una sesión iniciada de verdad (login, lista de apps, Overview con métricas reales, Sessions, Explore → Loki). La única vista sin captura propia es **Explore → Tempo** (trazas) — en el momento de tomar las capturas seguía sin datos, porque `TracingInstrumentation` solo genera spans en llamadas `fetch`/XHR reales hacia Supabase, y la navegación de prueba no incluyó ninguna acción que llamara al backend (login, guardar un lead, etc.). Se completa la primera vez que alguien capture una sesión con uso real del Dashboard, no solo la pantalla de login.

## 10. Documentos relacionados

- `docs/architecture/Decision_Tecnica_Observabilidad_OpenTelemetry_2026-08-28.md` — la decisión técnica completa: por qué Grafana Cloud sobre las otras opciones, cómo se configuró paso a paso, y los hallazgos negativos en el camino (el Worker de solo-assets no genera trazas propias, por eso Faro en el navegador es la pieza que realmente importa).
- `src/lib/faro.ts` — el código real que inicializa Grafana Faro en la app.
- `docs/security/INFORME_SEGURIDAD_ISO27001_SIMPLIALEADS_v1.0.md` — menciona Grafana Faro como parte del control de monitoreo de actividades (A.8.16).
