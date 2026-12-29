"""Render supplied books in manifest order for the offline Foundry journals."""
import sys
from pathlib import Path
import fitz

def render(files, root):
    for i, file in enumerate(files):
        target = root / str(i)
        target.mkdir(parents=True, exist_ok=True)
        with fitz.open(file) as book:
            for n, page in enumerate(book, 1):
                scale = 920 / max(page.rect.width, page.rect.height)
                pixmap = page.get_pixmap(matrix=fitz.Matrix(scale, scale))
                pixmap.save(str(target / f'{n}.jpg'), jpg_quality=38)

if __name__ == '__main__':
    if len(sys.argv) != 6:
        sys.exit('Supply PDFs: Lands, Journal, Tales, Chaos, Core')
    render(sys.argv[1:], Path('Windows/witcher-expanded/pages'))
