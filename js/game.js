(function () {
  const { AriaBrain, runVexOracle, isPassable, manhattan } = window.ChronoAI;
  const { getSector } = window.ChronoLevels;
  const Audio = window.ChronoAudio;

  const canvas = document.getElementById("arenaCanvas");
  const ctx = canvas.getContext("2d");
  const aria = new AriaBrain();

  const state = {
    sector: 1,
    sectorMeta: null,
    grid: [],
    width: 11,
    height: 9,
    turn: 0,
    status: "title",
    integrity: 3,
    maxIntegrity: 3,
    chronoCharges: 2,
    energy: 2,
    cloakTurns: 0,
    player: { x: 1, y: 1, rx: 1, ry: 1 },
    history: [],
    echo: null,
    decoy: null,
    cores: [],
    totalCores: 0,
    exit: { x: 9, y: 7 },
    switchPos: null,
    gatePos: null,
    gateOpen: false,
    chronoPads: [],
    sentinels: [],
    anomalies: [],
    predictions: [],
    belief: [],
    intercept: null,
    oracleHint: null,
    showAiSight: true,
    particles: [],
    floatingTexts: [],
    shake: 0,
    totalScore: 0,
    aiProvider: "neural-local",
    commsTarget: "aria",
    sendingComms: false
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function addLog(tag, text, cls = "") {
    const log = $("tacticalLog");
    const row = document.createElement("div");
    row.className = `log-entry ${cls}`;
    row.innerHTML = `<span class="log-tag">${escapeHtml(tag)}</span><span>${escapeHtml(text)}</span>`;
    log.prepend(row);
    while (log.children.length > 32) log.removeChild(log.lastChild);
  }

  function addChatMessage(speaker, text, meta = "") {
    const feed = $("commsFeed");
    const item = document.createElement("div");
    item.className = `comms-msg ${speaker}`;
    const label = speaker === "player" ? "YOU" : speaker.toUpperCase();
    item.innerHTML = `
      <div class="comms-head">
        <strong>${label}</strong>
        ${meta ? `<span class="comms-meta">${escapeHtml(meta)}</span>` : ""}
      </div>
      <p>${escapeHtml(text)}</p>
    `;
    feed.appendChild(item);
    feed.scrollTop = feed.scrollHeight;
  }

  function spawnParticles(gx, gy, color, count = 14, speed = 2.4) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      state.particles.push({
        x: gx + 0.5,
        y: gy + 0.5,
        vx: Math.cos(ang) * spd * 0.04,
        vy: Math.sin(ang) * spd * 0.04,
        life: 1,
        decay: 0.02 + Math.random() * 0.025,
        size: 1.8 + Math.random() * 3.4,
        color
      });
    }
  }

  function spawnFloatingText(gx, gy, text, color = "#e2e8f0") {
    state.floatingTexts.push({ x: gx + 0.5, y: gy + 0.2, text, color, life: 1 });
  }

  function loadSector(sectorNum, keepTitle = false) {
    const sec = getSector(sectorNum);
    state.sector = sectorNum;
    state.sectorMeta = sec;
    state.grid = sec.grid.map((r) => r.split(""));
    state.height = state.grid.length;
    state.width = state.grid[0].length;
    state.turn = 0;
    state.status = keepTitle ? "title" : "playing";
    state.integrity = state.maxIntegrity;
    state.chronoCharges = sec.startChrono;
    state.energy = sec.startEnergy;
    state.cloakTurns = 0;
    state.echo = null;
    state.decoy = null;
    state.cores = [];
    state.chronoPads = [];
    state.sentinels = [];
    state.anomalies = [];
    state.switchPos = null;
    state.gatePos = null;
    state.gateOpen = false;
    state.oracleHint = null;
    state.particles = [];
    state.floatingTexts = [];

    let droneIdx = 0;
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        const ch = state.grid[y][x];
        if (ch === "P") {
          state.player = { x, y, rx: x, ry: y };
          state.grid[y][x] = ".";
        } else if (ch === "C") {
          state.cores.push({ x, y });
          state.grid[y][x] = ".";
        } else if (ch === "E") {
          state.exit = { x, y };
        } else if (ch === "S") {
          state.switchPos = { x, y };
        } else if (ch === "G") {
          state.gatePos = { x, y };
        } else if (ch === "T") {
          state.chronoPads.push({ x, y, used: false });
        } else if (ch === "D") {
          const role = sec.sentinelRoles[droneIdx % sec.sentinelRoles.length] || "chaser";
          state.sentinels.push({
            id: droneIdx + 1,
            x,
            y,
            rx: x,
            ry: y,
            role,
            stun: 0,
            patrolIdx: droneIdx,
            facing: { dx: -1, dy: 0 }
          });
          droneIdx++;
          state.grid[y][x] = ".";
        }
      }
    }

    state.totalCores = state.cores.length;
    state.history = [{ x: state.player.x, y: state.player.y }];
    $("sectorSelect").value = String(Math.min(6, sectorNum));
    updateGateState();
    recomputeAiTelemetry();
    updateHud();

    $("tacticalLog").innerHTML = "";
    addLog("SYS", `${sec.name} online.`, "sys");
    if (!keepTitle) addChatMessage("vex", sec.tip, "BRIEFING");
  }

  function updateGateState() {
    if (!state.switchPos || !state.gatePos) {
      state.gateOpen = true;
      return;
    }
    const onSwitch = (e) => e && e.x === state.switchPos.x && e.y === state.switchPos.y;
    const nextOpen = Boolean(onSwitch(state.player) || onSwitch(state.echo) || onSwitch(state.decoy));
    if (nextOpen && !state.gateOpen) {
      Audio.switchClick();
      spawnParticles(state.gatePos.x, state.gatePos.y, "#34d399", 14);
      spawnFloatingText(state.gatePos.x, state.gatePos.y, "GATE OPEN", "#34d399");
    }
    state.gateOpen = nextOpen;
  }

  function recomputeAiTelemetry() {
    state.predictions = aria.predictPlayerNext(state);
    state.belief = aria.computeBeliefGrid(state, state.predictions);
    const top = state.predictions[0];
    state.intercept = top ? { x: top.x, y: top.y } : null;
  }

  function checkCorePickup(pos, byEcho = false) {
    const idx = state.cores.findIndex((c) => c.x === pos.x && c.y === pos.y);
    if (idx === -1) return;

    state.cores.splice(idx, 1);
    state.totalScore += 150;
    Audio.core();
    spawnParticles(pos.x, pos.y, "#22d3ee", 24, 3.2);
    spawnFloatingText(pos.x, pos.y, byEcho ? "ECHO +CORE" : "+150 CORE", "#22d3ee");
    addLog("CORE", `${byEcho ? "Echo" : "Operator"} secured Core (${state.totalCores - state.cores.length}/${state.totalCores}).`, "core");

    if (state.cores.length === 0) {
      addLog("PORTAL", "Extraction Portal is ACTIVE.", "win");
      spawnParticles(state.exit.x, state.exit.y, "#34d399", 28, 3.4);
    }
    if ((state.totalCores - state.cores.length) % 2 === 0) {
      state.energy = Math.min(4, state.energy + 1);
    }
  }

  function stepEcho() {
    if (!state.echo) return;
    if (state.echo.stepIdx < state.echo.script.length) {
      const next = state.echo.script[state.echo.stepIdx++];
      state.echo.x = next.x;
      state.echo.y = next.y;
      checkCorePickup(state.echo, true);
    } else if (state.echo.lingerTurns > 0) {
      state.echo.lingerTurns--;
    } else {
      spawnParticles(state.echo.x, state.echo.y, "#fbbf24", 16);
      state.echo = null;
      addLog("ECHO", "Temporal Echo faded.", "echo");
    }
  }

  function resolveTurn(dirName, dx, dy) {
    if (state.status !== "playing") return;

    const prevPos = { x: state.player.x, y: state.player.y };
    const nx = prevPos.x + dx;
    const ny = prevPos.y + dy;

    if (dirName !== "wait" && !isPassable(state.grid, state.gateOpen, nx, ny)) {
      spawnFloatingText(nx, ny, "BLOCKED", "#fb7185");
      return;
    }

    state.turn++;
    state.oracleHint = null;
    if (state.cloakTurns > 0) state.cloakTurns--;

    state.player.x = nx;
    state.player.y = ny;
    if (dirName === "wait") Audio.wait();
    else Audio.step();

    state.history.push({ x: nx, y: ny });
    if (state.history.length > 7) state.history.shift();

    aria.recordPlayerMove(prevPos, state.player, dirName, state);
    checkCorePickup(state.player, false);

    const pad = state.chronoPads.find((p) => !p.used && p.x === nx && p.y === ny);
    if (pad) {
      pad.used = true;
      state.chronoCharges++;
      Audio.oracle();
      spawnParticles(nx, ny, "#fbbf24", 18);
      spawnFloatingText(nx, ny, "+1 CHRONO", "#fbbf24");
      addLog("CHRONO", "Absorbed Chrono Node (+1 charge).", "echo");
    }

    stepEcho();
    if (state.decoy && --state.decoy.ttl <= 0) state.decoy = null;

    updateGateState();

    if (state.cores.length === 0 && state.player.x === state.exit.x && state.player.y === state.exit.y) {
      winSector();
      return;
    }

    const mineIdx = state.anomalies.findIndex((a) => a.x === state.player.x && a.y === state.player.y);
    if (mineIdx !== -1) {
      state.anomalies.splice(mineIdx, 1);
      applyDamage("Detonated ARIA Stasis Mine!");
      if (state.status === "lost") return;
    }

    state.anomalies = state.anomalies.map((a) => ({ ...a, ttl: a.ttl - 1 })).filter((a) => a.ttl > 0);

    const plan = aria.planSentinels(state);
    state.predictions = plan.predictions;
    state.belief = plan.belief;
    state.intercept = plan.intercept;

    if (plan.newTrap) {
      state.anomalies.push(plan.newTrap);
      spawnParticles(plan.newTrap.x, plan.newTrap.y, "#f43f5e", 12);
      addLog("ARIA", `Armed Stasis Mine at (${plan.newTrap.x}, ${plan.newTrap.y}).`, "warn");
    }

    for (const move of plan.moves) {
      const s = state.sentinels.find((item) => item.id === move.id);
      if (!s) continue;
      s.x = move.to.x;
      s.y = move.to.y;

      if (state.echo && s.x === state.echo.x && s.y === state.echo.y && s.stun === 0) {
        s.stun = 1;
        spawnParticles(s.x, s.y, "#fbbf24", 12);
        spawnFloatingText(s.x, s.y, "ECHO STUN", "#fbbf24");
      }

      if (s.x === state.player.x && s.y === state.player.y && state.cloakTurns === 0 && s.stun === 0) {
        s.stun = 2;
        applyDamage(`Sentinel #${s.id} (${s.role}) intercepted you!`);
        if (state.status === "lost") return;
      }
    }

    updateGateState();
    updateHud();
  }

  function applyDamage(reason) {
    state.integrity = Math.max(0, state.integrity - 1);
    state.cloakTurns = 2;
    state.shake = 15;
    Audio.hit();
    spawnParticles(state.player.x, state.player.y, "#fb7185", 26, 3.4);
    spawnFloatingText(state.player.x, state.player.y, "-1 SHIELD", "#fb7185");
    addLog("HIT", reason, "warn");

    if (state.integrity <= 0) {
      state.status = "lost";
      updateHud();
      showEndModal(false);
    }
  }

  function winSector() {
    state.status = "won";
    const bonus = state.integrity * 100 + state.chronoCharges * 50 + Math.max(0, 300 - state.turn * 8);
    state.totalScore += bonus;
    Audio.victory();
    spawnParticles(state.exit.x, state.exit.y, "#34d399", 40, 4.2);
    addLog("WIN", `Sector ${state.sector} cleared (+${bonus} pts).`, "win");
    updateHud();
    showEndModal(true, bonus);
  }

  function triggerRewind() {
    if (state.status !== "playing") return;
    if (state.chronoCharges <= 0) return spawnFloatingText(state.player.x, state.player.y, "NO CHRONO", "#fb7185");
    if (state.history.length < 2) return spawnFloatingText(state.player.x, state.player.y, "NEED 1+ MOVE", "#fbbf24");

    const anchor = state.history[0];
    const script = state.history.slice(1);
    state.chronoCharges--;
    aria.echoUsageCount++;

    state.echo = { x: anchor.x, y: anchor.y, rx: anchor.x, ry: anchor.y, script, stepIdx: 0, lingerTurns: 2 };
    state.player.x = anchor.x;
    state.player.y = anchor.y;
    state.history = [{ x: anchor.x, y: anchor.y }];

    Audio.rewind();
    spawnParticles(anchor.x, anchor.y, "#fbbf24", 28, 3.6);
    spawnFloatingText(anchor.x, anchor.y, "TIMELINE SPLIT!", "#fbbf24");
    addLog("CHRONO", `Rewound ${script.length} turns. Echo deployed.`, "echo");
    updateGateState();
    recomputeAiTelemetry();
    updateHud();
  }

  function triggerEmp() {
    if (state.status !== "playing") return;
    if (state.energy <= 0) return spawnFloatingText(state.player.x, state.player.y, "NO ENERGY", "#fb7185");
    state.energy--;
    Audio.emp();
    spawnParticles(state.player.x, state.player.y, "#38bdf8", 34, 4);

    let stunned = 0;
    for (const s of state.sentinels) {
      if (manhattan(state.player, s) <= 3) {
        s.stun = Math.max(s.stun, 3);
        stunned++;
        spawnParticles(s.x, s.y, "#38bdf8", 16);
        spawnFloatingText(s.x, s.y, "STUN 3T", "#38bdf8");
      }
    }

    const before = state.anomalies.length;
    state.anomalies = state.anomalies.filter((a) => manhattan(state.player, a) > 3);
    spawnFloatingText(state.player.x, state.player.y, "EMP PULSE", "#38bdf8");
    addLog("EMP", `Stunned ${stunned} Sentinel(s), cleared ${before - state.anomalies.length} mine(s).`, "core");
    updateHud();
  }

  function triggerDecoy() {
    if (state.status !== "playing") return;
    if (state.energy <= 0) return spawnFloatingText(state.player.x, state.player.y, "NO ENERGY", "#fb7185");
    state.energy--;
    state.decoy = { x: state.player.x, y: state.player.y, ttl: 4 };
    Audio.decoy();
    spawnParticles(state.player.x, state.player.y, "#a78bfa", 22, 3);
    spawnFloatingText(state.player.x, state.player.y, "DECOY ACTIVE", "#a78bfa");
    addLog("DECOY", "Holographic Decoy scrambled ARIA belief.", "sys");
    updateGateState();
    recomputeAiTelemetry();
    updateHud();
  }

  function triggerOracle() {
    if (state.status !== "playing") return;
    const best = runVexOracle(state, state.predictions);
    if (!best) return;
    state.oracleHint = best;
    Audio.oracle();
    spawnFloatingText(best.x, best.y, `${best.survivalPct}% SAFE`, "#34d399");
    addChatMessage("vex", `Oracle: Move ${best.dir.toUpperCase()} (${best.survivalPct}% survival) — ${best.reason}.`, "SIM");
    updateHud();
  }

  function toggleAiSight() {
    state.showAiSight = !state.showAiSight;
    $("aiSightBtn").classList.toggle("active", state.showAiSight);
    $("aiSightBtn").textContent = state.showAiSight ? "AI Sight [X]: ON" : "AI Sight [X]: OFF";
  }

  function updateHud() {
    $("sectorTitle").textContent = state.sectorMeta.name;
    $("sectorSubtitle").textContent = state.sectorMeta.subtitle;
    $("coresValue").textContent = `${state.totalCores - state.cores.length} / ${state.totalCores}`;
    $("turnValue").textContent = `${state.turn}`;
    $("scoreValue").textContent = `${state.totalScore}`;

    const shields = $("shieldBar");
    shields.innerHTML = "";
    for (let i = 0; i < state.maxIntegrity; i++) {
      const pip = document.createElement("span");
      pip.className = `shield-pip ${i < state.integrity ? "active" : ""}`;
      shields.appendChild(pip);
    }

    $("chronoCount").textContent = state.chronoCharges;
    $("energyCount").textContent = state.energy;
    $("btnRewind").disabled = state.chronoCharges <= 0 || state.history.length < 2 || state.status !== "playing";
    $("btnEmp").disabled = state.energy <= 0 || state.status !== "playing";
    $("btnDecoy").disabled = state.energy <= 0 || state.status !== "playing";
    $("btnOracle").disabled = state.status !== "playing";

    const accPct = Math.round(aria.getAccuracy() * 100);
    $("ariaAccuracy").textContent = `${accPct}%`;
    $("ariaAccuracyBar").style.width = `${accPct}%`;
    $("ariaArchetype").textContent = aria.getArchetype();
    $("ariaTopBias").textContent = aria.getTopBias().toUpperCase();
    $("ariaBluffTrust").textContent = `${Math.round(aria.bluffSusceptibility * 100)}%`;

    updateNeuralSvg(accPct);
  }

  function updateNeuralSvg(accPct) {
    const svg = $("neuralGraph");
    const weights = [aria.goalAffinity, aria.evasionAffinity, aria.momentumAffinity, aria.bluffSusceptibility];
    const labels = ["CORE", "EVADE", "MOMENT", "TRUST"];
    const inputY = [18, 44, 70, 96];
    const hiddenY = [28, 58, 88];
    const outputY = 56;

    let lines = "";
    inputY.forEach((iy, i) => {
      hiddenY.forEach((hy, j) => {
        const strength = Math.min(1, 0.25 + weights[i] * (j % 2 === 0 ? 0.72 : 0.45));
        const stroke = weights[i] > 0.65 ? "#fb7185" : "#a78bfa";
        lines += `<line x1="58" y1="${iy}" x2="132" y2="${hy}" stroke="${stroke}" stroke-opacity="${strength.toFixed(2)}" stroke-width="${(1 + strength * 1.4).toFixed(1)}" />`;
      });
    });
    hiddenY.forEach((hy) => {
      lines += `<line x1="132" y1="${hy}" x2="202" y2="${outputY}" stroke="#22d3ee" stroke-opacity="${(0.32 + (accPct / 100) * 0.62).toFixed(2)}" stroke-width="1.8" />`;
    });

    let nodes = "";
    inputY.forEach((iy, i) => {
      const r = 4 + weights[i] * 3.2;
      nodes += `<circle cx="58" cy="${iy}" r="${r.toFixed(1)}" fill="#a78bfa" />`;
      nodes += `<text x="6" y="${iy + 3}" fill="#94a3b8" font-size="8.5" font-family="monospace">${labels[i]}</text>`;
    });
    hiddenY.forEach((hy) => {
      nodes += `<circle cx="132" cy="${hy}" r="5.5" fill="#0f172a" stroke="#c084fc" stroke-width="1.8" />`;
    });
    nodes += `<circle cx="202" cy="${outputY}" r="12" fill="#0b1220" stroke="#fb7185" stroke-width="2.2" />`;
    nodes += `<text x="202" y="${outputY + 3}" text-anchor="middle" fill="#f8fafc" font-size="8" font-family="monospace">${accPct}%</text>`;

    svg.setAttribute("viewBox", "0 0 240 112");
    svg.innerHTML = lines + nodes;
  }

  function showEndModal(won, bonus = 0) {
    $("endBadge").textContent = won ? "EXTRACTION COMPLETE" : "NEURAL LOCK FAILURE";
    $("endBadge").className = `modal-badge ${won ? "win" : "lose"}`;
    $("endTitle").textContent = won ? `${state.sectorMeta.name} Cleared` : "Shield Integrity Depleted";
    $("endDesc").textContent = won
      ? `Outmaneuvered ARIA in ${state.turn} turns (+${bonus} bonus pts). Advance to the next vault?`
      : `ARIA tracked your pattern at ${Math.round(aria.getAccuracy() * 100)}% accuracy. Adapt and retry.`;
    $("nextSectorBtn").style.display = won ? "inline-flex" : "none";
    $("endModal").classList.add("open");
  }

  function buildTelemetrySnapshot() {
    const nearestDist = state.sentinels.length
      ? Math.min(...state.sentinels.map((s) => manhattan(state.player, s)))
      : 99;
    let nearestCoreDir = "extraction portal";
    if (state.cores.length) {
      const c = state.cores.reduce((best, item) =>
        manhattan(state.player, item) < manhattan(state.player, best) ? item : best
      );
      const dx = c.x - state.player.x;
      const dy = c.y - state.player.y;
      nearestCoreDir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? "east" : "west") : (dy > 0 ? "south" : "north");
    }
    return {
      sector: state.sector,
      coresLeft: state.cores.length,
      integrity: state.integrity,
      nearestSentinelDist: nearestDist,
      nearestCoreDir,
      predictionAccuracy: aria.getAccuracy(),
      topBias: aria.getTopBias(),
      archetype: aria.getArchetype(),
      echoActive: Boolean(state.echo),
      gateLocked: Boolean(state.gatePos && !state.gateOpen),
      bluffSusceptibility: aria.bluffSusceptibility
    };
  }

  async function sendComms(customText = null, forcedTarget = null) {
    if (state.sendingComms) return;
    const input = $("commsInput");
    const message = (customText ?? input.value).trim();
    if (!message) return;
    if (customText === null) input.value = "";

    const target = forcedTarget || state.commsTarget;
    addChatMessage("player", message, `TO ${target.toUpperCase()}`);
    state.sendingComms = true;
    $("commsSendBtn").disabled = true;

    try {
      const res = await fetch("/api/ai-comms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target, message, gameState: buildTelemetrySnapshot() })
      });
      const data = await res.json();
      if (data.bluffEffect?.accepted) {
        aria.applyBluff(data.bluffEffect.dir, data.bluffEffect.confidenceShift);
        recomputeAiTelemetry();
        addLog("BLUFF", `ARIA shifted intercept toward ${data.bluffEffect.dir.toUpperCase()}.`, "echo");
      }
      const badge = data.aiSource === "gemini" ? "GEMINI LIVE" : data.aiSource === "neural-local" ? "LOCAL AI" : String(data.aiSource || "AI").toUpperCase();
      addChatMessage(data.speaker || target, data.reply || "Signal lost.", badge);
      updateHud();
    } catch {
      addChatMessage("vex", "Relay offline — check server connection.", "ERR");
    } finally {
      state.sendingComms = false;
      $("commsSendBtn").disabled = false;
    }
  }

  function getLayout() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(320, Math.floor(rect.width));
    const ch = Math.max(260, Math.floor(rect.height));
    if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
      canvas.width = cw * dpr;
      canvas.height = ch * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = 22;
    const tile = Math.floor(Math.min((cw - pad * 2) / state.width, (ch - pad * 2) / state.height));
    const ox = Math.floor((cw - tile * state.width) / 2);
    const oy = Math.floor((ch - tile * state.height) / 2);
    return { cw, ch, tile, ox, oy };
  }

  function renderFrame(now) {
    const t = now * 0.001;
    const { cw, ch, tile, ox, oy } = getLayout();

    const lerp = 0.24;
    state.player.rx += (state.player.x - state.player.rx) * lerp;
    state.player.ry += (state.player.y - state.player.ry) * lerp;
    if (state.echo) {
      state.echo.rx += (state.echo.x - state.echo.rx) * lerp;
      state.echo.ry += (state.echo.y - state.echo.ry) * lerp;
    }
    for (const s of state.sentinels) {
      s.rx += (s.x - s.rx) * lerp;
      s.ry += (s.y - s.ry) * lerp;
    }

    ctx.clearRect(0, 0, cw, ch);

    ctx.save();
    if (state.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
      state.shake *= 0.84;
    }

    // Arena backing glow frame
    const boardW = tile * state.width;
    const boardH = tile * state.height;
    ctx.fillStyle = "rgba(3, 7, 18, 0.72)";
    ctx.fillRect(ox - 6, oy - 6, boardW + 12, boardH + 12);
    ctx.strokeStyle = "rgba(34, 211, 238, 0.18)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ox - 6, oy - 6, boardW + 12, boardH + 12);

    // Subtle radar scan beam
    const scanY = oy + ((t * 42) % boardH);
    const scanGrad = ctx.createLinearGradient(0, scanY - 26, 0, scanY + 6);
    scanGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
    scanGrad.addColorStop(1, "rgba(34, 211, 238, 0.06)");
    ctx.fillStyle = scanGrad;
    ctx.fillRect(ox, Math.max(oy, scanY - 26), boardW, 32);

    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        const px = ox + x * tile;
        const py = oy + y * tile;
        const cell = state.grid[y][x];

        if (cell === "#") {
          ctx.fillStyle = "#070d1b";
          ctx.fillRect(px + 1, py + 1, tile - 2, tile - 2);
          const wGrad = ctx.createLinearGradient(px, py, px + tile, py + tile);
          wGrad.addColorStop(0, "#1f2e4a");
          wGrad.addColorStop(1, "#0f172a");
          ctx.fillStyle = wGrad;
          ctx.fillRect(px + 2, py + 2, tile - 4, tile - 9);
          ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 2.5, py + 2.5, tile - 5, tile - 10);
          ctx.fillStyle = "rgba(34, 211, 238, 0.09)";
          ctx.fillRect(px + 3, py + 3, tile - 6, 2);
          continue;
        }

        ctx.fillStyle = (x + y) % 2 === 0 ? "#0a1222" : "#0d172c";
        ctx.fillRect(px + 1, py + 1, tile - 2, tile - 2);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 1, py + 1, tile - 2, tile - 2);

        // Corner micro-ticks for architectural floor look
        ctx.fillStyle = "rgba(56, 189, 248, 0.16)";
        ctx.fillRect(px + 2, py + 2, 2, 2);

        if (state.showAiSight && state.belief[y]) {
          const b = state.belief[y][x] || 0;
          if (b > 0.06) {
            ctx.fillStyle = `rgba(167, 139, 250, ${Math.min(0.46, b * 0.54)})`;
            ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4);
          }
        }
      }
    }

    if (state.status === "playing") {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ax = state.player.x + dx;
        const ay = state.player.y + dy;
        if (isPassable(state.grid, state.gateOpen, ax, ay)) {
          ctx.strokeStyle = `rgba(34, 211, 238, ${0.18 + 0.12 * Math.sin(t * 4)})`;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(ox + ax * tile + 4, oy + ay * tile + 4, tile - 8, tile - 8);
        }
      }
    }

    if (state.switchPos && state.gatePos) {
      const sx = ox + (state.switchPos.x + 0.5) * tile;
      const sy = oy + (state.switchPos.y + 0.5) * tile;
      const gx = ox + (state.gatePos.x + 0.5) * tile;
      const gy = oy + (state.gatePos.y + 0.5) * tile;

      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -t * 22;
      ctx.strokeStyle = state.gateOpen ? "rgba(52, 211, 153, 0.72)" : "rgba(251, 191, 36, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(gx, gy);
      ctx.stroke();

      const prog = (t * 0.8) % 1;
      const px = sx + (gx - sx) * prog;
      const py = sy + (gy - sy) * prog;
      ctx.fillStyle = state.gateOpen ? "#34d399" : "#fbbf24";
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const spx = ox + state.switchPos.x * tile;
      const spy = oy + state.switchPos.y * tile;
      ctx.fillStyle = state.gateOpen ? "rgba(52, 211, 153, 0.28)" : "rgba(251, 191, 36, 0.2)";
      ctx.fillRect(spx + 6, spy + 6, tile - 12, tile - 12);
      ctx.strokeStyle = state.gateOpen ? "#34d399" : "#fbbf24";
      ctx.lineWidth = 2;
      ctx.strokeRect(spx + 6, spy + 6, tile - 12, tile - 12);
      ctx.fillStyle = state.gateOpen ? "#34d399" : "#fbbf24";
      ctx.font = `bold ${Math.max(10, Math.floor(tile * 0.27))}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("S", sx, sy);

      const gpx = ox + state.gatePos.x * tile;
      const gpy = oy + state.gatePos.y * tile;
      if (!state.gateOpen) {
        ctx.fillStyle = "rgba(244, 63, 94, 0.24)";
        ctx.fillRect(gpx + 3, gpy + 3, tile - 6, tile - 6);
        for (let b = 0; b < 3; b++) {
          const ly = gpy + tile * (0.25 + b * 0.25);
          ctx.strokeStyle = `rgba(251, 113, 133, ${0.65 + 0.35 * Math.sin(t * 9 + b)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(gpx + 4, ly);
          ctx.lineTo(gpx + tile - 4, ly);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = "rgba(52, 211, 153, 0.6)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(gpx + 5, gpy + 5, tile - 10, tile - 10);
      }
    }

    for (const pad of state.chronoPads) {
      if (pad.used) continue;
      const cx = ox + (pad.x + 0.5) * tile;
      const cy = oy + (pad.y + 0.5) * tile;
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.55 + 0.45 * Math.sin(t * 4.5)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, tile * 0.27, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#fbbf24";
      ctx.font = `bold ${Math.max(10, Math.floor(tile * 0.25))}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("T", cx, cy);
    }

    {
      const ex = ox + (state.exit.x + 0.5) * tile;
      const ey = oy + (state.exit.y + 0.5) * tile;
      const unlocked = state.cores.length === 0;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(t * (unlocked ? 1.9 : 0.35));
      ctx.strokeStyle = unlocked ? "#34d399" : "#475569";
      ctx.lineWidth = unlocked ? 2.8 : 1.8;
      const r = tile * 0.32;
      ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = unlocked ? "rgba(52, 211, 153, 0.8)" : "rgba(71, 85, 105, 0.6)";
      ctx.strokeRect(-r * 0.62, -r * 0.62, r * 1.24, r * 1.24);
      ctx.restore();
      if (unlocked) {
        const grad = ctx.createRadialGradient(ex, ey, 2, ex, ey, tile * 0.48);
        grad.addColorStop(0, "rgba(52, 211, 153, 0.55)");
        grad.addColorStop(1, "rgba(52, 211, 153, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ex, ey, tile * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const c of state.cores) {
      const cx = ox + (c.x + 0.5) * tile;
      const cy = oy + (c.y + 0.5) * tile + Math.sin(t * 3.5 + c.x) * 2.5;
      const r = tile * 0.24;

      const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.45);
      glow.addColorStop(0, "rgba(34, 211, 238, 0.58)");
      glow.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, tile * 0.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#22d3ee";
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#ecfeff";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const oxSpark = cx + Math.cos(t * 3 + c.y) * r * 1.35;
      const oySpark = cy + Math.sin(t * 3 + c.y) * r * 0.85;
      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.arc(oxSpark, oySpark, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const a of state.anomalies) {
      const ax = ox + (a.x + 0.5) * tile;
      const ay = oy + (a.y + 0.5) * tile;
      const pulse = 0.55 + 0.45 * Math.sin(t * 8);
      ctx.strokeStyle = `rgba(244, 63, 94, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ax, ay, tile * 0.28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(244, 63, 94, 0.35)";
      ctx.beginPath();
      ctx.arc(ax, ay, tile * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.history.length >= 2) {
      ctx.save();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.34)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      state.history.forEach((pt, idx) => {
        const hx = ox + (pt.x + 0.5) * tile;
        const hy = oy + (pt.y + 0.5) * tile;
        if (idx === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      });
      ctx.stroke();

      const anchor = state.history[0];
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(251, 191, 36, 0.82)";
      ctx.beginPath();
      ctx.arc(ox + (anchor.x + 0.5) * tile, oy + (anchor.y + 0.5) * tile, tile * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (state.decoy) {
      const dx = ox + (state.decoy.x + 0.5) * tile;
      const dy = oy + (state.decoy.y + 0.5) * tile;
      ctx.save();
      ctx.strokeStyle = "#a78bfa";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(dx, dy, tile * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(167, 139, 250, 0.28)";
      ctx.fill();
      ctx.restore();
    }

    if (state.echo) {
      const ex = ox + (state.echo.rx + 0.5) * tile;
      const ey = oy + (state.echo.ry + 0.5) * tile;
      const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, tile * 0.48);
      glow.addColorStop(0, "rgba(251, 191, 36, 0.55)");
      glow.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ex, ey, tile * 0.48, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(251, 191, 36, 0.92)";
      ctx.beginPath();
      ctx.arc(ex, ey, tile * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fef3c7";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (state.showAiSight && state.predictions.length && state.status === "playing") {
      const top = state.predictions[0];
      if (top && !(top.x === state.player.x && top.y === state.player.y)) {
        const px = ox + (state.player.x + 0.5) * tile;
        const py = oy + (state.player.y + 0.5) * tile;
        const tx = ox + (top.x + 0.5) * tile;
        const ty = oy + (top.y + 0.5) * tile;

        ctx.save();
        ctx.strokeStyle = "rgba(192, 132, 252, 0.88)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.strokeStyle = "#c084fc";
        ctx.strokeRect(ox + top.x * tile + 7, oy + top.y * tile + 7, tile - 14, tile - 14);
        ctx.fillStyle = "#f3e8ff";
        ctx.font = `bold ${Math.max(9, Math.floor(tile * 0.22))}px monospace`;
        ctx.textAlign = "center";
        ctx.fillText(`${Math.round(top.prob * 100)}%`, tx, oy + top.y * tile + 14);
        ctx.restore();
      }
    }

    if (state.oracleHint) {
      const hx = ox + state.oracleHint.x * tile;
      const hy = oy + state.oracleHint.y * tile;
      ctx.save();
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 2.6;
      ctx.strokeRect(hx + 3, hy + 3, tile - 6, tile - 6);
      ctx.restore();
    }

    for (const s of state.sentinels) {
      const sx = ox + (s.rx + 0.5) * tile;
      const sy = oy + (s.ry + 0.5) * tile;

      if (s.stun === 0) {
        const angle = Math.atan2(s.facing.dy, s.facing.dx);
        const coneGrad = ctx.createRadialGradient(sx, sy, 4, sx, sy, tile * 2.2);
        coneGrad.addColorStop(0, "rgba(244, 63, 94, 0.32)");
        coneGrad.addColorStop(1, "rgba(244, 63, 94, 0)");
        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.arc(sx, sy, tile * 2.2, angle - 0.5, angle + 0.5);
        ctx.closePath();
        ctx.fill();
      }

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(t * (s.stun > 0 ? 0.5 : 2.3));
      const r = tile * 0.29;
      ctx.fillStyle = s.stun > 0 ? "#38bdf8" : "#f43f5e";
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.9, r * 0.8);
      ctx.lineTo(0, r * 0.4);
      ctx.lineTo(-r * 0.9, r * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = s.stun > 0 ? "#bae6fd" : "#fecdd3";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = s.stun > 0 ? "#7dd3fc" : "#fda4af";
      ctx.font = `bold ${Math.max(9, Math.floor(tile * 0.21))}px monospace`;
      ctx.textAlign = "center";
      ctx.fillText(
        s.stun > 0 ? `STUN ${s.stun}` : s.role === "interceptor" ? "BETA" : s.role === "patroller" ? "GAMMA" : "ALPHA",
        sx,
        sy + tile * 0.42
      );
    }

    {
      const px = ox + (state.player.rx + 0.5) * tile;
      const py = oy + (state.player.ry + 0.5) * tile;
      const aura = ctx.createRadialGradient(px, py, 2, px, py, tile * 0.52);
      aura.addColorStop(0, "rgba(56, 189, 248, 0.52)");
      aura.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(px, py, tile * 0.52, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = state.cloakTurns > 0 ? 0.55 + 0.35 * Math.sin(t * 16) : 1;
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(px, py, tile * 0.27, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f0f9ff";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(ox + p.x * tile, oy + p.y * tile, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.y -= 0.015;
      ft.life -= 0.022;
      if (ft.life <= 0) {
        state.floatingTexts.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = ft.life;
      ctx.fillStyle = ft.color;
      ctx.font = `bold ${Math.max(11, Math.floor(tile * 0.24))}px monospace`;
      ctx.textAlign = "center";
      ctx.fillText(ft.text, ox + ft.x * tile, oy + ft.y * tile);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
    requestAnimationFrame(renderFrame);
  }

  window.addEventListener("keydown", (e) => {
    if (document.activeElement === $("commsInput")) {
      if (e.key === "Enter") {
        e.preventDefault();
        sendComms();
      }
      return;
    }
    if (state.status !== "playing") return;

    const k = e.key.toLowerCase();
    if (k === "arrowup" || k === "w") { e.preventDefault(); resolveTurn("up", 0, -1); }
    else if (k === "arrowdown" || k === "s") { e.preventDefault(); resolveTurn("down", 0, 1); }
    else if (k === "arrowleft" || k === "a") { e.preventDefault(); resolveTurn("left", -1, 0); }
    else if (k === "arrowright" || k === "d") { e.preventDefault(); resolveTurn("right", 1, 0); }
    else if (k === " ") { e.preventDefault(); resolveTurn("wait", 0, 0); }
    else if (k === "r") { e.preventDefault(); triggerRewind(); }
    else if (k === "1" || k === "q") { e.preventDefault(); triggerEmp(); }
    else if (k === "2" || k === "e") { e.preventDefault(); triggerDecoy(); }
    else if (k === "3" || k === "f") { e.preventDefault(); triggerOracle(); }
    else if (k === "x") { e.preventDefault(); toggleAiSight(); }
  });

  canvas.addEventListener("click", (e) => {
    if (state.status !== "playing") return;
    const { tile, ox, oy } = getLayout();
    const rect = canvas.getBoundingClientRect();
    const gx = Math.floor((e.clientX - rect.left - ox) / tile);
    const gy = Math.floor((e.clientY - rect.top - oy) / tile);
    const dx = gx - state.player.x;
    const dy = gy - state.player.y;

    if (dx === 0 && dy === 0) resolveTurn("wait", 0, 0);
    else if (dx === 1 && dy === 0) resolveTurn("right", 1, 0);
    else if (dx === -1 && dy === 0) resolveTurn("left", -1, 0);
    else if (dx === 0 && dy === 1) resolveTurn("down", 0, 1);
    else if (dx === 0 && dy === -1) resolveTurn("up", 0, -1);
  });

  $("startBtn").onclick = () => {
    $("titleOverlay").classList.remove("open");
    state.status = "playing";
    Audio.oracle();
    addChatMessage("vex", state.sectorMeta.tip, "BRIEFING");
    addChatMessage("aria", "New neural signature detected. Stay unpredictable if you can.", "OBSERVING");
  };

  $("btnWait").onclick = () => resolveTurn("wait", 0, 0);
  $("btnRewind").onclick = triggerRewind;
  $("btnEmp").onclick = triggerEmp;
  $("btnDecoy").onclick = triggerDecoy;
  $("btnOracle").onclick = triggerOracle;
  $("aiSightBtn").onclick = toggleAiSight;

  $("soundBtn").onclick = () => {
    Audio.enabled = !Audio.enabled;
    $("soundBtn").textContent = Audio.enabled ? "Audio: ON" : "Audio: OFF";
  };

  $("resetAiBtn").onclick = () => {
    aria.resetMemory();
    recomputeAiTelemetry();
    updateHud();
    addLog("SYS", "ARIA neural weights wiped.", "sys");
    addChatMessage("aria", "Memory purged. Habits return quickly.", "REBOOT");
  };

  $("retryBtn").onclick = () => {
    $("endModal").classList.remove("open");
    loadSector(state.sector, false);
  };

  $("nextSectorBtn").onclick = () => {
    $("endModal").classList.remove("open");
    loadSector(state.sector + 1, false);
  };

  $("sectorSelect").onchange = (e) => {
    $("endModal").classList.remove("open");
    $("titleOverlay").classList.remove("open");
    loadSector(Number(e.target.value) || 1, false);
  };

  document.querySelectorAll(".comms-tab").forEach((btn) => {
    btn.onclick = () => {
      state.commsTarget = btn.dataset.target;
      document.querySelectorAll(".comms-tab").forEach((b) => b.classList.toggle("active", b === btn));
      $("commsInput").placeholder =
        state.commsTarget === "aria"
          ? 'Bluff ("Going north") or taunt ARIA...'
          : 'Ask VEX ("Safest route?", "Scan bias")...';
    };
  });

  document.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.onclick = () => sendComms(btn.dataset.msg, btn.dataset.target);
  });

  $("commsSendBtn").onclick = () => sendComms();

  fetch("/api/health")
    .then((r) => r.json())
    .then((d) => {
      state.aiProvider = d.aiProvider || "neural-local";
      const pill = $("aiModePill");
      if (state.aiProvider === "gemini") {
        pill.textContent = `AI: GEMINI LIVE (${(d.model || "3.5-flash-lite").toUpperCase()})`;
        pill.classList.add("live");
      } else {
        pill.textContent = state.aiProvider === "neural-local" ? "AI: LOCAL NEURAL CORE" : `AI: ${state.aiProvider.toUpperCase()}`;
      }
    })
    .catch(() => {});

  loadSector(1, true);
  requestAnimationFrame(renderFrame);
})();
