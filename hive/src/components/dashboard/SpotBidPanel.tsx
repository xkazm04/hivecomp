import { useEffect, useState, useCallback } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import {
  useSpotBiddingStore,
  getMarketConditionColor,
  getMarketConditionLabel,
  formatJobType,
} from '@/stores/spot-bidding-store';
import { formatCurrency } from '@/lib/format';
import type { JobType, BidStatus } from '@/types/spot-bidding';

const JOB_TYPES: JobType[] = [
  'image_generation',
  'image_upscaling',
  'image_inpainting',
  'controlnet',
  'lora_training',
  'img2img',
  'txt2img',
];

interface BidStatusBadgeProps {
  status: BidStatus;
}

function BidStatusBadge({ status }: BidStatusBadgeProps) {
  const statusStyles: Record<BidStatus, string> = {
    active: 'bg-green-900/30 border-green-500/50 text-green-300',
    paused: 'bg-yellow-900/30 border-yellow-500/50 text-yellow-300',
    expired: 'bg-gray-900/30 border-gray-500/50 text-gray-300',
    matched: 'bg-cyan-900/30 border-cyan-500/50 text-cyan-300',
  };

  return (
    <span
      className={`px-2 py-0.5 rounded-full border text-fluid-xs font-medium ${statusStyles[status]}`}
      data-testid="bid-status-badge"
    >
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

interface MarketConditionIndicatorProps {
  condition: 'buyers_market' | 'balanced' | 'sellers_market';
  volatilityIndex: number;
}

function MarketConditionIndicator({ condition, volatilityIndex }: MarketConditionIndicatorProps) {
  const colorClass = getMarketConditionColor(condition);
  const label = getMarketConditionLabel(condition);

  return (
    <div
      className="flex items-center gap-density-xs text-fluid-sm"
      data-testid="market-condition-indicator"
    >
      <span className={`font-medium ${colorClass}`}>{label}</span>
      <span className="text-gray-500">|</span>
      <span className="text-gray-400">
        Volatility:{' '}
        <span
          className={
            volatilityIndex > 60
              ? 'text-red-400'
              : volatilityIndex > 30
                ? 'text-yellow-400'
                : 'text-green-400'
          }
        >
          {volatilityIndex}%
        </span>
      </span>
    </div>
  );
}

interface RateSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  clearingPrice?: number;
  testId: string;
}

function RateSlider({ label, value, min, max, onChange, clearingPrice, testId }: RateSliderProps) {
  const percentage = ((value - min) / (max - min)) * 100;
  const clearingPercentage = clearingPrice ? ((clearingPrice - min) / (max - min)) * 100 : null;

  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center">
        <span className="text-fluid-sm text-gray-400">{label}</span>
        <span className="text-fluid-sm font-medium text-white" data-testid={`${testId}-value`}>
          {formatCurrency(value)}
        </span>
      </div>
      <div className="relative">
        <input
          type="range"
          min={min}
          max={max}
          step={5}
          value={value}
          onChange={(e) => onChange(parseInt(e.target.value, 10))}
          className="w-full h-2 bg-hive-surface rounded-lg appearance-none cursor-pointer accent-cyan-500"
          data-testid={testId}
        />
        {/* Clearing price marker */}
        {clearingPercentage !== null && clearingPercentage >= 0 && clearingPercentage <= 100 && (
          <div
            className="absolute top-1/2 -translate-y-1/2 w-0.5 h-4 bg-yellow-400"
            style={{ left: `${clearingPercentage}%` }}
            title={`Market clearing price: ${formatCurrency(clearingPrice!)}`}
          />
        )}
        {/* Current value indicator */}
        <div
          className="absolute -bottom-4 text-[10px] text-gray-500 transform -translate-x-1/2"
          style={{ left: `${percentage}%` }}
        >
          {formatCurrency(value)}
        </div>
      </div>
      <div className="flex justify-between text-[10px] text-gray-500 mt-4">
        <span>{formatCurrency(min)}</span>
        <span>{formatCurrency(max)}</span>
      </div>
    </div>
  );
}

interface JobTypeToggleProps {
  jobTypes: JobType[];
  selectedTypes: JobType[];
  onToggle: (jobType: JobType) => void;
}

function JobTypeToggle({ jobTypes, selectedTypes, onToggle }: JobTypeToggleProps) {
  return (
    <div className="flex flex-wrap gap-1.5" data-testid="job-type-toggle">
      {jobTypes.map((jobType) => {
        const isSelected = selectedTypes.includes(jobType);
        return (
          <button
            key={jobType}
            onClick={() => onToggle(jobType)}
            className={`
              px-2 py-1 text-fluid-xs rounded-md transition-colors
              ${
                isSelected
                  ? 'bg-cyan-900/40 border border-cyan-500/50 text-cyan-300'
                  : 'bg-hive-surface/50 border border-hive-border text-gray-400 hover:text-white hover:border-gray-500'
              }
            `}
            data-testid={`job-type-${jobType}`}
          >
            {formatJobType(jobType)}
          </button>
        );
      })}
    </div>
  );
}

interface SpotBidPanelProps {
  prominence?: CardProminence;
}

export function SpotBidPanel({ prominence }: SpotBidPanelProps) {
  const {
    config,
    activeBid,
    marketStats,
    isLoading,
    error,
    fetchConfig,
    fetchActiveBid,
    fetchMarketStats,
    createBid,
    updateBid,
    cancelBid,
    pauseBid,
    resumeBid,
  } = useSpotBiddingStore();

  // Local form state
  const [minRate, setMinRate] = useState(70);
  const [maxRate, setMaxRate] = useState(120);
  const [selectedJobTypes, setSelectedJobTypes] = useState<JobType[]>([
    'image_generation',
    'txt2img',
  ]);
  const [isEditing, setIsEditing] = useState(false);

  // Initialize from config/bid
  useEffect(() => {
    fetchConfig();
    fetchActiveBid();
    fetchMarketStats();

    // Refresh market stats every 30 seconds
    const interval = setInterval(() => {
      fetchMarketStats();
    }, 30000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync local state with active bid
  useEffect(() => {
    if (activeBid) {
      setMinRate(activeBid.minRateCents);
      setMaxRate(activeBid.maxRateCents);
      setSelectedJobTypes(activeBid.jobTypes.length > 0 ? activeBid.jobTypes : JOB_TYPES);
    }
  }, [activeBid]);

  const handleJobTypeToggle = useCallback((jobType: JobType) => {
    setSelectedJobTypes((prev) => {
      if (prev.includes(jobType)) {
        return prev.filter((t) => t !== jobType);
      }
      return [...prev, jobType];
    });
  }, []);

  const handleSubmitBid = useCallback(async () => {
    try {
      if (activeBid) {
        await updateBid(activeBid.id, {
          minRateCents: minRate,
          maxRateCents: maxRate,
          jobTypes: selectedJobTypes,
        });
      } else {
        await createBid({
          minRateCents: minRate,
          maxRateCents: maxRate,
          jobTypes: selectedJobTypes,
        });
      }
      setIsEditing(false);
    } catch (err) {
      console.error('Failed to submit bid:', err);
    }
  }, [activeBid, minRate, maxRate, selectedJobTypes, createBid, updateBid]);

  const handleCancelBid = useCallback(async () => {
    if (activeBid) {
      await cancelBid(activeBid.id);
    }
  }, [activeBid, cancelBid]);

  const handlePauseBid = useCallback(async () => {
    if (activeBid) {
      await pauseBid(activeBid.id);
    }
  }, [activeBid, pauseBid]);

  const handleResumeBid = useCallback(async () => {
    if (activeBid) {
      await resumeBid(activeBid.id);
    }
  }, [activeBid, resumeBid]);

  const rateFloor = config?.rateFloorCents ?? 20;
  const rateCeiling = config?.rateCeilingCents ?? 300;

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="spot-bid-panel"
      role="region"
      aria-label="Spot bidding configuration"
      aria-roledescription="spot-bidding"
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-density-xs">
            <svg
              className="w-5 h-5 text-hive-yellow"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <span>Spot Bidding</span>
            <InfoTooltip
              content="Set your minimum and maximum acceptable rates. Jobs matching your criteria at or above your minimum rate will be matched to you automatically."
              data-testid="spot-bid-tooltip"
            />
            {isLoading && <Spinner size="sm" />}
          </div>
          {activeBid && <BidStatusBadge status={activeBid.status} />}
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col gap-density-md">
        {error && (
          <div
            className="p-2 bg-red-900/20 border border-red-500/30 rounded-lg text-fluid-sm text-red-300"
            data-testid="spot-bid-error"
          >
            {error}
          </div>
        )}

        {/* Market Condition */}
        {marketStats && (
          <div
            className="p-3 bg-hive-surface/50 rounded-lg border border-hive-border"
            data-testid="market-stats-section"
          >
            <MarketConditionIndicator
              condition={marketStats.marketCondition}
              volatilityIndex={marketStats.volatilityIndex}
            />
            <div className="grid grid-cols-3 gap-density-xs mt-3 text-fluid-xs">
              <div>
                <span className="text-gray-500 block">Clearing Price</span>
                <span className="text-hive-yellow font-medium" data-testid="clearing-price">
                  {formatCurrency(marketStats.clearingPriceCents)}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block">Active Bids</span>
                <span className="text-white font-medium" data-testid="active-bids-count">
                  {marketStats.activeBids}
                </span>
              </div>
              <div>
                <span className="text-gray-500 block">Pending Jobs</span>
                <span className="text-white font-medium" data-testid="pending-jobs">
                  {marketStats.pendingJobs}
                </span>
              </div>
            </div>
            {marketStats.optimalBiddingWindow && (
              <div className="mt-2 flex items-center gap-1 text-fluid-xs text-green-400">
                <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>Optimal bidding window</span>
              </div>
            )}
          </div>
        )}

        {/* Bid Configuration */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-fluid-sm text-gray-400">Rate Range</span>
            {!isEditing && activeBid && (
              <button
                onClick={() => setIsEditing(true)}
                className="text-fluid-xs text-cyan-400 hover:text-cyan-300"
                data-testid="edit-bid-btn"
              >
                Edit
              </button>
            )}
          </div>

          {/* Min Rate Slider */}
          <RateSlider
            label="Minimum Rate"
            value={minRate}
            min={rateFloor}
            max={maxRate - 5}
            onChange={setMinRate}
            clearingPrice={marketStats?.clearingPriceCents}
            testId="min-rate-slider"
          />

          {/* Max Rate Slider */}
          <RateSlider
            label="Maximum Rate"
            value={maxRate}
            min={minRate + 5}
            max={rateCeiling}
            onChange={setMaxRate}
            testId="max-rate-slider"
          />
        </div>

        {/* Job Types */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-fluid-sm text-gray-400">Job Types</span>
            <button
              onClick={() =>
                setSelectedJobTypes(selectedJobTypes.length === JOB_TYPES.length ? [] : JOB_TYPES)
              }
              className="text-fluid-xs text-gray-500 hover:text-gray-300"
              data-testid="toggle-all-job-types"
            >
              {selectedJobTypes.length === JOB_TYPES.length ? 'Clear All' : 'Select All'}
            </button>
          </div>
          <JobTypeToggle
            jobTypes={JOB_TYPES}
            selectedTypes={selectedJobTypes}
            onToggle={handleJobTypeToggle}
          />
        </div>

        {/* Actions */}
        <div className="flex-1" />
        <div className="flex gap-density-xs pt-2 border-t border-hive-border">
          {activeBid ? (
            <>
              {activeBid.status === 'active' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handlePauseBid}
                  isLoading={isLoading}
                  data-testid="pause-bid-btn"
                >
                  Pause
                </Button>
              ) : activeBid.status === 'paused' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleResumeBid}
                  isLoading={isLoading}
                  data-testid="resume-bid-btn"
                >
                  Resume
                </Button>
              ) : null}
              <Button
                variant="danger"
                size="sm"
                onClick={handleCancelBid}
                isLoading={isLoading}
                data-testid="cancel-bid-btn"
              >
                Cancel Bid
              </Button>
              {isEditing && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSubmitBid}
                  isLoading={isLoading}
                  data-testid="update-bid-btn"
                >
                  Update
                </Button>
              )}
            </>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={handleSubmitBid}
              isLoading={isLoading}
              disabled={selectedJobTypes.length === 0}
              className="flex-1"
              data-testid="create-bid-btn"
            >
              Place Bid
            </Button>
          )}
        </div>

        {/* Active Bid Stats */}
        {activeBid && activeBid.jobsMatched > 0 && (
          <div
            className="p-2 bg-hive-surface/30 rounded-lg text-fluid-xs text-gray-400"
            data-testid="bid-stats"
          >
            <span className="text-white font-medium">{activeBid.jobsMatched}</span> jobs matched •{' '}
            <span className="text-hive-yellow font-medium">
              {formatCurrency(activeBid.totalEarningsCents)}
            </span>{' '}
            earned
          </div>
        )}
      </CardContent>
    </Card>
  );
}
