/*
 * Turn it upright — speeded orientation task with bistable images (stimulus sets: duck_rabbit, vehicle_animal, ...;
 * choose with ?set=<name>, files in stimuli/<name>.json and stimuli/<name>/).
 *
 * Every image is shown tilted by 45 degrees. The participant turns it 45 degrees
 * to the left (counter-clockwise: <- key or "Turn left" button) or to the right
 * (clockwise: -> key or "Turn right" button) to make it upright, as fast as possible.
 *
 *   control images (single animal)  correct turn  +1 point, wrong turn  -1 point
 *   bistable images (percept A + percept B) any turn  +1 point (shown exactly like controls)
 *
 * Geometry (verified against the generator's upright images):
 *   bistable / control_a (percept A, e.g. duck / vehicle)  : 45 deg CLOCKWISE turn         -> A upright
 *   bistable / control_b (percept B, e.g. rabbit / animal) : 45 deg COUNTER-CLOCKWISE turn -> B upright
 * Mirroring an image left-right swaps these sides (a vertical flip would leave the
 * animal upside down, so it cannot be used to balance the sides). Mirroring is
 * balanced by shuffled bags of 20 (?bag=N, 0 = independent flips), so duck/rabbit and left/right are equally frequent
 * and consecutive mirror states are almost independent.
 *
 * Training = controls only until N consecutive correct turns; bistable images then score +1 like any other image. Everything is logged per image: see README.md for the column list.
 */
(function () {
  "use strict";

  // ------------------------------------------------------------------ config
  const params = new URLSearchParams(window.location.search);
  const num = (k, d) => (params.has(k) && Number.isFinite(+params.get(k)) ? +params.get(k) : d);

  const CONFIG = {
    nBlocks: num("blocks", 4),
    blockSeconds: num("block_s", 90),          // duration of each scored block
    trainStreak: num("train_streak", 10),      // training: control images only, until this many correct in a row
    startStreak: num("start_controls", 5),     // every block starts with control images only, until this many correct in a row
    catchStreak: num("catch_streak", 5),       // a wrong (or timed-out) control in a block -> control images only until this many correct in a row
    // ?swap=1: the button -> rotation mapping is reversed in every other block (blocks 2, 4, ...): left button = clockwise,
    // right button = anticlockwise. Default (and always in training and block 1): left = anticlockwise, right = clockwise.
    swapMapping: params.get("swap") === "1",
    maxTrainingTrials: num("max_train", 100),  // safety stop if the participant never reaches the streak
    bagSize: num("bag", 20),                    // mirror/side balancing: shuffled bags of this size (0 = independent coin flips)
    pBistable: num("p_bistable", 0.75),        // proportion of bistable images (training: controls only)
    maxTrialMs: num("max_trial_ms", 3000),     // no response by then = timeout (0 points)
    rotateMs: 0,                                // the tilt is instantaneous
    holdMs: 100,                                // image stays 100 ms after the tilt, then disappears
    itiMs: 0,                                   // next image follows immediately
    trialFeedback: params.get("feedback") !== "0", // +1 / -1 flash after each image
    stimSet: (params.get("set") || "duck_rabbit").replace(/[^A-Za-z0-9_-]/g, ""), // stimuli/<set>.json + stimuli/<set>/*.png
    imageCssPx: num("img_px", 364),            // native stimulus size is 364 px

    // ---- where the data go (see README.md) ----
    // 1) Direct to your Google Drive through your own Google Apps Script web app
    //    (google-apps-script/Code.gs). Paste the web-app URL and the token here, or
    //    pass ?drive=<url>&token=<token>.
    appsScriptUrl: params.get("drive") || "https://script.google.com/macros/s/AKfycbwXe0Qpm7_2WNLc-dEEL3eltLl7n5ZCD7IKGCFtPtSrYcw9c_Y5JPQc-VK7MNuTAOUrfQ/exec",
    appsScriptToken: params.get("token") || "token_bistable_flip_google_app_script_iccOuUHVMmBVJKuEmYyujzvgjblHXroT",  // shared secret of the Drive-saving Apps Script (visible in the page source: it only blocks scripts that do not know it)
    // 2) DataPipe (pipe.jspsych.org) with its Google Drive storage backend.
    dataPipeExperimentId: params.get("pipe") || "",
    saveTimeoutMs: num("save_timeout_ms", 20000), // per save attempt (3 attempts at most)
  };

  const PID_KEYS = ["PROLIFIC_PID", "pid", "participant", "subject"];
  const urlId = PID_KEYS.map((k) => params.get(k)).find(Boolean);
  // without an id in the link, the first screen asks for a pseudonym (remembered on this device); the random id is kept as session id
  let subjectId = urlId || "S" + Math.random().toString(36).slice(2, 12);
  const sessionId = subjectId;
  const startIso = new Date().toISOString();
  const stamp = startIso.replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  let filename = `${subjectId.replace(/[^A-Za-z0-9_-]/g, "_")}_${stamp}.csv`;

  // ------------------------------------------------------------------ random
  const sessionSeed = (Math.random() * 2 ** 32) >>> 0; // logged: the trial sequence can be regenerated
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = mulberry32(sessionSeed);
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ------------------------------------------------------------------- state
  const STATE = {
    stimuli: [],
    set: { name: "", percept_a: "A", percept_b: "B" }, // labels of the two percepts (from stimuli/<set>.json)
    bags: {},
    pools: {},
    lastSeed: null,
    blockIdx: 0,        // 0 = practice, 1..nBlocks
    practice: true,
    blockStart: 0,
    blockMs: CONFIG.blockSeconds * 1000,
    streak: 0,         // consecutive correct turns in training
    phase: "training", // training | block_start (controls only) | catch (controls only after an error) | main
    controlStreak: 0,  // consecutive correct control turns within the current block
    mapping: "standard", // standard: left = anticlockwise, right = clockwise | reversed: left = clockwise, right = anticlockwise
    blockScore: 0,
    score: 0,
    trialInBlock: 0,
    trialGlobal: 0,
    saveStatus: "",
  };

  // Shuffled bag: balances mirroring (and correct side for controls) exactly.
  // A bag holds each item bagSize/items.length times, so balance is exact within every bag, while consecutive draws are
  // almost independent (correlation about -1/(bagSize-1); a bag of 2 made consecutive mirror states strongly anti-correlated,
  // which confounded "repeat the percept" with "alternate the buttons"). bagSize 0: independent coin flips.
  function fromBag(name, items) {
    const size = CONFIG.bagSize;
    if (size <= 0) return items[Math.floor(rng() * items.length)];
    if (!STATE.bags[name] || STATE.bags[name].length === 0) {
      const reps = Math.max(1, Math.round(size / items.length));
      let bag = [];
      for (let i = 0; i < reps; i++) bag = bag.concat(items);
      STATE.bags[name] = shuffle(bag);
    }
    return STATE.bags[name].pop();
  }
  // Seeds are cycled through a shuffled pool, never the same seed twice in a row.
  function nextEntry(poolName) {
    const pool = STATE.pools;
    // items may come without controls (bistable-only seeds, e.g. when their controls had cluttered backgrounds): the control pool
    // uses only items that have both controls
    const eligible = poolName === "control" ? STATE.stimuli.filter((e) => e.control_a && e.control_b) : STATE.stimuli.filter((e) => e.bistable);
    const refill = () => (pool[poolName] = shuffle(eligible.slice()));
    if (!pool[poolName] || pool[poolName].length === 0) refill();
    let e = pool[poolName].pop();
    if (e.seed === STATE.lastSeed) {
      if (pool[poolName].length === 0) refill();
      const other = pool[poolName].pop();
      pool[poolName].unshift(e);
      e = other;
    }
    return e;
  }

  function nextStimulus(controlsOnly) {
    const isBistable = !controlsOnly && rng() < CONFIG.pBistable;
    if (isBistable) {
      const mirrored = fromBag("bistable", [true, false]);
      const e = nextEntry("bistable");
      STATE.lastSeed = e.seed;
      return { seed: e.seed, type: "bistable", file: e.bistable, mirrored, correct: null };
    }
    const [type, mirrored] = fromBag("control", [
      ["control_a", false], ["control_a", true], ["control_b", false], ["control_b", true],
    ]);
    const e = nextEntry("control");
    STATE.lastSeed = e.seed;
    // control_a = duck (upright after a CLOCKWISE turn); control_b = rabbit (ANTICLOCKWISE turn). Mirroring swaps.
    const correctTurn = type === "control_a" ? (mirrored ? "ccw" : "cw") : mirrored ? "cw" : "ccw";
    return { seed: e.seed, type, file: e[type], mirrored, correctTurn };
  }

  // ------------------------------------------------------- button mapping + wheel icons
  const mappingForBlock = (b) => (CONFIG.swapMapping && b >= 1 && b % 2 === 0 ? "reversed" : "standard");
  const turnOf = (side, mapping) => (mapping === "standard" ? (side === "left" ? "ccw" : "cw") : side === "left" ? "cw" : "ccw");
  const sideOf = (turn, mapping) => (["left", "right"].find((s) => turnOf(s, mapping) === turn));
  const turnWord = (turn) => (turn === "cw" ? "clockwise" : "anticlockwise");
  // A wheel with a curved arrow that follows the rim. The arrow always points towards the button's side; it runs along the
  // TOP of the wheel for an anticlockwise turn and along the BOTTOM for a clockwise turn (the arrow shows the rim's motion).
  let iconId = 0;
  function wheelIcon(side, turn, px = 56) {
    const id = `bfarrow${iconId++}`, c = 32, r = 15, R = 25;
    const top = (turn === "ccw" && side === "left") || (turn === "cw" && side === "right");
    const angs = top ? [40, 140] : [220, 320];                          // degrees, counter-clockwise from 3 o'clock
    const pt = (deg) => [c + R * Math.cos((deg * Math.PI) / 180), c - R * Math.sin((deg * Math.PI) / 180)];
    // the arrow starts on the far side and ends (arrow head) on the button's side
    const [p1, p2] = angs.map(pt).sort((u, v) => u[0] - v[0]);          // left end point, right end point
    const [a, b] = side === "left" ? [p2, p1] : [p1, p2];
    const sweep = turn === "cw" ? 1 : 0;                                // SVG sweep 1 = clockwise on screen (top: left->right, bottom: right->left)
    const spokes = [0, 60, 120].map((d) => {
      const x = r * Math.cos((d * Math.PI) / 180), y = r * Math.sin((d * Math.PI) / 180);
      return `<line x1="${c - x}" y1="${c - y}" x2="${c + x}" y2="${c + y}"/>`;
    }).join("");
    return `<svg class="bf-wheel" width="${px}" height="${px}" viewBox="0 0 64 64" aria-hidden="true">
      <defs><marker id="${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill="#2563eb"/></marker></defs>
      <g stroke="#1f2937" stroke-width="2.5" fill="none"><circle cx="${c}" cy="${c}" r="${r}"/>${spokes}<circle cx="${c}" cy="${c}" r="3" fill="#1f2937"/></g>
      <path d="M${a[0].toFixed(1)},${a[1].toFixed(1)} A${R},${R} 0 0 ${sweep} ${b[0].toFixed(1)},${b[1].toFixed(1)}"
            stroke="#2563eb" stroke-width="4" fill="none" stroke-linecap="round" marker-end="url(#${id})"/></svg>`;
  }
  const buttonHtml = (side, mapping, px) => {
    const t = turnOf(side, mapping);
    return side === "left" ? `${wheelIcon(side, t, px)}<span>${turnWord(t)}</span>` : `<span>${turnWord(t)}</span>${wheelIcon(side, t, px)}`;
  };
  const mappingHtml = (mapping) => `
    <div class="bf-map">
      <div class="bf-map-col">${wheelIcon("left", turnOf("left", mapping), 96)}<div><b>Left</b> button / <b>&larr;</b> key</div><div>turns the picture <b>${turnWord(turnOf("left", mapping))}</b></div></div>
      <div class="bf-map-col">${wheelIcon("right", turnOf("right", mapping), 96)}<div><b>Right</b> button / <b>&rarr;</b> key</div><div>turns the picture <b>${turnWord(turnOf("right", mapping))}</b></div></div>
    </div>`;

  // ------------------------------------------------------------------ layout
  // Phones/tablets (coarse pointer or narrow screen): the two turn buttons are fixed at the bottom
  // (side by side, thumb-sized). Phones held in landscape: one button on each side of the picture.
  // Desktop: buttons under the picture, keys <- / ->.
  function computeLayout() {
    const w = window.innerWidth, h = window.innerHeight;
    const mobile = window.matchMedia("(pointer: coarse), (max-width: 700px)").matches;
    const landscape = mobile && w > h && h < 520;
    let side;
    if (!mobile) side = Math.min(560, w - 16);
    else if (landscape) side = Math.min(w * 0.56, h - 48);
    else side = Math.min(560, w - 8, h * 0.74 - 56);
    side = Math.max(160, Math.floor(side));
    const img = Math.floor(Math.min(CONFIG.imageCssPx, side));
    return { mobile, landscape, side, img, hudW: landscape ? side : Math.min(560, w - 16) };
  }

  // ------------------------------------------------------------------ trial plugin
  class BistableFlipPlugin {
    constructor(jsPsych) { this.jsPsych = jsPsych; }

    trial(display_element) {
      const st = STATE;
      const stim = nextStimulus(st.practice || st.phase !== "main"); // training, block start and catch phases: controls only
      const mapping = st.mapping, phase = st.phase;
      if (stim.correctTurn) stim.correct = sideOf(stim.correctTurn, mapping); // button that makes the control upright
      st.trialInBlock += 1;
      st.trialGlobal += 1;
      const trialInBlock = st.trialInBlock;
      const trialGlobal = st.trialGlobal;

      const L = computeLayout();
      document.body.classList.toggle("bf-mobile", L.mobile);
      document.body.classList.toggle("bf-landscape", L.landscape);
      const remaining = st.practice ? Infinity : st.blockMs - (performance.now() - st.blockStart);
      const deadline = Math.max(150, Math.min(CONFIG.maxTrialMs > 0 ? CONFIG.maxTrialMs : Infinity, remaining));
      const hudLeft = st.practice ? `Training: ${st.streak}/${CONFIG.trainStreak} correct in a row` : `Score: <span id="bf-score">${st.score}</span>`;

      display_element.innerHTML = `
        <div id="bf-hud" style="width:${L.hudW}px"><span>${hudLeft}</span><span id="bf-time"></span></div>
        <div id="bf-timebar" style="width:${L.hudW}px"><div id="bf-timefill"></div></div>
        <div id="bf-stage" style="width:${L.side}px;height:${L.side}px">
          <div id="bf-flash"></div>
          <div id="bf-rot" style="transform: translate(-50%, -50%) rotate(0deg);">
            <img id="bf-img" src="stimuli/${CONFIG.stimSet}/${stim.file}" width="${L.img}" height="${L.img}"
                 style="${stim.mirrored ? "transform: scaleX(-1);" : ""}" alt="">
          </div>
        </div>
        <div id="bf-buttons">
          <button class="bf-btn" data-side="left">${buttonHtml("left", mapping, L.mobile ? 52 : 40)}</button>
          <button class="bf-btn" data-side="right">${buttonHtml("right", mapping, L.mobile ? 52 : 40)}</button>
        </div>
        <div class="bf-hint">&larr; / &rarr; keys, or click the buttons</div>`;

      const img = display_element.querySelector("#bf-img");
      const rot = display_element.querySelector("#bf-rot");
      const flash = display_element.querySelector("#bf-flash");
      const timeEl = display_element.querySelector("#bf-time");
      const fill = display_element.querySelector("#bf-timefill");
      if (st.practice) display_element.querySelector("#bf-timebar").style.visibility = "hidden";

      return new Promise((resolve) => {
        let t0 = null, onsetEpoch = null, finished = false, timer = null, hud = null;

        const updateHud = () => {
          if (st.practice) return;
          const left = Math.max(0, st.blockMs - (performance.now() - st.blockStart));
          timeEl.textContent = `Time: ${Math.ceil(left / 1000)} s`;
          fill.style.width = `${(100 * left) / st.blockMs}%`;
        };

        const cleanup = () => {
          document.removeEventListener("keydown", onKey, true);
          display_element.querySelectorAll(".bf-btn").forEach((b) => b.removeEventListener("pointerdown", onBtn));
          clearTimeout(timer); clearInterval(hud);
        };

        const finish = (resp) => {
          if (finished) return;
          finished = true;
          cleanup();
          const timedOut = resp.side === null;
          const turn = timedOut ? null : turnOf(resp.side, mapping);
          let points = 0, correct = null;
          if (!timedOut) {
            if (stim.type === "bistable") points = 1;
            else { correct = turn === stim.correctTurn; points = correct ? 1 : -1; }
          }
          // Percept A is upright after a 45 deg clockwise turn, percept B after an anticlockwise turn; mirroring the image
          // swaps them. Which button gives which turn depends on the block's mapping.
          let perceptCode = null;
          if (stim.type === "bistable" && !timedOut) perceptCode = turn === (stim.mirrored ? "ccw" : "cw") ? "A" : "B";
          const perceptLabel = perceptCode === "A" ? st.set.percept_a : perceptCode === "B" ? st.set.percept_b : null;
          if (!st.practice) {
            st.score += points; st.blockScore += points;
            if (stim.type !== "bistable") {   // controls drive the block-start and catch phases; a timeout counts as an error
              st.controlStreak = correct === true ? st.controlStreak + 1 : 0;
              if (st.phase === "main" && correct !== true) st.phase = "catch";
              else if (st.phase !== "main" && st.controlStreak >= (st.phase === "catch" ? CONFIG.catchStreak : CONFIG.startStreak)) st.phase = "main";
            }
          } else st.streak = correct === true ? st.streak + 1 : 0; // timeout or wrong turn resets the streak

          const data = {
            event: "flip_trial",
            block: st.blockIdx,
            practice: st.practice,
            trial_in_block: trialInBlock,
            trial_global: trialGlobal,
            seed: stim.seed,
            stim_set: CONFIG.stimSet,
            stim_type: stim.type,            // bistable | control_a (percept A) | control_b (percept B)
            stim_file: stim.file,
            mirrored: stim.mirrored,         // image flipped left-right
            correct_response: stim.correct || null, // button that makes a control upright: left | right | null (bistable)
            correct_turn: stim.correctTurn || null, // cw | ccw | null (bistable)
            response: resp.side,             // button: left | right | null (timeout)
            turn: turn,                      // rotation made: cw | ccw | null (timeout)
            button_mapping: mapping,         // standard (left = anticlockwise) | reversed (left = clockwise)
            phase: st.practice ? "training" : phase, // training | block_start | catch | main (at the time of this trial)
            control_streak: st.practice ? st.streak : st.controlStreak, // after this trial
            response_source: resp.source,    // key | pointer | null
            rt_ms: resp.rt,                  // from stimulus onset (post-paint estimate)
            timed_out: timedOut,
            timeout_reason: timedOut ? resp.reason : null,
            correct: correct,                // controls only
            percept_chosen: perceptLabel,    // bistable only: label of the percept made upright (e.g. duck | rabbit, vehicle | animal)
            percept_chosen_code: perceptCode, // bistable only: A (clockwise-turn percept) | B (counter-clockwise)
            points: points,
            score_total: st.score,
            block_score: st.blockScore,
            onset_epoch_ms: onsetEpoch,
            block_elapsed_ms: st.practice ? null : Math.round(onsetEpoch - st.blockStartEpoch),
            image_css_px: L.img,
            mobile_layout: L.mobile,
            landscape_layout: L.landscape,
            max_touch_points: navigator.maxTouchPoints,
            viewport_w: window.innerWidth,
            viewport_h: window.innerHeight,
            dpr: window.devicePixelRatio,
          };

          if (!timedOut) {
            rot.style.transition = CONFIG.rotateMs > 0 ? `transform ${CONFIG.rotateMs}ms ease-out` : "none";
            rot.style.transform = `translate(-50%, -50%) rotate(${turn === "cw" ? 45 : -45}deg)`;
          }
          if (CONFIG.trialFeedback) {
            flash.textContent = timedOut ? "Too slow" : st.practice ? (correct ? "Correct" : "Wrong")
              : points > 0 ? "+" + points : String(points);
            flash.className = timedOut || points < 0 ? "neg" : "pos";
            const sc = display_element.querySelector("#bf-score");
            if (sc) sc.textContent = st.score;
          }
          setTimeout(() => {
            display_element.querySelector("#bf-stage").innerHTML = "";
            setTimeout(() => resolve(data), CONFIG.itiMs);
          }, CONFIG.rotateMs + CONFIG.holdMs); // tilt, 100 ms later the image disappears, next trial follows
        };

        const respond = (side, source, ts) => {
          if (t0 === null || finished) return;
          let rt = ts - t0;
          if (!(rt >= 0)) rt = performance.now() - t0;
          finish({ side, source, rt: Math.round(rt * 10) / 10 });
        };
        const onKey = (e) => {
          if (e.repeat) return;
          if (e.key === "ArrowLeft") { e.preventDefault(); respond("left", "key", e.timeStamp); }
          else if (e.key === "ArrowRight") { e.preventDefault(); respond("right", "key", e.timeStamp); }
        };
        const onBtn = (e) => { e.preventDefault(); respond(e.currentTarget.dataset.side, "pointer", e.timeStamp); };

        document.addEventListener("keydown", onKey, true);
        display_element.querySelectorAll(".bf-btn").forEach((b) => {
          b.addEventListener("pointerdown", onBtn);
          b.addEventListener("contextmenu", (ev) => ev.preventDefault()); // no long-press menu on phones
        });

        const start = () => {
          // two animation frames: t0 is taken after the stimulus has been painted
          requestAnimationFrame(() => requestAnimationFrame(() => {
            t0 = performance.now();
            onsetEpoch = Date.now();
            const reason = deadline < CONFIG.maxTrialMs || CONFIG.maxTrialMs <= 0 ? "block_end" : "max_trial_ms";
            timer = setTimeout(() => finish({ side: null, source: null, rt: null, reason }), deadline);
            updateHud();
            hud = setInterval(updateHud, 100);
          }));
        };
        (img.decode ? img.decode() : Promise.resolve()).then(start, start);
      });
    }
  }
  BistableFlipPlugin.info = { name: "bistable-flip", version: "1.0.0", parameters: {}, data: {} };

  // ----------------------------------------------------------------- saving
  const jsPsych = initJsPsych({});
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function postToDrive(csv) {
    const body = JSON.stringify({ token: CONFIG.appsScriptToken, filename, data: csv });
    const headers = { "Content-Type": "text/plain;charset=utf-8" }; // simple request: no CORS preflight
    let lastErr = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const tm = ctl ? setTimeout(() => ctl.abort(), CONFIG.saveTimeoutMs) : null; // a stalled request must never block the experiment
        let j;
        try {
          const r = await fetch(CONFIG.appsScriptUrl, { method: "POST", headers, body, signal: ctl ? ctl.signal : undefined });
          j = await r.json();
        } finally { if (tm) clearTimeout(tm); }
        if (j && j.ok) return "ok";
        lastErr = (j && j.error) || "unknown error";
      } catch (e) {
        lastErr = String(e);
        if (e && e.name === "AbortError") { lastErr = "no answer within " + CONFIG.saveTimeoutMs / 1000 + " s"; await sleep(500); continue; }
        try { // some browsers/extensions block reading the redirected response: send blind (also time-limited)
          await Promise.race([fetch(CONFIG.appsScriptUrl, { method: "POST", mode: "no-cors", headers, body }), sleep(CONFIG.saveTimeoutMs)]);
          return "sent (unverified)";
        } catch (e2) { /* retry */ }
      }
      await sleep(800 * attempt);
    }
    return "FAILED: " + lastErr;
  }

  async function saveProgress() {
    const csv = jsPsych.data.get().csv();
    try { localStorage.setItem("bistable-flip-" + subjectId, csv); } catch (e) { /* ignore */ }
    if (CONFIG.appsScriptUrl) STATE.saveStatus = await postToDrive(csv);
    else STATE.saveStatus = CONFIG.dataPipeExperimentId ? "will be sent at the end" : "no remote saving configured";
  }

  // a save step that shows what is happening (a silent wait looked like a frozen page)
  const savingStep = () => ({
    type: jsPsychCallFunction, async: true,
    func: (done) => {
      jsPsych.getDisplayElement().innerHTML = '<p style="margin-top:30vh;font-size:20px">Saving your data&hellip;</p>';
      saveProgress().then(() => done(), () => done());
    },
  });

  function downloadLink() {
    const url = URL.createObjectURL(new Blob([jsPsych.data.get().csv()], { type: "text/csv" }));
    return `<a download="${filename}" href="${url}">download your data (CSV)</a>`;
  }

  // --------------------------------------------------------------- timeline
  // Scroll/zoom lock is only needed while the task runs; text screens must stay scrollable on small phones.
  const unlockPage = () => document.body.classList.remove("bf-mobile", "bf-landscape");
  // Text screens: a real "Continue" button (jsPsych button-response, works with touch and mouse);
  // the space bar clicks that button for keyboard users.
  const kb = (html, extra = {}) => {
    let onSpace = null;
    return {
      ...extra,
      type: jsPsychHtmlButtonResponse, stimulus: html, choices: ["Continue"],
      on_start: (t) => { unlockPage(); if (extra.on_start) extra.on_start(t); },
      on_load: () => {
        onSpace = (e) => {
          if (e.key !== " ") return;
          e.preventDefault();
          const btn = document.querySelector(".jspsych-btn");
          if (btn) btn.click();
        };
        document.addEventListener("keydown", onSpace);
      },
      on_finish: (d) => {
        if (onSpace) document.removeEventListener("keydown", onSpace);
        if (extra.on_finish) extra.on_finish(d);
      },
    };
  };

  function blockTimeline(blockIdx, practice) {
    const label = practice ? "Training" : `Block ${blockIdx} of ${CONFIG.nBlocks}`;
    const length = practice ? `until you get ${CONFIG.trainStreak} in a row right` : `${CONFIG.blockSeconds} seconds`;
    const mapping = mappingForBlock(blockIdx);
    const changed = CONFIG.swapMapping && blockIdx >= 2;   // with ?swap=1 the mapping changes at every scored block from block 2 on
    const begin = () => {
      STATE.blockIdx = blockIdx; STATE.practice = practice; STATE.trialInBlock = 0; STATE.blockScore = 0; STATE.streak = 0;
      STATE.mapping = mapping; STATE.phase = practice ? "training" : CONFIG.startStreak > 0 ? "block_start" : "main"; STATE.controlStreak = 0;
    };
    const mapNote = changed
      ? `<p class="bf-warn"><b>Attention: the buttons ${mapping === "reversed" ? "are now REVERSED" : "are back to normal"}.</b></p>`
      : CONFIG.swapMapping && !practice && blockIdx === 1 ? `<p class="bf-small">Same buttons as in the training.</p>` : "";
    return [
      kb(`<h2>${label}</h2>${mapNote}${mappingHtml(mapping)}<p>${length}</p><p>Press <b>space</b> or tap Continue to start.</p>`, { on_start: begin }),
      {
        type: jsPsychHtmlKeyboardResponse, stimulus: "<h1>Get ready</h1>", choices: "NO_KEYS", trial_duration: 1200,
        on_finish: () => { STATE.blockStart = performance.now(); STATE.blockStartEpoch = Date.now(); },
      },
      {
        timeline: [{ type: BistableFlipPlugin }],
        loop_function: () =>
          practice ? STATE.streak < CONFIG.trainStreak && STATE.trialInBlock < CONFIG.maxTrainingTrials
                   : performance.now() - STATE.blockStart < STATE.blockMs,
      },
      ...(practice
        ? [
            { // never reached the streak: save what we have and stop (no scored blocks)
              type: jsPsychCallFunction, async: true,
              func: (done) => saveProgress().then(() => {
                if (STATE.streak < CONFIG.trainStreak)
                  jsPsych.abortExperiment("<p>Training was not completed. Thank you for taking part.</p>");
                done();
              }),
            },
            kb("<h2>Training done</h2><p>Now the real task begins. Press <b>space</b> or tap Continue.</p>"),
          ]
        : [
            savingStep(),
            kb(() => `<h2>${label} finished</h2><p>Block score: <b>${STATE.blockScore}</b> &nbsp; Total: <b>${STATE.score}</b></p>
                <p class="bf-small">Data saving: ${STATE.saveStatus}</p>
                <p>${blockIdx < CONFIG.nBlocks ? "Take a short break, then press <b>space</b> or tap Continue for the next block." : "Press <b>space</b> or tap Continue to finish."}</p>`),
          ]),
    ];
  }

  async function main() {
    let setJson;
    try {
      const resp = await fetch(`stimuli/${CONFIG.stimSet}.json`);
      if (!resp.ok) throw new Error(resp.status);
      setJson = await resp.json();
    } catch (e) {
      document.body.innerHTML = `<p style="padding:2em">Unknown stimulus set "${CONFIG.stimSet}".</p>`;
      return;
    }
    STATE.stimuli = setJson.items;
    STATE.set = { name: setJson.name, percept_a: setJson.percept_a, percept_b: setJson.percept_b };
    const images = [];
    STATE.stimuli.forEach((s) => [s.bistable, s.control_a, s.control_b].filter(Boolean).forEach((f) => images.push(`stimuli/${CONFIG.stimSet}/${f}`)));

    const cleanPseudo = (v) => String(v || "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
    let pseudo = "";
    try { pseudo = cleanPseudo(localStorage.getItem("bistable-flip-pseudo")); } catch (e) { /* ignore */ }
    const pseudoScreen = {
      type: jsPsychHtmlButtonResponse, choices: ["Continue"],
      stimulus: `<h2>Welcome</h2><p>Please enter a <b>pseudonym</b> (letters, digits, - or _).<br>Use the same one every time you take part.</p>
        <p><input id="bf-pseudo" type="text" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false"
            style="font-size:22px;padding:8px 12px;width:240px;border:2px solid #1f2937;border-radius:10px" value="${pseudo}"></p>
        <p class="bf-small">Only this pseudonym and your answers are stored.</p>`,
      on_load: () => {
        const inp = document.getElementById("bf-pseudo"), btn = document.querySelector(".jspsych-btn");
        const upd = () => { pseudo = cleanPseudo(inp.value); btn.disabled = pseudo.length === 0; };
        inp.addEventListener("input", upd); inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && pseudo) btn.click(); });
        upd(); inp.focus();
      },
      on_finish: (d) => {
        try { localStorage.setItem("bistable-flip-pseudo", pseudo); } catch (e) { /* ignore */ }
        subjectId = pseudo; filename = `${pseudo}_${stamp}.csv`;
        jsPsych.data.addProperties({ subject_id: subjectId, pseudonym: pseudo, session_id: sessionId, filename });
        d.event = "pseudonym";
      },
    };
    const timeline = [
      ...(urlId ? [] : [pseudoScreen]),
      { type: jsPsychPreload, images, message: "<p>Loading images…</p>" },
      {
        type: jsPsychCallFunction, func: () => {},
        data: {
          event: "session_info", stim_set: CONFIG.stimSet, percept_a: STATE.set.percept_a, percept_b: STATE.set.percept_b,
          session_seed: sessionSeed, start_iso: startIso, filename,
          user_agent: navigator.userAgent, screen_w: screen.width, screen_h: screen.height,
          config_json: JSON.stringify({ ...CONFIG, appsScriptToken: undefined }),
        },
        on_finish: (d) => { d.filename = filename; },   // the pseudonym (if any) is known by now
      },
      kb(`<h2>Turn it upright</h2>
        <p>Each picture is tilted. Put it <b>upright</b> as fast as you can:</p>
        <p>Two buttons (or the <b>&larr;</b> / <b>&rarr;</b> keys) turn the picture 45&deg;, one clockwise, the other anticlockwise:</p>
        ${mappingHtml("standard")}
        <p>The blue arrow on each button shows how the picture will turn.</p>
        ${CONFIG.swapMapping ? "<p><b>Careful:</b> in some blocks the two buttons swap roles. You will be told before each block.</p>" : ""}
        <p>You collect points: try to get as many as possible.</p>
        <p>First comes a short training.</p>`),
      ...blockTimeline(0, true),
    ];
    for (let b = 1; b <= CONFIG.nBlocks; b++) timeline.push(...blockTimeline(b, false));


    if (CONFIG.dataPipeExperimentId && typeof jsPsychPipe !== "undefined") {
      timeline.push({
        type: jsPsychPipe, action: "save", experiment_id: CONFIG.dataPipeExperimentId,
        filename, data_string: () => jsPsych.data.get().csv(),
      });
    }
    timeline.push({
      type: jsPsychHtmlButtonResponse, choices: ["Close"], on_start: unlockPage,
      stimulus: () => `<h2>Thank you!</h2><p>Your final score: <b>${STATE.score}</b></p>
        <p id="bf-final-status" class="bf-status-warn">Data saving: in progress&hellip;</p>
        <p class="bf-small">If saving fails, please <span id="bf-final-dl">${downloadLink()}</span> and send it to the experimenter.</p>`,
      on_load: () => {
        saveProgress().then(() => {
          const el = document.getElementById("bf-final-status");
          if (el) { el.textContent = "Data saving: " + STATE.saveStatus; el.className = /^(ok|sent)/.test(STATE.saveStatus) ? "bf-status-ok" : "bf-status-warn"; }
          const dl = document.getElementById("bf-final-dl"); if (dl) dl.innerHTML = downloadLink(); // includes everything
        });
      },
    });

    jsPsych.data.addProperties({ subject_id: subjectId, session_id: sessionId });
    jsPsych.run(timeline);
  }

  window.__bistableFlip = { computeLayout, nextStimulus, STATE, CONFIG, BistableFlipPlugin, mulberry32 }; // test hook
  main();
})();
