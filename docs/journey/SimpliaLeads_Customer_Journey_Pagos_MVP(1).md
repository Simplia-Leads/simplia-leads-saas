**SIMPLIALEADS\
Customer Journey - Sección de Pagos (MVP)**
# **Objetivo**
Definir la experiencia del cliente desde la creacion de la cuenta hasta la habilitacion de proyectos despues de la validacion del pago inicial.
# **Journey**

|**Etapa**|**Momento**|**Experiencia del cliente**|**Resultado**|
| :- | :- | :- | :- |
|1|Cuenta creada|Cliente crea su cuenta|Empresa en pending\_payment|
|2|Metodo de pago|Selecciona Transferencia bancaria|Se muestran datos bancarios|
|3|Carga de comprobantes|Sube de 1 a 3 comprobantes|Pago enviado a revision|
|4|Espera|Ve pantalla de pago pendiente|Acceso operativo bloqueado|
|5A|Pago aprobado|Recibe confirmacion|Puede crear su primer proyecto|
|5B|Pago rechazado|Ve motivo y vuelve a subir comprobantes|Permanece bloqueado|

# **Experiencia por etapa**
## **Cuenta creada**
El cliente entiende que su cuenta existe pero aun no esta activa.
## **Metodo de pago**
Visualiza dos opciones: Transferencia bancaria y Boton de pago (Disponible proximamente).
## **Carga de comprobantes**
Sube hasta tres comprobantes y envia el pago a revision.
## **Revision manual**
Ve una pantalla de espera con estado pendiente. No puede acceder al dashboard ni crear proyectos.
## **Pago aprobado**
La plataforma confirma la validacion y muestra el CTA Crear mi primer proyecto.
## **Pago rechazado**
La plataforma muestra el motivo del rechazo y permite volver a cargar comprobantes.
# **Puntos de friccion**
- El cliente no debe preguntarse si el pago fue recibido.
- Siempre debe existir un estado visible del pago.
- El bloqueo debe explicar claramente por que no puede continuar.
- El siguiente paso despues de aprobar el pago debe ser Crear mi primer proyecto.
# **Metricas de exito**

|**Metrica**|**Objetivo**|
| :- | :- |
|Carga exitosa de comprobantes|>95%|
|Pagos aprobados sin soporte adicional|>80%|
|Tiempo promedio de validacion manual|<24 horas|
|Clientes que crean su primer proyecto despues de aprobar|>90%|

