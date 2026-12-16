import json,re,sys
from pathlib import Path
def sentences(i):
    s=json.loads(Path('../../external-data/innoeval/conference_points.jsonl').read_text(encoding='utf8').splitlines()[i])['abstract']
    return re.split(r'(?<=\.)\s+(?=[A-Z])',s)
if __name__=='__main__':
    for i in map(int,sys.argv[1:]):
        print(i,' '.join(str(j)+':'+s[:115] for j,s in enumerate(sentences(i)[:8])))
