(function () {
  const SECTORS = [
    {
      id: 1,
      name: "SECTOR 01 // AWAKENING",
      subtitle: "Collect all 3 Quantum Cores and reach Extraction.",
      tip: "VEX: Use Arrow keys, WASD, or click glowing adjacent tiles. Toggle AI Sight [X] to expose ARIA's mind.",
      startChrono: 2,
      startEnergy: 2,
      sentinelRoles: ["chaser"],
      grid: [
        "###########",
        "#P..#....C#",
        "#.#.#.###.#",
        "#...C...#.#",
        "###.###.#.#",
        "#C..D.....#",
        "#.###.###.#",
        "#.....T..E#",
        "###########"
      ]
    },
    {
      id: 2,
      name: "SECTOR 02 // TEMPORAL PARADOX",
      subtitle: "Split your timeline to breach the Laser Gate.",
      tip: "VEX: Wait on Switch [S] for 3 turns [Space], then rewind [R] — your Echo holds Gate [G] open.",
      startChrono: 2,
      startEnergy: 2,
      sentinelRoles: ["chaser", "interceptor"],
      grid: [
        "###########",
        "#P..S.#C.E#",
        "#.#.#.#G###",
        "#...T...#.#",
        "###.###.#.#",
        "#C..D.....#",
        "#.#.###.#.#",
        "#..C..D...#",
        "###########"
      ]
    },
    {
      id: 3,
      name: "SECTOR 03 // PREDICTIVE AMBUSH",
      subtitle: "ARIA adapts to your patterns and deploys stasis mines.",
      tip: "VEX: Above 52% confidence ARIA plants Stasis Mines. Bluff her in Neural Link or drop a Decoy [2].",
      startChrono: 2,
      startEnergy: 2,
      sentinelRoles: ["chaser", "interceptor"],
      grid: [
        "###########",
        "#P..#C..#E#",
        "#.#.#.#.#G#",
        "#...T.....#",
        "#.##D##.#C#",
        "#C..S.....#",
        "#.#.###.#.#",
        "#.....D..C#",
        "###########"
      ]
    },
    {
      id: 4,
      name: "SECTOR 04 // TWIN INTERCEPT",
      subtitle: "Two Sentinels coordinate pursuit and predictive interception.",
      tip: "VEX: Beta aims 2 steps ahead of your momentum. Break rhythm or use Switch [S] + Rewind [R].",
      startChrono: 2,
      startEnergy: 3,
      sentinelRoles: ["interceptor", "chaser"],
      grid: [
        "###########",
        "#C..#S#..C#",
        "#.#.#.#.#.#",
        "#P..T...D.#",
        "###.###.###",
        "#...D..C..#",
        "#.#.#######",
        "#C..G...E.#",
        "###########"
      ]
    },
    {
      id: 5,
      name: "SECTOR 05 // SINGULARITY CORE",
      subtitle: "Final Vault: 5 Quantum Cores, 3 coordinated Sentinels.",
      tip: "VEX: Chain Chrono Pads [T] with EMP [1] and Echoes [R]. Bluff ARIA northward before diving south.",
      startChrono: 2,
      startEnergy: 3,
      sentinelRoles: ["chaser", "interceptor", "patroller"],
      grid: [
        "###########",
        "#C.S#C#..C#",
        "#.#.#.#.#.#",
        "#...T..D..#",
        "###.###.###",
        "#P.D..T..C#",
        "#.#########",
        "#C..G...E##",
        "###########"
      ]
    }
  ];

  function bfsReachable(grid, startX, startY) {
    const h = grid.length;
    const w = grid[0].length;
    const seen = new Set([`${startX},${startY}`]);
    const queue = [[startX, startY]];
    while (queue.length) {
      const [x, y] = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
        if (grid[ny][nx] === "#") continue;
        const key = `${nx},${ny}`;
        if (!seen.has(key)) {
          seen.add(key);
          queue.push([nx, ny]);
        }
      }
    }
    return seen;
  }

  function generateProceduralSector(sectorNum) {
    const w = 11;
    const h = 9;
    const grid = Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? "#" : "."))
    );

    for (let y = 2; y < h - 2; y += 2) {
      for (let x = 2; x < w - 2; x += 2) {
        grid[y][x] = "#";
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const [dx, dy] = dirs[Math.floor(Math.random() * dirs.length)];
        if (Math.random() < 0.55) grid[y + dy][x + dx] = "#";
      }
    }

    grid[1][1] = "P";
    grid[h - 2][w - 2] = "E";

    let reachable = bfsReachable(grid, 1, 1);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (grid[y][x] !== "#" && !reachable.has(`${x},${y}`)) {
          if (x > 1 && grid[y][x - 1] === "#") grid[y][x - 1] = ".";
          else if (y > 1 && grid[y - 1][x] === "#") grid[y - 1][x] = ".";
          reachable = bfsReachable(grid, 1, 1);
        }
      }
    }
    if (!reachable.has(`${w - 2},${h - 2}`)) {
      grid[h - 2][w - 3] = ".";
      grid[h - 3][w - 2] = ".";
      reachable = bfsReachable(grid, 1, 1);
    }

    const openCells = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (grid[y][x] === "." && reachable.has(`${x},${y}`)) {
          openCells.push({ x, y, distP: Math.abs(x - 1) + Math.abs(y - 1) });
        }
      }
    }

    for (let i = openCells.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [openCells[i], openCells[j]] = [openCells[j], openCells[i]];
    }

    const coreTarget = Math.min(5, 3 + Math.floor((sectorNum - 4) / 2));
    let placedCores = 0;
    for (const c of openCells) {
      if (placedCores >= coreTarget) break;
      if (c.distP >= 2) {
        grid[c.y][c.x] = "C";
        placedCores++;
      }
    }

    let placedChrono = 0;
    for (const c of openCells) {
      if (placedChrono >= 2) break;
      if (grid[c.y][c.x] === "." && c.distP >= 2) {
        grid[c.y][c.x] = "T";
        placedChrono++;
      }
    }

    const sentinelTarget = Math.min(3, 2 + Math.floor((sectorNum - 5) / 2));
    let placedDrones = 0;
    for (const c of openCells) {
      if (placedDrones >= sentinelTarget) break;
      if (grid[c.y][c.x] === "." && c.distP >= 5) {
        grid[c.y][c.x] = "D";
        placedDrones++;
      }
    }

    return {
      id: sectorNum,
      name: `SECTOR ${String(sectorNum).padStart(2, "0")} // ENDLESS LATTICE`,
      subtitle: `Procedural neural vault · ${placedCores} Cores · ${placedDrones} Sentinels.`,
      tip: "VEX: Procedural Sector verified. ARIA carries over learned weights.",
      startChrono: 2,
      startEnergy: 3,
      sentinelRoles: ["chaser", "interceptor", "patroller"].slice(0, placedDrones),
      grid: grid.map((row) => row.join(""))
    };
  }

  window.ChronoLevels = {
    SECTORS,
    getSector: (num) => (num <= SECTORS.length ? SECTORS[num - 1] : generateProceduralSector(num))
  };
})();
