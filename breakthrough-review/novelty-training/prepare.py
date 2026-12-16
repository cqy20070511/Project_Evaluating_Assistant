from sent import *
rows=[]
for line in Path('pairs.txt').read_text(encoding='utf8').splitlines():
    ix,*claims=line.split('|')
    i,a,b=map(int,ix.split())
    s=sentences(i)
    raw=json.loads(Path('../../external-data/innoeval/conference_points.jsonl').read_text(encoding='utf8').splitlines()[i])['abstract']
    source=raw[raw.index(s[a]):raw.index(s[b])+len(s[b])]
    rows.append('|'.join([str(i),source.replace('\n',' '),*claims]))
Path('test.txt').write_text('\n'.join(rows),encoding='utf8')
