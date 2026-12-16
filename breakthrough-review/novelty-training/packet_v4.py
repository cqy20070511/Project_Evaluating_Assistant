"""Use independent evidence verification per source before aggregating a packet."""
from audit_v4 import *
if __name__=='__main__':
    packet=json.loads(sys.stdin.buffer.read().decode('utf8'))
    v=Verifier()
    w=weights()
    m=None
    def confirm(context,parts,focus):
        global m
        if m is None:
            m=load()
            lc.llama_set_embeddings(m._ctx.ctx,True)
        return confirm_with(m,w,context,parts,focus)
    out=[]
    for s in packet['sources']:
        prior=dict(conflict=False,decision=s['covered'])
        result=verify_agreement(prior,s['context'],packet['parts'],v,confirm)
        out.append(dict(id=s['id'],**result))
    print(json.dumps(out,ensure_ascii=True))
