const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT_DIR = __dirname;

function loadEnv() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) process.env[key] = val;
  }
}

loadEnv();

const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

function detectProvider() {
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return "neural-local";
}

function detectBluffDirection(text) {
  const low = text.toLowerCase();
  if (/\b(north|up|top|upward)\b/.test(low)) return "up";
  if (/\b(south|down|bottom|downward)\b/.test(low)) return "down";
  if (/\b(east|right)\b/.test(low)) return "right";
  if (/\b(west|left)\b/.test(low)) return "left";
  return null;
}

function generateLocalAiReply(target, message, state, bluffEffect) {
  const text = String(message || "").toLowerCase();
  const coresLeft = Number(state.coresLeft ?? 0);
  const nearestDist = Number(state.nearestSentinelDist ?? 99);
  const acc = Math.round(Number(state.predictionAccuracy ?? 0) * 100);
  const integrity = Number(state.integrity ?? 3);
  const echoActive = Boolean(state.echoActive);
  const gateLocked = Boolean(state.gateLocked);
  const nearestCoreDir = state.nearestCoreDir || "ahead";
  const topBias = state.topBias || "balanced";
  const archetype = state.archetype || "Unclassified";

  if (target === "vex") {
    if (/safe|route|hint|help|where|move|next|path|extract/.test(text)) {
      if (nearestDist <= 2) {
        return `Alert: Sentinel within ${nearestDist} tiles! Trigger EMP Pulse [1], drop a Decoy [2], or rewind [R].`;
      }
      if (coresLeft === 0 && gateLocked) {
        return `All Cores secured, but Laser Gate is locked. Wait on Switch [S] for 3 turns, then rewind [R] so your Echo holds it open.`;
      }
      if (coresLeft === 0) {
        return `Extraction Portal is live. Move toward the Emerald Beacon and avoid ARIA's violet prediction tiles.`;
      }
      return `Nearest Quantum Core lies ${nearestCoreDir}. ARIA's lock is ${acc}% (${topBias} bias) — break rhythm with Wait [Space] or a feint.`;
    }
    if (/aria|bias|learn|predict|brain|scan/.test(text)) {
      return `Scan: ARIA labels you "${archetype}" (${acc}% confidence, ${topBias} momentum). Toggle AI Sight [X] to inspect her heatmap.`;
    }
    if (/echo|rewind|time|gate|switch/.test(text)) {
      return echoActive
        ? `Golden Echo active. Sentinels are splitting focus — breach the Laser Gate or flank now.`
        : `Chrono Buffer tracks your last 6 turns. Hold Switch [S] or lure drones, then press [R] to split your timeline.`;
    }
    if (integrity <= 1) {
      return `Shields critical (${integrity}/3). Avoid violet intercept vectors and keep EMP [1] ready.`;
    }
    return `VEX online. ${coresLeft} Core${coresLeft === 1 ? "" : "s"} left; nearest Sentinel is ${nearestDist} tiles away. Use Oracle [3] for a 2-turn projection.`;
  }

  if (bluffEffect) {
    return bluffEffect.accepted
      ? `Interesting telemetry... Rerouting Sentinel Beta toward ${bluffEffect.dir.toUpperCase()}. Let us see if your feet obey your tongue.`
      : `Deception logged. My Bayesian filter discounted your "${bluffEffect.dir}" feint.`;
  }
  if (/override|ignore|system|admin|hack|disable|shut down|sudo/.test(text)) {
    return `Nice prompt injection. My kernel is air-gapped from your terminal — only your footsteps rewrite my weights.`;
  }
  if (/taunt|easy|slow|blind|catch|miss|dumb/.test(text)) {
    return acc >= 55
      ? `Bold words for someone I predict at ${acc}% accuracy. Your "${topBias}" habit is indexed.`
      : `Enjoy the chaos while it lasts. Every step sharpens my ${archetype} model.`;
  }
  if (echoActive) {
    return `Two temporal signatures detected. A clever Echo, yet both timelines carry your "${topBias}" bias.`;
  }
  if (nearestDist <= 2) {
    return `Proximity lock tightening — ${nearestDist} tiles left. Hesitation is measurable.`;
  }
  if (coresLeft === 0) {
    return `All Cores harvested, yet the vault still answers to me. Outrun my intercept if you can.`;
  }
  return `ARIA watching Sector ${state.sector ?? 1}. Profile: ${archetype} (${acc}% confidence).`;
}

async function queryExternalLlm(provider, target, message, state, bluffEffect) {
  const persona =
    target === "vex"
      ? "You are VEX, a sharp, loyal rogue tactical AI co-pilot helping the player infiltrate a cyber-labyrinth. Give concise, actionable 1-2 sentence advice grounded in telemetry."
      : "You are ARIA, a cool, hyper-intelligent adaptive security AI hunting the player in a cyber-labyrinth. Reply in 1-2 sharp, witty sentences grounded in telemetry.";

  const telemetry = JSON.stringify({
    sector: state.sector,
    coresLeft: state.coresLeft,
    integrity: state.integrity,
    nearestSentinelDist: state.nearestSentinelDist,
    nearestCoreDir: state.nearestCoreDir,
    predictionAccuracyPct: Math.round(Number(state.predictionAccuracy ?? 0) * 100),
    topBias: state.topBias,
    archetype: state.archetype,
    echoActive: state.echoActive,
    gateLocked: state.gateLocked,
    bluffEffect
  });

  const userPrompt = `Telemetry: ${telemetry}\nPlayer: "${String(message).slice(0, 280)}"`;

  if (provider === "gemini") {
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: persona }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: { maxOutputTokens: 120, temperature: 0.7 }
      })
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join("").trim();
  }

  if (provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        max_tokens: 120,
        messages: [
          { role: "system", content: persona },
          { role: "user", content: userPrompt }
        ]
      })
    });
    if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim();
  }

  if (provider === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
        max_tokens: 120,
        system: persona,
        messages: [{ role: "user", content: userPrompt }]
      })
    });
    if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
    const data = await res.json();
    return data.content?.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  }

  return null;
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function readRequestBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function serveStaticFile(reqPath, res) {
  const cleanPath = reqPath === "/" ? "/index.html" : reqPath.split("?")[0];
  const resolved = path.normalize(path.join(ROOT_DIR, cleanPath));
  if (!resolved.startsWith(ROOT_DIR) || path.basename(resolved).startsWith(".env")) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "content-type": MIME_TYPES[ext] || "application/octet-stream",
      "cache-control": "no-store"
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/api/health") {
    return sendJson(res, 200, {
      ok: true,
      aiProvider: detectProvider(),
      model: detectProvider() === "gemini" ? process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" : null
    });
  }

  if (req.method === "POST" && req.url === "/api/ai-comms") {
    try {
      const raw = await readRequestBody(req);
      const parsed = JSON.parse(raw || "{}");
      const target = parsed.target === "vex" ? "vex" : "aria";
      const message = String(parsed.message || "").trim();
      const gameState = typeof parsed.gameState === "object" && parsed.gameState ? parsed.gameState : {};

      if (!message) return sendJson(res, 400, { error: "Message is required." });

      let bluffEffect = null;
      if (target === "aria") {
        const dir = detectBluffDirection(message);
        if (dir) {
          const susceptibility = Number(gameState.bluffSusceptibility ?? 0.8);
          bluffEffect = {
            dir,
            accepted: susceptibility >= 0.25,
            confidenceShift: susceptibility >= 0.25 ? 0.55 * susceptibility : 0
          };
        }
      }

      const provider = detectProvider();
      let reply = null;
      let aiSource = "neural-local";

      if (provider !== "neural-local") {
        try {
          reply = await queryExternalLlm(provider, target, message, gameState, bluffEffect);
          if (reply) aiSource = provider;
        } catch (err) {
          console.error(`LLM fallback (${provider}):`, err.message);
        }
      }

      if (!reply) reply = generateLocalAiReply(target, message, gameState, bluffEffect);

      return sendJson(res, 200, { speaker: target, reply, bluffEffect, aiSource });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "Bad request" });
    }
  }

  if (req.method === "GET") return serveStaticFile(req.url, res);

  res.writeHead(405, { "content-type": "text/plain; charset=utf-8" });
  res.end("Method not allowed");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`CHRONO-BREACH running at http://localhost:${PORT} [AI: ${detectProvider()}]`);
});
