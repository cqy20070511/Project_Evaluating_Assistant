from engine import *
import gguf
m=load()
g=gguf.GGUFReader(str(Path.home()/'.ollama/models/blobs'/('sha256-'+digest)))
t=next(t for t in g.tensors if t.name=='token_embd.weight')
ids=[m.tokenize(z,add_bos=False)[0] for z in [b'Y',b'N']]
w=gguf.dequantize(t.data[ids],t.tensor_type)
np.save('head.npy',w)
tokens=m.tokenize(b'<|im_start|>user\nAnswer Y or N. Is London in England?<|im_end|>\n<|im_start|>assistant\n',special=True,add_bos=False)
m.eval(tokens)
l=lc.llama_get_logits_ith(m._ctx.ctx,-1)
print(ids,[l[i] for i in ids],flush=True)
lc.llama_set_embeddings(m._ctx.ctx,True)
m.reset()
m.eval(tokens)
h=np.ctypeslib.as_array(lc.llama_get_embeddings_ith(m._ctx.ctx,-1),(2560,)).copy()
print(w@h,np.linalg.norm(h))
