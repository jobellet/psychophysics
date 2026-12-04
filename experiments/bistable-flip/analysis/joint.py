import csv, sys, numpy as np, math
b=lambda x:str(x).lower() in('1','true','1.0')
rows=[]
for fn in sys.argv[1].split(','):
    X=[r for r in csv.DictReader(open(fn)) if r['event']=='flip_trial' and r['block'] not in('0','0.0')]
    X.sort(key=lambda r:(int(float(r['block'])),int(float(r['trial_in_block']))))
    for a,c in zip(X,X[1:]):
        if a['block']==c['block'] and int(float(c['trial_in_block']))==int(float(a['trial_in_block']))+1 and a['stim_type']==c['stim_type']=='bistable' and a['response'] in('left','right') and c['response'] in('left','right'):
            ds=lambda r:1 if not b(r['mirrored']) else -1          # +1: duck is the RIGHT turn (unmirrored)
            side=lambda r:1 if r['response']=='right' else -1
            prev_pct_duck=1 if a['percept_chosen']=='duck' else -1
            implied=prev_pct_duck*ds(c)   # button side that would repeat the previous percept, given the CURRENT mirror state
            rows.append((side(c), ds(c), side(a), implied))
A=np.array(rows,float); y=(A[:,0]>0).astype(float); X=np.c_[np.ones(len(A)),A[:,1],A[:,2],A[:,3]]
names=['intercept','duck-is-right (percept bias)','prev button (same side)','prev percept (same animal)']
def fit(X,y):
    w=np.zeros(X.shape[1])
    for _ in range(50):
        p=1/(1+np.exp(-X@w)); W=p*(1-p); w=w+np.linalg.solve(X.T@(X*W[:,None])+1e-8*np.eye(len(w)),X.T@(y-p))
    p=1/(1+np.exp(-X@w)); cov=np.linalg.inv(X.T@(X*(p*(1-p))[:,None])); return w,np.sqrt(np.diag(cov)),np.sum(y*np.log(p)+(1-y)*np.log(1-p))
w,se,ll=fit(X,y); print(f'n={len(y)} lag-1 bistable pairs. correlation(prev button, prev-percept-implied side) = {np.corrcoef(A[:,2],A[:,3])[0,1]:+.2f}\n')
print(' predictor                          beta     SE      z      p'); 
for n,bb,s in zip(names,w,se):
    z=bb/s; p=2*(1-0.5*(1+math.erf(abs(z)/math.sqrt(2)))); print(f' {n:30s} {bb:+.3f}  {s:.3f}  {z:+.2f}  {p:.3f}')
for drop,lab in ((3,'percept repetition'),(2,'button alternation/repetition')):
    keep=[i for i in range(4) if i!=drop]; _,_,ll0=fit(X[:,keep],y); lr=2*(ll-ll0); p=1-math.erf(math.sqrt(lr/2)) if lr>0 else 1
    print(f'  LR test dropping {lab}: chi2(1)={lr:.2f}, p={p:.3f}')
