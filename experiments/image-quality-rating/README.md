# image-quality-rating

Phone-friendly tool to screen bistable duck/rabbit candidates by eye.

* Block 1: every image (64x64 px, shown enlarged) in the **duck** orientation; tap **Good** or **Bad**.
* Block 2: only the images rated Good in block 1, turned 90 deg counter-clockwise (the **rabbit** view); tap **Good** or **Bad**.
* Each answer is logged: `seed, block, view, label, rt_ms, trial_in_block, order_index, source, timestamp_iso, viewport, filename`.
* The CSV is re-sent to the same Google Apps Script web app as `bistable-flip` (file `quality_<participant>_<YYYYMMDD-HHMMSS>.csv`) every 50 answers and at the end; a download link appears at the end as fallback.

URL: `index.html?participant=NAME` (optional `&drive=<apps-script-url>`). Keyboard: B/left = Bad, G/right = Good.

`stimuli.json` lists the 1000 seeds (`source`: `new10000` = 100 finalists of the 10,000-seed run, `new1000` = best 900 of the 1000-image set by predicted ambiguity, by-eye second-animal images removed). Images are whitened (background to pure white) and downsampled to 64x64 grayscale.

## Re-check mode (`?set=recheck`)
`index.html?set=recheck&participant=NAME`: the 454 images rated good in both views of the first session (`stimuli_recheck.json`, 128x128 px in `stimuli128/`). Block 1 is the **rabbit** view (all 454), block 2 the **duck** view of the images kept as good rabbits. `&first=duck` reverses the order. The CSV has an extra column `stim_set` (`all` or `recheck`); default mode (`set=all`, 1000 images at 64 px, duck first) is unchanged.

## Named sets (`?set=<name>`)
Any `set` other than `all` loads `stimuli_<name>.json` with 128 px images from `stimuli128/`, rabbit block first. `search_r1b_rating`
(2026-12-07): 100 candidates of the ambiguity search (40 round-1 picks + 60 new ones that passed the quality classifier and the
rabbit-view quadrant check); `source` = round1 | round1b.

**Mirroring (since 2026-12-07)**: half of the images (random, balanced) are shown mirrored left-right in block 1, and every image is
shown in the other orientation in block 2, so an image that reaches block 2 has been seen both ways (as in the flip experiment, where
each image appears mirrored half the time). Column `mirrored` (0/1) per answer.
