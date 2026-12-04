# Analysis scripts for the bistable-flip experiment

Python 3 with numpy, scipy, matplotlib. Input: the CSV saved by the experiment (one per session; `xlsx` exports can be
converted with `x2c.py`). Coding used throughout: choice = the turn made, expressed as the percept it makes upright
(`c = +1` rabbit / percept B, `-1` duck / percept A); sides are mirror-corrected; timeouts and block-end truncations are dropped.

| script | what it does | usage |
|---|---|---|
| `x2c.py` | xlsx export -> csv (standard library only) | `python x2c.py in.xlsx out.csv` |
| `serial.py` | serial dependence of the choice at lags 1-8 (per-lag permutation tests, 4 analyses incl. button side) | `python serial.py session.csv` |
| `perm.py` | same with family-wise correction (max over lags), omnibus tests, design-aware null for button side; pools several sessions | `python perm.py a.csv,b.csv 10000 out.png` |
| `confound.py`, `joint.py` | the mirror-bag design makes consecutive mirror states anti-correlated, so "repeat the percept" and "alternate the buttons" are confounded; these separate them | `python joint.py a.csv,b.csv` |
| `power.py` | simulated power of the lag-1 test vs number of sessions | `python power.py` |
| `dominance.py` | per-image rabbit/duck dominance score (empirical-Bayes shrinkage), reliability, and score-weighted history regressions | `python dominance.py a.csv,b.csv,c.csv outdir` |

Notes: the stimulus order uses shuffled bags of 2 (bistable) and 4 (controls) for mirroring; see `joint.py` for why a
larger bag or independent coin flips would make percept and button effects separable.
