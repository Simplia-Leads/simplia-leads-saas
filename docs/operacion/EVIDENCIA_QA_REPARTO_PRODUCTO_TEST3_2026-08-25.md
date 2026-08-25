# Evidencia QA — Reparto de leads por producto (Test 3 · Coriesgos)

**Fecha:** 2026-08-25
**Negocio:** Test 3 · Coriesgos Corredores de Seguros (`d9df8297-bf6c-4e5e-8a83-b5e8a97b0fd7`)
**Runbook de la feature:** `docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md`
**Guía de prueba manual (árbol de preguntas filtro):** `D:\tmp\GUIA_PRUEBA_TEST3_CORIESGOS.md`

Este documento recoge la verificación end-to-end del reparto de leads por
producto/asesor y de dos bugs reales encontrados y corregidos en el camino,
con capturas reales tomadas entrando a la app (no mockups).

---

## 1. Dos bugs de producción corregidos

Durante la prueba conversacional aparecieron 2 ejecuciones fallidas en
`Technical Support Simplia Leads` (el workflow de errores):
`.../workflow/lwvhKbhFCKEPXJth/executions/22499` y `.../22503`.

**Causa raíz**: 5 nodos Postgres nuevos en `citas` y `reuniones`
(`log sql classification`, `log appointment status`,
`log appointment status cancelled`, `log appointment progress`,
`log qualifying answers` — instrumentación para auditar la reclasificación de
SQL del 2026-08-24, ver CLAUDE.md "SQL/`interesado` reclassification") escribían
`queryReplacement` como una lista de `{{ }}` sueltos incrustados en texto
literal (`=["{{ expr1 }}", "{{ expr2 }}"]`). Ese patrón concatena texto en vez
de producir un array real, y el nodo Postgres termina enviando menos
parámetros de los que la consulta espera (`there is no parameter $N`).

**Verificado en producción antes del fix**: las tres tablas destino
(`lead_sql_classifications`, `lead_qualifying_answers`,
`lead_appointment_status_events`) estaban en **0 filas cada una**, para
**todos los negocios**, desde que existe esa instrumentación — no era un
problema de Test 3 ni de las dos ejecuciones puntuales que se reportaron: los
5 nodos fallan siempre, en los dos workflows.

**Fix**: `scripts/n8n_fix_lead_logging_queryreplacement.mjs` — reescribe los 5
nodos al patrón ya probado en este mismo workflow (`RAG_SEARCH`, para el
embedding de 1536 dimensiones): **un solo** `{{ }}` envolviendo un array
literal de JS real, sin comillas ni `{{ }}` por elemento:

```
={{ [ $('Variables').first().json.project_id, ... ] }}
```

Aplicado y verificado en `citas` (156 nodos) y `reuniones` (167 nodos) —
`node scripts/n8n_fix_lead_logging_queryreplacement.mjs --apply`.

**Verificado después del fix**, con una conversación real (Maria Lopez, Test
3, producto Seguro de Vehículo Todo Riesgo): las tres tablas recibieron sus
filas correctamente —

```sql
select * from public.lead_sql_classifications order by created_at desc limit 5;
select * from public.lead_qualifying_answers order by created_at desc limit 10;
select * from public.lead_appointment_status_events order by created_at desc limit 5;
```

`lead_qualifying_answers` guardó las 3 variables capturadas
(`producto_interes`, `necesidad_principal`, `rango_inversion`) con el valor
exacto que el bot confirmó. `lead_appointment_status_events` guardó
`pending_data` y luego `scheduled`. `lead_sql_classifications` guardó
`sql_status=true`, `sql_reason='Intencion comercial explicita detectada'`.

---

## 2. Decisión: no adelantar la escritura de `producto`/`nombre_completo` turno a turno

Se observó que `producto` y `nombre_completo` quedan vacíos mientras la
conversación avanza, y solo se llenan al confirmar la cita. Evaluado y
**decidido dejarlo así**, no es un defecto:

- `nombre_completo` solo se detecta temprano si el cliente usa una frase
  explícita ("me llamo X", "mi nombre es X", "habla X"). Un "Juan Pérez" a
  secas no cuenta a propósito: el código ya documenta que un nombre mal
  adivinado es peor que uno tardío (`extraerNombre`, comentario en
  `EXTRAER_DATOS_TEMPRANO`).
- `producto` solo se detecta temprano si el cliente lo **menciona por
  nombre** en texto libre. Responder con el número de una opción ("2") no se
  puede resolver sin saber qué pregunta estaba activa — adivinar sería peor
  que no saber, así que se descarta a propósito.
- El hueco real (alguien responde por número y abandona antes de confirmar)
  ya tiene una salida segura y visible: el lead entra a la cola en la bandeja
  **"Sin asignar"**, no desaparece ni se le asigna un producto adivinado.
  Cerrar ese hueco del todo requeriría tocar el nodo de enrutamiento del
  árbol (generado, central, de alto riesgo) para un beneficio marginal frente
  al mecanismo de reparto, que ya degrada de forma segura. Se prioriza no
  tocarlo.

---

## 3. Reparto por producto y asesor — verificado en vivo

### 3.1 Datos de la prueba

Tres leads reales, generados hablándole a la API de Chatwoot (dispara el
mismo webhook que Telegram):

| Lead | Producto detectado | Asesor asignado |
|---|---|---|
| Maria Lopez (conv. 7) | Seguro de Vehículo Todo Riesgo | `qvncq5nqh3@gmeenramy.com` |
| Ana Torres (conv. 8) | Plan de Salud Prepagada | `dxpitunhuv@ruutukf.com` |
| Carlos Ruiz (conv. 9) | — (sin producto, simulando un lead manual) | — (Sin asignar) |

Los tres se movieron a `seguimiento_humano` manualmente (simulando el
traspaso automático de campañas a las 16 h) para verificar el disparo real del
reparto.

### 3.2 Ajustes → Equipo: asignar productos

Antes de asignar — nadie tiene productos, banner de aviso todavía no aplica:

![Equipo antes](evidencia_reparto_test3_2026-08-25/01_equipo_antes.png)

Diálogo de asignación, agrupado por categoría del catálogo:

![Diálogo de productos](evidencia_reparto_test3_2026-08-25/03_dialogo_productos_qvncq5nqh3_marcado.png)

Después de asignar — cada asesor muestra su producto, y el banner amarillo
avisa de leads sin cobertura:

![Equipo después](evidencia_reparto_test3_2026-08-25/04_equipo_despues.png)

### 3.3 Seguimiento — vista del administrador

Los 3 leads, cada uno con su asesor correcto (o "Sin Asignar") mostrado justo
bajo el nombre del lead:

![Seguimiento admin](evidencia_reparto_test3_2026-08-25/05_seguimiento_admin.png)

Verificado por SQL en paralelo (`lead_assignments`):

```
conversation_id=7 -> Seguro de Vehículo Todo Riesgo -> qvncq5nqh3@gmeenramy.com
conversation_id=8 -> Plan de Salud Prepagada        -> dxpitunhuv@ruutukf.com
conversation_id=9 -> (sin producto)                  -> sin asignar
```

### 3.4 Seguimiento — vista de cada asesor

`qvncq5nqh3@gmeenramy.com` (cubre Vehículo) ve **solo** su lead — "1 lead
filtrado" en la Cola de Trabajo Diaria, aunque "Citas Agendadas" (que no se
filtra, por diseño) sigue mostrando el total del negocio:

![Asesor vehículo](evidencia_reparto_test3_2026-08-25/06_seguimiento_asesor_vehiculo.png)

`dxpitunhuv@ruutukf.com` (cubre Salud) ve solo el suyo:

![Asesor salud](evidencia_reparto_test3_2026-08-25/07_seguimiento_asesor_salud.png)

### 3.5 Qué queda confirmado

- El reparto respeta el producto que el árbol/catálogo detectó.
- Un lead sin producto reconocible cae en "Sin asignar", visible solo al
  admin — no se pierde ni se asigna al azar.
- Cada asesor ve únicamente la Cola de Trabajo de sus productos; Citas
  Agendadas y Reportes siguen mostrando el total, tal como se decidió en el
  diseño original (no es un olvido).
- El diálogo de Ajustes → Equipo agrupa por categoría del catálogo y avisa de
  leads sin cobertura.

### 3.6 Nota operativa: cuenta de prueba sin contraseña confirmada

`qvncq5nqh3@gmeenramy.com` es una de las direcciones cuya invitación se quedó
en "Sent" (no "Delivered") en Resend — nunca llegó a fijar contraseña. Para
esta demo se le fijó la contraseña que el usuario indicó
(`auth.admin.updateUserById`, cuenta de prueba, acción reversible) para poder
iniciar sesión y mostrar la vista del asesor. No se hizo en cuentas reales de
ningún cliente.

---

## 4. Estado dejado en Test 3

Los 3 leads de esta demo, la asignación de productos a los 2 asesores y el
banner de "Sin asignar" **se dejaron tal cual** para que el usuario pueda
entrar directamente y verlos sin volver a generarlos. Si se quiere limpiar
antes de la prueba manual por Telegram, avisar y se resetea igual que se hizo
el 2026-08-24.
