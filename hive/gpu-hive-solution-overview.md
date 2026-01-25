# GPU Hive — P2P Image Inference Network

> *"Turn your gaming PC into a money-making machine while you sleep"*

---

## 1. Solution Overview

### What Is GPU Hive?

GPU Hive is a desktop application that lets anyone with a modern graphics card contribute their unused GPU power to a distributed AI image generation network. Developers pay to generate images via API, contributors earn by providing compute power.

### The Vision

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│   🎮 Gamers & PC Users          ☁️ The Hive           👩‍💻 Developers │
│   ┌─────────────┐            ┌─────────┐           ┌─────────┐ │
│   │ Idle GPU    │ ─────────► │ Pool of │ ◄──────── │ API     │ │
│   │ = Earnings  │            │ GPUs    │           │ Requests│ │
│   └─────────────┘            └─────────┘           └─────────┘ │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Target User: "Alex the Gamer"

- Has a RTX 3070 or similar GPU
- PC sits idle 16+ hours/day
- Not technical — installs Steam games, uses Discord
- Interested in passive income but intimidated by crypto mining complexity
- Wants something that "just works" and doesn't break their games

### Core Principles

| Principle | What It Means |
|-----------|---------------|
| **Zero-Config Start** | Download → Install → Click "Start Earning" |
| **Gaming First** | Auto-pause when games launch, never impact gameplay |
| **Transparent** | Always show what's happening, no black boxes |
| **Safe** | No crypto wallets, no seed phrases, no complexity |
| **Respectful** | User controls everything — temps, hours, models |

---

## 2. Feature Brainstorm

### 🚀 Onboarding & First-Run Experience

| Feature | Description | Priority |
|---------|-------------|----------|
| **One-Click Installer** | Single .exe/.dmg, no dependencies to install manually | Must Have |
| **GPU Auto-Detection** | Automatically find GPU, detect VRAM, assess capabilities | Must Have |
| **Benchmark Wizard** | 60-second test to measure real performance (with fun progress UI) | Must Have |
| **Smart Model Selection** | "Your GPU can run these models" — pre-selected optimal config | Must Have |
| **Instant Earnings Preview** | "GPUs like yours earn ~$X/day" based on network data | Must Have |
| **Tutorial Overlay** | Gentle first-run walkthrough, skippable | Should Have |
| **System Tray by Default** | App lives in tray, not taskbar — like Discord | Must Have |

### 🎮 Gamer-Friendly Features

| Feature | Description | Priority |
|---------|-------------|----------|
| **Game Detection** | Auto-pause when any game/full-screen app launches | Must Have |
| **Steam/Epic Integration** | Detect game libraries, whitelist known games | Should Have |
| **GPU Temp Guardian** | User sets max temp (e.g., 75°C), auto-throttle/pause | Must Have |
| **Schedule System** | "Only run 11 PM - 8 AM" or "Only when screensaver active" | Must Have |
| **Performance Profiles** | Eco (light) / Balanced / Maximum — one-click switch | Should Have |
| **"Gaming Mode" Button** | Manual override to pause everything instantly | Must Have |

### 📊 Dashboard & Monitoring

| Feature | Description | Priority |
|---------|-------------|----------|
| **Earnings Display** | Today / This Week / All Time — big friendly numbers | Must Have |
| **Live Activity Feed** | "Generated image for request #xxx" — shows you're working | Must Have |
| **GPU Stats Widget** | Temperature, utilization, VRAM — real-time gauges | Must Have |
| **Network Status** | Connected peers, your rank/contribution level | Should Have |
| **Uptime Tracker** | Hours contributed, reliability score | Should Have |
| **Earnings Graph** | Simple line chart of daily earnings | Nice to Have |

### ⚙️ Model & Configuration

| Feature | Description | Priority |
|---------|-------------|----------|
| **Model Marketplace** | Browse available models, see requirements, one-click install | Must Have |
| **Storage Manager** | "Models using 24GB" — easy cleanup of unused models | Must Have |
| **Auto-Update Models** | Keep models current without user action | Should Have |
| **VRAM Optimizer** | Automatically configure based on available VRAM | Must Have |
| **Multi-Model Queue** | Support multiple models, route requests intelligently | Nice to Have |

### 🛡️ Trust & Safety

| Feature | Description | Priority |
|---------|-------------|----------|
| **Content Filter Toggle** | Option to only process SFW requests | Should Have |
| **Resource Limits** | Max disk space, max bandwidth, max GPU % | Must Have |
| **Audit Log** | Local log of all jobs processed (privacy-preserving) | Should Have |
| **Easy Uninstall** | Clean removal, no leftover files or services | Must Have |
| **Offline Mode** | Graceful handling when internet drops | Must Have |

### 🔔 Notifications & Engagement

| Feature | Description | Priority |
|---------|-------------|----------|
| **Earnings Milestones** | "You earned your first $1!" — celebratory moments | Should Have |
| **Daily Summary** | Optional morning notification with yesterday's earnings | Nice to Have |
| **Network Announcements** | New models available, maintenance windows | Should Have |
| **Referral System** | "Invite friends, earn bonus" (future) | Nice to Have |

---

## 3. Solution Architecture

### High-Level System Design

```
┌────────────────────────────────────────────────────────────────────────────┐
│                              GPU HIVE CLIENT                               │
├────────────────────────────────────────────────────────────────────────────┤
│                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                        PRESENTATION LAYER                           │   │
│  │                         (Tauri WebView)                             │   │
│  │  ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌───────────┐           │   │
│  │  │ Dashboard │ │ Settings  │ │ Models    │ │ Earnings  │           │   │
│  │  │   View    │ │   View    │ │   View    │ │   View    │           │   │
│  │  └───────────┘ └───────────┘ └───────────┘ └───────────┘           │   │
│  │                         React + TailwindCSS                         │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │ IPC (Tauri Commands)                  │
│                                    ▼                                       │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                         CORE SERVICES LAYER                         │   │
│  │                            (Rust Backend)                           │   │
│  │                                                                     │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌───────────┐  │   │
│  │  │   GPU       │  │  Worker     │  │  Network    │  │  Config   │  │   │
│  │  │  Manager    │  │  Scheduler  │  │  Client     │  │  Store    │  │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  └───────────┘  │   │
│  │                                                                     │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌───────────┐  │   │
│  │  │   Model     │  │   Game      │  │  Stats      │  │  Update   │  │   │
│  │  │  Manager    │  │  Detector   │  │  Tracker    │  │  Service  │  │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  └───────────┘  │   │
│  │                                                                     │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                    │                                       │
│                                    ▼                                       │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                       INFERENCE ENGINE LAYER                        │   │
│  │                    (Managed Subprocess / Sidecar)                   │   │
│  │                                                                     │   │
│  │     ┌─────────────────────────────────────────────────────────┐     │   │
│  │     │              Python Inference Runtime                   │     │   │
│  │     │         (ComfyUI / SD WebUI / Custom Engine)            │     │   │
│  │     │                                                         │     │   │
│  │     │   ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐   │     │   │
│  │     │   │  SDXL   │  │  SD 1.5 │  │  Flux   │  │ Custom  │   │     │   │
│  │     │   └─────────┘  └─────────┘  └─────────┘  └─────────┘   │     │   │
│  │     └─────────────────────────────────────────────────────────┘     │   │
│  │                                                                     │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
                                     │
                                     ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                            GPU HIVE NETWORK                                │
│                                                                            │
│   ┌──────────────┐    ┌──────────────┐    ┌──────────────┐                 │
│   │ Coordinator  │    │   Job Queue  │    │   Registry   │                 │
│   │   Service    │◄──►│   Service    │◄──►│   Service    │                 │
│   └──────────────┘    └──────────────┘    └──────────────┘                 │
│          │                                                                 │
│          ▼                                                                 │
│   ┌──────────────┐                                                         │
│   │  Developer   │   POST /generate { prompt, model, ... }                 │
│   │     API      │   ────────────────────────────────────►                 │
│   └──────────────┘                                                         │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Core Module Designs

### 4.1 GPU Manager

**Purpose:** Detect, monitor, and manage GPU resources

```rust
// Conceptual structure
pub struct GpuManager {
    detected_gpus: Vec<GpuDevice>,
    active_gpu: Option<GpuDevice>,
    monitor_handle: JoinHandle<()>,
}

pub struct GpuDevice {
    id: String,
    name: String,                    // "NVIDIA GeForce RTX 3070"
    vendor: GpuVendor,               // Nvidia | AMD | Intel
    vram_total_mb: u32,              // 8192
    vram_available_mb: u32,          // 7400
    compute_capability: Option<String>, // "8.6" for CUDA
    driver_version: String,
    temperature_celsius: f32,
    utilization_percent: f32,
}

pub struct GpuCapabilityReport {
    can_run_sd15: bool,              // 4GB+ VRAM
    can_run_sdxl: bool,              // 8GB+ VRAM  
    can_run_flux: bool,              // 12GB+ VRAM
    recommended_models: Vec<ModelId>,
    estimated_speed_score: u32,      // 1-100 relative score
}
```

**Detection Flow:**
```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│ App Launch  │────►│ Query NVML  │────►│ Parse GPU   │
└─────────────┘     │ / ROCm SMI  │     │ Properties  │
                    └─────────────┘     └──────┬──────┘
                                               │
                    ┌─────────────┐     ┌──────▼──────┐
                    │ Show to     │◄────│ Generate    │
                    │ User        │     │ Capability  │
                    └─────────────┘     │ Report      │
                                        └─────────────┘
```

### 4.2 Game Detector

**Purpose:** Automatically detect when user is gaming and pause inference

```rust
pub struct GameDetector {
    known_game_processes: HashSet<String>,
    known_game_paths: Vec<PathBuf>,
    fullscreen_monitor: FullscreenWatcher,
    polling_interval: Duration,
}

pub enum ActivityState {
    Idle,                    // Safe to run inference
    Gaming(GameInfo),        // Pause immediately
    FullscreenApp(String),   // Pause (might be game or movie)
    HighGpuUsage(f32),       // Another app using GPU heavily
}

pub struct GameInfo {
    process_name: String,
    window_title: Option<String>,
    detected_via: DetectionMethod,
}

pub enum DetectionMethod {
    ProcessList,             // Known game .exe running
    SteamIntegration,        // Steam reports game running
    FullscreenHeuristic,     // Fullscreen + high GPU = probably game
    ManualWhitelist,         // User added this app
}
```

**Detection Strategy (Multi-Layer):**

```
┌─────────────────────────────────────────────────────────────┐
│                    GAME DETECTION PIPELINE                  │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  Layer 1: Process Scanning (every 5 seconds)                │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ • Scan running processes                            │    │
│  │ • Match against known game executables database     │    │
│  │ • Check Steam/Epic/GOG client APIs for "in-game"    │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                  │
│                          ▼                                  │
│  Layer 2: Fullscreen Detection                              │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ • Monitor for exclusive fullscreen applications     │    │
│  │ • Treat fullscreen + GPU spike as likely game       │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                  │
│                          ▼                                  │
│  Layer 3: Resource Monitoring                               │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ • If GPU utilization > 50% by non-Hive process      │    │
│  │ • Pause and investigate                             │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                  │
│                          ▼                                  │
│  Layer 4: User Override                                     │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ • "Gaming Mode" button = instant pause              │    │
│  │ • Whitelist/blacklist custom applications           │    │
│  └─────────────────────────────────────────────────────┘    │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 4.3 Worker Scheduler

**Purpose:** Manage when and how inference runs

```rust
pub struct WorkerScheduler {
    state: WorkerState,
    schedule: UserSchedule,
    constraints: ResourceConstraints,
    current_job: Option<InferenceJob>,
}

pub enum WorkerState {
    Idle,                    // Ready, waiting for jobs
    Working(JobProgress),    // Currently processing
    Paused(PauseReason),     // Temporarily stopped
    Disabled,                // User turned off
}

pub enum PauseReason {
    GameDetected(GameInfo),
    ScheduledDowntime,
    TemperatureLimit,
    UserManualPause,
    NetworkDisconnected,
    InsufficientResources,
}

pub struct UserSchedule {
    enabled_days: HashSet<Weekday>,
    active_hours: Option<TimeRange>,  // e.g., 23:00 - 08:00
    only_when_idle: bool,             // Screen saver / locked
    only_on_power: bool,              // Laptops: AC only
}

pub struct ResourceConstraints {
    max_gpu_temp_celsius: f32,        // Default: 80°C
    max_gpu_utilization: f32,         // Default: 95%
    max_vram_percent: f32,            // Default: 90%
    max_disk_gb: u32,                 // For model storage
    max_bandwidth_mbps: Option<u32>,  // Optional limit
}
```

**State Machine:**

```
                    ┌──────────────────┐
                    │                  │
          ┌────────►│      IDLE        │◄────────┐
          │         │                  │         │
          │         └────────┬─────────┘         │
          │                  │                   │
          │                  │ Job Received      │
          │                  ▼                   │
          │         ┌──────────────────┐         │
          │         │                  │         │
    Job   │         │    WORKING       │         │ Job Complete
  Complete│         │                  │         │
          │         └────────┬─────────┘         │
          │                  │                   │
          │                  │ Pause Trigger     │
          │                  ▼                   │
          │         ┌──────────────────┐         │
          │         │                  │         │
          └─────────│     PAUSED       ├─────────┘
                    │                  │
                    └──────────────────┘
                             │
                             │ User Disables
                             ▼
                    ┌──────────────────┐
                    │                  │
                    │    DISABLED      │
                    │                  │
                    └──────────────────┘
```

### 4.4 Model Manager

**Purpose:** Download, store, and manage AI models

```rust
pub struct ModelManager {
    models_dir: PathBuf,
    installed_models: Vec<InstalledModel>,
    available_models: Vec<ModelListing>,
    download_queue: VecDeque<DownloadTask>,
}

pub struct ModelListing {
    id: ModelId,
    name: String,                     // "Stable Diffusion XL 1.0"
    description: String,
    size_bytes: u64,                  // 6_500_000_000
    min_vram_mb: u32,                 // 8192
    tags: Vec<String>,                // ["general", "photorealistic"]
    popularity_score: u32,            // Network usage ranking
    earnings_multiplier: f32,         // Some models pay more
}

pub struct InstalledModel {
    listing: ModelListing,
    local_path: PathBuf,
    installed_at: DateTime<Utc>,
    last_used: Option<DateTime<Utc>>,
    jobs_completed: u64,
    is_enabled: bool,
}
```

**Model Selection UI Concept:**

```
┌─────────────────────────────────────────────────────────────────┐
│  📦 Model Manager                                    [Storage: 24GB / 100GB] │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  YOUR GPU: RTX 3070 (8GB VRAM)                                  │
│  ════════════════════════════════════════════════════════════   │
│                                                                 │
│  ✅ COMPATIBLE MODELS                                           │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │ ⬇️  Stable Diffusion XL 1.0          6.5 GB    [Install] │    │
│  │     🔥 Most Popular • Earns ~$0.12/hr                   │    │
│  ├─────────────────────────────────────────────────────────┤    │
│  │ ✓  Stable Diffusion 1.5              4.2 GB    [Active]  │    │
│  │     ⚡ Fast • Earns ~$0.08/hr                            │    │
│  ├─────────────────────────────────────────────────────────┤    │
│  │ ⬇️  DreamShaper XL                   6.8 GB    [Install] │    │
│  │     🎨 Artistic Style • Earns ~$0.10/hr                 │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                 │
│  ⚠️  REQUIRES MORE VRAM                                         │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │ 🔒 Flux.1 [dev]                     12.0 GB   Needs 12GB │    │
│  │ 🔒 SDXL Turbo + Refiner              8.5 GB   Needs 10GB │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### 4.5 Network Client

**Purpose:** Connect to GPU Hive network, receive jobs, report results

```rust
pub struct NetworkClient {
    node_id: NodeId,
    coordinator_connection: WebSocketConnection,
    status: ConnectionStatus,
    capabilities: NodeCapabilities,
}

pub struct NodeCapabilities {
    supported_models: Vec<ModelId>,
    max_concurrent_jobs: u32,
    avg_generation_time_ms: HashMap<ModelId, u32>,
    reliability_score: f32,           // 0.0 - 1.0
    geographic_region: String,
}

pub struct InferenceJob {
    job_id: JobId,
    model_id: ModelId,
    params: GenerationParams,
    timeout_seconds: u32,
    reward_amount: Decimal,
}

pub struct GenerationParams {
    prompt: String,
    negative_prompt: Option<String>,
    width: u32,
    height: u32,
    steps: u32,
    cfg_scale: f32,
    seed: Option<i64>,
}
```

**Job Flow:**

```
┌─────────┐         ┌─────────────┐         ┌─────────────┐
│  Hive   │         │   Client    │         │  Inference  │
│ Network │         │   (Rust)    │         │  Engine     │
└────┬────┘         └──────┬──────┘         └──────┬──────┘
     │                     │                       │
     │  1. Job Available   │                       │
     │────────────────────►│                       │
     │                     │                       │
     │  2. Accept Job      │                       │
     │◄────────────────────│                       │
     │                     │                       │
     │                     │  3. Start Generation  │
     │                     │──────────────────────►│
     │                     │                       │
     │                     │  4. Progress Updates  │
     │                     │◄──────────────────────│
     │                     │                       │
     │  5. Progress (opt)  │                       │
     │◄────────────────────│                       │
     │                     │                       │
     │                     │  6. Complete + Image  │
     │                     │◄──────────────────────│
     │                     │                       │
     │  7. Submit Result   │                       │
     │◄────────────────────│                       │
     │                     │                       │
     │  8. Confirm + Pay   │                       │
     │────────────────────►│                       │
     │                     │                       │
```

---

## 5. Onboarding Flow Design

### First-Run Experience

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                    STEP 1: WELCOME                              │
│                                                                 │
│                      🐝 GPU HIVE                                │
│                                                                 │
│              Turn your GPU into passive income                  │
│                                                                 │
│     Your graphics card can generate AI images for developers    │
│     while you're not using it. No crypto, no complexity.        │
│                                                                 │
│                                                                 │
│                    [ Get Started →]                             │
│                                                                 │
│              Setup takes about 2 minutes                        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                 STEP 2: GPU DETECTION                           │
│                                                                 │
│                   🔍 Scanning your PC...                        │
│                                                                 │
│                   ━━━━━━━━━━━━━━━━━━━━                          │
│                                                                 │
│                        ✓ Found it!                              │
│                                                                 │
│              ┌─────────────────────────────┐                    │
│              │  🎮 NVIDIA GeForce RTX 3070 │                    │
│              │     8 GB VRAM • Driver OK   │                    │
│              │                             │                    │
│              │  ⭐ Great GPU for earning!  │                    │
│              └─────────────────────────────┘                    │
│                                                                 │
│                      [ Continue →]                              │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                  STEP 3: QUICK BENCHMARK                        │
│                                                                 │
│            Let's see how fast your GPU can work                 │
│                                                                 │
│        ┌─────────────────────────────────────────┐              │
│        │                                         │              │
│        │     🖼️  Generating test image...        │              │
│        │                                         │              │
│        │     ████████████░░░░░░░░  58%          │              │
│        │                                         │              │
│        │     ⏱️ About 30 seconds remaining       │              │
│        │                                         │              │
│        └─────────────────────────────────────────┘              │
│                                                                 │
│         This helps us match you with the right jobs             │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                  STEP 4: BENCHMARK RESULTS                      │
│                                                                 │
│                      🎉 Looking good!                           │
│                                                                 │
│        ┌─────────────────────────────────────────┐              │
│        │                                         │              │
│        │   Your GPU Performance Score: 78/100   │              │
│        │                                         │              │
│        │   ████████████████████░░░░░             │              │
│        │   ▲                                     │              │
│        │   Better than 65% of GPUs on network   │              │
│        │                                         │              │
│        └─────────────────────────────────────────┘              │
│                                                                 │
│        📈 Estimated earnings: $2-4 per day                      │
│           (when running during idle hours)                      │
│                                                                 │
│                      [ Continue →]                              │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                 STEP 5: CHOOSE YOUR STYLE                       │
│                                                                 │
│              How do you want to use GPU Hive?                   │
│                                                                 │
│   ┌─────────────────────┐    ┌─────────────────────┐            │
│   │                     │    │                     │            │
│   │   🎮 GAMER MODE     │    │   💪 MAXIMUM MODE   │            │
│   │                     │    │                     │            │
│   │ • Auto-pause for    │    │ • Run whenever PC   │            │
│   │   games             │    │   is on             │            │
│   │ • Run overnight     │    │ • Higher earnings   │            │
│   │ • Lower temps       │    │ • You manage when   │            │
│   │                     │    │   to pause          │            │
│   │   [ Select ]        │    │   [ Select ]        │            │
│   │                     │    │                     │            │
│   └─────────────────────┘    └─────────────────────┘            │
│                                                                 │
│              Don't worry, you can change this anytime           │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                   STEP 6: DOWNLOAD MODEL                        │
│                                                                 │
│           We'll install the best model for your GPU             │
│                                                                 │
│        ┌─────────────────────────────────────────┐              │
│        │                                         │              │
│        │  📦 Stable Diffusion XL 1.0            │              │
│        │                                         │              │
│        │  Downloading: 4.2 GB / 6.5 GB          │              │
│        │  ████████████████░░░░░░  65%           │              │
│        │                                         │              │
│        │  ⏱️ ~3 minutes remaining                │              │
│        │                                         │              │
│        └─────────────────────────────────────────┘              │
│                                                                 │
│         💡 This is a one-time download. You can add             │
│            more models later to increase earnings.              │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                    STEP 7: ALL SET!                             │
│                                                                 │
│                   🎉 You're ready to earn!                      │
│                                                                 │
│        ┌─────────────────────────────────────────┐              │
│        │                                         │              │
│        │     GPU Hive is now running in your     │              │
│        │     system tray (bottom-right corner)   │              │
│        │                                         │              │
│        │           🐝 <- Look for this           │              │
│        │                                         │              │
│        └─────────────────────────────────────────┘              │
│                                                                 │
│        Quick tips:                                              │
│        • Click the bee to open the dashboard                    │
│        • It auto-pauses when you play games                     │
│        • Check back tomorrow to see your earnings!              │
│                                                                 │
│                    [ Open Dashboard ]                           │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## 6. Main Dashboard Design

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  🐝 GPU Hive                                          ⚙️ Settings    ─ □ ✕  │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌───────────────────────────────────┐  ┌─────────────────────────────────┐ │
│  │                                   │  │        💰 EARNINGS              │ │
│  │      STATUS: ● EARNING            │  │                                 │ │
│  │                                   │  │    Today        $1.47           │ │
│  │   ┌─────────────────────────┐     │  │    This Week    $8.92           │ │
│  │   │ ████████████████░░░░    │     │  │    All Time     $142.50         │ │
│  │   │     Working: 82%        │     │  │                                 │ │
│  │   └─────────────────────────┘     │  │    ▁▂▄▃▅▇▆▄▅▃▂▄▅▆▇▅▄           │ │
│  │                                   │  │    Daily earnings (2 weeks)     │ │
│  │   🖼️ 847 images today             │  │                                 │ │
│  │   ⏱️ 4h 23m active time           │  └─────────────────────────────────┘ │
│  │                                   │                                     │
│  │   [ ⏸️ Pause ]  [ 🎮 Gaming Mode ] │  ┌─────────────────────────────────┐ │
│  │                                   │  │        🌡️ GPU STATUS            │ │
│  └───────────────────────────────────┘  │                                 │ │
│                                         │   RTX 3070                      │ │
│  ┌───────────────────────────────────┐  │                                 │ │
│  │       📋 LIVE ACTIVITY            │  │   Temp    ████████░░  68°C     │ │
│  │                                   │  │   Load    █████████░  89%      │ │
│  │  ✓ 12:47:03  Generated 512x512   │  │   VRAM    ██████░░░░  5.8/8GB  │ │
│  │  ✓ 12:46:51  Generated 1024x1024 │  │   Fan     ████░░░░░░  42%      │ │
│  │  ✓ 12:46:32  Generated 512x512   │  │                                 │ │
│  │  ✓ 12:46:18  Generated 768x768   │  │   Power   148W / 220W          │ │
│  │  ✓ 12:45:57  Generated 512x512   │  │                                 │ │
│  │    ...                            │  └─────────────────────────────────┘ │
│  └───────────────────────────────────┘                                     │
│                                                                             │
├─────────────────────────────────────────────────────────────────────────────┤
│  📦 Models: SDXL 1.0 (active)  │  🌐 Network: 12,847 GPUs online  │  v1.2.0 │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 7. System Tray Behavior

The app should feel like Discord or Steam — always there, never intrusive.

### Tray Icon States

| Icon | State | Tooltip |
|------|-------|---------|
| 🐝 | Active & Earning | "GPU Hive • Earning ($1.47 today)" |
| 🐝💤 | Paused | "GPU Hive • Paused (Gaming detected)" |
| 🐝⏰ | Scheduled Off | "GPU Hive • Scheduled pause until 8 AM" |
| 🐝⚠️ | Issue | "GPU Hive • High temperature, throttled" |
| 🐝❌ | Disabled | "GPU Hive • Disabled" |

### Right-Click Menu

```
┌─────────────────────────────┐
│  ● Currently Earning        │
│  ─────────────────────────  │
│  📊 Open Dashboard          │
│  ⏸️  Pause for 1 hour       │
│  🎮 Gaming Mode (2 hours)   │
│  ─────────────────────────  │
│  ⚙️  Settings               │
│  ─────────────────────────  │
│  ❌ Quit GPU Hive           │
└─────────────────────────────┘
```

---

## 8. Technical Implementation Notes

### Tauri Project Structure

```
gpu-hive/
├── src-tauri/
│   ├── src/
│   │   ├── main.rs              # Entry point
│   │   ├── lib.rs               # Tauri command exports
│   │   ├── commands/
│   │   │   ├── mod.rs
│   │   │   ├── gpu.rs           # GPU-related commands
│   │   │   ├── worker.rs        # Worker control commands
│   │   │   ├── models.rs        # Model management
│   │   │   └── settings.rs      # User preferences
│   │   ├── services/
│   │   │   ├── mod.rs
│   │   │   ├── gpu_manager.rs
│   │   │   ├── game_detector.rs
│   │   │   ├── worker_scheduler.rs
│   │   │   ├── model_manager.rs
│   │   │   ├── network_client.rs
│   │   │   └── stats_tracker.rs
│   │   ├── inference/
│   │   │   ├── mod.rs
│   │   │   ├── engine.rs        # Subprocess management
│   │   │   └── protocol.rs      # IPC with inference
│   │   └── utils/
│   │       ├── mod.rs
│   │       ├── system.rs
│   │       └── config.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── src/                         # Frontend (React)
│   ├── App.tsx
│   ├── components/
│   │   ├── Dashboard/
│   │   ├── Onboarding/
│   │   ├── Settings/
│   │   └── Models/
│   ├── hooks/
│   │   ├── useGpuStatus.ts
│   │   ├── useWorkerState.ts
│   │   └── useEarnings.ts
│   └── lib/
│       └── tauri.ts             # Tauri API wrappers
├── inference-engine/            # Python sidecar
│   ├── main.py
│   ├── requirements.txt
│   └── engines/
│       ├── sdxl.py
│       └── sd15.py
├── package.json
└── README.md
```

### Key Dependencies (Rust)

```toml
[dependencies]
tauri = { version = "2.0", features = ["tray-icon", "protocol-asset"] }
tokio = { version = "1", features = ["full"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
nvml-wrapper = "0.10"            # NVIDIA GPU monitoring
reqwest = { version = "0.12", features = ["json", "websocket"] }
sqlx = { version = "0.8", features = ["sqlite", "runtime-tokio"] }
directories = "5"                # Config/data paths
sysinfo = "0.31"                 # Process monitoring
tokio-tungstenite = "0.24"       # WebSocket client
tracing = "0.1"                  # Logging
```

### Key Dependencies (Frontend)

```json
{
  "dependencies": {
    "@tauri-apps/api": "^2.0.0",
    "react": "^18.3.0",
    "react-router-dom": "^6.26.0",
    "zustand": "^4.5.0",
    "recharts": "^2.12.0",
    "@radix-ui/react-*": "latest",
    "tailwindcss": "^3.4.0",
    "framer-motion": "^11.0.0"
  }
}
```

---

## 9. Open Questions & Future Considerations

### To Decide

| Question | Options | Notes |
|----------|---------|-------|
| Inference Engine | ComfyUI / SD WebUI / Custom | ComfyUI most flexible, custom most controllable |
| P2P vs Centralized | Pure P2P / Hybrid / Centralized coordinator | Hybrid probably best for v1 |
| Model Distribution | IPFS / CDN / Torrents | CDN simplest, IPFS most decentralized |
| Identity | Email / OAuth / Anonymous | Need something for payments |

### Future Features (Post-MVP)

- Mobile companion app (Flutter?) to check earnings
- Team/pool features for LAN parties
- Developer dashboard for API consumers
- Custom model uploading (verified publishers)
- Referral program
- Achievement system / gamification
- Energy cost calculator
- Tax reporting exports

---

## 10. Success Metrics

### For Users

| Metric | Target |
|--------|--------|
| Time to first job | < 5 minutes from download |
| Setup completion rate | > 80% |
| Day 7 retention | > 50% |
| Average daily earnings | Competitive with alternatives |
| Support tickets per user | < 0.1 |

### For Network

| Metric | Target |
|--------|--------|
| Job completion rate | > 99% |
| Average job latency | < 10 seconds |
| Node uptime (active nodes) | > 90% |
| Geographic distribution | Coverage in major regions |

---

*Document Version: 0.1 Draft*
*Last Updated: December 2024*
