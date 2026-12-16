from fit import *
def extra():
    rows,_=dataset('train')
    lines=Path('extra-v2.txt').read_text().splitlines()
    assert len(rows)==len(lines)
    for r,c in zip(rows,lines):
        r['missing']=c
    return rows
if __name__=='__main__':
    import extract
    m=load()
    lc.llama_set_embeddings(m._ctx.ctx,True)
    (Path('v2')/'extra').mkdir(exist_ok=True)
    original=extract.inputs
    extract.inputs=lambda r:[original(r)[1],original(r)[4]]
    for r in extra():
        path=Path('v2/extra')/(r['group']+'.npz')
        if not path.exists():
            np.savez(path,h=encode(m,r),data=json.dumps(r))
        assert json.loads(str(np.load(path)['data']))==r
        print(r['group'],flush=True)
