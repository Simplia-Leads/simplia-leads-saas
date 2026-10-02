# SL-PMO-010: Modelo de Responsabilidad y Costo de Inteligencia Artificial (OpenAI) en SimpliaLeads

Registro de la decisión de Dirección sobre quién asume el costo de IA en cada parte del producto, y del estado de su implementación.

| Campo | Valor |
| --- | --- |
| Código | SL-PMO-010 |
| Versión | 3.0 |
| Estado | **Decidido, implementado y verificado en producción** |
| Fecha | 2026-07-30 |
| Responsable | Simplia - Producto y Tecnología |
| Audiencia | Dirección, Gerencia |
| Detalle técnico | `docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md` |

## Control documental

| Versión | Fecha | Cambio |
| --- | --- | --- |
| 1.0 | 2026-07-30 | Propuesta inicial (recomendaba que Simplia asumiera todo). |
| 2.0 | 2026-07-30 | Análisis ampliado y opción de Project por cliente. |
| 3.0 | 2026-07-30 | **Decisión de Dirección y su implementación.** El modelo adoptado difiere de la recomendación de las versiones anteriores: el negocio asume el costo del bot. |

---

## 1. La decisión

Se adopta un **reparto por superficie**: quién paga depende de qué parte del producto usa la IA.

| Superficie | Quién asume el costo | Por qué |
| --- | --- | --- |
| **Configuración inicial** (onboarding) | **Simplia**, con una clave global única | Es parte del servicio de configuración que Simplia ya cobra en el *onboarding fee* ($800 único / 2×$450 / 12×$85 + IVA). |
| **La app** (dashboard, reportes, Asistente de Ventas, y toda funcionalidad futura de la plataforma) | **Simplia**, con una clave por cliente en un Project propio de OpenAI | Es producto de Simplia. La clave por cliente permite ver el costo de cada negocio por separado y ponerle un tope. |
| **El bot conversacional** (citas y reuniones) | **El propio negocio**, con su cuenta de OpenAI | Es el único consumo que escala con la actividad comercial del cliente: mientras más conversaciones tenga, más cuesta. Que lo pague quien lo genera protege el margen sin límite de volumen. |

Esto reemplaza el modelo anterior, en el que Simplia asumía el 100% con una sola clave global.

---

## 2. Dónde usa IA el producto

Son **9 puntos** en 4 áreas. No hay ningún otro lugar del producto que use IA.

### Configuración inicial — 5 puntos · clave de Simplia

| Punto | Qué hace | Modelo |
| --- | --- | --- |
| Normalizador de contexto | Lee el sitio y redes públicas del negocio y arma su contexto comercial (hasta ~120.000 caracteres de entrada — la llamada más grande del sistema) | `gpt-5.4` |
| AI Brain | Decide filtros, reglas y textos legales del bot | `gpt-5.4` |
| Validación de campo | Valida cada dato que el operador confirma (≈11 por onboarding) | `gpt-5.4-mini` |
| Geo Enricher (alta) | Enriquece las sedes con referencias geográficas | `gpt-5.4-mini` |
| Geo Enricher (refresco) | Vuelve a correr si las referencias quedaron vencidas | `gpt-5.4-mini` |

Volumen: **una vez por negocio nuevo**. Es costo de venta.

### Dashboard — 2 puntos · clave de la app (Simplia)

| Punto | Qué hace | Modelo |
| --- | --- | --- |
| Reporte manual | El usuario pulsa "Exportar reporte IA" | `gpt-5.4-mini` |
| Reporte programado | Envío automático según el horario configurado | `gpt-5.4-mini` |

Volumen bajo: un clic = una llamada; máximo un envío diario por negocio. No se envían las conversaciones completas a OpenAI, solo estadísticas agregadas y una muestra de 40 filas.

### Asistente de Ventas — 1 punto · clave de la app (Simplia)

De los 8 módulos editables, **solo "Sedes" usa IA**. Los otros 7 (comportamiento, FAQs, plantillas, filtros, campos de lead, agenda, restricciones) **no gastan nada**: recompilan el prompt de forma determinística reutilizando lo que la IA ya generó en el onboarding. Publicar y revertir versiones tampoco gasta.

### Bot conversacional (n8n) — 1 punto · clave del negocio

Los dos flujos (Citas y Reuniones) usan **`o3-mini`** para conversar y **Whisper** para transcribir notas de voz. Ambos corren ya con la clave del propio negocio. **Se dispara con cada mensaje entrante de cada conversación** — es, por lejos, el punto de mayor volumen y el único que crece con la actividad diaria del cliente.

---

## 3. Cómo se opera

### Lo que hace Simplia

Al activar un negocio, en `/admin` → Activaciones (pestaña ahora llamada **"Conexiones técnicas"**), además de las credenciales de Chatwoot se carga la **clave de la app**. El estándar:

| Elemento | Formato | Ejemplo |
| --- | --- | --- |
| Project de la plataforma | `Simplia Leads SaaS` | — |
| Clave del onboarding (global) | `Simplia Leads SaaS - Onboarding BRE` | — |
| Project del cliente | `Simplia Leads SaaS - <Negocio>` | `Simplia Leads SaaS - Monte Midas` |
| Clave de la app | `Simplia Leads SaaS - <Negocio> - App` | `Simplia Leads SaaS - Monte Midas - App` |

**Se crea un Project por cliente, no una clave más dentro del proyecto común.** El motivo es concreto: en OpenAI el límite de gasto se fija por Project, no por clave. Con todo junto se podría ver cuánto gasta cada negocio, pero no ponerle un techo individual, y un cliente desbocado se comería el presupuesto de todos.

A cada Project de cliente se le fija un **límite de gasto mensual** acorde a su plan. El formulario de `/admin` muestra los dos nombres ya calculados para cada negocio, así que no hay que recordarlos.

### Lo que hace el cliente

En su configuración inicial aparece un paso nuevo, **"API key de OpenAI"**, con instrucciones paso a paso: crear su cuenta, agregar saldo, crear un proyecto `Simplia Leads - Bot`, generar la clave con ese mismo nombre y pegarla. **Sin esa clave no puede solicitar la activación**, porque su asistente no podría responder.

---

## 4. ⚠️ Riesgo pendiente de corregir (sin costo)

Al crear una clave, OpenAI ofrece dos modos de propiedad: **"You"** (una persona) o **"Service account"** (la organización). Una clave creada como *You* queda atada a ese usuario, y la propia pantalla advierte que **se desactiva si esa persona sale de la organización**.

No caduca ni hay que renovarla: se apaga sola. Si las claves de producción de Simplia están a nombre de una persona, el día que salga **se caen a la vez el onboarding y los reportes de todos los clientes**, sin aviso previo.

Con *Service account* la clave pertenece a la organización, no a alguien: sobrevive a cualquier cambio de equipo y permite dar de baja a una persona sin tocar producción.

**Acción recomendada, sin desarrollo y con prioridad alta:** reemitir las claves de producción como *Service account* y recién después revocar las personales.

---

## 5. Estado de implementación

| Parte | Estado |
| --- | --- |
| Reparto de costos definido y registrado en la base | ✅ En producción |
| Paso "API key de OpenAI" en la configuración inicial del cliente | ✅ En producción |
| Campo de la clave de la app en `/admin`, con el estándar de nombres | ✅ En producción |
| Reportes y Asistente de Ventas usando la clave de la app del negocio | ✅ En producción |
| Textos comerciales corregidos (los planes decían algo que ya no era cierto) | ✅ En producción |
| **El bot de n8n usando la clave del negocio** | ✅ En producción y **probado en vivo** (chat y transcripción de voz) |

### Cómo quedó el bot

Se intentó primero la vía de menor riesgo —un cambio de un solo parámetro por flujo— y **se comprobó que no funciona**: la herramienta de automatización (n8n) ignora ese parámetro en la versión instalada. Se verificó con dos variantes distintas en un flujo de prueba desechable, sin tocar los flujos de producción.

Se ejecutó entonces la vía que sí funciona: reconstruir la parte de IA de los dos flujos con llamadas directas, rearmando la memoria de conversación. **Está construido y verificado en ambos flujos** (citas y reuniones), con la estructura y las conexiones confirmadas.

**La prueba en vivo se hizo el 31 de julio y fue exitosa**, en los dos flujos y con dos negocios distintos. Se confirmó que el asistente responde, que recuerda la conversación completa turno a turno, que cada negocio consume de su propia cuenta de OpenAI (claves distintas verificadas) y que la respuesta llega a la mensajería del cliente.

La **transcripción de notas de voz** también se migró ese mismo día, así que ya no queda ninguna parte del bot corriendo a cuenta de Simplia.

---

## 6. Decisiones y acciones pendientes

- [ ] **Reemitir las claves de producción como Service account** (§4) — sin costo, prioridad alta.
- [ ] Poner límites de gasto por Project en la cuenta de OpenAI de Simplia.
