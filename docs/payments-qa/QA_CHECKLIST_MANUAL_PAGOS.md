# Checklist manual — Pruebas de Pagos y Facturación (previo a producción)

> App de pruebas: **https://simplia-leads-saas.gerencia-49f.workers.dev**
> Complementa la matriz automatizada de `BILLING_PAYMENTS_TEST_PLAN.md §8`. Aquí van solo los
> escenarios que requieren navegador/sesión real. Marca cada casilla al completarlo.

## Antes de empezar
- [ ] Tengo mi login **admin** (`platform_admin`).
- [ ] Tengo un archivo de prueba para el comprobante (imagen o PDF, < 5 MB).
- [ ] RUC válido de prueba a mano: `1790010937001`.

---

## Bloque A — Flujo de transferencia (comprobante)

### A1. Enviar un pago por transferencia *(C4)*
- [ ] Abrir `…/checkout` → elegir plan **Starter** → llenar Datos de facturación (RUC de prueba) → aceptar T&C.
- [ ] Elegir **"Transferencia bancaria"** → subir el comprobante → **Enviar a revisión**.
- [ ] ✔️ Verificar: llega correo de "recibido" y en `/admin → Activaciones → Revisión de pago` aparece **"En revisión"**.

### A2. Validaciones que deben rechazar *(C5)*
- [ ] En `/checkout`, poner un **RUC inválido** (ej. `1234567890123`) → no deja continuar.
- [ ] Intentar subir **4 comprobantes** → solo acepta **3**.
- [ ] ✔️ Verificar: mensajes de error claros.

### A3. Aprobar el pago *(E1)*
- [ ] En `/admin → Revisión de pago`, abrir la solicitud de A1 → revisar el comprobante (enlace seguro) → **Aprobar**.
- [ ] ✔️ Verificar: pasa a **"Aprobado"**, llega el correo **"Crear cuenta"**, y en **Facturas** aparece la factura *pendiente de emitir*.

### A4. Rechazar / Pedir información *(E2)*
- [ ] Crear otro checkout de prueba y, en `/admin`, pulsar **Rechazar** o **Pedir información** con un comentario.
- [ ] ✔️ Verificar: cambia el estado y el cliente puede reintentar.

### A5. Registrar la factura SRI *(E3)*
- [ ] En el pago aprobado (A3), abrir el diálogo → sección **"Facturación SRI"**.
- [ ] Emitir la factura en el portal del SRI con los datos que muestra → ingresar **número + fecha** aquí → **Marcar emitida**.
- [ ] ✔️ Verificar: el documento pasa a **"issued"**.

---

## Bloque B — Registro y accesos

### B1. Registro + rollback *(F2)*
- [ ] Con el correo "Crear cuenta" de A3, abrir el link `/register/:token`, poner contraseña y crear la cuenta.
- [ ] ✔️ Verificar: entra al onboarding.
- [ ] **Rollback:** intentar abrir `/register` **sin token o con uno inválido** → debe bloquear.

### B2. Gating de rol (no-admin no entra a /admin) *(E4)*
- [ ] Cerrar sesión de admin → iniciar sesión con una cuenta **no-admin** (ej. `Test 3`: `justingomezcoello@gmail.com`).
- [ ] Intentar abrir `…/admin`.
- [ ] ✔️ Verificar: bloquea/redirige (no se entra a `/admin`).

---

## Bloque C — Recurrente y seguridad

### C1. Suspensión por impago bloquea el dashboard *(G5)*
- [ ] En `/admin → Suscripciones`, cambiar una org de prueba a estado **suspendida**.
- [ ] Entrar como esa org → el dashboard debe **bloquearse**.
- [ ] ✔️ Verificar: bloqueo. Luego **revertir a "active"**.

### C2. Anti-enumeración del estado de pago *(H3)*
- [ ] En `…/checkout/status` ("Consultar estado de pago"), poner un correo + RUC que **NO existan**.
- [ ] ✔️ Verificar: respuesta **genérica** ("si existe, te enviaremos el enlace…") — no revela si existe.

### C3. Marcar pago recurrente *(G4)* ⚠️ requiere un período cerrado
- [ ] (Hoy las orgs de prueba no vencen hasta agosto → no hay período que marcar.) Cuando exista: `/admin → Facturas` → sobre el período → **"Marcar pago"** (paid/pending/waived) + nota.

---

## Ya cubierto (no requiere acción)
- ✅ **Reversión a 5 min de PayPhone** *(D5)* — observado en el panel (tx 89253927, reloj morado).
- ✅ Todo lo automatizado y el e2e recurrente/PayPhone — ver `BILLING_PAYMENTS_TEST_PLAN.md §8`.

---

**Al terminar:** con todas las casillas marcadas, el flujo de pagos y facturación queda cubierto de punta a punta. Luego, para producción real, seguir `SL-PMO-004` (cambio de credenciales) y la decisión de `SL-PMO-003` (proxy).
