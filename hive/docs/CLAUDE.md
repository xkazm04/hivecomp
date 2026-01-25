# CLAUDE.md — Image Generation Implementation Guide

## Project Context

You are implementing image generation functionality for **GPU Hive**, a Tauri desktop application that uses `stable-diffusion.cpp` as the inference backend. The app already has the basic Tauri + React structure in place.

**Goal:** Implement a "Test Generation" button that generates an image using the user's GPU and displays the result.

---

## Prerequisites Checklist

Before starting, verify these exist:

```
src-tauri/
├── src/
│   ├── main.rs              ✓ Tauri entry point
│   ├── lib.rs               ✓ Command exports
│   └── ...
├── Cargo.toml               ✓ Dependencies
└── tauri.conf.json          ✓ Tauri config

src/
├── App.tsx                  ✓ React root
├── components/              ✓ Component folder
└── ...
```

If the project structure doesn't exist, create it first following standard Tauri 2.0 conventions.

---

## Implementation Tasks

### Phase 1: Backend Infrastructure

#### Task 1.1: Create Directory Structure Module

**File:** `src-tauri/src/paths.rs`

**Purpose:** Manage application directories (models, outputs, config, bin)

**Requirements:**
- Create `get_app_data_dir()` → Returns `~/GPUHive/` (or platform equivalent)
- Create `get_models_dir()` → Returns `{app_data}/models/`
- Create `get_outputs_dir()` → Returns `{app_data}/outputs/`
- Create `get_test_outputs_dir()` → Returns `{app_data}/outputs/test/`
- Create `get_bin_dir()` → Returns `{app_data}/bin/`
- Create `get_config_dir()` → Returns `{app_data}/config/`
- Ensure directories are created on first access
- Use `directories` crate for cross-platform paths

**Example signature:**
```rust
pub fn get_app_data_dir() -> Result<PathBuf, AppError>;
pub fn ensure_directories() -> Result<(), AppError>;
```

---

#### Task 1.2: Create Model Registry

**File:** `src-tauri/src/services/model_registry.rs`

**Purpose:** Track installed models and their configurations

**Data structures needed:**
```rust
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
pub enum ModelType {
    Sd15,
    SdxlBase,
    SdxlTurbo,
    FluxSchnell,
    FluxDev,
}

pub struct ModelRegistry {
    models: Vec<InstalledModel>,
    active_model_id: Option<String>,
    config_path: PathBuf,
}
```

**Required methods:**
- `ModelRegistry::load(config_path)` → Load from JSON file
- `ModelRegistry::save()` → Persist to JSON file
- `get_installed_models()` → List all models
- `get_active_model()` → Get current model
- `set_active_model(id)` → Change active model
- `get_model_by_id(id)` → Find specific model
- `add_model(model)` → Register new model
- `remove_model(id)` → Unregister model

**Storage file:** `{config_dir}/models.json`

---

#### Task 1.3: Create Generation Templates

**File:** `src-tauri/src/services/templates.rs`

**Purpose:** Store optimal generation parameters per model type

**Data structures:**
```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerationTemplate {
    pub template_id: String,
    pub display_name: String,
    pub defaults: GenerationDefaults,
    pub constraints: GenerationConstraints,
    pub test_prompts: Vec<String>,
    pub requires_additional_files: Option<AdditionalFiles>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerationDefaults {
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f32,
    pub sampler: String,
    pub seed: i64,
}
```

**Built-in templates to include:**

1. **SDXL Turbo** (`sdxl-turbo`):
   - width: 512, height: 512, steps: 4, cfg: 1.0, sampler: "euler"
   - Test prompts: ["a cute robot holding a flower, digital art", "mountain landscape at sunset", "abstract colorful pattern"]

2. **SD 1.5** (`sd-1.5`):
   - width: 512, height: 512, steps: 20, cfg: 7.5, sampler: "euler_a"
   - Test prompts: ["portrait of a cat wearing glasses", "fantasy castle in clouds", "neon city at night"]

3. **Flux Schnell** (`flux-schnell`):
   - width: 1024, height: 1024, steps: 4, cfg: 1.0, sampler: "euler"
   - requires_additional_files: { vae: "ae.safetensors", clip_l: "clip_l.safetensors", t5xxl: "t5xxl_fp16.safetensors" }

**Required methods:**
- `get_template(template_id)` → Get template by ID
- `get_template_for_model(model_type)` → Get default template for model type
- `get_all_templates()` → List available templates

---

#### Task 1.4: Create Inference Engine

**File:** `src-tauri/src/services/inference_engine.rs`

**Purpose:** Spawn and manage sd.cpp processes

**Key responsibilities:**
1. Select correct binary (CUDA/Vulkan) based on GPU
2. Build CLI arguments for sd.cpp
3. Spawn process and capture output
4. Parse progress from stderr
5. Handle completion/errors

**Data structures:**
```rust
pub struct InferenceEngine {
    binary_path: PathBuf,
    models_dir: PathBuf,
    current_process: Option<Child>,
}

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
    pub output_path: PathBuf,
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
    Complete { output_path: String, generation_time_ms: u64 },
    Failed { error: String },
}
```

**CLI argument building:**

For SDXL/SD models:
```rust
fn build_sdxl_args(request: &GenerationRequest, model_path: &Path) -> Vec<String> {
    vec![
        "-m".to_string(), model_path.to_string_lossy().to_string(),
        "-p".to_string(), request.prompt.clone(),
        "-W".to_string(), request.width.to_string(),
        "-H".to_string(), request.height.to_string(),
        "--steps".to_string(), request.steps.to_string(),
        "--cfg-scale".to_string(), request.cfg_scale.to_string(),
        "--sampling-method".to_string(), request.sampler.clone(),
        "-s".to_string(), request.seed.to_string(),
        "-o".to_string(), request.output_path.to_string_lossy().to_string(),
        "-v".to_string(),
    ]
}
```

For Flux models (different CLI structure):
```rust
fn build_flux_args(request: &GenerationRequest, model_path: &Path, additional: &AdditionalFiles) -> Vec<String> {
    vec![
        "--diffusion-model".to_string(), model_path.to_string_lossy().to_string(),
        "--vae".to_string(), additional.vae.clone(),
        "--clip_l".to_string(), additional.clip_l.clone(),
        "--t5xxl".to_string(), additional.t5xxl.clone(),
        // ... rest of args
    ]
}
```

**Progress parsing patterns:**
```rust
fn parse_progress_line(line: &str) -> Option<GenerationStage> {
    if line.contains("loading model") {
        return Some(GenerationStage::Loading);
    }
    
    // Regex: "step (\d+)/(\d+)"
    if let Some(caps) = STEP_REGEX.captures(line) {
        let current: u32 = caps[1].parse().ok()?;
        let total: u32 = caps[2].parse().ok()?;
        return Some(GenerationStage::Generating { current_step: current, total_steps: total });
    }
    
    if line.contains("decoding") {
        return Some(GenerationStage::Decoding);
    }
    
    // Regex: "image saved to '(.+)'"
    if let Some(caps) = SAVED_REGEX.captures(line) {
        return Some(GenerationStage::Complete { 
            output_path: caps[1].to_string(),
            generation_time_ms: 0, // Will be set from timing
        });
    }
    
    None
}
```

**Required methods:**
- `InferenceEngine::new(gpu_vendor)` → Initialize with correct binary
- `generate(request, progress_callback)` → Run generation
- `abort()` → Kill running process

---

#### Task 1.5: Create Tauri Commands

**File:** `src-tauri/src/commands/generation.rs`

**Commands to implement:**

```rust
#[tauri::command]
pub async fn start_test_generation(
    state: State<'_, AppState>,
    window: Window,
) -> Result<GenerationResult, String> {
    // 1. Get active model from registry
    // 2. Load template for model
    // 3. Pick random test prompt
    // 4. Generate output filename
    // 5. Create GenerationRequest with defaults
    // 6. Run inference engine
    // 7. Emit progress events to window
    // 8. Return result
}

#[tauri::command]
pub async fn abort_generation(
    state: State<'_, AppState>,
) -> Result<(), String> {
    // Abort any running generation
}

#[tauri::command]
pub async fn open_in_explorer(path: String) -> Result<(), String> {
    // Open file in system file explorer
    // Use: opener::open() or platform-specific command
}

#[tauri::command]
pub async fn open_outputs_folder(
    state: State<'_, AppState>,
) -> Result<(), String> {
    // Open the test outputs folder
}
```

**File:** `src-tauri/src/commands/models.rs`

```rust
#[tauri::command]
pub async fn get_installed_models(
    state: State<'_, AppState>,
) -> Result<Vec<InstalledModel>, String>;

#[tauri::command]
pub async fn get_active_model(
    state: State<'_, AppState>,
) -> Result<Option<InstalledModel>, String>;

#[tauri::command]
pub async fn set_active_model(
    model_id: String,
    state: State<'_, AppState>,
) -> Result<(), String>;
```

---

#### Task 1.6: Setup App State

**File:** `src-tauri/src/state.rs`

```rust
use std::sync::Arc;
use tokio::sync::Mutex;

pub struct AppState {
    pub model_registry: Arc<Mutex<ModelRegistry>>,
    pub inference_engine: Arc<Mutex<InferenceEngine>>,
    pub templates: TemplateStore,
}

impl AppState {
    pub async fn new() -> Result<Self, AppError> {
        // 1. Ensure directories exist
        // 2. Detect GPU vendor
        // 3. Initialize model registry
        // 4. Initialize inference engine
        // 5. Load templates
    }
}
```

**Update `main.rs`:**
```rust
fn main() {
    tauri::Builder::default()
        .manage(AppState::new().await.expect("Failed to init state"))
        .invoke_handler(tauri::generate_handler![
            start_test_generation,
            abort_generation,
            open_in_explorer,
            open_outputs_folder,
            get_installed_models,
            get_active_model,
            set_active_model,
        ])
        .run(tauri::generate_context!())
        .expect("error running app");
}
```

---

### Phase 2: Frontend Implementation

#### Task 2.1: Create TypeScript Types

**File:** `src/types/generation.ts`

```typescript
export interface InstalledModel {
  id: string;
  name: string;
  filename: string;
  modelType: string;
  sizeBytes: number;
  vramRequiredMb: number;
  installedAt: string;
  templateId: string;
}

export interface GenerationProgress {
  stage: GenerationStage;
  message: string;
}

export type GenerationStage =
  | { type: 'starting' }
  | { type: 'loading' }
  | { type: 'generating'; currentStep: number; totalSteps: number }
  | { type: 'decoding' }
  | { type: 'complete'; outputPath: string; generationTimeMs: number }
  | { type: 'failed'; error: string };

export interface GenerationResult {
  success: boolean;
  outputPath?: string;
  generationTimeMs?: number;
  error?: string;
  seedUsed: number;
}
```

---

#### Task 2.2: Create Tauri API Hooks

**File:** `src/hooks/useGeneration.ts`

```typescript
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useState, useCallback } from 'react';
import type { GenerationProgress, GenerationResult } from '../types/generation';

export function useGeneration() {
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<GenerationProgress | null>(null);
  const [result, setResult] = useState<GenerationResult | null>(null);

  const startTestGeneration = useCallback(async () => {
    setIsGenerating(true);
    setProgress({ stage: { type: 'starting' }, message: 'Starting...' });
    setResult(null);

    const unlisten = await listen<GenerationProgress>('generation-progress', (event) => {
      setProgress(event.payload);
    });

    try {
      const result = await invoke<GenerationResult>('start_test_generation');
      setResult(result);
      return result;
    } catch (error) {
      const errorResult: GenerationResult = {
        success: false,
        error: String(error),
        seedUsed: -1,
      };
      setResult(errorResult);
      return errorResult;
    } finally {
      setIsGenerating(false);
      unlisten();
    }
  }, []);

  const abortGeneration = useCallback(async () => {
    await invoke('abort_generation');
    setIsGenerating(false);
  }, []);

  const openOutputsFolder = useCallback(async () => {
    await invoke('open_outputs_folder');
  }, []);

  const openImage = useCallback(async (path: string) => {
    await invoke('open_in_explorer', { path });
  }, []);

  return {
    isGenerating,
    progress,
    result,
    startTestGeneration,
    abortGeneration,
    openOutputsFolder,
    openImage,
  };
}
```

---

#### Task 2.3: Create Test Generation UI Component

**File:** `src/components/TestGeneration/TestGenerationPanel.tsx`

**Requirements:**
- "Test Generation" button (disabled when generating)
- Progress bar with stage indicator
- Preview of generated image
- "Open Image" and "Open Folder" buttons after completion
- Error display if generation fails
- Seed display

**Component structure:**
```tsx
export function TestGenerationPanel() {
  const { 
    isGenerating, 
    progress, 
    result, 
    startTestGeneration,
    abortGeneration,
    openOutputsFolder,
    openImage 
  } = useGeneration();

  return (
    <div className="test-generation-panel">
      {/* Header */}
      <h3>Test Your GPU</h3>
      <p>Generate a sample image to verify everything is working.</p>
      
      {/* Main Button */}
      <button 
        onClick={startTestGeneration}
        disabled={isGenerating}
      >
        {isGenerating ? 'Generating...' : '🧪 Test Generation'}
      </button>
      
      {/* Abort Button (only during generation) */}
      {isGenerating && (
        <button onClick={abortGeneration}>Cancel</button>
      )}
      
      {/* Progress Display */}
      {isGenerating && progress && (
        <ProgressDisplay progress={progress} />
      )}
      
      {/* Result Display */}
      {result && (
        <ResultDisplay 
          result={result}
          onOpenImage={() => result.outputPath && openImage(result.outputPath)}
          onOpenFolder={openOutputsFolder}
        />
      )}
    </div>
  );
}
```

---

#### Task 2.4: Create Progress Display Component

**File:** `src/components/TestGeneration/ProgressDisplay.tsx`

**Requirements:**
- Visual progress bar (0-100%)
- Stage label (Loading, Generating step X/Y, Decoding)
- Estimated time remaining (optional)

**Progress calculation:**
- Starting: 0%
- Loading: 5-15%
- Generating: 15-90% (scaled by step/total)
- Decoding: 90-95%
- Complete: 100%

---

#### Task 2.5: Create Result Display Component

**File:** `src/components/TestGeneration/ResultDisplay.tsx`

**Requirements:**
- Show success/error state clearly
- Display generated image preview (use Tauri asset protocol)
- Show generation time
- Show seed used
- Action buttons: Open Image, Open Folder

**Image preview:**
```tsx
// Use Tauri's asset protocol to display local images
<img 
  src={`asset://localhost/${result.outputPath}`}
  alt="Generated image"
/>
```

---

### Phase 3: Testing Setup

#### Task 3.1: Mock sd.cpp for Development

**File:** `src-tauri/src/services/mock_inference.rs`

For development without GPU, create a mock that:
- Simulates progress events with delays
- Copies a placeholder image to output path
- Returns realistic timing

```rust
pub async fn mock_generate(
    request: &GenerationRequest,
    progress_tx: mpsc::Sender<GenerationProgress>,
) -> Result<GenerationResult, InferenceError> {
    // Emit loading
    progress_tx.send(GenerationProgress { 
        stage: GenerationStage::Loading, 
        message: "Loading model...".into() 
    }).await.ok();
    tokio::time::sleep(Duration::from_secs(1)).await;
    
    // Emit steps
    for step in 1..=request.steps {
        progress_tx.send(GenerationProgress {
            stage: GenerationStage::Generating { 
                current_step: step, 
                total_steps: request.steps 
            },
            message: format!("Step {}/{}", step, request.steps),
        }).await.ok();
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    
    // Emit decoding
    progress_tx.send(GenerationProgress {
        stage: GenerationStage::Decoding,
        message: "Decoding...".into(),
    }).await.ok();
    tokio::time::sleep(Duration::from_millis(500)).await;
    
    // Copy placeholder image
    let placeholder = include_bytes!("../../assets/placeholder.png");
    std::fs::write(&request.output_path, placeholder)?;
    
    Ok(GenerationResult {
        success: true,
        output_path: Some(request.output_path.to_string_lossy().to_string()),
        generation_time_ms: Some(3500),
        error: None,
        seed_used: request.seed,
    })
}
```

Enable with feature flag:
```toml
# Cargo.toml
[features]
mock-inference = []
```

---

#### Task 3.2: Add Test Model Entry

For testing without real models, add a mock model to the registry:

```json
{
  "installed_models": [
    {
      "id": "test-model",
      "name": "Test Model (Mock)",
      "filename": "mock.safetensors",
      "model_type": "sdxl-turbo",
      "size_bytes": 0,
      "vram_required_mb": 0,
      "installed_at": "2024-01-01T00:00:00Z",
      "template_id": "sdxl-turbo"
    }
  ],
  "active_model": "test-model"
}
```

---

## Dependencies to Add

### Cargo.toml
```toml
[dependencies]
tokio = { version = "1", features = ["full", "process"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
chrono = { version = "0.4", features = ["serde"] }
directories = "5"
regex = "1"
opener = "0.7"           # For opening files/folders
thiserror = "1"          # For error handling
tracing = "0.1"          # For logging
```

### package.json
```json
{
  "dependencies": {
    "@tauri-apps/api": "^2.0.0"
  }
}
```

---

## File Checklist

When complete, you should have:

**Backend (Rust):**
- [ ] `src-tauri/src/paths.rs`
- [ ] `src-tauri/src/state.rs`
- [ ] `src-tauri/src/error.rs`
- [ ] `src-tauri/src/services/mod.rs`
- [ ] `src-tauri/src/services/model_registry.rs`
- [ ] `src-tauri/src/services/templates.rs`
- [ ] `src-tauri/src/services/inference_engine.rs`
- [ ] `src-tauri/src/services/mock_inference.rs`
- [ ] `src-tauri/src/commands/mod.rs`
- [ ] `src-tauri/src/commands/generation.rs`
- [ ] `src-tauri/src/commands/models.rs`

**Frontend (TypeScript/React):**
- [ ] `src/types/generation.ts`
- [ ] `src/hooks/useGeneration.ts`
- [ ] `src/components/TestGeneration/TestGenerationPanel.tsx`
- [ ] `src/components/TestGeneration/ProgressDisplay.tsx`
- [ ] `src/components/TestGeneration/ResultDisplay.tsx`

**Config Files:**
- [ ] `config/templates/sdxl-turbo.json`
- [ ] `config/templates/sd-1.5.json`
- [ ] `config/templates/flux-schnell.json`

---

## Testing Checklist

- [ ] App starts without errors
- [ ] Mock generation completes successfully
- [ ] Progress events display correctly
- [ ] Generated image displays in preview
- [ ] "Open Image" opens file in default viewer
- [ ] "Open Folder" opens outputs directory
- [ ] Abort cancels generation
- [ ] Error state displays correctly

---

## Notes for Claude Code

1. **Start with mock inference** — Get the full flow working with mocks before integrating real sd.cpp
2. **Test incrementally** — Verify each phase works before moving to next
3. **Handle async carefully** — Use proper Tauri state management with `Arc<Mutex<>>`
4. **Emit events for progress** — Use `window.emit()` for real-time updates
5. **Error messages should be user-friendly** — Translate technical errors to actionable messages
6. **File paths must be cross-platform** — Use `PathBuf` and avoid hardcoded separators

---

## Quick Start Commands

```bash
# Install dependencies
cd src-tauri && cargo build

# Run in development
npm run tauri dev

# Run with mock inference (no GPU needed)
cd src-tauri && cargo build --features mock-inference
npm run tauri dev
```
