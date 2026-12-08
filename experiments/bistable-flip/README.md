# Turn it upright (bistable duck/rabbit speeded task)

Each picture is shown tilted by 45°. The participant turns it upright as fast as possible:
**←** key / "Turn left" button (45° counter-clockwise) or **→** key / "Turn right" button (45° clockwise).

| image | correct turn | points |
|---|---|---|
| `control_a` (duck only) | clockwise (right) | +1 correct, −1 wrong |
| `control_b` (rabbit only) | counter-clockwise (left) | +1 correct, −1 wrong |
| `bistable` (duck ↔ rabbit anagram) | either | always +1 |

Stimulus sets (`?set=<name>`, default `duck_rabbit`): `stimuli/<name>.json` (percept labels + items) and `stimuli/<name>/s<seed>_{bistable,control_a,control_b}.png`.
Percept A is always the one upright after a clockwise (right) turn, B after a counter-clockwise (left) turn. Sets are exported from
`bistable_image_generator` with `scripts/export_experiment.py`. Data columns `stim_set`, `percept_chosen` (label) and
`percept_chosen_code` (A/B, comparable across sets).

duck_rabbit (since 2026-12-06): the 100 images that survived two manual rating sessions and a pairwise (Elo) ranking, taken from
about 11,000 candidates (see `bistable_image_generator`, `outputs/duck_rabbit_final100`). Every picture, and its single-prompt controls, is
grayscale on a pure white background (`bistable/postprocess.py`). The two earlier sets (best 100 of 1,000 candidates for the pilot sessions of
2026-12-03/04, and the best 100 of 10,000 from 2026-12-05) are in the git history; image ids (seeds) differ, so per-image statistics do not carry over.

## Design
* **Blocks** (since 2026-12-07): 4 scored blocks of 90 s (`?blocks=`, `?block_s=`). Each block starts with control images only until
  **5 correct in a row** (`?start_controls=5`); then bistable images are mixed in. Whenever a control is answered wrongly (or times out)
  during a block, only control images (catch trials) are shown until **5 in a row** are correct again (`?catch_streak=5`).
  Logged per trial: `phase` (training | block_start | catch | main) and `control_streak`.
* **Button mapping** (`?swap=1`): the buttons swap roles in every other block (blocks 2 and 4: left = clockwise, right =
  anticlockwise; training and blocks 1 and 3: left = anticlockwise, right = clockwise). The screen before each block shows the
  mapping, and every button carries a wheel whose blue arrow follows the rim: it points towards the button's side and runs along
  the top of the wheel for an anticlockwise turn, along the bottom for a clockwise turn. Logged: `response` (button), `turn`
  (cw | ccw), `button_mapping`, `correct_turn`. Correctness and the percept are computed from the turn, so they are mapping-independent.
* **Training** (controls only, no bistable images): "Correct"/"Wrong" feedback, repeated until the participant gets
  **10 correct turns in a row** (`?train_streak=10`; a wrong turn or timeout resets the streak; safety stop after
  `?max_train=100` images: data are saved and the experiment ends). Then 3 timed scored blocks of 90 s with bistable
  images mixed in (75 % of trials, `?p_bistable=0.75`: more bistable→bistable pairs for serial-dependence analyses). The instructions only say to put the picture upright and collect points; ambiguous images
  are never mentioned.
* **Bistable images are treated exactly like the others**: same screen, same buttons, the score simply goes up (+1)
  whatever the participant chooses; controls give +1/−1. The image tilts the instant a button is pressed, disappears
  100 ms later, and the next image follows immediately. Images time out after 3 s (0 points).
* **Balancing.** Every image is mirrored left-right with probability exactly ½ (shuffled bags), which swaps
  the side that gives the duck (or rabbit) and the correct side of controls. A *vertical* flip cannot be used for this:
  it would show the animal upside down after the turn. Controls: the 4 combinations
  {duck, rabbit} × {mirrored, not} are drawn from one bag, so correct side is exactly 50/50.
  The same seed never appears twice in a row.
  **Bags are of 20 trials** (`?bag=N`; `?bag=0` = independent coin flips): balance is exact within a bag but consecutive
  mirror states are nearly independent. (Earlier sessions used bags of 2 for bistable images and 4 for controls, which made
  consecutive mirror states anti-correlated: with a tendency to alternate buttons this mimicked percept repetition.)
* URL options: `?blocks=3&block_s=90&train_streak=10&max_train=100&p_bistable=0.75&max_trial_ms=3000&feedback=0`.
  Note that the per-image ±1 flash (default on) tells participants that bistable images never lose points;
  `feedback=0` removes it. Participant id: `?PROLIFIC_PID=...` (or `?pid=`), otherwise random.

## Smartphone / tablet
On touch devices (or screens narrower than 700 px) the two big **Turn left / Turn right** buttons are fixed at the
bottom of the screen, side by side (landscape phones: one button on each side of the picture). The picture is scaled
to fit, pinch-zoom, scrolling and text selection are disabled during the task, and every "press space" screen has a
**Continue** button. Buttons respond on `pointerdown` (no 300 ms tap delay). Layout flags and the actual image size are
logged (`mobile_layout, landscape_layout, image_css_px, max_touch_points`). Best used in portrait; add the page to the
home screen / use full-screen mode to hide the browser bars. Not yet tried on a real phone.

## Data (one row per image, `event == "flip_trial"`; plus one `session_info` row)
`subject_id, session_seed, block (0 = training), practice (= training), trial_in_block, trial_global, seed, stim_type
(bistable|control_a|control_b), stim_file, mirrored, correct_response, response (left|right|null), response_source
(key|pointer), rt_ms, timed_out, timeout_reason, correct (controls), percept_chosen (bistable: duck|rabbit),
points, score_total, block_score, onset_epoch_ms, block_elapsed_ms, image_css_px, viewport_w/h, dpr`.
`session_info`: user agent, screen, start time, full config. `session_seed` regenerates the trial sequence.
RT is measured from the frame after the image was painted (two `requestAnimationFrame`s) to the event timestamp
of the key / pointer press, so it has ≈1 frame (16 ms) of uncertainty; log `dpr`/viewport help spot odd devices.
`percept_chosen` for bistable images: un-mirrored → right turn = duck, left turn = rabbit; mirroring swaps.

## Saving to your Google Drive
**Option A — your own Apps Script web app (direct, no third party).** `google-apps-script/Code.gs`
1. <https://script.google.com> → New project → paste `Code.gs`.
2. Create a Drive folder for the data; put its id (end of the folder URL) in `FOLDER_ID`. Leave `TOKEN = ""` (no token needed in the link).
3. Deploy → New deployment → *Web app* → Execute as **Me**, access **Anyone** → authorize → copy the `/exec` URL.
4. The URL is already in `CONFIG.appsScriptUrl` in `bistable-flip.js` (override with `?drive=<url>`). Open the `/exec` URL in a browser: you should see `{"ok":true,...}`.

The CSV is re-uploaded after every block under the same name (overwrite, no duplicates; a participant who quits keeps
their data so far). A token would be visible in the public page source, so none is used; the script instead writes only into that one folder,
only files named `<id>_YYYYMMDD-HHMMSS.csv`, and caps the size. Redeploy (New version) after editing `Code.gs`.

**Option B — DataPipe with its Google Drive backend** (pipe.jspsych.org now offers Google Drive/Dataverse/Zenodo in
place of OSF). Create the experiment there, link Drive, and set `CONFIG.dataPipeExperimentId` (or `?pipe=<id>`);
the existing `jsPsychPipe` call (same as the other experiments in this repo) saves once at the end.

Safety nets: the CSV is also kept in `localStorage` after each block and the last screen offers a download link;
the participant sees whether saving worked.

## Status
Logic (balancing, correct sides, geometry) was unit-checked in Node; the page itself has **not yet been run in a browser**
and the Drive endpoint has not been deployed — please do one full run through with `?blocks=1&block_s=15` and check
the CSV in your Drive before collecting data.

`search_r1b` (2026-12-07): ambiguity-search round 1b, 40 new images (model-picked, then rated good in both views by hand) + 20 anchors
from `duck_rabbit` (`role` = new | anchor in the JSON). Items may come without controls (bistable-only seeds whose controls had
cluttered backgrounds); control trials then use the other items' controls.

`search_r2` (2026-12-07): ambiguity-search round 2, 28 new images (refitted model with per-orientation leans, then rated good in both
views and both mirror orientations by hand) + the same 20 anchors as `search_r1b`. 6 seeds are bistable-only.
Retired sets are redirected in `index.html` (`REDIRECT`): `?set=search_r1b` now opens `search_r2`.

**Pseudonym** (since 2026-12-07): without `?participant=` (or `pid`, `subject`, `PROLIFIC_PID`) in the link, the first screen asks for
a pseudonym (letters, digits, - and _; remembered on the device). It becomes the start of the file name (`<pseudonym>_<YYYYMMDD-HHMMSS>.csv`)
and the `subject_id` column; the random per-session id is kept in `session_id`.

`search_r4` (2026-12-08): round 4, 8 new images (diversity limit + strict mirrored rating) + the same 20 anchors.
