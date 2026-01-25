# Image Generation System — Solution Overview

## 1. System Context

This document describes how GPU Hive generates images using `stable-diffusion.cpp` as the inference backend. The implementation starts with a local "Test Generation" feature before expanding to network-based job processing.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            GPU HIVE DESKTOP APP                             │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                         TAURI FRONTEND                              │   │
│   │                        (React + TypeScript)                         │   │
│   │                                                                     │   │
│   │   ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                │   │
│   │   │  Dashboard  │  │   Models    │  │  Settings   │                │   │
│   │   │             │  │   Manager   │  │             │                │   │
│   │   │ [🧪 Test]   │  │             │  │             │                │   │
│   │   └──────┬──────┘  └─────────────┘  └─────────────┘                │   │
│   │          │                                                          │   │
│   └──────────┼──────────────────────────────────────────────────────────┘   │
│              │ IPC Commands                                                 │
│              ▼                                                              │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                         TAURI BACKEND                               │   │
│   │                            (Rust)                                   │   │
│   │                                                                     │   │
│   │   ┌───────────────┐  ┌───────────────┐  ┌───────────────┐          │   │
│   │   │   Inference   │  │    Model      │  │    Config     │          │   │
│   │   │   Manager     │  │   Registry    │  │    Store      │          │   │
│   │   └───────┬───────┘  └───────────────┘  └───────────────┘          │   │
│   │           │                                                         │   │
│   └───────────┼─────────────────────────────────────────────────────────┘   │
│               │ Spawn Process                                               │
│               ▼                                                             │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                      INFERENCE LAYER                                │   │
│   │                                                                     │   │
│   │   ┌─────────────────────────────────────────────────────────────┐   │   │
│   │   │                  stable-diffusion.cpp                       │   │   │
│   │   │                    (Sidecar Binary)                         │   │   │
│   │   │                                                             │   │   │
│   │   │   Variants:                                                 │   │   │
│   │   │   • sd-cuda.exe    (NVIDIA GPUs)                           │   │   │
│   │   │   • sd-vulkan.exe  (AMD/Intel GPUs)                        │   │   │
│   │   │   • sd-metal       (macOS)                                 │   │   │
│   │   │                                                             │   │   │
│   │   └─────────────────────────────────────────────────────────────┘   │   │
│   │                              │                                      │   │
│   └──────────────────────────────┼──────────────────────────────────────┘   │
│                                  │                                          │
│                                  ▼                                          │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                        FILE SYSTEM                                  │   │
│   │                                                                     │   │
│   │   ~/GPUHive/                                                        │   │
│   │   ├── bin/                    # sd.cpp binaries                     │   │
│   │   ├── models/                 # Downloaded model files              │   │
│   │   ├── outputs/                # Generated images                    │   │
│   │   └── config/                 # Settings and templates              │   │
│   │                                                                     │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Core Components

### 2.1 Directory Structure

```
~/GPUHive/                          # Application data directory
├── bin/
│   ├── sd-cuda.exe                 # NVIDIA CUDA backend
│   ├── sd-vulkan.exe               # AMD/Intel Vulkan backend
│   └── sd-metal                    # macOS Metal backend (if supporting Mac)
│
├── models/
│   ├── sdxl-turbo-fp16.safetensors
│   ├── sd-1.5-fp16.safetensors
│   └── flux-schnell-q8.gguf
│
├── outputs/
│   ├── test/                       # Test generation outputs
│   │   └── test_2024-12-09_143052.png
│   └── jobs/                       # Network job outputs (future)
│
├── config/
│   ├── settings.json               # User preferences
│   ├── models.json                 # Installed models registry
│   └── templates/                  # Generation presets
│       ├── sdxl-turbo.json
│       ├── sd-1.5.json
│       └── flux-schnell.json
│
└── logs/
    └── inference.log               # sd.cpp output logs
```

### 2.2 Model Registry

Each installed model is tracked with metadata:

```json
// config/models.json
{
  "installed_models": [
    {
      "id": "sdxl-turbo-fp16",
      "name": "SDXL Turbo",
      "filename": "sdxl-turbo-fp16.safetensors",
      "type": "sdxl-turbo",
      "size_bytes": 2700000000,
      "vram_required_mb": 6144,
      "installed_at": "2024-12-09T10:30:00Z",
      "template": "sdxl-turbo"
    }
  ],
  "active_model": "sdxl-turbo-fp16"
}
```

### 2.3 Generation Templates

Templates define optimal parameters for each model type:

```json
// config/templates/sdxl-turbo.json
{
  "template_id": "sdxl-turbo",
  "display_name": "SDXL Turbo (Fast)",
  "model_types": ["sdxl-turbo"],
  
  "defaults": {
    "width": 512,
    "height": 512,
    "steps": 4,
    "cfg_scale": 1.0,
    "sampler": "euler",
    "seed": -1
  },
  
  "presets": {
    "square_small": { "width": 512, "height": 512 },
    "square_large": { "width": 1024, "height": 1024 },
    "portrait": { "width": 768, "height": 1024 },
    "landscape": { "width": 1024, "height": 768 }
  },
  
  "constraints": {
    "min_steps": 1,
    "max_steps": 8,
    "min_cfg": 0.0,
    "max_cfg": 2.0,
    "supported_dimensions": [512, 768, 1024]
  },
  
  "test_prompts": [
    "a cute robot holding a flower, digital art",
    "mountain landscape at sunset, photorealistic",
    "abstract colorful geometric pattern"
  ]
}
```

```json
// config/templates/sd-1.5.json
{
  "template_id": "sd-1.5",
  "display_name": "Stable Diffusion 1.5",
  "model_types": ["sd-1.5", "sd-1.x"],
  
  "defaults": {
    "width": 512,
    "height": 512,
    "steps": 20,
    "cfg_scale": 7.5,
    "sampler": "euler_a",
    "seed": -1
  },
  
  "constraints": {
    "min_steps": 10,
    "max_steps": 50,
    "min_cfg": 1.0,
    "max_cfg": 20.0,
    "supported_dimensions": [512, 768]
  }
}
```

```json
// config/templates/flux-schnell.json
{
  "template_id": "flux-schnell",
  "display_name": "Flux Schnell (Quality)",
  "model_types": ["flux-schnell"],
  
  "defaults": {
    "width": 1024,
    "height": 1024,
    "steps": 4,
    "cfg_scale": 1.0,
    "sampler": "euler",
    "seed": -1
  },
  
  "constraints": {
    "min_steps": 1,
    "max_steps": 8,
    "min_cfg": 0.0,
    "max_cfg": 2.0,
    "supported_dimensions": [512, 768, 1024, 1280]
  },
  
  "requires_additional_files": {
    "vae": "ae.safetensors",
    "clip_l": "clip_l.safetensors",
    "t5xxl": "t5xxl_fp16.safetensors"
  }
}
```

---

## 3. Generation Flow

### 3.1 Test Generation Sequence

```
┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
│  User    │     │ Frontend │     │ Backend  │     │ sd.cpp   │     │   OS     │
└────┬─────┘     └────┬─────┘     └────┬─────┘     └────┬─────┘     └────┬─────┘
     │                │                │                │                │
     │ Click "Test"   │                │                │                │
     │───────────────►│                │                │                │
     │                │                │                │                │
     │                │ invoke:        │                │                │
     │                │ start_test_gen │                │                │
     │                │───────────────►│                │                │
     │                │                │                │                │
     │                │                │ 1. Load active │                │
     │                │                │    model info  │                │
     │                │                │                │                │
     │                │                │ 2. Load        │                │
     │                │                │    template    │                │
     │                │                │                │                │
     │                │                │ 3. Pick random │                │
     │                │                │    test prompt │                │
     │                │                │                │                │
     │                │                │ 4. Generate    │                │
     │                │                │    output path │                │
     │                │                │                │                │
     │                │                │ 5. Build CLI   │                │
     │                │                │    arguments   │                │
     │                │                │                │                │
     │                │                │ spawn process  │                │
     │                │                │───────────────►│                │
     │                │                │                │                │
     │                │  emit:         │                │                │
     │                │  "gen-started" │                │                │
     │                │◄───────────────│                │                │
     │                │                │                │                │
     │ Show progress  │                │  stderr lines  │                │
     │◄───────────────│                │◄───────────────│                │
     │                │  emit:         │  (progress)    │                │
     │                │  "gen-progress"│                │                │
     │                │◄───────────────│                │                │
     │                │                │                │                │
     │                │                │  process exit  │                │
     │                │                │◄───────────────│                │
     │                │                │                │                │
     │                │                │ 6. Verify      │                │
     │                │                │    output file │                │
     │                │                │                │                │
     │                │  emit:         │                │                │
     │                │  "gen-complete"│                │                │
     │                │◄───────────────│                │                │
     │                │                │                │                │
     │ Show image     │                │                │                │
     │◄───────────────│                │                │                │
     │                │                │                │                │
     │ Click "Open    │                │                │                │
     │  Folder"       │                │                │                │
     │───────────────►│ invoke:        │                │                │
     │                │ open_in_explorer                │                │
     │                │───────────────►│                │                │
     │                │                │ shell::open    │                │
     │                │                │───────────────────────────────►│
     │                │                │                │                │
```

### 3.2 CLI Command Construction

sd.cpp is invoked via command line. The backend constructs arguments based on model type:

**For SDXL/SD models:**
```bash
./sd-cuda.exe \
  -m "./models/sdxl-turbo-fp16.safetensors" \
  -p "a cute robot holding a flower, digital art" \
  -n "" \
  -W 512 \
  -H 512 \
  --steps 4 \
  --cfg-scale 1.0 \
  --sampling-method euler \
  -s 42 \
  -o "./outputs/test/test_2024-12-09_143052.png" \
  -v
```

**For Flux models (requires additional files):**
```bash
./sd-cuda.exe \
  --diffusion-model "./models/flux-schnell.safetensors" \
  --vae "./models/ae.safetensors" \
  --clip_l "./models/clip_l.safetensors" \
  --t5xxl "./models/t5xxl_fp16.safetensors" \
  -p "a cute robot holding a flower, digital art" \
  -W 1024 \
  -H 1024 \
  --steps 4 \
  --cfg-scale 1.0 \
  --sampling-method euler \
  -s 42 \
  -o "./outputs/test/test_2024-12-09_143052.png" \
  -v
```

### 3.3 Progress Parsing

sd.cpp outputs progress to stderr. Example output:

```
loading model from './models/sdxl-turbo-fp16.safetensors'
model loaded in 2.34s
generating with seed 42
step 1/4
step 2/4
step 3/4
step 4/4
decoding latents
image saved to './outputs/test/test_2024-12-09_143052.png'
total time: 3.21s
```

Progress parsing regex patterns:
```rust
// Model loading
r"loading model" => Stage::Loading

// Generation progress  
r"step (\d+)/(\d+)" => Stage::Generating { current: $1, total: $2 }

// Decoding
r"decoding" => Stage::Decoding

// Complete
r"image saved to '(.+)'" => Stage::Complete { path: $1 }

// Timing
r"total time: ([\d.]+)s" => capture generation_time
```

---

## 4. Data Structures

### 4.1 Rust Types

```rust
// === Models ===

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledModel {
    pub id: String,
    pub name: String,
    pub filename: String,
    pub model_type: ModelType,
    pub size_bytes: u64,
    pub vram_required_mb: u32,
    pub installed_at: DateTime<Utc>,
    pub template_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ModelType {
    Sd15,
    Sd20,
    SdxlBase,
    SdxlTurbo,
    Sd3,
    FluxSchnell,
    FluxDev,
}

// === Templates ===

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerationTemplate {
    pub template_id: String,
    pub display_name: String,
    pub model_types: Vec<ModelType>,
    pub defaults: GenerationDefaults,
    pub presets: HashMap<String, DimensionPreset>,
    pub constraints: GenerationConstraints,
    pub test_prompts: Vec<String>,
    #[serde(default)]
    pub requires_additional_files: Option<AdditionalFiles>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerationDefaults {
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f32,
    pub sampler: String,
    pub seed: i64,  // -1 for random
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerationConstraints {
    pub min_steps: u32,
    pub max_steps: u32,
    pub min_cfg: f32,
    pub max_cfg: f32,
    pub supported_dimensions: Vec<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdditionalFiles {
    pub vae: Option<String>,
    pub clip_l: Option<String>,
    pub clip_g: Option<String>,
    pub t5xxl: Option<String>,
}

// === Generation Request/Response ===

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerationRequest {
    pub model_id: String,
    pub prompt: String,
    pub negative_prompt: Option<String>,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f32,
    pub sampler: String,
    pub seed: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerationProgress {
    pub stage: GenerationStage,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum GenerationStage {
    Starting,
    Loading,
    Generating { current_step: u32, total_steps: u32 },
    Decoding,
    Saving,
    Complete { output_path: String, generation_time_ms: u64 },
    Failed { error: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerationResult {
    pub success: bool,
    pub output_path: Option<String>,
    pub generation_time_ms: Option<u64>,
    pub error: Option<String>,
    pub seed_used: i64,
}
```

### 4.2 TypeScript Types (Frontend)

```typescript
// === Models ===

interface InstalledModel {
  id: string;
  name: string;
  filename: string;
  modelType: ModelType;
  sizeBytes: number;
  vramRequiredMb: number;
  installedAt: string;
  templateId: string;
}

type ModelType = 
  | 'sd-1.5' 
  | 'sd-2.0' 
  | 'sdxl-base' 
  | 'sdxl-turbo' 
  | 'sd3' 
  | 'flux-schnell' 
  | 'flux-dev';

// === Generation ===

interface GenerationRequest {
  modelId: string;
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  sampler: string;
  seed: number;
}

interface GenerationProgress {
  stage: GenerationStage;
  message: string;
}

type GenerationStage =
  | { type: 'starting' }
  | { type: 'loading' }
  | { type: 'generating'; currentStep: number; totalSteps: number }
  | { type: 'decoding' }
  | { type: 'saving' }
  | { type: 'complete'; outputPath: string; generationTimeMs: number }
  | { type: 'failed'; error: string };

interface GenerationResult {
  success: boolean;
  outputPath?: string;
  generationTimeMs?: number;
  error?: string;
  seedUsed: number;
}
```

---

## 5. Tauri Commands

### 5.1 Command Definitions

```rust
// src-tauri/src/commands/generation.rs

/// Start a test generation with the active model
#[tauri::command]
pub async fn start_test_generation(
    state: State<'_, AppState>,
    window: Window,
) -> Result<GenerationResult, String>;

/// Start a custom generation with specified parameters
#[tauri::command]
pub async fn start_generation(
    request: GenerationRequest,
    state: State<'_, AppState>,
    window: Window,
) -> Result<GenerationResult, String>;

/// Abort any running generation
#[tauri::command]
pub async fn abort_generation(
    state: State<'_, AppState>,
) -> Result<(), String>;

/// Get the current generation status
#[tauri::command]
pub async fn get_generation_status(
    state: State<'_, AppState>,
) -> Result<Option<GenerationProgress>, String>;

/// Open a file or folder in the system file explorer
#[tauri::command]
pub async fn open_in_explorer(
    path: String,
) -> Result<(), String>;

/// Open the outputs folder
#[tauri::command]
pub async fn open_outputs_folder(
    state: State<'_, AppState>,
) -> Result<(), String>;
```

### 5.2 Model Management Commands

```rust
// src-tauri/src/commands/models.rs

/// Get list of installed models
#[tauri::command]
pub async fn get_installed_models(
    state: State<'_, AppState>,
) -> Result<Vec<InstalledModel>, String>;

/// Get the currently active model
#[tauri::command]
pub async fn get_active_model(
    state: State<'_, AppState>,
) -> Result<Option<InstalledModel>, String>;

/// Set the active model
#[tauri::command]
pub async fn set_active_model(
    model_id: String,
    state: State<'_, AppState>,
) -> Result<(), String>;

/// Get template for a model
#[tauri::command]
pub async fn get_model_template(
    model_id: String,
    state: State<'_, AppState>,
) -> Result<GenerationTemplate, String>;
```

---

## 6. Frontend Integration

### 6.1 Test Generation Button

```tsx
// src/components/Dashboard/TestGenerationButton.tsx

import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export function TestGenerationButton() {
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<GenerationProgress | null>(null);
  const [result, setResult] = useState<GenerationResult | null>(null);

  const handleTest = async () => {
    setIsGenerating(true);
    setProgress({ stage: { type: 'starting' }, message: 'Starting...' });
    setResult(null);

    // Listen for progress events
    const unlisten = await listen<GenerationProgress>('generation-progress', (event) => {
      setProgress(event.payload);
    });

    try {
      const result = await invoke<GenerationResult>('start_test_generation');
      setResult(result);
    } catch (error) {
      setResult({
        success: false,
        error: String(error),
        seedUsed: -1,
      });
    } finally {
      setIsGenerating(false);
      unlisten();
    }
  };

  const handleOpenFolder = async () => {
    await invoke('open_outputs_folder');
  };

  const handleOpenImage = async () => {
    if (result?.outputPath) {
      await invoke('open_in_explorer', { path: result.outputPath });
    }
  };

  return (
    <div className="test-generation">
      <button 
        onClick={handleTest} 
        disabled={isGenerating}
        className="test-button"
      >
        {isGenerating ? '🔄 Generating...' : '🧪 Test Generation'}
      </button>

      {progress && isGenerating && (
        <ProgressDisplay progress={progress} />
      )}

      {result && (
        <ResultDisplay 
          result={result}
          onOpenImage={handleOpenImage}
          onOpenFolder={handleOpenFolder}
        />
      )}
    </div>
  );
}
```

### 6.2 Progress Display

```tsx
// src/components/Dashboard/ProgressDisplay.tsx

interface Props {
  progress: GenerationProgress;
}

export function ProgressDisplay({ progress }: Props) {
  const { stage } = progress;

  const getProgressPercent = (): number => {
    switch (stage.type) {
      case 'starting': return 0;
      case 'loading': return 10;
      case 'generating': 
        return 10 + (stage.currentStep / stage.totalSteps) * 80;
      case 'decoding': return 90;
      case 'saving': return 95;
      case 'complete': return 100;
      default: return 0;
    }
  };

  const getMessage = (): string => {
    switch (stage.type) {
      case 'starting': return 'Starting generation...';
      case 'loading': return 'Loading model...';
      case 'generating': 
        return `Generating: step ${stage.currentStep}/${stage.totalSteps}`;
      case 'decoding': return 'Decoding image...';
      case 'saving': return 'Saving image...';
      case 'complete': return 'Complete!';
      case 'failed': return `Error: ${stage.error}`;
      default: return progress.message;
    }
  };

  return (
    <div className="progress-display">
      <div className="progress-bar">
        <div 
          className="progress-fill" 
          style={{ width: `${getProgressPercent()}%` }}
        />
      </div>
      <p className="progress-message">{getMessage()}</p>
    </div>
  );
}
```

### 6.3 Result Display

```tsx
// src/components/Dashboard/ResultDisplay.tsx

interface Props {
  result: GenerationResult;
  onOpenImage: () => void;
  onOpenFolder: () => void;
}

export function ResultDisplay({ result, onOpenImage, onOpenFolder }: Props) {
  if (!result.success) {
    return (
      <div className="result-display error">
        <p>❌ Generation failed</p>
        <p className="error-message">{result.error}</p>
      </div>
    );
  }

  return (
    <div className="result-display success">
      <p>✅ Image generated in {(result.generationTimeMs! / 1000).toFixed(1)}s</p>
      
      {result.outputPath && (
        <img 
          src={`asset://localhost/${result.outputPath}`}
          alt="Generated image"
          className="preview-image"
        />
      )}
      
      <div className="result-actions">
        <button onClick={onOpenImage}>📄 Open Image</button>
        <button onClick={onOpenFolder}>📁 Open Folder</button>
      </div>
      
      <p className="seed-info">Seed: {result.seedUsed}</p>
    </div>
  );
}
```

---

## 7. Error Handling

### 7.1 Error Categories

| Category | Example | User Message | Recovery |
|----------|---------|--------------|----------|
| **Model Not Found** | Model file deleted | "Model file not found. Please reinstall." | Re-download model |
| **Binary Not Found** | sd.cpp missing | "Inference engine missing. Please reinstall app." | Reinstall |
| **GPU Error** | CUDA OOM | "Not enough GPU memory. Try a smaller image size." | Reduce dimensions |
| **Generation Failed** | Invalid parameters | "Generation failed: [details]" | Adjust parameters |
| **Timeout** | Process hung | "Generation timed out. Your GPU might be busy." | Retry |
| **Permission** | Can't write output | "Cannot save image. Check folder permissions." | Fix permissions |

### 7.2 Timeout Handling

```rust
const GENERATION_TIMEOUT: Duration = Duration::from_secs(300); // 5 minutes

async fn run_generation_with_timeout(
    cmd: Command,
) -> Result<Output, InferenceError> {
    tokio::time::timeout(GENERATION_TIMEOUT, run_generation(cmd))
        .await
        .map_err(|_| InferenceError::Timeout)?
}
```

---

## 8. File Naming Convention

### 8.1 Output Files

Pattern: `{type}_{date}_{time}_{seed}.png`

Examples:
- `test_2024-12-09_143052_42.png`
- `job_2024-12-09_143105_8675309.png`

### 8.2 Implementation

```rust
fn generate_output_filename(
    output_type: OutputType,
    seed: i64,
) -> String {
    let now = chrono::Local::now();
    let date = now.format("%Y-%m-%d");
    let time = now.format("%H%M%S");
    
    let type_prefix = match output_type {
        OutputType::Test => "test",
        OutputType::Job => "job",
    };
    
    format!("{}_{}_{}_{}png", type_prefix, date, time, seed)
}
```

---

## 9. Configuration Persistence

### 9.1 Settings Schema

```json
// config/settings.json
{
  "version": 1,
  "inference": {
    "default_sampler": "euler",
    "timeout_seconds": 300,
    "auto_open_output": false
  },
  "paths": {
    "models_dir": null,      // null = use default
    "outputs_dir": null      // null = use default
  },
  "ui": {
    "show_advanced_options": false,
    "remember_last_prompt": true
  }
}
```

---

## 10. Future Considerations

### 10.1 Immediate Next Steps
- [ ] Model download manager
- [ ] Multiple model support
- [ ] Custom prompt input
- [ ] Advanced parameters UI

### 10.2 Network Integration (Phase 2)
- Job queue integration
- Result upload to coordinator
- Earnings tracking per job

### 10.3 Performance Optimizations
- Model preloading / keep-alive
- Batch generation
- Output compression for upload

---

*Document Version: 1.0*
*Last Updated: December 2024*
