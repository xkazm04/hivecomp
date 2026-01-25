import { useState, useCallback, useRef, useEffect } from 'react';
import { invoke, listen, isTauri } from '@/lib/tauri';
import { MODEL_CATALOG } from '@/lib/model-catalog';
import { createLogger } from '@/lib/logger';
import type { ModelWithCompatibility } from '@/lib/gpu-compatibility';
import type {
  TestMode,
  GenerationProgress,
  BenchmarkResult,
  TestGenerationResult,
  GenerationState,
} from './types';
import { MARKET_BENCHMARKS, getTestConfigForModel } from './types';

const logger = createLogger('useModelTesting');

export function useModelTesting() {
  const [testingModel, setTestingModel] = useState<string | null>(null);
  const [generationState, setGenerationState] = useState<GenerationState | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestGenerationResult>>({});
  const [benchmarks, setBenchmarks] = useState<Record<string, BenchmarkResult>>({});
  const [sdBinaryInstalled, setSdBinaryInstalled] = useState<boolean | null>(null);
  const [sdBinaryPath, setSdBinaryPath] = useState<string>('');

  const testingModelRef = useRef<string | null>(null);
  testingModelRef.current = testingModel;

  // Check sd.cpp binary
  useEffect(() => {
    const checkSdBinary = async () => {
      try {
        const installed = await invoke<boolean>('check_sd_binary_installed');
        setSdBinaryInstalled(installed);
        if (!installed) setSdBinaryPath(await invoke<string>('get_sd_binary_path'));
      } catch (err) {
        logger.error('Failed to check sd binary:', err);
        setSdBinaryInstalled(false);
      }
    };
    checkSdBinary();
  }, []);

  // Listen for generation progress
  useEffect(() => {
    const handleProgress = (progress: GenerationProgress) => {
      if (progress.model_id === testingModelRef.current) {
        setGenerationState({
          stage: progress.stage,
          currentStep: progress.current_step,
          totalSteps: progress.total_steps,
          message: progress.message,
        });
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

  const handleTestGeneration = useCallback(
    async (model: ModelWithCompatibility, mode: TestMode) => {
      const catalogModel = MODEL_CATALOG.find((m) => m.id === model.id);
      if (!catalogModel) return;

      const config = getTestConfigForModel(mode, catalogModel.type);
      setTestingModel(model.id);
      setGenerationState({
        stage: 'loading',
        currentStep: 0,
        totalSteps: config.steps,
        message: 'Starting...',
      });

      try {
        const result = await invoke<{
          model_id: string;
          image_path: string;
          image_base64: string;
          generation_time_ms: number;
          success: boolean;
          error: string | null;
        }>('run_test_generation', {
          modelId: model.id,
          modelFilename: catalogModel.filename,
          modelType: catalogModel.type,
          prompt: config.prompt,
          width: config.width,
          height: config.height,
          steps: config.steps,
        });

        if (result.success) {
          const imagesPerMinute = 60000 / result.generation_time_ms;
          const marketAvg = MARKET_BENCHMARKS[model.id] || 5;
          const percentile = Math.min(100, Math.round((imagesPerMinute / marketAvg) * 50 + 25));

          setTestResults((prev) => ({
            ...prev,
            [model.id]: {
              modelId: model.id,
              imagePath: result.image_path,
              imageBase64: result.image_base64,
              generationTimeMs: result.generation_time_ms,
              success: true,
              testMode: mode,
            },
          }));
          setBenchmarks((prev) => ({
            ...prev,
            [model.id]: { modelId: model.id, yourSpeed: imagesPerMinute, marketAvg, percentile },
          }));
        } else {
          setTestResults((prev) => ({
            ...prev,
            [model.id]: {
              modelId: model.id,
              imagePath: '',
              imageBase64: '',
              generationTimeMs: 0,
              success: false,
              error: result.error || 'Generation failed',
              testMode: mode,
            },
          }));
        }
      } catch (err) {
        logger.error('Test generation failed:', err);
        setTestResults((prev) => ({
          ...prev,
          [model.id]: {
            modelId: model.id,
            imagePath: '',
            imageBase64: '',
            generationTimeMs: 0,
            success: false,
            error: String(err),
            testMode: mode,
          },
        }));
      } finally {
        setTestingModel(null);
        setGenerationState(null);
      }
    },
    []
  );

  const clearModelResults = useCallback((modelId: string) => {
    setTestResults((prev) => {
      const n = { ...prev };
      delete n[modelId];
      return n;
    });
    setBenchmarks((prev) => {
      const n = { ...prev };
      delete n[modelId];
      return n;
    });
  }, []);

  return {
    testingModel,
    generationState,
    testResults,
    benchmarks,
    sdBinaryInstalled,
    sdBinaryPath,
    handleTestGeneration,
    clearModelResults,
  };
}
