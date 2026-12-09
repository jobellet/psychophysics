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

**Mirroring (since 2026-12-07)**: in both blocks every image is shown twice, normal and mirrored left-right (random order, never back to
back), as in the flip experiment where each image appears mirrored half the time. Block 2 gets only the images rated good in BOTH
orientations of block 1. Column `mirrored` (0/1) per answer.

## Diamond review (`?mode=diamond&set=review_diamond`, since 2026-12-08)
Careful review of every image that has never been rated bad (369 on 2026-12-08: 273 pre-search, 96 from the search rounds). Each image
once, as the 45-degree diamond of the flip experiment (256 px, half mirrored at random, column `mirrored`), no time pressure. Good =
both percepts clean AND each can be seen without the other. Saved every 20 images; rated seeds are remembered on the device, so the
same link resumes where you stopped. Column `view` = diamond.
`review_species` (2026-12-08): 50 candidates per new species pair (duck/cat, duck/squirrel, rabbit/cat, rabbit/squirrel, cat/squirrel),
picked from 1000 per pair by CLIP red flags (validated on the duck/rabbit ratings) with at most 2 per family. Image ids are
100000 x (pair number 1-5) + seed; `source` = `<pair>:<seed>`. Use `?mode=diamond&set=review_species`.

## Bistability cursor (`?mode=cursor&set=cursor_b1`, since 2026-12-08)
For each seed 11 versions from `bistable_image_generator/scripts/cursor_variants.py`: position -5..-1 = only percept A guided after
denoising step 12/16/20/24/27, 0 = both percepts throughout (the anagram), +1..+5 = only percept B after step 27/24/20/16/12. The
slider starts at a random position; the rater picks the most bistable version or "none". Logged: `label` = chosen position (or none),
`start_pos`, `moves`, `mirrored`. `cursor_b1`: 60 seeds (30 rated good, 30 rated bad before; all six animal pairs).
`cursor_b2` (2026-12-08): the same seeds with a finer slider, 25 versions (positions -12..+12: one percept only after step
6, 8, ..., 28; 0 = both), images in `stimuli_cursor2/`; set items carry `n` = positions per side.

## Balance slider (`?mode=balance&set=balance_b1`, since 2026-12-09)
Balance knob (`bistable_image_generator/scripts/balance_variants.py`): both denoising stages average the two views' noise predictions
with weight w for animal A and 1-w for animal B, except the first 8 of 30 stage-I steps, which stay 50/50 so that the pose and
composition are those of the anagram (with the knob from step 1, the pose jumped between neighbouring positions). Positions -8..+8 = w 1, .9, .8, .7, .65, .6, .56, .53, .5 (anagram), .47, .44, .4, .35,
.3, .2, .1, 0 (`stimuli_balance/weights.json`). Per seed: pick the most bistable position (or none), then the last position on each side
where both animals are still visible. Logged: `pick`, `lo`, `hi`, `rt_pick`, `rt_lo`, `rt_hi`, `start_pos`, `moves`, `mirrored`.
`balance_b2`: 150 new seeds (75 duck/rabbit from the candidate pool, 15 per other pair). (`balance_b1`, knob from step 1, was removed.)
