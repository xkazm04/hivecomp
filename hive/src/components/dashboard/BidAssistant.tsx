import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
import { useSpotBiddingStore, getRiskLevelColor, formatJobType } from '@/stores/spot-bidding-store';
import { formatCurrency } from '@/lib/format';
import type { JobType, BidSuggestion, BidAlternative } from '@/types/spot-bidding';

const DEFAULT_JOB_TYPES: JobType[] = ['image_generation', 'txt2img'];

interface ConfidenceBarProps {
  confidence: number;
}

function ConfidenceBar({ confidence }: ConfidenceBarProps) {
  const percentage = Math.round(confidence * 100);
  const getConfidenceColor = () => {
    if (confidence >= 0.8) return 'bg-green-500';
    if (confidence >= 0.6) return 'bg-yellow-500';
    return 'bg-orange-500';
  };

  return (
    <div className="space-y-1" data-testid="confidence-bar">
      <div className="flex justify-between text-xs">
        <span className="text-gray-400">Confidence</span>
        <span className={`font-medium ${confidence >= 0.7 ? 'text-green-400' : 'text-yellow-400'}`}>
          {percentage}%
        </span>
      </div>
      <div className="h-1.5 bg-hive-surface rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${getConfidenceColor()}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

interface RiskBadgeProps {
  risk: 'low' | 'medium' | 'high';
}

function RiskBadge({ risk }: RiskBadgeProps) {
  const colorClass = getRiskLevelColor(risk);
  const bgColor =
    risk === 'low'
      ? 'bg-green-900/30 border-green-500/50'
      : risk === 'medium'
        ? 'bg-yellow-900/30 border-yellow-500/50'
        : 'bg-red-900/30 border-red-500/50';

  return (
    <span
      className={`px-2 py-0.5 rounded-full border text-xs font-medium ${bgColor} ${colorClass}`}
      data-testid="risk-badge"
    >
      {risk.charAt(0).toUpperCase() + risk.slice(1)} Risk
    </span>
  );
}

interface SuggestionCardProps {
  suggestion: BidSuggestion;
  onApply: () => void;
  isApplying: boolean;
}

function SuggestionCard({ suggestion, onApply, isApplying }: SuggestionCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-4 bg-gradient-to-br from-cyan-900/20 to-hive-surface/50 rounded-lg border border-cyan-500/30"
      data-testid="suggestion-card"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <svg
            className="w-5 h-5 text-cyan-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M13 10V3L4 14h7v7l9-11h-7z"
            />
          </svg>
          <span className="font-medium text-white">Recommended Bid</span>
        </div>
        <RiskBadge risk={suggestion.riskLevel} />
      </div>

      {/* Rate Range */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="p-2 bg-hive-surface/50 rounded-lg">
          <div className="text-[10px] text-gray-500 uppercase">Min Rate</div>
          <div className="text-fluid-xl font-bold text-white" data-testid="suggested-min-rate">
            {formatCurrency(suggestion.suggestedMinRateCents)}
          </div>
        </div>
        <div className="p-2 bg-hive-surface/50 rounded-lg">
          <div className="text-[10px] text-gray-500 uppercase">Max Rate</div>
          <div
            className="text-fluid-xl font-bold text-hive-yellow"
            data-testid="suggested-max-rate"
          >
            {formatCurrency(suggestion.suggestedMaxRateCents)}
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div>
          <div className="text-[10px] text-gray-500 uppercase">Expected Match Rate</div>
          <div
            className="text-fluid-lg font-medium text-cyan-400"
            data-testid="expected-match-rate"
          >
            {suggestion.expectedMatchRatePercent}%
          </div>
        </div>
        <div>
          <div className="text-[10px] text-gray-500 uppercase">Est. Daily Earnings</div>
          <div
            className="text-fluid-lg font-medium text-green-400"
            data-testid="estimated-earnings"
          >
            {formatCurrency(suggestion.estimatedDailyEarningsCents)}
          </div>
        </div>
      </div>

      {/* Confidence */}
      <ConfidenceBar confidence={suggestion.confidence} />

      {/* Reasons */}
      <div className="mt-4">
        <div className="text-[10px] text-gray-500 uppercase mb-2">Why This Rate?</div>
        <ul className="space-y-1">
          {suggestion.reasons.slice(0, 3).map((reason, index) => (
            <li key={index} className="flex items-start gap-2 text-xs text-gray-300">
              <svg
                className="w-3 h-3 text-cyan-400 mt-0.5 flex-shrink-0"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clipRule="evenodd"
                />
              </svg>
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Apply Button */}
      <Button
        variant="primary"
        size="sm"
        className="w-full mt-4"
        onClick={onApply}
        isLoading={isApplying}
        data-testid="apply-suggestion-btn"
      >
        Apply This Bid
      </Button>
    </motion.div>
  );
}

interface AlternativeCardProps {
  alternative: BidAlternative;
  onSelect: (rate: number) => void;
}

function AlternativeCard({ alternative, onSelect }: AlternativeCardProps) {
  return (
    <button
      onClick={() => onSelect(alternative.rateCents)}
      className="w-full p-3 bg-hive-surface/50 rounded-lg border border-hive-border hover:border-cyan-500/30 transition-colors text-left"
      data-testid={`alternative-${alternative.label.toLowerCase()}`}
    >
      <div className="flex items-center justify-between mb-1">
        <span className="text-sm font-medium text-white">{alternative.label}</span>
        <span className="text-sm font-bold text-hive-yellow">
          {formatCurrency(alternative.rateCents)}
        </span>
      </div>
      <p className="text-xs text-gray-400">{alternative.description}</p>
      <div className="mt-2 flex items-center gap-1 text-xs text-cyan-400">
        <span>Match rate:</span>
        <span className="font-medium">{alternative.expectedMatchRatePercent}%</span>
      </div>
    </button>
  );
}

interface BidAssistantProps {
  prominence?: CardProminence;
}

export function BidAssistant({ prominence }: BidAssistantProps) {
  const {
    currentSuggestion,
    activeBid,
    isLoadingSuggestion,
    isLoading,
    fetchBidSuggestion,
    applyBidSuggestion,
    createBid,
  } = useSpotBiddingStore();

  const [selectedJobTypes, setSelectedJobTypes] = useState<JobType[]>(DEFAULT_JOB_TYPES);
  const [isApplying, setIsApplying] = useState(false);
  const [showAlternatives, setShowAlternatives] = useState(false);

  // Fetch suggestion on mount and when job types change
  useEffect(() => {
    if (selectedJobTypes.length > 0) {
      fetchBidSuggestion(selectedJobTypes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJobTypes]);

  // Refresh suggestion periodically
  useEffect(() => {
    const interval = setInterval(() => {
      if (selectedJobTypes.length > 0) {
        fetchBidSuggestion(selectedJobTypes);
      }
    }, 60000); // Every minute

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJobTypes]);

  const handleApplySuggestion = useCallback(async () => {
    if (!currentSuggestion) return;

    setIsApplying(true);
    try {
      await applyBidSuggestion(currentSuggestion);
    } catch (error) {
      console.error('Failed to apply suggestion:', error);
    } finally {
      setIsApplying(false);
    }
  }, [currentSuggestion, applyBidSuggestion]);

  const handleSelectAlternative = useCallback(
    async (rateCents: number) => {
      setIsApplying(true);
      try {
        await createBid({
          minRateCents: rateCents - 10,
          maxRateCents: rateCents + 10,
          jobTypes: selectedJobTypes,
        });
      } catch (error) {
        console.error('Failed to create bid from alternative:', error);
      } finally {
        setIsApplying(false);
      }
    },
    [createBid, selectedJobTypes]
  );

  const handleRefresh = useCallback(() => {
    if (selectedJobTypes.length > 0) {
      fetchBidSuggestion(selectedJobTypes);
    }
  }, [fetchBidSuggestion, selectedJobTypes]);

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="bid-assistant"
      role="region"
      aria-label="AI Bid Assistant"
      aria-roledescription="bid-assistant"
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg
              className="w-5 h-5 text-purple-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
              />
            </svg>
            <span>Bid Assistant</span>
            <InfoTooltip
              content="AI-powered bid suggestions based on current market conditions, historical data, and your GPU capabilities. Updates automatically every minute."
              data-testid="bid-assistant-tooltip"
            />
            {isLoadingSuggestion && <Spinner size="sm" />}
          </div>
          <button
            onClick={handleRefresh}
            className="p-1 text-gray-500 hover:text-gray-300 transition-colors"
            title="Refresh suggestion"
            data-testid="refresh-suggestion-btn"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          </button>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col gap-4 overflow-y-auto">
        {/* Job Type Pills */}
        <div>
          <div className="text-xs text-gray-500 uppercase mb-2">Optimizing For</div>
          <div className="flex flex-wrap gap-1.5">
            {selectedJobTypes.map((jobType) => (
              <span
                key={jobType}
                className="px-2 py-0.5 text-xs bg-cyan-900/30 border border-cyan-500/50 text-cyan-300 rounded-full"
              >
                {formatJobType(jobType)}
              </span>
            ))}
          </div>
        </div>

        {/* Active Bid Status */}
        {activeBid && (
          <div
            className="p-2 bg-hive-surface/30 rounded-lg border border-hive-border"
            data-testid="active-bid-status"
          >
            <div className="text-[10px] text-gray-500 uppercase mb-1">Current Bid</div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-white">
                {formatCurrency(activeBid.minRateCents)} - {formatCurrency(activeBid.maxRateCents)}
              </span>
              <span
                className={`text-xs ${activeBid.status === 'active' ? 'text-green-400' : 'text-yellow-400'}`}
              >
                {activeBid.status.toUpperCase()}
              </span>
            </div>
          </div>
        )}

        {/* Main Suggestion */}
        <AnimatePresence mode="wait">
          {currentSuggestion ? (
            <SuggestionCard
              key="suggestion"
              suggestion={currentSuggestion}
              onApply={handleApplySuggestion}
              isApplying={isApplying}
            />
          ) : isLoadingSuggestion ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex items-center justify-center"
            >
              <Spinner size="lg" />
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex items-center justify-center text-gray-500 text-sm"
            >
              No suggestion available
            </motion.div>
          )}
        </AnimatePresence>

        {/* Alternatives Toggle */}
        {currentSuggestion?.alternatives && currentSuggestion.alternatives.length > 0 && (
          <div>
            <button
              onClick={() => setShowAlternatives(!showAlternatives)}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-white transition-colors"
              data-testid="toggle-alternatives-btn"
            >
              <svg
                className={`w-3 h-3 transition-transform ${showAlternatives ? 'rotate-90' : ''}`}
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
                  clipRule="evenodd"
                />
              </svg>
              <span>Alternative Strategies ({currentSuggestion.alternatives.length})</span>
            </button>

            <AnimatePresence>
              {showAlternatives && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-3 space-y-density-xs overflow-hidden"
                >
                  {currentSuggestion.alternatives.map((alt, index) => (
                    <AlternativeCard
                      key={index}
                      alternative={alt}
                      onSelect={handleSelectAlternative}
                    />
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Tips */}
        <div className="mt-auto pt-3 border-t border-hive-border">
          <div className="text-[10px] text-gray-500 space-y-1">
            <p>
              <span className="text-cyan-400">Tip:</span> Lower bids have higher match rates but
              earn less per job.
            </p>
            <p>
              <span className="text-yellow-400">Note:</span> Suggestions update based on real-time
              market data.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
