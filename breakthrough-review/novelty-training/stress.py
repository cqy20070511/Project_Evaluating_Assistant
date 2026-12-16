from fit import *
rows,_=dataset('test')
lines=Path('stress.txt').read_text().splitlines()
assert len(lines)==len(rows)
m=load()
lc.llama_set_embeddings(m._ctx.ctx,True)
for x,line in zip(rows,lines):
    x['covered'],x['missing']=line.split('|')
    path=Path('features')/('stress-'+x['group']+'.npz')
    if path.exists():
        assert json.loads(str(np.load(path)['data']))==x
        continue
    h=encode(m,x)
    np.savez(path,h=h,data=json.dumps(x))
    print(x['group'],flush=True)
