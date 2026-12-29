"""Generate native monster knowledge fields from the five supplied PDFs."""
import json
import re
import sys
import unicodedata
from pathlib import Path
import fitz

if len(sys.argv) != 6:
    sys.exit('Supply PDFs: Lands, Journal, Tales, Chaos, Core')
books = [fitz.open(path) for path in sys.argv[1:]]
heading = re.compile(r'(Commoner Superstition|Common Opinion|Academic Knowledge|Knowledge of Wargs|Witcher Knowledge|Lore & Behavior) \((Education|Monster Lore|Witcher Training) DC:(\d+)\)')

def text(block):
    raw = unicodedata.normalize('NFKC', block[4]).replace('-\n', '')
    return ' '.join(raw.split()).replace('T e ', 'The ').replace('T ey ', 'They ')

data = {}
for actor in json.loads(Path('monsters.json').read_text(encoding='utf8')):
    entry = data[actor['name']] = {}
    for book, number in re.findall(r'book(\d)(\d{11})', actor['system']['monsterLore']):
        i, n = int(book), int(number)
        blocks = list(map(text, books[i][n - 1].get_text('blocks')))
        for j, line in enumerate(blocks):
            match = heading.match(line)
            if not match:
                continue
            title, skill, dc = match.groups()
            field = 'common' if title.startswith('Common') else 'academicKnowledge' if skill == 'Education' else 'monsterLore'
            # Text order differs across editions. The demon entries span multiple paragraphs.
            if i == 3 and field != 'common':
                paragraphs = blocks[j+1:{198:8,206:7}.get(n,j+2)]
            elif (i,n) == (2,36):
                paragraphs = [blocks[j+1]]
            elif (i,n) == (3,205):
                paragraphs = blocks[2:4]
            else:
                paragraphs = [blocks[j-1]]
            assert field not in entry and len(paragraphs[0]) > 150, (actor['name'], line)
            entry[field] = [dc, *paragraphs]
Path('lore.json').write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
