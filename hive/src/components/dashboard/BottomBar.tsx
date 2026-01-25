import { useModelsStore } from '@/stores';

export function BottomBar() {
  const { installedModels } = useModelsStore();

  // Find active model
  const activeModel = installedModels.find((m) => m.isEnabled);
  const activeModelName = activeModel?.listing.name || 'SDXL 1.0';

  // Mock network stats
  const networkStats = {
    connectedPeers: 12847,
    isConnected: true,
  };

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
          <span className="text-xs text-status-earning">(active)</span>
        </div>
      </div>

      {/* Center - Network status */}
      <div className="flex items-center gap-density-xs">
        <span
          className={`w-2 h-2 rounded-full ${
            networkStats.isConnected ? 'bg-status-earning animate-pulse' : 'bg-status-error'
          }`}
        />
        <span className="text-comqute-text font-mono">
          {networkStats.connectedPeers.toLocaleString()}
        </span>
        <span className="text-comqute-muted">workers online</span>
      </div>

      {/* Right side - Version */}
      <div className="text-comqute-muted font-mono">v{appVersion}</div>
    </footer>
  );
}
