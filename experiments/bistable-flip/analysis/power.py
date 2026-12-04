import numpy as np
rng=np.random.default_rng(3)
PI=0.73; TR_PER_SESSION=322; NSIM=4000
def session(delta, p_bi=0.5, n=TR_PER_SESSION, blocks=3):
    a=PI*(1-delta)+delta; b=a-delta            # P(rabbit|prev bistable rabbit), P(rabbit|prev bistable duck); stationary share = PI
    ys=[];xs=[]
    per=n//blocks
    for _ in range(blocks):
        bi=rng.random(per)<p_bi; valid=rng.random(per)>0.01
        c=np.zeros(per,bool); prev=None
        for t in range(per):
            if not bi[t]: prev=None; continue
            pr=PI if prev is None else (a if prev else b)
            c[t]=rng.random()<pr
            if t>0 and bi[t-1] and valid[t-1] and valid[t]: ys.append(c[t]); xs.append(c[t-1])
            prev=c[t] if valid[t] else None
    return np.array(ys),np.array(xs)
def z_p(y,x):
    n1,n0=x.sum(),(~x).sum()
    if n1<5 or n0<5: return 1.0
    p1,p0=y[x].mean(),y[~x].mean(); p=y.mean(); se=np.sqrt(p*(1-p)*(1/n1+1/n0))
    if se==0: return 1.0
    from math import erf,sqrt; z=(p1-p0)/se; return 2*(1-0.5*(1+erf(abs(z)/sqrt(2))))
print('lag-1 repeat effect (bistable -> next bistable), two-sided alpha=.05; power by number of sessions (~320 trials each, ~73 usable pairs/session)')
print('true delta |'+''.join(f' {s:>4d}' for s in (1,2,3,4,6,8,10,12,16,20)))
for d in (0.10,0.15,0.21,0.30):
    row=[]
    for S in (1,2,3,4,6,8,10,12,16,20):
        hit=0
        for _ in range(NSIM//4):
            Y=[];X=[]
            for _s in range(S): y,x=session(d); Y.append(y); X.append(x)
            hit+= z_p(np.concatenate(Y),np.concatenate(X))<.05
        row.append(hit/(NSIM//4))
    print(f'   {d:.2f}    |'+''.join(f' {r:4.2f}' for r in row))
print('type-I check (delta=0):', np.mean([z_p(*session(0.0))<.05 for _ in range(1500)]))
pairs=np.mean([len(session(0)[0]) for _ in range(200)]); print('usable lag-1 bistable pairs per session:',round(pairs))
# analytic: pairs needed for 80% power
from math import sqrt
for d in (0.10,0.15,0.21,0.30):
    a=PI*(1-d)+d; b=a-d; 
    # groups: share of previous=rabbit PI; n total pairs N
    for N in range(40,3000,10):
        n1=PI*N;n0=(1-PI)*N; p=PI; se=sqrt(PI*(1-PI)*(1/n1+1/n0)); 
        if d/se>1.96+0.84: break
    print(f'delta={d:.2f}: ~{N} pairs for 80% power = ~{N/pairs:.1f} sessions')
# bias detection
print()
for pi in (0.60,0.55,0.52):
    n=((1.96*0.5+0.84*sqrt(pi*(1-pi)))/(pi-0.5))**2; print(f'bias p_rabbit={pi}: {n:.0f} bistable trials for 80% power vs 0.5 (~{n/153:.1f} sessions)')
print('current estimate: rabbit 111/153 =0.725; 95% CI', end=' ')
p=111/153; se=sqrt(p*(1-p)/153); print(f'[{p-1.96*se:.2f}, {p+1.96*se:.2f}]')
