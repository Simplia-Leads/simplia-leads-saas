# Facturación al cliente

Esta carpeta concentra la documentación funcional, técnica y operativa del módulo de comprobantes de
cobro / facturas que ve el negocio en `/ajustes/facturacion`.

## Documento principal

- [Facturación al cliente: comprobante de cobro y factura](FACTURACION_AL_CLIENTE.md): modelo de
  datos, numeración propia, la regla de los dos títulos sobre un mismo registro, el tratamiento de IVA
  por país, el renderizador de PDF (y su gotcha de codificación), el cron de generación, la plantilla de
  correo COB-14, y los runbooks de regenerar/anular/corregir un documento.

## Fuentes de verdad

- El código y las migraciones son la fuente de verdad ejecutable.
- Este manual es la fuente de verdad explicativa y operativa del módulo.
- `CLAUDE.md` conserva el resumen transversal (bullet "Customer invoice / comprobante de cobro").
- `docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md` conserva la
  decisión de producto que originó este módulo (junto con el cambio de RUC a identificación fiscal
  genérica).
