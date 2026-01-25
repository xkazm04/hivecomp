# stable-diffusion.cpp Integration with Tauri

## Why sd.cpp Makes Sense for GPU Hive

| Aspect | sd.cpp | Python-based (ComfyUI) |
|--------|--------|------------------------|
| **Installer size** | ~50MB binary + models | ~2.7GB runtime + models |
| **Dependencies** | None (self-contained) | Python, CUDA toolkit, PyTorch |
| **Startup time** | <1 second | 10-30 seconds |
| **Model support** | SD1.x, SDXL, SD3, Flux 1/2, Wan, etc. | Everything |
| **GPU backends** | CUDA, Metal, Vulkan | CUDA (ROCm possible) |
| **Attack surface** | Minimal, controlled binary | Large (arbitrary Python) |
| **Model format** | .safetensors, .gguf (quantized) | .safetensors, .ckpt |

**Key insight:** sd.cpp now supports Flux.2-dev (as of Nov 2025), SDXL, SD3.5 — this covers the models that matter commercially.

---

## Integration Architecture Options

### Option A: Sidecar Process (Recommended)

```
┌─────────────────────────────────────────────────────────────┐
│                      TAURI APP                              │
│  ┌───────────────────────────────────────────────────────┐  │
│  │                  Rust Backend                         │  │
│  │                                                       │  │
│  │   ┌─────────────┐    ┌─────────────┐                 │  │
│  │   │ Inference   │    │ Job Queue   │                 │  │
│  │   │ Manager     │───►│ & Scheduler │                 │  │
│  │   └──────┬──────┘    └─────────────┘                 │  │
│  │          │                                            │  │
│  │          │ spawn + stdin/stdout                       │  │
│  │          ▼                                            │  │
│  │   ┌─────────────────────────────────────┐            │  │
│  │   │         sd.cpp binary               │            │  │
│  │   │   (bundled in app resources)        │            │  │
│  │   └─────────────────────────────────────┘            │  │
│  │                                                       │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

**Why sidecar over direct linking:**

| Factor | Sidecar | Direct Rust Bindings (diffusion-rs) |
|--------|---------|-------------------------------------|
| Crash isolation | ✅ sd.cpp crash doesn't kill app | ❌ Brings down everything |
| Updates | ✅ Replace binary independently | ❌ Rebuild entire app |
| Build complexity | ✅ Just ship pre-built binary | ❌ Complex C++ build chain |
| Memory management | ✅ OS cleans up on process exit | ⚠️ Must be careful |
| Debugging | ✅ Can test sd.cpp independently | ❌ Harder to isolate |

### Option B: Direct Rust Bindings

There's an existing crate: `diffusion-rs` (binds to sd.cpp)

```rust
use diffusion_rs::{api::gen_img, preset::{Preset, PresetBuilder}};

let (mut config, mut model_config) = PresetBuilder::default()
    .preset(Preset::SDXLTurbo1_0Fp16)
    .prompt("a lovely cat")
    .build()
    .unwrap();

gen_img(&mut config, &mut model_config).unwrap();
```

**Issues:**
- Binding generation can fail on some platforms
- Tighter coupling to sd.cpp version
- Build requires C++ toolchain

**Verdict:** Use sidecar for v1, consider bindings later if performance critical.

---

## Sidecar Implementation Details

### Directory Structure

```
GPUHive/
├── gpu-hive.exe                    # Tauri app (~15MB)
├── bin/
│   ├── sd-cuda.exe                 # sd.cpp for NVIDIA (CUDA)
│   ├── sd-vulkan.exe               # sd.cpp for AMD/Intel (Vulkan)
│   └── sd-metal                    # sd.cpp for macOS (Metal) - if supporting Mac
├── models/
│   └── (downloaded by user)
└── config/
    └── settings.json
```

### Rust Code: Inference Manager

```rust
use std::process::{Command, Stdio, Child};
use std::io::{BufRead, BufReader, Write};
use tokio::sync::mpsc;

pub struct InferenceEngine {
    binary_path: PathBuf,
    models_dir: PathBuf,
    current_process: Option<Child>,
}

#[derive(Debug, Clone)]
pub struct GenerationRequest {
    pub model_path: PathBuf,
    pub prompt: String,
    pub negative_prompt: Option<String>,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f32,
    pub seed: i64,
    pub output_path: PathBuf,
}

#[derive(Debug, Clone)]
pub struct GenerationProgress {
    pub step: u32,
    pub total_steps: u32,
    pub stage: String,  // "loading", "sampling", "decoding"
}

impl InferenceEngine {
    pub fn new(binary_path: PathBuf, models_dir: PathBuf) -> Self {
        Self {
            binary_path,
            models_dir,
            current_process: None,
        }
    }
    
    /// Select the right binary based on detected GPU
    pub fn select_binary(gpu_vendor: GpuVendor, app_dir: &Path) -> PathBuf {
        match gpu_vendor {
            GpuVendor::Nvidia => app_dir.join("bin/sd-cuda.exe"),
            GpuVendor::Amd | GpuVendor::Intel => app_dir.join("bin/sd-vulkan.exe"),
        }
    }
    
    /// Run a generation job
    pub async fn generate(
        &mut self,
        request: GenerationRequest,
        progress_tx: mpsc::Sender<GenerationProgress>,
    ) -> Result<PathBuf, InferenceError> {
        
        // Build command line arguments
        let mut cmd = Command::new(&self.binary_path);
        cmd.args([
            "-m", request.model_path.to_str().unwrap(),
            "-p", &request.prompt,
            "-W", &request.width.to_string(),
            "-H", &request.height.to_string(),
            "--steps", &request.steps.to_string(),
            "--cfg-scale", &request.cfg_scale.to_string(),
            "-s", &request.seed.to_string(),
            "-o", request.output_path.to_str().unwrap(),
            "-v",  // Verbose mode for progress parsing
        ]);
        
        if let Some(neg) = &request.negative_prompt {
            cmd.args(["-n", neg]);
        }
        
        // Spawn process
        cmd.stdout(Stdio::piped());
        cmd.stderr(Stdio::piped());
        
        let mut child = cmd.spawn()?;
        let stderr = child.stderr.take().unwrap();
        
        // Parse progress from stderr
        let reader = BufReader::new(stderr);
        for line in reader.lines() {
            if let Ok(line) = line {
                if let Some(progress) = Self::parse_progress(&line) {
                    let _ = progress_tx.send(progress).await;
                }
            }
        }
        
        let status = child.wait()?;
        
        if status.success() {
            Ok(request.output_path)
        } else {
            Err(InferenceError::GenerationFailed)
        }
    }
    
    /// Parse sd.cpp verbose output for progress
    fn parse_progress(line: &str) -> Option<GenerationProgress> {
        // sd.cpp outputs lines like:
        // "step 5/20 - sampling"
        // "decoding latents..."
        
        if line.contains("step") {
            // Parse "step X/Y"
            let parts: Vec<&str> = line.split_whitespace().collect();
            if let Some(step_part) = parts.get(1) {
                let nums: Vec<&str> = step_part.split('/').collect();
                if nums.len() == 2 {
                    return Some(GenerationProgress {
                        step: nums[0].parse().ok()?,
                        total_steps: nums[1].parse().ok()?,
                        stage: "sampling".to_string(),
                    });
                }
            }
        }
        
        if line.contains("loading") {
            return Some(GenerationProgress {
                step: 0,
                total_steps: 0,
                stage: "loading".to_string(),
            });
        }
        
        if line.contains("decoding") {
            return Some(GenerationProgress {
                step: 0,
                total_steps: 0,
                stage: "decoding".to_string(),
            });
        }
        
        None
    }
    
    /// Kill any running generation (e.g., user paused)
    pub fn abort(&mut self) {
        if let Some(ref mut process) = self.current_process {
            let _ = process.kill();
        }
        self.current_process = None;
    }
}
```

### Tauri Commands

```rust
// src-tauri/src/commands/inference.rs

use tauri::State;
use crate::services::InferenceEngine;

#[tauri::command]
pub async fn start_generation(
    request: GenerationRequest,
    engine: State<'_, InferenceEngine>,
    window: tauri::Window,
) -> Result<String, String> {
    
    let (progress_tx, mut progress_rx) = tokio::sync::mpsc::channel(32);
    
    // Spawn progress emitter
    let window_clone = window.clone();
    tokio::spawn(async move {
        while let Some(progress) = progress_rx.recv().await {
            let _ = window_clone.emit("generation-progress", &progress);
        }
    });
    
    // Run generation
    let result = engine
        .lock()
        .await
        .generate(request, progress_tx)
        .await;
    
    match result {
        Ok(path) => Ok(path.to_string_lossy().to_string()),
        Err(e) => Err(format!("Generation failed: {:?}", e)),
    }
}

#[tauri::command]
pub async fn abort_generation(
    engine: State<'_, InferenceEngine>,
) -> Result<(), String> {
    engine.lock().await.abort();
    Ok(())
}
```

---

## Simplified Onboarding Flow

The beauty of sd.cpp is we can make onboarding **dramatically simpler**. Here's the minimal flow:

### Total Steps: 5 (down from 7+)

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                       STEP 1: WELCOME                           │
│                          (5 seconds)                            │
│                                                                 │
│                        🐝 GPU HIVE                              │
│                                                                 │
│              Turn your GPU into passive income                  │
│                                                                 │
│                    [ Get Started → ]                            │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                   STEP 2: GPU DETECTION                         │
│                    (automatic, 2-3 seconds)                     │
│                                                                 │
│              ┌─────────────────────────────────┐                │
│              │                                 │                │
│              │   🔍 Scanning your PC...        │                │
│              │                                 │                │
│              │   ████████████░░░░░░░░          │                │
│              │                                 │                │
│              └─────────────────────────────────┘                │
│                                                                 │
│                   (auto-advances when found)                    │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                   STEP 3: GPU CONFIRMED                         │
│                       (user reviews)                            │
│                                                                 │
│                       ✓ Found it!                               │
│                                                                 │
│              ┌─────────────────────────────────┐                │
│              │                                 │                │
│              │  🎮 NVIDIA GeForce RTX 3070     │                │
│              │     8 GB VRAM • CUDA 12.1       │                │
│              │                                 │                │
│              │  You can run:                   │                │
│              │  ✅ Stable Diffusion XL         │                │
│              │  ✅ Flux Schnell                │                │
│              │  ⚠️ Flux Dev (might be slow)    │                │
│              │                                 │                │
│              │  📈 Est. earnings: $2-4/day     │                │
│              │                                 │                │
│              └─────────────────────────────────┘                │
│                                                                 │
│                     [ Looks good! → ]                           │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                  STEP 4: DOWNLOAD MODEL                         │
│                    (background, ~2-5 min)                       │
│                                                                 │
│             Installing your first AI model...                   │
│                                                                 │
│        ┌─────────────────────────────────────────────┐          │
│        │                                             │          │
│        │  📦 SDXL Turbo (Recommended)                │          │
│        │     Fast generation, great quality          │          │
│        │                                             │          │
│        │  ━━━━━━━━━━━━━━━━━━━━━━━━━━━░░░░░ 78%      │          │
│        │  2.1 GB / 2.7 GB  •  ~1 min remaining      │          │
│        │                                             │          │
│        └─────────────────────────────────────────────┘          │
│                                                                 │
│                💡 We picked the fastest model for               │
│                   your GPU. You can add more later.             │
│                                                                 │
│                                                                 │
│                    [ Downloading... ]                           │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                    STEP 5: ALL SET!                             │
│                                                                 │
│                   🎉 You're ready to earn!                      │
│                                                                 │
│        ┌─────────────────────────────────────────────┐          │
│        │                                             │          │
│        │    GPU Hive is now in your system tray      │          │
│        │                                             │          │
│        │              🐝 ← Look here                  │          │
│        │                                             │          │
│        │    • Auto-pauses when you game              │          │
│        │    • Runs quietly in background             │          │
│        │    • Check earnings anytime                 │          │
│        │                                             │          │
│        └─────────────────────────────────────────────┘          │
│                                                                 │
│                   [ Open Dashboard ]                            │
│                                                                 │
│                   [ Minimize to Tray ]  ← default               │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### What Happens Behind the Scenes

```
User clicks "Get Started"
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│  DETECTION PHASE (Steps 2-3)                                    │
│                                                                 │
│  1. Query NVML / Vulkan / Metal for GPU info                   │
│     • Name, VRAM, driver version                                │
│     • Takes ~500ms                                              │
│                                                                 │
│  2. Determine GPU capability tier                               │
│     • Tier 1: 4-6GB  → SD 1.5, SDXL Turbo (low res)           │
│     • Tier 2: 8GB    → SDXL, Flux Schnell                      │
│     • Tier 3: 12GB+  → Flux Dev, larger models                 │
│                                                                 │
│  3. Select optimal default model                                │
│     • Usually SDXL Turbo (fast, good quality, 2.7GB)           │
│                                                                 │
│  4. Calculate earnings estimate                                 │
│     • Based on benchmark data from similar GPUs                 │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│  DOWNLOAD PHASE (Step 4)                                        │
│                                                                 │
│  1. Fetch model from CDN (or HuggingFace mirror)               │
│     • Direct HTTPS download, resumable                          │
│     • Show real progress with ETA                               │
│                                                                 │
│  2. Verify checksum                                             │
│     • SHA256 check to ensure integrity                          │
│                                                                 │
│  3. Place in models directory                                   │
│     • ~/GPUHive/models/sdxl-turbo-fp16.safetensors             │
│                                                                 │
│  4. Run quick warmup inference (optional)                       │
│     • Generate one 512x512 image to precompile shaders          │
│     • Makes first real job faster                               │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────┐
│  ACTIVATION (Step 5)                                            │
│                                                                 │
│  1. Register with GPU Hive network                              │
│     • Get node ID                                               │
│     • Report capabilities                                       │
│                                                                 │
│  2. Start background service                                    │
│     • System tray icon                                          │
│     • WebSocket connection to coordinator                       │
│                                                                 │
│  3. Begin accepting jobs                                        │
│     • Immediately ready to earn                                 │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Time Budget

| Step | User Action | Duration | Cumulative |
|------|-------------|----------|------------|
| 1. Welcome | Click "Get Started" | 5 sec | 5 sec |
| 2. Detection | None (auto) | 3 sec | 8 sec |
| 3. Confirm GPU | Click "Looks good!" | 10 sec | 18 sec |
| 4. Download | Wait (can't skip) | 2-5 min | ~3 min |
| 5. Done | Click "Open Dashboard" or close | 5 sec | ~3 min |

**Total time-to-earning: ~3 minutes** (mostly download time)

Compare to ComfyUI/Python setup: 15-30+ minutes with troubleshooting.

---

## Model Selection Strategy

### What to Bundle vs. Download

**Bundle with installer:** Nothing (keeps installer small, ~50MB)

**Download on first run:** One recommended model based on GPU

| GPU VRAM | Default Model | Size | Why |
|----------|---------------|------|-----|
| 4-6 GB | SD 1.5 or SDXL Turbo (512px) | ~2 GB | Only option that fits |
| 8 GB | SDXL Turbo fp16 | ~2.7 GB | Fast, fits comfortably |
| 12 GB+ | Flux Schnell | ~6 GB | Best quality-speed balance |

### Model Download Sources

```rust
pub struct ModelSource {
    pub name: String,
    pub filename: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub download_urls: Vec<String>,  // Fallback order
}

const SDXL_TURBO: ModelSource = ModelSource {
    name: "SDXL Turbo".to_string(),
    filename: "sdxl-turbo-fp16.safetensors".to_string(),
    size_bytes: 2_700_000_000,
    sha256: "abc123...".to_string(),
    download_urls: vec![
        "https://cdn.gpuhive.io/models/sdxl-turbo-fp16.safetensors",  // Our CDN
        "https://huggingface.co/stabilityai/sdxl-turbo/resolve/main/...",  // Fallback
    ],
};
```

### Quantized Models (GGUF)

sd.cpp supports GGUF quantized models, which are smaller:

| Model | Full Size | Q4_K_M | Q8_0 |
|-------|-----------|--------|------|
| SDXL | 6.5 GB | ~3.5 GB | ~5 GB |
| Flux Dev | 12 GB | ~6 GB | ~9 GB |

**Trade-off:** Slightly lower quality for significantly smaller downloads.

**Recommendation:** Offer quantized as default, full precision as "Pro" option.

---

## Error Handling & Edge Cases

### GPU Not Found

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                    😕 No Compatible GPU Found                   │
│                                                                 │
│     We couldn't find a GPU that can run AI image models.        │
│                                                                 │
│     GPU Hive requires:                                          │
│     • NVIDIA GTX 1060 (6GB) or newer                           │
│     • AMD RX 580 or newer                                       │
│     • At least 4GB of video memory                              │
│                                                                 │
│     What we found:                                              │
│     • Intel UHD Graphics 630 (integrated)                       │
│                                                                 │
│                                                                 │
│     [ Check Requirements ]    [ Exit ]                          │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Download Failed

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                    ⚠️ Download Interrupted                      │
│                                                                 │
│     The model download was interrupted.                         │
│                                                                 │
│     Downloaded: 1.2 GB / 2.7 GB                                │
│                                                                 │
│     [ Resume Download ]    [ Try Different Server ]             │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Insufficient Disk Space

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                    💾 Not Enough Disk Space                     │
│                                                                 │
│     The AI model needs 2.7 GB but you only have 1.2 GB free.   │
│                                                                 │
│     Options:                                                    │
│     • Free up space and try again                               │
│     • Choose a different install location                       │
│     • Install a smaller model (SD 1.5, 2GB)                    │
│                                                                 │
│     [ Change Location ]    [ Smaller Model ]    [ Exit ]        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Full Onboarding Code Structure

### Frontend (React)

```
src/
├── components/
│   └── Onboarding/
│       ├── OnboardingFlow.tsx      # Main state machine
│       ├── WelcomeStep.tsx
│       ├── GpuDetectionStep.tsx
│       ├── GpuConfirmStep.tsx
│       ├── ModelDownloadStep.tsx
│       ├── CompleteStep.tsx
│       └── ErrorStates/
│           ├── NoGpuFound.tsx
│           ├── DownloadFailed.tsx
│           └── DiskSpaceLow.tsx
```

### Onboarding State Machine

```typescript
// OnboardingFlow.tsx

type OnboardingState = 
  | { step: 'welcome' }
  | { step: 'detecting' }
  | { step: 'gpu-confirm', gpu: GpuInfo, recommendedModel: ModelInfo }
  | { step: 'downloading', model: ModelInfo, progress: number }
  | { step: 'complete' }
  | { step: 'error', error: OnboardingError };

function OnboardingFlow() {
  const [state, setState] = useState<OnboardingState>({ step: 'welcome' });
  
  // Auto-advance from detection
  useEffect(() => {
    if (state.step === 'detecting') {
      detectGpu().then(result => {
        if (result.success) {
          setState({
            step: 'gpu-confirm',
            gpu: result.gpu,
            recommendedModel: selectModelForGpu(result.gpu),
          });
        } else {
          setState({ step: 'error', error: result.error });
        }
      });
    }
  }, [state.step]);
  
  // Listen for download progress
  useEffect(() => {
    if (state.step === 'downloading') {
      const unlisten = listen('download-progress', (event) => {
        setState(s => ({
          ...s,
          progress: event.payload.percent,
        }));
        
        if (event.payload.complete) {
          setState({ step: 'complete' });
        }
      });
      
      return () => { unlisten.then(f => f()); };
    }
  }, [state.step]);
  
  return (
    <div className="onboarding-container">
      {state.step === 'welcome' && (
        <WelcomeStep onContinue={() => setState({ step: 'detecting' })} />
      )}
      {state.step === 'detecting' && (
        <GpuDetectionStep />
      )}
      {state.step === 'gpu-confirm' && (
        <GpuConfirmStep 
          gpu={state.gpu}
          model={state.recommendedModel}
          onContinue={() => {
            startModelDownload(state.recommendedModel.id);
            setState({ 
              step: 'downloading', 
              model: state.recommendedModel,
              progress: 0 
            });
          }}
        />
      )}
      {state.step === 'downloading' && (
        <ModelDownloadStep 
          model={state.model}
          progress={state.progress}
        />
      )}
      {state.step === 'complete' && (
        <CompleteStep />
      )}
      {state.step === 'error' && (
        <ErrorDisplay error={state.error} />
      )}
    </div>
  );
}
```

---

## Key Decisions Made

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Integration method | Sidecar process | Crash isolation, easier updates |
| Default model | SDXL Turbo | Fast, small, good quality |
| Model format | .safetensors (quantized optional) | sd.cpp native, safe |
| Onboarding steps | 5 | Minimum viable, ~3 min total |
| Auto-detection | Yes, no manual GPU selection | Gamers don't know GPU details |
| Benchmark step | Removed | Slows onboarding, not essential |
| Model choice | Auto-selected, expandable later | Reduce decision paralysis |

---

## Next Steps

1. **Prototype the sidecar communication** — Test sd.cpp with stdin/stdout JSON protocol
2. **Build model download system** — Resumable downloads with progress
3. **GPU detection module** — NVML for NVIDIA, Vulkan for others
4. **Onboarding UI** — React components with Framer Motion animations
5. **Integration test** — Full flow from install to first generation
