"""Evidence extraction and paired interventions. No prior or label enters this module."""
from pathlib import Path
from functools import lru_cache
import re, sys, unicodedata
from qualifier_v4 import Verifier

ROOT=Path(__file__).resolve().parent
TAGGER=ROOT/'.deps/v5pos/data/taggers/averaged_perceptron_tagger_eng'
sys.path.insert(0,str(ROOT/'.deps/v5pos'))
from nltk.tag.perceptron import PerceptronTagger
from nltk.stem.snowball import EnglishStemmer
stemmer=EnglishStemmer()
tagger=PerceptronTagger(loc=str(TAGGER))

NUM={s:str(i) for i,s in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}
CANON={**NUM,'single':'1','double':'2','dual':'2','pair':'2','percentage':'percent',
       'seconds':'second','secs':'second','sec':'second','ms':'millisecond',
       'hz':'hertz','hr':'hour','gpu':'gpu','gpus':'gpu','kb':'kilobyte'}
SKIP=set('a an the as to of by or in on from is and that at for with through into which their they its it per this these are using use used via where our authors'.split())
TOK=re.compile(r"\d+(?:\.\d+)?(?:[kKmM](?![A-Za-z]))?%?|[A-Za-z0-9]+(?:[-‐‑–][A-Za-z0-9]+)*")
OPERATORS=set('only each all exactly solely simultaneous simultaneously independently every exclusively entirely equal identical same fixed strict strictly across both joint jointly guaranteed always fully exclusively alone never separately directly exclusively online offline real-time deterministic automatic automatically first'.split())
UNITS=set('percent seconds minutes hours days hz ms kb gb mb fps epochs steps shots'.split())

@lru_cache(maxsize=20000)
def normalize(word):
    if word in CANON:return CANON[word]
    return stemmer.stem(word) if len(word)>3 else word

@lru_cache(maxsize=5000)
def keys(text):
    s=unicodedata.normalize('NFKC',text).lower().replace(r'\%','%')
    s=re.sub(r'(?<=\d),(?=\d{3}\b)','',s)
    s=re.sub(r'(?<=\d)\s*%',' percent ',s)
    s=re.sub(r'\b(\d{1,10}(?:\.\d+)?)([km])\b',lambda m:str(int(float(m[1])*(1000 if m[2]=='k' else 1000000))),s)
    s=re.sub(r'\b([a-z]+)\s+(thousand|million)\b',lambda m:str(int(NUM[m[1]])*(1000 if m[2]=='thousand' else 1000000)) if m[1] in NUM else m[0],s)
    return frozenset(normalize(w) for w in re.findall(r"\d+(?:\.\d+)?|[a-z]+",s) if w not in SKIP)

def probes(part):
    """Enumerate spans from the claim alone. Never diff the gold positive and negative."""
    ms=list(TOK.finditer(part))
    words=[m.group() for m in ms]
    tags=[tag for _,tag in tagger.tag(['The','authors']+words)][2:]
    lower=[w.lower() for w in words]
    spans={}
    def add(i,end,kind):
        if i<0 or end>len(ms) or i>=end:return
        start,stop=ms[i].start(),ms[end-1].end()
        term=part[start:stop]
        relaxed=' '.join((part[:start]+' '+part[stop:]).split())
        relaxed=re.sub(r'\s+([,.;])',r'\1',relaxed).strip(' ,;')
        raw=relaxed
        # A single mechanical article repair, only at the deletion boundary.
        left,tail=part[:start].rstrip(),part[stop:].lstrip()
        if re.search(r'\ban$',left) and re.match('[bcdfgjklmnpqrstvwxyz]',tail):
            relaxed=left[:-1]+' '+tail
        elif re.search(r'\ba$',left) and re.match('[aeio]',tail):
            relaxed=left+'n '+tail
        if len(keys(relaxed))<2 or not keys(term) or relaxed==part:return
        if re.search(r'\b(with|in|and|using|at|on|of|from|to|the|an?)$',relaxed,re.I):return
        if (start,stop) not in spans:
            spans[start,stop]=dict(term=term,relaxed=relaxed,kind=kind,span=[start,stop],rawDeletion=raw)
    n=len(ms)
    for i,w in enumerate(lower):
        if w in SKIP and w not in ('with','at','on','in','through','from','using','via'):continue
        if w in ('with','without','under','at','on','in','during','across','through','from','using','via','after','before','within','over','while','against','for') and i>=2:
            end=i+1
            while end<n and lower[end] not in {'and','but','while','after','before','from','using','with','during'} and ',' not in part[ms[end-1].end():ms[end].start()]:end+=1
            if 1<end-i<=9:add(i,end,'scope')
            continue
        if w in NUM or re.match(r'^\d',w) or tags[i]=='CD':
            start=i
            if lower[max(0,i-2):i] in (['at','least'],['at','most'],['more','than'],['less','than'],['up','to']):start=i-2
            elif i and lower[i-1] in ('exactly','only','every','approximately','over','about'):start-=1
            end=i+1
            if end<n and lower[end] in UNITS:end+=1
            if start and lower[start-1] in ('at','by','within','for') and (end==n or end>i+1):start-=1
            add(start,end,'quantity')
            continue
        if i==0 and w not in OPERATORS and not w.endswith('ly'):continue
        if w in OPERATORS or '-' in w or tags[i].startswith(('JJ','RB')) or (tags[i] in ('VBD','VBN') and i+1<n and tags[i+1].startswith(('N','J'))):
            if w not in ('not','also','more','less','than','least','most'):
                add(i,i+1,'modifier')
                if i and tags[i-1]=='RB' and lower[i-1].endswith('ly'):add(i-1,i+1,'modifier')
    return sorted(spans.values(),key=lambda p:p['span'])

def windows(context):
    ss=[m for m in re.finditer(r'.+?(?:[.?!](?=\s+[A-Z0-9])|$)',context,re.S)]
    for i,s in enumerate(ss):
        for end in ss[i:i+2]:
            lo,hi=s.start(),end.end()
            while lo<hi and context[lo].isspace():lo+=1
            if hi>lo:yield lo,hi

def score_window(net,ctx,bounds,part):
    lo,hi=bounds
    try:return net.entail(ctx[lo:hi],part)
    except ValueError as e:
        if 'context' not in str(e):raise
        return None

def evidence(net,ctx,part):
    ctx=' '.join(ctx.split())
    if not ctx or not re.search('[A-Za-z]',part) or len(re.findall('[A-Za-z]',ctx))<len(ctx)*.25:
        raise ValueError('独立核验需要英文条件和英文摘要。')
    target=keys(part)
    vocab=keys(ctx)
    spans=probes(part)
    opts=list(windows(ctx))
    def rank(bounds):
        lo,hi=bounds
        t=keys(ctx[lo:hi])
        return len(t&target)-.002*len(t)
    opts.sort(key=rank,reverse=True)
    candidates=[]
    best=rank(opts[0])
    for bounds in opts[:3]:
        if candidates and rank(bounds)<best-1.15:continue
        s=score_window(net,ctx,bounds,part)
        if s is not None:candidates.append((s,bounds))
    if not candidates:raise ValueError('摘要候选引文超过独立核验模型的输入限制。')
    score,(lo,hi)=max(candidates,key=lambda t:t[0])
    quote=ctx[lo:hi]
    tests=[]
    for probe in spans:
        kw=keys(probe['term'])
        absent=sorted(kw-vocab)
        # Keep premise constant. Re-selecting a window after deletion would confound the change.
        after=score_window(net,ctx,(lo,hi),probe['relaxed'])
        if after is None:raise ValueError('删词后的主张超过模型输入限制。')
        same=kw<=keys(quote)
        compound=re.split(r'[-‐‑–]',probe['term'].lower())
        if len(compound)>1 and probe['kind']=='modifier':
            same=same and bool(re.search(r'\b'+r'[\s‐‑–-]*'.join(map(re.escape,compound))+r'\b',quote,re.I))
        fraction=len(absent)/len(kw)
        numeric=any(w[0].isdigit() for w in absent)
        tests.append(dict(**probe,absent=absent,missingFraction=fraction,numeric=numeric,
                          before=score,after=after,gain=after-score,anchored=same,quote=quote if same else ''))
    return dict(requirement=part,quote=quote,start=lo,end=hi,score=score,
                match=len(target&keys(quote))/max(1,len(target)),
                unseen=sorted(target-vocab),tests=tests)
