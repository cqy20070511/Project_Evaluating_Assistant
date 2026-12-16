from engine import *
import hashlib
def cases(line,split):
    key,src,a,b,c=line.strip().split('|')
    if key.isdigit():
        row=json.loads(Path('../../external-data/innoeval/conference_points.jsonl').read_text(encoding='utf8').splitlines()[int(key)])
        assert src in row['abstract'].replace('\n',' '),key
        key=row['paper_id']
    return dict(group=key,split=split,source=src,shared=a,covered=b,missing=c)
def inputs(x):
    a,b,c=[x[k] for k in ('shared','covered','missing')]
    return [a+' AND '+b,a+' AND '+c,a,b,c]
def encode(m,x):
    prefix='<|im_start|>user\nDoes this paper report ALL parts of the proposed contribution? Only use the passage. Answer Y for full coverage or N for missing evidence. Similar topics are insufficient.\nPaper: '+x['source']+'\nContribution: '
    tok=lambda s:m.tokenize(s.encode(),special=True,add_bos=False)
    p=tok(prefix)
    m.reset()
    m.eval(p)
    out=[]
    for q in inputs(x):
        m.n_tokens=len(p)
        m.eval(tok(q+'<|im_end|>\n<|im_start|>assistant\n'))
        out.append(np.ctypeslib.as_array(lc.llama_get_embeddings_ith(m._ctx.ctx,-1),(2560,)).copy())
    return np.stack(out)
if __name__=='__main__':
    lc.llama_log_set(lc.llama_log_callback(lambda *args:None),None) if False else None
    m=load()
    lc.llama_set_embeddings(m._ctx.ctx,True)
    Path('features').mkdir(exist_ok=True)
    for split in sys.argv[1:]:
        for line in Path(split+'.txt').read_text(encoding='utf8').splitlines():
            x=cases(line,split)
            path=Path('features')/(x['group']+'.npz')
            if path.exists():
                assert json.loads(str(np.load(path)['data']))==x
                continue
            h=encode(m,x)
            assert np.isfinite(h).all() and len(np.unique(h,axis=0))==5
            np.savez(path,h=h,data=json.dumps(x))
            print(x['group'],flush=True)

