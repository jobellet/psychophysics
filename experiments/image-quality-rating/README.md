# image-quality-rating

Phone-friendly tool to screen bistable duck/rabbit candidates by eye.

* Block 1: every image (64x64 px, shown enlarged) in the **duck** orientation; tap **Good** or **Bad**.
* Block 2: only the images rated Good in block 1, turned 90 deg counter-clockwise (the **rabbit** view); tap **Good** or **Bad**.
* Each answer is logged: `seed, block, view, label, rt_ms, trial_in_block, order_index, source, timestamp_iso, viewport, filename`.
* The CSV is re-sent to the same Google Apps Script web app as `bistable-flip` (file `quality_<participant>_<YYYYMMDD-HHMMSS>.csv`) every 50 answers and at the end; a download link appears at the end as fallback.

URL: `index.html?participant=NAME` (optional `&drive=<apps-script-url>`). Keyboard: B/left = Bad, G/right = Good.

`stimuli.json` lists the 1000 seeds (`source`: `new10000` = 100 finalists of the 10,000-seed run, `new1000` = best 900 of the 1000-image set by predicted ambiguity, by-eye second-animal images removed). Images are whitened (background to pure white) and downsampled to 64x64 grayscale.
