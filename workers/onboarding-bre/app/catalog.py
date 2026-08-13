"""Ingesta del catálogo de productos y servicios (RAG).

Toma los documentos que el negocio subió en el paso "Productos y servicios"
(PDF, DOCX, XLSX, CSV, TXT, MD), extrae el texto, lo trocea y lo embebe. Los
fragmentos se guardan en `bre.catalog_chunks` y el bot los consulta en cada
mensaje vía `public.bre_search_catalog`.

Por qué vive aquí y no en una Edge Function: este worker es el único sitio del
stack con librerías ofimáticas reales. Parsear DOCX/XLSX/PDF en Deno depende de
librerías inmaduras y el límite de CPU/memoria de Edge Functions es agresivo para
archivos de 20 MB.

Regla de fallo deliberada: un documento que no se puede parsear marca ESE
documento como `failed` y la corrida como `partial`; nunca aborta los demás. Un
catálogo a medias sigue siendo útil, y un PDF escaneado no debe impedir que se
indexe la lista de precios.
"""
from __future__ import annotations

import csv
import hashlib
import io
import re
from dataclasses import dataclass, field

# Objetivo de tamaño por fragmento. ~800 tokens con la misma aproximación de
# 4 caracteres por token que usa el índice del prompt (src/domain/bre/catalog.ts).
CHUNK_TARGET_CHARS = 3200
CHUNK_OVERLAP_CHARS = 480
# Mínimo para un fragmento SALIDO DE UN CORTE: evita indexar restos de dos
# líneas al final de un documento largo.
CHUNK_MIN_CHARS = 80
# Mínimo para un documento entero. Es mucho más bajo a propósito: una lista de
# precios de una sola línea es contenido legítimo, y aplicarle el mínimo de corte
# hacía que se descartara entera y el negocio viera "no se pudo extraer texto".
DOCUMENT_MIN_CHARS = 16

# Lotes de embeddings. 96 entra holgadamente en el límite de la API y mantiene
# el número de peticiones bajo para un catálogo grande.
EMBEDDING_BATCH_SIZE = 96
EMBEDDING_INPUT_MAX_CHARS = 8000


class UnsupportedDocumentError(RuntimeError):
    """El formato no se puede parsear (p. ej. un PDF escaneado sin texto)."""


@dataclass
class Chunk:
    index: int
    content: str
    heading: str | None = None
    page_from: int | None = None
    page_to: int | None = None
    embedding: list[float] = field(default_factory=list)

    @property
    def content_hash(self) -> str:
        # Deduplica cabeceras y pies repetidos en documentos de cientos de
        # páginas: el mismo texto no se indexa (ni se embebe) dos veces.
        return hashlib.sha256(self.content.strip().encode("utf-8")).hexdigest()

    def to_payload(self) -> dict:
        return {
            "index": self.index,
            "content": self.content,
            "heading": self.heading,
            "contentHash": self.content_hash,
            "charCount": len(self.content),
            "pageFrom": self.page_from,
            "pageTo": self.page_to,
            "embedding": self.embedding,
        }


def _normalize_whitespace(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_pdf(data: bytes) -> list[tuple[str, int]]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    pages: list[tuple[str, int]] = []
    for number, page in enumerate(reader.pages, start=1):
        text = _normalize_whitespace(page.extract_text() or "")
        if text:
            pages.append((text, number))
    if not pages:
        # Casi siempre es un PDF escaneado: sin OCR no hay nada que indexar, y
        # decirlo explícitamente es mejor que guardar fragmentos vacíos.
        raise UnsupportedDocumentError(
            "El PDF no contiene texto seleccionable (puede ser un escaneo). Súbelo en un formato con texto."
        )
    return pages


def extract_docx(data: bytes) -> list[tuple[str, int]]:
    import docx

    document = docx.Document(io.BytesIO(data))
    parts: list[str] = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
    # Las tablas de un catálogo suelen llevar justo los precios, así que se
    # aplanan fila a fila en vez de ignorarlas.
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                parts.append(" | ".join(cells))
    text = _normalize_whitespace("\n".join(parts))
    if not text:
        raise UnsupportedDocumentError("El documento está vacío.")
    return [(text, 1)]


def extract_xlsx(data: bytes) -> list[tuple[str, int]]:
    from openpyxl import load_workbook

    workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    blocks: list[tuple[str, int]] = []
    for sheet_number, sheet in enumerate(workbook.worksheets, start=1):
        rows = sheet.iter_rows(values_only=True)
        try:
            header = [str(value).strip() if value is not None else "" for value in next(rows)]
        except StopIteration:
            continue

        lines: list[str] = []
        for row in rows:
            values = [str(value).strip() if value is not None else "" for value in row]
            if not any(values):
                continue
            # Una fila = una unidad legible, con su cabecera repetida: sin esto,
            # un fragmento cortado por la mitad deja precios sin saber de qué
            # producto son.
            pairs = [f"{head}: {value}" for head, value in zip(header, values) if value]
            lines.append(" | ".join(pairs) if pairs else " | ".join(values))
        if lines:
            blocks.append((f"Hoja: {sheet.title}\n" + "\n".join(lines), sheet_number))
    workbook.close()
    if not blocks:
        raise UnsupportedDocumentError("La hoja de cálculo no tiene filas con datos.")
    return blocks


def extract_csv(data: bytes) -> list[tuple[str, int]]:
    text = data.decode("utf-8", errors="replace")
    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration:
        raise UnsupportedDocumentError("El CSV está vacío.") from None

    lines = []
    for row in reader:
        pairs = [f"{head.strip()}: {value.strip()}" for head, value in zip(header, row) if value.strip()]
        if pairs:
            lines.append(" | ".join(pairs))
    if not lines:
        raise UnsupportedDocumentError("El CSV no tiene filas con datos.")
    return [("\n".join(lines), 1)]


def extract_text(data: bytes) -> list[tuple[str, int]]:
    text = _normalize_whitespace(data.decode("utf-8", errors="replace"))
    if not text:
        raise UnsupportedDocumentError("El archivo está vacío.")
    return [(text, 1)]


EXTRACTORS = {
    "pdf": extract_pdf,
    "docx": extract_docx,
    "xlsx": extract_xlsx,
    "csv": extract_csv,
    "txt": extract_text,
    "md": extract_text,
}


def extract_document(file_name: str, data: bytes) -> list[tuple[str, int]]:
    extension = file_name.rsplit(".", 1)[-1].lower() if "." in file_name else ""
    extractor = EXTRACTORS.get(extension)
    if extractor is None:
        raise UnsupportedDocumentError(f"Formato no admitido: .{extension or 'sin extensión'}")
    return extractor(data)


_HEADING_PATTERN = re.compile(r"^(#{1,4}\s+.+|[A-ZÁÉÍÓÚÑ][^a-z\n]{4,80})$", re.MULTILINE)


def _current_heading(text: str, position: int) -> str | None:
    """Último encabezado antes de `position`, para el breadcrumb del fragmento."""
    heading = None
    for match in _HEADING_PATTERN.finditer(text, 0, max(position, 1)):
        heading = match.group(0).lstrip("#").strip()
    return heading[:300] if heading else None


def chunk_text(text: str, page: int, start_index: int = 0) -> list[Chunk]:
    """Trocea respetando párrafos, con solape para no partir una idea en dos."""
    text = _normalize_whitespace(text)
    if len(text) <= CHUNK_TARGET_CHARS:
        # Documento entero: se aplica el mínimo de documento, no el de corte.
        return [Chunk(index=start_index, content=text, heading=_current_heading(text, len(text)),
                      page_from=page, page_to=page)] if len(text) >= DOCUMENT_MIN_CHARS else []

    chunks: list[Chunk] = []
    position = 0
    index = start_index
    while position < len(text):
        end = min(position + CHUNK_TARGET_CHARS, len(text))
        if end < len(text):
            # Cortar en el límite de párrafo o frase más cercano hacia atrás.
            window = text[position:end]
            for separator in ("\n\n", "\n", ". "):
                cut = window.rfind(separator)
                if cut > CHUNK_TARGET_CHARS // 2:
                    end = position + cut + len(separator)
                    break
        content = text[position:end].strip()
        if len(content) >= CHUNK_MIN_CHARS:
            chunks.append(Chunk(index=index, content=content, heading=_current_heading(text, position),
                                page_from=page, page_to=page))
            index += 1
        if end >= len(text):
            break
        position = max(end - CHUNK_OVERLAP_CHARS, position + 1)
    return chunks


def build_chunks(file_name: str, data: bytes) -> list[Chunk]:
    blocks = extract_document(file_name, data)
    chunks: list[Chunk] = []
    seen: set[str] = set()
    for text, page in blocks:
        for chunk in chunk_text(text, page, start_index=len(chunks)):
            if chunk.content_hash in seen:
                continue
            seen.add(chunk.content_hash)
            chunk.index = len(chunks)
            chunks.append(chunk)
    return chunks


def embed_chunks(client, chunks: list[Chunk], model: str) -> list[Chunk]:
    """Embebe en lotes. Devuelve solo los fragmentos que obtuvieron vector."""
    embedded: list[Chunk] = []
    for start in range(0, len(chunks), EMBEDDING_BATCH_SIZE):
        batch = chunks[start:start + EMBEDDING_BATCH_SIZE]
        response = client.embeddings.create(
            model=model,
            input=[chunk.content[:EMBEDDING_INPUT_MAX_CHARS] for chunk in batch],
        )
        for chunk, item in zip(batch, response.data):
            chunk.embedding = list(item.embedding)
            embedded.append(chunk)
    return embedded
