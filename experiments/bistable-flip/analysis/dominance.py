import csv, sys, json, numpy as np, collections, math
from scipy.special import gammaln, expit
from scipy.optimize import minimize
rng=np.random.default_rng(7)
b=lambda x:str(x).lower() in('1','true','1.0')
FILES=sys.argv[1].split(','); OUT=sys.argv[2]
# ---------------------------------------------------------------- load
T=[]  # all scored trials of all sessions, in order
for si,fn in enumerate(FILES):
    X=[r for r in csv.DictReader(open(fn)) if r['event']=='flip_trial' and r['block'] not in('0','0.0')]
    X.sort(key=lambda r:(int(float(r['block'])),int(float(r['trial_in_block']))))
    for r in X:
        valid=r['response'] in('left','right'); mir=b(r['mirrored'])
        duck_side='left' if mir else 'right'
        d=dict(sess=si,blk=si*10+int(float(r['block'])),t=int(float(r['trial_in_block'])),seed=int(float(r['seed'])),type=r['stim_type'],mir=mir,valid=valid)
        if valid:
            d['c']=-1 if r['response']==duck_side else 1      # +1 = made the RABBIT upright
            d['side']=1 if r['response']=='right' else -1
            d['shown']=(-1 if r['stim_type']=='control_a' else 1) if r['stim_type']!='bistable' else d['c']
        T.append(d)
for i,d in enumerate(T): d['id']=i
BI=[d for d in T if d['type']=='bistable' and d['valid']]
by=collections.defaultdict(list)
for d in BI: by[d['seed']].append(d)
seeds=sorted(by)
n=np.array([len(by[s]) for s in seeds]); k=np.array([sum(d['c']>0 for d in by[s]) for s in seeds])
print(f'{len(T)} scored trials, {len(BI)} valid bistable trials, {len(seeds)} images, presentations per image: mean {n.mean():.1f}, range {n.min()}-{n.max()}; overall rabbit {k.sum()/n.sum():.3f}')
# ---------------------------------------------------------------- empirical-Bayes beta prior
def nll(p):
    a,bb=np.exp(p); return -np.sum(gammaln(n+1)-gammaln(k+1)-gammaln(n-k+1)+gammaln(k+a)+gammaln(n-k+bb)-gammaln(n+a+bb)+gammaln(a+bb)-gammaln(a)-gammaln(bb))
res=minimize(nll,[0.5,0.2],method='Nelder-Mead'); A,B=np.exp(res.x); rho=1/(A+B+1)
pm=A/(A+B); print(f'beta prior alpha={A:.2f} beta={B:.2f} (mean {pm:.3f}); intra-image correlation rho={rho:.3f}')
def score(kk,nn): return 2*((kk+A)/(nn+A+B))-1     # shrunk dominance in [-1 (duck) , +1 (rabbit)]
# ---------------------------------------------------------------- is there a reliable image effect? permutation test
def stat(kv): p=kv/n; pbar=kv.sum()/n.sum(); return np.sum(n*(p-pbar)**2)
choices=np.concatenate([[1 if d['c']>0 else 0 for d in by[s]] for s in seeds]); idx=np.repeat(np.arange(len(seeds)),n)
obs=stat(k.astype(float)); null=[]
for _ in range(10000):
    ch=rng.permutation(choices); null.append(stat(np.bincount(idx,weights=ch,minlength=len(seeds))))
print(f'between-image dispersion {obs:.1f} vs permutation null mean {np.mean(null):.1f} (95% {np.percentile(null,95):.1f}); permutation p = {(1+np.sum(np.array(null)>=obs))/(len(null)+1):.4f}')
# split-half (alternate presentations in chronological order)
pa=[];pb=[]
for s in seeds:
    L=sorted(by[s],key=lambda d:d['id']); a=[d['c']>0 for d in L[0::2]]; c_=[d['c']>0 for d in L[1::2]]
    if len(a)>=1 and len(c_)>=1: pa.append(np.mean(a)); pb.append(np.mean(c_))
r=np.corrcoef(pa,pb)[0,1]; print(f'split-half correlation of image dominance (odd vs even presentations, {len(pa)} images): r={r:.3f}, Spearman-Brown {2*r/(1+r):.3f}')
# predictive validity across sessions: score from the other two sessions -> choices of the held-out session
def auc(s_,y):
    s_=np.asarray(s_); y=np.asarray(y); pos=s_[y==1]; neg=s_[y==0]
    return (np.sum(pos[:,None]>neg[None,:])+0.5*np.sum(pos[:,None]==neg[None,:]))/(len(pos)*len(neg))
for held in range(len(FILES)):
    cnt=collections.defaultdict(lambda:[0,0])
    for d in BI:
        if d['sess']!=held: cnt[d['seed']][0]+=d['c']>0; cnt[d['seed']][1]+=1
    H=[d for d in BI if d['sess']==held]
    sc=[score(*cnt[d['seed']]) if d['seed'] in cnt else 0 for d in H]; y=[1 if d['c']>0 else 0 for d in H]
    # permutation null for AUC
    ob=auc(sc,y); nl=[auc(sc,rng.permutation(y)) for _ in range(2000)]
    print(f'  held-out session {held+1}: AUC of score from the other sessions = {ob:.3f} (perm p = {(1+np.sum(np.array(nl)>=ob))/2001:.4f}); rabbit share in that session {np.mean(y):.2f}')
# ---------------------------------------------------------------- the per-image table
rows=[]
for s in seeds:
    kk=sum(d['c']>0 for d in by[s]); nn=len(by[s]); p=kk/nn
    # 95% interval of the shrunk probability (beta posterior)
    from scipy.stats import beta as bd
    lo,hi=bd.ppf([0.025,0.975],kk+A,nn-kk+B)
    rows.append(dict(image_seed=s,n_presentations=nn,n_rabbit=kk,n_duck=nn-kk,p_rabbit_raw=round(p,3),p_rabbit_shrunk=round((kk+A)/(nn+A+B),3),
                     dominance_score=round(score(kk,nn),3),ci95_low=round(2*lo-1,3),ci95_high=round(2*hi-1,3),
                     label='rabbit-dominant' if score(kk,nn)>0.25 else 'duck-dominant' if score(kk,nn)<-0.25 else 'balanced'))
rows.sort(key=lambda r:-r['dominance_score'])
with open(OUT+'/image_dominance.csv','w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
print('labels:',collections.Counter(r['label'] for r in rows)); print('most rabbit:',[(r['image_seed'],r['dominance_score']) for r in rows[:5]]); print('most duck:',[(r['image_seed'],r['dominance_score']) for r in rows[-5:]])
json.dump(dict(alpha=A,beta=B),open(OUT+'/beta_prior.json','w'))
# ---------------------------------------------------------------- score-weighted history regression
def seed_score_excl(seed,excl_ids):
    kk=sum(d['c']>0 for d in by[seed] if d['id'] not in excl_ids); nn=sum(1 for d in by[seed] if d['id'] not in excl_ids); return score(kk,nn)
K=3; rows_X=[]; y=[]; info=[]
blocks=collections.defaultdict(list)
for d in T: blocks[d['blk']].append(d)
for blk,L in blocks.items():
    pos={d['t']:d for d in L}
    for d in L:
        if d['type']!='bistable' or not d['valid']: continue
        prevs=[pos.get(d['t']-j) for j in range(1,K+1)]
        if any(p is None or not p['valid'] for p in prevs): continue
        dcur=seed_score_excl(d['seed'],{d['id']})
        rs=1 if d['mir'] else -1                           # +1 if the rabbit is the RIGHT turn on this trial
        xbtn=prevs[0]['side']*rs                           # +1 if repeating the previous button would give rabbit
        cl=[p['c'] for p in prevs]
        dl=[(seed_score_excl(p['seed'],{p['id'],d['id']}) if p['type']=='bistable' else p['shown']) for p in prevs]
        rows_X.append(dict(sess=d['sess'],dcur=dcur,xbtn=xbtn,c=cl,dd=dl,prev_type=prevs[0]['type'],blk=blk)); y.append(1 if d['c']>0 else 0)
y=np.array(y,float); N=len(y); print(f'\nregression rows: {N} bistable trials with {K} valid preceding trials')
def design(parts):
    cols=[np.ones(N),np.array([r['sess']==1 for r in rows_X],float),np.array([r['sess']==2 for r in rows_X],float),np.array([r['dcur'] for r in rows_X]),np.array([r['xbtn'] for r in rows_X],float)]
    names=['intercept','session2','session3','image dominance (current image, leave-one-out)','prev button repeats (rabbit-aligned)']
    if 'c' in parts:
        for j in range(K): cols.append(np.array([r['c'][j] for r in rows_X],float)); names.append(f'percept chosen  t-{j+1}')
    if 'd' in parts:
        for j in range(K): cols.append(np.array([r['dd'][j] for r in rows_X],float)); names.append(f'dominance score of image t-{j+1}')
    return np.column_stack(cols),names
def fit(X,y,it=60):
    w=np.zeros(X.shape[1])
    for _ in range(it):
        p=expit(X@w); W=p*(1-p)+1e-9; w=w+np.linalg.solve(X.T@(X*W[:,None])+1e-6*np.eye(len(w)),X.T@(y-p))
    p=np.clip(expit(X@w),1e-9,1-1e-9); cov=np.linalg.inv(X.T@(X*(p*(1-p))[:,None])+1e-6*np.eye(len(w)))
    return w,np.sqrt(np.diag(cov)),float(np.sum(y*np.log(p)+(1-y)*np.log(1-p)))
from scipy.stats import chi2
M={}
for name,parts in [('M0 base',''),('M1 +percept history','c'),('M2 +dominance-weighted history','d'),('M3 +both','cd')]:
    X,names=design(parts); M[name]=(fit(X,y),names,X.shape[1])
def lr(a,bm): 
    d=2*(M[bm][0][2]-M[a][0][2]); df=M[bm][2]-M[a][2]; return d,df,1-chi2.cdf(d,df)
print('likelihood-ratio tests (logistic regression of the current bistable choice, rabbit=1):')
for a,bm,txt in [('M0 base','M1 +percept history','percept history (last 3 choices) vs base'),('M0 base','M2 +dominance-weighted history','dominance-weighted history (last 3 images) vs base'),('M1 +percept history','M3 +both','dominance history adds to percept history'),('M2 +dominance-weighted history','M3 +both','percept history adds to dominance history')]:
    d,df,p=lr(a,bm); print(f'  {txt:55s} chi2({df})={d:6.2f}  p={p:.3f}')
(w,se,ll),names,_=M['M3 +both']
print('\nM3 coefficients (log-odds of choosing rabbit):'); print(' term                                            beta     SE      z      p')
for nm,bb,s in zip(names,w,se):
    z=bb/s; p=2*(1-0.5*(1+math.erf(abs(z)/math.sqrt(2)))); print(f' {nm:46s} {bb:+.3f}  {s:.3f}  {z:+.2f}  {p:.3f}')
# does the previous image's dominance WEIGHT the repeat effect? (lag 1, previous bistable)
pairs=[(r['c'][0],abs(r['dd'][0]),r['dd'][0],yy,r['blk']) for r,yy in zip(rows_X,y) if r['prev_type']=='bistable']
cp=np.array([p[0] for p in pairs]); ab=np.array([p[1] for p in pairs]); yy=np.array([p[3] for p in pairs]); bk=np.array([p[4] for p in pairs])
med=np.median(ab); strong=ab>=med
def delta(m,yv=yy): 
    x=cp[m]>0; 
    return yv[m][x].mean()-yv[m][~x].mean() if x.sum()>2 and (~x).sum()>2 else np.nan
ds,dw=delta(strong),delta(~strong); obs=ds-dw; nl=[]
for _ in range(5000):
    yp=yy.copy()
    for u in set(bk): m=bk==u; yp[m]=rng.permutation(yp[m])
    nl.append(delta(strong,yp)-delta(~strong,yp))
nl=np.array(nl); nl=nl[~np.isnan(nl)]
print(f'\nLag-1 repeat effect P(rabbit|prev rabbit)-P(rabbit|prev duck), previous trial a bistable image (n={len(pairs)}):')
print(f'  previous image STRONGLY dominant (|score| >= {med:.2f}, n={strong.sum()}): {ds:+.3f}')
print(f'  previous image weakly dominant / ambiguous (n={(~strong).sum()}):            {dw:+.3f}')
print(f'  difference strong - weak = {obs:+.3f}; permutation p = {(1+np.sum(np.abs(nl)>=abs(obs)))/(len(nl)+1):.3f}')
# previous percept WITH vs AGAINST the previous image's usual dominance
al=np.array([np.sign(p[2])==np.sign(p[0]) for p in pairs]); 
dal,dag=delta(al),delta(~al); obs2=dal-dag; nl2=[]
for _ in range(5000):
    yp=yy.copy()
    for u in set(bk): m=bk==u; yp[m]=rng.permutation(yp[m])
    nl2.append(delta(al,yp)-delta(~al,yp))
nl2=np.array(nl2); nl2=nl2[~np.isnan(nl2)]
print(f'\nLag-1 repeat effect by whether the previous percept agreed with that image\'s usual dominance:')
print(f'  agreed (the usual percept, n={al.sum()}): {dal:+.3f}')
print(f'  went against it (unusual percept, n={(~al).sum()}): {dag:+.3f}')
print(f'  difference agreed - against = {obs2:+.3f}; permutation p = {(1+np.sum(np.abs(nl2)>=abs(obs2)))/(len(nl2)+1):.3f}')
