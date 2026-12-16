# CHRONO-BREACH

**An adaptive AI tactical stealth-puzzle game with timeline splitting, live Bayesian prediction heatmaps, and Gemini-powered Neural Link comms.**

Outsmart **ARIA**—an online-learning security AI that studies your movement habits in real time—by rewinding up to 6 turns and fighting alongside a **Golden Chrono-Echo** of your past self.

---

## Key Features

- **Chrono-Echo Rewind (`R`)**: Split your timeline by rewinding up to 6 turns to your anchor point while a Golden Echo replays your past moves—holding Laser Switches (`S`) open, collecting Quantum Cores, and disrupting Sentinels.
- **Adaptive AI Nemesis (`ARIA`)**:
  - Online 1st-order Markov transition model tracking directional bias, goal affinity, evasion affinity, and momentum.
  - Real-time Bayesian belief heatmap and next-move prediction vector (`X` to toggle AI Sight overlay).
  - Coordinated Sentinel archetypes: **ALPHA** (A* chaser), **BETA** (2-step predictive interceptor), and **GAMMA** (corridor patroller).
  - Predictive **Stasis Mines** armed on Sector 3+ when ARIA's confidence crosses 52%.
- **Live Neural Brain Visualizer**: Real-time SVG network graph showing ARIA's active weights, prediction confidence, player archetype, and bluff gullibility.
- **Gemini-Powered Neural Link**: Chat with **ARIA** or your co-pilot **VEX** directly from the left rail.
  - Supports **Gemini** (`gemini-3.5-flash-lite` by default), **OpenAI**, and **Anthropic** via `.env`, with a built-in state-aware local AI fallback when no key is set.
  - **Interactive Bluffing**: Telling ARIA a direction (e.g., *"I am heading north"*) shifts her interceptor targeting weights until she adapts to your deception.
- **VEX Tactical Oracle (`3`)**: Runs a 2-ply lookahead simulation highlighting the highest-value safe tile and survival probability.
- **Procedural Sector Generator**: 5 handcrafted Sectors plus BFS-verified endless procedural Sectors (`6+`).
- **Synthesized Web Audio**: Zero-asset procedural sci-fi sound effects using the Web Audio API.

---

## Tech Stack

- **Frontend**: HTML5 `<canvas>` (60fps, Retina DPI scaling), Vanilla JS, CSS3 Glassmorphism, inline SVG neural graph, Web Audio API
- **Backend**: Zero-dependency Node.js HTTP server (`server.js`)
- **AI**: Client-side Markov/Bayesian/A* tactical engine + Gemini REST API (`gemini-3.5-flash-lite`) with optional OpenAI/Anthropic support

---

## Quick Start

### 1. Prerequisites
- **Node.js 18+** (uses built-in `fetch`)

### 2. Configure Environment (Optional for Live LLM)
Copy the template and add your API key:

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
PORT=3000
```

> Without an API key, the game runs cleanly using the built-in state-aware local neural responder (`neural-local`). `.env` is gitignored and blocked from HTTP access (`403 Forbidden`).

### 3. Run the Server

```bash
node server.js
```

Open **`http://localhost:3000`** in your browser.

---

## Controls

| Action | Key / Input |
| :--- | :--- |
| Move | `W` `A` `S` `D`, Arrow Keys, or click adjacent glowing tile |
| Wait 1 turn | `Space` or click your own tile |
| Chrono-Rewind (spawn Echo) | `R` |
| EMP Pulse (stun 3 tiles & clear mines) | `1` or `Q` |
| Phantom Decoy (lure Sentinels) | `2` or `E` |
| VEX AI Oracle (move projection) | `3` or `F` |
| Toggle AI Sight Heatmap | `X` |

---

## Sectors

| Sector | Name | Focus |
| :---: | :--- | :--- |
| `01` | **Awakening** | Movement, Vision Cones, Quantum Cores & Extraction |
| `02` | **Temporal Paradox** | Hold Switch `S` + Rewind `R` so your Echo keeps Gate `G` open |
| `03` | **Predictive Ambush** | ARIA arms Stasis Mines on predicted tiles |
| `04` | **Twin Intercept** | Coordinated Alpha chaser & Beta interceptor |
| `05` | **Singularity Core** | 5 Quantum Cores, 3 Sentinels, sealed vault finale |
| `06+` | **Endless Lattice** | Procedural maze with BFS-verified reachability |

---

## API Endpoints

| Method | Route | Description |
| :---: | :--- | :--- |
| `GET` | `/api/health` | Returns server status, active AI provider, and configured Gemini model |
| `POST` | `/api/ai-comms` | Accepts `{ target: "aria" \| "vex", message, gameState }`; returns `{ speaker, reply, bluffEffect, aiSource }` |

---

## Project Structure

```text
.
├── .env.example     # Safe environment variable template
├── .gitignore       # Excludes .env, node_modules, logs
├── index.html       # 3-column Command Deck UI & modals
├── server.js        # Static server, .env loader, security guards & AI endpoint
├── css/
│   └── style.css    # Bioluminescent obsidian & liquid gold glass styling
└── js/
    ├── ai.js        # AriaBrain predictor, A* pathfinding, VEX Oracle
    ├── audio.js     # Web Audio API procedural SFX synthesizer
    ├── game.js      # 60fps canvas renderer, Chrono-Echo loop & HUD/comms client
    └── levels.js    # Handcrafted Sectors 1–5 & procedural generator
```

---

## Security Notes

- Never commit `.env` or hardcode API keys in `server.js` or frontend files.
- `server.js` blocks path traversal and denies HTTP requests to any `.env*` file with `403 Forbidden`.
- Optional alternative providers are automatically detected via `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`.
