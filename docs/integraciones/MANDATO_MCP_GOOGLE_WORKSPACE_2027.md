# Mandato MCP de Google Workspace (1-feb-2027): evaluación de impacto

| | |
|---|---|
| **Documento** | Evaluación de impacto — mandato MCP de Google Workspace |
| **Versión** | 1.0 |
| **Fecha** | 2026-11-25 |
| **Estado** | 🟢 vigente — **caduca: revisar en enero de 2027** (§10) |
| **Origen** | Anuncio de Google del 24-nov-2026 + Workspace AI Tools Addendum |
| **Alcance** | Gmail y Google Calendar del negocio (`/integraciones?tab=correo`, flujos `citas` y `reuniones`) |

> **Este documento caduca a propósito.** Toda la decisión se apoya en dos hechos que Google puede cambiar en cualquier momento: que el servidor MCP de Gmail no tiene herramienta de envío, y que ambos servidores están en Developer Preview. Si cambian, cambia la decisión. La revisión está fijada en §10.

---

## Las cinco respuestas

| Pregunta | Respuesta |
|---|---|
| **¿Google dice qué pasa exactamente?** | Sí, y es explícito: los agentes que llamen a REST quedan «limited to Standard Tier quotas, regardless of the tier selected». |
| **¿Deja de funcionar algo el 1-feb-2027?** | **No.** Ni el 1-feb ni el 1-abr. Es un cambio de cuota, no un bloqueo. Tampoco hay avisos: no existe correo ni banner de advertencia. |
| **¿Está bien para el proyecto?** | Sí. Estamos entre 3 y 4 órdenes de magnitud por debajo de los límites, y cada negocio tiene su propio proyecto de Google Cloud, así que los topes son individuales. |
| **¿Se puede seguir usando?** | Sí. REST sigue operativo y **no hay fecha de apagado publicada**. |
| **¿Es obligatorio migrar?** | **En el papel sí; en la práctica es imposible.** El servidor MCP de Gmail no tiene herramienta de envío (§3). |

**Decisión: no migramos. Se deja como está, documentado, con revisión en enero de 2027.** Fundamento completo en §7.

---

## 1. Qué anunció Google y cuándo

El 24-nov-2026 Google anunció que sus servidores MCP de Workspace y su CLI pasan a disponibilidad general, y publicó el **Workspace AI Tools Addendum**. La regla: los agentes de IA que accedan a datos de Workspace deben usar MCP en lugar de llamar a las APIs REST directamente.

| Fecha | Qué ocurre, en palabras de Google |
|---|---|
| 24-nov-2026 | Los proyectos con cuotas elevadas ya no pueden pedir más cuota sin inscribirse en Scaled Tier. |
| **1-feb-2027** | «Technical enforcement begins». La consecuencia declarada es que los agentes que llamen a las APIs REST directamente quedan «limited to Standard Tier quotas, regardless of the tier selected». **No dice en ningún punto que se corte el acceso.** |
| 1-abr-2027 | Los límites del Standard Tier aplican a todos los proyectos y el exceso se estrangula. Empieza el cobro del Scaled Tier para Gmail, Calendar, Drive y los servidores MCP. |

**Cuidado con la prensa sobre este tema.** La cobertura se contradice entre sí: varios medios titularon que el acceso REST «se apaga» o «sunsets» el 1 de febrero, y otros que solo se limita la cuota. La documentación de Google dice lo segundo, de forma literal. Todo lo que afirma este documento sale de fuente primaria (§Fuentes); no se citó un solo medio.

Precios del Scaled Tier, por si alguna vez hiciera falta: Light $0,10 · Medium $0,20 · Plus $0,25 (todos los métodos de Calendar, incluido `events.insert`) · Premium $0,50, por cada 1.000 solicitudes.

---

## 2. Por qué no nos afecta: el tope de 5.000/día es de MCP, no de REST

La confusión más extendida sobre este anuncio es creer que el límite de 5.000 solicitudes/día aplica a las APIs REST. **No: es el tope del Standard Tier para los servidores MCP**, por proyecto y por producto. Las cuotas REST del Standard Tier son de otro orden:

| | Límite Standard Tier en REST | Lo que usamos de verdad |
|---|---|---|
| **Gmail** | 80.000.000 unidades de cuota/día por proyecto. `messages.send` cuesta 100 unidades → ~800.000 envíos/día | decenas al día por negocio |
| **Calendar** | 1.000.000 de solicitudes HTTP 2xx/día; 10.000 unidades/min por proyecto; 600 unidades/min por usuario | una por cita agendada |

Dos razones estructurales más por las que esto no puede morder:

**Cada negocio tiene su propio proyecto de Google Cloud.** El modelo es «BYO OAuth»: el negocio crea su propio proyecto y su propio cliente OAuth, y pega `client_id`/`client_secret` en la app (es lo que guía `GUIA_GMAIL`). Nosotros nunca somos el dueño de la app de Google; solo guardamos el `refresh_token` del negocio en Vault. Como los topes son **por proyecto**, son topes **por negocio**, no un cupo compartido entre toda la cartera. Este modelo es legítimo y no infringe ninguna norma de Google.

**El techo real nunca fue la API, sino el buzón.** Gmail limita el envío a 500 correos/día en una cuenta gratuita y 2.000/día en Google Workspace — ya documentado en `docs/campaigns/CAMPANAS_POR_CORREO.md`, y es la base del cupo diario de Campañas por correo. Ese límite se agota unas 400 veces antes de que la cuota de la API se note. Ninguna cuota de Google Workspace es hoy nuestro factor limitante.

Tampoco perdemos nada por la restricción del 24-nov-2026 de no poder pedir aumentos de cuota: nunca pedimos uno, y no podríamos haberlo pedido porque los proyectos no son nuestros.

---

## 3. Qué llamamos hoy y qué existe en MCP

| Lo que llamamos | Equivalente en MCP | Veredicto |
|---|---|---|
| `POST gmail/v1/users/me/messages/send` con `{raw: <MIME base64url>}` | **No existe.** El toolset del servidor de Gmail es `create_draft`, `get_message`, `get_thread`, `label_message`, `label_thread`, `list_drafts`, `list_labels`, `search_threads`, `unlabel_message`, `unlabel_thread`. `send_message` figura solo como *partner-only*, no disponible | **BLOQUEADO** |
| Encabezados `List-Unsubscribe` / `List-Unsubscribe-Post` de Campañas por correo | `create_draft` solo acepta campos estructurados (`to`, `subject`, `body`, `htmlBody`). No admite MIME crudo ni encabezados personalizados | **BLOQUEADO** |
| `POST calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all` con `conferenceData.createRequest` (Meet) y `attendees` | `create_event`: tiene `addGoogleMeetUrl`, `attendees[]`, `notificationLevel: ALL`, `timeZone` IANA, y devuelve `id` y `htmlLink` | Migrable, con una trampa: la salida es `conferenceData.videoEntryPoint.uri`, **no `hangoutLink`** |
| `DELETE calendar/v3/calendars/primary/events/{eventId}` | `delete_event` (costo de consulta 10, anotado como destructivo) | Migrable |
| `freeBusy.query` | `suggest_time` (devuelve huecos libres, no intervalos ocupados) | **No aplica: no usamos `freeBusy`.** La disponibilidad se calcula en Postgres |

Y un dato que cambia el marco entero: **ambos servidores MCP (Gmail y Calendar) están en Developer Preview**, no en GA, y exigen inscripción en el Developer Preview Program de Google. El anuncio de disponibilidad general cubre el programa de MCP, no estos dos endpoints en concreto.

### Las cuatro consecuencias concretas

1. **Gmail no es migrable, a ningún plazo conocido.** Con solo `create_draft`, el cliente que agenda una cita no recibiría su confirmación hasta que el dueño del negocio entre a Gmail y le dé «Enviar» a mano. Eso no es una migración: es romper el producto de punta a punta.
2. **Campañas por correo es doblemente inviable.** Sin `List-Unsubscribe` no sale ningún correo, porque así está diseñado el candado de `CAMPAIGN_UNSUBSCRIBE_SECRET` — es una decisión de entregabilidad, no un detalle. Y el cupo de 5.000/día de MCP está por debajo de lo que hoy permite REST.
3. **Migrar solo Calendar rompería el contrato compartido con Microsoft.** Hoy la rama de Microsoft normaliza su salida a `hangoutLink`/`htmlLink`/`organizer.email` precisamente porque los nodos de aguas abajo leen `$('Create an event')` por nombre. Cambiar la forma de la salida de Google obliga a tocar las dos ramas a la vez, dentro del mismo nodo `Code`.
4. **Si hubiera que migrar, el trabajo recaería en cada dueño de negocio.** Tendría que inscribirse en el Developer Preview Program de Google y habilitar `calendarmcp.googleapis.com` en su propia consola. Para un dueño no técnico eso no es viable: ya cuesta que publiquen la app para que el token no muera a los 7 días.

---

## 4. ¿Es obligatorio? Sí en el papel, y el papel no se puede cumplir

El **Workspace AI Tools Addendum** (`workspace.google.com/terms/ai-tools`, última modificación 24-nov-2026) dice: «must use a Google MCP where the GWS Access Tool **is or is driven by** an AI Agent».

Sus definiciones son amplias a propósito:

- *AI Agents*: «goal-oriented artificial intelligence (AI) systems or **workflows**» que «perform actions or tasks on your behalf in a supervised or autonomous manner».
- *AI Harness*: «the software layer that can deploy an AI Agent, **invoke tools or APIs, or orchestrate tasks**». **n8n encaja en esta definición casi palabra por palabra.**
- *GWS Access Tool*: «any AI Agent, AI Harness, software, application, AI model, service employing an AI model, or other tool» que pueda usarse para obtener o acceder a datos de usuario.

**Lectura honesta: probablemente estamos en alcance.** Conviene decirlo claro, porque existe un argumento tentador que **no hay que usar**: «el modelo nunca elige la llamada ni el endpoint, solo aporta valores que un flujo de pasos fijos inserta». Ese argumento no aparece en el texto de Google, y el Addendum cierra la puerta explícitamente: «You may not obfuscate or otherwise allow any GWS Access Tool to avoid classification as a GWS Access Tool». Apoyar una decisión de negocio en esa interpretación sería construir sobre arena.

Sobre las consecuencias contractuales: la cláusula 3 permite a Google «immediately (1) restrict or remove the GWS Access Tool's access… (2) suspend or terminate your access». Pero se dispara por las conductas prohibidas de la cláusula 2 — guardar datos de usuario más de lo permitido, retener *Google Technical Information* más de 30 días, scraping, entrenar modelos, construir un producto similar a un servicio de Workspace — **no por dejar de usar MCP**. Esa distinción es la que sostiene la decisión de §7, y es materia de abogado, no de ingeniería.

---

## 5. Lo que la documentación de Google NO dice

Registrado como hueco, para que nadie lo confunda con una certeza:

1. **Nadie publicó si Google llegará a bloquear de verdad a un agente que no use MCP.** El Addendum le da el derecho, pero atado a otras conductas. No hay fecha, ni mecanismo, ni aviso descrito.
2. **El Addendum no tiene fecha de vigencia declarada.** Solo dice «Last modified: November 24, 2026». La fecha del 1 de febrero sale de la documentación de cuotas, no del contrato.
3. **Google no definió «agente».** La definición abarca «workflows» y cualquier «software layer» que invoque APIs. Ni Google aclara si un flujo de pasos fijos donde el modelo solo aporta valores cuenta como agente. Esta ambigüedad es del texto, no de nuestra lectura.
4. **No está documentado el tope diario del Standard Tier para REST** en la forma en que sí lo está para MCP. Lo que sí está publicado son las cuotas por producto recogidas en §2.

---

## 6. Fuera de alcance (la propuesta original apuntaba a otro lado)

La propuesta que originó esta investigación pedía auditar «los proyectos de Google Cloud». Eso no aplica: **el Addendum cubre solo servicios de Google Workspace y no nombra Google Cloud Platform.**

| Superficie | Por qué queda fuera |
|---|---|
| Proyecto GCP `simplia-leads-bre-worker` (Cloud Run Job, Secret Manager, Artifact Registry, Cloud Build) | Autenticación por cuenta de servicio, sin datos de usuario. No es Workspace |
| YouTube Data API v3 (`workers/onboarding-bre/app/social.py`, API key, datos públicos) | No es un servicio de Workspace |
| `n8n/workflows/campanas.json` | No usa Google en absoluto |
| Google Fonts | Solo en HTML estático de `docs/`; la app compilada no los carga |

**Hallazgo lateral, preexistente y ajeno a este mandato:** `n8n/workflows/soporte-tecnico.json` → nodo `Notify by Email` usa el nodo nativo de Gmail con una credencial fija (`cP4ocxbIzELoCphX`) atada al buzón de **una persona** de `@simpliaconsulting.com`, no a una cuenta de rol. Es punto único de fallo de todas las alertas internas de error.

---

## 7. Decisión

**No se migra a MCP. Se mantiene el acceso REST actual, tal como está.**

Fundamento, en orden de peso:

1. **Migrar Gmail es técnicamente imposible**, no solo costoso: Google no publicó herramienta de envío (§3). Exigir MCP sin ofrecer `send_message` es un hueco de Google, no una deuda nuestra.
2. **La sanción declarada no nos toca.** Quedar «limited to Standard Tier quotas» no cambia nada: ya estamos en Standard Tier y estamos 3-4 órdenes de magnitud por debajo de esos límites (§2).
3. **Nada deja de funcionar.** No hay bloqueo ni fecha de apagado publicada para REST.
4. **Los servidores están en Developer Preview.** Migrar producción a un endpoint en preview, para un cliente real, sería peor ingeniería que quedarse.
5. **Existe cobertura real si Google endurece la postura.** Microsoft 365 está implementado de punta a punta (Graph: `Mail.Send`, `Calendars.ReadWrite`, `OnlineMeetings.ReadWrite`) y **no tiene mandato equivalente**. Si Google llegara a bloquear, la salida es empujar Microsoft en el onboarding, no una migración de emergencia.

**Lo que no se debe hacer entretanto:** pruebas de MCP contra producción, inscribir negocios en el Developer Preview Program, o tocar los flujos de n8n por este motivo. Cualquier prueba con MCP tendría que ir contra un negocio de prueba y, si llega a llamar a un modelo, exige la aprobación de costo de `docs/qa/BATERIA_CONVERSACIONAL.md`.

---

## 8. Hallazgos laterales: deuda de cumplimiento vigente hoy

La auditoría destapó tres incumplimientos de la *Workspace API user data developer policy* (que el Addendum incorpora). **No dependen del 1-feb-2027: aplican hoy.** Quedan registrados aquí y en `PROJECT_STATUS.md`; no se arreglaron en la sesión que escribió este documento.

### 8.1 Pedimos más permiso del que necesitamos
`src/features/onboarding-bre/model/onboardingBreModel.ts:1042` pide `https://www.googleapis.com/auth/calendar` — lectura y escritura sobre **todos** los calendarios del negocio. Solo insertamos y borramos en `primary`. La política dice: «Don't request access to information that you don't need».

**Arreglo:** `https://www.googleapis.com/auth/calendar.events`. Cubre `events.insert` y `events.delete`, y además es uno de los scopes que acepta el propio `create_event` de MCP, así que alinea con cualquier futuro. Los tokens ya emitidos conservan su scope concedido, así que no rompe a los negocios conectados.
**Toca:** ese archivo, `tests/features/onboardingBreModel.test.mjs` (asegura los scopes), y la guía del cliente (`docs/onboarding-cliente/guias-simples-integraciones/GUIA_GMAIL.html` → `src/shared/integration-guides/data/gmail.ts`, que se **genera** con `scripts/guides/extract-guide-content.mjs`, nunca a mano).

### 8.2 Falta la declaración «Limited Use»
La política exige «an affirmative or other similar statement that your use of the data complies with the Limited Use restrictions», visible en la aplicación o en el sitio, y aclara explícitamente que **no basta ponerla solo en la política de privacidad**. Verificado con `grep -rli "limited use"` sobre `src/`, `docs/` y `supabase/`: **cero coincidencias**.

**Toca:** la pantalla de conexión (`src/shared/ui/integrations/EmailCalendarIntegrationCards.tsx`) y el texto legal. El texto legal se genera con `scripts/legal/build-terms-migration.mjs`, nunca a mano (`termsDocumentParity`).

### 8.3 `n8n_error_logs` no se purga nunca
No está en el catálogo de retención: `supabase/migrations/20260930120000_log_retention_policy.sql` solo cubre `cron_job_run_details`, `sync_runs`, `provider_status_sync_runs` y `raw_ingest`. Esa tabla guarda los errores de los flujos `citas` y `reuniones`, que incluyen fallos de llamadas a Gmail y Calendar. El Addendum define «failure patterns established from calls to GWS Access Points» como *Google Technical Information* y prohíbe retenerla **más de 30 días** (cl. 2(b)).

**Toca:** una migración que agregue la tabla al catálogo con ventana ≤30 días, `tests/features/logRetentionPolicy.test.mjs`, y la clasificación en `docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md`. Beneficio colateral: libera espacio en un plan de 500 MB.

---

## 9. Lo que cumplimos por construcción (expediente de auditoría)

Esto no estaba escrito en ninguna parte y es lo primero que preguntaría un auditor de Google.

**Nunca leemos datos de Google.** El scope de correo es `gmail.send`: solo escritura, sin acceso al buzón. Y la disponibilidad de agenda se calcula en Postgres, no con `freeBusy` — verificado con `grep` sobre el repo completo: cero usos de `freeBusy`. No existe ninguna ruta por la que contenido de Gmail o Calendar entre al sistema.

**Consecuencia:** ningún dato de Gmail o Calendar llega jamás a OpenAI. Eso satisface **por construcción** las dos prohibiciones más duras del Addendum — la transferencia de datos de usuario a terceros (cl. 2) y el uso para «model training, fine-tuning, evaluation dataset building, or model distillation» (cl. 2(f)). No es una política que haya que sostener con disciplina: es una propiedad de la arquitectura.

**Antiinyección de prompts.** La política lo nombra explícitamente: «protecting against prompt injection techniques by either using Google Cloud Platform's Model Armor or other prompt injection protection». Nuestras defensas vigentes, que cuentan como «other prompt injection protection»:

- Clasificación determinista del mensaje entrante **antes** de cualquier modelo (`_shared/visitor-message.ts`), y la etapa decide qué puede pasar.
- Motor de calificación determinista: en una pregunta mostrada el orden es código → mención → modelo, y el modelo solo decide con `confidence: high`.
- Lista blanca de salida: `RESPONSE_CHUNKER_FINAL` borra sin error cualquier línea de la confirmación que no esté en su lista.
- Los valores que llegan a Calendar y Gmail no los redacta el modelo: `start_event`/`end_event` se construyen en código y el invitado se valida con `indexOf`.

**Otros requisitos de la política, estado actual:** tokens cifrados en reposo ✅ (Supabase Vault); documentación de ayuda para gestionar y borrar datos ✅ (`/ayuda` y el flujo de desconexión, `disconnect_email_calendar_provider`); scope mínimo ⚠️ (§8.1); declaración Limited Use ❌ (§8.2); retención de *Google Technical Information* ⚠️ (§8.3).

Nota sobre verificación y CASA: `gmail.send` es un scope **sensible**, no restringido (ya documentado en `docs/campaigns/CAMPANAS_POR_CORREO.md`), así que no dispara la evaluación anual CASA. Y como cada negocio usa su propio cliente OAuth dentro de su propio dominio, la carga de verificación recae en su proyecto, no en uno nuestro.

---

## 10. Revisión obligatoria: enero de 2027

**Toda la decisión de §7 se apoya en dos hechos que pueden cambiar.** Antes del 1-feb-2027 hay que reconfirmar:

1. **¿El servidor MCP de Gmail ya expone `send_message` en GA?** Si sí, el bloqueo principal desaparece y hay que reevaluar Gmail. Sigue faltando el soporte de MIME crudo y encabezados para que Campañas por correo sea migrable.
2. **¿Los servidores de Gmail y Calendar salieron de Developer Preview?** Mientras sigan en preview, migrar producción no es defendible.
3. ¿Google publicó una definición operativa de «agente», o algún mecanismo de bloqueo real para quien no use MCP?

Si las dos primeras siguen igual, esta decisión se mantiene sin más trabajo: basta actualizar la fecha de este documento. Si alguna cambia, hay que rehacer §3 y §7.

---

## Fuentes

Todas primarias. Ningún dato de este documento proviene de prensa.

- [Anuncio oficial — Google Workspace Updates, 24-nov-2026](https://workspaceupdates.googleblog.com/2026/11/mcp-servers-cli-standardized-usage-tiers-now-available.html)
- [Workspace AI Tools Addendum](https://workspace.google.com/terms/ai-tools)
- [Modelo estandarizado para herramientas de agentes y APIs](https://developers.google.com/workspace/tools-safety)
- [Usage tiers y cuotas de las APIs de Workspace y servidores MCP](https://developers.google.com/workspace/guides/quota-usage-tiers)
- [Precios y tiers de facturación](https://developers.google.com/workspace/guides/quota-pricing)
- [Cuotas de Gmail](https://developers.google.com/workspace/gmail/api/reference/quota) · [Referencia MCP de Gmail](https://developers.google.com/workspace/gmail/api/reference/mcp)
- [Cuotas de Calendar y su servidor MCP](https://developers.google.com/workspace/calendar/api/guides/quotas) · [Referencia MCP de Calendar](https://developers.google.com/workspace/calendar/api/v3/reference/mcp)
- [Productos soportados por los servidores MCP (estado Developer Preview)](https://docs.cloud.google.com/mcp/supported-products)
- [Workspace API user data developer policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)

## Documentos relacionados

- `docs/integraciones/CORREO_Y_CALENDARIO_MICROSOFT365.md` — contrato operativo de Google/Microsoft 365
- `docs/campaigns/CAMPANAS_POR_CORREO.md` — cupos de buzón, calentamiento y por qué `List-Unsubscribe` es obligatorio
- `docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md` — clasificación de retención por clase de dato (§8.3)
