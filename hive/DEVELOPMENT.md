# Development Guide

This guide covers development workflows, patterns, and best practices for the Hive application. It complements CLAUDE.md (which focuses on tooling) with development workflow guidance.

## Table of Contents

1. [Development Commands](#development-commands)
2. [Adding a Tauri Command](#adding-a-tauri-command)
3. [Creating a Zustand Store](#creating-a-zustand-store)
4. [Adding UI Components with Storybook](#adding-ui-components-with-storybook)
5. [Error Handling Patterns](#error-handling-patterns)
6. [Type Guards and Utilities](#type-guards-and-utilities)

---

## Development Commands

### When to Use `npm run dev` vs `npm run tauri dev`

| Command | Use When | What It Does |
|---------|----------|--------------|
| `npm run dev` | Developing frontend-only features (UI, styling, mock data) | Starts Vite dev server on `localhost:5173`. Hot reload for React. No Rust backend. |
| `npm run tauri dev` | Testing Tauri commands, native features, or full app integration | Builds Rust backend + starts Vite + launches native window. Full IPC communication. |
| `npm run storybook` | Developing/testing isolated UI components | Starts Storybook on `localhost:6006`. Best for component design. |

**Practical guidance:**

```bash
# Frontend-only work (faster iteration)
npm run dev

# Testing Tauri integration
npm run tauri dev

# Building UI components in isolation
npm run storybook
```

**Tips:**
- Use `npm run dev` for 90% of frontend work - it's faster
- Only use `npm run tauri dev` when you need to test Tauri commands
- The frontend includes mock responses for all Tauri commands (see `src/lib/tauri.ts`)

---

## Adding a Tauri Command

This section walks through creating a new Tauri command end-to-end.

### Step 1: Define Response Types (Rust)

Create types in `src-tauri/src/commands/` or `src-tauri/src/models/`:

```rust
// src-tauri/src/commands/my_feature.rs
use serde::{Deserialize, Serialize};
use specta::Type;

/// Status enum for the operation
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "snake_case")]
pub enum MyOperationStatus {
    Success,
    Pending,
    Error,
}

/// Response type for the command
#[derive(Debug, Clone, Serialize, Type)]
pub struct MyFeatureResponse {
    pub status: MyOperationStatus,
    pub data: Option<String>,
    pub error_message: Option<String>,
    pub timestamp: u64,
}
```

### Step 2: Implement the Command (Rust)

```rust
// src-tauri/src/commands/my_feature.rs
use tauri::State;
use tracing::{info, warn, instrument};

use crate::state::app_state::AppState;

/// Fetches data for my feature with retry logic
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_my_feature_data(
    param: String,
    state: State<'_, AppState>,
) -> Result<MyFeatureResponse, String> {
    info!("Fetching my feature data for: {}", param);

    // Get current timestamp
    let now_millis = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;

    // Access shared state
    let config = state.config.read().await;

    // Perform operation with error handling
    match do_something(&param).await {
        Ok(data) => {
            info!("Successfully fetched data");
            Ok(MyFeatureResponse {
                status: MyOperationStatus::Success,
                data: Some(data),
                error_message: None,
                timestamp: now_millis,
            })
        }
        Err(e) => {
            warn!("Failed to fetch data: {}", e);
            Ok(MyFeatureResponse {
                status: MyOperationStatus::Error,
                data: None,
                error_message: Some(e),
                timestamp: now_millis,
            })
        }
    }
}

async fn do_something(param: &str) -> Result<String, String> {
    // Implementation here
    Ok(format!("Result for {}", param))
}
```

### Step 3: Export the Command

Add to `src-tauri/src/commands/mod.rs`:

```rust
pub mod my_feature;
pub use my_feature::*;
```

### Step 4: Register the Command

In `src-tauri/src/lib.rs`, add to the invoke handler:

```rust
.invoke_handler(tauri::generate_handler![
    // ... existing commands
    commands::get_my_feature_data,
])
```

### Step 5: Define TypeScript Types

Create corresponding types in `src/types/`:

```typescript
// src/types/my-feature.ts
export type MyOperationStatus = 'success' | 'pending' | 'error';

export interface MyFeatureResponse {
  status: MyOperationStatus;
  data: string | null;
  errorMessage: string | null;
  timestamp: number;
}
```

### Step 6: Add Mock Response (Frontend)

In `src/lib/tauri.ts`, add a mock handler:

```typescript
function getMockResponseInternal(cmd: string, args?: Record<string, unknown>): unknown {
  switch (cmd) {
    // ... existing cases

    case 'get_my_feature_data':
      return {
        status: 'success',
        data: `Mock data for ${args?.param}`,
        errorMessage: null,
        timestamp: Date.now(),
      };

    default:
      return null;
  }
}
```

### Step 7: Create API Function

```typescript
// src/lib/tauri.ts (or a dedicated API file)
import type { MyFeatureResponse } from '@/types/my-feature';

export async function getMyFeatureData(param: string): Promise<MyFeatureResponse> {
  return invoke<MyFeatureResponse>('get_my_feature_data', { param });
}
```

### Step 8: Use in React Component

```typescript
import { useEffect, useState } from 'react';
import { getMyFeatureData } from '@/lib/tauri';
import type { MyFeatureResponse } from '@/types/my-feature';

export function MyFeatureComponent() {
  const [data, setData] = useState<MyFeatureResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);
      try {
        const result = await getMyFeatureData('my-param');
        setData(result);
      } catch (err) {
        console.error('Failed to fetch:', err);
      } finally {
        setIsLoading(false);
      }
    }
    fetchData();
  }, []);

  if (isLoading) return <div>Loading...</div>;
  if (!data) return null;

  return (
    <div>
      <p>Status: {data.status}</p>
      <p>Data: {data.data}</p>
    </div>
  );
}
```

---

## Creating a Zustand Store

### Basic Store (No Persistence)

```typescript
// src/stores/my-feature-store.ts
import { create } from 'zustand';
import { isDefined } from '@/lib/type-guards';

// ============================================================================
// Types
// ============================================================================

interface MyFeatureState {
  items: string[];
  selectedItem: string | null;
  isLoading: boolean;
  error: string | null;

  // Actions
  setItems: (items: string[]) => void;
  selectItem: (item: string | null) => void;
  setLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  clearError: () => void;
}

// ============================================================================
// Type-Safe Selectors (define BEFORE the store)
// ============================================================================

/**
 * Check if an item is currently selected.
 */
export function hasSelectedItem(state: MyFeatureState): boolean {
  return isDefined(state.selectedItem);
}

/**
 * Get the number of items.
 */
export function getItemCount(state: MyFeatureState): number {
  return state.items.length;
}

/**
 * Check if the store has any items.
 */
export function hasItems(state: MyFeatureState): boolean {
  return state.items.length > 0;
}

// ============================================================================
// Store
// ============================================================================

export const useMyFeatureStore = create<MyFeatureState>((set) => ({
  items: [],
  selectedItem: null,
  isLoading: false,
  error: null,

  setItems: (items) => set({ items, error: null }),

  selectItem: (item) => set({ selectedItem: item, error: null }),

  setLoading: (isLoading) => set({ isLoading }),

  setError: (error) => set({ error, isLoading: false }),

  clearError: () => set({ error: null }),
}));
```

### Store with Persistence

```typescript
// src/stores/settings-feature-store.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsFeatureState {
  theme: 'light' | 'dark' | 'system';
  language: string;
  notifications: boolean;

  // Actions
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
  setLanguage: (language: string) => void;
  toggleNotifications: () => void;
}

export const useSettingsFeatureStore = create<SettingsFeatureState>()(
  persist(
    (set, get) => ({
      theme: 'system',
      language: 'en',
      notifications: true,

      setTheme: (theme) => set({ theme }),

      setLanguage: (language) => set({ language }),

      toggleNotifications: () => set({ notifications: !get().notifications }),
    }),
    {
      name: 'hive-settings-feature', // localStorage key
      partialize: (state) => ({
        // Only persist these fields
        theme: state.theme,
        language: state.language,
        notifications: state.notifications,
      }),
    }
  )
);
```

### Complex Store with Computed Values

```typescript
// src/stores/worker-feature-store.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { isDefined } from '@/lib/type-guards';

// ============================================================================
// Types
// ============================================================================

type WorkerStatus = 'idle' | 'working' | 'paused' | 'error';

interface JobProgress {
  jobId: string;
  step: number;
  totalSteps: number;
}

interface WorkerFeatureState {
  status: WorkerStatus;
  currentJob: JobProgress | null;
  isPaused: boolean;
  completedJobsCount: number;

  // Actions
  setStatus: (status: WorkerStatus) => void;
  setCurrentJob: (job: JobProgress | null) => void;
  updateJobProgress: (step: number, totalSteps: number) => void;
  pause: () => void;
  resume: () => void;
  incrementCompletedJobs: () => void;
}

// ============================================================================
// Pure Helper Functions (testable, outside store)
// ============================================================================

/**
 * Calculate job progress as percentage.
 */
export function calculateJobProgress(job: JobProgress | null): number {
  if (!isDefined(job) || job.totalSteps === 0) return 0;
  return Math.round((job.step / job.totalSteps) * 100);
}

/**
 * Determine the display status text.
 */
export function getStatusDisplayText(status: WorkerStatus, job: JobProgress | null): string {
  switch (status) {
    case 'working':
      return isDefined(job) ? `Processing job ${job.jobId}` : 'Working...';
    case 'paused':
      return 'Paused';
    case 'error':
      return 'Error occurred';
    default:
      return 'Ready';
  }
}

// ============================================================================
// Type-Safe Selectors
// ============================================================================

export function hasActiveJob(state: WorkerFeatureState): boolean {
  return isDefined(state.currentJob);
}

export function getJobProgressPercent(state: WorkerFeatureState): number {
  return calculateJobProgress(state.currentJob);
}

export function isWorkerPaused(state: WorkerFeatureState): boolean {
  return state.isPaused || state.status === 'paused';
}

// ============================================================================
// Store
// ============================================================================

export const useWorkerFeatureStore = create<WorkerFeatureState>()(
  persist(
    (set, get) => ({
      status: 'idle',
      currentJob: null,
      isPaused: false,
      completedJobsCount: 0,

      setStatus: (status) => set({ status }),

      setCurrentJob: (job) =>
        set({
          currentJob: job,
          status: job ? 'working' : get().isPaused ? 'paused' : 'idle',
        }),

      updateJobProgress: (step, totalSteps) => {
        const job = get().currentJob;
        if (job) {
          set({
            currentJob: { ...job, step, totalSteps },
          });
        }
      },

      pause: () =>
        set({
          isPaused: true,
          status: 'paused',
        }),

      resume: () =>
        set({
          isPaused: false,
          status: get().currentJob ? 'working' : 'idle',
        }),

      incrementCompletedJobs: () =>
        set((state) => ({
          completedJobsCount: state.completedJobsCount + 1,
        })),
    }),
    {
      name: 'hive-worker-feature',
      partialize: (state) => ({
        isPaused: state.isPaused,
        completedJobsCount: state.completedJobsCount,
      }),
    }
  )
);
```

### Using Stores in Components

```typescript
import { useWorkerFeatureStore, hasActiveJob, getJobProgressPercent } from '@/stores/worker-feature-store';

export function WorkerStatusDisplay() {
  // Access state and actions
  const status = useWorkerFeatureStore((state) => state.status);
  const currentJob = useWorkerFeatureStore((state) => state.currentJob);
  const pause = useWorkerFeatureStore((state) => state.pause);
  const resume = useWorkerFeatureStore((state) => state.resume);

  // Use selectors for derived state
  const state = useWorkerFeatureStore.getState();
  const hasJob = hasActiveJob(state);
  const progress = getJobProgressPercent(state);

  return (
    <div>
      <p>Status: {status}</p>
      {hasJob && <p>Progress: {progress}%</p>}
      <button onClick={status === 'paused' ? resume : pause}>
        {status === 'paused' ? 'Resume' : 'Pause'}
      </button>
    </div>
  );
}
```

---

## Adding UI Components with Storybook

### Step 1: Create the Component

```typescript
// src/components/ui/StatusBadge.tsx
import { forwardRef } from 'react';
import { cn } from '@/lib/cn';

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'success' | 'warning' | 'error' | 'info';
  size?: 'sm' | 'md' | 'lg';
  'data-testid'?: string;
}

export const StatusBadge = forwardRef<HTMLSpanElement, StatusBadgeProps>(
  ({ className, variant = 'info', size = 'md', children, ...props }, ref) => {
    const baseStyles = cn(
      'inline-flex items-center justify-center font-medium rounded-full',
      'transition-colors duration-150'
    );

    const variants = {
      success: 'bg-green-500/20 text-green-400 border border-green-500/30',
      warning: 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30',
      error: 'bg-red-500/20 text-red-400 border border-red-500/30',
      info: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
    };

    const sizes = {
      sm: 'px-2 py-0.5 text-xs',
      md: 'px-3 py-1 text-sm',
      lg: 'px-4 py-1.5 text-base',
    };

    return (
      <span
        ref={ref}
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        data-testid={props['data-testid'] || 'status-badge'}
        {...props}
      >
        {children}
      </span>
    );
  }
);

StatusBadge.displayName = 'StatusBadge';
```

### Step 2: Create Storybook Story

```typescript
// src/components/ui/StatusBadge.stories.tsx
import type { Meta, StoryObj } from '@storybook/react';
import { StatusBadge } from './StatusBadge';

const meta: Meta<typeof StatusBadge> = {
  title: 'UI/StatusBadge',
  component: StatusBadge,
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['success', 'warning', 'error', 'info'],
      description: 'Visual style of the badge',
    },
    size: {
      control: 'select',
      options: ['sm', 'md', 'lg'],
      description: 'Size of the badge',
    },
    children: {
      control: 'text',
      description: 'Badge content',
    },
  },
  args: {
    children: 'Status',
  },
};

export default meta;
type Story = StoryObj<typeof StatusBadge>;

// Individual variants
export const Success: Story = {
  args: {
    variant: 'success',
    children: 'Online',
  },
};

export const Warning: Story = {
  args: {
    variant: 'warning',
    children: 'Pending',
  },
};

export const Error: Story = {
  args: {
    variant: 'error',
    children: 'Offline',
  },
};

export const Info: Story = {
  args: {
    variant: 'info',
    children: 'Processing',
  },
};

// All variants showcase
export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-col gap-4 p-4 bg-hive-darker rounded-lg">
      <div className="flex gap-3 items-center">
        <StatusBadge variant="success">Online</StatusBadge>
        <StatusBadge variant="warning">Pending</StatusBadge>
        <StatusBadge variant="error">Offline</StatusBadge>
        <StatusBadge variant="info">Processing</StatusBadge>
      </div>
      <div className="flex gap-3 items-center">
        <StatusBadge variant="success" size="sm">Small</StatusBadge>
        <StatusBadge variant="success" size="md">Medium</StatusBadge>
        <StatusBadge variant="success" size="lg">Large</StatusBadge>
      </div>
    </div>
  ),
};

// With different content types
export const WithNumbers: Story = {
  render: () => (
    <div className="flex gap-3 items-center">
      <StatusBadge variant="success">5 Active</StatusBadge>
      <StatusBadge variant="warning">3 Pending</StatusBadge>
      <StatusBadge variant="error">2 Failed</StatusBadge>
    </div>
  ),
};
```

### Step 3: Export from Index

```typescript
// src/components/ui/index.ts
export { StatusBadge } from './StatusBadge';
export type { StatusBadgeProps } from './StatusBadge';
```

### Step 4: Run Storybook

```bash
npm run storybook
# Opens http://localhost:6006
```

### Component Best Practices

1. **Always use `forwardRef`** for components that might need ref access
2. **Use `cn()` utility** for className composition (Tailwind merge)
3. **Add `data-testid`** for automated testing
4. **Follow variant/size pattern** for consistent API
5. **Export type interfaces** for consumer type safety

---

## Error Handling Patterns

### Rust: Command Response Pattern

Commands should return `Result<T, String>` where errors are user-friendly messages:

```rust
#[tauri::command]
pub async fn my_command(param: String) -> Result<MyResponse, String> {
    // Validate input
    if param.is_empty() {
        return Err("Parameter cannot be empty".to_string());
    }

    // Attempt operation
    match do_operation(&param).await {
        Ok(result) => Ok(MyResponse { data: result }),
        Err(e) => {
            warn!("Operation failed: {}", e);
            Err(format!("Failed to process: {}", e))
        }
    }
}
```

### Rust: Error Status in Response

For operations that can partially succeed, include status in the response:

```rust
#[derive(Debug, Clone, Serialize, Type)]
pub struct OperationResponse {
    pub status: OperationStatus,
    pub data: Option<Data>,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "snake_case")]
pub enum OperationStatus {
    Success,
    PartialSuccess,
    Error,
    Stale, // Cached data returned due to network error
}
```

### Rust: Retry with Exponential Backoff

```rust
const MAX_RETRIES: u32 = 3;
const INITIAL_BACKOFF_MS: u64 = 500;
const MAX_BACKOFF_MS: u64 = 4000;

async fn fetch_with_retry<T, F, Fut>(operation: F) -> Result<T, String>
where
    F: Fn() -> Fut,
    Fut: std::future::Future<Output = Result<T, String>>,
{
    let mut last_error = String::new();
    let mut backoff_ms = INITIAL_BACKOFF_MS;

    for attempt in 0..MAX_RETRIES {
        if attempt > 0 {
            info!("Retry attempt {} after {}ms backoff", attempt, backoff_ms);
            tokio::time::sleep(Duration::from_millis(backoff_ms)).await;
            backoff_ms = (backoff_ms * 2).min(MAX_BACKOFF_MS);
        }

        match operation().await {
            Ok(result) => return Ok(result),
            Err(e) => {
                warn!("Attempt {} failed: {}", attempt + 1, e);
                last_error = e;
            }
        }
    }

    Err(last_error)
}
```

### TypeScript: Handling Command Responses

```typescript
import { tauriLogger } from '@/lib/logger';
import { isDefined } from '@/lib/type-guards';

interface CommandResult<T> {
  data: T | null;
  error: string | null;
}

export async function safeInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<CommandResult<T>> {
  try {
    const result = await invoke<T>(cmd, args);
    return { data: result, error: null };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    tauriLogger.error(`Command ${cmd} failed:`, errorMessage);
    return { data: null, error: errorMessage };
  }
}

// Usage
async function fetchData() {
  const { data, error } = await safeInvoke<MyResponse>('get_my_data', { id: '123' });

  if (error) {
    // Handle error
    showErrorToast(error);
    return;
  }

  if (isDefined(data)) {
    // Use data
    setData(data);
  }
}
```

### TypeScript: Store Error Handling

```typescript
// In a Zustand store
interface MyState {
  data: Data | null;
  isLoading: boolean;
  error: string | null;

  fetchData: () => Promise<void>;
}

export const useMyStore = create<MyState>((set) => ({
  data: null,
  isLoading: false,
  error: null,

  fetchData: async () => {
    set({ isLoading: true, error: null });

    try {
      const result = await invoke<Data>('get_data');
      set({ data: result, isLoading: false });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      set({ error: errorMessage, isLoading: false });
    }
  },
}));
```

---

## Type Guards and Utilities

### Basic Type Guards

Use type guards from `src/lib/type-guards.ts`:

```typescript
import { isDefined, isNonEmptyString, isPositiveNumber } from '@/lib/type-guards';

// Check if value is not null/undefined
if (isDefined(data)) {
  // TypeScript knows data is not null here
  console.log(data.property);
}

// Validate string input
if (!isNonEmptyString(userId)) {
  throw new Error('User ID is required');
}

// Validate numeric values
if (!isPositiveNumber(amount)) {
  throw new Error('Amount must be positive');
}
```

### Domain-Specific Type Guards

```typescript
// Example from the codebase
import { isValidGpuDevice, isValidGpuStats } from '@/lib/type-guards';

async function handleGpuData(response: unknown) {
  if (!isValidGpuDevice(response)) {
    throw new Error('Invalid GPU device data');
  }
  // TypeScript now knows response is GpuDevice
  return response;
}
```

### Safe Accessors

```typescript
import { withDefault, safeGet } from '@/lib/type-guards';

// Provide fallback for nullable values
const displayName = withDefault(user?.name, 'Anonymous');

// Safely access nested properties
const email = safeGet(user, 'email');
```

### Assertions for Critical Paths

```typescript
import { assertDefined, assert } from '@/lib/type-guards';

function processJob(job: Job | null) {
  // Throws if job is null - use in critical paths
  assertDefined(job, 'Job must be defined to process');

  // Now TypeScript knows job is not null
  assert(job.step >= 0, 'Job step cannot be negative');
}
```

### Using the Logger

```typescript
import { createLogger, storeLogger, tauriLogger } from '@/lib/logger';

// Create a module-specific logger
const log = createLogger('MyComponent');

log.debug('Detailed debugging info');
log.info('General information');
log.warn('Warning message');
log.error('Error occurred', error);

// Use pre-configured loggers
storeLogger.info('Store updated');
tauriLogger.warn('Tauri command slow');
```

---

## Quick Reference

### File Locations

| What | Location |
|------|----------|
| Tauri commands | `src-tauri/src/commands/*.rs` |
| Rust models | `src-tauri/src/models/*.rs` |
| TypeScript types | `src/types/*.ts` |
| Zustand stores | `src/stores/*.ts` |
| UI components | `src/components/ui/*.tsx` |
| Storybook stories | `src/components/ui/*.stories.tsx` |
| Utilities | `src/lib/*.ts` |
| Type guards | `src/lib/type-guards.ts` |

### Import Aliases

```typescript
// Always use path aliases instead of relative imports
import { Button } from '@/components/ui/Button';
import { useWorkerStore } from '@/stores/worker-store';
import { createLogger } from '@/lib/logger';
import type { GpuDevice } from '@/types/gpu';
```

### Testing Commands

```bash
# Run linting
npm run lint

# Fix linting issues
npm run lint:fix

# Format code
npm run format

# Check formatting
npm run format:check

# Build TypeScript
npm run build

# Build Rust
cd src-tauri && cargo build
```
