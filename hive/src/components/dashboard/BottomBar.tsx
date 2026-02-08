import { useModelsStore, useConnectionStore } from '@/stores';

export function BottomBar() {
  const { installedModels } = useModelsStore();
  const connectionStatus = useConnectionStore((s) => s.connectionStatus);

  // Find active model
  const activeModel = installedModels.find((m) => m.isEnabled);
  const activeModelName = activeModel?.listing.name || 'No model';

  const isConnected = connectionStatus === 'connected';
  const appVersion = '1.0.0-beta';

  return (
    <footer
      className="h-10 bg-comqute-darker border-t border-comqute-border flex items-center justify-between px-4 text-sm"
      role="contentinfo"
      aria-label="Application status bar"
    >
      {/* Left side - Active model */}
      <div className="flex items-center gap-density-md">
        <div className="flex items-center gap-density-xs">
          <span className="text-comqute-muted">Model:</span>
          <span className="text-comqute-text font-mono">{activeModelName}</span>
          {activeModel && <span className="text-xs text-status-earning">(active)</span>}
        </div>
      </div>

      {/* Center - Network status */}
      <div className="flex items-center gap-density-xs">
        <span
          className={`w-2 h-2 rounded-full ${
            isConnected ? 'bg-status-earning animate-pulse' : 'bg-status-error'
          }`}
        />
        <span className="text-comqute-text font-mono">
          {isConnected ? 'Connected' : connectionStatus}
        </span>
        <span className="text-comqute-muted">to coordinator</span>
      </div>

      {/* Right side - Version */}
      <div className="text-comqute-muted font-mono">v{appVersion}</div>
    </footer>
  );
}
