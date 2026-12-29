# Qué pasa cuando un pago con tarjeta (PayPhone) no sale bien

| Campo | Valor |
|---|---|
| Documento | Pagos con tarjeta que fallan: primer pago, segunda cuota del onboarding y mensualidad |
| Versión | 1.2 (C7 y §7.1: PayPhone la habilitó el 13 de julio y nuestro lado está comprobado; falta saber por qué no envía) |
| Fecha | 2026-12-29 |
| Estado | 🟢 Vigente. La segunda cuota y la mensualidad cubren todos los casos; el primer pago (checkout) tiene huecos con plan en §5, pendiente de la decisión del dueño |
| Pedido | Dueño, 2026-12-29: «qué planeas en caso de que no se efectúe bien el pago con PayPhone… al suscribirse, la segunda cuota del onboarding y el pago mensual» |
| Relacionados | [`SEGUNDA_CUOTA_Y_TARJETA_DE_MIEMBROS.md`](SEGUNDA_CUOTA_Y_TARJETA_DE_MIEMBROS.md) (tarjeta con sesión, detalle técnico), [`PAYPHONE_GOLIVE_ESTADO.md`](PAYPHONE_GOLIVE_ESTADO.md) (credenciales, panel, interruptores), [`SL-PMO-007`](../business/SL-PMO-007_Implementacion_Modulo_Cobranzas_MVP_v1.2.md) (avisos y suspensión) |

## 1. En pocas palabras

- **PayPhone cobra en dos pasos.** El cliente aprueba en la ventana de PayPhone (la «Cajita»), y nuestra página **confirma** al volver. Si nadie confirma en 5 minutos, PayPhone devuelve solo el dinero (reverso). Por eso cerrar la ventana o el navegador a mitad de camino no deja un cobro perdido: no se cobra.
- **La transferencia siempre está disponible** como alternativa, en los tres pagos.
- **Segunda cuota y mensualidad** (el negocio paga con su sesión, desde Facturación) cubren todos los casos de §3:
  - nada se aprueba sin comprobarlo con PayPhone;
  - un pago hecho nunca se pierde;
  - ante cualquier duda queda «En verificación», el negocio lo ve dicho y Simplia recibe un aviso con el número de transacción;
  - si PayPhone no lo cobró, Simplia lo **rechaza** y la deuda vuelve a la cobranza: mientras siga en revisión, la cobranza de ese cobro queda en pausa (§6).
- **Primer pago (checkout, al suscribirse)** funciona, pero le faltan seis protecciones que la tarjeta con sesión ya tiene. La más seria: si nuestro servidor no logra comprobar el pago con PayPhone, lo aprueba con lo que dice el navegador. Plan en §5.
- **Producción, 2026-12-29** (§7): 5 intentos con tarjeta en el checkout (2 aprobados y 3 ventanas abiertas sin pagar), ninguno con dinero perdido. Todavía no hay ningún pago con tarjeta de una mensualidad o cuota, y **nunca llegó un aviso automático (webhook) de PayPhone**.

## 2. Los tres pagos

| Pago | Dónde | Quién paga | Cómo se registra el pago | Si nuestro servidor no logra comprobarlo con PayPhone |
|---|---|---|---|---|
| **Primer pago** (suscripción o fin de la prueba) | `/checkout`, sin sesión | Quien se registra | El navegador vuelve de PayPhone, confirma y avisa al servidor (`confirm_payphone_cajita`) | **Se aprueba con lo que dice el navegador** (concesión de SL-PMO-003 §5.3) |
| **Segunda cuota del onboarding** | Ajustes → Facturación → «Cobros por pagar» | Propietario o administrador del negocio (o Simplia entrando como administrador) | Igual, con la sesión del negocio (`confirm_member_payphone_cajita`) | Queda **«En verificación»**: Simplia lo aprueba en `/admin` si PayPhone lo cobró, o lo rechaza si no |
| **Mensualidad** | Ajustes → Facturación → «Pagos e historial» | Igual | Igual | Igual |

Interruptores en producción (2026-12-29):

- `active_payment_provider.online = ["payphone"]`: tarjeta en el checkout;
- `billing_collection_features.payphone_box_member_enabled = true`: tarjeta con sesión;
- Botón de Pago por redirección de la mensualidad (`payphone_single_charge_enabled`) y cobro automático tokenizado: **apagados**.

## 3. Caso por caso

«Con sesión» = segunda cuota y mensualidad. «Checkout» = primer pago.

### 3.1 La tarjeta es rechazada

| | Qué ve el cliente | El dinero | Simplia |
|---|---|---|---|
| Con sesión | «El pago con tarjeta no se completó. Puedes intentarlo de nuevo o pagar por transferencia.» | No se cobra | Nada que hacer |
| Checkout | PayPhone muestra el rechazo y, al volver, nuestra página solo dice «Registramos tu intento de pago». **No dice que fue rechazada** (hueco C6) | No se cobra | Nada que hacer |

El cobro sigue abierto: el cliente puede volver a intentar o pagar por transferencia.

### 3.2 Cierra la ventana de PayPhone sin pagar

No se cobra. El intento vence a la hora y el siguiente lo reemplaza. Igual en los tres pagos. Así terminaron los 3 intentos cancelados del checkout en producción.

### 3.3 Aprueba en PayPhone y cierra el navegador antes de volver

Nadie confirma. **PayPhone reversa a los 5 minutos**, así que el cliente ve una retención temporal en su tarjeta que desaparece sola, y el cobro sigue abierto para pagar de nuevo. Igual en los tres pagos.

El aviso automático de PayPhone (webhook) podría completar ese pago en el checkout, pero hoy no llega (§5, C7).

### 3.4 Vuelve de PayPhone, pero el aviso a nuestro servidor falla (red, sesión vencida)

Aquí la tarjeta **ya se cobró**: el navegador confirmó con PayPhone.

| | Qué pasa |
|---|---|
| Con sesión | El regreso queda guardado en la pestaña. Facturación dice «No pudimos registrar tu pago con tarjeta… no vuelvas a pagar», con «Reintentar el registro del pago», y al volver a abrir Facturación en esa pestaña lo reintenta solo (también después de volver a iniciar sesión). Nunca se pierde. |
| Checkout | **Hueco C1:** el navegador borra el regreso guardado **antes** de avisar al servidor, y la página quita los datos de PayPhone de la dirección. Si el aviso falla, la tarjeta quedó cobrada sin registro: el checkout sigue «esperando pago», el cliente puede pagar otra vez y Simplia no recibe ningún aviso. La tarjeta con sesión tenía el mismo error y se corrigió el 2026-12-28 (PR #167). |

### 3.5 Nadie recibió respuesta de PayPhone (ni el navegador ni nuestro servidor)

No se sabe si PayPhone cobró. Si la confirmación del navegador llegó y solo se perdió la respuesta, sí cobró; si no llegó, reversa a los 5 minutos.

| | Qué pasa |
|---|---|
| Con sesión | Se guarda la evidencia (número de transacción). Simplia recibe una vez «Pago con tarjeta sin respuesta de PayPhone». El negocio lee «Todavía no sabemos si PayPhone cobró tu tarjeta… No vuelvas a pagar», con «Reintentar». Simplia mira la transacción en el panel de PayPhone y, si se cobró, usa «Reabrir revisión» en `/admin`. |
| Checkout | **Hueco C3:** el intento se marca cancelado de inmediato, sin aviso a Simplia. El cliente puede pagar otra vez y, si la primera sí se cobró, paga doble. |

### 3.6 El navegador dice «aprobado» y nuestro servidor no logra comprobarlo

| | Qué pasa |
|---|---|
| Con sesión | **«En verificación».** El negocio lee «Recibimos tu pago con tarjeta. Lo estamos verificando y te avisamos por correo». Simplia recibe «Pago con tarjeta en verificación» con el número de transacción y lo comprueba en el panel de PayPhone: si se cobró, lo aprueba en `/admin`; si no, lo **rechaza**, porque mientras siga en revisión la cobranza de ese cobro queda en pausa (§6). |
| Checkout | **Hueco C2:** se aprueba con lo que dice el navegador. La cuenta se crea (o la prueba pasa a pagada) y Simplia recibe «Pago confirmado» con «Fuente: payphone_cajita_client», sin decir en palabras que hay que comprobarlo. Un navegador manipulado podría activar una cuenta sin pagar. En la práctica el servidor sí logró comprobar el pago real de agosto (§7), así que este camino debería ser raro. |

### 3.7 PayPhone cobró otro monto

Solo pasa si alguien manipula la ventana de pago.

| | Qué pasa |
|---|---|
| Con sesión | **Nunca se aprueba solo.** Queda «En verificación» y Simplia recibe «Pago con tarjeta con monto distinto», con el monto cobrado. Lo más simple: devolverlo en el panel de PayPhone y rechazarlo, para que el negocio pague el monto correcto (§6). |
| Checkout | **Hueco C4:** se cancela sin aviso. El dinero cobrado queda en PayPhone y nadie se entera de que hay que devolverlo. |

### 3.8 Pagó dos veces (dos pestañas, o tarjeta y transferencia)

| | Qué pasa |
|---|---|
| Con sesión | **Nunca se aprueba dos veces.** El segundo pago queda marcado y Simplia recibe «Posible pago doble» para devolverlo. El negocio lee «Este cobro ya estaba pagado, así que este pago con tarjeta no se aplicó. Si PayPhone te lo cobró, Simplia te lo devuelve». Si ese pago quedó «En revisión», Simplia lo rechaza para cerrarlo: no se puede aprobar. |
| Checkout | **Hueco C5:** si era el fin de una prueba, el segundo pago da un error («La prueba ya fue convertida con otro pago») sin aviso a Simplia. Si era una suscripción nueva, el segundo pago también queda aprobado: dos pagos aprobados y dos avisos «Pago confirmado», sin marca de pago doble. |

### 3.9 Simplia anuló el cobro con la ventana de PayPhone abierta (solo segunda cuota)

No se aprueba. Simplia recibe una vez «Pago con tarjeta de un cobro anulado» (para devolverlo), y el negocio lee «Este cobro fue anulado, así que este pago con tarjeta no se aplicó. Si PayPhone te lo cobró, Simplia te lo devuelve».

### 3.10 Dos regresos de la misma tarjeta a la vez (recargar la página)

| | Qué pasa |
|---|---|
| Con sesión | Cada escritura exige que el pago siga como estaba. Una aprobación nunca se pisa, y el regreso que llegó tarde se reintenta con el estado nuevo. |
| Checkout | **Hueco C5:** el regreso más lento puede dejar en «cancelado» un pago que el otro acababa de aprobar. La cuenta ya quedó creada, pero el registro del pago dice otra cosa. |

### 3.11 PayPhone avisa tarde que el pago no se aprobó

PayPhone manda su aviso automático al **autorizar**, aunque después reverse ese pago si nadie lo confirmó (evidencia: la transacción `89253927` de julio). Por eso nunca se aprueba con ese aviso: siempre se le vuelve a preguntar a PayPhone.

- Con sesión: el aviso se ignora a propósito, porque el pago lo registra el regreso con sesión.
- Checkout: si el pago ya estaba aprobado, el aviso se ignora sin decir nada. Lo correcto, pendiente de decisión desde el 2026-12-28, es avisar a Simplia sin pisar la aprobación ni ignorarla (C5).

### 3.12 PayPhone no carga o está caído

La ventana no abre o da error, y el cliente paga por transferencia. No se cobra nada. Igual en los tres pagos.

### 3.13 Se apaga la tarjeta mientras alguien paga

El interruptor frena solo los pagos **nuevos**. Una ventana que ya estaba abierta y se paga se sigue registrando, en los tres pagos. Si no se registrara, PayPhone reversaría el cobro o quedaría sin rastro.

## 4. El servicio mientras tanto

- **Mensualidad «En verificación»:** la cobranza queda en pausa, así que no se suspende mientras Simplia revisa. Si el servicio ya estaba suspendido, **sigue suspendido** hasta aprobar: una pausa no reactiva. Al aprobar, se reactiva solo **si no queda otra deuda** (otra mensualidad pendiente o una cuota vencida), y solo entonces sale «Tu servicio está activo nuevamente» (COB-13); si queda algo, el correo de pago confirmado (COB-12) dice que el servicio sigue suspendido. Facturación y el aviso de arriba nombran lo que falta (PR #168, SL-PMO-007 §5).
- **Segunda cuota «En verificación»:** la cuota pasa a «en revisión» y no suspende por ella. Si ya había suspendido, sigue así hasta aprobar, con la misma regla: se reactiva solo si no queda otra deuda.
- **Simplia rechaza un pago con tarjeta «En verificación»** (PayPhone no lo cobró, o cobró otro monto y se devolvió): la deuda vuelve a la cobranza. La cuota vuelve a «pendiente» y la mensualidad pierde su pausa, con 24 horas antes de que vuelvan los recordatorios; después sigue el plazo de siempre. El negocio recibe «No pudimos aprobar tu pago con tarjeta» con el motivo (la variante de tarjeta de COB-11), y Facturación y el aviso de arriba le dicen «No pudimos aprobar tu pago con tarjeta: vuelve a pagar antes del…», con tarjeta o por transferencia. Nunca le piden «corregir el comprobante»: la pausa del rechazo lleva `card_payment` y el servidor la entrega como `cardPayment` (PR #171).
- **Tarjeta rechazada, ventana cerrada o reverso:** nada se pausa. El plazo sigue corriendo con sus avisos de siempre (COB-04 a COB-08).
- **Primer pago:** todavía no hay servicio pagado. La cuenta se crea, o la prueba pasa a pagada, solo al aprobar el pago; mientras tanto la prueba sigue su reloj.

## 5. Lo que falta en el primer pago (checkout) y el plan

La idea es llevar el checkout a lo mismo que ya funciona en la tarjeta con sesión. No hace falta inventar nada: se reusan las mismas reglas (`decideMemberCardConfirmation`, `recordCardPaymentForReview`, la entrada guardada hasta que el servidor responde).

| # | Hueco | Arreglo propuesto |
|---|---|---|
| C1 | Un cobro hecho puede quedar sin registro: el regreso se borra antes de avisar al servidor (§3.4) | Guardar el regreso hasta que el servidor responda, reintentar al recargar y decir «no vuelvas a pagar», como `runMemberCajitaConfirm` |
| C2 | Se aprueba con lo que dice el navegador cuando el servidor no logra comprobar (§3.6) | **Decisión del dueño.** Recomendado: «En verificación» y aviso a Simplia, como la tarjeta con sesión. Costo: en ese caso raro, el cliente espera a que Simplia apruebe en vez de entrar al instante. Además, el aviso «Pago confirmado» diría en palabras cuándo hay que comprobarlo en el panel |
| C3 | Sin respuesta de nadie, se cancela de inmediato (§3.5) | Guardar la evidencia, avisar a Simplia una vez y conservar el regreso para reintentar |
| C4 | Un monto distinto se cancela sin aviso (§3.7) | «En verificación» con aviso a Simplia y el monto cobrado |
| C5 | Pago doble, regresos simultáneos y aviso tardío (§3.8, §3.10, §3.11) | Escrituras con condición de estado, marca «posible pago doble» y aviso para devolver; un «no aprobado» tardío avisa a Simplia sin tocar la aprobación |
| C6 | La tarjeta rechazada se explica como «Registramos tu intento de pago» (§3.1) | «Tu tarjeta fue rechazada o el pago no se completó. Puedes intentarlo de nuevo o pagar por transferencia» |
| C7 | El aviso automático de PayPhone (webhook) nunca llegó a producción (§7) | Está habilitada desde el 13 de julio (DOC-852) y nuestra función la recibe, pero PayPhone nunca la envió. Hay que pedirle su registro de envíos, a qué tienda la asoció y si aplica a la Cajita (§7.1). Como el servidor sí logra confirmar con PayPhone, ese aviso completaría el pago de quien cerró el navegador después de aprobar. Se prueba primero en pruebas |

**Cómo se haría:**

1. En una rama, con pruebas que reproduzcan cada hueco antes de arreglarlo.
2. En el entorno de pruebas, con el modo Prueba de PayPhone (no mueve dinero).
3. A producción cuando el dueño diga «a producción».

No es urgente: en cuatro meses hubo 5 intentos con tarjeta en el checkout y ninguno cayó en estos casos. Toca la aprobación del checkout público, así que conviene probarlo con calma.

## 6. Cómo revisa Simplia un pago con tarjeta dudoso

1. **Llega el aviso por correo** (asunto `[SimpliaLeads][Pago con tarjeta][…]`, hoy solo de la segunda cuota y la mensualidad):
   - «Pago con tarjeta en verificación»;
   - «Pago con tarjeta con monto distinto»;
   - «Posible pago doble»;
   - «Pago con tarjeta de un cobro anulado»;
   - «Pago con tarjeta y comprobante a la vez»;
   - «Pago con tarjeta sin respuesta de PayPhone».

   Todos traen el número de transacción y dicen qué hacer en cada caso. Del checkout solo llega «Pago confirmado» (C2).
2. **`/admin` → Pagos:** el filtro por estado encuentra el pago («En revisión», «Esperando pago», «Cancelado», «Expirado»). La ventana de un pago muestra «Otros pagos de este cobro» y, en una tarjeta sin confirmar, «Verifica este pago en tu panel de PayPhone antes de aprobar» y «Si PayPhone no lo cobró, recházalo: mientras siga en revisión, la cobranza de este cobro queda en pausa».
3. **Panel de PayPhone Business** (`appstore.payphonetodoesposible.com` → Gestión de Saldo → Estado de cuenta): ver si la transacción se cobró. Ojo: PayPhone Developers → «Probadores» solo tiene pruebas (`PAYPHONE_GOLIVE_ESTADO.md` §3).
4. **Decidir:**
   - **Cobrada y correcta:** «Aprobar». Si el pago quedó «Cancelado» o «Esperando pago» (apartado por un comprobante, o sin respuesta de PayPhone), primero «Reabrir revisión».
   - **No cobrada y «En revisión»:** **«Rechazar»**, con un comentario para el negocio (por ejemplo, «PayPhone no cobró tu tarjeta»). No basta con no hacer nada: un pago en revisión deja la cobranza de su cobro en pausa (`holdTargetForReview`: la cuota queda «en revisión» y la mensualidad con una pausa), así que la deuda se quedaría congelada, sin recordatorios ni suspensión. Al rechazarlo, la deuda vuelve a la cobranza con 24 horas de margen y el negocio recibe «No pudimos aprobar tu pago con tarjeta» (§4).
   - **No cobrada y en otro estado** («Esperando pago», «Cancelado», «Expirado»): nada que hacer. Esos estados nunca pausan la cobranza, y el negocio puede volver a pagar.
   - **Cobrada por otro monto:** lo más simple es devolverla completa en el panel de PayPhone y rechazarla, para que el negocio pague el monto correcto. Si cobró de más, también se puede devolver solo la diferencia y aprobar.
   - **Cobrada dos veces, o de un cobro anulado:** devolverla en el panel de PayPhone. Si sigue «En revisión», rechazarla para cerrarla: no se puede aprobar.
   - «Rechazar» pide el comentario para el negocio, el motivo, la reautenticación y la aprobación de otra persona, igual que aprobar.
   - **A una tarjeta no se le pide información.** No hay comprobante que corregir, y el negocio no tendría cómo responder: Facturación solo carga comprobantes de transferencia, y cargar uno cancelaba la tarjeta en revisión y abría una transferencia. Por eso «Pedir info» está apagado para una tarjeta en `/admin` (la ventana dice por qué) y el servidor lo rechaza (`reviewPayment`; Codex, PR #169). Siempre se decide en el panel de PayPhone: aprobar si se cobró, rechazar si no.

## 7. Evidencia (producción, 2026-12-29, solo lectura)

- **Intentos con tarjeta del checkout: 5.**
  - 2026-08-19: aprobado, **comprobado por nuestro servidor** con PayPhone (el pago real de $1).
  - 2026-11-27: aprobado.
  - 2026-08-19, 2026-10-27 y 2026-11-26: cancelados sin número de transacción. Fueron ventanas abiertas y no pagadas, sin dinero de por medio.
- **Pagos con tarjeta de mensualidades o segundas cuotas:** ninguno todavía. Las 2 mensualidades pagadas fueron por transferencia.
- **Avisos automáticos de PayPhone guardados (`provider_webhook_events`):** ninguno. Esa tabla nunca se purga, así que el aviso no está llegando.
- **Interruptores:** los de §2.

### 7.1 La URL de notificación (2026-12-29)

- **PayPhone la habilitó el 13 de julio.** Lo dice su correo desde `requests.docs@payphone.app` (requerimiento DOC-852), que responde al pedido del 10 de julio:
  - «Permiso: Notificación externa de transacciones», «Estado: Habilitado», «Nombre: Notificacion Simplia», RUC 1793224254001.
  - La URL es `https://imfgvtcqisknzuyzhsur.functions.supabase.co/payments-onboarding-api?action=NotificacionPago`. Es otra forma de la dirección de la función (`<ref>.functions.supabase.co/<función>` en vez de `<ref>.supabase.co/functions/v1/<función>`) y llega igual.
- **En «Editar Aplicación» no está.**
  - Ahí solo está la «Url de respuesta» (`https://simplialeads.com/checkout/status`). Es el regreso del cliente después de pagar: está bien y no se cambia.
  - El correo describe el permiso como «panel para configurar la url de notificación», pero no dice dónde está ese panel. Se le pregunta a PayPhone.
- **Nuestro lado está comprobado (2026-12-29):**
  - Las dos formas de la URL llegan a la función sin ninguna llave: un `GET` responde 405 desde nuestro código, mientras que con `verify_jwt` encendido Supabase respondería 401.
  - `NotificacionPago` está en `PUBLIC_ACTIONS`.
  - Lo primero que hace la función es guardar el aviso (`receivePayphoneWebhook` en `handlePayphoneNotification`), aunque el cuerpo venga vacío, y `provider_webhook_events` lo acepta (migración `20260710120000`).
  - **Conclusión:** con la tabla vacía, PayPhone nunca envió nada a esa URL, ni siquiera del pago real de $1 del 2026-08-19, que nuestro servidor comprobó con PayPhone.
- **Qué hacer:** escribirle a PayPhone (`comercial@business.payphone.app`, el contacto que da el correo) citando DOC-852. Preguntarle:
  - a qué tienda la asoció (debería ser la de producción, StoreID `fb0c0adb-…`);
  - qué dice su registro de envíos del pago del 2026-08-19;
  - si aplica a la Cajita de Pagos;
  - dónde está el panel.
- **Cómo la describe PayPhone** (https://docs.payphone.app/notificacion-externa):
  - se pide con un formulario («Tienda Payphone a Habilitar» y «URL de Webhook», más datos del comercio);
  - la revisan en «3 a 5 días hábiles» y avisan por correo; no es automática;
  - el método se llama `NotificacionPago` y esperan `{"Response":true,"ErrorCode":"000"}`;
  - su página dice que «solo se notifican transacciones aprobadas».
