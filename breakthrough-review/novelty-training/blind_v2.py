from extract import *
from sent import sentences
root=Path('v2')
def holdout():
    rows=[]
    corpus=Path('../../external-data/innoeval/conference_points.jsonl').read_text(encoding='utf8').splitlines()
    for line in Path('holdout-v2.txt').read_text(encoding='utf8').splitlines():
        ix,a,b,c=line.split('|')
        i,j=map(int,ix.split())
        row=json.loads(corpus[i])
        src=' '.join(sentences(i)[j:j+2])
        src=' '.join(src.split())
        assert src and src in ' '.join(row['abstract'].split())
        rows.append(dict(group=row['paper_id'],split='holdout',source=src,shared=a,covered=b,missing=c))
    assert len(rows)==len(set(x['group'] for x in rows))==32
    return rows
if __name__=='__main__':
    rows=holdout()
    (root/'blind').mkdir(parents=True,exist_ok=True)
    m=load()
    lc.llama_set_embeddings(m._ctx.ctx,True)
    for x in rows:
        path=root/'blind'/(x['group']+'.npz')
        if not path.exists():
            h=encode(m,x)
            assert np.isfinite(h).all() and len(np.unique(h,axis=0))==5
            np.savez(path,h=h,data=json.dumps(x))
        assert json.loads(str(np.load(path)['data']))==x
        print(x['group'],flush=True)
