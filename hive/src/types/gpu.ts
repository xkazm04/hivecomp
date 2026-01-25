export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'unknown';

export interface GpuDevice {
  id: string;
  name: string;
  vendor: GpuVendor;
  vramTotalMb: number;
  vramUsedMb: number;
  computeCapability: string | null;
  driverVersion: string;
  pciBusId: string | null;
}

export interface GpuStats {
  gpuId: string;
  temperatureCelsius: number;
  utilizationPercent: number;
  memoryUtilizationPercent: number;
  vramUsedMb: number;
  vramFreeMb: number;
  fanSpeedPercent: number | null;
  powerDrawWatts: number | null;
  powerLimitWatts: number | null;
  timestamp: number;
}

export interface GpuCapabilityReport {
  gpuId: string;
  canRunSd15: boolean;
  canRunSdxl: boolean;
  canRunFlux: boolean;
  recommendedModels: string[];
  performanceScore: number;
  estimatedEarningsDaily: number | null;
}

export interface BenchmarkResult {
  gpuId: string;
  modelId: string;
  avgGenerationTimeMs: number;
  imagesPerHour: number;
  performanceScore: number;
  completedAt: number;
}
