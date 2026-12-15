// Attentional blink with bistable anagrams of four animals (duck, rabbit, cat, squirrel), all in the 45-degree diamond view.
// Each trial: fixation, then a rapid stream of `frames` pictures (default 20, 100 ms each). Two are targets (T1 at position 3-5,
// T2 `lag` positions later); all others are tile masks (bistable pictures of a reserved pool cut into grid x grid tiles in their
// upright frame, shuffled, turned back into a diamond). T1 and T2 come from category pairs with NO animal in common
// (duck/rabbit + cat/squirrel, duck/cat + rabbit/squirrel, duck/squirrel + rabbit/cat), so every reported animal can be attributed
// to one target. A target is a bistable picture of its pair, or (p_control) an unambiguous single-animal control.
// Report: four fixed pictures, one per animal, always the same; the participant taps every animal seen in the stream (0 to 4:
// both animals of a bistable picture can be reported).
// Phones first: one full-screen view, no scrolling; the stream is drawn on a canvas timed in display refreshes (requestAnimationFrame)
// and the measured duration of every picture is saved.
// URL: ?set=ab_multi &trials=54 &practice=4 &lags=1,2,8 &p_control=0.25 &frame_ms=100 &frames=20 &mask_pool=30 &grid=10 &participant=<id>
(function () {
  "use strict";
  const P = new URLSearchParams(location.search);
  const num = (k, d) => (P.has(k) && Number.isFinite(+P.get(k)) ? +P.get(k) : d);
  const CFG = {
    set: (P.get("set") || "ab_multi").replace(/[^A-Za-z0-9_-]/g, ""),
    nTrials: num("trials", 54),
    nPractice: num("practice", 4),
    lags: (P.get("lags") || "1,2,8").split(",").map(Number).filter((x) => Number.isInteger(x) && x > 0),
    pControl: num("p_control", 0.25),
    frameMs: num("frame_ms", 100),
    nFrames: num("frames", 20),
    maskPool: num("mask_pool", 30),
    grid: num("grid", 10),
    breakEvery: num("break_every", 27),
    saveEvery: num("save_every", 9),
    appsScriptUrl: P.get("drive") || "https://script.google.com/macros/s/AKfycbwXe0Qpm7_2WNLc-dEEL3eltLl7n5ZCD7IKGCFtPtSrYcw9c_Y5JPQc-VK7MNuTAOUrfQ/exec",
    appsScriptToken: P.get("token") || "token_bistable_flip_google_app_script_iccOuUHVMmBVJKuEmYyujzvgjblHXroT",
  };
  const ROOT = "bistable-flip/stimuli/";
  const COMBOS = [["duck_rabbit", "cat_squirrel"], ["duck_cat", "rabbit_squirrel"], ["duck_squirrel", "rabbit_cat"]];
  const app = document.getElementById("app"), hud = document.getElementById("hud");
  const stamp = (() => { const n = new Date(), p = (x) => `${x}`.padStart(2, "0"); return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}-${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}`; })();
  const sessionId = Math.random().toString(36).slice(2, 10);
  let participant = (P.get("participant") || P.get("pid") || "").replace(/[^A-Za-z0-9_-]/g, "");
  let ANIMALS = ["duck", "rabbit", "cat", "squirrel"];
  const rows = [];
  let saveStatus = "not saved yet";

  // ------------------------------------------------------------------ helpers
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const animalsOf = (it) => (it.type === "control" ? [it.animal] : [it.a, it.b]);
  function page(html, btn, onGo) {
    app.innerHTML = `<div class="page">${html}${btn ? `<button class="go" id="go">${btn}</button>` : ""}</div>`;
    if (btn) document.getElementById("go").onclick = onGo;
  }
  const waitClick = (id) => new Promise((res) => document.getElementById(id).addEventListener("click", res, { once: true }));
  function loadImage(src) {
    return new Promise((res, rej) => {
      const im = new Image(); im.decoding = "async";
      im.onload = async () => { try { if (im.decode) await im.decode(); } catch (e) { /* ignore */ } res(im); };
      im.onerror = () => rej(new Error("could not load " + src)); im.src = src;
    });
  }
  // tile mask in the diamond view: back upright (+45 deg), grid x grid tiles shuffled, then -45 deg onto a white diamond canvas
  function tileMask(img) {
    const D = img.naturalWidth, S = Math.round(D / Math.SQRT2), g = CFG.grid, t = S / g;
    const sq = document.createElement("canvas"); sq.width = S; sq.height = S;
    const q = sq.getContext("2d"); q.fillStyle = "#fff"; q.fillRect(0, 0, S, S);
    q.translate(S / 2, S / 2); q.rotate(Math.PI / 4); q.drawImage(img, -D / 2, -D / 2);
    const order = shuffle([...Array(g * g).keys()]);
    const sc = document.createElement("canvas"); sc.width = S; sc.height = S; const c = sc.getContext("2d");
    order.forEach((src, k) => { c.drawImage(sq, (src % g) * t, Math.floor(src / g) * t, t, t, (k % g) * t, Math.floor(k / g) * t, t, t); });
    const out = document.createElement("canvas"); out.width = D; out.height = D; const o = out.getContext("2d");
    o.fillStyle = "#fff"; o.fillRect(0, 0, D, D); o.translate(D / 2, D / 2); o.rotate(-Math.PI / 4); o.drawImage(sc, -S / 2, -S / 2);
    return out;
  }
  async function measureRefresh() {
    const ts = []; let last = await raf();
    for (let i = 0; i < 40; i++) { const t = await raf(); ts.push(t - last); last = t; }
    ts.sort((a, b) => a - b); return ts[Math.floor(ts.length / 2)];
  }

  // ------------------------------------------------------------------ saving
  const HEAD = ["participant", "session_id", "set", "trial", "practice", "lag", "t1_pos", "t2_pos",
    "t1_id", "t1_pair", "t1_type", "t1_animal", "t1_mirrored", "t2_id", "t2_pair", "t2_type", "t2_animal", "t2_mirrored",
    "reported", "rep_duck", "rep_rabbit", "rep_cat", "rep_squirrel", "n_reported",
    "t1_seen", "t1_both", "t1_reported", "t2_seen", "t2_both", "t2_reported", "t1_control_correct", "t2_control_correct",
    "rt_ms", "frame_ms_target", "refresh_ms", "refreshes_per_item", "t1_ms", "t2_ms", "mean_item_ms", "max_item_dev_ms", "stream_ms",
    "hidden_during_stream", "screen", "dpr", "user_agent", "time_iso"];
  const csv = () => { const q = (v) => { v = v === undefined || v === null ? "" : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    return [HEAD.join(",")].concat(rows.map((r) => HEAD.map((h) => q(r[h])).join(","))).join("\n"); };
  const fileName = () => `ab-animals_${participant || "anon"}_${stamp}.csv`;
  async function save() {
    const data = csv(); try { localStorage.setItem("ab-animals-" + fileName(), data); } catch (e) { /* full */ }
    const body = JSON.stringify({ token: CFG.appsScriptToken, filename: fileName(), data }), headers = { "Content-Type": "text/plain;charset=utf-8" };
    for (let a = 1; a <= 3; a++) {
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 15000);
        const r = await fetch(CFG.appsScriptUrl, { method: "POST", headers, body, signal: ctl.signal }); clearTimeout(to);
        const j = await r.json(); if (j && j.ok) { saveStatus = "saved"; return; }
      } catch (e) {
        try { await fetch(CFG.appsScriptUrl, { method: "POST", mode: "no-cors", headers, body }); saveStatus = "sent (unverified)"; return; } catch (e2) { /* retry */ }
      }
      await sleep(800 * a);
    }
    saveStatus = "SAVE FAILED (use the download link)";
  }

  // ------------------------------------------------------------------ trials
  // targets are drawn per pair from the least-used pictures first (some pairs have few pictures)
  function makePicker(items) {
    const use = new Map();
    return (pair, type, animal) => {
      const pool = items.filter((e) => e.pair === pair && e.type === type && (!animal || e.animal === animal));
      if (!pool.length) return null;
      const m = Math.min(...pool.map((e) => use.get(e.id) || 0)), best = pool.filter((e) => (use.get(e.id) || 0) === m);
      const e = pick(best); use.set(e.id, (use.get(e.id) || 0) + 1); return e;
    };
  }
  // control of one animal of the pair: the pair's own controls if any (duck/rabbit), else the single-animal drawings ("animal" pair)
  function target(take, pair) {
    if (Math.random() < CFG.pControl) {
      const [a, b] = pair.split("_"), an = pick([a, b]);
      const c = take(pair, "control", an) || take("single", "control", an) || take("duck_rabbit", "control", an);
      if (c) return { ...c, a, b };
    }
    return take(pair, "bistable");
  }
  function makeTrials(take, n, practice) {
    const T = [];
    for (let i = 0; i < n; i++) {
      const combo = COMBOS[i % COMBOS.length], lag = practice ? [8, 2, 8, 1][i % 4] : CFG.lags[Math.floor(i / COMBOS.length) % CFG.lags.length];
      const [p1, p2] = Math.random() < 0.5 ? combo : [combo[1], combo[0]];
      const t1Pos = 2 + Math.floor(Math.random() * 3);
      T.push({ practice, lag, t1Pos, t2Pos: t1Pos + lag, t1: target(take, p1), t2: target(take, p2), t1Mir: Math.random() < 0.5, t2Mir: Math.random() < 0.5 });
    }
    return practice ? T : shuffle(T);
  }

  // ------------------------------------------------------------------ stream
  const stageSize = () => Math.floor(Math.min(innerWidth * 0.94, innerHeight * 0.72, 520));
  function drawItem(ctx, S, item) {
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, S, S);
    if (!item) return;
    if (item.cross) { ctx.fillStyle = "#111"; const w = Math.max(2, S * 0.012), l = S * 0.05; ctx.fillRect(S / 2 - l, S / 2 - w / 2, 2 * l, w); ctx.fillRect(S / 2 - w / 2, S / 2 - l, w, 2 * l); return; }
    ctx.save(); if (item.mir) { ctx.translate(S, 0); ctx.scale(-1, 1); } ctx.drawImage(item.img, 0, 0, S, S); ctx.restore();
  }
  async function runStream(tr, IMG, masks, refresh) {
    const S = stageSize(), dpr = window.devicePixelRatio || 1;
    app.innerHTML = `<canvas id="stage" style="width:${S}px;height:${S}px"></canvas>`;
    const cv = document.getElementById("stage"); cv.width = Math.round(S * dpr); cv.height = Math.round(S * dpr);
    const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingQuality = "high";
    const stream = [];
    for (let f = 0; f < CFG.nFrames; f++) {
      if (f === tr.t1Pos) stream.push({ img: IMG[tr.t1.file], mir: tr.t1Mir });
      else if (f === tr.t2Pos) stream.push({ img: IMG[tr.t2.file], mir: tr.t2Mir });
      else { let m; do { m = pick(masks); } while (stream.length && stream[stream.length - 1].img === m); stream.push({ img: m, mir: Math.random() < 0.5 }); }
    }
    drawItem(ctx, S, { cross: true }); await sleep(600 + Math.random() * 400);
    const per = Math.max(1, Math.round(CFG.frameMs / refresh));
    let hidden = document.hidden; const onVis = () => { if (document.hidden) hidden = true; }; document.addEventListener("visibilitychange", onVis);
    const onsets = []; let tick = 0, shown = -1;
    await raf();
    while (true) {
      const idx = Math.floor(tick / per);
      if (idx !== shown) { drawItem(ctx, S, idx < stream.length ? stream[idx] : null); shown = idx; }
      const t = await raf();
      if (onsets.length === idx) onsets.push(t);
      if (idx >= stream.length) break;
      tick++;
    }
    document.removeEventListener("visibilitychange", onVis);
    const dur = onsets.slice(1).map((t, i) => t - onsets[i]), mean = dur.reduce((a, b) => a + b, 0) / dur.length;
    return { per, t1: dur[tr.t1Pos], t2: dur[tr.t2Pos], mean, maxDev: Math.max(...dur.map((d) => Math.abs(d - per * refresh))), total: onsets[onsets.length - 1] - onsets[0], hidden };
  }

  // ------------------------------------------------------------------ report: the four animal pictures, always the same
  function report(icons) {
    return new Promise((resolve) => {
      const W = innerWidth - 24, H = innerHeight - 150;
      const lay = [[2, 2], [4, 1]].map(([c, r]) => ({ c, cell: Math.floor(Math.min((W - (c - 1) * 8) / c, (H - (r - 1) * 8) / r - 26)) })).sort((a, b) => b.cell - a.cell)[0];
      const cell = Math.max(70, Math.min(lay.cell, 230));
      app.innerHTML = `<div id="resp" style="--cols:${lay.c};--cell:${cell}px">
        <div class="q">Which animals did you see? Tap <b>all</b> of them.</div>
        <div id="grid">${ANIMALS.map((a, i) => `<button class="cand animal" data-i="${i}"><img src="${icons[a].src}" alt="${a}"><span class="lab">${a}</span></button>`).join("")}</div>
        <button class="go" id="ok">None</button></div>`;
      const sel = new Set(), t0 = performance.now(), btns = [...document.querySelectorAll(".cand")], ok = document.getElementById("ok");
      const upd = () => { btns.forEach((b, i) => b.classList.toggle("sel", sel.has(i))); ok.textContent = sel.size ? `Confirm (${sel.size})` : "None"; };
      btns.forEach((b, i) => b.addEventListener("click", () => { sel.has(i) ? sel.delete(i) : sel.add(i); upd(); }));
      upd();
      ok.addEventListener("click", () => resolve({ rt: Math.round(performance.now() - t0), animals: ANIMALS.filter((a, i) => sel.has(i)) }), { once: true });
    });
  }

  // ------------------------------------------------------------------ main
  async function main() {
    page(`<h2>Loading&hellip;</h2>`);
    let set;
    try { const r = await fetch(`${ROOT}${CFG.set}.json`); if (!r.ok) throw new Error(r.status); set = await r.json(); }
    catch (e) { page(`<h2>Stimulus set not found</h2><p>"${CFG.set}" (${e}).</p>`); return; }
    ANIMALS = set.animals || ANIMALS;
    // mask pool: duck/rabbit bistable pictures only (the other pairs have few pictures); never used as targets, nor their controls
    const drB = shuffle(set.items.filter((e) => e.pair === "duck_rabbit" && e.type === "bistable"));
    const maskItems = drB.slice(0, CFG.maskPool), maskIds = new Set(maskItems.map((e) => e.id));
    const items = set.items.filter((e) => !maskIds.has(e.id) && !maskIds.has(String(e.id).replace(/:[AB]$/, "")));
    const files = [...new Set(items.map((e) => e.file).concat(maskItems.map((e) => e.file)))];
    const IMG = {}, icons = {};
    let done = 0;
    await Promise.all(files.map(async (f) => { IMG[f] = await loadImage(ROOT + f); done++; if (done % 20 === 0) page(`<h2>Loading&hellip;</h2><p>${done} / ${files.length} pictures</p>`); }));
    await Promise.all(ANIMALS.map(async (a) => { icons[a] = await loadImage(`${ROOT}${set.icons[a]}`); }));
    const masks = [];
    for (const e of maskItems) for (let k = 0; k < 2; k++) masks.push(tileMask(IMG[e.file]));
    const refresh = await measureRefresh();

    await new Promise((res) => {
      let pseudo = participant; try { pseudo = pseudo || (localStorage.getItem("bistable-flip-pseudo") || ""); } catch (e) { /* ignore */ }
      page(`<h2>Animals in a rapid stream</h2>
        <p>Pictures flash very quickly in the middle of the screen, about ten per second. Most are <b>scrambled patterns</b>.
        Two of them are <b>drawings of animals</b>. A drawing can show one animal, or be ambiguous and look like two different animals.</p>
        <p>After each stream, tap <b>every animal you saw</b> (duck, rabbit, cat, squirrel), then confirm. If one drawing looked like two
        animals, tap both.</p>
        <p class="small">Keep your eyes on the centre. ${CFG.nPractice} practice trials first (the first two slower), then ${CFG.nTrials} trials
        (about ${Math.round(CFG.nTrials * 7 / 60)} min), with a break half-way.</p>
        <input class="pseudo" id="pseudo" maxlength="40" placeholder="your pseudonym" value="${pseudo}" autocomplete="off" autocapitalize="off" spellcheck="false">`,
        "Start", () => {
          const v = (document.getElementById("pseudo").value || "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
          if (!v) { document.getElementById("pseudo").focus(); return; }
          participant = v; try { localStorage.setItem("bistable-flip-pseudo", v); } catch (e) { /* ignore */ }
          res();
        });
    });

    const take = makePicker(items);
    const practice = makeTrials(take, CFG.nPractice, true), mainT = makeTrials(take, CFG.nTrials, false), all = practice.concat(mainT);
    const baseMs = CFG.frameMs;
    for (let k = 0; k < all.length; k++) {
      const tr = all[k], isP = tr.practice, mi = k - practice.length;
      CFG.frameMs = isP && k < 2 ? Math.max(baseMs, 200) : baseMs;
      hud.textContent = isP ? `Practice ${k + 1} / ${practice.length}` : `${mi + 1} / ${mainT.length}`;
      if (!isP && mi === 0) await new Promise((res) => page(`<h2>Practice done</h2><p>Now the real trials: ${mainT.length} streams at full speed.</p>`, "Go", res));
      if (!isP && mi > 0 && mi % CFG.breakEvery === 0) await new Promise((res) => page(`<h2>Short break</h2><p>${mi} of ${mainT.length} done.</p>`, "Continue", res));
      await new Promise((res) => page(`<p style="text-align:center">Tap when ready</p>`, "Next stream", res));
      const st = await runStream(tr, IMG, masks, refresh);
      const r = await report(icons);
      const rep = new Set(r.animals), a1 = animalsOf(tr.t1), a2 = animalsOf(tr.t2);
      const seen = (as) => (as.some((a) => rep.has(a)) ? 1 : 0), both = (it, as) => (it.type === "bistable" && as.every((a) => rep.has(a)) ? 1 : 0);
      const ctlOK = (it) => (it.type !== "control" ? "" : rep.has(it.animal) && !rep.has(it.a === it.animal ? it.b : it.a) ? 1 : 0);
      rows.push({ participant, session_id: sessionId, set: CFG.set, trial: isP ? k + 1 : mi + 1, practice: isP ? 1 : 0, lag: tr.lag, t1_pos: tr.t1Pos + 1, t2_pos: tr.t2Pos + 1,
        t1_id: tr.t1.id, t1_pair: `${tr.t1.a}_${tr.t1.b}`, t1_type: tr.t1.type, t1_animal: tr.t1.animal || "", t1_mirrored: tr.t1Mir ? 1 : 0,
        t2_id: tr.t2.id, t2_pair: `${tr.t2.a}_${tr.t2.b}`, t2_type: tr.t2.type, t2_animal: tr.t2.animal || "", t2_mirrored: tr.t2Mir ? 1 : 0,
        reported: r.animals.join(";"), rep_duck: +rep.has("duck"), rep_rabbit: +rep.has("rabbit"), rep_cat: +rep.has("cat"), rep_squirrel: +rep.has("squirrel"), n_reported: rep.size,
        t1_seen: seen(a1), t1_both: both(tr.t1, a1), t1_reported: a1.filter((a) => rep.has(a)).join(";"),
        t2_seen: seen(a2), t2_both: both(tr.t2, a2), t2_reported: a2.filter((a) => rep.has(a)).join(";"),
        t1_control_correct: ctlOK(tr.t1), t2_control_correct: ctlOK(tr.t2),
        rt_ms: r.rt, frame_ms_target: CFG.frameMs, refresh_ms: refresh.toFixed(2), refreshes_per_item: st.per, t1_ms: st.t1.toFixed(1), t2_ms: st.t2.toFixed(1),
        mean_item_ms: st.mean.toFixed(1), max_item_dev_ms: st.maxDev.toFixed(1), stream_ms: st.total.toFixed(0), hidden_during_stream: st.hidden ? 1 : 0,
        screen: `${innerWidth}x${innerHeight}`, dpr: window.devicePixelRatio || 1, user_agent: navigator.userAgent, time_iso: new Date().toISOString() });
      if (isP) {               // feedback: the two drawings of the stream and the animals they contain
        const desc = (it) => (it.type === "control" ? `a ${it.animal} only` : `a ${it.a} or a ${it.b} (ambiguous)`);
        const cell = Math.floor(Math.min((innerWidth - 40) / 2, innerHeight * 0.35, 220));
        page(`<h2>The two drawings were</h2>
          <div style="display:flex;gap:12px;justify-content:center">${[tr.t1, tr.t2].map((it, j) => `<div style="text-align:center;width:${cell}px">
            <img src="${IMG[it.file].src}" style="width:${cell}px;height:${cell}px;${(j ? tr.t2Mir : tr.t1Mir) ? "transform:scaleX(-1)" : ""}">
            <div class="small">${j ? "second" : "first"}: ${desc(it)}</div></div>`).join("")}</div>
          <p style="text-align:center">You reported: <b>${r.animals.length ? r.animals.join(", ") : "none"}</b></p>`, "OK", () => {});
        await waitClick("go");
      } else if ((mi + 1) % CFG.saveEvery === 0) save();
    }
    hud.textContent = "";
    page(`<h2>Done, thank you!</h2><p>Saving your data&hellip;</p>`);
    await save();
    const m = rows.filter((r) => !r.practice), pc = (k) => (m.length ? Math.round((100 * m.filter((r) => r[k] === 1).length) / m.length) : 0);
    const url = URL.createObjectURL(new Blob([csv()], { type: "text/csv" }));
    page(`<h2>Done, thank you!</h2><p>First drawing seen in ${pc("t1_seen")}% of the streams, second in ${pc("t2_seen")}%.</p>
      <p>Saving: <b>${saveStatus}</b></p><p class="small"><a download="${fileName()}" href="${url}">Download the data</a> (only needed if saving failed).</p>`);
  }
  main().catch((e) => page(`<h2>Something went wrong</h2><p>${e && e.message ? e.message : e}</p>`));
})();
