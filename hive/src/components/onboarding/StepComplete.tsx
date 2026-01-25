import { useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  useOnboardingStore,
  useBackgroundDownloadStore,
  hasActiveDownloads,
  sendDownloadCompleteNotification,
  clearTrayDownloadProgress,
  setupBackgroundDownloadListeners,
} from '@/stores';
import { useNavigate } from 'react-router-dom';
import { BackgroundDownloadBanner } from './BackgroundDownloadBanner';

export function StepComplete() {
  const completeOnboarding = useOnboardingStore((s) => s.completeOnboarding);
  const addDownloadedModel = useOnboardingStore((s) => s.addDownloadedModel);
  const navigate = useNavigate();

  // Background download state
  const isBackgroundMode = useBackgroundDownloadStore((s) => s.isBackgroundMode);
  const activeDownloads = useBackgroundDownloadStore((s) => s.activeDownloads);
  const allDownloadsComplete = useBackgroundDownloadStore((s) => s.allDownloadsComplete);
  const disableBackgroundMode = useBackgroundDownloadStore((s) => s.disableBackgroundMode);
  const clearCompletedDownloads = useBackgroundDownloadStore((s) => s.clearCompletedDownloads);

  const state = useBackgroundDownloadStore.getState();
  const isDownloading = hasActiveDownloads(state);

  // Setup background download listeners
  useEffect(() => {
    if (isBackgroundMode) {
      const cleanup = setupBackgroundDownloadListeners();
      return cleanup;
    }
  }, [isBackgroundMode]);

  // Update onboarding store when downloads complete
  useEffect(() => {
    Object.entries(activeDownloads).forEach(([modelId, download]) => {
      if (download.status === 'complete') {
        addDownloadedModel(modelId);
      }
    });
  }, [activeDownloads, addDownloadedModel]);

  // Clear tray progress when all downloads complete
  useEffect(() => {
    if (allDownloadsComplete && isBackgroundMode) {
      clearTrayDownloadProgress();
    }
  }, [allDownloadsComplete, isBackgroundMode]);

  const handleOpenDashboard = useCallback(() => {
    // Clean up background download mode
    if (isBackgroundMode) {
      disableBackgroundMode();
      clearCompletedDownloads();
      clearTrayDownloadProgress();
    }
    completeOnboarding();
    navigate('/');
  }, [
    isBackgroundMode,
    disableBackgroundMode,
    clearCompletedDownloads,
    completeOnboarding,
    navigate,
  ]);

  // Auto-transition callback when all downloads complete
  const handleAllDownloadsComplete = useCallback(() => {
    // Send notification that all downloads are complete
    sendDownloadCompleteNotification('All models');
  }, []);

  // Determine what state we're in
  const showDownloadProgress = isBackgroundMode && Object.keys(activeDownloads).length > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="text-center max-w-md mx-auto"
    >
      {/* Celebration - show different state based on download status */}
      <motion.div
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
        className="text-6xl mb-4"
      >
        {isDownloading && !allDownloadsComplete ? '⏳' : '🎉'}
      </motion.div>

      <h2 className="text-2xl font-bold text-white mb-2">
        {isDownloading && !allDownloadsComplete ? 'Almost there!' : "You're ready to earn!"}
      </h2>

      {isDownloading && !allDownloadsComplete && (
        <p className="text-comqute-muted mb-4">
          Your models are downloading in the background. You can start using the app now!
        </p>
      )}

      {/* Background download progress */}
      {showDownloadProgress && (
        <div className="mb-6" data-testid="step-complete-download-progress">
          <BackgroundDownloadBanner onAllComplete={handleAllDownloadsComplete} />
        </div>
      )}

      {/* Tray info */}
      <Card className="mb-6" data-testid="tray-info-card">
        <div className="flex items-center gap-4">
          <div className="text-4xl">🐝</div>
          <div className="text-left">
            <p className="text-white font-medium">GPU Hive is now running in your system tray</p>
            <p className="text-gray-400 text-sm">
              {isDownloading && !allDownloadsComplete
                ? 'Download progress is visible in the tray icon'
                : '(bottom-right corner of your screen)'}
            </p>
          </div>
        </div>
      </Card>

      {/* Tips */}
      <div className="text-left bg-hive-dark/50 rounded-lg p-4 mb-8" data-testid="tips-section">
        <p className="text-gray-300 font-medium mb-2">Quick tips:</p>
        <ul className="text-gray-400 text-sm space-y-2">
          <li className="flex items-start gap-2">
            <span className="text-hive-yellow">•</span>
            Click the bee to open the dashboard
          </li>
          <li className="flex items-start gap-2">
            <span className="text-hive-yellow">•</span>
            It auto-pauses when you play games
          </li>
          <li className="flex items-start gap-2">
            <span className="text-hive-yellow">•</span>
            {isDownloading && !allDownloadsComplete
              ? "You'll get a notification when downloads finish"
              : 'Check back tomorrow to see your earnings!'}
          </li>
        </ul>
      </div>

      <Button
        size="lg"
        onClick={handleOpenDashboard}
        className="w-full"
        data-testid="open-dashboard-btn"
      >
        {isDownloading && !allDownloadsComplete
          ? 'Open Dashboard (Downloads Continue)'
          : 'Open Dashboard'}
      </Button>

      {/* Download status indicator below button */}
      {isDownloading && !allDownloadsComplete && (
        <p className="text-xs text-comqute-muted mt-3" data-testid="download-continue-note">
          Downloads will continue even after you leave this screen
        </p>
      )}
    </motion.div>
  );
}
