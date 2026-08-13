"""Ingesta del catálogo: extracción, troceo y deduplicación.

Lo que se protege:
- que cada formato que la UI acepta se pueda parsear de verdad,
- que un XLSX/CSV mantenga la cabecera en cada fila (si no, un fragmento cortado
  deja precios sin saber de qué producto son),
- que un PDF sin texto seleccionable falle con un mensaje que el negocio pueda
  entender, en vez de indexar fragmentos vacíos,
- que las cabeceras y pies repetidos no se indexen (ni se embeban) N veces.
"""
from __future__ import annotations

import csv
import io

import pytest

from app.catalog import (
    CHUNK_MIN_CHARS,
    CHUNK_TARGET_CHARS,
    UnsupportedDocumentError,
    build_chunks,
    chunk_text,
    extract_document,
)


def test_csv_conserva_la_cabecera_en_cada_fila():
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Producto", "Precio", "Stock"])
    writer.writerow(["Sofá Milano", "1200", "4"])
    writer.writerow(["Mesa Roble", "450", "9"])

    blocks = extract_document("catalogo.csv", buffer.getvalue().encode("utf-8"))
    text = blocks[0][0]

    assert "Producto: Sofá Milano" in text
    assert "Precio: 1200" in text
    # La segunda fila también lleva su cabecera: es lo que permite que un
    # fragmento cortado siga siendo interpretable.
    assert "Producto: Mesa Roble" in text


def test_csv_vacio_falla_con_mensaje_util():
    with pytest.raises(UnsupportedDocumentError):
        extract_document("vacio.csv", b"")


def test_formato_no_admitido_se_rechaza():
    with pytest.raises(UnsupportedDocumentError) as error:
        extract_document("catalogo.pptx", b"contenido")
    assert "pptx" in str(error.value)


def test_texto_plano_y_markdown_se_extraen():
    for name in ("notas.txt", "notas.md"):
        blocks = extract_document(name, "# Catálogo\n\nSofá Milano: 1200 USD".encode("utf-8"))
        assert "Sofá Milano" in blocks[0][0]


def test_troceo_respeta_el_tamano_objetivo_y_solapa():
    parrafo = "Este es un párrafo del catálogo con información de producto. " * 200
    chunks = chunk_text(parrafo, page=1)

    assert len(chunks) > 1
    for chunk in chunks:
        assert len(chunk.content) <= CHUNK_TARGET_CHARS + 200
        assert len(chunk.content) >= CHUNK_MIN_CHARS

    # El solape existe para no partir una idea en dos: el final de un fragmento
    # tiene que reaparecer al principio del siguiente.
    cola = chunks[0].content[-100:]
    assert any(fragmento in chunks[1].content for fragmento in (cola[:40], cola[-40:]))


def test_texto_corto_produce_un_solo_fragmento():
    chunks = chunk_text("Sofá Milano, tapizado en lino, 1200 USD, entrega en 5 días.", page=1)
    assert len(chunks) == 1
    assert chunks[0].page_from == 1


def test_documento_muy_corto_pero_con_contenido_se_indexa():
    # Una lista de precios de una línea es contenido legítimo. Aplicarle el
    # mínimo pensado para los cortes la descartaba entera, y el negocio veía
    # "no se pudo extraer texto" sobre un archivo perfectamente válido.
    chunks = chunk_text("Sofá Milano: 1200 USD", page=1)
    assert len(chunks) == 1


def test_texto_sin_contenido_util_no_produce_fragmentos():
    assert chunk_text("Hola", page=1) == []


def test_build_chunks_deduplica_contenido_repetido():
    # Una cabecera/pie que se repite en cada página de un PDF de 200 páginas no
    # debe indexarse 200 veces: se paga embedding por cada una.
    repetido = "CATÁLOGO GENERAL 2026 — LISTA DE PRECIOS OFICIAL DE LA EMPRESA. " * 3
    contenido = (repetido + "\n\n").join(["", "", ""])
    chunks = build_chunks("repetido.txt", contenido.encode("utf-8"))

    hashes = [chunk.content_hash for chunk in chunks]
    assert len(hashes) == len(set(hashes))


def test_indices_de_fragmento_son_consecutivos():
    parrafo = "Contenido de catálogo con datos de producto y precio. " * 300
    chunks = build_chunks("largo.txt", parrafo.encode("utf-8"))
    assert [chunk.index for chunk in chunks] == list(range(len(chunks)))


def test_payload_lleva_todo_lo_que_espera_la_edge_function():
    chunks = build_chunks("notas.txt", ("Sofá Milano tapizado en lino natural. " * 5).encode("utf-8"))
    payload = chunks[0].to_payload()

    assert set(payload) == {
        "index", "content", "heading", "contentHash", "charCount", "pageFrom", "pageTo", "embedding",
    }
    assert payload["charCount"] == len(payload["content"])
    assert len(payload["contentHash"]) == 64


def test_xlsx_aplana_filas_con_cabecera():
    openpyxl = pytest.importorskip("openpyxl")
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "Precios"
    sheet.append(["Producto", "Precio"])
    sheet.append(["Sofá Milano", 1200])
    sheet.append([None, None])
    sheet.append(["Mesa Roble", 450])

    buffer = io.BytesIO()
    workbook.save(buffer)
    blocks = extract_document("precios.xlsx", buffer.getvalue())
    text = blocks[0][0]

    assert "Hoja: Precios" in text
    assert "Producto: Sofá Milano | Precio: 1200" in text
    assert "Producto: Mesa Roble | Precio: 450" in text
    # Las filas totalmente vacías no generan ruido.
    assert "\n\n" not in text.replace("Hoja: Precios\n", "")
