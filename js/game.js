(function () {
  const { AriaBrain, runVexOracle, isPassable, manhattan } = window.ChronoAI;
  const { getSector } = window.ChronoLevels;
  const Audio = window.ChronoAudio;

  const canvas = document.getElementById("arenaCanvas");
  const ctx = canvas.getContext("2d");
  const aria = new AriaBrain();

  const THEMES = [
    { name: "Solaris Teal", cls: "", accent: "#2dd4bf", gold: "#f6c453", crimson: "#ff5c7c", violet: "#818cf8" },
    { name: "Crimson Dusk", cls: "theme-dusk", accent: "#38bdf8", gold: "#fb923c", crimson: "#f43f5e", violet: "#c084fc" },
    { name: "Emerald Matrix", cls: "theme-matrix", accent: "#34d399", gold: "#facc15", crimson: "#fb7185", violet: "#60a5fa" }
  ];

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
    player: { x: 1, y: 1, rx: 1, ry: 1, facing: { dx: 1, dy: 0 }, walkPhase: 0 },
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
    view3d: true,
    themeIdx: 0,
    combo: 1.0,
    comboDecay: 0,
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

  function themeColors() {
    return THEMES[state.themeIdx] || THEMES[0];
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
    state.floatingTexts.push({ x: gx + 0.5, y: gy + 0.15, text, color, life: 1 });
  }

  function boostCombo(amount = 0.5) {
    state.combo = Math.min(3.0, Math.round((state.combo + amount) * 10) / 10);
    state.comboDecay = 6;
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
    state.combo = 1.0;
    state.comboDecay = 0;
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
          state.player = { x, y, rx: x, ry: y, facing: { dx: 1, dy: 0 }, walkPhase: 0 };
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
    const pts = Math.round(150 * state.combo);
    state.totalScore += pts;
    boostCombo(0.5);
    Audio.core();
    spawnParticles(pos.x, pos.y, themeColors().accent, 24, 3.2);
    spawnFloatingText(pos.x, pos.y, byEcho ? `ECHO +${pts}` : `+${pts} x${state.combo.toFixed(1)}`, themeColors().accent);
    addLog("CORE", `${byEcho ? "Echo" : "Operator"} secured Core (+${pts} pts, x${state.combo.toFixed(1)}).`, "core");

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
      const dx = next.x - state.echo.x;
      const dy = next.y - state.echo.y;
      if (dx !== 0 || dy !== 0) {
        state.echo.facing = { dx, dy };
        state.echo.walkPhase += 1.6;
      }
      state.echo.x = next.x;
      state.echo.y = next.y;
      checkCorePickup(state.echo, true);
    } else if (state.echo.lingerTurns > 0) {
      state.echo.lingerTurns--;
    } else {
      spawnParticles(state.echo.x, state.echo.y, themeColors().gold, 16);
      state.echo = null;
      addLog("ECHO", "Temporal Echo faded.", "echo");
    }
  }

  function advanceEnemiesAndCheck() {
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
      spawnParticles(plan.newTrap.x, plan.newTrap.y, themeColors().crimson, 12);
      addLog("ARIA", `Armed Stasis Mine at (${plan.newTrap.x}, ${plan.newTrap.y}).`, "warn");
    }

    for (const move of plan.moves) {
      const s = state.sentinels.find((item) => item.id === move.id);
      if (!s) continue;
      s.x = move.to.x;
      s.y = move.to.y;

      if (state.echo && s.x === state.echo.x && s.y === state.echo.y && s.stun === 0) {
        s.stun = 1;
        boostCombo(0.5);
        spawnParticles(s.x, s.y, themeColors().gold, 12);
        spawnFloatingText(s.x, s.y, "ECHO STUN", themeColors().gold);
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

  function resolveTurn(dirName, dx, dy) {
    if (state.status !== "playing") return;

    const prevPos = { x: state.player.x, y: state.player.y };
    const nx = prevPos.x + dx;
    const ny = prevPos.y + dy;

    if (dx !== 0 || dy !== 0) {
      state.player.facing = { dx, dy };
    }

    if (dirName !== "wait" && !isPassable(state.grid, state.gateOpen, nx, ny)) {
      spawnFloatingText(nx, ny, "BLOCKED", themeColors().crimson);
      return;
    }

    state.turn++;
    state.oracleHint = null;
    if (state.cloakTurns > 0) state.cloakTurns--;
    if (state.comboDecay > 0) {
      state.comboDecay--;
      if (state.comboDecay === 0) state.combo = 1.0;
    }

    state.player.x = nx;
    state.player.y = ny;
    if (dirName === "wait") {
      Audio.wait();
    } else {
      state.player.walkPhase += 1.65;
      Audio.step();
    }

    state.history.push({ x: nx, y: ny });
    if (state.history.length > 7) state.history.shift();

    aria.recordPlayerMove(prevPos, state.player, dirName, state);
    checkCorePickup(state.player, false);

    const pad = state.chronoPads.find((p) => !p.used && p.x === nx && p.y === ny);
    if (pad) {
      pad.used = true;
      state.chronoCharges++;
      Audio.oracle();
      spawnParticles(nx, ny, themeColors().gold, 18);
      spawnFloatingText(nx, ny, "+1 CHRONO", themeColors().gold);
      addLog("CHRONO", "Absorbed Chrono Node (+1 charge).", "echo");
    }

    stepEcho();
    if (state.decoy && --state.decoy.ttl <= 0) state.decoy = null;

    advanceEnemiesAndCheck();
  }

  function applyDamage(reason) {
    state.integrity = Math.max(0, state.integrity - 1);
    state.cloakTurns = 2;
    state.combo = 1.0;
    state.comboDecay = 0;
    state.shake = 15;
    Audio.hit();
    spawnParticles(state.player.x, state.player.y, themeColors().crimson, 26, 3.4);
    spawnFloatingText(state.player.x, state.player.y, "-1 SHIELD", themeColors().crimson);
    addLog("HIT", reason, "warn");

    if (state.integrity <= 0) {
      state.status = "lost";
      updateHud();
      showEndModal(false);
    }
  }

  function winSector() {
    state.status = "won";
    const bonus = Math.round((state.integrity * 100 + state.chronoCharges * 50 + Math.max(0, 300 - state.turn * 8)) * state.combo);
    state.totalScore += bonus;
    Audio.victory();
    spawnParticles(state.exit.x, state.exit.y, "#34d399", 40, 4.2);
    addLog("WIN", `Sector ${state.sector} cleared (+${bonus} pts).`, "win");
    updateHud();
    showEndModal(true, bonus);
  }

  function triggerRewind() {
    if (state.status !== "playing") return;
    if (state.chronoCharges <= 0) return spawnFloatingText(state.player.x, state.player.y, "NO CHRONO", themeColors().crimson);
    if (state.history.length < 2) return spawnFloatingText(state.player.x, state.player.y, "NEED 1+ MOVE", themeColors().gold);

    const anchor = state.history[0];
    const script = state.history.slice(1);
    state.chronoCharges--;
    aria.echoUsageCount++;

    state.echo = {
      x: anchor.x,
      y: anchor.y,
      rx: anchor.x,
      ry: anchor.y,
      facing: { ...state.player.facing },
      walkPhase: 0,
      script,
      stepIdx: 0,
      lingerTurns: 2
    };
    state.player.x = anchor.x;
    state.player.y = anchor.y;
    state.history = [{ x: anchor.x, y: anchor.y }];

    Audio.rewind();
    spawnParticles(anchor.x, anchor.y, themeColors().gold, 28, 3.6);
    spawnFloatingText(anchor.x, anchor.y, "TIMELINE SPLIT!", themeColors().gold);
    addLog("CHRONO", `Rewound ${script.length} turns. 3D Echo deployed.`, "echo");
    updateGateState();
    recomputeAiTelemetry();
    updateHud();
  }

  function triggerEmp() {
    if (state.status !== "playing") return;
    if (state.energy <= 0) return spawnFloatingText(state.player.x, state.player.y, "NO ENERGY", themeColors().crimson);
    state.energy--;
    Audio.emp();
    spawnParticles(state.player.x, state.player.y, themeColors().accent, 34, 4);

    let stunned = 0;
    for (const s of state.sentinels) {
      if (manhattan(state.player, s) <= 3) {
        s.stun = Math.max(s.stun, 3);
        stunned++;
        spawnParticles(s.x, s.y, themeColors().accent, 16);
        spawnFloatingText(s.x, s.y, "STUN 3T", themeColors().accent);
      }
    }

    const before = state.anomalies.length;
    state.anomalies = state.anomalies.filter((a) => manhattan(state.player, a) > 3);
    spawnFloatingText(state.player.x, state.player.y, "EMP PULSE", themeColors().accent);
    addLog("EMP", `Stunned ${stunned} Sentinel(s), cleared ${before - state.anomalies.length} mine(s).`, "core");
    updateHud();
  }

  function triggerDecoy() {
    if (state.status !== "playing") return;
    if (state.energy <= 0) return spawnFloatingText(state.player.x, state.player.y, "NO ENERGY", themeColors().crimson);
    state.energy--;
    state.decoy = { x: state.player.x, y: state.player.y, ttl: 4 };
    Audio.decoy();
    spawnParticles(state.player.x, state.player.y, themeColors().violet, 22, 3);
    spawnFloatingText(state.player.x, state.player.y, "DECOY ACTIVE", themeColors().violet);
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

  function triggerPhaseDash() {
    if (state.status !== "playing") return;
    if (state.energy <= 0) return spawnFloatingText(state.player.x, state.player.y, "NO ENERGY", themeColors().crimson);

    const { dx, dy } = state.player.facing;
    const tx = state.player.x + dx * 2;
    const ty = state.player.y + dy * 2;
    const fx = state.player.x + dx;
    const fy = state.player.y + dy;

    let dest = null;
    if (isPassable(state.grid, state.gateOpen, tx, ty)) dest = { x: tx, y: ty };
    else if (isPassable(state.grid, state.gateOpen, fx, fy)) dest = { x: fx, y: fy };

    if (!dest) {
      spawnFloatingText(state.player.x, state.player.y, "DASH BLOCKED", themeColors().crimson);
      return;
    }

    state.energy--;
    state.turn++;
    state.cloakTurns = Math.max(state.cloakTurns, 1);
    const prevPos = { x: state.player.x, y: state.player.y };

    spawnParticles(prevPos.x, prevPos.y, themeColors().accent, 18, 2.8);
    state.player.x = dest.x;
    state.player.y = dest.y;
    state.player.walkPhase += 2.2;
    Audio.dash();
    spawnParticles(dest.x, dest.y, themeColors().gold, 22, 3.2);
    spawnFloatingText(dest.x, dest.y, "PHASE DASH!", themeColors().accent);
    addLog("DASH", `Phased to (${dest.x}, ${dest.y}).`, "core");

    state.history.push({ x: dest.x, y: dest.y });
    if (state.history.length > 7) state.history.shift();
    aria.recordPlayerMove(prevPos, state.player, "wait", state);

    checkCorePickup(state.player, false);
    stepEcho();
    if (state.decoy && --state.decoy.ttl <= 0) state.decoy = null;

    advanceEnemiesAndCheck();
  }

  function toggleAiSight() {
    state.showAiSight = !state.showAiSight;
    $("aiSightBtn").classList.toggle("active", state.showAiSight);
    $("aiSightBtn").textContent = state.showAiSight ? "AI Sight [X]: ON" : "AI Sight [X]: OFF";
  }

  function toggleView3d() {
    state.view3d = !state.view3d;
    $("view3dBtn").classList.toggle("active", state.view3d);
    $("view3dBtn").textContent = state.view3d ? "3D View [V]: ON" : "3D View [V]: OFF";
  }

  function cycleTheme() {
    state.themeIdx = (state.themeIdx + 1) % THEMES.length;
    document.body.className = THEMES[state.themeIdx].cls;
    $("themeBtn").textContent = THEMES[state.themeIdx].name.split(" ")[0];
    addLog("UI", `Palette switched to ${THEMES[state.themeIdx].name}.`, "sys");
  }

  function updateHud() {
    $("sectorTitle").textContent = state.sectorMeta.name;
    $("sectorSubtitle").textContent = state.sectorMeta.subtitle;
    $("coresValue").textContent = `${state.totalCores - state.cores.length} / ${state.totalCores}`;
    $("comboValue").textContent = `x${state.combo.toFixed(1)}`;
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
    $("btnDash").disabled = state.energy <= 0 || state.status !== "playing";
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
    const tc = themeColors();
    const weights = [aria.goalAffinity, aria.evasionAffinity, aria.momentumAffinity, aria.bluffSusceptibility];
    const labels = ["CORE", "EVADE", "MOMENT", "TRUST"];
    const inputY = [18, 44, 70, 96];
    const hiddenY = [28, 58, 88];
    const outputY = 56;

    let lines = "";
    inputY.forEach((iy, i) => {
      hiddenY.forEach((hy, j) => {
        const strength = Math.min(1, 0.25 + weights[i] * (j % 2 === 0 ? 0.72 : 0.45));
        const stroke = weights[i] > 0.65 ? tc.crimson : tc.violet;
        lines += `<line x1="58" y1="${iy}" x2="132" y2="${hy}" stroke="${stroke}" stroke-opacity="${strength.toFixed(2)}" stroke-width="${(1 + strength * 1.4).toFixed(1)}" />`;
      });
    });
    hiddenY.forEach((hy) => {
      lines += `<line x1="132" y1="${hy}" x2="202" y2="${outputY}" stroke="${tc.accent}" stroke-opacity="${(0.32 + (accPct / 100) * 0.62).toFixed(2)}" stroke-width="1.8" />`;
    });

    let nodes = "";
    inputY.forEach((iy, i) => {
      const r = 4 + weights[i] * 3.2;
      nodes += `<circle cx="58" cy="${iy}" r="${r.toFixed(1)}" fill="${tc.violet}" />`;
      nodes += `<text x="6" y="${iy + 3}" fill="#94a3b8" font-size="8.5" font-family="monospace">${labels[i]}</text>`;
    });
    hiddenY.forEach((hy) => {
      nodes += `<circle cx="132" cy="${hy}" r="5.5" fill="#0f172a" stroke="${tc.violet}" stroke-width="1.8" />`;
    });
    nodes += `<circle cx="202" cy="${outputY}" r="12" fill="#0b1220" stroke="${tc.crimson}" stroke-width="2.2" />`;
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

    const pad = 26;
    const squash = state.view3d ? 0.84 : 1.0;
    const tileW = Math.floor(Math.min((cw - pad * 2) / state.width, (ch - pad * 2) / (state.height * squash)));
    const tileH = Math.floor(tileW * squash);
    const ox = Math.floor((cw - tileW * state.width) / 2);
    const oy = Math.floor((ch - tileH * state.height) / 2) + (state.view3d ? 8 : 0);
    return { cw, ch, tileW, tileH, ox, oy };
  }

  // Articulated 3D Humanoid Renderer (Operator & Golden Echo)
  function drawHumanoid3D(cx, cy, scale, facing, walkPhase, t, isEcho, cloak) {
    const tc = themeColors();
    const primary = isEcho ? tc.gold : tc.accent;
    const suitDark = isEcho ? "#78350f" : "#0f172a";
    const suitMid = isEcho ? "#d97706" : "#1e293b";
    const visor = isEcho ? "#fef3c7" : "#ecfeff";

    const bob = Math.sin(t * 4.2) * 1.4;
    const stride = Math.sin(walkPhase) * 4.2;

    ctx.save();
    ctx.globalAlpha = isEcho ? 0.84 : cloak ? 0.52 + 0.32 * Math.sin(t * 16) : 1;

    // Ground shadow + holographic base ring
    ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * scale, 11 * scale, 5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 3 * scale, 12.5 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Articulated 3D Legs
    const leftLegY = cy - 1 * scale + stride * 0.4;
    const rightLegY = cy - 1 * scale - stride * 0.4;
    ctx.fillStyle = suitDark;
    ctx.fillRect(cx - 5.5 * scale, cy - 12 * scale, 4.2 * scale, 11 * scale + (leftLegY - cy) * 0.3);
    ctx.fillRect(cx + 1.3 * scale, cy - 12 * scale, 4.2 * scale, 11 * scale + (rightLegY - cy) * 0.3);

    // Boots
    ctx.fillStyle = primary;
    ctx.fillRect(cx - 6 * scale, leftLegY - 2.5 * scale, 5 * scale, 3 * scale);
    ctx.fillRect(cx + 1 * scale, rightLegY - 2.5 * scale, 5 * scale, 3 * scale);

    // Back/Side Arms
    const armSwing = stride * 0.45;
    ctx.fillStyle = suitMid;
    ctx.fillRect(cx - 10 * scale, cy - 23 * scale - armSwing * 0.4, 3.6 * scale, 11 * scale);
    ctx.fillRect(cx + 6.4 * scale, cy - 23 * scale + armSwing * 0.4, 3.6 * scale, 11 * scale);

    // Tapered 3D Torso + Shoulder Pauldrons
    const ty = cy - 25 * scale + bob;
    const torsoGrad = ctx.createLinearGradient(cx - 8 * scale, ty, cx + 8 * scale, ty + 14 * scale);
    torsoGrad.addColorStop(0, suitMid);
    torsoGrad.addColorStop(1, suitDark);
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 8.5 * scale, ty);
    ctx.lineTo(cx + 8.5 * scale, ty);
    ctx.lineTo(cx + 6 * scale, ty + 14 * scale);
    ctx.lineTo(cx - 6 * scale, ty + 14 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Glowing Chest Core
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(cx + facing.dx * 1.5 * scale, ty + 6 * scale, 2.5 * scale, 0, Math.PI * 2);
    ctx.fill();

    // 3D Shaded Head & Helmet
    const hy = ty - 6.5 * scale;
    const headGrad = ctx.createRadialGradient(cx - 2 * scale, hy - 2 * scale, 1, cx, hy, 7 * scale);
    headGrad.addColorStop(0, isEcho ? "#fde68a" : "#475569");
    headGrad.addColorStop(1, suitDark);
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(cx, hy, 6.4 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Directional Cyber Visor
    const vx = cx + facing.dx * 2.8 * scale;
    const vy = hy + facing.dy * 1.8 * scale;
    ctx.fillStyle = visor;
    ctx.fillRect(vx - 3.6 * scale, vy - 1.4 * scale, 7.2 * scale, 2.6 * scale);

    ctx.restore();
  }

  // 3D Hovering Sentinel Mech
  function drawSentinel3D(cx, cy, scale, s, t) {
    const tc = themeColors();
    const stunned = s.stun > 0;
    const coreColor = stunned ? tc.accent : tc.crimson;
    const hover = Math.sin(t * 4.5 + s.id) * 3;

    ctx.save();
    ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * scale, 11 * scale, 5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    const by = cy - 16 * scale + hover;

    // Orbiting stabilizer ring
    ctx.strokeStyle = stunned ? "rgba(45, 212, 191, 0.6)" : "rgba(255, 92, 124, 0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(cx, by + 5 * scale, 12 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Armored 3D Diamond Chassis
    const grad = ctx.createLinearGradient(cx - 9 * scale, by - 10 * scale, cx + 9 * scale, by + 10 * scale);
    grad.addColorStop(0, stunned ? "#0e7490" : "#881337");
    grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx, by - 12 * scale);
    ctx.lineTo(cx + 10 * scale, by);
    ctx.lineTo(cx, by + 10 * scale);
    ctx.lineTo(cx - 10 * scale, by);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Glowing Optic Eye
    ctx.fillStyle = coreColor;
    ctx.beginPath();
    ctx.arc(cx + s.facing.dx * 3 * scale, by + s.facing.dy * 2 * scale, 3.2 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = stunned ? "#a5f3fc" : "#fecdd3";
    ctx.font = `bold ${Math.max(9, Math.floor(10 * scale))}px monospace`;
    ctx.textAlign = "center";
    ctx.fillText(
      stunned ? `STUN ${s.stun}` : s.role === "interceptor" ? "BETA" : s.role === "patroller" ? "GAMMA" : "ALPHA",
      cx,
      cy + 13 * scale
    );
    ctx.restore();
  }

  // 3D Rotating Faceted Quantum Core
  function drawCore3D(cx, cy, scale, t, seed) {
    const tc = themeColors();
    const bob = Math.sin(t * 3.6 + seed) * 3;
    const ry = cy - 12 * scale + bob;
    const spin = Math.cos(t * 2.4 + seed);
    const w = Math.max(3.5, Math.abs(spin) * 9.5) * scale;
    const h = 11 * scale;

    const glow = ctx.createRadialGradient(cx, ry, 1, cx, ry, 18 * scale);
    glow.addColorStop(0, `${tc.accent}88`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, ry, 18 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Left shaded facet
    ctx.fillStyle = tc.accent;
    ctx.beginPath();
    ctx.moveTo(cx, ry - h);
    ctx.lineTo(cx, ry + h);
    ctx.lineTo(cx - w, ry);
    ctx.closePath();
    ctx.fill();

    // Right brighter facet
    ctx.fillStyle = "#ecfeff";
    ctx.beginPath();
    ctx.moveTo(cx, ry - h);
    ctx.lineTo(cx + w, ry);
    ctx.lineTo(cx, ry + h);
    ctx.closePath();
    ctx.fill();
  }

  function renderFrame(now) {
    const t = now * 0.001;
    const { cw, ch, tileW, tileH, ox, oy } = getLayout();
    const tc = themeColors();
    const scale = tileW / 54;
    const wallH = state.view3d ? Math.round(tileW * 0.34) : 0;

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

    const boardW = tileW * state.width;
    const boardH = tileH * state.height;

    // 1. Floor Grid Pass
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        const px = ox + x * tileW;
        const py = oy + y * tileH;
        if (state.grid[y][x] === "#") continue;

        ctx.fillStyle = (x + y) % 2 === 0 ? "#0a1324" : "#0e1930";
        ctx.fillRect(px + 1, py + 1, tileW - 2, tileH - 2);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.1)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 1, py + 1, tileW - 2, tileH - 2);

        if (state.showAiSight && state.belief[y]) {
          const b = state.belief[y][x] || 0;
          if (b > 0.06) {
            ctx.fillStyle = `rgba(129, 140, 248, ${Math.min(0.45, b * 0.54)})`;
            ctx.fillRect(px + 2, py + 2, tileW - 4, tileH - 4);
          }
        }
      }
    }

    // Radar sweep line
    const scanY = oy + ((t * 42) % boardH);
    const scanGrad = ctx.createLinearGradient(0, scanY - 24, 0, scanY + 6);
    scanGrad.addColorStop(0, "rgba(45, 212, 191, 0)");
    scanGrad.addColorStop(1, "rgba(45, 212, 191, 0.07)");
    ctx.fillStyle = scanGrad;
    ctx.fillRect(ox, Math.max(oy, scanY - 24), boardW, 30);

    // Adjacent move highlights
    if (state.status === "playing") {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ax = state.player.x + dx;
        const ay = state.player.y + dy;
        if (isPassable(state.grid, state.gateOpen, ax, ay)) {
          ctx.strokeStyle = tc.accent;
          ctx.globalAlpha = 0.25 + 0.14 * Math.sin(t * 4);
          ctx.lineWidth = 1.5;
          ctx.strokeRect(ox + ax * tileW + 4, oy + ay * tileH + 4, tileW - 8, tileH - 8);
          ctx.globalAlpha = 1;
        }
      }
    }

    // Switch <-> Gate Circuit & Floor Pads
    if (state.switchPos && state.gatePos) {
      const sx = ox + (state.switchPos.x + 0.5) * tileW;
      const sy = oy + (state.switchPos.y + 0.5) * tileH;
      const gx = ox + (state.gatePos.x + 0.5) * tileW;
      const gy = oy + (state.gatePos.y + 0.5) * tileH;

      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -t * 22;
      ctx.strokeStyle = state.gateOpen ? "rgba(52, 211, 153, 0.72)" : "rgba(246, 196, 83, 0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(gx, gy);
      ctx.stroke();

      const prog = (t * 0.8) % 1;
      ctx.fillStyle = state.gateOpen ? "#34d399" : tc.gold;
      ctx.beginPath();
      ctx.arc(sx + (gx - sx) * prog, sy + (gy - sy) * prog, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const spx = ox + state.switchPos.x * tileW;
      const spy = oy + state.switchPos.y * tileH;
      ctx.fillStyle = state.gateOpen ? "rgba(52, 211, 153, 0.28)" : "rgba(246, 196, 83, 0.22)";
      ctx.fillRect(spx + 6, spy + 6, tileW - 12, tileH - 12);
      ctx.strokeStyle = state.gateOpen ? "#34d399" : tc.gold;
      ctx.lineWidth = 2;
      ctx.strokeRect(spx + 6, spy + 6, tileW - 12, tileH - 12);
      ctx.fillStyle = state.gateOpen ? "#34d399" : tc.gold;
      ctx.font = `bold ${Math.max(10, Math.floor(tileW * 0.27))}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("S", sx, sy);

      const gpx = ox + state.gatePos.x * tileW;
      const gpy = oy + state.gatePos.y * tileH;
      if (!state.gateOpen) {
        ctx.fillStyle = "rgba(255, 92, 124, 0.24)";
        ctx.fillRect(gpx + 3, gpy + 3, tileW - 6, tileH - 6);
        for (let b = 0; b < 3; b++) {
          const ly = gpy + tileH * (0.25 + b * 0.25);
          ctx.strokeStyle = `rgba(255, 92, 124, ${0.65 + 0.35 * Math.sin(t * 9 + b)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(gpx + 4, ly);
          ctx.lineTo(gpx + tileW - 4, ly);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = "rgba(52, 211, 153, 0.6)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(gpx + 5, gpy + 5, tileW - 10, tileH - 10);
      }
    }

    for (const pad of state.chronoPads) {
      if (pad.used) continue;
      const cx = ox + (pad.x + 0.5) * tileW;
      const cy = oy + (pad.y + 0.5) * tileH;
      ctx.strokeStyle = tc.gold;
      ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 4.5);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, tileW * 0.27, tileH * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = tc.gold;
      ctx.font = `bold ${Math.max(10, Math.floor(tileW * 0.24))}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("T", cx, cy);
    }

    // Extraction Portal
    {
      const ex = ox + (state.exit.x + 0.5) * tileW;
      const ey = oy + (state.exit.y + 0.5) * tileH;
      const unlocked = state.cores.length === 0;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(t * (unlocked ? 1.9 : 0.35));
      ctx.strokeStyle = unlocked ? "#34d399" : "#475569";
      ctx.lineWidth = unlocked ? 2.8 : 1.8;
      const r = tileW * 0.3;
      ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = unlocked ? "rgba(52, 211, 153, 0.8)" : "rgba(71, 85, 105, 0.6)";
      ctx.strokeRect(-r * 0.6, -r * 0.6, r * 1.2, r * 1.2);
      ctx.restore();
    }

    // Anomaly Mines
    for (const a of state.anomalies) {
      const ax = ox + (a.x + 0.5) * tileW;
      const ay = oy + (a.y + 0.5) * tileH;
      ctx.strokeStyle = tc.crimson;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(ax, ay, tileW * 0.27, tileH * 0.23, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 92, 124, 0.38)";
      ctx.beginPath();
      ctx.arc(ax, ay, tileW * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }

    // Chrono Anchor Trail
    if (state.history.length >= 2) {
      ctx.save();
      ctx.strokeStyle = "rgba(246, 196, 83, 0.35)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      state.history.forEach((pt, idx) => {
        const hx = ox + (pt.x + 0.5) * tileW;
        const hy = oy + (pt.y + 0.5) * tileH;
        if (idx === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      });
      ctx.stroke();
      const anchor = state.history[0];
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = tc.gold;
      ctx.beginPath();
      ctx.ellipse(ox + (anchor.x + 0.5) * tileW, oy + (anchor.y + 0.5) * tileH, tileW * 0.28, tileH * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Decoy
    if (state.decoy) {
      const dx = ox + (state.decoy.x + 0.5) * tileW;
      const dy = oy + (state.decoy.y + 0.5) * tileH;
      ctx.save();
      ctx.strokeStyle = tc.violet;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(dx, dy, tileW * 0.28, tileH * 0.23, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(129, 140, 248, 0.25)";
      ctx.fill();
      ctx.restore();
    }

    // Sentinel Vision Cones on Floor
    for (const s of state.sentinels) {
      if (s.stun > 0) continue;
      const sx = ox + (s.rx + 0.5) * tileW;
      const sy = oy + (s.ry + 0.5) * tileH;
      const angle = Math.atan2(s.facing.dy, s.facing.dx);
      const coneGrad = ctx.createRadialGradient(sx, sy, 4, sx, sy, tileW * 2.1);
      coneGrad.addColorStop(0, "rgba(255, 92, 124, 0.3)");
      coneGrad.addColorStop(1, "rgba(255, 92, 124, 0)");
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.arc(sx, sy, tileW * 2.1, angle - 0.5, angle + 0.5);
      ctx.closePath();
      ctx.fill();
    }

    // 2. Depth-Sorted 3D Pass (Walls, Cores, Echo, Sentinels, Operator)
    const renderQueue = [];
    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        if (state.grid[y][x] === "#") {
          renderQueue.push({ sortY: y + 0.5, type: "wall", x, y });
        }
      }
    }
    for (const c of state.cores) renderQueue.push({ sortY: c.y + 0.6, type: "core", c });
    if (state.echo) renderQueue.push({ sortY: state.echo.ry + 0.65, type: "echo" });
    for (const s of state.sentinels) renderQueue.push({ sortY: s.ry + 0.68, type: "sentinel", s });
    renderQueue.push({ sortY: state.player.ry + 0.7, type: "player" });

    renderQueue.sort((a, b) => a.sortY - b.sortY);

    for (const item of renderQueue) {
      if (item.type === "wall") {
        const px = ox + item.x * tileW;
        const py = oy + item.y * tileH;

        if (state.view3d) {
          // Ground ambient shadow
          ctx.fillStyle = "rgba(2, 6, 23, 0.42)";
          ctx.fillRect(px + 4, py + tileH - 2, tileW - 2, 7);

          // Front 3D extruded wall face
          ctx.fillStyle = "#0e1729";
          ctx.fillRect(px + 1, py + tileH - wallH, tileW - 2, wallH);
          ctx.fillStyle = "rgba(45, 212, 191, 0.08)";
          ctx.fillRect(px + 3, py + tileH - wallH + 3, tileW - 6, 2);

          // Top roof cap
          const capGrad = ctx.createLinearGradient(px, py - wallH, px + tileW, py + tileH - wallH);
          capGrad.addColorStop(0, "#243452");
          capGrad.addColorStop(1, "#131e33");
          ctx.fillStyle = capGrad;
          ctx.fillRect(px + 1, py - wallH + 1, tileW - 2, tileH - 2);
          ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 1.5, py - wallH + 1.5, tileW - 3, tileH - 3);
        } else {
          ctx.fillStyle = "#142038";
          ctx.fillRect(px + 2, py + 2, tileW - 4, tileH - 4);
          ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
          ctx.strokeRect(px + 2.5, py + 2.5, tileW - 5, tileH - 5);
        }
      } else if (item.type === "core") {
        const cx = ox + (item.c.x + 0.5) * tileW;
        const cy = oy + (item.c.y + 0.58) * tileH;
        drawCore3D(cx, cy, scale, t, item.c.x + item.c.y);
      } else if (item.type === "echo") {
        const ex = ox + (state.echo.rx + 0.5) * tileW;
        const ey = oy + (state.echo.ry + 0.62) * tileH;
        drawHumanoid3D(ex, ey, scale, state.echo.facing, state.echo.walkPhase, t, true, false);
      } else if (item.type === "sentinel") {
        const sx = ox + (item.s.rx + 0.5) * tileW;
        const sy = oy + (item.s.ry + 0.62) * tileH;
        drawSentinel3D(sx, sy, scale, item.s, t);
      } else if (item.type === "player") {
        const px = ox + (state.player.rx + 0.5) * tileW;
        const py = oy + (state.player.ry + 0.62) * tileH;
        drawHumanoid3D(px, py, scale, state.player.facing, state.player.walkPhase, t, false, state.cloakTurns > 0);
      }
    }

    // AI X-Ray Prediction Vector
    if (state.showAiSight && state.predictions.length && state.status === "playing") {
      const top = state.predictions[0];
      if (top && !(top.x === state.player.x && top.y === state.player.y)) {
        const px = ox + (state.player.x + 0.5) * tileW;
        const py = oy + (state.player.y + 0.5) * tileH;
        const tx = ox + (top.x + 0.5) * tileW;
        const ty = oy + (top.y + 0.5) * tileH;

        ctx.save();
        ctx.strokeStyle = tc.violet;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.strokeRect(ox + top.x * tileW + 7, oy + top.y * tileH + 7, tileW - 14, tileH - 14);
        ctx.fillStyle = "#e0e7ff";
        ctx.font = `bold ${Math.max(9, Math.floor(tileW * 0.21))}px monospace`;
        ctx.textAlign = "center";
        ctx.fillText(`${Math.round(top.prob * 100)}%`, tx, oy + top.y * tileH + 14);
        ctx.restore();
      }
    }

    if (state.oracleHint) {
      const hx = ox + state.oracleHint.x * tileW;
      const hy = oy + state.oracleHint.y * tileH;
      ctx.save();
      ctx.strokeStyle = "#34d399";
      ctx.lineWidth = 2.6;
      ctx.strokeRect(hx + 3, hy + 3, tileW - 6, tileH - 6);
      ctx.restore();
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
      ctx.arc(ox + p.x * tileW, oy + p.y * tileH, p.size, 0, Math.PI * 2);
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
      ctx.font = `bold ${Math.max(11, Math.floor(tileW * 0.23))}px monospace`;
      ctx.textAlign = "center";
      ctx.fillText(ft.text, ox + ft.x * tileW, oy + ft.y * tileH);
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
    else if (k === "4" || k === "shift") { e.preventDefault(); triggerPhaseDash(); }
    else if (k === "x") { e.preventDefault(); toggleAiSight(); }
    else if (k === "v") { e.preventDefault(); toggleView3d(); }
  });

  canvas.addEventListener("click", (e) => {
    if (state.status !== "playing") return;
    const { tileW, tileH, ox, oy } = getLayout();
    const rect = canvas.getBoundingClientRect();
    const gx = Math.floor((e.clientX - rect.left - ox) / tileW);
    const gy = Math.floor((e.clientY - rect.top - oy) / tileH);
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
  $("btnDash").onclick = triggerPhaseDash;
  $("aiSightBtn").onclick = toggleAiSight;
  $("view3dBtn").onclick = toggleView3d;
  $("themeBtn").onclick = cycleTheme;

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
