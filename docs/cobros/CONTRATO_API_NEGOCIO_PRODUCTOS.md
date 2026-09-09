# Contrato de API para venta de productos

**v1.0 · 8 de septiembre de 2026**

Este documento es **para entregárselo a un negocio** que quiere vender productos por su asistente de SimpliaLeads con garantía de inventario. Es autocontenido: no hace falta leer nada más para implementarlo.

El análisis de por qué el contrato es así está en `docs/business/SL-PMO-017_Venta_de_Productos_en_el_Chat_v1.0.md`.

---

## 1. Qué hay que decidir primero

Hay dos modos de operar, y la diferencia es grande:

| | **Modo con inventario** | **Modo catálogo** |
|---|---|---|
| Qué expone el negocio | Consulta de catálogo **más** los tres verbos de reserva | Nada. Las fichas se cargan a mano en SimpliaLeads |
| Qué dice el asistente | "Sí, tenemos disponible. Te reservo una por 15 minutos" | "Tenemos ese producto. Confirmo disponibilidad y te aviso" |
| Garantía de stock | **Sí** | **No** |
| Riesgo de vender algo agotado | Ninguno dentro de la reserva | **Existe, y lo asume el negocio** |
| Esfuerzo de integración | Medio | Ninguno |

**Este documento describe el modo con inventario.** Si el negocio no puede implementarlo, el modo catálogo funciona sin ninguna integración y no hace falta leer más.

---

## 2. Reglas generales

| Aspecto | Requisito |
|---|---|
| Transporte | HTTPS obligatorio, TLS 1.2 o superior |
| Autenticación | Cabecera `Authorization: Bearer <token>`. El token lo emite el negocio |
| Formato | JSON, `Content-Type: application/json`, UTF-8 |
| Versionado | En la ruta: `/v1/...`. **Obligatorio** |
| Fechas | ISO 8601 **con desplazamiento explícito**: `2026-09-08T14:30:00-05:00` |
| Moneda | Código ISO 4217 de tres letras: `USD`, `COP`, `PEN` |
| **Importes** | **Enteros, en la unidad mínima.** `1550` son 15,50 |
| Límite de peticiones | Se declara. Sin declarar, asumimos 60 por minuto |
| Tiempo de respuesta | Menos de 3 segundos |

### Por qué los importes van en enteros

El dinero en coma flotante acumula errores de redondeo. `0.1 + 0.2` no da exactamente `0.3` en ningún lenguaje que use coma flotante binaria, y esas fracciones de centavo terminan en una factura que no cuadra. Trabajar en centavos enteros elimina el problema de raíz.

### Por qué el versionado es obligatorio

Sin `/v1/` en la ruta, cualquier cambio en la respuesta del negocio rompe la integración sin aviso y sin forma de detectarlo hasta que un cliente recibe un dato incorrecto.

---

## 3. Consultar el catálogo

```
GET /v1/productos?updated_since=2026-09-08T00:00:00-05:00&page=1&page_size=100
Authorization: Bearer <token>
```

Respuesta:

```json
{
  "items": [
    {
      "sku": "SKU-001",
      "name": "Silla ergonomica negra",
      "category": "Muebles de oficina",
      "price_cents": 15550,
      "currency": "USD",
      "available": true,
      "stock": 12,
      "description": "Respaldo de malla, altura regulable, apoyabrazos ajustables.",
      "images": ["https://ejemplo.com/img/silla-001.jpg"],
      "attributes": { "color": "negro", "material": "malla" },
      "variant_of": null,
      "tax_rate_bps": 1500,
      "weight_grams": 12500,
      "min_order_quantity": 1,
      "updated_at": "2026-09-08T09:12:00-05:00"
    }
  ],
  "page": 1,
  "page_size": 100,
  "total": 1,
  "has_more": false
}
```

### 3.1 Campos obligatorios

Sin ellos no se puede operar en ningún modo.

| Campo | Tipo | Por qué |
|---|---|---|
| `sku` | Texto, único y **estable** | Es la clave. **Si cambia entre consultas, todo se rompe** |
| `name` | Texto | Es lo que el asistente le dice al cliente |
| `price_cents` | Entero mayor que 0 | Es lo que se cobra |
| `currency` | ISO 4217 | Sin ella el importe es ambiguo |
| `available` | Booleano | Decide si se puede ofrecer |

### 3.2 Obligatorios solo en modo con inventario

| Campo | Tipo | Por qué |
|---|---|---|
| `stock` | Entero mayor o igual a 0 | Cantidad disponible |
| `updated_at` | ISO 8601 con desplazamiento | Detectar datos rancios |

### 3.3 Opcionales, y qué aporta cada uno

| Campo | Qué mejora si lo envías |
|---|---|
| `category` | Agrupar y filtrar. **Con más de 30 productos es casi imprescindible**, por el límite de WhatsApp |
| `description` | Alimenta la búsqueda por significado. Sin ella el asistente solo empareja por nombre |
| `images` | El cliente compra con los ojos |
| `attributes` | Talla, color, material. Habilita variantes |
| `variant_of` | El `sku` del producto padre. Sin esto las variantes son productos sueltos |
| `tax_rate_bps` | Impuesto en puntos base (1500 = 15 %). Sin él se asume el del país |
| `weight_grams` | Calcular el costo de envío |
| `min_order_quantity` | Venta por mayor |

### 3.4 Campos adicionales

**Se ignoran, y eso es a propósito.** Si tu respuesta trae veinte campos más de los que aparecen aquí, no hace falta quitarlos. Pedirle a un negocio que transforme su salida es la causa más frecuente de que una integración no se haga nunca.

---

## 4. Consultar un producto

```
GET /v1/productos/{sku}
Authorization: Bearer <token>
```

Devuelve un objeto con la misma forma que un elemento de `items`.

**Debe reflejar el stock del momento**, no una caché de horas.

---

## 5. Los tres verbos de reserva

Aquí está el corazón del modo con inventario.

### 5.1 Por qué hacen falta

Sin reserva, esto ocurre:

```
t=0s   Cliente A pregunta  → GET → { stock: 1 }  → "si, tenemos"
t=3s   Cliente B pregunta  → GET → { stock: 1 }  → "si, tenemos"
t=20s  Cliente A paga  OK
t=45s  Cliente B paga  OK   <-- dos pagos por una unidad
```

Nadie hizo nada mal. **Leer no reserva.** Entre la lectura y el cobro hay una ventana, y en esa ventana cabe otro cliente. Consultar otra vez antes de cobrar solo hace la ventana más corta, no la cierra.

Cerrarla requiere que leer y retener sean **una sola operación**. Eso es reservar.

### 5.2 Reservar

```
POST /v1/reservas
Authorization: Bearer <token>
Idempotency-Key: 8f14e45f-ea45-4b12-9f2a-3c1d5e7a9b01

{
  "reservation_id": "8f14e45f-ea45-4b12-9f2a-3c1d5e7a9b01",
  "expires_at": "2026-09-08T15:00:00-05:00",
  "items": [ { "sku": "SKU-001", "quantity": 2 } ]
}
```

Respuesta correcta (HTTP 200 o 201):

```json
{
  "reservation_id": "8f14e45f-ea45-4b12-9f2a-3c1d5e7a9b01",
  "status": "reserved",
  "expires_at": "2026-09-08T15:00:00-05:00",
  "items": [
    { "sku": "SKU-001", "quantity": 2, "price_cents": 15550, "currency": "USD" }
  ]
}
```

Sin stock suficiente (HTTP 409):

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "No hay stock suficiente",
    "details": { "sku": "SKU-001", "requested": 2, "available": 1 }
  }
}
```

**Cinco requisitos, y ninguno es opcional:**

1. **Atómica.** Todas las líneas o ninguna. Una reserva parcial deja al cliente con medio pedido y al negocio con stock retenido sin venta: es peor que un rechazo limpio.
2. **Idempotente por `reservation_id`.** Repetir la misma petición devuelve la misma reserva, **no crea una segunda**. Los sistemas automáticos reintentan, y sin esto se reserva doble.
3. **Devuelve el precio.** Ése es el precio que se cobra, aunque el negocio lo cambie después. Ver 5.5.
4. **Respeta `expires_at`.** Si no puedes sostener el tiempo pedido, devuelve el que sí puedes y nos ajustamos.
5. **Responde 409 con el detalle** de qué falta y cuánto hay, para poder ofrecer la cantidad disponible.

### 5.3 Confirmar

```
POST /v1/reservas/{reservation_id}/confirmar
Authorization: Bearer <token>
Idempotency-Key: 8f14e45f-ea45-4b12-9f2a-3c1d5e7a9b01

{ "order_reference": "SL-000123", "paid_at": "2026-09-08T14:52:00-05:00" }
```

Convierte la reserva en descuento definitivo de inventario.

**Debe ser idempotente: confirmar dos veces no descuenta dos veces.**

Si la reserva ya expiró, responde 409:

```json
{ "error": { "code": "RESERVATION_EXPIRED", "message": "La reserva ya expiro" } }
```

> ⚠️ **Ese 409 es el caso más grave del sistema.** Significa que hay un cliente que ya pagó y no hay mercadería. SimpliaLeads lo marca como incidente, avisa al negocio de inmediato, deja de responder automáticamente en esa conversación y la pasa a una persona. **No se resuelve solo.** Se reduce su frecuencia con tiempos de reserva generosos y prefiriendo métodos de pago de confirmación inmediata.

### 5.4 Liberar

```
POST /v1/reservas/{reservation_id}/liberar
Authorization: Bearer <token>
Idempotency-Key: 8f14e45f-ea45-4b12-9f2a-3c1d5e7a9b01

{ "reason": "payment_expired" }
```

Devuelve el stock. Idempotente.

Motivos posibles: `payment_expired`, `payment_failed`, `customer_canceled`, `system_error`.

### 5.5 El precio congelado

El precio que el asistente mencionó puede no ser el precio de diez minutos después. Si la tienda cambió precios en medio, cobrar el viejo es una pérdida y cobrar el nuevo sin avisar es incumplir lo ofrecido.

**Por eso la reserva devuelve el precio, y ése es el que se cobra.** Las reservas vivas conservan el suyo aunque el negocio actualice su catálogo.

### 5.6 Cuánto debe durar una reserva

| Situación | Recomendado |
|---|---|
| Pago con link de tarjeta | **15 minutos** |
| Transferencia con comprobante | **60 minutos** |
| Producto muy escaso y disputado | **10 minutos** |

El criterio: **más que el tiempo que tarda un cliente en pagar, menos que la paciencia del negocio con su stock bloqueado.** Es un ajuste comercial, y se configura desde SimpliaLeads.

---

## 6. Errores

Forma única para todos los endpoints:

```json
{
  "error": {
    "code": "SKU_NOT_FOUND",
    "message": "No existe el producto solicitado",
    "details": { "sku": "SKU-999" }
  }
}
```

**`code` debe ser una cadena estable**, no un número que cambie de significado entre versiones.

| HTTP | Cuándo | Qué hace SimpliaLeads |
|---|---|---|
| 200 / 201 | Todo bien | Continúa |
| 400 | Petición mal formada | Registra y alerta. **Error nuestro** |
| 401 / 403 | Token inválido o revocado | **Desactiva el modo con inventario** y alerta al negocio |
| 404 | El `sku` no existe | Lo trata como no disponible |
| 409 | Sin stock, o reserva expirada | Ver 5.2 y 5.3 |
| 422 | Datos inválidos | Registra y alerta |
| 429 | Demasiadas peticiones | Reintenta con espera creciente, respetando `Retry-After` |
| 5xx | Fallo del negocio | Reintenta 3 veces, luego **degrada a modo catálogo** |

---

## 7. Qué pasa si algo se implementa mal

Con honestidad, porque afecta al negocio y no todo lo podemos detectar.

| Fallo | ¿Lo detectamos? | Consecuencia |
|---|---|---|
| Reservar no es idempotente | Sí | Alerta. **No reintentamos**: duplicar es peor que fallar |
| Reservar es parcial | Sí | Liberamos y tratamos como sin stock |
| **Confirmar descuenta dos veces** | **No** | **Tu inventario queda mal contado.** Nuestra clave de idempotencia es la única defensa |
| Liberar no libera | Sí, por el stock que no vuelve | Alerta. **No lo podemos arreglar** |
| No se respeta `expires_at` | Sí, al confirmar | Degradamos a modo catálogo y avisamos |
| **El `sku` cambió** | Sí, por un 404 en un `sku` conocido | Resincronización completa. **Es el fallo más destructivo** |

**Sobre el último: si los identificadores no son estables, nada funciona.** Un `sku` es una clave, no una etiqueta editable. Si tu sistema los regenera al editar un producto, hay que resolverlo antes de integrar.

---

## 8. Lista de verificación antes de integrar

- [ ] `GET /v1/productos` responde con los 5 campos obligatorios
- [ ] `GET /v1/productos/{sku}` refleja el stock del momento
- [ ] Los `sku` son **estables**: editar un producto no cambia el suyo
- [ ] Los importes son **enteros en centavos**
- [ ] Las fechas llevan **desplazamiento de zona explícito**
- [ ] `POST /v1/reservas` es **atómico** e **idempotente**
- [ ] Reservar devuelve el **precio**
- [ ] Reservar responde **409 con detalle** cuando no hay stock
- [ ] `confirmar` es idempotente y **no descuenta dos veces**
- [ ] `liberar` es idempotente
- [ ] Se respeta `expires_at`
- [ ] Todo responde en **menos de 3 segundos**
- [ ] Los errores usan la forma de la sección 6, con `code` estable
- [ ] La ruta lleva `/v1/`
- [ ] El token se puede rotar sin cambiar el código

---

## 9. Preguntas frecuentes

**¿Tengo que implementar los tres verbos, o puedo empezar solo con el catálogo?**
Puedes empezar con el catálogo, pero eso es el **modo catálogo**: el asistente no afirmará disponibilidad. Los tres verbos son lo que habilita la garantía de stock.

**Mi sistema no tiene concepto de reserva. ¿Puedo simularlo?**
Sí, y así lo hacen las plataformas grandes: una tabla propia de retenciones con fecha de expiración, y la disponibilidad calculada como stock menos retenciones vigentes. Shopify, WooCommerce y VTEX funcionan exactamente así. **Una retención vencida simplemente deja de contar**, así que no hace falta un proceso de limpieza para que el cálculo sea correcto.

**¿Qué pasa si mi API se cae?**
SimpliaLeads degrada a modo catálogo y la conversación sigue. No se corta la atención al cliente. Se alerta al negocio.

**¿Pueden escribir en mi inventario?**
Solo a través de los tres verbos, y solo sobre reservas que SimpliaLeads creó. Nunca se modifica stock directamente.

**¿Qué datos se guardan de mi catálogo?**
Los campos de la sección 3, por el tiempo que la conversación esté activa, más el histórico de pedidos por obligación contable. Nunca credenciales de tu sistema en texto plano: el token va cifrado.

---

## 10. Control del documento

| Control | Valor |
|---|---|
| Versión | v1.0 |
| Fecha | 8 de septiembre de 2026 |
| Estado | **Especificación. El módulo de productos no está construido** |
| Documento de análisis | `docs/business/SL-PMO-017_Venta_de_Productos_en_el_Chat_v1.0.md` |
| Audiencia | Equipo técnico del negocio cliente |
| Uso | Entregable a clientes. Autocontenido a propósito |
