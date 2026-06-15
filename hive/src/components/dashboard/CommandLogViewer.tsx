import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { invoke } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';
import type { CommandLog, CommandLogFilter, CommandLogStats } from '@/types/debug';

const log = createLogger('CommandLogViewer');

interface CommandLogViewerProps {
  className?: string;
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function CommandLogViewer({ className }: CommandLogViewerProps) {
  const [logs, setLogs] = useState<CommandLog[]>([]);
  const [stats, setStats] = useState<CommandLogStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [filter, setFilter] = useState<CommandLogFilter>({
    limit: 50,
    onlyErrors: false,
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [selectedLog, setSelectedLog] = useState<CommandLog | null>(null);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Debounce search input to avoid a request storm while the user is typing.
  useEffect(() => {
    const handle = setTimeout(() => setDebouncedSearchTerm(searchTerm), 200);
    return () => clearTimeout(handle);
  }, [searchTerm]);

  const fetchLogs = useCallback(async () => {
    try {
      setIsLoading(true);
      setLogsError(null);
      const appliedFilter: CommandLogFilter = {
        ...filter,
        commandName: debouncedSearchTerm || undefined,
      };
      const result = await invoke<CommandLog[]>('get_command_history', {
        filter: appliedFilter,
      });
      setLogs(result);
    } catch (err) {
      log.error('get_command_history failed', err);
      setLogs([]);
      setLogsError(toErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [filter, debouncedSearchTerm]);

  const fetchStats = useCallback(async () => {
    try {
      setStatsError(null);
      const result = await invoke<CommandLogStats>('get_command_stats');
      setStats(result);
    } catch (err) {
      log.error('get_command_stats failed', err);
      setStats(null);
      setStatsError(toErrorMessage(err));
    }
  }, []);

  const retryAll = useCallback(() => {
    fetchLogs();
    fetchStats();
  }, [fetchLogs, fetchStats]);

  const clearLogs = async () => {
    try {
      await invoke('clear_command_history');
      setLogs([]);
      setStats(null);
      await fetchStats();
    } catch (err) {
      log.error('clear_command_history failed', err);
      setLogsError(toErrorMessage(err));
    }
  };

  useEffect(() => {
    fetchLogs();
    fetchStats();
  }, [fetchLogs, fetchStats]);

  useEffect(() => {
    if (autoRefresh) {
      const interval = setInterval(() => {
        fetchLogs();
        fetchStats();
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, fetchLogs, fetchStats]);

  const formatTimestamp = (ts: number) => {
    const date = new Date(ts);
    const timeStr = date.toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const ms = date.getMilliseconds().toString().padStart(3, '0');
    return `${timeStr}.${ms}`;
  };

  const formatDuration = (ms: number) => {
    if (ms < 1) return '<1ms';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(2)}s`;
  };

  const getDurationColor = (ms: number) => {
    if (ms < 50) return 'text-emerald-400';
    if (ms < 200) return 'text-yellow-400';
    return 'text-red-400';
  };

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span className="flex items-center gap-2">
            Command Log
            {autoRefresh && <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={autoRefresh ? 'primary' : 'secondary'}
              onClick={() => setAutoRefresh(!autoRefresh)}
              data-testid="toggle-auto-refresh-btn"
            >
              {autoRefresh ? 'Pause' : 'Auto-refresh'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={fetchLogs}
              disabled={isLoading}
              data-testid="refresh-logs-btn"
            >
              Refresh
            </Button>
            <Button size="sm" variant="ghost" onClick={clearLogs} data-testid="clear-logs-btn">
              Clear
            </Button>
          </div>
        </CardTitle>
      </CardHeader>

      <CardContent>
        {/* Error Banner */}
        {(logsError || statsError) && (
          <div
            className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-800/60 bg-red-950/40 px-3 py-2"
            role="alert"
            data-testid="command-log-error-banner"
          >
            <div className="min-w-0 flex-1">
              <div className="text-red-300 text-fluid-sm font-medium">
                Failed to load command logs
              </div>
              <div className="text-red-200/80 text-fluid-xs font-mono truncate">
                {logsError ?? statsError}
              </div>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={retryAll}
              disabled={isLoading}
              data-testid="command-log-retry-btn"
            >
              Retry
            </Button>
          </div>
        )}

        {/* Stats Overview */}
        {stats && (
          <div className="grid grid-cols-4 gap-3 mb-4">
            <div className="bg-comqute-darker rounded-lg p-3">
              <div className="text-comqute-muted text-fluid-xs mb-1">Total Commands</div>
              <div className="text-white font-mono text-fluid-lg">{stats.totalCommands}</div>
            </div>
            <div className="bg-comqute-darker rounded-lg p-3">
              <div className="text-comqute-muted text-fluid-xs mb-1">Errors</div>
              <div
                className={`font-mono text-fluid-lg ${stats.errorCount > 0 ? 'text-red-400' : 'text-emerald-400'}`}
              >
                {stats.errorCount}
              </div>
            </div>
            <div className="bg-comqute-darker rounded-lg p-3">
              <div className="text-comqute-muted text-fluid-xs mb-1">Avg Duration</div>
              <div className={`font-mono text-fluid-lg ${getDurationColor(stats.avgDurationMs)}`}>
                {formatDuration(stats.avgDurationMs)}
              </div>
            </div>
            <div className="bg-comqute-darker rounded-lg p-3">
              <div className="text-comqute-muted text-fluid-xs mb-1">Error Rate</div>
              <div
                className={`font-mono text-fluid-lg ${stats.totalCommands > 0 && stats.errorCount / stats.totalCommands > 0.1 ? 'text-red-400' : 'text-emerald-400'}`}
              >
                {stats.totalCommands > 0
                  ? ((stats.errorCount / stats.totalCommands) * 100).toFixed(1)
                  : '0'}
                %
              </div>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex items-center gap-3 mb-4">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search command name..."
            className="flex-1 bg-comqute-darker border border-comqute-border rounded-lg px-3 py-2 text-fluid-sm text-white placeholder:text-comqute-muted focus:outline-none focus:border-comqute-cyan/50"
            data-testid="command-search-input"
          />
          <label className="flex items-center gap-2 text-fluid-sm text-comqute-muted cursor-pointer">
            <input
              type="checkbox"
              checked={filter.onlyErrors}
              onChange={(e) => setFilter({ ...filter, onlyErrors: e.target.checked })}
              className="rounded"
              data-testid="only-errors-checkbox"
            />
            Errors only
          </label>
          <select
            value={filter.limit || 50}
            onChange={(e) => setFilter({ ...filter, limit: parseInt(e.target.value) })}
            className="bg-comqute-darker border border-comqute-border rounded-lg px-3 py-2 text-fluid-sm text-white"
            data-testid="limit-select"
          >
            <option value={25}>25 logs</option>
            <option value={50}>50 logs</option>
            <option value={100}>100 logs</option>
            <option value={200}>200 logs</option>
          </select>
        </div>

        {/* Log List */}
        <div className="bg-comqute-darker rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-fluid-sm">
              <thead>
                <tr className="text-comqute-muted text-fluid-xs border-b border-comqute-border">
                  <th className="px-3 py-2 text-left">Time</th>
                  <th className="px-3 py-2 text-left">Request ID</th>
                  <th className="px-3 py-2 text-left">Command</th>
                  <th className="px-3 py-2 text-left">Duration</th>
                  <th className="px-3 py-2 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                <AnimatePresence>
                  {logs.map((log, index) => (
                    <motion.tr
                      key={`${log.requestId}-${index}`}
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      className={`border-b border-comqute-border/50 cursor-pointer hover:bg-comqute-dark/50 ${
                        selectedLog?.requestId === log.requestId ? 'bg-comqute-dark' : ''
                      }`}
                      onClick={() => setSelectedLog(log)}
                      data-testid={`log-row-${log.requestId}`}
                    >
                      <td className="px-3 py-2 font-mono text-comqute-muted text-fluid-xs">
                        {formatTimestamp(log.startedAt)}
                      </td>
                      <td className="px-3 py-2 font-mono text-comqute-cyan text-fluid-xs">
                        {log.requestId}
                      </td>
                      <td className="px-3 py-2 font-mono text-white">{log.commandName}</td>
                      <td className={`px-3 py-2 font-mono ${getDurationColor(log.durationMs)}`}>
                        {formatDuration(log.durationMs)}
                      </td>
                      <td className="px-3 py-2">
                        {log.success ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                            OK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-400">
                            <span className="w-1.5 h-1.5 bg-red-400 rounded-full" />
                            Error
                          </span>
                        )}
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>

          {logs.length === 0 && (
            <div className="text-center py-8 text-comqute-muted">
              {isLoading ? 'Loading...' : 'No command logs yet'}
            </div>
          )}
        </div>

        {/* Selected Log Details */}
        <AnimatePresence>
          {selectedLog && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-4 bg-comqute-darker rounded-lg p-4"
            >
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-white font-medium">Command Details</h4>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedLog(null)}
                  data-testid="close-details-btn"
                >
                  Close
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-fluid-sm">
                <div>
                  <div className="text-comqute-muted mb-1">Request ID</div>
                  <div className="font-mono text-comqute-cyan">{selectedLog.requestId}</div>
                </div>
                <div>
                  <div className="text-comqute-muted mb-1">Command</div>
                  <div className="font-mono text-white">{selectedLog.commandName}</div>
                </div>
                <div>
                  <div className="text-comqute-muted mb-1">Started At</div>
                  <div className="font-mono text-white">
                    {new Date(selectedLog.startedAt).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-comqute-muted mb-1">Duration</div>
                  <div className={`font-mono ${getDurationColor(selectedLog.durationMs)}`}>
                    {formatDuration(selectedLog.durationMs)}
                  </div>
                </div>
              </div>

              {selectedLog.arguments && (
                <div className="mt-4">
                  <div className="text-comqute-muted mb-1 text-fluid-sm">Arguments</div>
                  <pre className="bg-comqute-dark rounded p-3 text-fluid-xs font-mono text-white overflow-x-auto">
                    {JSON.stringify(JSON.parse(selectedLog.arguments), null, 2)}
                  </pre>
                </div>
              )}

              {selectedLog.error && (
                <div className="mt-4">
                  <div className="text-red-400 mb-1 text-fluid-sm">Error</div>
                  <pre className="bg-red-950/30 border border-red-800/50 rounded p-3 text-fluid-xs font-mono text-red-300 overflow-x-auto">
                    {selectedLog.error}
                  </pre>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Top Commands (from stats) */}
        {stats && stats.topCommands.length > 0 && (
          <div className="mt-4">
            <h4 className="text-comqute-muted text-fluid-sm mb-2">Most Called Commands</h4>
            <div className="flex flex-wrap gap-2">
              {stats.topCommands.map(([name, count]) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 bg-comqute-darker px-2 py-1 rounded text-fluid-xs"
                >
                  <span className="font-mono text-white">{name}</span>
                  <span className="text-comqute-muted">({count})</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
