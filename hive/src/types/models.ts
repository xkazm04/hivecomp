export interface ModelListing {
  id: string;
  name: string;
  description: string;
  version: string;
  sizeBytes: number;
  minVramMb: number;
  tags: string[];
  popularityScore: number;
  earningsMultiplier: number;
  downloadUrl: string;
  checksumSha256: string;
}

export interface InstalledModel {
  listing: ModelListing;
  localPath: string;
  installedAt: number;
  lastUsed: number | null;
  jobsCompleted: number;
  isEnabled: boolean;
  verified: boolean;
}

export interface DownloadProgress {
  modelId: string;
  bytesDownloaded: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
}

export type DownloadState =
  | { type: 'queued' }
  | { type: 'downloading'; progress: DownloadProgress }
  | { type: 'verifying' }
  | { type: 'completed' }
  | { type: 'failed'; error: string }
  | { type: 'cancelled' };
