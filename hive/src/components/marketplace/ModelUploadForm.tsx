import { useState, useCallback } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  MODEL_CATEGORY_LABELS,
  type ModelCategory,
  type ModelAccessType,
  type UploadModelRequest,
  type MarketplaceModelPricing,
} from '@/types/marketplace-models';
import { cn } from '@/lib/cn';

interface ModelUploadFormProps {
  onSubmit: (request: UploadModelRequest) => Promise<void>;
  onCancel?: () => void;
  isLoading?: boolean;
}

const CATEGORIES = Object.entries(MODEL_CATEGORY_LABELS) as [ModelCategory, string][];
const BASE_MODELS = ['SD 1.5', 'SDXL', 'Flux', 'Other'];

const PLATFORM_FEE_PERCENT = 10;
const CREATOR_MIN_SHARE = 30;
const WORKER_MIN_SHARE = 5;
// Largest creator share that still leaves WORKER_MIN_SHARE for the worker after the platform fee.
const CREATOR_MAX_SHARE = 100 - WORKER_MIN_SHARE - PLATFORM_FEE_PERCENT;

/**
 * Parse a numeric input value safely.
 *
 * - Empty string → 0 (the field is being cleared)
 * - Non-numeric paste (parseInt → NaN) → keep the previous value, so we never
 *   silently snap to 0 with no error feedback
 * - Negative number → clamp to 0, so a transient typed "-1024" never renders
 *   nonsense like "$-0.5000" and never sneaks past validation as state
 *   corruption
 */
function parseNonNegativeInt(raw: string, prev: number): number {
  if (raw === '') return 0;
  const parsed = parseInt(raw, 10);
  if (Number.isNaN(parsed)) return prev;
  return Math.max(0, parsed);
}

export function ModelUploadForm({ onSubmit, onCancel, isLoading }: ModelUploadFormProps) {
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tagline, setTagline] = useState('');
  const [category, setCategory] = useState<ModelCategory>('other');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [baseModel, setBaseModel] = useState('SDXL');
  const [version, setVersion] = useState('1.0.0');
  const [minVramMb, setMinVramMb] = useState(8192);
  const [recommendedVramMb, setRecommendedVramMb] = useState(12288);
  const [previewImagePaths] = useState<string[]>([]);
  const [accessType, setAccessType] = useState<ModelAccessType>('public');
  const [allowedUsers, setAllowedUsers] = useState<string[]>([]);
  const [allowedUserInput, setAllowedUserInput] = useState('');
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState(true);

  // Pricing state — single source of truth is creatorShare. Worker is derived
  // (100 - creatorShare - platformFee) and the platform fee is fixed, so the
  // three values always sum to exactly 100.
  const [pricePerGeneration, setPricePerGeneration] = useState(100);
  const [creatorShare, setCreatorShare] = useState(70);

  const platformFee = PLATFORM_FEE_PERCENT;
  const workerShare = 100 - creatorShare - platformFee;

  const validateStep1 = useCallback(() => {
    const newErrors: Record<string, string> = {};
    if (!name.trim()) newErrors.name = 'Model name is required';
    if (name.length > 50) newErrors.name = 'Name must be 50 characters or less';
    if (!tagline.trim()) newErrors.tagline = 'Tagline is required';
    if (tagline.length > 100) newErrors.tagline = 'Tagline must be 100 characters or less';
    if (!description.trim()) newErrors.description = 'Description is required';
    if (description.length < 50)
      newErrors.description = 'Description must be at least 50 characters';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [name, tagline, description]);

  const validateStep2 = useCallback(() => {
    const newErrors: Record<string, string> = {};
    if (minVramMb < 1024) newErrors.minVramMb = 'Minimum VRAM must be at least 1GB';
    if (recommendedVramMb < minVramMb)
      newErrors.recommendedVramMb = 'Recommended VRAM must be >= minimum';
    if (!version.match(/^\d+\.\d+\.\d+$/)) newErrors.version = 'Version must be in format X.Y.Z';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [minVramMb, recommendedVramMb, version]);

  const validateStep3 = useCallback(() => {
    const newErrors: Record<string, string> = {};
    if (pricePerGeneration < 10) newErrors.price = 'Price must be at least 10 credits ($0.001)';
    if (pricePerGeneration > 10000) newErrors.price = 'Price cannot exceed 10000 credits ($1)';
    // The slider bounds make these unreachable from the UI, but we still validate
    // defensively in case state is mutated programmatically.
    if (creatorShare < CREATOR_MIN_SHARE)
      newErrors.shares = `Creator share must be at least ${CREATOR_MIN_SHARE}%`;
    if (workerShare < WORKER_MIN_SHARE)
      newErrors.shares = `Worker share must be at least ${WORKER_MIN_SHARE}%`;
    if (creatorShare + workerShare + platformFee !== 100)
      newErrors.shares = 'Revenue shares must sum to 100%';
    if (accessType === 'private' && allowedUsers.length === 0)
      newErrors.access = 'Private models must have at least one allowed user';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [pricePerGeneration, creatorShare, workerShare, platformFee, accessType, allowedUsers]);

  const handleAddTag = () => {
    const tag = tagInput.trim().toLowerCase();
    if (tag && !tags.includes(tag) && tags.length < 10) {
      setTags([...tags, tag]);
      setTagInput('');
    }
  };

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  const handleAddAllowedUser = () => {
    const user = allowedUserInput.trim();
    if (user && !allowedUsers.includes(user)) {
      setAllowedUsers([...allowedUsers, user]);
      setAllowedUserInput('');
    }
  };

  const handleRemoveAllowedUser = (user: string) => {
    setAllowedUsers(allowedUsers.filter((u) => u !== user));
  };

  const handleNext = () => {
    if (step === 1 && validateStep1()) setStep(2);
    else if (step === 2 && validateStep2()) setStep(3);
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
  };

  const handleSubmit = async () => {
    if (!validateStep3()) return;

    const pricing: MarketplaceModelPricing = {
      pricePerGeneration,
      creatorRevenueShare: creatorShare,
      workerRevenueShare: workerShare,
      platformFee,
      minPrice: 10,
      maxPrice: 10000,
    };

    const request: UploadModelRequest = {
      name,
      description,
      tagline,
      category,
      tags,
      baseModel,
      version,
      minVramMb,
      recommendedVramMb,
      previewImagePaths,
      pricing,
      accessType,
      allowedUsers: accessType === 'private' ? allowedUsers : [],
      autoUpdateEnabled,
    };

    await onSubmit(request);
  };

  const inputStyles =
    'w-full bg-comqute-darker border border-comqute-border rounded-lg px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent transition-all';
  const labelStyles = 'block text-sm font-medium text-comqute-text mb-2';
  const errorStyles = 'text-red-400 text-xs mt-1';

  return (
    <Card variant="elevated" className="max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle>Upload New Model</CardTitle>
        <div className="flex items-center gap-2 mt-2">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={cn(
                'flex-1 h-2 rounded-full transition-colors',
                s <= step ? 'bg-hive-yellow' : 'bg-comqute-darker'
              )}
            />
          ))}
        </div>
        <div className="text-sm text-comqute-muted mt-2">
          Step {step} of 3:{' '}
          {step === 1 ? 'Basic Info' : step === 2 ? 'Technical Details' : 'Pricing & Access'}
        </div>
      </CardHeader>

      <CardContent>
        {/* Step 1: Basic Info */}
        {step === 1 && (
          <div className="space-y-4">
            {/* Name */}
            <div>
              <label className={labelStyles}>
                Model Name <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., ProductShot Pro"
                className={inputStyles}
                maxLength={50}
                data-testid="model-upload-name-input"
              />
              {errors.name && <p className={errorStyles}>{errors.name}</p>}
              <p className="text-xs text-comqute-muted mt-1">{name.length}/50 characters</p>
            </div>

            {/* Tagline */}
            <div>
              <label className={labelStyles}>
                Tagline <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g., Studio-quality product photos in seconds"
                className={inputStyles}
                maxLength={100}
                data-testid="model-upload-tagline-input"
              />
              {errors.tagline && <p className={errorStyles}>{errors.tagline}</p>}
            </div>

            {/* Description */}
            <div>
              <label className={labelStyles}>
                Description <span className="text-red-400">*</span>
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your model's capabilities, use cases, and what makes it unique..."
                className={cn(inputStyles, 'h-32 resize-none')}
                data-testid="model-upload-description-input"
              />
              {errors.description && <p className={errorStyles}>{errors.description}</p>}
              <p className="text-xs text-comqute-muted mt-1">
                {description.length} characters (minimum 50)
              </p>
            </div>

            {/* Category */}
            <div>
              <label className={labelStyles}>Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ModelCategory)}
                className={inputStyles}
                data-testid="model-upload-category-select"
              >
                {CATEGORIES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {/* Tags */}
            <div>
              <label className={labelStyles}>Tags (up to 10)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
                  placeholder="Add a tag..."
                  className={cn(inputStyles, 'flex-1')}
                  data-testid="model-upload-tag-input"
                />
                <Button
                  variant="secondary"
                  onClick={handleAddTag}
                  disabled={tags.length >= 10}
                  data-testid="model-upload-add-tag-btn"
                >
                  Add
                </Button>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 bg-comqute-darker px-2 py-1 rounded text-sm text-comqute-text"
                    >
                      #{tag}
                      <button
                        onClick={() => handleRemoveTag(tag)}
                        className="text-comqute-muted hover:text-red-400 ml-1"
                        data-testid={`model-upload-remove-tag-${tag}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 2: Technical Details */}
        {step === 2 && (
          <div className="space-y-4">
            {/* Base Model */}
            <div>
              <label className={labelStyles}>Base Model</label>
              <select
                value={baseModel}
                onChange={(e) => setBaseModel(e.target.value)}
                className={inputStyles}
                data-testid="model-upload-basemodel-select"
              >
                {BASE_MODELS.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </div>

            {/* Version */}
            <div>
              <label className={labelStyles}>Version</label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="1.0.0"
                className={inputStyles}
                data-testid="model-upload-version-input"
              />
              {errors.version && <p className={errorStyles}>{errors.version}</p>}
              <p className="text-xs text-comqute-muted mt-1">
                Use semantic versioning (e.g., 1.0.0, 2.1.0)
              </p>
            </div>

            {/* VRAM Requirements */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelStyles}>Minimum VRAM (MB)</label>
                <input
                  type="number"
                  value={minVramMb}
                  onChange={(e) => setMinVramMb(parseNonNegativeInt(e.target.value, minVramMb))}
                  min={0}
                  step={1024}
                  className={inputStyles}
                  data-testid="model-upload-minvram-input"
                />
                {errors.minVramMb && <p className={errorStyles}>{errors.minVramMb}</p>}
              </div>
              <div>
                <label className={labelStyles}>Recommended VRAM (MB)</label>
                <input
                  type="number"
                  value={recommendedVramMb}
                  onChange={(e) =>
                    setRecommendedVramMb(parseNonNegativeInt(e.target.value, recommendedVramMb))
                  }
                  min={minVramMb}
                  step={1024}
                  className={inputStyles}
                  data-testid="model-upload-recvram-input"
                />
                {errors.recommendedVramMb && (
                  <p className={errorStyles}>{errors.recommendedVramMb}</p>
                )}
              </div>
            </div>
            <p className="text-xs text-comqute-muted">
              Common values: 4096 (4GB), 8192 (8GB), 12288 (12GB), 16384 (16GB), 24576 (24GB)
            </p>

            {/* Auto-update */}
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={autoUpdateEnabled}
                onChange={(e) => setAutoUpdateEnabled(e.target.checked)}
                className="w-5 h-5 rounded border-comqute-border bg-comqute-darker text-hive-yellow focus:ring-cyan-500"
                data-testid="model-upload-autoupdate-checkbox"
              />
              <span className="text-comqute-text">Enable automatic updates for workers</span>
            </label>
          </div>
        )}

        {/* Step 3: Pricing & Access */}
        {step === 3 && (
          <div className="space-y-6">
            {/* Pricing */}
            <div className="space-y-4">
              <h4 className="text-white font-semibold">Pricing</h4>

              <div>
                <label className={labelStyles}>Price per Generation (credits)</label>
                <input
                  type="number"
                  value={pricePerGeneration}
                  onChange={(e) =>
                    setPricePerGeneration(parseNonNegativeInt(e.target.value, pricePerGeneration))
                  }
                  min={10}
                  max={10000}
                  className={inputStyles}
                  data-testid="model-upload-price-input"
                />
                {errors.price && <p className={errorStyles}>{errors.price}</p>}
                <p className="text-xs text-comqute-muted mt-1">
                  1 credit = $0.0001 | Current price: ${(pricePerGeneration * 0.0001).toFixed(4)}
                </p>
              </div>

              {/* Revenue share — single slider for creator, worker is derived to keep the sum at 100% */}
              <div className="bg-comqute-darker rounded-lg p-4">
                <div className="text-sm font-medium text-white mb-3">Revenue Distribution</div>
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-comqute-text">Your Share (Creator)</span>
                      <span className="text-hive-yellow font-mono">{creatorShare}%</span>
                    </div>
                    <input
                      type="range"
                      value={creatorShare}
                      onChange={(e) => {
                        const raw = parseInt(e.target.value);
                        const clamped = Math.min(
                          CREATOR_MAX_SHARE,
                          Math.max(CREATOR_MIN_SHARE, raw)
                        );
                        setCreatorShare(clamped);
                      }}
                      min={CREATOR_MIN_SHARE}
                      max={CREATOR_MAX_SHARE}
                      className="w-full"
                      data-testid="model-upload-creator-share-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-comqute-text">Worker Share (derived)</span>
                      <span
                        className="text-comqute-cyan font-mono"
                        data-testid="model-upload-worker-share-display"
                      >
                        {workerShare}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-comqute-dark overflow-hidden">
                      <div
                        className="h-full bg-comqute-cyan transition-all"
                        style={{ width: `${workerShare}%` }}
                      />
                    </div>
                    <p className="text-xs text-comqute-muted mt-1">
                      Worker share is automatically set to 100% − creator − platform fee.
                    </p>
                  </div>
                  <div className="flex justify-between text-sm pt-2 border-t border-hive-border">
                    <span className="text-comqute-muted">Platform Fee (fixed)</span>
                    <span className="text-comqute-muted font-mono">{platformFee}%</span>
                  </div>
                </div>
                {errors.shares && <p className={errorStyles}>{errors.shares}</p>}
              </div>
            </div>

            {/* Access Control */}
            <div className="space-y-4">
              <h4 className="text-white font-semibold">Access Control</h4>

              <div className="grid grid-cols-3 gap-3">
                {(['public', 'private', 'pay_per_use'] as ModelAccessType[]).map((type) => (
                  <button
                    key={type}
                    onClick={() => setAccessType(type)}
                    className={cn(
                      'p-3 rounded-lg border text-sm transition-all',
                      accessType === type
                        ? 'border-cyan-500 bg-cyan-500/10 text-white'
                        : 'border-comqute-border bg-comqute-darker text-comqute-muted hover:border-cyan-500/50'
                    )}
                    data-testid={`model-upload-access-${type}-btn`}
                  >
                    <div className="font-medium mb-1 capitalize">{type.replace('_', ' ')}</div>
                    <div className="text-xs opacity-70">
                      {type === 'public' && 'Anyone can use'}
                      {type === 'private' && 'Invite only'}
                      {type === 'pay_per_use' && 'Pay as you go'}
                    </div>
                  </button>
                ))}
              </div>

              {accessType === 'private' && (
                <div>
                  <label className={labelStyles}>Allowed Users</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={allowedUserInput}
                      onChange={(e) => setAllowedUserInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddAllowedUser()}
                      placeholder="Enter user ID..."
                      className={cn(inputStyles, 'flex-1')}
                      data-testid="model-upload-allowed-user-input"
                    />
                    <Button
                      variant="secondary"
                      onClick={handleAddAllowedUser}
                      data-testid="model-upload-add-user-btn"
                    >
                      Add
                    </Button>
                  </div>
                  {allowedUsers.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {allowedUsers.map((user) => (
                        <span
                          key={user}
                          className="inline-flex items-center gap-1 bg-comqute-darker px-2 py-1 rounded text-sm text-comqute-text"
                        >
                          {user}
                          <button
                            onClick={() => handleRemoveAllowedUser(user)}
                            className="text-comqute-muted hover:text-red-400 ml-1"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {errors.access && <p className={errorStyles}>{errors.access}</p>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="flex justify-between mt-8 pt-4 border-t border-hive-border">
          <Button
            variant="ghost"
            onClick={step === 1 ? onCancel : handleBack}
            disabled={isLoading}
            data-testid="model-upload-back-btn"
          >
            {step === 1 ? 'Cancel' : 'Back'}
          </Button>
          {step < 3 ? (
            <Button variant="primary" onClick={handleNext} data-testid="model-upload-next-btn">
              Next
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={handleSubmit}
              isLoading={isLoading}
              data-testid="model-upload-submit-btn"
            >
              Upload Model
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
