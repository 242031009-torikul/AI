(() => {
  "use strict";
  const API = (window.APP_CONFIG.API_BASE_URL || "").replace(/\/$/, "");
  const COLORS = { pedestrian: "#f2a100", car: "#1e78ff" };
  const SEND_WIDTH = 640;          // frames are shrunk before upload (fast on free tier)
  const LIVE_SAVE_EVERY_MS = 5000; // live modes write to the DB at most this often

  const $ = (id) => document.getElementById(id);
  const canvas = $("canvas"), ctx = canvas.getContext("2d");
  const video = $("video");
  const grab = document.createElement("canvas"), gctx = grab.getContext("2d");

  let mode = "image";
  let running = false;      // live loop active (video / webcam)
  let inFlight = false;
  let lastBoxes = [];       // in canvas coordinates
  let lastSave = 0;
  let stream = null;
  let page = 1;
  const LIMIT = 10;

  // ---------- helpers ----------
  const hint = (msg, isError = false) => { $("hint").textContent = msg; $("hint").classList.toggle("error", isError); };
  const conf = () => $("conf").value / 100;

  async function api(path, opts = {}) {
    const res = await fetch(API + path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Server returned ${res.status}`);
    return data;
  }

  function toBlob(source, w, h) {
    grab.width = w; grab.height = h;
    gctx.drawImage(source, 0, 0, w, h);
    return new Promise((resolve) => grab.toBlob(resolve, "image/jpeg", 0.8));
  }

  async function detect(blob, save, sourceName, filename) {
    const fd = new FormData();
    fd.append("image", blob, filename || "frame.jpg");
    fd.append("conf", conf());
    fd.append("save", save ? "true" : "false");
    fd.append("source", sourceName);
    return api("/api/detect", { method: "POST", body: fd });
  }

  function showResult(res, scale) {
    lastBoxes = res.detections.map((d) => ({
      label: d.label, confidence: d.confidence,
      box: d.box.map((v) => v * scale),
    }));
    $("n-ped").textContent = res.counts.pedestrian;
    $("n-car").textContent = res.counts.car;
    $("meta").textContent = `Speed: ${res.inference_ms} ms per frame`;
    if (res.save_error) hint(res.save_error, true);
  }

  function drawBoxes() {
    const lw = Math.max(2, canvas.width / 400);
    ctx.lineWidth = lw;
    const fs = Math.max(13, Math.round(canvas.width / 60));
    ctx.font = `600 ${fs}px Barlow, sans-serif`;
    ctx.textBaseline = "top";
    for (const b of lastBoxes) {
      const [x1, y1, x2, y2] = b.box;
      const color = COLORS[b.label] || "#fff";
      ctx.strokeStyle = color;
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      const text = `${b.label} ${Math.round(b.confidence * 100)}%`;
      const tw = ctx.measureText(text).width + 10, th = fs + 8;
      const ty = y1 - th < 0 ? y1 : y1 - th;
      ctx.fillStyle = color;
      ctx.fillRect(x1, ty, tw, th);
      ctx.fillStyle = "#16212b";
      ctx.fillText(text, x1 + 5, ty + 4);
    }
  }

  function setCanvasSize(w, h) {
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  // ---------- photo mode ----------
  $("file-image").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    stopLive();
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await img.decode().catch(() => null);
    if (!img.naturalWidth) { hint("That file could not be opened as an image.", true); return; }
    const w = Math.min(img.naturalWidth, 1280), h = Math.round(img.naturalHeight * (w / img.naturalWidth));
    setCanvasSize(w, h);
    ctx.drawImage(img, 0, 0, w, h);
    $("placeholder").classList.add("gone");
    lastBoxes = [];
    $("busy").hidden = false; hint("Detecting…");
    try {
      const blob = await toBlob(img, w, h);
      const res = await detect(blob, $("save").checked, "upload", file.name);
      showResult(res, 1);
      ctx.drawImage(img, 0, 0, w, h);
      drawBoxes();
      const total = res.counts.pedestrian + res.counts.car;
      hint(total ? `Found ${total} object${total > 1 ? "s" : ""}.` : "No pedestrians or cars found. Try lowering the confidence.");
      if (res.saved) loadHistory();
    } catch (err) { hint(err.message, true); }
    finally { $("busy").hidden = true; e.target.value = ""; }
  });

  // ---------- live loop (video file + webcam) ----------
  function startLive(sourceName) {
    running = true;
    $("placeholder").classList.add("gone");
    const loop = async () => {
      if (!running) return;
      if (video.readyState >= 2 && video.videoWidth) {
        const vw = video.videoWidth, vh = video.videoHeight;
        setCanvasSize(vw, vh);
        ctx.drawImage(video, 0, 0, vw, vh);
        drawBoxes();
        if (!inFlight && !video.paused) sendFrame(sourceName, vw, vh);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  async function sendFrame(sourceName, vw, vh) {
    inFlight = true;
    const w = Math.min(SEND_WIDTH, vw), h = Math.round(vh * (w / vw));
    try {
      const blob = await toBlob(video, w, h);
      const wantSave = $("save").checked && Date.now() - lastSave > LIVE_SAVE_EVERY_MS;
      if (wantSave) lastSave = Date.now();
      const res = await detect(blob, wantSave, sourceName, sourceName + ".jpg");
      showResult(res, vw / res.image.width);
      hint("");
      if (res.saved) loadHistory();
    } catch (err) { hint(err.message, true); await new Promise((r) => setTimeout(r, 1500)); }
    finally { inFlight = false; }
  }

  function stopLive() {
    running = false;
    video.pause();
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    video.srcObject = null;
    $("btn-cam").textContent = "Start webcam";
    $("btn-video-toggle").disabled = true;
  }

  // video file
  $("file-video").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    stopLive();
    lastBoxes = [];
    video.src = URL.createObjectURL(file);
    video.loop = true;
    try { await video.play(); } catch { hint("Your browser could not play that video.", true); return; }
    $("btn-video-toggle").disabled = false;
    $("btn-video-toggle").textContent = "Pause";
    startLive("video");
    e.target.value = "";
  });
  $("btn-video-toggle").addEventListener("click", () => {
    if (video.paused) { video.play(); $("btn-video-toggle").textContent = "Pause"; }
    else { video.pause(); $("btn-video-toggle").textContent = "Play"; }
  });

  // webcam
  $("btn-cam").addEventListener("click", async () => {
    if (stream) { stopLive(); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
    } catch { hint("Camera access was blocked. Allow the camera in your browser and try again.", true); return; }
    lastBoxes = [];
    video.removeAttribute("src");
    video.srcObject = stream;
    await video.play();
    $("btn-cam").textContent = "Stop webcam";
    startLive("webcam");
  });

  // ---------- tabs ----------
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
    stopLive();
    mode = tab.dataset.mode;
    document.querySelectorAll(".tab").forEach((t) => {
      const on = t === tab; t.classList.toggle("active", on); t.setAttribute("aria-selected", on);
    });
    ["image", "video", "webcam"].forEach((m) => { $("ctl-" + m).hidden = m !== mode; });
    hint("");
  }));

  $("conf").addEventListener("input", () => { $("conf-out").textContent = $("conf").value + "%"; });

  // ---------- history ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function loadHistory() {
    try {
      const data = await api(`/api/history?page=${page}&limit=${LIMIT}`);
      const body = $("history-body");
      if (!data.items.length) {
        body.innerHTML = '<tr><td colspan="7" class="empty">Nothing saved yet. Run a detection with “Save results” ticked.</td></tr>';
      } else {
        body.innerHTML = data.items.map((r) => `
          <tr>
            <td>${esc(new Date(r.created_at).toLocaleString())}</td>
            <td>${esc(r.source)}</td>
            <td>${esc(r.filename || "-")}</td>
            <td>${r.pedestrians}</td><td>${r.cars}</td>
            <td>${Math.round(r.inference_ms)} ms</td>
            <td><button class="btn danger" data-del="${r.id}" aria-label="Delete record ${r.id}">Delete</button></td>
          </tr>`).join("");
      }
      const pages = Math.max(1, Math.ceil(data.total / LIMIT));
      $("page-info").textContent = `Page ${page} of ${pages}`;
      $("prev").disabled = page <= 1; $("next").disabled = page >= pages;
      const s = await api("/api/stats");
      $("totals").textContent = `${s.runs} saved runs, ${s.pedestrians} pedestrians and ${s.cars} cars counted`;
    } catch (err) {
      $("history-body").innerHTML = `<tr><td colspan="7" class="empty">${esc(err.message)}</td></tr>`;
    }
  }

  $("history-body").addEventListener("click", async (e) => {
    const id = e.target.dataset.del;
    if (!id) return;
    try { await api(`/api/history/${id}`, { method: "DELETE" }); loadHistory(); }
    catch (err) { hint(err.message, true); }
  });
  $("btn-refresh").addEventListener("click", loadHistory);
  $("prev").addEventListener("click", () => { if (page > 1) { page--; loadHistory(); } });
  $("next").addEventListener("click", () => { page++; loadHistory(); });

  // ---------- server status (Render free tier sleeps, first call can take ~50 s) ----------
  async function checkServer() {
    const el = $("status");
    try {
      const h = await api("/api/health");
      if (!h.model_loaded) { el.textContent = "Server is up, but the detection model is missing."; el.className = "status warn"; }
      else if (!h.db_connected) { el.textContent = "Ready. History is off because the database is not connected."; el.className = "status warn"; }
      else { el.textContent = "Ready."; el.className = "status ok"; }
      loadHistory();
    } catch {
      el.textContent = "Cannot reach the server. If it was idle, wait about a minute and reload.";
      el.className = "status warn";
    }
  }
  $("status").textContent = "Waking the server… the free plan can take up to a minute.";
  checkServer();
})();
