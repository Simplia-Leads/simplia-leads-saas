# Checkout público — UI de 4 pasos en acordeón

| Campo | Valor |
|---|---|
| Documento | `CHECKOUT_UI_4_PASOS.md` |
| Ámbito | `/checkout` (pago inicial público) y `/ajustes/elegir-plan` (conversión de prueba, mismo componente en modo `embedded`) |
| Código | `src/pages/CheckoutPage.tsx`, `src/features/payments-onboarding/ui/CheckoutSection.tsx`, `src/domain/billing/checkoutSteps.ts` |
| Pruebas | `tests/domain/checkoutSteps.test.mjs` (unitarias, dentro de `npm run check`) · `scripts/qa/ui-smoke-checkout.mjs` (Playwright, manual) |
| Versión | 1.0 — 2026-08-19 |

---

## 1. Qué cambió y por qué

El checkout tenía **3 secciones siempre abiertas** en una sola columna larga, y el botón de
confirmación (`Enviar pago a revisión` / `Pagar con tarjeta`) vivía en la **tarjeta de resumen de
la derecha**. Eso producía tres problemas reales de uso:

1. **La aceptación de T&C estaba escondida dentro de la sección "3. Términos y pago"**, mezclada
   con la elección de método, los datos bancarios y el cargador de comprobantes. El cliente no
   entendía que había que marcar la casilla **antes** de poder pagar: intentaba pagar, el pago
   fallaba, y el motivo estaba a media pantalla de distancia.
2. **Toda la información estaba visible a la vez.** Planes, formulario fiscal, T&C, cuentas
   bancarias y comprobantes en una sola pantalla: saturación y ninguna señal de progreso.
3. **El botón de pago estaba en el resumen de la derecha**, lejos del método de pago que el
   cliente acababa de elegir. La acción no se leía como la consecuencia del paso.

Solución:

- **4 pasos** en lugar de 3 — `Términos y condiciones` (3) se separa de `Pago` (4).
- **Acordeón**: un solo paso abierto a la vez, con número, check verde al completarse y un
  **resumen de una línea** cuando está plegado (`Growth · Mensual · 1 pago único de $800 + IVA ·
  $1.469,00`, `Muebles Quito S.A. · 1790010937001`, `Aceptados · versión 2026-07-p2`).
- **El botón de confirmación vive dentro del paso 4**, junto al método elegido, con el total y la
  lista de lo que falta. El resumen de la derecha queda como lo que es: información.

## 2. Modelo de pasos (`src/domain/billing/checkoutSteps.ts`)

Puro, sin React ni Supabase. Expone `missingCheckoutRequirements(state)` →
`{ step, label }[]`, y sobre eso `isCheckoutStepComplete`, `firstIncompleteCheckoutStep` y
`nextCheckoutStep`. Un solo origen de verdad alimenta tres cosas a la vez: el check verde de la
cabecera, el botón "Continuar" y el bloqueo final del submit.

Orden: `plan → billing → terms → payment`.

Reglas que codifica:

- `payphone` **no** exige comprobante; `manual_bank` exige entre 1 y 3.
- El correo administrativo se valida con forma de email (sin regex: `indexOf`/`lastIndexOf`).
- El número de identificación delega en `validateTaxId(taxId, taxIdCountry)` — las reglas por país
  siguen viviendo en `src/domain/billing/taxId.ts`, aquí sólo entra el booleano.

## 3. Trampas (leer antes de tocar esta pantalla)

### 3.1 `required` nativo + paso plegado = submit bloqueado y mudo

Un `<input required>` dentro de un contenedor con `display:none` hace que el navegador **aborte el
submit** con `An invalid form control with name='' is not focusable` en consola y **ningún mensaje
visible** para el cliente. Por eso:

- el `<form>` va con **`noValidate`**,
- se quitaron los `required` de los inputs (la marca visual `*` se mantiene),
- y toda la validación pasa por `checkoutSteps.ts`, que además sabe **a qué paso volver**:
  `handleSubmit` abre el paso culpable, hace scroll hasta él y muestra el toast con lo que falta.

**No devolver `required` a esos inputs.** Si se añade un campo nuevo, se añade su regla en
`missingCheckoutRequirements`, no un atributo HTML.

### 3.2 El contenido plegado se oculta con CSS, no se desmonta

`CheckoutSection` renderiza siempre sus hijos y sólo les aplica `hidden`. Es deliberado:

- la **Cajita de PayPhone** se inyecta por id en `#pp-button`; desmontar el subárbol la borraría y
  dejaría al cliente a medio pago sin formulario,
- y todo lo escrito sobrevive al ir y volver entre pasos.

Además, en cuanto existe `cajitaConfig` el paso 4 se fuerza abierto y se marca `locked`, de modo
que la cabecera deja de plegarlo.

### 3.3 `type="button"` en todo lo que no sea el submit

Dentro de un `<form>`, un `<button>` sin `type` **es un submit**. Las cabeceras del acordeón, los
"Continuar", los selectores de plan/ciclo/método y los enlaces de "Falta completar" llevan todos
`type="button"` explícito. El único botón sin `type` es, a propósito, el de confirmar el pago.

### 3.4 `scrollIntoView` va en el siguiente frame

Al abrir un paso se hace scroll hacia él, pero en el momento de la llamada todavía está plegado y
no tiene su altura final. El scroll va dentro de un `requestAnimationFrame`.

### 3.5 En Playwright, `innerText` no ve el texto de un paso plegado

Al escribir pruebas de esta pantalla: `innerText` omite el contenido oculto, así que una aserción
sobre el interior de un paso sólo vale si ese paso está abierto. Los resúmenes de cabecera sí son
visibles y se pueden afirmar en cualquier momento.

## 4. Verificación

```sh
node tests/domain/checkoutSteps.test.mjs      # también dentro de npm run check
npm run dev                                    # http://localhost:8080
node scripts/qa/ui-smoke-checkout.mjs          # 21 comprobaciones sobre el navegador real
```

`ui-smoke-checkout.mjs` recorre el flujo completo: 4 pasos presentes, sólo el 1 abierto al entrar,
"Continuar" abre el siguiente y cierra el actual, no avanza con el paso incompleto, los resúmenes
plegados, el aviso de que sin T&C no se puede pagar, el botón de pago **dentro** del paso 4, la
lista de faltantes, el cambio de etiqueta al elegir tarjeta y la persistencia de lo escrito al
plegar. Acepta `BASE_URL` y `OUT_DIR` por entorno y deja 4 capturas.

Estado 2026-08-19: **21/21 en local contra el catálogo real de producción**, sin errores de consola.

## 5. Historial

| Fecha | Cambio |
|---|---|
| 2026-08-19 | v1.0 — separación de T&C y Pago, acordeón de 4 pasos, botón de confirmación movido al paso 4. |
