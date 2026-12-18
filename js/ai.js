(function () {
  const DIRS = [
    { name: "up", dx: 0, dy: -1 },
    { name: "down", dx: 0, dy: 1 },
    { name: "left", dx: -1, dy: 0 },
    { name: "right", dx: 1, dy: 0 },
    { name: "wait", dx: 0, dy: 0 }
  ];

  function manhattan(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }

  function isPassable(grid, gateOpen, x, y) {
    if (y < 0 || y >= grid.length || x < 0 || x >= grid[0].length) return false;
    const ch = grid[y][x];
    return ch !== "#" && !(ch === "G" && !gateOpen);
  }

  function hasLineOfSight(grid, gateOpen, a, b, maxRange = 5) {
    if (manhattan(a, b) > maxRange) return false;
    let x0 = a.x;
    let y0 = a.y;
    const dx = Math.abs(b.x - x0);
    const dy = Math.abs(b.y - y0);
    const sx = x0 < b.x ? 1 : -1;
    const sy = y0 < b.y ? 1 : -1;
    let err = dx - dy;

    while (true) {
      if ((x0 !== a.x || y0 !== a.y) && !isPassable(grid, gateOpen, x0, y0)) return false;
      if (x0 === b.x && y0 === b.y) return true;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  function findPathAStar(grid, gateOpen, start, goal) {
    if (start.x === goal.x && start.y === goal.y) return [start];
    const key = (p) => `${p.x},${p.y}`;
    const open = [{ x: start.x, y: start.y, g: 0, f: manhattan(start, goal) }];
    const cameFrom = new Map();
    const gScore = new Map([[key(start), 0]]);
    const closed = new Set();

    while (open.length) {
      open.sort((a, b) => a.f - b.f);
      const curr = open.shift();
      const cKey = key(curr);
      if (curr.x === goal.x && curr.y === goal.y) {
        const path = [{ x: curr.x, y: curr.y }];
        let k = cKey;
        while (cameFrom.has(k)) {
          const prev = cameFrom.get(k);
          path.unshift(prev);
          k = key(prev);
        }
        return path;
      }
      closed.add(cKey);

      for (const d of DIRS.slice(0, 4)) {
        const nx = curr.x + d.dx;
        const ny = curr.y + d.dy;
        if (!isPassable(grid, gateOpen, nx, ny)) continue;
        const nKey = `${nx},${ny}`;
        if (closed.has(nKey)) continue;
        const tentativeG = curr.g + 1;
        if (tentativeG < (gScore.get(nKey) ?? Infinity)) {
          cameFrom.set(nKey, { x: curr.x, y: curr.y });
          gScore.set(nKey, tentativeG);
          open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + manhattan({ x: nx, y: ny }, goal) });
        }
      }
    }
    return [start];
  }

  class AriaBrain {
    constructor() {
      this.resetMemory();
    }

    resetMemory() {
      this.dirCounts = { up: 1, down: 1, left: 1, right: 1, wait: 0.4 };
      this.transitions = {};
      DIRS.forEach((a) => {
        this.transitions[a.name] = { up: 1, down: 1, left: 1, right: 1, wait: 0.4 };
      });
      this.lastDir = null;
      this.goalAffinity = 0.65;
      this.evasionAffinity = 0.55;
      this.momentumAffinity = 0.5;
      this.echoUsageCount = 0;
      this.bluffSusceptibility = 0.9;
      this.bluffBias = null;
      this.lastTopPrediction = null;
      this.predictionResults = [];
      this.trapCooldown = 0;
      this.totalTurnsObserved = 0;
    }

    applyBluff(dir, strength) {
      if (!dir || strength <= 0) return;
      this.bluffBias = { dir, turnsLeft: 3, strength };
    }

    recordPlayerMove(prevPos, newPos, dirName, state) {
      this.totalTurnsObserved++;

      if (this.lastTopPrediction) {
        const hit = this.lastTopPrediction.x === newPos.x && this.lastTopPrediction.y === newPos.y ? 1 : 0;
        this.predictionResults.push(hit);
        if (this.predictionResults.length > 16) this.predictionResults.shift();
      }

      if (this.bluffBias) {
        if (dirName !== this.bluffBias.dir && dirName !== "wait") {
          this.bluffSusceptibility = Math.max(0.1, this.bluffSusceptibility - 0.24);
        }
        this.bluffBias.turnsLeft--;
        if (this.bluffBias.turnsLeft <= 0) this.bluffBias = null;
      }

      this.dirCounts[dirName] = (this.dirCounts[dirName] || 0) + 1;
      if (this.lastDir && this.transitions[this.lastDir]) {
        this.transitions[this.lastDir][dirName] = (this.transitions[this.lastDir][dirName] || 0) + 1.5;
      }

      if (this.lastDir && this.lastDir === dirName && dirName !== "wait") {
        this.momentumAffinity = Math.min(0.95, this.momentumAffinity * 0.85 + 0.15);
      } else if (dirName !== "wait") {
        this.momentumAffinity = Math.max(0.15, this.momentumAffinity * 0.92);
      }

      const targetGoal = this.getPrimaryObjective(state);
      if (targetGoal) {
        const delta = manhattan(prevPos, targetGoal) - manhattan(newPos, targetGoal);
        this.goalAffinity = Math.max(0.1, Math.min(0.95, this.goalAffinity * 0.85 + (delta > 0 ? 0.15 : 0.02)));
      }

      if (state.sentinels.length) {
        const nearest = state.sentinels.reduce((best, s) =>
          manhattan(prevPos, s) < manhattan(prevPos, best) ? s : best
        );
        const dBefore = manhattan(prevPos, nearest);
        if (dBefore <= 4) {
          const dAfter = manhattan(newPos, nearest);
          this.evasionAffinity = Math.max(
            0.1,
            Math.min(0.95, this.evasionAffinity * 0.85 + (dAfter > dBefore ? 0.15 : 0.02))
          );
        }
      }

      this.lastDir = dirName;
    }

    getPrimaryObjective(state) {
      if (state.cores.length > 0) {
        return state.cores.reduce((best, c) =>
          manhattan(state.player, c) < manhattan(state.player, best) ? c : best
        );
      }
      return state.exit;
    }

    getAccuracy() {
      if (!this.predictionResults.length) return 0.32;
      const sum = this.predictionResults.reduce((a, b) => a + b, 0);
      return Math.max(0.15, Math.min(0.96, sum / this.predictionResults.length));
    }

    getTopBias() {
      const entries = Object.entries(this.dirCounts).filter(([k]) => k !== "wait");
      entries.sort((a, b) => b[1] - a[1]);
      return entries[0]?.[0] || "balanced";
    }

    getArchetype() {
      if (this.echoUsageCount >= 2 && this.totalTurnsObserved >= 6) return "Temporal Trickster";
      if (this.goalAffinity > 0.72 && this.evasionAffinity < 0.5) return "Aggressive Rusher";
      if (this.evasionAffinity > 0.72) return "Calculated Ghost";
      if (this.momentumAffinity > 0.68) return "Momentum Sprinter";
      if (this.getAccuracy() < 0.35 && this.totalTurnsObserved >= 6) return "Chaos Breaker";
      return "Adaptive Infiltrator";
    }

    predictPlayerNext(state) {
      const candidates = [];
      const goal = this.getPrimaryObjective(state);
      const transRow = this.lastDir ? this.transitions[this.lastDir] : this.dirCounts;
      const transSum = Object.values(transRow).reduce((a, b) => a + b, 0) || 1;

      for (const d of DIRS) {
        const nx = state.player.x + d.dx;
        const ny = state.player.y + d.dy;
        if (!isPassable(state.grid, state.gateOpen, nx, ny)) continue;

        let score = ((transRow[d.name] || 0.5) / transSum) * 2.2;
        if (this.lastDir && d.name === this.lastDir && d.name !== "wait") score += this.momentumAffinity * 1.1;
        if (goal && manhattan({ x: nx, y: ny }, goal) < manhattan(state.player, goal)) {
          score += this.goalAffinity * 1.35;
        }
        if (state.sentinels.length) {
          const nearest = state.sentinels.reduce((best, s) =>
            manhattan(state.player, s) < manhattan(state.player, best) ? s : best
          );
          const dNow = manhattan(state.player, nearest);
          const dNext = manhattan({ x: nx, y: ny }, nearest);
          if (dNow <= 4 && dNext > dNow) score += this.evasionAffinity * 1.3;
          if (dNext === 0) score -= 2.5;
        }
        if (this.bluffBias && d.name === this.bluffBias.dir) score += this.bluffBias.strength * 2.6;
        if (d.name === "wait") score *= 0.45;

        candidates.push({ x: nx, y: ny, dir: d.name, raw: score });
      }

      const maxRaw = Math.max(...candidates.map((c) => c.raw), 0);
      const exps = candidates.map((c) => Math.exp((c.raw - maxRaw) * 1.6));
      const sumExp = exps.reduce((a, b) => a + b, 0) || 1;

      const result = candidates
        .map((c, i) => ({ x: c.x, y: c.y, dir: c.dir, prob: exps[i] / sumExp }))
        .sort((a, b) => b.prob - a.prob);

      this.lastTopPrediction = result[0] ? { x: result[0].x, y: result[0].y } : null;
      return result;
    }

    computeBeliefGrid(state, predictions) {
      const h = state.grid.length;
      const w = state.grid[0].length;
      const belief = Array.from({ length: h }, () => Array(w).fill(0));

      for (const pred of predictions) {
        belief[pred.y][pred.x] = Math.max(belief[pred.y][pred.x], pred.prob);
        for (const d of DIRS.slice(0, 4)) {
          const nx = pred.x + d.dx;
          const ny = pred.y + d.dy;
          if (isPassable(state.grid, state.gateOpen, nx, ny)) {
            belief[ny][nx] = Math.max(belief[ny][nx], pred.prob * 0.48);
          }
        }
      }

      if (state.decoy) belief[state.decoy.y][state.decoy.x] = Math.max(belief[state.decoy.y][state.decoy.x], 0.85);
      if (state.echo) belief[state.echo.y][state.echo.x] = Math.max(belief[state.echo.y][state.echo.x], 0.75);
      return belief;
    }

    planSentinels(state) {
      const predictions = this.predictPlayerNext(state);
      const topPred = predictions[0] || { x: state.player.x, y: state.player.y, dir: "wait", prob: 0.35 };
      const belief = this.computeBeliefGrid(state, predictions);

      const dirObj = DIRS.find((d) => d.name === topPred.dir) || DIRS[4];
      const step2x = topPred.x + dirObj.dx;
      const step2y = topPred.y + dirObj.dy;
      const intercept = isPassable(state.grid, state.gateOpen, step2x, step2y)
        ? { x: step2x, y: step2y }
        : { x: topPred.x, y: topPred.y };

      const moves = [];
      for (const s of state.sentinels) {
        if (s.stun > 0) {
          s.stun--;
          moves.push({ id: s.id, from: { x: s.x, y: s.y }, to: { x: s.x, y: s.y }, mode: "stunned" });
          continue;
        }

        let target = { x: state.player.x, y: state.player.y };
        let mode = s.role;

        if (state.decoy && manhattan(s, state.decoy) <= 6) {
          target = { x: state.decoy.x, y: state.decoy.y };
          mode = "decoy-lured";
        } else if (
          state.echo &&
          hasLineOfSight(state.grid, state.gateOpen, s, state.echo, 5) &&
          manhattan(s, state.echo) <= manhattan(s, state.player)
        ) {
          target = { x: state.echo.x, y: state.echo.y };
          mode = "echo-lured";
        } else if (state.cloakTurns === 0 && hasLineOfSight(state.grid, state.gateOpen, s, state.player, 4)) {
          target = { x: state.player.x, y: state.player.y };
          mode = "visual-lock";
        } else if (s.role === "interceptor") {
          target = intercept;
          mode = "predict-intercept";
        } else if (s.role === "patroller") {
          if (this.getAccuracy() >= 0.6 && state.cores.length) {
            target = topPred;
            mode = "high-alert";
          } else {
            const patrolTarget = state.cores[s.patrolIdx % Math.max(1, state.cores.length)] || state.exit;
            if (manhattan(s, patrolTarget) <= 1) s.patrolIdx++;
            target = patrolTarget;
            mode = "patrol";
          }
        }

        const path = findPathAStar(state.grid, state.gateOpen, s, target);
        const nextPos = path.length > 1 ? path[1] : { x: s.x, y: s.y };
        const occupied = moves.some((m) => m.to.x === nextPos.x && m.to.y === nextPos.y);
        const finalPos =
          occupied && !(nextPos.x === state.player.x && nextPos.y === state.player.y)
            ? { x: s.x, y: s.y }
            : nextPos;

        const fdx = finalPos.x - s.x;
        const fdy = finalPos.y - s.y;
        if (fdx !== 0 || fdy !== 0) s.facing = { dx: fdx, dy: fdy };

        moves.push({ id: s.id, from: { x: s.x, y: s.y }, to: finalPos, target, mode });
      }

      let newTrap = null;
      if (this.trapCooldown > 0) this.trapCooldown--;
      if (state.sector >= 3 && this.trapCooldown === 0 && this.getAccuracy() >= 0.52 && state.anomalies.length < 2) {
        const clear =
          state.grid[intercept.y]?.[intercept.x] === "." &&
          !(intercept.x === state.player.x && intercept.y === state.player.y) &&
          !state.cores.some((c) => c.x === intercept.x && c.y === intercept.y) &&
          !state.anomalies.some((a) => a.x === intercept.x && a.y === intercept.y);
        if (clear) {
          newTrap = { x: intercept.x, y: intercept.y, ttl: 5 };
          this.trapCooldown = 5;
        }
      }

      return { predictions, belief, intercept, moves, newTrap };
    }
  }

  function runVexOracle(state, ariaPredictions) {
    const candidates = [];
    const highRiskPred = ariaPredictions[0];

    for (const d of DIRS) {
      const nx = state.player.x + d.dx;
      const ny = state.player.y + d.dy;
      if (!isPassable(state.grid, state.gateOpen, nx, ny)) continue;

      let score = 0;
      const reasons = [];

      const minSentinelDist = state.sentinels.length
        ? Math.min(...state.sentinels.map((s) => manhattan({ x: nx, y: ny }, s) + (s.stun > 0 ? 2 : 0)))
        : 99;

      if (minSentinelDist === 0) {
        score -= 500;
        reasons.push("Direct Sentinel collision");
      } else if (minSentinelDist === 1) {
        score -= 160;
        reasons.push("Adjacent to Sentinel");
      } else if (minSentinelDist === 2) {
        score -= 35;
      } else {
        score += Math.min(20, minSentinelDist * 3);
      }

      if (state.anomalies.some((a) => a.x === nx && a.y === ny)) {
        score -= 220;
        reasons.push("Armed Stasis Mine");
      }
      if (state.cores.some((c) => c.x === nx && c.y === ny)) {
        score += 120;
        reasons.push("Secures Quantum Core");
      }
      if (state.cores.length === 0 && nx === state.exit.x && ny === state.exit.y) {
        score += 260;
        reasons.push("Immediate Extraction");
      }

      if (state.cores.length > 0) {
        const nearestCore = state.cores.reduce((best, c) =>
          manhattan({ x: nx, y: ny }, c) < manhattan({ x: nx, y: ny }, best) ? c : best
        );
        const path = findPathAStar(state.grid, state.gateOpen, { x: nx, y: ny }, nearestCore);
        const blocked = path.length <= 1 && !(nx === nearestCore.x && ny === nearestCore.y) && !state.gateOpen && state.switchPos;
        if (blocked) {
          const dSwitch = manhattan({ x: nx, y: ny }, state.switchPos);
          score -= dSwitch * 6;
          if (dSwitch === 0) {
            score += 55;
            reasons.push("Hold Switch [S] for Echo");
          } else {
            reasons.push("Move to Switch [S]");
          }
        } else {
          score -= path.length * 4;
          if (path.length <= 2) reasons.push("Approaches Core");
        }
      } else if (!state.gateOpen && state.switchPos) {
        const dSwitch = manhattan({ x: nx, y: ny }, state.switchPos);
        score -= dSwitch * 6;
        if (dSwitch === 0) {
          score += 55;
          reasons.push("Hold Switch [S] for Echo");
        }
      } else {
        const path = findPathAStar(state.grid, state.gateOpen, { x: nx, y: ny }, state.exit);
        score -= path.length * 5;
        reasons.push("Advances to Extraction");
      }

      if (state.grid[ny][nx] === "T" && state.chronoCharges < 2) {
        score += 35;
        reasons.push("Recharges Chrono");
      }
      if (highRiskPred && highRiskPred.x === nx && highRiskPred.y === ny && highRiskPred.prob > 0.38) {
        score -= 18;
      }
      if (d.name === "wait") score -= 8;

      const survivalPct = Math.max(10, Math.min(99, Math.round(55 + Math.min(40, minSentinelDist * 11) + (score > 0 ? 4 : -15))));
      candidates.push({ x: nx, y: ny, dir: d.name, score, survivalPct, reason: reasons[0] || "Optimal evasion vector" });
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates[0] || null;
  }

  window.ChronoAI = { AriaBrain, runVexOracle, findPathAStar, hasLineOfSight, isPassable, manhattan };
})();
