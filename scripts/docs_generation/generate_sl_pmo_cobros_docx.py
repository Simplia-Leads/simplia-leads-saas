"""Render the Cobros series (SL-PMO-016/017/018) from Markdown to .docx.

One script for the three because they are one coherent set: same palette, same
cover layout, same audience. Splitting them into three near-identical files is
how the older generators ended up with nine drifted copies of the same helpers.

The Markdown in docs/business/ is the canonical source. Edit it, then run:

    python scripts/docs_generation/generate_sl_pmo_cobros_docx.py
    python scripts/docs_generation/generate_sl_pmo_cobros_docx.py --only 016

Requires python-docx (pip install python-docx).
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from simplia_sl_pmo_docx import CoverSpec, render  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
BUSINESS = ROOT / "docs" / "business"
GENERATOR = Path(__file__).name

DATE_LABEL = "8 de septiembre de 2026"
AUDIENCE = "Dirección, Producto, Tecnología, Operaciones y Legal"

DOCUMENTS: dict[str, tuple[str, CoverSpec]] = {
    "016": (
        "SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0",
        CoverSpec(
            code="SL-PMO-016",
            version="v1.0",
            kicker="INVESTIGACIÓN Y REGISTRO DE DECISIÓN",
            title="Cobros en el Chat",
            subtitle=(
                "Servicios: cobrar al cliente final por cuenta del negocio, dentro de la "
                "conversación, antes de confirmar una cita o una reunión"
            ),
            date_label=DATE_LABEL,
            status="Investigación y diseño. No implementado",
            audience=AUDIENCE,
            header_label="SL-PMO-016  |  Cobros en el Chat · Servicios  |  v1.0",
            footer_label="SimpliaLeads · Documento controlado · Septiembre 2026",
            callout=(
                "**Hallazgo principal:** el valor de este módulo no es que ahora se pueda vender. "
                "Es que alrededor de 1 de cada 4 citas agendadas no se presenta, y hoy el producto "
                "agrava ese problema: es muy eficaz llenando la agenda y el negocio descubre después "
                "que buena parte era aire. Pedir anticipo baja la inasistencia del 12-18 % al 5-7 %, "
                "y se puede demostrar con datos que el producto ya tiene."
            ),
            meta_extra=[
                ("Alcance", "Servicios. Productos en SL-PMO-017; recordatorios en SL-PMO-018"),
                ("Bloqueante para avanzar", "Consulta legal de la sección 19.1"),
            ],
            control_rows=[
                ("Documentos relacionados", "SL-PMO-017, SL-PMO-018"),
                ("Casos de uso catalogados", "52"),
                ("Reglas de negocio", "27 (RN-01 a RN-27)"),
                ("Puntos sin verificar", "6, reunidos en la sección 19"),
                ("Próxima revisión",
                 "Al recibir la respuesta legal, y en el primer trimestre de 2027 por el riel instantáneo"),
            ],
        ),
    ),
    "017": (
        "SL-PMO-017_Venta_de_Productos_en_el_Chat_v1.0",
        CoverSpec(
            code="SL-PMO-017",
            version="v1.0",
            kicker="INVESTIGACIÓN Y REGISTRO DE DECISIÓN",
            title="Venta de Productos en el Chat",
            subtitle=(
                "Qué haría falta para vender productos físicos por el bot, por qué el bloqueante "
                "es el inventario y no la conversación, y qué tendría que entregar cada negocio"
            ),
            date_label=DATE_LABEL,
            status="Investigación y diseño. No recomendado para ahora",
            audience=AUDIENCE,
            header_label="SL-PMO-017  |  Venta de Productos en el Chat  |  v1.0",
            footer_label="SimpliaLeads · Documento controlado · Septiembre 2026",
            callout=(
                "**Hallazgo principal:** una API de catálogo de solo lectura no puede manejar "
                "inventario. Dos clientes leen el mismo stock y ambos compran la última unidad. "
                "Shopify, WooCommerce y VTEX resuelven esto con reserva y expiración; el negocio "
                "tiene que exponer **reservar, confirmar y liberar**, no un GET. "
                "Y ningún competidor de la región documenta reserva real de stock."
            ),
            meta_extra=[
                ("Prerrequisito", "SL-PMO-016 completo y en producción"),
                ("Bloqueante para avanzar",
                 "Validar con 3 clientes reales si pueden exponer los tres verbos"),
            ],
            control_rows=[
                ("Documentos relacionados", "SL-PMO-016, SL-PMO-018"),
                ("Casos de uso catalogados", "62"),
                ("Reglas de negocio", "23 (RP-01 a RP-23)"),
                ("Puntos sin verificar", "7, reunidos en la sección 18"),
                ("Próxima revisión",
                 "Al cerrar SL-PMO-016, y si Chatwoot resuelve su incidencia 10560"),
            ],
        ),
    ),
    "018": (
        "SL-PMO-018_Recordatorios_de_Pago_v1.0",
        CoverSpec(
            code="SL-PMO-018",
            version="v1.0",
            kicker="INVESTIGACIÓN Y REGISTRO DE DECISIÓN",
            title="Recordatorios de Pago",
            subtitle=(
                "Recordar por chat un pago pendiente que el negocio ya originó, dentro de lo que "
                "Meta y la ley permiten"
            ),
            date_label="9 de septiembre de 2026",
            status="FASE 2 — pospuesto en su totalidad, ver decisión al inicio",
            audience="Dirección, Producto, Tecnología, Operaciones, Legal y Comercial",
            header_label="SL-PMO-018  |  Recordatorios de Pago  |  FASE 2 · pospuesto",
            footer_label="SimpliaLeads · Documento controlado · Septiembre 2026",
            callout=(
                "**Decisión del 9 de septiembre: nada de este documento se construye en la v1.** "
                "Para evitar toda la logística de plantillas aprobadas por Meta, SL-PMO-016 adoptó "
                "la regla de no enviar ningún mensaje automático de cobro fuera de la ventana de "
                "24 h de WhatsApp (§7.1, RN-13). Sin plantillas, este módulo no hace falta todavía. "
                "Queda como diseño de referencia — incluida la frontera regulatoria (§1) y cómo "
                "crear las plantillas por API sin que cada negocio entre a Meta (§4-bis) — para "
                "cuando se decida retomarlo."
            ),
            meta_extra=[
                ("Prerrequisito", "SL-PMO-016 + evidencia de que la limitación de 24 h es un problema real"),
                ("Bloqueante para avanzar", "Ninguno activo — no está en el plan de construcción actual"),
            ],
            control_rows=[
                ("Documentos relacionados", "SL-PMO-016, SL-PMO-017"),
                ("Casos de uso catalogados", "20 (referencia, no v1)"),
                ("Reglas de negocio", "15, RR-01 a RR-15 (referencia, no v1)"),
                ("Puntos sin verificar", "5, reunidos en la sección 10"),
                ("Cambio de alcance", "Doble: cobranza → recordatorios (8-sep), y luego todo el módulo → Fase 2 (9-sep)"),
                ("Próxima revisión", "Cuando se decida retomarlo"),
            ],
        ),
    ),
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=sorted(DOCUMENTS), help="render a single document")
    args = parser.parse_args()

    keys = [args.only] if args.only else sorted(DOCUMENTS)
    failures = 0

    for key in keys:
        stem, spec = DOCUMENTS[key]
        source = BUSINESS / f"{stem}.md"
        output = BUSINESS / f"{stem}.docx"

        if not source.exists():
            print(f"[ERROR] falta la fuente canonica: {source}")
            failures += 1
            continue

        render(source, output, spec, GENERATOR)
        size_kb = output.stat().st_size / 1024
        print(f"[OK] {output.relative_to(ROOT)}  ({size_kb:.0f} KB)")

    if failures:
        print(f"\n{failures} documento(s) no se pudieron generar.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
