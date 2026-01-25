// Debug and tracing types for command log viewer

export interface CommandLog {
  requestId: string;
  commandName: string;
  arguments: string | null;
  startedAt: number;
  durationMs: number;
  success: boolean;
  error: string | null;
  level: string;
}

export interface CommandLogFilter {
  commandName?: string;
  onlyErrors?: boolean;
  minDurationMs?: number;
  limit?: number;
  since?: number;
}

export interface CommandLogStats {
  totalCommands: number;
  errorCount: number;
  avgDurationMs: number;
  slowestCommands: CommandLog[];
  topCommands: [string, number][];
}
