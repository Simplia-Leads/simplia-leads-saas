"""Build 2x2 contact sheets from rendered document pages for visual QA."""

from __future__ import annotations

import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def page_number(path: Path) -> int:
    match = re.search(r"(\d+)$", path.stem)
    return int(match.group(1)) if match else 0


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("Usage: build_docx_contact_sheets.py <render-dir> <output-dir>")
    source = Path(sys.argv[1]).resolve()
    output = Path(sys.argv[2]).resolve()
    output.mkdir(parents=True, exist_ok=True)
    pages = sorted(source.glob("page-*.png"), key=page_number)
    if not pages:
        raise SystemExit("No page-*.png files found")
    thumb_width = 520
    label_height = 28
    margin = 16
    gap = 16
    font = ImageFont.load_default()
    for group_index in range(0, len(pages), 4):
        group = pages[group_index:group_index + 4]
        samples = []
        for path in group:
            image = Image.open(path).convert("RGB")
            height = round(image.height * thumb_width / image.width)
            samples.append((path, image.resize((thumb_width, height), Image.Resampling.LANCZOS)))
        thumb_height = max(image.height for _, image in samples)
        canvas = Image.new("RGB", (margin * 2 + thumb_width * 2 + gap, margin * 2 + (thumb_height + label_height) * 2 + gap), "#D8D7E2")
        draw = ImageDraw.Draw(canvas)
        for index, (path, image) in enumerate(samples):
            row, column = divmod(index, 2)
            x = margin + column * (thumb_width + gap)
            y = margin + row * (thumb_height + label_height + gap)
            canvas.paste(image, (x, y))
            draw.rectangle((x, y + thumb_height, x + thumb_width, y + thumb_height + label_height), fill="#071D4F")
            draw.text((x + 8, y + thumb_height + 7), f"Página {page_number(path)}", fill="white", font=font)
        first, last = page_number(group[0]), page_number(group[-1])
        canvas.save(output / f"contact-{first:03d}-{last:03d}.png", optimize=True)
    print(f"Created {(len(pages) + 3) // 4} contact sheets for {len(pages)} pages.")


if __name__ == "__main__":
    main()

