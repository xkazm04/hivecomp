import { useState, useCallback, useRef, useEffect } from 'react';
import { invoke, listen, isTauri } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';
import type { ModelInfo } from '@/lib/model-catalog';

const logger = createLogger('useTestQueue');

export type TestResolution = '512x512' | '768x768' | '1024x1024';
export type TestComplexity = 'simple' | 'medium' | 'complex';

export interface TestConfig {
  modelId: string;
  modelFilename: string;
  modelType: string;
  modelName: string;
  resolution: TestResolution;
  steps: number;
  complexity: TestComplexity;
  prompt: string;
  batchId: string | null;
}

export interface TestResult {
  id: string;
  config: TestConfig;
  status: 'pending' | 'running' | 'completed' | 'failed';
  imageBase64?: string;
  imagePath?: string;
  generationTimeMs?: number;
  error?: string;
  startedAt?: number;
  completedAt?: number;
}

export interface GenerationProgress {
  model_id: string;
  stage: 'loading' | 'generating' | 'decoding' | 'complete' | 'error';
  current_step: number;
  total_steps: number;
  message: string;
}

export const COMPLEXITY_PROMPTS: Record<TestComplexity, string> = {
  simple: 'a beautiful sunset over mountains',
  medium:
    'a cozy cabin in a snowy forest at dusk, warm light glowing from windows, smoke rising from chimney, photorealistic',
  complex:
    'a masterpiece digital painting of an ancient library filled with floating magical books, ethereal blue light streaming through stained glass windows, intricate details on wooden shelves, dust particles in light beams, fantasy art style, highly detailed, 8k resolution',
};

function parseResolution(resolution: TestResolution): { width: number; height: number } {
  const [w, h] = resolution.split('x').map(Number);
  return { width: w, height: h };
}

function generateTestId(): string {
  return `test_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

export function useTestQueue() {
  const [queue, setQueue] = useState<TestResult[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [currentProgress, setCurrentProgress] = useState<GenerationProgress | null>(null);
  const isProcessingRef = useRef(false);
  const currentTestIdRef = useRef<string | null>(null);

  // Listen for generation progress events
  useEffect(() => {
    const handleProgress = (progress: GenerationProgress) => {
      if (currentTestIdRef.current) {
        setCurrentProgress(progress);
      }
    };

    const unlistenPromise = listen<GenerationProgress>('generation-progress', (e) =>
      handleProgress(e.payload)
    );
    const handleMock = (e: Event) => handleProgress((e as CustomEvent<GenerationProgress>).detail);
    if (!isTauri()) window.addEventListener('generation-progress', handleMock);

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
      if (!isTauri()) window.removeEventListener('generation-progress', handleMock);
    };
  }, []);

  // Process queue when items are added or current test completes
  const processQueue = useCallback(async () => {
    if (isProcessingRef.current) return;

    const pendingTest = queue.find((t) => t.status === 'pending');
    if (!pendingTest) {
      setIsRunning(false);
      return;
    }

    isProcessingRef.current = true;
    setIsRunning(true);
    currentTestIdRef.current = pendingTest.id;

    // Mark test as running
    setQueue((prev) =>
      prev.map((t) =>
        t.id === pendingTest.id ? { ...t, status: 'running' as const, startedAt: Date.now() } : t
      )
    );

    try {
      const { width, height } = parseResolution(pendingTest.config.resolution);
      const prompt = pendingTest.config.prompt;

      logger.log('Starting test:', {
        id: pendingTest.id,
        model: pendingTest.config.modelId,
        resolution: pendingTest.config.resolution,
        steps: pendingTest.config.steps,
      });

      const result = await invoke<{
        model_id: string;
        image_path: string;
        image_base64: string;
        generation_time_ms: number;
        success: boolean;
        error: string | null;
      }>('run_test_generation', {
        modelId: pendingTest.config.modelId,
        modelFilename: pendingTest.config.modelFilename,
        modelType: pendingTest.config.modelType,
        prompt,
        width,
        height,
        steps: pendingTest.config.steps,
      });

      // Update test result
      setQueue((prev) =>
        prev.map((t) =>
          t.id === pendingTest.id
            ? {
                ...t,
                status: result.success ? ('completed' as const) : ('failed' as const),
                imageBase64: result.image_base64,
                imagePath: result.image_path,
                generationTimeMs: result.generation_time_ms,
                error: result.error || undefined,
                completedAt: Date.now(),
              }
            : t
        )
      );
    } catch (err) {
      logger.error('Test failed:', err);
      setQueue((prev) =>
        prev.map((t) =>
          t.id === pendingTest.id
            ? {
                ...t,
                status: 'failed' as const,
                error: String(err),
                completedAt: Date.now(),
              }
            : t
        )
      );
    } finally {
      isProcessingRef.current = false;
      currentTestIdRef.current = null;
      setCurrentProgress(null);
      // useEffect below handles picking up the next pending item
    }
  }, [queue]);

  // Auto-process queue when items change
  useEffect(() => {
    if (queue.some((t) => t.status === 'pending') && !isProcessingRef.current) {
      processQueue();
    }
  }, [queue, processQueue]);

  const addTest = useCallback(
    (
      model: ModelInfo,
      config: Omit<TestConfig, 'modelId' | 'modelFilename' | 'modelType' | 'modelName'>
    ) => {
      const newTest: TestResult = {
        id: generateTestId(),
        config: {
          modelId: model.id,
          modelFilename: model.filename,
          modelType: model.type,
          modelName: model.name,
          ...config,
        },
        status: 'pending',
      };

      setQueue((prev) => [...prev, newTest]);
      logger.log('Test added to queue:', newTest.id);
    },
    []
  );

  const addComparisonBatch = useCallback(
    (
      models: ModelInfo[],
      config: Omit<
        TestConfig,
        'modelId' | 'modelFilename' | 'modelType' | 'modelName' | 'batchId'
      >
    ) => {
      const batchId = `batch_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const newTests: TestResult[] = models.map((model) => ({
        id: generateTestId(),
        config: {
          modelId: model.id,
          modelFilename: model.filename,
          modelType: model.type,
          modelName: model.name,
          ...config,
          batchId,
        },
        status: 'pending' as const,
      }));

      setQueue((prev) => [...prev, ...newTests]);
      logger.log('Comparison batch added:', batchId, `(${models.length} models)`);
      return batchId;
    },
    []
  );

  const removeTest = useCallback((testId: string) => {
    setQueue((prev) => prev.filter((t) => t.id !== testId));
  }, []);

  const clearCompleted = useCallback(() => {
    setQueue((prev) => prev.filter((t) => t.status !== 'completed' && t.status !== 'failed'));
  }, []);

  const clearAll = useCallback(() => {
    // Only clear if not currently running
    if (!isProcessingRef.current) {
      setQueue([]);
    } else {
      // Keep running test, clear others
      setQueue((prev) => prev.filter((t) => t.status === 'running'));
    }
  }, []);

  const getQueueStats = useCallback(() => {
    return {
      total: queue.length,
      pending: queue.filter((t) => t.status === 'pending').length,
      running: queue.filter((t) => t.status === 'running').length,
      completed: queue.filter((t) => t.status === 'completed').length,
      failed: queue.filter((t) => t.status === 'failed').length,
    };
  }, [queue]);

  return {
    queue,
    isRunning,
    currentProgress,
    addTest,
    addComparisonBatch,
    removeTest,
    clearCompleted,
    clearAll,
    getQueueStats,
  };
}
