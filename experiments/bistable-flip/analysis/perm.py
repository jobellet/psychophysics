import csv, sys, numpy as np, collections
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
rng=np.random.default_rng(1)
NP=int(sys.argv[2]) if len(sys.argv)>2 else 10000
R=[]
for si,fn in enumerate(sys.argv[1].split(',')):
    for r in csv.DictReader(open(fn)):
        if r['event']=='flip_trial' and r['block'] not in('0','0.0'): r['sess']=si; R.append(r)
b=lambda x:str(x).lower() in('1','true','1.0')
LAGS=list(range(1,9)); K=len(LAGS)
blocks={}
for r in R:
    r['blk']=r['sess']*10+int(float(r['block'])); r['t']=int(float(r['trial_in_block']))
for blk in sorted(set(r['blk'] for r in R)):
    X=[r for r in R if r['blk']==blk]; T=max(r['t'] for r in X)
    typ=np.full(T+1,2); c=np.full(T+1,np.nan); side=np.full(T+1,np.nan); mir=np.zeros(T+1,bool); ctlid=np.full(T+1,np.nan)
    for r in X:
        t=r['t']
        if r['response'] not in('left','right'): continue
        duck_side='left' if b(r['mirrored']) else 'right'
        typ[t]=0 if r['stim_type']=='bistable' else 1
        c[t]=-1 if r['response']==duck_side else 1
        side[t]=1 if r['response']=='right' else -1
        mir[t]=b(r['mirrored'])
        if r['stim_type']!='bistable': ctlid[t]=-1 if r['stim_type']=='control_a' else 1
    blocks[blk]=dict(typ=typ,c=c,side=side,mir=mir,ctlid=ctlid)
def seen(B): return np.where(B['typ']==1,B['ctlid'],B['c'])
def deltas(Bs, which):
    out=np.full(K,np.nan); ns=np.zeros(K,int)
    for i,k in enumerate(LAGS):
        ys=[];xs=[]
        for B in Bs.values():
            s=seen(B); tg=B['typ'][k:]; sr=B['typ'][:-k]
            if which=='A': m=(tg==0)&(sr==1)
            elif which=='B': m=(tg==0)&(sr==0)
            else: m=(tg==0)&(sr!=2)
            ys.append((B['c'][k:][m]>0)); xs.append((s[:-k][m]>0))
        y=np.concatenate(ys); x=np.concatenate(xs); ns[i]=len(y)
        if x.sum()>=3 and (~x).sum()>=3: out[i]=y[x].mean()-y[~x].mean()
    return out,ns
def permute(Bs):
    P={}
    for u,B in Bs.items():
        B2={k:v.copy() for k,v in B.items()}; idx=np.where(B2['typ']==0)[0]; B2['c'][idx]=rng.permutation(B2['c'][idx]); P[u]=B2
    return P
def logit_ll(X,y,it=30):
    X=np.c_[np.ones(len(X)),X]; w=np.zeros(X.shape[1])
    for _ in range(it):
        p=1/(1+np.exp(-X@w)); W=p*(1-p)+1e-9; w=w+np.linalg.solve(X.T@(X*W[:,None])+1e-6*np.eye(len(w)),X.T@(y-p))
    p=np.clip(1/(1+np.exp(-X@w)),1e-9,1-1e-9); return np.sum(y*np.log(p)+(1-y)*np.log(1-p))
def LR(Bs,Kr=5):
    X=[];y=[]
    for B in Bs.values():
        s=seen(B)
        for t in np.where(B['typ']==0)[0]:
            if t>Kr and not np.isnan(s[t-Kr:t]).any(): X.append(s[t-Kr:t][::-1]); y.append(B['c'][t]>0)
    X=np.array(X,float); y=np.array(y,float); p0=y.mean()
    ll0=np.sum(y*np.log(p0)+(1-y)*np.log(1-p0)); return 2*(logit_ll(X,y)-ll0), len(y)
res={}
for which,name in [('A','A  bistable choice <- CONTROL picture k trials back'),('B','B  bistable choice <- BISTABLE choice k trials back'),('C','C  bistable choice <- ANY trial k back')]:
    obs,ns=deltas(blocks,which)
    null=np.array([deltas(permute(blocks),which)[0] for _ in range(NP)])
    mu=np.nanmean(null,0); sd=np.nanstd(null,0)
    p_lag=(1+np.sum(np.abs(null-mu)>=np.abs(obs-mu),0))/(NP+1)
    mx=np.nanmax(np.abs(null-mu)/sd,1); p_fwe=np.array([(1+np.sum(mx>=abs(o-m)/s))/(NP+1) for o,m,s in zip(obs,mu,sd)])
    om=np.nansum(((null-mu)/sd)**2,1); om_obs=np.nansum(((obs-mu)/sd)**2); p_om=(1+np.sum(om>=om_obs))/(NP+1)
    thr=np.percentile(np.abs(null-mu)/sd,95) if False else np.percentile(mx,95)
    res[which]=(name,obs,ns,p_lag,p_fwe,p_om,mu,sd,thr)
    print('\n'+name); print(' lag  delta    n   p(uncorr)  p(FWE, max over 8 lags)')
    for k,(o,n,p,pf) in enumerate(zip(obs,ns,p_lag,p_fwe),1): print(f'  {k}  {o:+.3f} {n:4d}   {p:.4f}    {pf:.4f}{"  *" if pf<.05 else ""}')
    print(f' omnibus (sum of squared standardised deltas over 8 lags): p = {p_om:.4f}')
# logistic LR omnibus
obs_lr,n_lr=LR(blocks); nl=min(NP,3000); null_lr=np.array([LR(permute(blocks))[0] for _ in range(nl)])
p_lr=(1+np.sum(null_lr>=obs_lr))/(nl+1); print(f'\nLikelihood-ratio test, 5 preceding trials jointly predict bistable choice (n={n_lr}): LR={obs_lr:.2f}, permutation p = {p_lr:.4f} ({nl} perms; chi2(5) would give {1-__import__("scipy.stats",fromlist=["chi2"]).chi2.cdf(obs_lr,5):.3f})')
# D: design-aware simulation, all lags jointly
p_obs=np.nanmean(np.concatenate([B['c'][B['typ']==0] for B in blocks.values()])>0)
def sidedelta(sd_by_block):
    out=np.full(K,np.nan)
    for i,k in enumerate(LAGS):
        ys=[];xs=[]
        for s in sd_by_block:
            a=s[k:];z=s[:-k];m=~np.isnan(a)&~np.isnan(z); ys.append(a[m]>0); xs.append(z[m]>0)
        y=np.concatenate(ys);x=np.concatenate(xs); out[i]=y[x].mean()-y[~x].mean()
    return out
def sides(Bs,sim):
    L=[]
    for B in Bs.values():
        if not sim: L.append(B['side']); continue
        c=np.where(B['typ']==0,np.where(rng.random(len(B['c']))<p_obs,1,-1),B['ctlid'])
        duck_right=~B['mir']  # un-mirrored: duck = right turn
        s=np.where(c==-1,np.where(duck_right,1,-1),np.where(duck_right,-1,1)).astype(float); s[B['typ']==2]=np.nan; L.append(s)
    return L
obsD=sidedelta(sides(blocks,False)); nsim=min(NP,5000); nullD=np.array([sidedelta(sides(blocks,True)) for _ in range(nsim)])
muD=nullD.mean(0); sdD=nullD.std(0); p_lagD=(1+np.sum(np.abs(nullD-muD)>=np.abs(obsD-muD),0))/(nsim+1)
mxD=np.max(np.abs(nullD-muD)/sdD,1); p_fweD=np.array([(1+np.sum(mxD>=abs(o-m)/s))/(nsim+1) for o,m,s in zip(obsD,muD,sdD)])
omD=np.sum(((nullD-muD)/sdD)**2,1); p_omD=(1+np.sum(omD>=np.sum(((obsD-muD)/sdD)**2)))/(nsim+1)
print(f'\nD  button side <- side k trials back; null = memoryless participant (p_rabbit={p_obs:.2f}) on the real stimulus order, {nsim} sims')
print(' lag  delta   null mean   p(uncorr)  p(FWE)')
for k,(o,m,p,pf) in enumerate(zip(obsD,muD,p_lagD,p_fweD),1): print(f'  {k}  {o:+.3f}   {m:+.3f}      {p:.4f}    {pf:.4f}{"  *" if pf<.05 else ""}')
print(f' omnibus p = {p_omD:.4f}')
# figure
fig,ax=plt.subplots(1,4,figsize=(19,4.2),sharey=True)
for a,which in zip(ax[:3],'ABC'):
    name,obs,ns,pl,pf,po,mu,sd,thr=res[which]; thrv=mu+thr*sd; thrl=mu-thr*sd
    a.bar(LAGS,obs,color=['#dc2626' if p<.05 else '#2563eb' for p in pf],width=.6); a.axhline(0,color='k',lw=.8)
    a.plot(LAGS,thrv,'k--',lw=1,label='95% family-wise limit (max over lags)'); a.plot(LAGS,thrl,'k--',lw=1)
    a.set_title(name.split('  ')[0]+'. '+name.split('  ')[1],fontsize=9); a.set_xlabel('lag k (trials back)'); a.text(.02,.97,f'omnibus p={po:.2f}',transform=a.transAxes,va='top',fontsize=9)
thrD=np.percentile(mxD,95); ax[3].bar(LAGS,obsD,color=['#dc2626' if p<.05 else '#2563eb' for p in p_fweD],width=.6); ax[3].axhline(0,color='k',lw=.8)
ax[3].plot(LAGS,muD+thrD*sdD,'k--',lw=1); ax[3].plot(LAGS,muD-thrD*sdD,'k--',lw=1); ax[3].plot(LAGS,muD,'k:',lw=1,label='mean of memoryless null')
ax[3].set_title('D. button side <- side k back (design-aware null)',fontsize=9); ax[3].set_xlabel('lag k'); ax[3].text(.02,.97,f'omnibus p={p_omD:.2f}',transform=ax[3].transAxes,va='top',fontsize=9)
ax[0].set_ylabel('P(rabbit|source rabbit) - P(rabbit|source duck)\n[D: P(right|right)-P(right|left)]'); ax[0].legend(fontsize=7,loc='lower right'); ax[3].legend(fontsize=7,loc='lower right')
plt.tight_layout(); plt.savefig(sys.argv[3] if len(sys.argv)>3 else 'serial_dependence_perm.png',dpi=110)
