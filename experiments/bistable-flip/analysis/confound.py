import csv, sys, numpy as np, math
from itertools import chain
b=lambda x:str(x).lower() in('1','true','1.0')
pairs=[]
for si,fn in enumerate(sys.argv[1].split(',')):
    X=[r for r in csv.DictReader(open(fn)) if r['event']=='flip_trial' and r['block'] not in('0','0.0')]
    X.sort(key=lambda r:(int(float(r['block'])),int(float(r['trial_in_block']))))
    for a,c in zip(X,X[1:]):
        if a['block']==c['block'] and int(float(c['trial_in_block']))==int(float(a['trial_in_block']))+1 and a['stim_type']==c['stim_type']=='bistable' and a['response'] in('left','right') and c['response'] in('left','right'):
            pairs.append(dict(mir_same=b(a['mirrored'])==b(c['mirrored']), pct_rep=a['percept_chosen']==c['percept_chosen'], btn_rep=a['response']==c['response'], sess=si, pa=a['percept_chosen']))
n=len(pairs); ms=np.array([p['mir_same'] for p in pairs]); pr=np.array([p['pct_rep'] for p in pairs]); br=np.array([p['btn_rep'] for p in pairs])
print(f'lag-1 bistable->bistable pairs: {n}; mirror state SAME in {ms.mean():.0%} (would be 50% if independent)')
def ci(k,n):
    p=k/n; se=math.sqrt(p*(1-p)/n); return f'{p:.2f} [{p-1.96*se:.2f},{p+1.96*se:.2f}] (n={n})'
print('\nP(percept repeats) by mirror state:'); 
for lab,m in (('mirror same',ms),('mirror different',~ms)): print(f'  {lab:17s} {ci(pr[m].sum(),m.sum())}   P(same button) = {ci(br[m].sum(),m.sum())}')
print('\nIf the participant simply REPEATED THE PERCEPT: percept-repeat high in both strata; same-button high only when mirror same.')
print('If the participant ALTERNATED BUTTONS:  same-button low in both strata -> percept-repeat low when mirror same, high when mirror different.')
# expected percept-repeat rate under independence given overall rabbit share
allc=[p['pa'] for p in pairs]; q=np.mean([x=='rabbit' for x in allc]); print(f'\nchance percept repeat if independent: {q*q+(1-q)**2:.2f}; chance button repeat: ~0.50')
# logistic: current percept repeat ~ intercept + same_button_tendency? use two predictors on "choice repeat in button space": 
# model: btn_rep ~ mir_same (button repeats if percept repeats & mirror same, or percept changes & mirror differs)
# Fit P(percept repeat)=pi_p and P(button repeat | ...) as mixture via simple 2-parameter table
tab=lambda a,c:(int((a&c).sum()),int((a&~c).sum()))
print('\nTable (percept repeat?, mirror same?):')
for pv in (True,False):
    print('  percept repeat' if pv else '  percept change ', ' | mirror same:',int((ms&(pr==pv)).sum()),' mirror different:',int((~ms&(pr==pv)).sum()))
# exact permutation test: effect of mirror state on percept repeat (is percept repeat driven by buttons?)
d_obs=pr[ms].mean()-pr[~ms].mean(); rng=np.random.default_rng(0); null=[]
for _ in range(20000):
    p=rng.permutation(pr); null.append(p[ms].mean()-p[~ms].mean())
print(f'\npercept-repeat(mirror same) - percept-repeat(mirror different) = {d_obs:+.3f}; permutation p = {(1+np.sum(np.abs(null)>=abs(d_obs)))/(len(null)+1):.3f}')
