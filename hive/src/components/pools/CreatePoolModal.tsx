import { useState, useCallback } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { usePoolStore } from '@/stores';
import type { PoolVisibility, CreatePoolRequest, PoolConfig } from '@/types/pool';
import { DEFAULT_POOL_CONFIG } from '@/types/pool';

export interface CreatePoolModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (poolId: string) => void;
}

/**
 * Modal for creating a new pool
 */
export function CreatePoolModal({ isOpen, onClose, onSuccess }: CreatePoolModalProps) {
  const { createPool } = usePoolStore();

  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<PoolVisibility>('public');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');

  // Config state
  const [poolFee, setPoolFee] = useState(5);
  const [requireApproval, setRequireApproval] = useState(false);
  const [minReputation, setMinReputation] = useState(0);

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<'basic' | 'config'>('basic');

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
      const config: PoolConfig = {
        ...DEFAULT_POOL_CONFIG,
        pool_fee_percent: poolFee,
        require_approval: requireApproval,
        min_reputation_to_join: minReputation,
      };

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
    setName('');
    setDescription('');
    setVisibility('public');
    setTags([]);
    setTagInput('');
    setPoolFee(5);
    setRequireApproval(false);
    setMinReputation(0);
    setError(null);
    setStep('basic');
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
        className="relative z-10 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto"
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
            label="Basic Info"
            isActive={step === 'basic'}
            isComplete={step === 'config'}
          />
          <div className="flex-1 h-px bg-hive-border" />
          <StepIndicator
            number={2}
            label="Configuration"
            isActive={step === 'config'}
            isComplete={false}
          />
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4">
          {step === 'basic' ? (
            <BasicInfoStep
              name={name}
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
          ) : (
            <ConfigStep
              poolFee={poolFee}
              setPoolFee={setPoolFee}
              requireApproval={requireApproval}
              setRequireApproval={setRequireApproval}
              minReputation={minReputation}
              setMinReputation={setMinReputation}
            />
          )}

          {/* Error */}
          {error && (
            <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between mt-6 pt-4 border-t border-hive-border">
            {step === 'basic' ? (
              <>
                <Button type="button" variant="ghost" onClick={handleClose}>
                  Cancel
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
            ) : (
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

interface BasicInfoStepProps {
  name: string;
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
          placeholder="My Awesome Pool"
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
          rows={3}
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
  poolFee: number;
  setPoolFee: (v: number) => void;
  requireApproval: boolean;
  setRequireApproval: (v: boolean) => void;
  minReputation: number;
  setMinReputation: (v: number) => void;
}

function ConfigStep({
  poolFee,
  setPoolFee,
  requireApproval,
  setRequireApproval,
  minReputation,
  setMinReputation,
}: ConfigStepProps) {
  return (
    <div className="space-y-4">
      {/* Pool Fee */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">Pool Fee: {poolFee}%</label>
        <input
          type="range"
          min={0}
          max={20}
          step={0.5}
          value={poolFee}
          onChange={(e) => setPoolFee(parseFloat(e.target.value))}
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
          onClick={() => setRequireApproval(!requireApproval)}
          className={cn(
            'relative w-12 h-6 rounded-full transition-colors',
            requireApproval ? 'bg-cyan-500' : 'bg-hive-border'
          )}
          data-testid="require-approval-toggle"
        >
          <span
            className={cn(
              'absolute top-1 w-4 h-4 rounded-full bg-white transition-transform',
              requireApproval ? 'left-7' : 'left-1'
            )}
          />
        </button>
      </div>

      {/* Minimum Reputation */}
      <div>
        <label className="block text-sm font-medium text-gray-300 mb-1">
          Minimum Reputation: {minReputation}
        </label>
        <input
          type="range"
          min={0}
          max={90}
          step={5}
          value={minReputation}
          onChange={(e) => setMinReputation(parseInt(e.target.value, 10))}
          className="w-full"
          data-testid="min-reputation-slider"
        />
        <p className="mt-1 text-xs text-gray-500">
          {minReputation === 0
            ? 'Anyone can request to join'
            : `Workers need at least ${minReputation} reputation to join`}
        </p>
      </div>

      {/* Earnings Distribution Info */}
      <div className="p-3 bg-hive-darker rounded-lg border border-hive-border">
        <h4 className="text-sm font-medium text-gray-300 mb-2">Earnings Distribution</h4>
        <p className="text-xs text-gray-500">By default, earnings are distributed based on:</p>
        <ul className="mt-2 space-y-1 text-xs text-gray-400">
          <li className="flex items-center gap-2">
            <span className="text-cyan-400">60%</span> Compute time contributed
          </li>
          <li className="flex items-center gap-2">
            <span className="text-cyan-400">25%</span> Uptime percentage
          </li>
          <li className="flex items-center gap-2">
            <span className="text-cyan-400">15%</span> Reputation score
          </li>
        </ul>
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
