import { useState, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { cn } from '@/lib/cn';
import { invoke } from '@/lib/tauri';
import type { MarketplaceModel } from '@/types/marketplace-models';
import { formatCreditsToUsd, getCategoryIcon } from '@/types/marketplace-models';
import type {
  PlaygroundGenerationParams,
  PlaygroundEstimate,
  PlaygroundGenerationStatus,
  PlaygroundGenerationResult,
  SamplePrompt,
} from '@/types/playground';
import {
  SAMPLE_PROMPTS_BY_CATEGORY,
  formatEstimatedTime,
  formatPlaygroundCost,
  getDefaultSamplePrompt,
} from '@/types/playground';

interface ModelPlaygroundProps {
  model: MarketplaceModel;
  isOpen: boolean;
  onClose: () => void;
  onDownload?: () => void;
}

type PlaygroundStep = 'prompt' | 'generating' | 'result';

export function ModelPlayground({ model, isOpen, onClose, onDownload }: ModelPlaygroundProps) {
  const [step, setStep] = useState<PlaygroundStep>('prompt');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [selectedSample, setSelectedSample] = useState<SamplePrompt | null>(null);
  const [estimate, setEstimate] = useState<PlaygroundEstimate | null>(null);
  const [status, setStatus] = useState<PlaygroundGenerationStatus | null>(null);
  const [result, setResult] = useState<PlaygroundGenerationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isEstimating, setIsEstimating] = useState(false);

  const generationIdRef = useRef<string | null>(null);
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Get sample prompts for this model's category
  const samplePrompts =
    SAMPLE_PROMPTS_BY_CATEGORY[model.category] || SAMPLE_PROMPTS_BY_CATEGORY.other;

  // Initialize with default sample prompt
  useEffect(() => {
    if (isOpen && !selectedSample) {
      const defaultSample = getDefaultSamplePrompt(model.category);
      setSelectedSample(defaultSample);
      setPrompt(defaultSample.prompt);
      setNegativePrompt(defaultSample.negativePrompt || '');
    }
  }, [isOpen, model.category, selectedSample]);

  // Cleanup on close
  useEffect(() => {
    if (!isOpen) {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
      // Reset state after animation
      const timer = setTimeout(() => {
        setStep('prompt');
        setEstimate(null);
        setStatus(null);
        setResult(null);
        setError(null);
        generationIdRef.current = null;
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Fetch estimate when prompt changes
  useEffect(() => {
    const fetchEstimate = async () => {
      if (!prompt.trim() || step !== 'prompt') return;

      setIsEstimating(true);
      try {
        const est = await invoke<PlaygroundEstimate>('get_playground_estimate', {
          modelId: model.id,
          params: {
            prompt: prompt.trim(),
            negativePrompt: negativePrompt.trim() || undefined,
          },
        });
        setEstimate(est);
      } catch (err) {
        console.error('Failed to get estimate:', err);
        // Use default estimate on error
        setEstimate({
          estimatedTimeMs: model.stats.avgGenerationTimeMs || 5000,
          estimatedCostCredits: model.pricing.pricePerGeneration,
          availableWorkers: model.stats.activeWorkers,
          queuePosition: 0,
        });
      } finally {
        setIsEstimating(false);
      }
    };

    const debounce = setTimeout(fetchEstimate, 500);
    return () => clearTimeout(debounce);
  }, [prompt, negativePrompt, model.id, model.stats, model.pricing, step]);

  const handleSelectSample = useCallback((sample: SamplePrompt) => {
    setSelectedSample(sample);
    setPrompt(sample.prompt);
    setNegativePrompt(sample.negativePrompt || '');
  }, []);

  const handleGenerate = useCallback(async () => {
    if (!prompt.trim()) return;

    setStep('generating');
    setError(null);
    setStatus({
      status: 'queued',
      progress: 0,
    });

    try {
      // Start generation
      const response = await invoke<{ generationId: string; estimate: PlaygroundEstimate }>(
        'start_playground_generation',
        {
          modelId: model.id,
          params: {
            prompt: prompt.trim(),
            negativePrompt: negativePrompt.trim() || undefined,
          } as PlaygroundGenerationParams,
        }
      );

      generationIdRef.current = response.generationId;
      setEstimate(response.estimate);

      // Poll for status
      pollingIntervalRef.current = setInterval(async () => {
        if (!generationIdRef.current) return;

        try {
          const statusResponse = await invoke<PlaygroundGenerationStatus>('get_playground_status', {
            generationId: generationIdRef.current,
          });

          setStatus(statusResponse);

          if (statusResponse.status === 'completed') {
            if (pollingIntervalRef.current) {
              clearInterval(pollingIntervalRef.current);
              pollingIntervalRef.current = null;
            }

            // Fetch result
            const resultResponse = await invoke<PlaygroundGenerationResult>(
              'get_playground_result',
              { generationId: generationIdRef.current }
            );

            setResult(resultResponse);
            setStep('result');
          } else if (statusResponse.status === 'failed') {
            if (pollingIntervalRef.current) {
              clearInterval(pollingIntervalRef.current);
              pollingIntervalRef.current = null;
            }
            setError(statusResponse.error || 'Generation failed');
            setStep('prompt');
          }
        } catch (err) {
          console.error('Failed to get status:', err);
        }
      }, 1000);
    } catch (err) {
      console.error('Failed to start generation:', err);
      setError(err instanceof Error ? err.message : 'Failed to start generation');
      setStep('prompt');
    }
  }, [model.id, prompt, negativePrompt]);

  const handleTryAnother = useCallback(() => {
    setStep('prompt');
    setResult(null);
    setStatus(null);
    setError(null);
  }, []);

  const handleClose = useCallback(() => {
    if (step !== 'generating') {
      onClose();
    }
  }, [step, onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        onClick={handleClose}
        data-testid="model-playground-overlay"
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          className="bg-hive-surface border border-hive-border rounded-xl w-full max-w-4xl max-h-[90vh] overflow-hidden shadow-2xl"
          onClick={(e) => e.stopPropagation()}
          data-testid="model-playground-modal"
        >
          {/* Header */}
          <div className="p-6 border-b border-hive-border bg-gradient-to-r from-hive-surface to-comqute-darker">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-lg bg-comqute-darker flex items-center justify-center text-2xl">
                  {getCategoryIcon(model.category)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2
                      className="text-xl font-bold text-white"
                      data-testid="playground-model-name"
                    >
                      Try {model.name}
                    </h2>
                    <span className="text-xs bg-cyan-500/20 text-cyan-400 px-2 py-0.5 rounded-full">
                      Playground
                    </span>
                  </div>
                  <p className="text-comqute-muted text-sm mt-1">
                    Test this model before downloading
                  </p>
                </div>
              </div>
              <button
                onClick={handleClose}
                className={cn(
                  'text-comqute-muted hover:text-white transition-colors p-1',
                  step === 'generating' && 'opacity-50 cursor-not-allowed'
                )}
                disabled={step === 'generating'}
                data-testid="playground-close-btn"
              >
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Cost and time estimate */}
            {estimate && step === 'prompt' && (
              <div className="flex items-center gap-6 mt-4 text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-comqute-muted">Est. time:</span>
                  <span className="text-white font-medium" data-testid="playground-estimate-time">
                    {formatEstimatedTime(estimate.estimatedTimeMs)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-comqute-muted">Est. cost:</span>
                  <span
                    className="text-comqute-cyan font-mono font-medium"
                    data-testid="playground-estimate-cost"
                  >
                    {formatPlaygroundCost(estimate.estimatedCostCredits)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-comqute-muted">Workers:</span>
                  <span
                    className="text-comqute-fuchsia font-medium"
                    data-testid="playground-workers"
                  >
                    {estimate.availableWorkers} available
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Content */}
          <div className="p-6 overflow-y-auto max-h-[calc(90vh-200px)]">
            {/* Prompt Step */}
            {step === 'prompt' && (
              <div className="space-y-6">
                {/* Error message */}
                {error && (
                  <div className="bg-red-900/20 border border-red-500/30 rounded-lg p-4 text-red-400 text-sm">
                    {error}
                  </div>
                )}

                {/* Sample prompts */}
                <div>
                  <label className="block text-sm font-medium text-white mb-3">
                    Quick Start with Sample Prompts
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    {samplePrompts.map((sample) => (
                      <button
                        key={sample.id}
                        onClick={() => handleSelectSample(sample)}
                        className={cn(
                          'p-3 rounded-lg border text-left transition-all',
                          selectedSample?.id === sample.id
                            ? 'border-cyan-500 bg-cyan-500/10'
                            : 'border-hive-border hover:border-cyan-500/50 bg-comqute-darker'
                        )}
                        data-testid={`playground-sample-${sample.id}`}
                      >
                        <div className="text-sm font-medium text-white">{sample.label}</div>
                        <div className="text-xs text-comqute-muted mt-1 line-clamp-2">
                          {sample.prompt.slice(0, 80)}...
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Prompt input */}
                <div>
                  <label className="block text-sm font-medium text-white mb-2">Prompt</label>
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Enter your prompt..."
                    rows={4}
                    className="w-full bg-comqute-darker border border-hive-border rounded-lg px-4 py-3 text-white placeholder:text-comqute-muted resize-none focus:outline-none focus:border-cyan-500 transition-colors"
                    data-testid="playground-prompt-input"
                  />
                </div>

                {/* Negative prompt */}
                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Negative Prompt <span className="text-comqute-muted">(optional)</span>
                  </label>
                  <textarea
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="Enter negative prompt..."
                    rows={2}
                    className="w-full bg-comqute-darker border border-hive-border rounded-lg px-4 py-3 text-white placeholder:text-comqute-muted resize-none focus:outline-none focus:border-cyan-500 transition-colors"
                    data-testid="playground-negative-prompt-input"
                  />
                </div>

                {/* Model info */}
                <div className="bg-comqute-darker rounded-lg p-4">
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div>
                      <span className="text-comqute-muted block">Cost per generation</span>
                      <span className="text-comqute-cyan font-mono font-bold">
                        {formatCreditsToUsd(model.pricing.pricePerGeneration)}
                      </span>
                    </div>
                    <div>
                      <span className="text-comqute-muted block">Average rating</span>
                      <span className="text-yellow-400 font-bold">
                        {model.stats.averageRating.toFixed(1)} ⭐
                      </span>
                    </div>
                    <div>
                      <span className="text-comqute-muted block">Total generations</span>
                      <span className="text-white font-bold">
                        {model.stats.totalGenerations.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Generating Step */}
            {step === 'generating' && status && (
              <div className="flex flex-col items-center justify-center py-12">
                <div className="w-24 h-24 rounded-full bg-cyan-500/10 flex items-center justify-center mb-6">
                  <svg
                    className="w-12 h-12 text-cyan-400 animate-spin"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                    <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round" />
                  </svg>
                </div>

                <h3
                  className="text-xl font-bold text-white mb-2"
                  data-testid="playground-generating-status"
                >
                  {status.status === 'queued' && 'Waiting in queue...'}
                  {status.status === 'processing' && 'Generating your image...'}
                </h3>

                <p className="text-comqute-muted text-sm mb-6">
                  {status.status === 'queued' &&
                    estimate &&
                    `Queue position: ${estimate.queuePosition + 1}`}
                  {status.status === 'processing' &&
                    status.currentStep &&
                    status.totalSteps &&
                    `Step ${status.currentStep} of ${status.totalSteps}`}
                </p>

                <div className="w-full max-w-md">
                  <ProgressBar value={status.progress} max={100} animated showLabel />
                </div>

                {estimate && (
                  <p className="text-comqute-muted text-xs mt-4">
                    Estimated time: {formatEstimatedTime(estimate.estimatedTimeMs)}
                  </p>
                )}
              </div>
            )}

            {/* Result Step */}
            {step === 'result' && result && (
              <div className="space-y-6">
                {/* Generated image */}
                <div className="bg-comqute-darker rounded-lg overflow-hidden">
                  <div className="aspect-square max-h-96 flex items-center justify-center bg-black/50">
                    <img
                      src={result.imageUrl}
                      alt="Generated image"
                      className="max-w-full max-h-full object-contain"
                      data-testid="playground-result-image"
                    />
                  </div>
                </div>

                {/* Generation details */}
                <div className="grid grid-cols-3 gap-4">
                  <div className="bg-comqute-darker rounded-lg p-4 text-center">
                    <span className="text-comqute-muted text-xs block mb-1">Generation Time</span>
                    <span className="text-white font-bold" data-testid="playground-result-time">
                      {(result.generationTimeMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <div className="bg-comqute-darker rounded-lg p-4 text-center">
                    <span className="text-comqute-muted text-xs block mb-1">Cost</span>
                    <span
                      className="text-comqute-cyan font-mono font-bold"
                      data-testid="playground-result-cost"
                    >
                      {formatCreditsToUsd(result.costCredits)}
                    </span>
                  </div>
                  <div className="bg-comqute-darker rounded-lg p-4 text-center">
                    <span className="text-comqute-muted text-xs block mb-1">GPU Used</span>
                    <span
                      className="text-white font-bold text-sm"
                      data-testid="playground-result-gpu"
                    >
                      {result.workerInfo.gpuModel}
                    </span>
                  </div>
                </div>

                {/* Prompt used */}
                <div className="bg-comqute-darker rounded-lg p-4">
                  <span className="text-comqute-muted text-xs block mb-2">Prompt Used</span>
                  <code className="text-sm text-comqute-text font-mono whitespace-pre-wrap">
                    {result.prompt}
                  </code>
                  {result.negativePrompt && (
                    <>
                      <span className="text-comqute-muted text-xs block mt-3 mb-2">
                        Negative Prompt
                      </span>
                      <code className="text-sm text-red-400 font-mono whitespace-pre-wrap">
                        {result.negativePrompt}
                      </code>
                    </>
                  )}
                </div>

                {/* Download CTA */}
                <div className="bg-gradient-to-r from-cyan-900/30 to-purple-900/30 border border-cyan-500/30 rounded-lg p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-white font-semibold">Like what you see?</h4>
                      <p className="text-comqute-muted text-sm">
                        Download this model to run unlimited generations locally
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      onClick={() => {
                        onDownload?.();
                        onClose();
                      }}
                      data-testid="playground-download-cta-btn"
                    >
                      Download Model
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-6 border-t border-hive-border bg-comqute-darker/50 flex justify-between items-center">
            {step === 'prompt' && (
              <>
                <Button variant="ghost" onClick={onClose} data-testid="playground-cancel-btn">
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  onClick={handleGenerate}
                  disabled={!prompt.trim() || isEstimating}
                  isLoading={isEstimating}
                  data-testid="playground-generate-btn"
                >
                  {isEstimating ? 'Estimating...' : 'Generate'}
                </Button>
              </>
            )}

            {step === 'generating' && (
              <div className="w-full text-center text-comqute-muted text-sm">
                Please wait while your image is being generated...
              </div>
            )}

            {step === 'result' && (
              <>
                <Button
                  variant="secondary"
                  onClick={handleTryAnother}
                  data-testid="playground-try-another-btn"
                >
                  Try Another Prompt
                </Button>
                <Button variant="ghost" onClick={onClose} data-testid="playground-close-result-btn">
                  Close
                </Button>
              </>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
