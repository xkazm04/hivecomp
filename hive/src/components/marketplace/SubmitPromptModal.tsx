import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import type { SubmitPromptRequest } from '@/types/prompt-templates';

/**
 * Parse an optional non-negative integer from an input value.
 *
 * - Empty string → undefined (the field is cleared)
 * - Non-numeric paste (parseInt → NaN) → keep the previous value, so we never
 *   silently snap with no error feedback
 * - Negative number → clamp to 0
 */
function parseOptionalNonNegativeInt(raw: string, prev: number | undefined): number | undefined {
  if (raw === '') return undefined;
  const parsed = parseInt(raw, 10);
  if (Number.isNaN(parsed)) return prev;
  return Math.max(0, parsed);
}

/**
 * Same as parseOptionalNonNegativeInt but for floating-point values (e.g. CFG scale).
 */
function parseOptionalNonNegativeFloat(raw: string, prev: number | undefined): number | undefined {
  if (raw === '') return undefined;
  const parsed = parseFloat(raw);
  if (Number.isNaN(parsed)) return prev;
  return Math.max(0, parsed);
}

interface SubmitPromptModalProps {
  modelId: string;
  modelName: string;
  isOpen: boolean;
  isLoading?: boolean;
  onClose: () => void;
  onSubmit: (request: SubmitPromptRequest) => Promise<void>;
}

interface FormErrors {
  title?: string;
  prompt?: string;
  tags?: string;
  outputs?: string;
}

export function SubmitPromptModal({
  modelId,
  modelName,
  isOpen,
  isLoading = false,
  onClose,
  onSubmit,
}: SubmitPromptModalProps) {
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [description, setDescription] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [isNsfw, setIsNsfw] = useState(false);
  const [outputImagePaths, setOutputImagePaths] = useState<string[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [step, setStep] = useState(1);

  // Generation params
  const [steps, setSteps] = useState<number | undefined>(undefined);
  const [cfgScale, setCfgScale] = useState<number | undefined>(undefined);
  const [sampler, setSampler] = useState<string>('');
  const [seed, setSeed] = useState<number | undefined>(undefined);

  const validateStep1 = useCallback((): boolean => {
    const newErrors: FormErrors = {};

    if (!title.trim()) {
      newErrors.title = 'Title is required';
    } else if (title.length > 100) {
      newErrors.title = 'Title must be 100 characters or less';
    }

    if (!prompt.trim()) {
      newErrors.prompt = 'Prompt is required';
    } else if (prompt.length > 2000) {
      newErrors.prompt = 'Prompt must be 2000 characters or less';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [title, prompt]);

  const validateStep2 = useCallback((): boolean => {
    const newErrors: FormErrors = {};

    if (tags.length === 0) {
      newErrors.tags = 'At least one tag is required';
    } else if (tags.length > 10) {
      newErrors.tags = 'Maximum 10 tags allowed';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [tags]);

  const handleAddTag = useCallback(() => {
    const tag = tagInput
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '');
    if (tag && !tags.includes(tag) && tags.length < 10) {
      setTags([...tags, tag]);
      setTagInput('');
    }
  }, [tagInput, tags]);

  const handleRemoveTag = useCallback(
    (tagToRemove: string) => {
      setTags(tags.filter((t) => t !== tagToRemove));
    },
    [tags]
  );

  const handleNext = useCallback(() => {
    if (step === 1 && validateStep1()) {
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    }
  }, [step, validateStep1, validateStep2]);

  const handleBack = useCallback(() => {
    if (step > 1) {
      setStep(step - 1);
    }
  }, [step]);

  const handleSubmit = useCallback(async () => {
    const request: SubmitPromptRequest = {
      modelId,
      title: title.trim(),
      prompt: prompt.trim(),
      negativePrompt: negativePrompt.trim() || undefined,
      description: description.trim() || undefined,
      tags,
      outputImagePaths,
      isNsfw,
      generationParams:
        steps || cfgScale || sampler || seed
          ? {
              steps,
              cfgScale,
              sampler: sampler || undefined,
              seed,
            }
          : undefined,
    };

    await onSubmit(request);
    // Reset form on success
    setTitle('');
    setPrompt('');
    setNegativePrompt('');
    setDescription('');
    setTags([]);
    setIsNsfw(false);
    setOutputImagePaths([]);
    setStep(1);
    setSteps(undefined);
    setCfgScale(undefined);
    setSampler('');
    setSeed(undefined);
  }, [
    modelId,
    title,
    prompt,
    negativePrompt,
    description,
    tags,
    outputImagePaths,
    isNsfw,
    steps,
    cfgScale,
    sampler,
    seed,
    onSubmit,
  ]);

  const handleClose = useCallback(() => {
    if (!isLoading) {
      onClose();
    }
  }, [isLoading, onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        onClick={handleClose}
        data-testid="submit-prompt-modal-overlay"
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          className="bg-comqute-dark border border-comqute-border rounded-xl w-full max-w-2xl max-h-[90vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
          data-testid="submit-prompt-modal"
        >
          {/* Header */}
          <div className="p-6 border-b border-comqute-border">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-white">Share a Prompt</h2>
                <p className="text-comqute-muted text-sm mt-1">
                  Share your prompt with the community for {modelName}
                </p>
              </div>
              <button
                onClick={handleClose}
                className="text-comqute-muted hover:text-white transition-colors"
                disabled={isLoading}
                data-testid="submit-prompt-close-btn"
              >
                ✕
              </button>
            </div>

            {/* Progress steps */}
            <div className="flex items-center gap-2 mt-4">
              {[1, 2, 3].map((s) => (
                <div key={s} className="flex items-center">
                  <div
                    className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors',
                      s === step
                        ? 'bg-hive-yellow text-hive-darker'
                        : s < step
                          ? 'bg-green-500 text-white'
                          : 'bg-comqute-darker text-comqute-muted'
                    )}
                  >
                    {s < step ? '✓' : s}
                  </div>
                  {s < 3 && (
                    <div
                      className={cn(
                        'w-12 h-0.5 mx-1',
                        s < step ? 'bg-green-500' : 'bg-comqute-border'
                      )}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-between text-xs text-comqute-muted mt-2">
              <span>Prompt</span>
              <span>Details</span>
              <span>Review</span>
            </div>
          </div>

          {/* Content */}
          <div className="p-6 overflow-y-auto max-h-[calc(90vh-250px)]">
            {/* Step 1: Prompt */}
            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-white mb-1">
                    Title <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Cinematic portrait lighting"
                    className="w-full bg-comqute-darker border border-comqute-border rounded-lg px-4 py-2.5 text-white placeholder:text-comqute-muted"
                    maxLength={100}
                    data-testid="submit-prompt-title-input"
                  />
                  {errors.title && <p className="text-red-400 text-xs mt-1">{errors.title}</p>}
                  <p className="text-comqute-muted text-xs mt-1">{title.length}/100</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-1">
                    Prompt <span className="text-red-400">*</span>
                  </label>
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Enter your prompt..."
                    rows={5}
                    className="w-full bg-comqute-darker border border-comqute-border rounded-lg px-4 py-2.5 text-white placeholder:text-comqute-muted font-mono text-sm resize-none"
                    maxLength={2000}
                    data-testid="submit-prompt-prompt-input"
                  />
                  {errors.prompt && <p className="text-red-400 text-xs mt-1">{errors.prompt}</p>}
                  <p className="text-comqute-muted text-xs mt-1">{prompt.length}/2000</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-1">
                    Negative Prompt
                  </label>
                  <textarea
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="Enter negative prompt (optional)..."
                    rows={3}
                    className="w-full bg-comqute-darker border border-comqute-border rounded-lg px-4 py-2.5 text-white placeholder:text-comqute-muted font-mono text-sm resize-none"
                    maxLength={1000}
                    data-testid="submit-prompt-negative-input"
                  />
                  <p className="text-comqute-muted text-xs mt-1">{negativePrompt.length}/1000</p>
                </div>
              </div>
            )}

            {/* Step 2: Details */}
            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-white mb-1">Description</label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe when and how to use this prompt..."
                    rows={3}
                    className="w-full bg-comqute-darker border border-comqute-border rounded-lg px-4 py-2.5 text-white placeholder:text-comqute-muted resize-none"
                    maxLength={500}
                    data-testid="submit-prompt-description-input"
                  />
                  <p className="text-comqute-muted text-xs mt-1">{description.length}/500</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-white mb-1">
                    Tags <span className="text-red-400">*</span>
                  </label>
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
                      placeholder="Add a tag..."
                      className="flex-1 bg-comqute-darker border border-comqute-border rounded-lg px-4 py-2 text-white placeholder:text-comqute-muted text-sm"
                      data-testid="submit-prompt-tag-input"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handleAddTag}
                      disabled={tags.length >= 10}
                      data-testid="submit-prompt-add-tag-btn"
                    >
                      Add
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 bg-comqute-darker px-2 py-1 rounded text-sm text-comqute-text"
                      >
                        #{tag}
                        <button
                          onClick={() => handleRemoveTag(tag)}
                          className="text-comqute-muted hover:text-red-400 transition-colors"
                          data-testid={`submit-prompt-remove-tag-${tag}`}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                  {errors.tags && <p className="text-red-400 text-xs mt-1">{errors.tags}</p>}
                  <p className="text-comqute-muted text-xs mt-1">{tags.length}/10 tags</p>
                </div>

                {/* Generation params */}
                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Generation Parameters (optional)
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-comqute-muted">Steps</label>
                      <input
                        type="number"
                        value={steps ?? ''}
                        onChange={(e) =>
                          setSteps(parseOptionalNonNegativeInt(e.target.value, steps))
                        }
                        min={0}
                        placeholder="e.g., 20"
                        className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-1.5 text-white text-sm"
                        data-testid="submit-prompt-steps-input"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-comqute-muted">CFG Scale</label>
                      <input
                        type="number"
                        step="0.5"
                        value={cfgScale ?? ''}
                        onChange={(e) =>
                          setCfgScale(parseOptionalNonNegativeFloat(e.target.value, cfgScale))
                        }
                        min={0}
                        placeholder="e.g., 7.5"
                        className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-1.5 text-white text-sm"
                        data-testid="submit-prompt-cfg-input"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-comqute-muted">Sampler</label>
                      <input
                        type="text"
                        value={sampler}
                        onChange={(e) => setSampler(e.target.value)}
                        placeholder="e.g., DPM++ 2M Karras"
                        className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-1.5 text-white text-sm"
                        data-testid="submit-prompt-sampler-input"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-comqute-muted">Seed</label>
                      <input
                        type="number"
                        value={seed ?? ''}
                        onChange={(e) =>
                          setSeed(parseOptionalNonNegativeInt(e.target.value, seed))
                        }
                        min={0}
                        placeholder="e.g., 12345"
                        className="w-full bg-comqute-darker border border-comqute-border rounded px-3 py-1.5 text-white text-sm"
                        data-testid="submit-prompt-seed-input"
                      />
                    </div>
                  </div>
                </div>

                {/* NSFW toggle */}
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isNsfw}
                    onChange={(e) => setIsNsfw(e.target.checked)}
                    className="rounded"
                    data-testid="submit-prompt-nsfw-checkbox"
                  />
                  <span className="text-sm text-comqute-text">
                    This prompt may generate NSFW content
                  </span>
                </label>
              </div>
            )}

            {/* Step 3: Review */}
            {step === 3 && (
              <div className="space-y-4">
                <div className="bg-comqute-darker rounded-lg p-4">
                  <h4 className="text-white font-medium mb-3">Review Your Submission</h4>

                  <div className="space-y-3 text-sm">
                    <div>
                      <span className="text-comqute-muted">Title:</span>
                      <span className="text-white ml-2">{title}</span>
                    </div>

                    <div>
                      <span className="text-comqute-muted">Prompt:</span>
                      <code className="block mt-1 text-xs text-comqute-text bg-comqute-dark p-2 rounded font-mono whitespace-pre-wrap">
                        {prompt}
                      </code>
                    </div>

                    {negativePrompt && (
                      <div>
                        <span className="text-comqute-muted">Negative Prompt:</span>
                        <code className="block mt-1 text-xs text-red-400 bg-comqute-dark p-2 rounded font-mono whitespace-pre-wrap">
                          {negativePrompt}
                        </code>
                      </div>
                    )}

                    {description && (
                      <div>
                        <span className="text-comqute-muted">Description:</span>
                        <p className="text-comqute-text mt-1">{description}</p>
                      </div>
                    )}

                    <div>
                      <span className="text-comqute-muted">Tags:</span>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className="text-xs bg-comqute-dark px-2 py-0.5 rounded text-comqute-text"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    {(steps || cfgScale || sampler || seed) && (
                      <div>
                        <span className="text-comqute-muted">Generation Params:</span>
                        <div className="flex gap-3 mt-1 text-xs">
                          {steps && <span>Steps: {steps}</span>}
                          {cfgScale && <span>CFG: {cfgScale}</span>}
                          {sampler && <span>Sampler: {sampler}</span>}
                          {seed && <span>Seed: {seed}</span>}
                        </div>
                      </div>
                    )}

                    {isNsfw && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs bg-red-900/50 text-red-400 px-2 py-0.5 rounded">
                          NSFW
                        </span>
                        <span className="text-xs text-comqute-muted">
                          This prompt is marked as NSFW
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-cyan-900/20 border border-cyan-500/30 rounded-lg p-3">
                  <p className="text-cyan-400 text-sm">
                    By submitting, you agree to share this prompt with the community. Other users
                    will be able to copy and use your prompt.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="p-6 border-t border-comqute-border flex justify-between">
            {step > 1 ? (
              <Button
                variant="secondary"
                onClick={handleBack}
                disabled={isLoading}
                data-testid="submit-prompt-back-btn"
              >
                Back
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={handleClose}
                disabled={isLoading}
                data-testid="submit-prompt-cancel-btn"
              >
                Cancel
              </Button>
            )}

            {step < 3 ? (
              <Button variant="primary" onClick={handleNext} data-testid="submit-prompt-next-btn">
                Next
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={handleSubmit}
                isLoading={isLoading}
                disabled={isLoading}
                data-testid="submit-prompt-submit-btn"
              >
                Submit Prompt
              </Button>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
