from fit import *
m=load()
for split in ['train','test']:
    x=cases(Path(split+'.txt').read_text(encoding='utf8').splitlines()[0],split)
    f=np.load('features/'+x['group']+'.npz')['h']
    # Independent fresh, single-pass native logits, no reused prefix.
    for i,q in enumerate(inputs(x)):
        text='<|im_start|>user\nDoes this paper report ALL parts of the proposed contribution? Only use the passage. Answer Y for full coverage or N for missing evidence. Similar topics are insufficient.\nPaper: '+x['source']+'\nContribution: '+q+'<|im_end|>\n<|im_start|>assistant\n'
        m.reset()
        a,b=text.split('Contribution: ',1)
        m.eval(m.tokenize((a+'Contribution: ').encode(),special=True,add_bos=False)+m.tokenize(b.encode(),special=True,add_bos=False))
        logits=lc.llama_get_logits_ith(m._ctx.ctx,-1)
        native=logits[56]-logits[45]
        approx=margins(f[i],np.load('head.npy'))
        print(x['group'],i,native,approx,flush=True)
        print('difference',abs(native-approx),flush=True)

