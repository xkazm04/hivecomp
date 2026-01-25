import { useEffect, useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { invoke, listen, isTauri } from '@/lib/tauri';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DownloadProgress } from '@/components/ui/DownloadProgress';
import { useOnboardingStore } from '@/stores';
import { createLogger } from '@/lib/logger';

const logger = createLogger('StepEngineSetup');

interface EngineStatus {
  installed: boolean;
  version: string | null;
  backend: string | null;
  binary_path: string | null;
  bin_dir: string;
}

interface BackendInfo {
  id: string;
  name: string;
  description: string;
  supported_gpus: string;
}

interface EngineDownloadInfo {
  version: string;
  backends: BackendInfo[];
  recommended_backend: string;
  estimated_size: number;
}

interface EngineDownloadProgress {
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  progress_percent: number;
  stage: 'downloading' | 'extracting' | 'complete' | 'error';
  message: string;
}

type InstallState =
  | 'checking'
  | 'not_installed'
  | 'downloading'
  | 'extracting'
  | 'installed'
  | 'error';

export function StepEngineSetup() {
  const nextStep = useOnboardingStore((s) => s.nextStep);
  const prevStep = useOnboardingStore((s) => s.prevStep);
  const setEngineInstalled = useOnboardingStore((s) => s.setEngineInstalled);
  const detectedGpu = useOnboardingStore((s) => s.detectedGpu);

  const [installState, setInstallState] = useState<InstallState>('checking');
  const [progress, setProgress] = useState<EngineDownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [engineInfo, setEngineInfo] = useState<EngineDownloadInfo | null>(null);
  const [selectedBackend, setSelectedBackend] = useState<string>('cuda');
  const [installedBackend, setInstalledBackend] = useState<string | null>(null);

  // Use refs to track values without causing effect re-runs
  const selectedBackendRef = useRef<string>(selectedBackend);
  const setEngineInstalledRef = useRef(setEngineInstalled);

  // Sync refs in an effect instead of during render
  useEffect(() => {
    selectedBackendRef.current = selectedBackend;
  }, [selectedBackend]);

  useEffect(() => {
    setEngineInstalledRef.current = setEngineInstalled;
  }, [setEngineInstalled]);

  // Determine GPU vendor from detected GPU
  const gpuVendor = detectedGpu?.name?.toLowerCase().includes('nvidia')
    ? 'nvidia'
    : detectedGpu?.name?.toLowerCase().includes('amd')
      ? 'amd'
      : detectedGpu?.name?.toLowerCase().includes('intel')
        ? 'intel'
        : null;

  // Check if engine is already installed and get download info
  useEffect(() => {
    const init = async () => {
      try {
        // Check engine status
        const status = await invoke<EngineStatus>('check_engine_installed');
        if (status.installed) {
          setInstallState('installed');
          setInstalledBackend(status.backend);
          setEngineInstalled(true);
        } else {
          setInstallState('not_installed');
        }

        // Get download info with backend recommendations
        const info = await invoke<EngineDownloadInfo>('get_engine_download_info', {
          gpuVendor: gpuVendor,
        });
        setEngineInfo(info);
        setSelectedBackend(info.recommended_backend);
      } catch (err) {
        logger.error('Failed to initialize engine setup:', err);
        setInstallState('not_installed');
      }
    };

    init();
  }, [setEngineInstalled, gpuVendor]);

  // Listen for download progress
  useEffect(() => {
    const handleProgress = (progressData: EngineDownloadProgress) => {
      setProgress(progressData);

      if (progressData.stage === 'downloading') {
        setInstallState('downloading');
      } else if (progressData.stage === 'extracting') {
        setInstallState('extracting');
      } else if (progressData.stage === 'complete') {
        setInstallState('installed');
        // Use refs to avoid stale closures
        setInstalledBackend(selectedBackendRef.current);
        setEngineInstalledRef.current(true);
      } else if (progressData.stage === 'error') {
        setInstallState('error');
        setError(progressData.message);
      }
    };

    const unlistenPromise = listen<EngineDownloadProgress>('engine-download-progress', (event) => {
      handleProgress(event.payload);
    });

    const handleMockEvent = (e: Event) => {
      const customEvent = e as CustomEvent<EngineDownloadProgress>;
      handleProgress(customEvent.detail);
    };

    if (!isTauri()) {
      window.addEventListener('engine-download-progress', handleMockEvent);
    }

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
      if (!isTauri()) {
        window.removeEventListener('engine-download-progress', handleMockEvent);
      }
    };
  }, []); // Empty deps - effect runs once, uses refs for values

  const handleInstall = async () => {
    setInstallState('downloading');
    setError(null);

    try {
      await invoke('download_engine', { backend: selectedBackend });
    } catch (err) {
      logger.error('Engine download failed:', err);
      setInstallState('error');
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const formatBytes = (bytes: number): string => {
    if (bytes >= 1_000_000_000) {
      return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
    }
    if (bytes >= 1_000_000) {
      return `${(bytes / 1_000_000).toFixed(0)} MB`;
    }
    return `${(bytes / 1_000).toFixed(0)} KB`;
  };

  const getBackendDisplayName = (backendId: string): string => {
    const backend = engineInfo?.backends.find((b) => b.id === backendId);
    return backend?.name || backendId.toUpperCase();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col max-w-2xl mx-auto"
    >
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold text-gradient mb-2">Install Inference Engine</h2>
        <p className="text-comqute-muted">Download the image generation engine for your GPU.</p>
      </div>

      {/* Engine Info Card */}
      <Card className="mb-6 p-5">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-comqute-fuchsia/20 to-comqute-cyan/20 flex items-center justify-center flex-shrink-0">
            <svg viewBox="0 0 24 24" className="w-7 h-7 text-comqute-fuchsia">
              <path
                fill="currentColor"
                d="M12 2L2 7v10l10 5 10-5V7L12 2zm0 2.5L19 7l-7 3.5L5 7l7-2.5zM4 8.8l7 3.5v7.2l-7-3.5V8.8zm9 10.7V12.3l7-3.5v7.2l-7 3.5z"
              />
            </svg>
          </div>

          <div className="flex-1">
            <h3 className="text-lg font-semibold text-white mb-1">stable-diffusion.cpp</h3>
            <p className="text-sm text-comqute-muted mb-3">
              High-performance inference engine with GPU acceleration.
            </p>

            <div className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <span className="text-comqute-muted block">Size</span>
                <span className="text-white font-medium">
                  {engineInfo ? formatBytes(engineInfo.estimated_size) : '~300 MB'}
                </span>
              </div>
              <div>
                <span className="text-comqute-muted block">Backend</span>
                <span className="text-white font-medium">
                  {installedBackend
                    ? getBackendDisplayName(installedBackend)
                    : getBackendDisplayName(selectedBackend)}
                </span>
              </div>
              <div>
                <span className="text-comqute-muted block">Version</span>
                <span className="text-white font-medium">{engineInfo?.version || 'Latest'}</span>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Backend Selection (only show when not installed) */}
      {installState === 'not_installed' && engineInfo && (
        <div className="mb-6">
          <label className="block text-sm font-medium text-comqute-muted mb-3">
            Select GPU Backend
          </label>
          <div className="grid grid-cols-3 gap-3">
            {engineInfo.backends.map((backend) => (
              <button
                key={backend.id}
                onClick={() => setSelectedBackend(backend.id)}
                className={`p-3 rounded-lg border text-left transition-all ${
                  selectedBackend === backend.id
                    ? 'border-comqute-fuchsia bg-comqute-fuchsia/10'
                    : 'border-comqute-border hover:border-comqute-fuchsia/50'
                }`}
                data-testid={`engine-backend-${backend.id}-btn`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-white font-medium">{backend.name}</span>
                  {backend.id === engineInfo.recommended_backend && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-comqute-fuchsia/20 text-comqute-fuchsia">
                      Recommended
                    </span>
                  )}
                </div>
                <p className="text-xs text-comqute-muted">{backend.description}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Status Section */}
      <div className="mb-6">
        {installState === 'checking' && (
          <div className="flex items-center justify-center gap-3 py-8 text-comqute-muted">
            <div className="w-5 h-5 border-2 border-comqute-fuchsia border-t-transparent rounded-full animate-spin" />
            <span>Checking installation...</span>
          </div>
        )}

        {installState === 'not_installed' && (
          <Card className="p-4 border-dashed">
            <div className="text-center">
              <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-comqute-surface flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-6 h-6 text-comqute-muted">
                  <path fill="currentColor" d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
                </svg>
              </div>
              <p className="text-comqute-muted mb-4">
                Click below to download and install the {getBackendDisplayName(selectedBackend)}{' '}
                backend.
              </p>
              <Button
                onClick={handleInstall}
                className="btn-fuchsia"
                data-testid="engine-download-install-btn"
              >
                Download & Install
              </Button>
            </div>
          </Card>
        )}

        {(installState === 'downloading' || installState === 'extracting') && progress && (
          <Card className="p-4" data-testid="engine-download-progress-card">
            <DownloadProgress
              downloadedBytes={progress.downloaded_bytes}
              totalBytes={progress.total_bytes}
              speedBps={progress.speed_bps}
              progressPercent={progress.progress_percent}
              stage={installState}
              message={progress.message}
              showReassurance={true}
              reassuranceMessage="This only happens once - your engine will be ready for all future sessions"
              size="md"
            />
          </Card>
        )}

        {installState === 'installed' && (
          <Card className="p-4 border-status-earning/30 bg-status-earning/5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-status-earning/20 flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-5 h-5 text-status-earning">
                  <path
                    fill="currentColor"
                    d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z"
                  />
                </svg>
              </div>
              <div>
                <p className="text-white font-medium">Engine Installed</p>
                <p className="text-sm text-comqute-muted">
                  {getBackendDisplayName(installedBackend || selectedBackend)} backend ready.
                </p>
              </div>
            </div>
          </Card>
        )}

        {installState === 'error' && (
          <Card className="p-4 border-status-error/30 bg-status-error/5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-status-error/20 flex items-center justify-center flex-shrink-0">
                <svg viewBox="0 0 24 24" className="w-5 h-5 text-status-error">
                  <path
                    fill="currentColor"
                    d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"
                  />
                </svg>
              </div>
              <div className="flex-1">
                <p className="text-status-error font-medium mb-1">Installation Failed</p>
                <p className="text-sm text-comqute-muted mb-3">
                  {error || 'An unknown error occurred.'}
                </p>
                <Button size="sm" onClick={handleInstall} data-testid="engine-retry-btn">
                  Try Again
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* Action buttons */}
      <div className="flex gap-3">
        <Button
          variant="secondary"
          onClick={prevStep}
          className="flex-1"
          disabled={installState === 'downloading' || installState === 'extracting'}
          data-testid="engine-setup-back-btn"
        >
          Back
        </Button>
        <Button
          size="lg"
          onClick={nextStep}
          disabled={installState !== 'installed'}
          className="flex-[2] btn-fuchsia"
          data-testid="engine-setup-continue-btn"
        >
          {installState === 'installed' ? 'Continue' : 'Install Engine First'}
        </Button>
      </div>
    </motion.div>
  );
}
