import { useState, useCallback } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { usePoolStore } from '@/stores';
import type { PoolVisibility, CreatePoolRequest, PoolConfig } from '@/types/pool';
import { DEFAULT_POOL_CONFIG } from '@/types/pool';
import { POOL_PRESETS, getPresetById, type PoolPreset, type PoolPresetId } from './poolPresets';

export interface CreatePoolModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (poolId: string) => void;
}

type Step = 'preset' | 'basic' | 'config';

/**
 * Modal for creating a new pool
 */
export function CreatePoolModal({ isOpen, onClose, onSuccess }: CreatePoolModalProps) {
  const { createPool } = usePoolStore();

  // Preset state
  const [presetId, setPresetId] = useState<PoolPresetId>('blank');
  const [namePlaceholder, setNamePlaceholder] = useState<string>('My Awesome Pool');

  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<PoolVisibility>('public');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');

  // Config state (full PoolConfig so presets can seed every field)
  const [config, setConfig] = useState<PoolConfig>(DEFAULT_POOL_CONFIG);

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('preset');

  const handleSelectPreset = useCallback((preset: PoolPreset) => {
    setPresetId(preset.id);
    setNamePlaceholder(preset.namePlaceholder);
    setDescription(preset.description);
    setVisibility(preset.visibility);
    setTags([...preset.tags]);
    setConfig({ ...preset.config });
  }, []);

  const handleAddTag = useCallback(() => {
    const tag = tagInput.trim().toLowerCase();
    if (tag && !tags.includes(tag) && tags.length < 5) {
      setTags([...tags, tag]);
      setTagInput('');
    }
  }, [tagInput, tags]);

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  const handleTagKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddTag();
    }
  };

  const updateConfig = <K extends keyof PoolConfig>(key: K, value: PoolConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validation
    if (!name.trim()) {
      setError('Pool name is required');
      return;
    }
    if (name.length > 50) {
      setError('Pool name must be 50 characters or less');
      return;
    }
    if (!description.trim()) {
      setError('Description is required');
      return;
    }

    setIsSubmitting(true);

    try {
      const request: CreatePoolRequest = {
        name: name.trim(),
        description: description.trim(),
        visibility,
        config,
        tags,
      };

      const pool = await createPool(request);
      onSuccess(pool.id);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create pool');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    // Reset form
    setPresetId('blank');
    setNamePlaceholder('My Awesome Pool');
    setName('');
    setDescription('');
    setVisibility('public');
    setTags([]);
    setTagInput('');
    setConfig(DEFAULT_POOL_CONFIG);
    setError(null);
    setStep('preset');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      data-testid="create-pool-modal"
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={handleClose} />

      {/* Modal */}
      <Card
        variant="elevated"
        className="relative z-10 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-hive-border">
          <h2 className="text-lg font-semibold text-white">Create New Pool</h2>
          <button
            onClick={handleClose}
            className="p-1 text-gray-400 hover:text-white transition-colors"
            data-testid="close-modal-btn"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center gap-2 px-4 pt-4">
          <StepIndicator
            number={1}
            label="Template"
            isActive={step === 'preset'}
            isComplete={step === 'basic' || step === 'config'}
          />
          <div className="flex-1 h-px bg-hive-border" />
          <StepIndicator
            number={2}
            label="Basic Info"
            isActive={step === 'basic'}
            isComplete={step === 'config'}
          />
          <div className="flex-1 h-px bg-hive-border" />
          <StepIndicator
            number={3}
            label="Configuration"
            isActive={step === 'config'}
            isComplete={false}
          />
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4">
          {step === 'preset' && (
            <PresetStep selectedId={presetId} onSelect={handleSelectPreset} />
          )}
          {step === 'basic' && (
            <BasicInfoStep
              name={name}
              namePlaceholder={namePlaceholder}
              setName={setName}
              description={description}
              setDescription={setDescription}
              visibility={visibility}
              setVisibility={setVisibility}
              tags={tags}
              tagInput={tagInput}
              setTagInput={setTagInput}
              onAddTag={handleAddTag}
              onRemoveTag={handleRemoveTag}
              onTagKeyDown={handleTagKeyDown}
            />
          )}
          {step === 'config' && (
            <ConfigStep config={config} updateConfig={updateConfig} />
          )}

          {/* Error */}
          {error && (
            <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between mt-6 pt-4 border-t border-hive-border">
            {step === 'preset' && (
              <>
                <Button type="button" variant="ghost" onClick={handleClose}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => setStep('basic')}
                  data-testid="next-step-btn"
                >
                  Continue with {getPresetById(presetId).label}
                </Button>
              </>
            )}
            {step === 'basic' && (
              <>
                <Button type="button" variant="ghost" onClick={() => setStep('preset')}>
                  Back
                </Button>
                <Button
                  type="button"
                  onClick={() => setStep('config')}
                  disabled={!name.trim() || !description.trim()}
                  data-testid="next-step-btn"
                >
                  Next
                </Button>
              </>
            )}
            {step === 'config' && (
              <>
                <Button type="button" variant="ghost" onClick={() => setStep('basic')}>
                  Back
                </Button>
                <Button type="submit" isLoading={isSubmitting} data-testid="create-pool-submit-btn">
                  Create Pool
                </Button>
              </>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}

// =============================================================================
// Step Components
// =============================================================================

interface PresetStepProps {
  selectedId: PoolPresetId;
  onSelect: (preset: PoolPreset) => void;
}

function PresetStep({ selectedId, onSelect }: PresetStepProps) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-medium text-gray-300">Start from a template</h3>
        <p className="text-xs text-gray-500 mt-1">
          Pick a preset to pre-fill name, description, fees, distribution, reputation gate, GPU
          requirements, and tags. You can customize every field on the next steps.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {POOL_PRESETS.map((preset) => {
          const isSelected = preset.id === selectedId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelect(preset)}
              className={cn(
                'text-left p-3 rounded-lg border transition-all',
                'flex flex-col gap-1.5',
                isSelected
                  ? 'bg-cyan-500/10 border-cyan-500/60 ring-1 ring-cyan-500/40'
                  : 'bg-hive-darker border-hive-border hover:border-gray-500'
              )}
              data-testid={`preset-${preset.id}-btn`}
            >
              <div className="flex items-center gap-2">
                <span className="text-lg leading-none" aria-hidden="true">
                  {preset.icon}
                </span>
                <span
                  className={cn(
                    'text-sm font-medium',
                    isSelected ? 'text-cyan-300' : 'text-white'
                  )}
                >
                  {preset.label}
                </span>
              </div>
              <p className="text-xs text-gray-400 leading-snug">{preset.rationale}</p>
              {preset.id !== 'blank' && (
                <div className="flex items-center flex-wrap gap-1.5 mt-1">
                  <PresetChip>{preset.config.pool_fee_percent}% fee</PresetChip>
                  {preset.config.min_reputation_to_join > 0 && (
                    <PresetChip>rep ≥ {preset.config.min_reputation_to_join}</PresetChip>
                  )}
                  {preset.config.require_approval && <PresetChip>approval</PresetChip>}
                  {preset.config.min_vram_gb > 0 && (
                    <PresetChip>{preset.config.min_vram_gb}GB VRAM</PresetChip>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PresetChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wide font-medium bg-hive-surface/70 border border-hive-border text-gray-400">
      {children}
    </span>
  );
}

interface BasicInfoStepProps {
  name: string;
  namePlaceholder: string;
  setName: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  visibility: PoolVisibility;
  setVisibility: (v: PoolVisibility) => void;
  tags: string[];
  tagInput: string;
  setTagInput: (v: string) => void;
  onAddTag: () => void;
  onRemoveTag: (tag: string) => void;
  onTagKeyDown: (e: React.KeyboardEvent) => void;
}

function BasicInfoStep({
  name,
  namePlaceholder,
  setName,
  description,
  setDescription,
  visibility,
  setVisibility,
  tags,
  tagInput,
  setTagInput,
  onAddTag,
  onRemoveTag,
  onTagKeyDown,
}: BasicInfoStepProps) {
  return (
    <div className="space-y-4">
      {/* Name */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Pool Name <span className="text-red-400">*</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={namePlaceholder}
          maxLength={50}
          className={cn(
            'w-full px-3 py-2 bg-hive-darker border border-hive-border rounded-lg',
            'text-white placeholder:text-gray-500',
            'focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500/50'
          )}
          data-testid="pool-name-input"
        />
        <p className="mt-1 text-xs text-gray-500">{name.length}/50 characters</p>
      </div>

      {/* Description */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Description <span className="text-red-400">*</span>
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe your pool, what kind of workers you're looking for, and what makes your pool special..."
          rows={4}
          className={cn(
            'w-full px-3 py-2 bg-hive-darker border border-hive-border rounded-lg',
            'text-white placeholder:text-gray-500 resize-none',
            'focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500/50'
          )}
          data-testid="pool-description-input"
        />
      </div>

      {/* Visibility */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-2">Visibility</label>
        <div className="grid grid-cols-3 gap-2">
          {(['public', 'private', 'hidden'] as PoolVisibility[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVisibility(v)}
              className={cn(
                'px-3 py-2 rounded-lg border text-sm transition-colors',
                visibility === v
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                  : 'bg-hive-darker border-hive-border text-gray-400 hover:border-gray-500'
              )}
              data-testid={`visibility-${v}-btn`}
            >
              {v.charAt(0).toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-gray-500">
          {visibility === 'public' && 'Anyone can find and join your pool'}
          {visibility === 'private' && 'Pool is visible but requires approval to join'}
          {visibility === 'hidden' && 'Pool is hidden from public listings'}
        </p>
      </div>

      {/* Tags */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">Tags (up to 5)</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={onTagKeyDown}
            placeholder="Add a tag..."
            className={cn(
              'flex-1 px-3 py-2 bg-hive-darker border border-hive-border rounded-lg',
              'text-white placeholder:text-gray-500',
              'focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500/50'
            )}
            data-testid="tag-input"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={onAddTag}
            disabled={!tagInput.trim() || tags.length >= 5}
            data-testid="add-tag-btn"
          >
            Add
          </Button>
        </div>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 px-2 py-1 bg-hive-surface border border-hive-border rounded-full text-sm text-gray-300"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => onRemoveTag(tag)}
                  className="text-gray-500 hover:text-white"
                  data-testid={`remove-tag-${tag}-btn`}
                >
                  <CloseIcon className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface ConfigStepProps {
  config: PoolConfig;
  updateConfig: <K extends keyof PoolConfig>(key: K, value: PoolConfig[K]) => void;
}

function ConfigStep({ config, updateConfig }: ConfigStepProps) {
  const distribution = config.earnings_distribution;
  const isWeighted = distribution.type === 'weighted';

  return (
    <div className="space-y-4">
      {/* Pool Fee */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Pool Fee: {config.pool_fee_percent}%
        </label>
        <input
          type="range"
          min={0}
          max={20}
          step={0.5}
          value={config.pool_fee_percent}
          onChange={(e) => updateConfig('pool_fee_percent', parseFloat(e.target.value))}
          className="w-full"
          data-testid="pool-fee-slider"
        />
        <p className="mt-1 text-xs text-gray-500">
          This fee is taken from pool earnings before distribution to members
        </p>
      </div>

      {/* Require Approval */}
      <div className="flex items-center justify-between">
        <div>
          <label className="block text-sm font-medium text-gray-300">Require Approval</label>
          <p className="text-xs text-gray-500">New members must be approved by admins</p>
        </div>
        <button
          type="button"
          onClick={() => updateConfig('require_approval', !config.require_approval)}
          className={cn(
            'relative w-12 h-6 rounded-full transition-colors',
            config.require_approval ? 'bg-cyan-500' : 'bg-hive-border'
          )}
          data-testid="require-approval-toggle"
        >
          <span
            className={cn(
              'absolute top-1 w-4 h-4 rounded-full bg-white transition-transform',
              config.require_approval ? 'left-7' : 'left-1'
            )}
          />
        </button>
      </div>

      {/* Minimum Reputation */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Minimum Reputation: {config.min_reputation_to_join}
        </label>
        <input
          type="range"
          min={0}
          max={90}
          step={5}
          value={config.min_reputation_to_join}
          onChange={(e) =>
            updateConfig('min_reputation_to_join', parseInt(e.target.value, 10))
          }
          className="w-full"
          data-testid="min-reputation-slider"
        />
        <p className="mt-1 text-xs text-gray-500">
          {config.min_reputation_to_join === 0
            ? 'Anyone can request to join'
            : `Workers need at least ${config.min_reputation_to_join} reputation to join`}
        </p>
      </div>

      {/* Minimum VRAM */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Minimum VRAM:{' '}
          {config.min_vram_gb === 0 ? 'No minimum' : `${config.min_vram_gb} GB`}
        </label>
        <input
          type="range"
          min={0}
          max={48}
          step={2}
          value={config.min_vram_gb}
          onChange={(e) => updateConfig('min_vram_gb', parseInt(e.target.value, 10))}
          className="w-full"
          data-testid="min-vram-slider"
        />
      </div>

      {/* Preset-seeded info — read-only summary so users see what was applied */}
      {(config.allowed_gpu_types.length > 0 || config.required_models.length > 0) && (
        <div className="p-3 bg-hive-darker rounded-lg border border-hive-border space-y-2">
          {config.allowed_gpu_types.length > 0 && (
            <div>
              <h4 className="text-xs font-medium text-gray-400 mb-1">Allowed GPU types</h4>
              <div className="flex flex-wrap gap-1.5">
                {config.allowed_gpu_types.map((g) => (
                  <span
                    key={g}
                    className="px-2 py-0.5 text-xs rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300"
                  >
                    {g}
                  </span>
                ))}
              </div>
            </div>
          )}
          {config.required_models.length > 0 && (
            <div>
              <h4 className="text-xs font-medium text-gray-400 mb-1">Required models</h4>
              <div className="flex flex-wrap gap-1.5">
                {config.required_models.map((m) => (
                  <span
                    key={m}
                    className="px-2 py-0.5 text-xs rounded bg-purple-500/10 border border-purple-500/30 text-purple-300"
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs text-gray-500">
            These were seeded by your template — edit the pool after creation to change.
          </p>
        </div>
      )}

      {/* Earnings Distribution Info */}
      <div className="p-3 bg-hive-darker rounded-lg border border-hive-border">
        <h4 className="text-sm font-medium text-gray-300 mb-2">Earnings Distribution</h4>
        {isWeighted ? (
          <>
            <p className="text-xs text-gray-500">Earnings are distributed based on:</p>
            <ul className="mt-2 space-y-1 text-xs text-gray-400">
              <li className="flex items-center gap-2">
                <span className="text-cyan-400">
                  {Math.round(distribution.compute_weight * 100)}%
                </span>{' '}
                Compute time contributed
              </li>
              <li className="flex items-center gap-2">
                <span className="text-cyan-400">
                  {Math.round(distribution.uptime_weight * 100)}%
                </span>{' '}
                Uptime percentage
              </li>
              <li className="flex items-center gap-2">
                <span className="text-cyan-400">
                  {Math.round(distribution.reputation_weight * 100)}%
                </span>{' '}
                Reputation score
              </li>
            </ul>
          </>
        ) : (
          <p className="text-xs text-gray-400">
            Distribution mode: <span className="text-cyan-400">{distribution.type}</span>
          </p>
        )}
        <p className="mt-2 text-xs text-gray-500">
          You can customize this after creating the pool.
        </p>
      </div>
    </div>
  );
}

// =============================================================================
// Helper Components
// =============================================================================

interface StepIndicatorProps {
  number: number;
  label: string;
  isActive: boolean;
  isComplete: boolean;
}

function StepIndicator({ number, label, isActive, isComplete }: StepIndicatorProps) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          'w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium',
          isComplete
            ? 'bg-cyan-500 text-white'
            : isActive
              ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500'
              : 'bg-hive-darker text-gray-500 border border-hive-border'
        )}
      >
        {isComplete ? <CheckIcon className="w-3 h-3" /> : number}
      </span>
      <span className={cn('text-sm', isActive || isComplete ? 'text-white' : 'text-gray-500')}>
        {label}
      </span>
    </div>
  );
}

// =============================================================================
// Icons
// =============================================================================

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path d="M4 4l8 8M12 4l-8 8" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path d="M3 8l4 4 6-7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
