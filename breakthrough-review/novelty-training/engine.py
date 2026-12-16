from pathlib import Path
import sys,os,time,json
os.chdir(Path(__file__).resolve().parent)
sys.path.insert(0,'.deps')
import llama_cpp as lc
import numpy as np
digest='85e4a5b7b8ef0e48af0e8658f5aaab9c2324c76c1641493f4d1e25fce54b18b9'
def load():
    return lc.Llama(model_path=str(Path.home()/'.ollama/models/blobs'/('sha256-'+digest)),n_ctx=1024,n_batch=512,n_threads=6,n_threads_batch=8,verbose=False, pooling_type=lc.LLAMA_POOLING_TYPE_NONE)
if __name__=='__main__':
    m=load()
    print(m.n_embd(),m.n_vocab(),flush=True)
    for emb in [False, True]:
        lc.llama_set_embeddings(m._ctx.ctx,emb)
        m.reset()
        t=time.time()
        m.eval(m.tokenize(b'what is this text about? '*15))
        print(time.time()-t, m.scores[m.n_tokens-1,:5],bool(lc.llama_get_embeddings_ith(m._ctx.ctx,-1)),flush=True)
