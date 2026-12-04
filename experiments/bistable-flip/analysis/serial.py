import csv, sys, numpy as np, collections
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
rng=np.random.default_rng(0)
R=[r for r in csv.DictReader(open(sys.argv[1])) if r['event']=='flip_trial' and r['block'] not in('0','0.0')]
for r in R: r['t']=int(float(r['trial_in_block'])); r['blk']=int(float(r['block']))
valid=lambda r: r['response'] in('left','right')
b=lambda x:str(x).lower() in('1','true','1.0')
def rabbit_turn(r):  # +1 if the turn chosen makes the RABBIT upright, -1 duck
    duck_side='left' if b(r['mirrored']) else 'right'
    return -1 if r['response']==duck_side else 1
blocks=collections.defaultdict(dict)
for r in R:
    if valid(r):
        r['c']=rabbit_turn(r); r['side']=1 if r['response']=='right' else -1
        r['seen']=(-1 if r['stim_type']=='control_a' else 1) if r['stim_type']!='bistable' else r['c']  # control: what was shown; bistable: what was perceived
    blocks[r['blk']][r['t']]=r
LAGS=range(1,9)
def pairs(k, tgt, src):
    out=[]
    for B in blocks.values():
        for t,r in B.items():
            s=B.get(t-k)
            if s is not None and valid(r) and valid(s) and tgt(r) and src(s): out.append((r,s))
    return out
def delta(P, ykey, xkey):
    y=np.array([1 if p[0][ykey]>0 else 0 for p in P]); x=np.array([p[1][xkey]>0 for p in P])
    if x.sum()<3 or (~x).sum()<3: return np.nan, len(P)
    return y[x].mean()-y[~x].mean(), len(P)
def perm_null(k,tgt,src,ykey,xkey,n=2000):
    P=pairs(k,tgt,src); ys=np.array([p[0][ykey]>0 for p in P]); xs=np.array([p[1][xkey]>0 for p in P])
    # permute target values among pairs within the same block
    bl=np.array([p[0]['blk'] for p in P]); res=[]
    for _ in range(n):
        yp=ys.copy()
        for u in set(bl): m=bl==u; yp[m]=rng.permutation(yp[m])
        if xs.sum()<3 or (~xs).sum()<3: res.append(np.nan); continue
        res.append(yp[xs].mean()-yp[~xs].mean())
    return np.array(res)
isbi=lambda r:r['stim_type']=='bistable'; isctl=lambda r:r['stim_type']!='bistable'; anyt=lambda r:True
analyses=[
 ('A. Bistable choice now  <-  control seen k trials ago (duck/rabbit shown)', isbi, isctl, 'c','seen'),
 ('B. Bistable choice now  <-  bistable choice k trials ago', isbi, isbi, 'c','c'),
 ('C. Bistable choice now  <-  anything seen/chosen k trials ago', isbi, anyt, 'c','seen'),
 ('D. Button side now  <-  button side k trials ago (all trials)', anyt, anyt, 'side','side'),
]
fig,ax=plt.subplots(1,4,figsize=(19,4.2),sharey=True); table={}
for a,(name,tg,sr,yk,xk) in zip(ax,analyses):
    ds=[];ns=[];lo=[];hi=[];ps=[]
    for k in LAGS:
        P=pairs(k,tg,sr); d,n=delta(P,yk,xk); nul=perm_null(k,tg,sr,yk,xk); nul=nul[~np.isnan(nul)]
        p=(np.sum(np.abs(nul)>=abs(d))+1)/(len(nul)+1) if len(nul) and not np.isnan(d) else np.nan
        ds.append(d);ns.append(n);ps.append(p); lo.append(np.percentile(nul,2.5) if len(nul) else np.nan); hi.append(np.percentile(nul,97.5) if len(nul) else np.nan)
    table[name]=(ds,ns,ps)
    a.fill_between(list(LAGS),lo,hi,color='#d1d5db',alpha=.8,label='95% permutation null')
    cols=['#dc2626' if (p<.05) else '#2563eb' for p in ps]
    a.bar(list(LAGS),ds,color=cols,width=.6); a.axhline(0,color='k',lw=.8)
    for k,(d,n,p) in enumerate(zip(ds,ns,ps),1): a.text(k,(0.02 if d>=0 else -0.02),f'n={n}',ha='center',va='bottom' if d>=0 else 'top',fontsize=7,color='#374151')
    a.set_title(name,fontsize=9); a.set_xlabel('lag k (trials back)')
ax[0].set_ylabel('P(rabbit | source=rabbit) - P(rabbit | source=duck)\n[buttons: P(right|right)-P(right|left)]'); ax[0].legend(fontsize=7,loc='lower right')
plt.tight_layout(); plt.savefig('serial_dependence.png',dpi=110)
for name,(ds,ns,ps) in table.items():
    print('\n'+name); print(' lag  delta     n    p(perm)')
    for k,d,n,p in zip(LAGS,ds,ns,ps): print(f'  {k}  {d:+.3f}  {n:4d}   {p:.3f}{"  *" if p<.05 else ""}')

# ---- D with a design-aware null: memoryless participant (bistable percept ~ Bernoulli(p_obs), controls correct) on the REAL stimulus sequence
bi_all=[r for B in blocks.values() for r in B.values() if valid(r) and isbi(r)]; p_obs=np.mean([r['c']>0 for r in bi_all])
def sim_side_delta(k):
    num=[]
    ys=[];xs=[]
    for B in blocks.values():
        sd={}
        for t,r in B.items():
            if not valid(r): continue
            if isbi(r): c=1 if rng.random()<p_obs else -1
            else: c=(-1 if r['stim_type']=='control_a' else 1)
            duck_side='left' if b(r['mirrored']) else 'right'
            sd[t]= (1 if duck_side=='right' else -1)*(-c) if False else ( (1 if duck_side=='right' else -1) if c==-1 else -(1 if duck_side=='right' else -1) )
        for t,v in sd.items():
            if t-k in sd: ys.append(v>0); xs.append(sd[t-k]>0)
    ys=np.array(ys);xs=np.array(xs); return ys[xs].mean()-ys[~xs].mean()
print('\nD (design-aware). memoryless-participant null (p_rabbit=%.2f) for side delta, 1000 sims'%p_obs)
print(' lag  observed  null mean [2.5%%, 97.5%%]   p')
dobs=table[analyses[3][0]][0]; dn=[];dp=[];dl=[];dh=[]
for k in LAGS:
    sims=np.array([sim_side_delta(k) for _ in range(1000)]); o=dobs[k-1]
    p=(np.sum(np.abs(sims-sims.mean())>=abs(o-sims.mean()))+1)/(len(sims)+1)
    print(f'  {k}  {o:+.3f}   {sims.mean():+.3f} [{np.percentile(sims,2.5):+.3f}, {np.percentile(sims,97.5):+.3f}]   {p:.3f}{"  *" if p<.05 else ""}')
    dn.append(sims.mean());dl.append(np.percentile(sims,2.5));dh.append(np.percentile(sims,97.5));dp.append(p)
a=ax[3]; a.clear(); a.fill_between(list(LAGS),dl,dh,color='#d1d5db',alpha=.8,label='95% null: memoryless participant\non the real stimulus order')
a.bar(list(LAGS),dobs,color=['#dc2626' if p<.05 else '#2563eb' for p in dp],width=.6); a.axhline(0,color='k',lw=.8)
a.set_title('D. Button side now <- side k trials ago (design-aware null)',fontsize=9); a.set_xlabel('lag k (trials back)'); a.legend(fontsize=7,loc='lower right')
plt.savefig('serial_dependence.png',dpi=110)

# multi-lag logistic regression on bistable trials
def logit(X,y,it=50):
    X=np.c_[np.ones(len(X)),X]; w=np.zeros(X.shape[1])
    for _ in range(it):
        p=1/(1+np.exp(-X@w)); W=p*(1-p)+1e-9; H=X.T@(X*W[:,None])+1e-6*np.eye(len(w)); w=w+np.linalg.solve(H,X.T@(y-p))
    cov=np.linalg.inv(X.T@(X*(p*(1-p))[:,None])+1e-6*np.eye(len(w))); return w,np.sqrt(np.diag(cov))
K=5; X=[];y=[]
for B in blocks.values():
    for t,r in B.items():
        if isbi(r) and valid(r) and all(((t-k) in B and valid(B[t-k])) for k in range(1,K+1)):
            X.append([B[t-k]['seen'] for k in range(1,K+1)]); y.append(1 if r['c']>0 else 0)
X=np.array(X,float);y=np.array(y,float); w,se=logit(X,y)
from math import erf,sqrt
print(f'\nLogistic regression, bistable trials with {K} preceding valid trials (n={len(y)}): rabbit ~ seen(t-1..t-{K})')
print(' term         beta    SE     z      p'); 
for i,(bb,s) in enumerate(zip(w,se)):
    z=bb/s; p=2*(1-0.5*(1+erf(abs(z)/sqrt(2)))); print(f' {"intercept" if i==0 else "seen[t-%d]"%i:10s} {bb:+.3f} {s:.3f} {z:+.2f}  {p:.3f}')
