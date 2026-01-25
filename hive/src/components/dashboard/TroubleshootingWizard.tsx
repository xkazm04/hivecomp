import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useNetworkHealthStore } from '@/stores';
import type { TroubleshootingStep } from '@/types/network-health';

/** Step status icon */
function StepStatusIcon({ result }: { result: TroubleshootingStep['result'] }) {
  const iconMap = {
    pending: '○',
    success: '✓',
    failed: '✗',
    skipped: '—',
  };

  const colorMap = {
    pending: 'text-gray-400',
    success: 'text-green-400',
    failed: 'text-red-400',
    skipped: 'text-gray-500',
  };

  return <span className={`text-fluid-lg ${colorMap[result]}`}>{iconMap[result]}</span>;
}

/** Individual troubleshooting step */
function TroubleshootingStepItem({
  step,
  isActive,
  onRunStep,
  isRunning,
}: {
  step: TroubleshootingStep;
  isActive: boolean;
  onRunStep: (stepId: string) => Promise<void>;
  isRunning: boolean;
}) {
  const [localRunning, setLocalRunning] = useState(false);

  const handleRun = async () => {
    setLocalRunning(true);
    try {
      await onRunStep(step.id);
    } finally {
      setLocalRunning(false);
    }
  };

  const bgClass = isActive
    ? 'bg-hive-surface border-hive-accent'
    : step.completed
      ? 'bg-hive-surface/50 border-hive-border'
      : 'bg-hive-surface/30 border-hive-border/50';

  return (
    <div
      className={`p-3 rounded-lg border transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] ${bgClass}`}
      data-testid={`troubleshoot-step-${step.id}`}
    >
      <div className="flex items-start gap-density-sm">
        {/* Status icon */}
        <div className="flex-shrink-0 mt-0.5">
          {localRunning ? <Spinner size="sm" /> : <StepStatusIcon result={step.result} />}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <h4 className="text-fluid-sm font-medium text-white">{step.title}</h4>
          <p className="text-fluid-xs text-gray-400 mt-0.5">{step.description}</p>

          {/* Result message */}
          {step.resultMessage && (
            <p
              className={`text-fluid-xs mt-2 ${
                step.result === 'success'
                  ? 'text-green-400'
                  : step.result === 'failed'
                    ? 'text-red-400'
                    : 'text-gray-500'
              }`}
            >
              {step.resultMessage}
            </p>
          )}
        </div>

        {/* Action button */}
        {!step.completed && isActive && (
          <Button
            size="sm"
            variant={step.actionType === 'automatic' ? 'primary' : 'secondary'}
            onClick={handleRun}
            disabled={isRunning || localRunning}
            data-testid={`troubleshoot-run-${step.id}`}
          >
            {localRunning ? <Spinner size="sm" /> : step.actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Firewall instructions modal content */
function FirewallInstructions({ onClose }: { onClose: () => void }) {
  return (
    <div className="space-y-density-md">
      <h3 className="text-fluid-lg font-semibold text-white">Firewall Configuration</h3>

      <div className="space-y-density-sm">
        <div>
          <h4 className="text-fluid-sm font-medium text-gray-300">Windows Firewall</h4>
          <ol className="text-fluid-xs text-gray-400 mt-1 space-y-1 list-decimal list-inside">
            <li>Open Windows Security</li>
            <li>Click "Firewall & network protection"</li>
            <li>Click "Allow an app through firewall"</li>
            <li>Click "Change settings" and then "Allow another app"</li>
            <li>Browse to the Comqute application and add it</li>
            <li>Ensure both "Private" and "Public" are checked</li>
          </ol>
        </div>

        <div>
          <h4 className="text-fluid-sm font-medium text-gray-300">Required Ports</h4>
          <ul className="text-fluid-xs text-gray-400 mt-1 space-y-1">
            <li>
              • <strong>Port 443</strong> - HTTPS (outbound)
            </li>
            <li>
              • <strong>Port 8000</strong> - Coordinator API (outbound)
            </li>
            <li>
              • <strong>Port 8080</strong> - WebSocket (outbound)
            </li>
          </ul>
        </div>

        <div className="p-2 bg-yellow-900/20 rounded-lg border border-yellow-700/50">
          <p className="text-fluid-xs text-yellow-300">
            <strong>Note:</strong> If you're behind a corporate firewall or VPN, contact your IT
            department to ensure these ports are not blocked.
          </p>
        </div>
      </div>

      <Button
        variant="secondary"
        onClick={onClose}
        className="w-full"
        data-testid="firewall-instructions-close"
      >
        Close
      </Button>
    </div>
  );
}

export function TroubleshootingWizard() {
  const {
    troubleshootingWizard,
    closeTroubleshootingWizard,
    setTroubleshootingStep,
    completeTroubleshootingStep,
    resetTroubleshooting,
    runDiagnostics,
    runSpeedTest,
    pingCoordinator,
  } = useNetworkHealthStore();

  const { isOpen, currentStepIndex, steps, issue } = troubleshootingWizard;
  const [showFirewallInstructions, setShowFirewallInstructions] = useState(false);
  const [overallRunning, setOverallRunning] = useState(false);

  if (!isOpen) return null;

  // Run a single step
  const runStep = async (stepId: string) => {
    const stepIndex = steps.findIndex((s) => s.id === stepId);
    if (stepIndex === -1) return;

    try {
      switch (stepId) {
        case 'check-internet': {
          // Simple internet check - try to reach google
          try {
            await fetch('https://www.google.com', { mode: 'no-cors' });
            completeTroubleshootingStep(stepIndex, 'success', 'Internet connection is working');
          } catch {
            completeTroubleshootingStep(stepIndex, 'failed', 'Cannot reach the internet');
          }
          break;
        }

        case 'dns-resolution': {
          try {
            const result = await runDiagnostics();
            const dnsOk = result.dnsResolution?.every((r) => r.resolved) ?? false;
            if (dnsOk) {
              completeTroubleshootingStep(stepIndex, 'success', 'DNS resolution is working');
            } else {
              completeTroubleshootingStep(
                stepIndex,
                'failed',
                'DNS resolution failed. Try changing DNS server.'
              );
            }
          } catch {
            completeTroubleshootingStep(stepIndex, 'failed', 'DNS test failed');
          }
          break;
        }

        case 'coordinator-reachability': {
          try {
            const latency = await pingCoordinator();
            completeTroubleshootingStep(
              stepIndex,
              'success',
              `Coordinator reachable (${latency}ms)`
            );
          } catch (error) {
            completeTroubleshootingStep(
              stepIndex,
              'failed',
              `Cannot reach coordinator: ${String(error)}`
            );
          }
          break;
        }

        case 'firewall-check': {
          setShowFirewallInstructions(true);
          completeTroubleshootingStep(stepIndex, 'success', 'Review firewall instructions above');
          break;
        }

        case 'port-check': {
          try {
            const result = await runDiagnostics();
            const portsOk =
              result.portChecks?.filter((p) => p.required).every((p) => p.status === 'open') ??
              false;
            if (portsOk) {
              completeTroubleshootingStep(
                stepIndex,
                'success',
                'All required ports are accessible'
              );
            } else {
              const blocked =
                result.portChecks?.filter((p) => p.required && p.status !== 'open') ?? [];
              completeTroubleshootingStep(
                stepIndex,
                'failed',
                `Blocked ports: ${blocked.map((p) => p.port).join(', ')}`
              );
            }
          } catch {
            completeTroubleshootingStep(stepIndex, 'failed', 'Port check failed');
          }
          break;
        }

        case 'speed-test': {
          try {
            const result = await runSpeedTest();
            const uploadOk = result.uploadMbps >= 1;
            if (uploadOk) {
              completeTroubleshootingStep(
                stepIndex,
                'success',
                `Upload: ${result.uploadMbps.toFixed(1)} Mbps, Download: ${result.downloadMbps.toFixed(1)} Mbps`
              );
            } else {
              completeTroubleshootingStep(
                stepIndex,
                'failed',
                `Upload speed too slow (${result.uploadMbps.toFixed(1)} Mbps). Need at least 1 Mbps.`
              );
            }
          } catch {
            completeTroubleshootingStep(stepIndex, 'failed', 'Speed test failed');
          }
          break;
        }

        default:
          completeTroubleshootingStep(stepIndex, 'skipped', 'Unknown step');
      }
    } catch (error) {
      completeTroubleshootingStep(stepIndex, 'failed', String(error));
    }

    // Move to next step if successful
    if (stepIndex < steps.length - 1) {
      setTroubleshootingStep(stepIndex + 1);
    }
  };

  // Run all steps automatically
  const runAllSteps = async () => {
    setOverallRunning(true);
    for (let i = 0; i < steps.length; i++) {
      if (!steps[i].completed) {
        setTroubleshootingStep(i);
        await runStep(steps[i].id);
        // Small delay between steps
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    setOverallRunning(false);
  };

  // Count completed/failed
  const completedCount = steps.filter((s) => s.completed).length;
  const failedCount = steps.filter((s) => s.result === 'failed').length;
  const allComplete = completedCount === steps.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div
        className="w-full max-w-lg max-h-[90vh] bg-hive-card rounded-xl border border-hive-border shadow-2xl overflow-hidden flex flex-col"
        data-testid="troubleshooting-wizard"
      >
        {/* Header */}
        <div className="p-4 border-b border-hive-border">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-fluid-lg font-semibold text-white">Network Troubleshooter</h2>
              {issue && <p className="text-fluid-sm text-red-400 mt-0.5">{issue}</p>}
            </div>
            {/* Close button - min 44x44px touch target for WCAG 2.1 AAA */}
            <button
              onClick={closeTroubleshootingWizard}
              className="min-w-11 min-h-11 p-2.5 rounded transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] hover:bg-hive-surface hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan flex items-center justify-center"
              data-testid="troubleshoot-close-btn"
              aria-label="Close troubleshooter"
            >
              <svg
                className="w-5 h-5 text-gray-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          {/* Progress */}
          <div className="mt-3 flex items-center gap-density-xs">
            <div className="flex-1 h-1.5 bg-hive-surface rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  failedCount > 0 ? 'bg-yellow-500' : 'bg-green-500'
                }`}
                style={{ width: `${(completedCount / steps.length) * 100}%` }}
              />
            </div>
            <span className="text-fluid-xs text-gray-400">
              {completedCount}/{steps.length}
            </span>
          </div>
        </div>

        {/* Steps list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-density-xs">
          {showFirewallInstructions ? (
            <FirewallInstructions onClose={() => setShowFirewallInstructions(false)} />
          ) : (
            steps.map((step, idx) => (
              <TroubleshootingStepItem
                key={step.id}
                step={step}
                isActive={idx === currentStepIndex}
                onRunStep={runStep}
                isRunning={overallRunning}
              />
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-hive-border">
          {allComplete ? (
            <div className="space-y-density-sm">
              {failedCount > 0 ? (
                <div className="p-2 bg-yellow-900/20 rounded-lg border border-yellow-700/50">
                  <p className="text-fluid-sm text-yellow-300">
                    {failedCount} issue{failedCount > 1 ? 's' : ''} found. Review the failed steps
                    above for suggestions.
                  </p>
                </div>
              ) : (
                <div className="p-2 bg-green-900/20 rounded-lg border border-green-700/50">
                  <p className="text-fluid-sm text-green-300">
                    All tests passed! Your network connection appears to be healthy.
                  </p>
                </div>
              )}
              <div className="flex gap-density-xs">
                <Button
                  variant="ghost"
                  onClick={resetTroubleshooting}
                  className="flex-1"
                  data-testid="troubleshoot-reset-btn"
                >
                  Run Again
                </Button>
                <Button
                  variant="primary"
                  onClick={closeTroubleshootingWizard}
                  className="flex-1"
                  data-testid="troubleshoot-done-btn"
                >
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-density-xs">
              <Button
                variant="ghost"
                onClick={closeTroubleshootingWizard}
                className="flex-1"
                data-testid="troubleshoot-cancel-btn"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={runAllSteps}
                disabled={overallRunning}
                className="flex-1"
                data-testid="troubleshoot-runall-btn"
              >
                {overallRunning ? (
                  <>
                    <Spinner size="sm" />
                    <span className="ml-2">Running...</span>
                  </>
                ) : (
                  'Run All Tests'
                )}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
