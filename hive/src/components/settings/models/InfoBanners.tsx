import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import type { GpuDevice } from '@/types/gpu';
import type { ModelWithCompatibility } from '@/lib/gpu-compatibility';

interface EmptyModelsBannerProps {
  firstModel?: ModelWithCompatibility;
  onDownloadFirst: () => void;
}

export function EmptyModelsBanner({ firstModel, onDownloadFirst }: EmptyModelsBannerProps) {
  return (
    <Card className="mb-4 p-4 border-comqute-cyan/30 bg-comqute-cyan/5">
      <EmptyState
        variant="models"
        title="No models installed"
        description="Download an AI model to start processing jobs and earning. We recommend starting with the most popular model."
        actionLabel={`Download ${firstModel?.name || 'Model'}`}
        onAction={onDownloadFirst}
      />
    </Card>
  );
}

interface ResumableBannerProps {
  hasResumableDownloads: boolean;
  isLoading: boolean;
}

export function ResumableBanner({ hasResumableDownloads, isLoading }: ResumableBannerProps) {
  if (!hasResumableDownloads || isLoading) return null;

  return (
    <Card
      className="mb-4 p-3 border-comqute-cyan/50 bg-comqute-cyan/10"
      data-testid="resume-downloads-banner"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-comqute-cyan/20 flex items-center justify-center flex-shrink-0">
          <svg viewBox="0 0 24 24" className="w-4 h-4 text-comqute-cyan">
            <path fill="currentColor" d="M8 5v14l11-7z" />
          </svg>
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-comqute-cyan mb-1">
            Continue from where you left off
          </p>
          <p className="text-xs text-comqute-muted">
            You have partially downloaded models that can be resumed. Click "Resume Download" on any
            model below.
          </p>
        </div>
      </div>
    </Card>
  );
}

interface SdBinaryWarningProps {
  sdBinaryInstalled: boolean | null;
  sdBinaryPath: string;
}

export function SdBinaryWarning({ sdBinaryInstalled, sdBinaryPath }: SdBinaryWarningProps) {
  if (sdBinaryInstalled !== false) return null;

  return (
    <Card className="mb-4 p-3 border-status-paused/50 bg-status-paused/10">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-status-paused/20 flex items-center justify-center flex-shrink-0">
          <svg viewBox="0 0 24 24" className="w-4 h-4 text-status-paused">
            <path
              fill="currentColor"
              d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"
            />
          </svg>
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-status-paused mb-1">sd.cpp Binary Required</p>
          <p className="text-xs text-comqute-muted mb-2">
            To run test generations, download sd.cpp from GitHub releases and place it at:
          </p>
          <code className="text-xs bg-comqute-surface px-2 py-1 rounded block overflow-x-auto">
            {sdBinaryPath}
          </code>
          <a
            href="https://github.com/leejet/stable-diffusion.cpp/releases"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-comqute-cyan hover:underline mt-2 inline-block"
          >
            Download from GitHub →
          </a>
        </div>
      </div>
    </Card>
  );
}

interface GpuInfoCardProps {
  detectedGpu: GpuDevice | null;
  compatibleModelCount: number;
}

export function GpuInfoCard({ detectedGpu, compatibleModelCount }: GpuInfoCardProps) {
  if (!detectedGpu) return null;

  return (
    <Card className="mb-4 p-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-comqute-fuchsia/10 flex items-center justify-center">
          <svg viewBox="0 0 24 24" className="w-5 h-5 text-comqute-fuchsia">
            <rect
              x="4"
              y="4"
              width="16"
              height="16"
              rx="2"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          </svg>
        </div>
        <div>
          <p className="text-sm font-medium text-white">{detectedGpu.name}</p>
          <p className="text-xs text-comqute-muted">
            {Math.round(detectedGpu.vramTotalMb / 1024)} GB VRAM • {compatibleModelCount} compatible
            models
          </p>
        </div>
      </div>
    </Card>
  );
}
