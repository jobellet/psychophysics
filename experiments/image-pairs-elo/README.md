# image-pairs-elo

Pairwise "which is the better duck / rabbit" tool for the 281 candidates that were rated **good in both views** after the two rating sessions of `image-quality-rating` (first session, then the `?set=recheck` session). Images are loaded at 128x128 from `../image-quality-rating/stimuli128/`. With 281 images, the default 2000 duck pairs give about 14 comparisons per image and 1000 rabbit pairs about 7 (change with `n1`, `n2`).

* Block 1 (duck view): `n1` (default 2000) pairs. Adaptive Elo pairing: every image first gets `warm` (2) random comparisons, then is matched with an image of similar Elo that has few comparisons (opponent drawn from the `near` closest). Elo K decays with the number of comparisons.
* Block 2 (rabbit view, turned 90 deg CCW): only images that won at least one block-1 comparison; `n2` (default 1000) pairs.
* Tap the better picture (or arrow keys / 1 / 2). Left/right (top/bottom on a portrait phone) position is randomised and logged.
* CSV columns: block, view, trial, seed_first, seed_second, winner, loser, chosen_position, rt_ms, elo_{winner,loser}_{before,after}, n_comp_*, source_*, timestamp_iso, viewport, filename. Saved to the Drive Apps Script every 50 trials and at the end as `pairs_<participant>_<YYYYMMDD-HHMMSS>.csv`; download link at the end as fallback.

URL: `index.html?participant=NAME&n1=2000&n2=1000` (optional `&drive=<apps-script-url>`). The live Elo is only used for pairing; do the final scoring offline (Bradley-Terry) from winner/loser.
