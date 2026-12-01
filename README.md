<div align="center">
  <img src="./public/favicon.svg" alt="ROC AND LOAD! Logo" width="84" height="84" />
  <h1>ROC AND LOAD!</h1>
  <p><strong>A high-FPS 3D tactical zombie survival FPS built from scratch in vanilla JavaScript, Three.js, and Web Audio — playable on both Desktop and Mobile browsers.</strong></p>

  <p>
    <a href="https://vbfelipe.github.io/roc-and-load/">
      <img src="https://img.shields.io/badge/PLAY_LIVE-vbfelipe.github.io-f59e0b?style=for-the-badge&logo=googlechrome&logoColor=08090c" alt="Play Live" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Three.js-0.186-000000?style=flat-square&logo=threedotjs" alt="Three.js" />
    <img src="https://img.shields.io/badge/BVH-three--mesh--bvh-1e293b?style=flat-square" alt="three-mesh-bvh" />
    <img src="https://img.shields.io/badge/Vite-8.3-646cff?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Audio-Web_Audio_API-0f172a?style=flat-square" alt="Web Audio API" />
    <img src="https://img.shields.io/badge/Platform-Desktop_%26_Mobile_Touch-10b981?style=flat-square" alt="Desktop and Mobile" />
    <img src="https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square" alt="MIT License" />
  </p>
</div>

---

## Overview

**ROC AND LOAD!** is a browser-native first-person shooter set inside a darkened corporate office at 3:00 AM. What begins as a quick late-night trip to grab forgotten keys spirals into a building-wide outbreak after an urgent phone call, a stairwell blast, and relentless waves of infected swarming the floor.

Built without a heavy game engine or UI framework, the entire project is engineered directly on **Three.js**, **three-mesh-bvh**, and the **Web Audio API** — featuring a procedural multi-room office environment, 8 distinct firearms with spring-driven viewmodels, bone-attached multi-zone hitboxes, pooled horde AI, an interactive 3D Gun Shop, a live in-game DevTools console, and a dedicated multi-touch mobile HUD.

---

## Engineering Highlights

### 1. Single-Pass High-FPS Rendering Pipeline
- **Zero-Overhead Hardware Path (`src/core/Engine.js`)**: Uses a direct single-pass `WebGLRenderer` with native hardware MSAA and built-in `ACESFilmicToneMapping`, avoiding multi-pass post-processing fill-rate bottlenecks so the game maintains smooth **60–120 FPS** even on mobile GPUs.
- **Early-Z Depth Rejection**: Implements a custom `frontToBackOpaqueSort` comparator grouped in 4-meter depth zones so nearby walls, partitions, and vestibule geometry populate the depth buffer first and reject occluded rooms behind them.
- **Dual Offline PMREM IBL (`src/core/NightOfficeEnvironment.js`)**: Bakes two startup environment maps with zero per-frame shadow-map cost — a smooth vertex-colored night-office radiance dome (eliminating harsh specular blobs on marble/glass) for world geometry, and a studio `RoomEnvironment` exclusively for weapon viewmodels and hands.
- **Adaptive Mobile DPI Budgeting (`src/core/MobileManager.js`)**: Automatically scales pixel ratio up to `2.0x` within a strict `1.38M`-pixel fill-rate budget on mobile devices while tracking `window.visualViewport`.

### 2. Sub-Stepped 180Hz BVH Physics & Zero-GC Hot Loops
- **Decoupled Sub-Stepped Physics (`src/player/PlayerController.js`)**: Runs `3` physics sub-steps per frame (`180Hz` at 60 FPS) with frame-delta clamping (`<= 50ms`) to prevent tunneling or physics spikes during tab switches.
- **BVH-Accelerated Collisions & Raycasting (`three-mesh-bvh`)**: Extends Three.js geometries with `computeBoundsTree` and `acceleratedRaycast` for fast capsule-vs-triangle world sliding, dynamic obstacle blockers (elevator/maintenance doors, living zombie cylinders), and instantaneous hitscan resolution.
- **Zero-Allocation Hot Paths (`src/core/ObjectPool.js`)**: Pre-allocates module-scope scratch `Vector3` / `Quaternion` / `Matrix4` / `ExtendedTriangle` instances and recycles tracers, ejected brass/shotshell casings, bullet impact decals, blood bursts, and explosion debris through object pools to eliminate garbage-collection frame stutters.

### 3. Procedural 3D Corporate Office & Destructible Props
- **Multi-Zone Level Geometry (`src/world/WarehouseBuilder.js`)**: Constructs an interconnected corporate floor — elevator cab, black-marble vestibule, stairwell pit, main open-plan office with workstations, architectural glass partitions, server containment pod, maintenance Safe Room, and an animated military weapon crate — merged into optimized BVH collider geometry with automatic texture capping (`<= 1024px`).
- **Interactive World Elements (`src/game/IntroSequence.js`, `src/world/DecalManager.js`)**: Includes a scripted opening sequence (elevator chime & doors, ringing desk phone with typewriter dialogue, stairwell explosion with pooled smoke/concrete debris), destructible office monitor screens that shatter on impact, glass bullet decals, and persistent blood splatter projection.

### 4. Multi-Bone Hitbox Rig & 4-State Horde AI
- **Pre-Warmed `SkeletonUtils` Pooling (`src/enemies/ZombieManager.js`)**: Clones and GPU-warms zombie rigs at boot so spawning waves introduces zero frame drops or shader-compilation hitches.
- **Articulated Multi-Bone Hurtboxes (`src/enemies/ZombieEnemy.js`)**: Every zombie attaches 11 live bone-tracked hitboxes (`Head` ellipsoid, `Chest` & `Pelvis` boxes, and 8 articulated arm/leg capsules) scaled by archetype bulk, paired with same-zombie headshot raycast priority (`src/weapons/WeaponSystem.js`) so raised hands or hunched shoulders never unfairly block clean face shots.
- **4-State AI & Spatial Navigation**: Drives zombies through `CLIMB_STAIRS` → `WANDER_IDLE` → `RUN_CHASE` → `ATTACK` / `SKILL_CAST` with portal-chained vestibule routing, aisle waypoint patrolling, line-of-sight checks, dynamic crowd separation, Safe-Zone aggro drop, and lightweight 3D billboard health bars with trailing damage-chip animations.

### 5. Ballistics, Spring Viewmodels & In-Memory 3D Gun Shop
- **8 Firearms + Weapon/Distance Damage Matrix (`src/weapons/WeaponSystem.js`, `src/weapons/WeaponViewmodel.js`)**: Features calibrated damage falloff per weapon, archetype, and hit zone (`head` vs `body`), 8-pellet choked 12-gauge buckshot scatter, rotary minigun spin-up/fire/spin-down mechanics, pistol slide-lock, pump-action shell cycling, ADS iron-sight alignment, and 1D/3D spring physics (`src/player/Spring.js`).
- **Interactive 3D Gun Shop & Radial Wheel (`src/ui/GunShopHUD.js`, `src/ui/WeaponWheelHUD.js`)**: Inside the Safe Room, players inspect and spin live 3D weapon models cloned directly from in-memory GLB templates (zero extra network requests) to unlock firearms, buy ammo packs, or stock Medkits; in combat, a GTA-style 8-wedge radial weapon wheel enables fast switching on mouse or touch.

### 6. Hybrid Procedural & Spatial Web Audio Engine
- **4,300+ Line Audio Engine (`src/core/SoundManager.js`)**: Combines real-time Web Audio API synthesis (gunshot transients, dry-fire clicks, glass/monitor shatters, Geiger counter proximity clicks, soft-clipping master limiter) with preloaded WAV/MP3 sample banks.
- **Spatial Zombie Vocals & Dynamic Music**: Drives 3D distance-attenuated zombie vocal channels with priority arbitration and per-archetype pitch/formant shaping, plus seamless intro-to-loop Horde BGM that dynamically low-pass muffles whenever you step into the Safe Room.
- **iOS & Mobile Audio Hardening**: Configures `navigator.audioSession.type = 'playback'` (iOS 17+), resumes `'interrupted'` audio contexts, and unlocks Web Audio on capture-phase touch gestures.

### 7. Mobile Touch & PWA Readiness
- **Responsive Touch Controls (`src/ui/MobileTouchHUD.js`, `src/core/MobileManager.js`)**: Automatically detects touch phones/tablets, enforces a clean landscape orientation guard in portrait mode, bypasses desktop Pointer Lock seamlessly, and renders a multi-touch HUD (proportional virtual analog stick, drag-to-look, `ATIRAR`, `MIRAR` ADS, `RELOAD`, `CORRER`, `PULAR`, `ARMAS`, contextual `INTERAGIR`, and Pause).
- **Fullscreen & Installable PWA (`public/manifest.json`)**: Engages fullscreen smoothly on first interaction, provides a dedicated fullscreen toggle, and ships full SVG/PNG/ICO/`apple-touch-icon` artwork for Home Screen installation.

### 8. Live In-Game Developer Console (`F7` / `F8` / `F9`)
- **Unified Master DevTools (`src/ui/DevToolsModal.js`)**: Press `F7` (Lighting), `F8` (Viewmodel), or `F9` (Zombies & Waves) to dock a real-time tuner for ambient/key lights and tone-mapping exposure (also exposed via `window.lights`), weapon offsets, hitbox wireframe toggling, animation playback, Hazmat radiation tuning, instant wave triggers, and noclip/fly God Mode.

---

## Arsenal & Economy

Earn cash by eliminating infected (with headshot bonuses) and spend it at the Safe Room Military Crate Gun Shop:

| Weapon / Item | Caliber / Type | Action / Fire Rate | Capacity | Price | Tier |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **HK USP** | `9×19mm` | Semi-Auto (`0.16s`) | `12 / ∞` | Starter | Standard |
| **Remington 870** | `12 Gauge` (8-Pellet) | Pump-Action (`0.78s`) | `6 + 18` | `$1,500` | Standard |
| **Desert Eagle** | `.50 AE` | Semi-Auto (`0.28s`) | `7 + 28` | `$3,500` | Standard |
| **Colt Peacemaker** | `.45` | Single-Action (`0.42s`) | `6 + 36` | `$5,500` | Standard |
| **HK MP5** | `9×19mm` | Full-Auto (`800 RPM`) | `30 + 120` | `$8,500` | Standard |
| **Ingram MAC-10** | `.45` | Full-Auto (`1,090 RPM`) | `30 + 150` | `$18,000` | Legendary |
| **AK 47 Gold** | `7.62×39mm` | Full-Auto (`600 RPM`) | `30 + 120` | `$32,000` | Legendary |
| **M134 Minigun** | `7.62×51mm` | Rotary (`1,333 RPM`) | `200 + 400` | `$50,000` | Legendary |
| **Kit Médico** | Consumable | Instant Full Heal (up to 3 in stock) | — | `$1,000` | Utility |

---

## Enemy Archetypes

| Archetype | HP | Profile & Special Behavior | Kill / Headshot Bounty |
| :--- | :---: | :--- | :---: |
| **Infected Woman (`ZombieWoman`)** | `100` | Fast, agile office runner; aggressive melee lunge (`11` dmg/hit). | `$180` / `+$70` |
| **Infected Man (`ZombieMan`)** | `100` | Taller, tougher infected (`2.22m`) with higher bullet resistance and heavier strikes (`16` dmg/hit). | `$320` / `+$120` |
| **Radioactive Hazmat (`ZombieHazmat`)** | `300` | Armored tank boss (`2.28m`) emitting a `6.0m` passive radiation drain aura (`4.0–6.8 HP/s`) plus a close-range `20` dmg toxic burst skill. | `$700` / `+$250` |

---

## Controls

| Action | Desktop (Keyboard & Mouse) | Mobile (Touch HUD) |
| :--- | :--- | :--- |
| **Move** | `W` `A` `S` `D` | Left Virtual Analog Stick |
| **Look / Aim** | Mouse | Drag Right / Open Screen Area |
| **Fire** | `Left Click` | `ATIRAR` Button |
| **Aim Down Sights (ADS)** | `Right Click` (Hold) | `MIRAR` Button (Toggle) |
| **Reload** | `R` | `RELOAD` Button |
| **Sprint** | `Shift` | `CORRER` Button / Push Stick |
| **Jump** | `Space` | `PULAR` Button |
| **Switch Weapon** | `Tab` (Radial Wheel) / `Scroll` / `1`–`8` | `ARMAS` Button (Touch Radial Wheel) |
| **Interact (Phone / Door / Shop)** | `F` | Contextual `INTERAGIR` Button / Tap Prompt |
| **Pause / Close Menu** | `Esc` | `II` Pause Button |
| **Developer Console** | `F7` (Lighting) / `F8` (Viewmodel) / `F9` (Zombies) | — |

---

## System Architecture

```mermaid
flowchart LR
  Main["main.js<br/>Game State & Wiring"] --> Engine["Engine.js<br/>Single-Pass WebGL + 180Hz Loop"]
  Main --> World["WarehouseBuilder.js<br/>Procedural Office + BVH"]
  Main --> Intro["IntroSequence.js<br/>Narrative, Blast & Safe Room"]
  Main --> Player["PlayerController.js<br/>Capsule BVH + Springs"]
  Main --> Weapons["WeaponSystem.js<br/>Hitscan, Ballistics & Pools"]
  Weapons --> Viewmodel["WeaponViewmodel.js<br/>8 Animated 3D Firearms"]
  Main --> Zombies["ZombieManager.js<br/>Pools, 4-State AI & Hordes"]
  Zombies --> Enemy["ZombieEnemy / Man / Hazmat<br/>11-Bone Hitboxes & Health Bars"]
  Main --> Audio["SoundManager.js<br/>Procedural + Spatial Web Audio"]
  Main --> UI["HUD / GunShopHUD / WeaponWheelHUD<br/>MobileTouchHUD / DevToolsModal"]
```

### Project Structure

```text
rocAndLoad/
├── index.html                        # Entry shell, HUD markup & responsive desktop/mobile styles
├── vite.config.js                    # Vite build config (relative ./ base for GitHub Pages)
├── package.json                      # Dependencies & dev/build/deploy scripts
├── public/
│   ├── manifest.json                 # Fullscreen landscape PWA manifest
│   ├── favicon.{svg,ico}, icon-*.png # Vector & raster favicon / Apple Touch / PWA icon set
│   ├── models/                       # Weapon GLBs, Zombie FBX/GLB rigs & interactive props
│   └── sounds/                       # Preloaded weapon, zombie vocal & BGM audio assets
└── src/
    ├── main.js                       # Boot sequence, state machine, HUD/audio/combat orchestration
    ├── core/
    │   ├── Engine.js                 # WebGLRenderer, Early-Z sort, PMREM IBL, 180Hz sub-step loop
    │   ├── NightOfficeEnvironment.js # Procedural vertex-colored night-office IBL dome
    │   ├── InputManager.js           # Unified Keyboard/Mouse + Pointer Lock + Virtual Touch bridge
    │   ├── MobileManager.js          # Touch detection, portrait guard, fullscreen & DPI budget
    │   ├── ObjectPool.js             # Zero-GC reusable object pool
    │   └── SoundManager.js           # Procedural Web Audio synthesizer, spatial vocals & BGM
    ├── world/
    │   ├── WarehouseBuilder.js       # Procedural corporate office, props & merged BVH colliders
    │   └── DecalManager.js           # Pooled blood bursts, wall/floor splatter & impact decals
    ├── player/
    │   ├── PlayerController.js       # Capsule BVH physics, movement, recoil, HP & God Mode fly
    │   └── Spring.js                 # Analytical spring damper for camera/weapon feel
    ├── weapons/
    │   ├── WeaponSystem.js           # 8-weapon hitscan, buckshot pellets, pools & damage logic
    │   └── WeaponViewmodel.js        # First-person rigs, ADS, recoil, slide-lock & rotary spin
    ├── enemies/
    │   ├── ZombieEnemy.js            # Base rig, Mixamo clips, 11-bone hurtboxes & 3D health bars
    │   ├── ZombieMan.js              # Heavy infected archetype (2.22m)
    │   ├── ZombieHazmat.js           # Radioactive tank boss archetype (2.28m, 300 HP)
    │   └── ZombieManager.js          # Pooling, 4-state AI, portal pathing, hordes & damage matrix
    ├── game/
    │   └── IntroSequence.js          # Elevator intro, phone dialogue, blast & Safe Room unlock
    └── ui/
        ├── HUD.js                    # Tactical HUD, crosshair, notifications & status bars
        ├── MobileTouchHUD.js         # Multi-touch analog stick, look surface & action cluster
        ├── GunShopHUD.js             # 3D interactive weapon crate shop & ammo/medkit economy
        ├── WeaponWheelHUD.js         # 8-wedge radial weapon selector (Mouse & Touch)
        ├── GameOverHUD.js            # Post-match breakdown (waves, kills, headshots, arsenal)
        └── DevToolsModal.js          # Unified F7/F8/F9 live tuning console
```

---

## Getting Started

### Prerequisites
- **Node.js** `18+` (with `npm`)

### Local Development

```bash
# 1. Clone the repository
git clone https://github.com/vbfelipe/roc-and-load.git
cd roc-and-load

# 2. Install dependencies
npm install

# 3. Start the Vite development server
npm run dev
```

### Production Build & Deployment

```bash
# Build optimized production bundle to dist/
npm run build

# Preview the production build locally
npm run preview

# Build and publish dist/ to GitHub Pages (gh-pages branch)
npm run deploy
```

---

## Tech Stack

- **[Three.js](https://threejs.org/)** (`v0.186`) — 3D scene graph, PBR materials, PMREM IBL, skinned animations, and WebGL rendering
- **[three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)** (`v0.9`) — Bounding Volume Hierarchy acceleration for capsule-triangle physics and hitscan raycasting
- **[@tweenjs/tween.js](https://github.com/tweenjs/tween.js)** (`v25`) — Smooth UI and weapon transition curves
- **[Vite](https://vitejs.dev/)** (`v8`) — Fast HMR dev server and production bundler
- **Web Audio API** — Procedural sound synthesis, dynamic BGM filtering, and 3D spatialized audio

---

## License

Released under the **MIT License** — created by **Felipe Vicentini**.
