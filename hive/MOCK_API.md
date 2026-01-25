# Mock API Documentation

This document describes the mock response behavior in `src/lib/tauri.ts` for browser-based development without the full Tauri build.

## Overview

The mock system provides simulated Tauri command responses when running the app in browser mode (e.g., `npm run dev` without Tauri). This enables frontend development and UI testing without the native backend.

### How Mock Mode Works

```typescript
// Check if running in Tauri or browser
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
```

- **Tauri Mode**: When `__TAURI_INTERNALS__` exists in window, real Tauri commands are invoked
- **Browser/Mock Mode**: When running in browser (`npm run dev`), mock responses are returned

### When to Use Each Mode

| Mode | Command | Use Case |
|------|---------|----------|
| Browser (Mock) | `npm run dev` | UI development, styling, component testing |
| Tauri (Real) | `npm run tauri dev` | Full integration testing, actual GPU/model operations |

---

## Mocked Commands Reference

### Model Commands

#### `check_models_exist`

Checks if multiple models are installed on disk.

| Parameter | Type | Description |
|-----------|------|-------------|
| `models` | `[string, string][]` | Array of `[modelId, filename]` tuples |

**Mock Behavior**: Returns all models as `exists: false`

**Example**:
```typescript
const result = await invoke('check_models_exist', {
  models: [['sdxl-turbo', 'model.safetensors'], ['flux-dev', 'flux.safetensors']]
});
// Returns: [{ id: 'sdxl-turbo', filename: '...', exists: false, ... }, ...]
```

---

#### `check_model_exists`

Checks if a single model exists.

| Parameter | Type | Description |
|-----------|------|-------------|
| `modelId` | `string` | The model identifier |
| `filename` | `string` | Expected filename |

**Mock Behavior**: Always returns `exists: false`

**Example**:
```typescript
const result = await invoke('check_model_exists', {
  modelId: 'sdxl-turbo',
  filename: 'model.safetensors'
});
// Returns: { id: 'sdxl-turbo', exists: false, path: 'C:\\mock\\models\\...', ... }
```

---

#### `download_model`

Initiates a model download.

| Parameter | Type | Description |
|-----------|------|-------------|
| `modelId` | `string` | The model to download |
| `expectedSize` | `number` | Expected file size in bytes |

**Mock Behavior**: Simulates download progress via `model-download-progress` CustomEvents

**Progress Stages**:
1. `downloading` - Progress updates every 500ms
2. `verifying` - After download completes
3. `complete` - Final state

**Example - Listening to Progress**:
```typescript
window.addEventListener('model-download-progress', (e) => {
  const { model_id, progress_percent, status, speed_bps } = e.detail;
  console.log(`${model_id}: ${progress_percent}% (${status})`);
});

await invoke('download_model', {
  modelId: 'sdxl-turbo',
  expectedSize: 5_000_000_000
});
```

**Event Payload**:
```typescript
{
  model_id: string;
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  progress_percent: number;
  status: 'downloading' | 'verifying' | 'complete';
}
```

---

#### `cancel_model_download`

Cancels an in-progress download.

| Parameter | Type | Description |
|-----------|------|-------------|
| `modelId` | `string` | Model to cancel |

**Mock Behavior**: Logs cancellation, returns `undefined`

---

#### `remove_model`

Removes an installed model.

| Parameter | Type | Description |
|-----------|------|-------------|
| `modelId` | `string` | Model to remove |

**Mock Behavior**: Logs removal, returns `undefined`

---

#### `verify_model_checksum`

Verifies model file integrity.

| Parameter | Type | Description |
|-----------|------|-------------|
| `modelId` | `string` | Model identifier |
| `filename` | `string` | Model filename |
| `expectedSha256` | `string` | Expected SHA256 hash |

**Mock Behavior**: Always returns `is_valid: true`

**Response**:
```typescript
{
  model_id: string;
  filename: string;
  is_valid: true; // Always true in mock
  expected_sha256: string;
  actual_sha256: string;
  error: null;
}
```

---

#### `get_model_hash`

Gets the SHA256 hash of a model file.

| Parameter | Type | Description |
|-----------|------|-------------|
| `modelId` | `string` | Model identifier |

**Mock Behavior**: Returns static mock hash `'mock_sha256_hash_0123456789abcdef'`

---

#### `get_installed_models`

Lists all installed models.

**Mock Behavior**: Returns empty array `[]`

---

### GPU Commands

#### `fetch_gpu_stats`

Gets current GPU statistics.

**Mock Behavior**: Returns randomized realistic GPU stats

**Response**:
```typescript
{
  temperature: 58-72;           // Random 58 + (0-14)
  utilization_gpu: 35-74;       // Random 35 + (0-39)
  utilization_memory: 30-59;    // Random 30 + (0-29)
  memory_used_mb: 3000-4999;    // Random 3000 + (0-1999)
  memory_total_mb: 8192;        // Fixed
  power_draw_watts: 100-179;    // Random 100 + (0-79)
  power_limit_watts: 220;       // Fixed
  fan_speed: 45-69;             // Random 45 + (0-24)
  clock_core_mhz: 1600-1999;    // Random 1600 + (0-399)
  clock_memory_mhz: 7000-7499;  // Random 7000 + (0-499)
}
```

**Use Case**: Perfect for testing GPU monitoring dashboards and gauges

---

### Engine Commands

#### `check_sd_binary_installed`

Checks if the SD inference binary is installed.

**Mock Behavior**: Returns `false`

---

#### `get_sd_binary_path`

Gets the path to the SD binary.

**Mock Behavior**: Returns `'Run in desktop mode (npm run tauri dev) to use this feature'`

---

#### `run_test_generation`

Runs a test image generation.

**Mock Behavior**: **THROWS ERROR** - This command requires real Tauri mode

```typescript
// This will throw:
throw new Error('Test generation requires running in desktop mode. Use: npm run tauri dev');
```

---

#### `check_engine_installed`

Checks if the inference engine is installed.

**Mock Behavior**: Returns not installed status

**Response**:
```typescript
{
  installed: false;
  version: null;
  backend: null;
  binary_path: null;
  bin_dir: 'C:\\mock\\GPUHive\\bin';
}
```

---

#### `get_engine_download_info`

Gets available engine download options.

**Mock Behavior**: Returns realistic engine info with all backends

**Response**:
```typescript
{
  version: 'master-406-d939f6e';
  backends: [
    { id: 'cuda', name: 'CUDA', description: '...', supported_gpus: '...' },
    { id: 'rocm', name: 'ROCm', description: '...', supported_gpus: '...' },
    { id: 'vulkan', name: 'Vulkan', description: '...', supported_gpus: '...' }
  ];
  recommended_backend: 'cuda';
  estimated_size: 300_000_000; // 300MB
}
```

---

#### `download_engine`

Downloads and installs the inference engine.

| Parameter | Type | Description |
|-----------|------|-------------|
| `backend` | `string` | Backend type ('cuda', 'rocm', 'vulkan') |

**Mock Behavior**: Simulates download via `engine-download-progress` CustomEvents

**Progress Stages**:
1. `downloading` - Progress updates every 300ms
2. `extracting` - At ~95% progress
3. `complete` - Final state

**Example - Listening to Progress**:
```typescript
window.addEventListener('engine-download-progress', (e) => {
  const { progress_percent, stage, message } = e.detail;
  console.log(`${stage}: ${message} (${progress_percent}%)`);
});

await invoke('download_engine', { backend: 'cuda' });
```

**Event Payload**:
```typescript
{
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  progress_percent: number;
  stage: 'downloading' | 'extracting' | 'complete';
  message: string;
}
```

---

#### `remove_engine`

Removes the installed engine.

**Mock Behavior**: Logs removal, returns `undefined`

---

### Debug Commands

#### `get_command_history`

Gets the history of executed commands.

**Mock Behavior**: Returns 20 randomly generated command history entries

**Response**:
```typescript
Array<{
  requestId: string;
  commandName: string;  // Random from: get_config, detect_gpus, fetch_gpu_stats, etc.
  arguments: string | null;
  startedAt: number;    // Timestamp
  durationMs: number;   // 5-105ms
  success: boolean;     // 90% true
  error: string | null; // 10% 'Network timeout'
  level: 'info' | 'error';
}>
```

---

#### `get_command_stats`

Gets aggregated command statistics.

**Mock Behavior**: Returns mock statistics

**Response**:
```typescript
{
  totalCommands: 42;
  errorCount: 3;
  avgDurationMs: 45;
  slowestCommands: [...]; // First 5 from mock history
  topCommands: [
    ['get_config', 15],
    ['fetch_gpu_stats', 12],
    ['get_worker_state', 8],
    ['check_model_exists', 5],
    ['detect_gpus', 2]
  ];
}
```

---

#### `clear_command_history`

Clears the command history.

**Mock Behavior**: Logs clearing, returns `undefined`

---

#### `get_log_level`

Gets the current log level.

**Mock Behavior**: Returns `'info'`

---

#### `is_json_logging_enabled`

Checks if JSON logging is enabled.

**Mock Behavior**: Returns `false`

---

### Unknown Commands

Any command not explicitly mocked will:
1. Log a warning: `[Mock] Unknown command: <cmd>`
2. Return `undefined`

---

## Testing Different Scenarios

### Testing the Onboarding Flow

```typescript
// In browser mode, onboarding will show:
// 1. GPU detection - No real GPUs, mock data
// 2. Engine setup - Shows not installed, can test download UI
// 3. Model selection - All models show as not installed
```

### Testing Download Progress UI

```typescript
// Model download simulation
await invoke('download_model', {
  modelId: 'test-model',
  expectedSize: 2_000_000_000 // 2GB - longer simulation
});

// Engine download simulation
await invoke('download_engine', { backend: 'cuda' });
```

### Testing GPU Dashboard

The `fetch_gpu_stats` command returns different random values each call, making it perfect for testing:
- Live-updating gauges
- Temperature graphs
- Memory usage displays

```typescript
// Poll for GPU stats (returns different values each time)
setInterval(async () => {
  const stats = await invoke('fetch_gpu_stats');
  updateDashboard(stats);
}, 1000);
```

### Testing Error States

```typescript
// run_test_generation always throws in mock mode
try {
  await invoke('run_test_generation', {...});
} catch (error) {
  // Test error handling UI
  showError(error.message);
}

// Unknown commands return undefined (not errors)
const result = await invoke('unknown_command');
// result === undefined
```

---

## Event Listeners in Mock Mode

The mock system dispatches CustomEvents on `window` for progress tracking:

### Model Download Events

```typescript
window.addEventListener('model-download-progress', (event) => {
  const detail = event.detail;
  // { model_id, downloaded_bytes, total_bytes, speed_bps, progress_percent, status }
});
```

### Engine Download Events

```typescript
window.addEventListener('engine-download-progress', (event) => {
  const detail = event.detail;
  // { downloaded_bytes, total_bytes, speed_bps, progress_percent, stage, message }
});
```

### Note on `listen()` Function

The `listen()` wrapper returns a no-op unlisten function in mock mode. Tauri events (via `@tauri-apps/api/event`) won't fire - use the CustomEvents above instead.

---

## Limitations of Mock Mode

| Feature | Mock Support | Notes |
|---------|--------------|-------|
| GPU Stats | Randomized data | Good for UI testing |
| Model Downloads | Simulated progress | No actual files downloaded |
| Engine Downloads | Simulated progress | No actual installation |
| Image Generation | Not supported | Throws error - use `npm run tauri dev` |
| File System Operations | Mock paths only | No real file I/O |
| Real GPU Detection | Not supported | Mock data only |

---

## Development Workflow

1. **UI Development** (`npm run dev`)
   - Work on components, styling, layouts
   - Test progress bars and animations
   - Mock data is sufficient

2. **Integration Testing** (`npm run tauri dev`)
   - Test actual GPU detection
   - Test real downloads
   - Test image generation

3. **Quick Iteration**
   - Use browser mode for fast refresh
   - Switch to Tauri mode to verify real behavior
