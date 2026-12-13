// Attentional blink with bistable duck/rabbit anagrams (diamond view). Same design as attentional-blink-things.js:
// a 20-frame RSVP stream (100 ms per frame), two intact targets (T1, T2) at a given lag, all other frames tile-scrambled masks,
// then 6 candidates (T1, T2, 4 foils) from which the two targets are selected.
// Differences: images and masks come from a bistable-flip stimulus set (stimuli/<set>.json, 364 px diamonds); masks are the bistable
// images of a reserved pool cut into grid x grid tiles in the picture's own (upright) frame, shuffled, and shown as a diamond again;
// each target is mirrored on half of the trials (shown the same way among the candidates); data are also saved to Google Drive.
// URL options: ?set=duck_rabbit &trials=50 &lags=1,2,8 &frame_ms=100 &frames=20 &mask_pool=30 &grid=10 &participant=<id>
const params = new URLSearchParams(window.location.search);
const num = (k, d) => (params.has(k) && Number.isFinite(+params.get(k)) ? +params.get(k) : d);
const CFG = {
  set: (params.get('set') || 'duck_rabbit').replace(/[^A-Za-z0-9_-]/g, ''),
  nTrials: num('trials', 50),
  lags: (params.get('lags') || '1,2,8').split(',').map(Number).filter((x) => Number.isFinite(x) && x > 0),
  frameMs: num('frame_ms', 100),
  nFrames: num('frames', 20),
  maskPool: num('mask_pool', 30),
  grid: num('grid', 10),
  participant: (params.get('participant') || params.get('pid') || 'anon').replace(/[^A-Za-z0-9_-]/g, '_'),
  appsScriptUrl: params.get('drive') || 'https://script.google.com/macros/s/AKfycbwXe0Qpm7_2WNLc-dEEL3eltLl7n5ZCD7IKGCFtPtSrYcw9c_Y5JPQc-VK7MNuTAOUrfQ/exec',
  appsScriptToken: params.get('token') || 'token_bistable_flip_google_app_script_iccOuUHVMmBVJKuEmYyujzvgjblHXroT',
};
const SET_URL = `bistable-flip/stimuli/${CFG.set}.json`;
const IMG_DIR = `bistable-flip/stimuli/${CFG.set}`;
const SESSION_STAMP = (() => { const n = new Date(), p = (x) => `${x}`.padStart(2, '0'); return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}-${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}`; })();

const startButton = document.getElementById('start-button');
const stopButton = document.getElementById('stop-button');
const downloadCsvButton = document.getElementById('download-csv');
const downloadJsonButton = document.getElementById('download-json');
const stimulusStatus = document.getElementById('stimulus-status');
const progressStatus = document.getElementById('progress-status');
const messageArea = document.getElementById('message-area');
const jspsychContainer = document.getElementById('jspsych-target');

const jsPsych = initJsPsych({
  display_element: 'jspsych-target',
  show_progress_bar: true,
  auto_update_progress_bar: false,
  on_finish: () => finalizeSession('complete')
});

let allTrials = [];
let experimentRunning = false;
let completedTrials = 0;
let totalTrials = 0;

function formatTimestamp() {
  const now = new Date();
  const pad = (n) => `${n}`.padStart(2, '0');
  return [
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`,
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  ].join('-');
}

function setStatus(text, type = 'info') {
  messageArea.textContent = text;
  messageArea.className = type === 'error' ? 'error-message' : type === 'success' ? 'completion-message' : '';
}

function joinPath(base, filename) {
  return `${base}/${encodeURIComponent(filename)}`;
}

function chooseRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffleInPlace(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

async function loadManifest() {
  const response = await fetch(SET_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Unknown stimulus set "${CFG.set}" (${response.status})`);
  }
  const set = await response.json();
  return { neutral_images: set.items.filter((e) => e.bistable).map((e) => e.bistable), set };
}

// Tile mask in the diamond view: the diamond is turned back upright (+45 deg) into the original square picture, cut into grid x grid
// tiles, the tiles are shuffled, and the scrambled square is turned -45 deg again onto a white canvas of the diamond's size.
function generateShuffledMask(imageSrc) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      const D = img.naturalWidth, S = Math.round(D / Math.SQRT2), g = CFG.grid, t = S / g;
      const sq = document.createElement('canvas'); sq.width = S; sq.height = S;
      const q = sq.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, S, S);
      q.translate(S / 2, S / 2); q.rotate(Math.PI / 4); q.drawImage(img, -D / 2, -D / 2); q.setTransform(1, 0, 0, 1, 0, 0);
      const tiles = [];
      for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) tiles.push({ x, y });
      shuffleInPlace(tiles);
      const sc = document.createElement('canvas'); sc.width = S; sc.height = S; const c = sc.getContext('2d');
      let i = 0;
      for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) { const s0 = tiles[i++]; c.drawImage(sq, s0.x * t, s0.y * t, t, t, x * t, y * t, t, t); }
      const out = document.createElement('canvas'); out.width = D; out.height = D; const o = out.getContext('2d');
      o.fillStyle = '#fff'; o.fillRect(0, 0, D, D);
      o.translate(D / 2, D / 2); o.rotate(-Math.PI / 4); o.drawImage(sc, -S / 2, -S / 2);
      resolve(out.toDataURL());
    };
    img.onerror = () => reject(new Error('Failed to load image for masking.'));
    img.src = imageSrc;
  });
}

async function buildTrials(manifest) {
  const neutralFiles = manifest['neutral_images'] || [];
  const trials = [];

  if (neutralFiles.length < CFG.maskPool + 6) {
    throw new Error('Not enough images in the set to generate trials.');
  }

  // Pre-generate a pool of 50 shuffled masks to reuse as distractors
  stimulusStatus.textContent = 'Generating distractor masks...';
  const shuffledFiles = shuffleInPlace([...neutralFiles]);
  const maskPoolFiles = shuffledFiles.slice(0, CFG.maskPool);
  let completedMasks = 0;
  const maskPoolUrls = await Promise.all(maskPoolFiles.map(async (filename) => {
    const path = joinPath(IMG_DIR, filename);
    const dataUrl = await generateShuffledMask(path);
    completedMasks++;
    if (completedMasks % 5 === 0) {
      stimulusStatus.textContent = `Generating distractor masks (${completedMasks}/${maskPoolFiles.length})...`;
    }
    return dataUrl;
  }));

  // Generate trials (e.g. 50 trials)
  const numTrials = CFG.nTrials;
  const trialImages = shuffledFiles.slice(CFG.maskPool); // images never used for masks

  // Lags and possible T1 positions
  const possibleT1Positions = [2, 3, 4]; // Frame 3, 4, or 5 (0-indexed)
  const possibleLags = CFG.lags;

  for (let i = 0; i < numTrials; i++) {
    // Pick T1 and T2 images
    const t1Filename = chooseRandom(trialImages);
    let t2Filename;
    do {
      t2Filename = chooseRandom(trialImages);
    } while (t2Filename === t1Filename);

    // Pick 4 distractor images for the response screen
    const responseDistractors = [];
    while (responseDistractors.length < 4) {
      const d = chooseRandom(trialImages);
      if (d !== t1Filename && d !== t2Filename && !responseDistractors.includes(d)) {
        responseDistractors.push(d);
      }
    }

    const t1Position = chooseRandom(possibleT1Positions);
    const lag = possibleLags[i % possibleLags.length]; // equal numbers of trials per lag (trial order shuffled below)
    const t1Mirrored = Math.random() < 0.5, t2Mirrored = Math.random() < 0.5;
    const t2Position = t1Position + lag;

    // Build the stream of 20 items
    const stream = [];
    for (let f = 0; f < CFG.nFrames; f++) {
      if (f === t1Position) {
        stream.push({ type: 't1', src: joinPath(IMG_DIR, t1Filename), filename: t1Filename, mirrored: t1Mirrored });
      } else if (f === t2Position) {
        stream.push({ type: 't2', src: joinPath(IMG_DIR, t2Filename), filename: t2Filename, mirrored: t2Mirrored });
      } else {
        stream.push({ type: 'distractor', src: chooseRandom(maskPoolUrls), mirrored: false });
      }
    }

    // Build response choices
    const choices = [
      { type: 't1', src: joinPath(IMG_DIR, t1Filename), filename: t1Filename, mirrored: t1Mirrored },
      { type: 't2', src: joinPath(IMG_DIR, t2Filename), filename: t2Filename, mirrored: t2Mirrored },
      ...responseDistractors.map(d => ({ type: 'distractor', src: joinPath(IMG_DIR, d), filename: d, mirrored: Math.random() < 0.5 }))
    ];
    shuffleInPlace(choices);

    trials.push({
      t1Position,
      t2Position,
      lag,
      stream,
      choices,
      t1Filename,
      t2Filename,
      t1Mirrored,
      t2Mirrored
    });
  }

  shuffleInPlace(trials);
  return trials;
}

const decodedImageCache = new Map();

async function ensureImageDecoded(src) {
  if (src.startsWith('data:')) return src;
  if (decodedImageCache.has(src)) {
    return decodedImageCache.get(src);
  }

  const decoded = await new Promise((resolve, reject) => {
    const img = new Image();
    img.src = src;
    img.decoding = 'sync';
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch (error) {
        console.warn('Image decode warning for', src, error);
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to decode image: ${src}`));
  });

  decodedImageCache.set(src, decoded);
  return decoded;
}

async function preloadImages(trials) {
  const images = new Set();
  for (const trial of trials) {
    images.add(trial.stream[trial.t1Position].src);
    images.add(trial.stream[trial.t2Position].src);
    for (const choice of trial.choices) {
      images.add(choice.src);
    }
  }
  const imageList = Array.from(images);
  await jsPsych.pluginAPI.preloadImages(imageList);
  await Promise.all(imageList.map((src) => ensureImageDecoded(src).catch((error) => console.error(error))));
}

function buildTimeline(trials) {
  let index = 0;
  const timeline = [];

  const fixation = {
    type: jsPsychHtmlKeyboardResponse,
    stimulus: '<div style="font-size: 60px; color: white;">+</div>',
    choices: 'NO_KEYS',
    trial_duration: 500,
    post_trial_gap: 0
  };

  trials.forEach((trial) => {
    index += 1;
    const trialIndex = index;

    timeline.push(fixation);

    // RSVP Stream
    const rsvpNode = {
      type: jsPsychHtmlKeyboardResponse,
      stimulus: `
        <div class="rsvp-trial">
          <div class="rsvp-stage">
            <div class="rsvp-reference-phase">
              <div class="rsvp-reference-frame" id="stimulus-frame">
                <img id="rsvp-image" src="${trial.stream[0].src}" class="${trial.stream[0].mirrored ? 'mirrored' : ''}" alt="RSVP stimulus" />
              </div>
            </div>
          </div>
        </div>
      `,
      choices: 'NO_KEYS',
      trial_duration: CFG.nFrames * CFG.frameMs,
      post_trial_gap: 0,
      on_load: () => {
        const imgElement = document.getElementById('rsvp-image');
        let currentFrame = 0;
        const totalFrames = CFG.nFrames;

        const nextFrame = () => {
          currentFrame++;
          if (currentFrame < totalFrames) {
            imgElement.src = trial.stream[currentFrame].src;
            imgElement.className = trial.stream[currentFrame].mirrored ? 'mirrored' : '';
            window.setTimeout(nextFrame, CFG.frameMs);
          }
        };
        window.setTimeout(nextFrame, CFG.frameMs);
      }
    };
    timeline.push(rsvpNode);

    // Response Node
    const choiceButtons = trial.choices.map((choice, i) => {
      return `<button type="button" class="afc-choice" data-index="${i}" data-filename="${choice.filename}"><img src="${choice.src}" class="${choice.mirrored ? 'mirrored' : ''}" alt="Option ${i}" /></button>`;
    });

    const responseNode = {
      type: jsPsychHtmlButtonResponse,
      stimulus: `
        <div class="rsvp-trial">
          <div class="rsvp-instructions">Select the two intact pictures you saw. The order does not matter.</div>
          <div class="afc-choice-phase is-active">
            ${choiceButtons.join('')}
          </div>
          <div style="margin-top: 24px;">
            <button id="thats-it-btn" class="primary" style="font-size: 1.1rem; padding: 12px 24px;">That's it</button>
          </div>
        </div>
      `,
      choices: [],
      margin_vertical: '0px',
      margin_horizontal: '0px',
      data: {
        task: 'attentional-blink-bistable',
        trial_number: trialIndex,
        stim_set: CFG.set,
        participant: CFG.participant,
        frame_ms: CFG.frameMs,
        t1_filename: trial.t1Filename,
        t2_filename: trial.t2Filename,
        t1_mirrored: trial.t1Mirrored,
        t2_mirrored: trial.t2Mirrored,
        foils: trial.choices.filter((c) => c.type === 'distractor').map((c) => c.filename).join(';'),
        t1_position: trial.t1Position,
        t2_position: trial.t2Position,
        lag: trial.lag
      },
      on_load: () => {
        const buttons = document.querySelectorAll('.afc-choice');
        const submitBtn = document.getElementById('thats-it-btn');
        let selectionOrder = [];

        const updateSelectionVisuals = () => {
          buttons.forEach((btn, idx) => {
            btn.classList.remove('selected');
            const pos = selectionOrder.indexOf(idx);
            if (pos !== -1) {
              btn.classList.add('selected');
            }
          });
        };

        const finishTrial = () => {
          buttons.forEach(b => b.disabled = true);
          if (submitBtn) submitBtn.disabled = true;

          const choice1 = selectionOrder.length > 0 ? trial.choices[selectionOrder[0]] : null;
          const choice2 = selectionOrder.length > 1 ? trial.choices[selectionOrder[1]] : null;

          const selectedFilenames = [
            choice1 ? choice1.filename : null,
            choice2 ? choice2.filename : null
          ].filter(Boolean);

          const correct1 = selectedFilenames.includes(trial.t1Filename);
          const correct2 = selectedFilenames.includes(trial.t2Filename);

          jsPsych.finishTrial({
            selected_1: choice1 ? choice1.filename : null,
            selected_2: choice2 ? choice2.filename : null,
            correct_1: correct1,
            correct_2: correct2,
            both_correct: correct1 && correct2,
            rt: performance.now() - responseNode._startTime
          });
        };

        if (submitBtn) {
          submitBtn.addEventListener('click', (e) => {
            e.preventDefault();
            finishTrial();
          });
        }

        buttons.forEach((btn, idx) => {
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            const pos = selectionOrder.indexOf(idx);
            if (pos !== -1) {
              // Deselect if already selected
              selectionOrder.splice(pos, 1);
            } else {
              if (selectionOrder.length < 2) {
                selectionOrder.push(idx);
              }
            }
            updateSelectionVisuals();

            if (selectionOrder.length === 2) {
              finishTrial();
            }
          });
        });
        responseNode._startTime = performance.now();
      },
      post_trial_gap: () => 800 + Math.floor(Math.random() * 1200) // 800ms to 2000ms ITI
    };

    timeline.push(responseNode);
  });

  return timeline;
}

function updateProgress() {
  progressStatus.textContent = `Trials completed: ${completedTrials} / ${totalTrials}`;
  downloadCsvButton.disabled = jsPsych.data.get().count() === 0;
  downloadJsonButton.disabled = downloadCsvButton.disabled;
}

function download(type) {
  const stamp = formatTimestamp();
  const filename = `bistable-attentional-blink-${stamp}.${type}`;
  const mime = type === 'csv' ? 'text/csv' : 'application/json';
  const payload = type === 'csv' ? jsPsych.data.get().csv() : jsPsych.data.get().json(true);
  const blob = new Blob([payload], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function saveToDrive() {
  const data = jsPsych.data.get().filter({ task: 'attentional-blink-bistable' });
  if (data.count() === 0) return 'nothing to save';
  const body = JSON.stringify({ token: CFG.appsScriptToken, filename: `ab-bistable_${CFG.participant}_${SESSION_STAMP}.csv`, data: data.csv() });
  for (let a = 1; a <= 3; a++) {
    try {
      const r = await fetch(CFG.appsScriptUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
      const j = await r.json(); if (j && j.ok) return 'saved to Google Drive';
    } catch (e) {
      try { await fetch(CFG.appsScriptUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body }); return 'sent to Google Drive (unverified)'; } catch (e2) { /* retry */ }
    }
    await new Promise((res) => setTimeout(res, 800 * a));
  }
  return 'saving FAILED: please download the CSV';
}

function finalizeSession(status) {
  experimentRunning = false;
  saveToDrive().then((msg) => setStatus(`${status === 'complete' ? 'Experiment finished.' : 'Experiment stopped.'} Data: ${msg}. You may also download your data.`, status === 'complete' ? 'success' : 'info'));
  if (status === 'complete') {
    jspsychContainer.classList.remove('active');
    const display = jsPsych.getDisplayElement();
    if (display) {
      display.innerHTML = '';
    }
  } else {
    jspsychContainer.classList.add('active');
  }
  stopButton.disabled = true;
  startButton.disabled = false;
  startButton.textContent = 'Restart experiment';
  setStatus(status === 'complete' ? 'Experiment finished. You may download your data.' : 'Experiment stopped. You may download your data.', status === 'complete' ? 'success' : 'info');
}

async function prepare() {
  try {
    stimulusStatus.textContent = 'Loading stimulus manifest…';
    const manifest = await loadManifest();
    stimulusStatus.textContent = 'Building trials…';
    const trials = await buildTrials(manifest);
    if (trials.length === 0) {
      throw new Error('No trials could be generated.');
    }

    allTrials = trials;
    totalTrials = trials.length;
    progressStatus.textContent = `Trials prepared: ${totalTrials}`;

    stimulusStatus.textContent = 'Preloading target images…';
    await preloadImages(trials);

    stimulusStatus.textContent = 'Stimuli ready. Press Start to begin.';
    startButton.disabled = false;
    startButton.textContent = 'Start experiment';
    downloadCsvButton.disabled = jsPsych.data.get().count() === 0;
    downloadJsonButton.disabled = downloadCsvButton.disabled;
  } catch (error) {
    console.error(error);
    stimulusStatus.textContent = 'Could not prepare the experiment.';
    setStatus(error.message || 'Unknown error', 'error');
  }
}

startButton.addEventListener('click', () => {
  if (allTrials.length === 0) {
    setStatus('Stimuli are not ready yet.', 'error');
    return;
  }
  jsPsych.data.reset();
  completedTrials = 0;
  updateProgress();
  // Shuffle trial order before running
  const trialOrder = jsPsych.randomization.shuffle(allTrials.slice());
  const timeline = buildTimeline(trialOrder);
  setStatus('');
  jspsychContainer.classList.add('active');
  startButton.disabled = true;
  stopButton.disabled = false;
  experimentRunning = true;

  // Update progress after each trial completes (the response node)
  jsPsych.opts.on_data_update = (data) => {
    if (data.task === 'attentional-blink-bistable') {
      completedTrials += 1;
      jsPsych.setProgressBar(completedTrials / totalTrials);
      updateProgress();
    }
  };

  jsPsych.run(timeline);
});

stopButton.addEventListener('click', () => {
  if (!experimentRunning) return;
  jsPsych.endExperiment('Experiment stopped early. You may close this window or download your data below.');
  finalizeSession('stopped');
});

downloadCsvButton.addEventListener('click', () => {
  if (!downloadCsvButton.disabled) download('csv');
});

downloadJsonButton.addEventListener('click', () => {
  if (!downloadJsonButton.disabled) download('json');
});

prepare();
