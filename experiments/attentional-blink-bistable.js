// Attentional blink with bistable duck/rabbit anagrams, all in the 45-degree diamond view.
// Each trial: fixation, then a rapid stream of `frames` pictures (default 20, 100 ms each). Two are intact bistable pictures
// (T1 at position 3-5, T2 `lag` positions later); all others are tile masks = bistable pictures of a reserved pool cut into
// grid x grid tiles in their upright frame, shuffled, and turned back into a diamond. Then 6 candidates (T1, T2, 4 foils) are
// shown; the participant taps the pictures they saw and confirms.
// Written for phones first: one full-screen view, no scrolling; the stream is drawn on a canvas and timed in display refreshes
// (requestAnimationFrame), and the measured durations of every picture are saved.
// URL: ?set=duck_rabbit &trials=48 &practice=4 &lags=1,2,8 &frame_ms=100 &frames=20 &mask_pool=30 &grid=10 &participant=<id>
(function () {
  "use strict";
  const P = new URLSearchParams(location.search);
  const num = (k, d) => (P.has(k) && Number.isFinite(+P.get(k)) ? +P.get(k) : d);
  const CFG = {
    set: (P.get("set") || "duck_rabbit").replace(/[^A-Za-z0-9_-]/g, ""),
    nTrials: num("trials", 48),
    nPractice: num("practice", 4),
    lags: (P.get("lags") || "1,2,8").split(",").map(Number).filter((x) => Number.isInteger(x) && x > 0),
    frameMs: num("frame_ms", 100),
    nFrames: num("frames", 20),
    maskPool: num("mask_pool", 30),
    grid: num("grid", 10),
    breakEvery: num("break_every", 24),
    saveEvery: num("save_every", 8),
    appsScriptUrl: P.get("drive") || "https://script.google.com/macros/s/AKfycbwXe0Qpm7_2WNLc-dEEL3eltLl7n5ZCD7IKGCFtPtSrYcw9c_Y5JPQc-VK7MNuTAOUrfQ/exec",
    appsScriptToken: P.get("token") || "token_bistable_flip_google_app_script_iccOuUHVMmBVJKuEmYyujzvgjblHXroT",
  };
  const DIR = `bistable-flip/stimuli/${CFG.set}/`;
  const app = document.getElementById("app"), hud = document.getElementById("hud");
  const stamp = (() => { const n = new Date(), p = (x) => `${x}`.padStart(2, "0"); return `${n.getFullYear()}${p(n.getMonth() + 1)}${p(n.getDate())}-${p(n.getHours())}${p(n.getMinutes())}${p(n.getSeconds())}`; })();
  const sessionId = Math.random().toString(36).slice(2, 10);
  let participant = (P.get("participant") || P.get("pid") || "").replace(/[^A-Za-z0-9_-]/g, "");
  const rows = [];
  let saveStatus = "not saved yet";

  // ------------------------------------------------------------------ helpers
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  function page(html, btn, onGo) {
    app.innerHTML = `<div class="page">${html}${btn ? `<button class="go" id="go">${btn}</button>` : ""}</div>`;
    if (btn) document.getElementById("go").onclick = onGo;
  }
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
    order.forEach((src, k) => { const sx = (src % g) * t, sy = Math.floor(src / g) * t, dx = (k % g) * t, dy = Math.floor(k / g) * t; c.drawImage(sq, sx, sy, t, t, dx, dy, t, t); });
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
  const HEAD = ["participant", "session_id", "set", "trial", "practice", "lag", "t1_pos", "t2_pos", "t1_file", "t2_file", "t1_mirrored", "t2_mirrored",
    "foils", "foils_mirrored", "selected", "n_selected", "correct_t1", "correct_t2", "false_alarms", "rt_ms", "frame_ms_target", "refresh_ms", "refreshes_per_item",
    "t1_ms", "t2_ms", "mean_item_ms", "max_item_dev_ms", "stream_ms", "hidden_during_stream", "screen", "dpr", "user_agent", "time_iso"];
  const csv = () => { const q = (v) => { v = v === undefined || v === null ? "" : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    return [HEAD.join(",")].concat(rows.map((r) => HEAD.map((h) => q(r[h])).join(","))).join("\n"); };
  const fileName = () => `ab-bistable_${participant || "anon"}_${stamp}.csv`;
  async function save() {
    const data = csv(); try { localStorage.setItem("ab-bistable-" + fileName(), data); } catch (e) { /* full */ }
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
  function makeTrials(targets, n, practice) {
    const T = [];
    for (let i = 0; i < n; i++) {
      const [t1, t2, ...foils] = shuffle(targets).slice(0, 6);
      const lag = practice ? [8, 2, 8, 1][i % 4] : CFG.lags[i % CFG.lags.length];
      const t1Pos = 2 + Math.floor(Math.random() * 3);
      T.push({ practice, lag, t1Pos, t2Pos: t1Pos + lag, t1, t2, foils: foils.slice(0, 4), t1Mir: Math.random() < 0.5, t2Mir: Math.random() < 0.5,
        foilMir: [0, 1, 2, 3].map(() => Math.random() < 0.5) });
    }
    return practice ? T : shuffle(T);
  }

  // ------------------------------------------------------------------ stream
  function stageSize() { return Math.floor(Math.min(innerWidth * 0.94, innerHeight * 0.72, 520)); }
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
      if (f === tr.t1Pos) stream.push({ img: IMG[tr.t1], mir: tr.t1Mir });
      else if (f === tr.t2Pos) stream.push({ img: IMG[tr.t2], mir: tr.t2Mir });
      else { let m; do { m = pick(masks); } while (stream.length && stream[stream.length - 1].img === m); stream.push({ img: m, mir: Math.random() < 0.5 }); }
    }
    drawItem(ctx, S, { cross: true }); await sleep(600 + Math.random() * 400);
    const per = Math.max(1, Math.round(CFG.frameMs / refresh));
    let hidden = document.hidden; const onVis = () => { if (document.hidden) hidden = true; }; document.addEventListener("visibilitychange", onVis);
    const onsets = []; let tick = 0, shown = -1;
    await raf();                                  // align to a refresh
    while (true) {
      const idx = Math.floor(tick / per);
      if (idx !== shown) { drawItem(ctx, S, idx < stream.length ? stream[idx] : null); shown = idx; }
      const t = await raf();                      // the frame drawn above is on screen from about this refresh
      if (onsets.length === idx) onsets.push(t);
      if (idx >= stream.length) break;
      tick++;
    }
    document.removeEventListener("visibilitychange", onVis);
    const dur = onsets.slice(1).map((t, i) => t - onsets[i]);   // duration of each picture
    const mean = dur.reduce((a, b) => a + b, 0) / dur.length;
    return { per, t1: dur[tr.t1Pos], t2: dur[tr.t2Pos], mean, maxDev: Math.max(...dur.map((d) => Math.abs(d - per * refresh))), total: onsets[onsets.length - 1] - onsets[0], hidden };
  }

  // ------------------------------------------------------------------ response
  function respond(tr, IMG) {
    return new Promise((resolve) => {
      const cands = shuffle([{ f: tr.t1, mir: tr.t1Mir, kind: "t1" }, { f: tr.t2, mir: tr.t2Mir, kind: "t2" },
        ...tr.foils.map((f, i) => ({ f, mir: tr.foilMir[i], kind: "foil" }))]);
      const W = innerWidth - 24, H = innerHeight - 150;
      const lay = [[3, 2], [2, 3]].map(([c, r]) => ({ c, cell: Math.floor(Math.min((W - (c - 1) * 8) / c, (H - (r - 1) * 8) / r)) })).sort((a, b) => b.cell - a.cell)[0];
      const cell = Math.max(60, Math.min(lay.cell, 240));
      app.innerHTML = `<div id="resp" style="--cols:${lay.c};--cell:${cell}px">
        <div class="q">Tap the <b>two</b> pictures you saw (or fewer if you did not see them)</div>
        <div id="grid">${cands.map((c, i) => `<button class="cand" data-i="${i}"><img src="${IMG[c.f].src}" class="${c.mir ? "mir" : ""}" alt=""></button>`).join("")}</div>
        <button class="go" id="ok">Confirm</button></div>`;
      const sel = new Set(), t0 = performance.now(), btns = [...document.querySelectorAll(".cand")];
      const ok = document.getElementById("ok");
      const upd = () => { btns.forEach((b, i) => b.classList.toggle("sel", sel.has(i))); ok.textContent = sel.size ? `Confirm (${sel.size})` : "I saw none"; };
      btns.forEach((b, i) => b.addEventListener("click", () => { if (sel.has(i)) sel.delete(i); else if (sel.size < 2) sel.add(i); upd(); }));
      upd();
      ok.addEventListener("click", () => {
        const chosen = [...sel].map((i) => cands[i]);
        resolve({ rt: Math.round(performance.now() - t0), chosen, cands, btns });
      }, { once: true });
    });
  }

  // ------------------------------------------------------------------ main
  async function main() {
    page(`<h2>Loading&hellip;</h2>`);
    let set;
    try { const r = await fetch(`bistable-flip/stimuli/${CFG.set}.json`); if (!r.ok) throw new Error(r.status); set = await r.json(); }
    catch (e) { page(`<h2>Stimulus set not found</h2><p>"${CFG.set}" (${e}).</p>`); return; }
    const files = shuffle(set.items.filter((e) => e.bistable).map((e) => e.bistable));
    if (files.length < CFG.maskPool + 6) { page(`<h2>Not enough pictures</h2><p>The set has ${files.length} pictures.</p>`); return; }
    const maskFiles = files.slice(0, CFG.maskPool), targets = files.slice(CFG.maskPool);
    const IMG = {};
    let done = 0;
    await Promise.all(files.map(async (f) => { IMG[f] = await loadImage(DIR + f); done++; if (done % 10 === 0) page(`<h2>Loading&hellip;</h2><p>${done} / ${files.length} pictures</p>`); }));
    const masks = [];
    for (const f of maskFiles) for (let k = 0; k < 2; k++) masks.push(tileMask(IMG[f]));   // two different scrambles per mask picture
    const refresh = await measureRefresh();

    await new Promise((res) => {
      let pseudo = participant; try { pseudo = pseudo || (localStorage.getItem("bistable-flip-pseudo") || ""); } catch (e) { /* ignore */ }
      page(`<h2>Two pictures in a rapid stream</h2>
        <p>Pictures will flash very quickly in the middle of the screen, about ten per second. Most are <b>scrambled patterns</b>.
        Two of them are <b>whole drawings</b> (each can look like a duck or a rabbit).</p>
        <p>After each stream, six drawings appear: tap the <b>two you saw</b>, then confirm. If you missed one, tap only one.</p>
        <p class="small">Keep your eyes on the centre. ${CFG.nPractice} slower-paced practice trials first, then ${CFG.nTrials} trials (about ${Math.round(CFG.nTrials * 9 / 60)} min), with a break half-way.</p>
        <input class="pseudo" id="pseudo" maxlength="40" placeholder="your pseudonym" value="${pseudo}" autocomplete="off" autocapitalize="off" spellcheck="false">`,
        "Start", () => {
          const v = (document.getElementById("pseudo").value || "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
          if (!v) { document.getElementById("pseudo").focus(); return; }
          participant = v; try { localStorage.setItem("bistable-flip-pseudo", v); } catch (e) { /* ignore */ }
          res();
        });
    });

    const practice = makeTrials(targets, CFG.nPractice, true), main = makeTrials(targets, CFG.nTrials, false);
    const all = practice.concat(main);
    const savedFrameMs = CFG.frameMs;
    for (let k = 0; k < all.length; k++) {
      const tr = all[k], isPractice = tr.practice;
      CFG.frameMs = isPractice && k < 2 ? Math.max(savedFrameMs, 200) : savedFrameMs;   // first two practice trials at half speed
      const mainIdx = k - practice.length;
      hud.textContent = isPractice ? `Practice ${k + 1} / ${practice.length}` : `${mainIdx + 1} / ${main.length}`;
      if (!isPractice && mainIdx === 0) await new Promise((res) => page(`<h2>Practice done</h2><p>Now the real trials: ${main.length} streams at full speed.</p>`, "Go", res));
      if (!isPractice && mainIdx > 0 && mainIdx % CFG.breakEvery === 0) await new Promise((res) => page(`<h2>Short break</h2><p>${mainIdx} of ${main.length} done.</p>`, "Continue", res));
      await new Promise((res) => page(`<p style="text-align:center">Tap when ready</p>`, "Next stream", res));
      const st = await runStream(tr, IMG, masks, refresh);
      const r = await respond(tr, IMG);
      const files = r.chosen.map((c) => c.f);
      const c1 = files.includes(tr.t1), c2 = files.includes(tr.t2);
      rows.push({ participant, session_id: sessionId, set: CFG.set, trial: isPractice ? k + 1 : mainIdx + 1, practice: isPractice ? 1 : 0, lag: tr.lag,
        t1_pos: tr.t1Pos + 1, t2_pos: tr.t2Pos + 1, t1_file: tr.t1, t2_file: tr.t2, t1_mirrored: tr.t1Mir ? 1 : 0, t2_mirrored: tr.t2Mir ? 1 : 0,
        foils: tr.foils.join(";"), foils_mirrored: tr.foilMir.map((v) => (v ? 1 : 0)).join(";"), selected: files.join(";"), n_selected: files.length, correct_t1: c1 ? 1 : 0, correct_t2: c2 ? 1 : 0,
        false_alarms: r.chosen.filter((c) => c.kind === "foil").length, rt_ms: r.rt, frame_ms_target: CFG.frameMs, refresh_ms: refresh.toFixed(2),
        refreshes_per_item: st.per, t1_ms: st.t1.toFixed(1), t2_ms: st.t2.toFixed(1), mean_item_ms: st.mean.toFixed(1), max_item_dev_ms: st.maxDev.toFixed(1),
        stream_ms: st.total.toFixed(0), hidden_during_stream: st.hidden ? 1 : 0, screen: `${innerWidth}x${innerHeight}`, dpr: window.devicePixelRatio || 1,
        user_agent: navigator.userAgent, time_iso: new Date().toISOString() });
      if (isPractice) {          // feedback: show the two targets
        r.btns.forEach((b, i) => { const kd = r.cands[i].kind; if (kd !== "foil") b.style.borderColor = "#16a34a"; });
        const q = document.querySelector("#resp .q");
        q.innerHTML = `${c1 && c2 ? '<b class="ok">Both correct!</b>' : (c1 || c2) ? '<b class="ok">One correct.</b>' : '<b class="bad">Missed.</b>'} The two pictures of the stream are framed in green.`;
        document.getElementById("ok").textContent = "OK";
        await new Promise((res) => document.getElementById("ok").addEventListener("click", res, { once: true }));
      } else if ((mainIdx + 1) % CFG.saveEvery === 0) save();
    }
    hud.textContent = "";
    page(`<h2>Done, thank you!</h2><p>Saving your data&hellip;</p>`);
    await save();
    const m = rows.filter((r) => !r.practice), acc = (k) => m.length ? Math.round(100 * m.filter((r) => r[k]).length / m.length) : 0;
    const url = URL.createObjectURL(new Blob([csv()], { type: "text/csv" }));
    page(`<h2>Done, thank you!</h2><p>First picture found in ${acc("correct_t1")}% of the streams, second in ${acc("correct_t2")}%.</p>
      <p>Saving: <b>${saveStatus}</b></p><p class="small"><a download="${fileName()}" href="${url}">Download the data</a> (only needed if saving failed).</p>`);
  }
  main().catch((e) => page(`<h2>Something went wrong</h2><p>${e && e.message ? e.message : e}</p>`));
})();
