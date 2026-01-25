/**
 * Smart defaults for GPU constraint settings based on detected GPU model.
 * Provides safe, recommended values with explanations for users.
 */

import type { GpuDevice, GpuVendor } from '@/types/gpu';

/**
 * GPU specifications for smart default calculation
 */
export interface GpuSpecs {
  /** Maximum safe operating temperature (Celsius) */
  maxSafeTemp: number;
  /** Recommended temperature limit for longevity (Celsius) */
  recommendedTempLimit: number;
  /** Total VRAM in MB */
  totalVramMb: number;
  /** Recommended VRAM percentage to leave free for system */
  recommendedVramFreePercent: number;
  /** GPU TDP/Power limit in watts (if known) */
  tdpWatts: number | null;
  /** Architecture generation for context */
  architecture: string;
}

/**
 * Smart default settings with explanations
 */
export interface SmartDefaults {
  /** Temperature settings */
  temperature: {
    /** Recommended limit in Celsius */
    limit: number;
    /** Hard maximum safe limit */
    hardMax: number;
    /** Explanation for the user */
    explanation: string;
  };
  /** VRAM settings */
  vram: {
    /** Recommended max VRAM percentage to use */
    maxPercent: number;
    /** Minimum free VRAM in MB to maintain */
    minFreeMb: number;
    /** Explanation for the user */
    explanation: string;
  };
  /** GPU utilization settings */
  gpuUtilization: {
    /** Recommended max utilization percentage */
    maxPercent: number;
    /** Explanation for the user */
    explanation: string;
  };
  /** Bandwidth settings */
  bandwidth: {
    /** Recommended bandwidth cap in Mbps (null = unlimited) */
    capMbps: number | null;
    /** Explanation for the user */
    explanation: string;
  };
  /** Grace period settings */
  gracePeriod: {
    /** Recommended grace period in seconds */
    seconds: number;
    /** Explanation for the user */
    explanation: string;
  };
}

/**
 * Known GPU models with their specifications.
 * Data sourced from manufacturer specifications.
 */
const GPU_SPECS_DATABASE: Record<string, GpuSpecs> = {
  // NVIDIA GeForce RTX 40 series
  'RTX 4090': {
    maxSafeTemp: 90,
    recommendedTempLimit: 80,
    totalVramMb: 24576,
    recommendedVramFreePercent: 10,
    tdpWatts: 450,
    architecture: 'Ada Lovelace',
  },
  'RTX 4080 SUPER': {
    maxSafeTemp: 90,
    recommendedTempLimit: 80,
    totalVramMb: 16384,
    recommendedVramFreePercent: 10,
    tdpWatts: 320,
    architecture: 'Ada Lovelace',
  },
  'RTX 4080': {
    maxSafeTemp: 90,
    recommendedTempLimit: 80,
    totalVramMb: 16384,
    recommendedVramFreePercent: 10,
    tdpWatts: 320,
    architecture: 'Ada Lovelace',
  },
  'RTX 4070 Ti SUPER': {
    maxSafeTemp: 90,
    recommendedTempLimit: 79,
    totalVramMb: 16384,
    recommendedVramFreePercent: 10,
    tdpWatts: 285,
    architecture: 'Ada Lovelace',
  },
  'RTX 4070 Ti': {
    maxSafeTemp: 90,
    recommendedTempLimit: 79,
    totalVramMb: 12288,
    recommendedVramFreePercent: 10,
    tdpWatts: 285,
    architecture: 'Ada Lovelace',
  },
  'RTX 4070 SUPER': {
    maxSafeTemp: 90,
    recommendedTempLimit: 78,
    totalVramMb: 12288,
    recommendedVramFreePercent: 10,
    tdpWatts: 220,
    architecture: 'Ada Lovelace',
  },
  'RTX 4070': {
    maxSafeTemp: 90,
    recommendedTempLimit: 78,
    totalVramMb: 12288,
    recommendedVramFreePercent: 10,
    tdpWatts: 200,
    architecture: 'Ada Lovelace',
  },
  'RTX 4060 Ti': {
    maxSafeTemp: 90,
    recommendedTempLimit: 77,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 160,
    architecture: 'Ada Lovelace',
  },
  'RTX 4060': {
    maxSafeTemp: 90,
    recommendedTempLimit: 77,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 115,
    architecture: 'Ada Lovelace',
  },

  // NVIDIA GeForce RTX 30 series
  'RTX 3090 Ti': {
    maxSafeTemp: 92,
    recommendedTempLimit: 80,
    totalVramMb: 24576,
    recommendedVramFreePercent: 10,
    tdpWatts: 450,
    architecture: 'Ampere',
  },
  'RTX 3090': {
    maxSafeTemp: 92,
    recommendedTempLimit: 80,
    totalVramMb: 24576,
    recommendedVramFreePercent: 10,
    tdpWatts: 350,
    architecture: 'Ampere',
  },
  'RTX 3080 Ti': {
    maxSafeTemp: 91,
    recommendedTempLimit: 78,
    totalVramMb: 12288,
    recommendedVramFreePercent: 10,
    tdpWatts: 350,
    architecture: 'Ampere',
  },
  'RTX 3080': {
    maxSafeTemp: 93,
    recommendedTempLimit: 75,
    totalVramMb: 10240,
    recommendedVramFreePercent: 12,
    tdpWatts: 320,
    architecture: 'Ampere',
  },
  'RTX 3070 Ti': {
    maxSafeTemp: 93,
    recommendedTempLimit: 75,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 290,
    architecture: 'Ampere',
  },
  'RTX 3070': {
    maxSafeTemp: 93,
    recommendedTempLimit: 75,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 220,
    architecture: 'Ampere',
  },
  'RTX 3060 Ti': {
    maxSafeTemp: 93,
    recommendedTempLimit: 75,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 200,
    architecture: 'Ampere',
  },
  'RTX 3060': {
    maxSafeTemp: 93,
    recommendedTempLimit: 75,
    totalVramMb: 12288,
    recommendedVramFreePercent: 12,
    tdpWatts: 170,
    architecture: 'Ampere',
  },

  // NVIDIA GeForce RTX 20 series
  'RTX 2080 Ti': {
    maxSafeTemp: 89,
    recommendedTempLimit: 73,
    totalVramMb: 11264,
    recommendedVramFreePercent: 12,
    tdpWatts: 250,
    architecture: 'Turing',
  },
  'RTX 2080 SUPER': {
    maxSafeTemp: 89,
    recommendedTempLimit: 73,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 250,
    architecture: 'Turing',
  },
  'RTX 2080': {
    maxSafeTemp: 89,
    recommendedTempLimit: 73,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 215,
    architecture: 'Turing',
  },
  'RTX 2070 SUPER': {
    maxSafeTemp: 89,
    recommendedTempLimit: 73,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 215,
    architecture: 'Turing',
  },
  'RTX 2070': {
    maxSafeTemp: 89,
    recommendedTempLimit: 73,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 175,
    architecture: 'Turing',
  },
  'RTX 2060 SUPER': {
    maxSafeTemp: 89,
    recommendedTempLimit: 73,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 175,
    architecture: 'Turing',
  },
  'RTX 2060': {
    maxSafeTemp: 89,
    recommendedTempLimit: 73,
    totalVramMb: 6144,
    recommendedVramFreePercent: 15,
    tdpWatts: 160,
    architecture: 'Turing',
  },

  // AMD Radeon RX 7000 series
  'RX 7900 XTX': {
    maxSafeTemp: 110,
    recommendedTempLimit: 85,
    totalVramMb: 24576,
    recommendedVramFreePercent: 10,
    tdpWatts: 355,
    architecture: 'RDNA 3',
  },
  'RX 7900 XT': {
    maxSafeTemp: 110,
    recommendedTempLimit: 85,
    totalVramMb: 20480,
    recommendedVramFreePercent: 10,
    tdpWatts: 315,
    architecture: 'RDNA 3',
  },
  'RX 7800 XT': {
    maxSafeTemp: 110,
    recommendedTempLimit: 83,
    totalVramMb: 16384,
    recommendedVramFreePercent: 10,
    tdpWatts: 263,
    architecture: 'RDNA 3',
  },
  'RX 7700 XT': {
    maxSafeTemp: 110,
    recommendedTempLimit: 83,
    totalVramMb: 12288,
    recommendedVramFreePercent: 12,
    tdpWatts: 245,
    architecture: 'RDNA 3',
  },
  'RX 7600': {
    maxSafeTemp: 110,
    recommendedTempLimit: 80,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 165,
    architecture: 'RDNA 3',
  },

  // AMD Radeon RX 6000 series
  'RX 6900 XT': {
    maxSafeTemp: 110,
    recommendedTempLimit: 83,
    totalVramMb: 16384,
    recommendedVramFreePercent: 10,
    tdpWatts: 300,
    architecture: 'RDNA 2',
  },
  'RX 6800 XT': {
    maxSafeTemp: 110,
    recommendedTempLimit: 83,
    totalVramMb: 16384,
    recommendedVramFreePercent: 10,
    tdpWatts: 300,
    architecture: 'RDNA 2',
  },
  'RX 6800': {
    maxSafeTemp: 110,
    recommendedTempLimit: 83,
    totalVramMb: 16384,
    recommendedVramFreePercent: 10,
    tdpWatts: 250,
    architecture: 'RDNA 2',
  },
  'RX 6700 XT': {
    maxSafeTemp: 110,
    recommendedTempLimit: 80,
    totalVramMb: 12288,
    recommendedVramFreePercent: 12,
    tdpWatts: 230,
    architecture: 'RDNA 2',
  },
  'RX 6600 XT': {
    maxSafeTemp: 110,
    recommendedTempLimit: 80,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 160,
    architecture: 'RDNA 2',
  },
  'RX 6600': {
    maxSafeTemp: 110,
    recommendedTempLimit: 80,
    totalVramMb: 8192,
    recommendedVramFreePercent: 12,
    tdpWatts: 132,
    architecture: 'RDNA 2',
  },
};

/**
 * Find the best matching GPU specs from the database
 */
function findGpuSpecs(gpuName: string): GpuSpecs | null {
  const normalizedName = gpuName.toUpperCase();

  // Try exact match first
  for (const [key, specs] of Object.entries(GPU_SPECS_DATABASE)) {
    if (normalizedName.includes(key.toUpperCase())) {
      return specs;
    }
  }

  return null;
}

/**
 * Get default specs for unknown GPUs based on vendor
 */
function getDefaultSpecs(vendor: GpuVendor, vramMb: number): GpuSpecs {
  switch (vendor) {
    case 'nvidia':
      return {
        maxSafeTemp: 90,
        recommendedTempLimit: 75,
        totalVramMb: vramMb,
        recommendedVramFreePercent: 12,
        tdpWatts: null,
        architecture: 'Unknown NVIDIA',
      };
    case 'amd':
      return {
        maxSafeTemp: 110,
        recommendedTempLimit: 83,
        totalVramMb: vramMb,
        recommendedVramFreePercent: 12,
        tdpWatts: null,
        architecture: 'Unknown AMD',
      };
    case 'intel':
      return {
        maxSafeTemp: 95,
        recommendedTempLimit: 80,
        totalVramMb: vramMb,
        recommendedVramFreePercent: 15,
        tdpWatts: null,
        architecture: 'Intel Arc',
      };
    default:
      return {
        maxSafeTemp: 85,
        recommendedTempLimit: 70,
        totalVramMb: vramMb,
        recommendedVramFreePercent: 15,
        tdpWatts: null,
        architecture: 'Unknown',
      };
  }
}

/**
 * Extract the GPU model name for display (e.g., "RTX 3080" from full name)
 */
export function getGpuModelName(device: GpuDevice): string {
  const name = device.name;

  // Try to find matching model from database
  for (const key of Object.keys(GPU_SPECS_DATABASE)) {
    if (name.toUpperCase().includes(key.toUpperCase())) {
      return key;
    }
  }

  // Fallback: try to extract model number
  const rtxMatch = name.match(/RTX\s*\d{4}(?:\s*Ti)?(?:\s*SUPER)?/i);
  if (rtxMatch) return rtxMatch[0].toUpperCase();

  const gtxMatch = name.match(/GTX\s*\d{4}(?:\s*Ti)?/i);
  if (gtxMatch) return gtxMatch[0].toUpperCase();

  const rxMatch = name.match(/RX\s*\d{4}(?:\s*XT)?(?:\s*XTX)?/i);
  if (rxMatch) return rxMatch[0].toUpperCase();

  const arcMatch = name.match(/Arc\s*A\d{3,4}/i);
  if (arcMatch) return arcMatch[0];

  return 'your GPU';
}

/**
 * Calculate smart defaults based on detected GPU
 */
export function getSmartDefaults(device: GpuDevice | null): SmartDefaults {
  // Default values for when no GPU is detected
  if (!device) {
    return getGenericDefaults();
  }

  // Try to find specific GPU specs
  const specs = findGpuSpecs(device.name) || getDefaultSpecs(device.vendor, device.vramTotalMb);
  const gpuModel = getGpuModelName(device);

  // Calculate VRAM values
  const actualVram = device.vramTotalMb;
  const minFreeVram = Math.round(actualVram * (specs.recommendedVramFreePercent / 100));
  const maxVramPercent = 100 - specs.recommendedVramFreePercent;

  return {
    temperature: {
      limit: specs.recommendedTempLimit,
      hardMax: specs.maxSafeTemp,
      explanation: `Your ${gpuModel} safely operates up to ${specs.maxSafeTemp}°C. We recommend ${specs.recommendedTempLimit}°C to extend GPU lifespan and maintain consistent performance.`,
    },
    vram: {
      maxPercent: maxVramPercent,
      minFreeMb: minFreeVram,
      explanation: `Your ${gpuModel} has ${(actualVram / 1024).toFixed(0)}GB VRAM. Keeping ${specs.recommendedVramFreePercent}% free (${(minFreeVram / 1024).toFixed(1)}GB) ensures smooth operation alongside other applications.`,
    },
    gpuUtilization: {
      maxPercent: 95,
      explanation: `Allows near-full GPU utilization while reserving resources for system tasks. Your ${gpuModel} can safely run at high utilization during inference work.`,
    },
    bandwidth: {
      capMbps: null,
      explanation:
        'No bandwidth limit by default. Set a cap if you need to reserve bandwidth for other activities like streaming or gaming.',
    },
    gracePeriod: {
      seconds: 30,
      explanation:
        'Time to wait before pausing work when constraints are violated. Allows brief temperature spikes without interrupting jobs.',
    },
  };
}

/**
 * Generic defaults when GPU is unknown
 */
function getGenericDefaults(): SmartDefaults {
  return {
    temperature: {
      limit: 75,
      hardMax: 90,
      explanation:
        'Conservative temperature limit that works well for most GPUs. Adjust based on your specific GPU model.',
    },
    vram: {
      maxPercent: 85,
      minFreeMb: 2048,
      explanation:
        'Keeps 15% VRAM free for system use. Adjust if you run memory-intensive applications alongside Hive.',
    },
    gpuUtilization: {
      maxPercent: 95,
      explanation:
        'Allows high GPU utilization while reserving capacity for system tasks. Safe for most workloads.',
    },
    bandwidth: {
      capMbps: null,
      explanation:
        'No bandwidth limit by default. Set a cap if you need to reserve bandwidth for other activities.',
    },
    gracePeriod: {
      seconds: 30,
      explanation:
        'Time to wait before pausing work when constraints are violated. Allows brief spikes without interruption.',
    },
  };
}

/**
 * Check if current settings match recommended defaults
 */
export interface SettingsComparison {
  temperatureLimit: { current: number; recommended: number; isRecommended: boolean };
  maxVramPercent: { current: number; recommended: number; isRecommended: boolean };
  maxGpuPercent: { current: number; recommended: number; isRecommended: boolean };
  bandwidthCap: { current: number | null; recommended: number | null; isRecommended: boolean };
  gracePeriod: { current: number; recommended: number; isRecommended: boolean };
}

export function compareWithDefaults(
  currentSettings: {
    temperatureLimit: number;
    maxVramPercent: number;
    maxGpuPercent: number;
    bandwidthCapMbps: number | null;
    gracePeriodSeconds: number;
  },
  defaults: SmartDefaults
): SettingsComparison {
  return {
    temperatureLimit: {
      current: currentSettings.temperatureLimit,
      recommended: defaults.temperature.limit,
      isRecommended: currentSettings.temperatureLimit === defaults.temperature.limit,
    },
    maxVramPercent: {
      current: currentSettings.maxVramPercent,
      recommended: defaults.vram.maxPercent,
      isRecommended: currentSettings.maxVramPercent === defaults.vram.maxPercent,
    },
    maxGpuPercent: {
      current: currentSettings.maxGpuPercent,
      recommended: defaults.gpuUtilization.maxPercent,
      isRecommended: currentSettings.maxGpuPercent === defaults.gpuUtilization.maxPercent,
    },
    bandwidthCap: {
      current: currentSettings.bandwidthCapMbps,
      recommended: defaults.bandwidth.capMbps,
      isRecommended: currentSettings.bandwidthCapMbps === defaults.bandwidth.capMbps,
    },
    gracePeriod: {
      current: currentSettings.gracePeriodSeconds,
      recommended: defaults.gracePeriod.seconds,
      isRecommended: currentSettings.gracePeriodSeconds === defaults.gracePeriod.seconds,
    },
  };
}

/**
 * Get temperature status color based on current and limit values
 */
export function getTemperatureStatusColor(current: number, limit: number): string {
  const percentage = (current / limit) * 100;
  if (percentage >= 95) return 'text-red-400';
  if (percentage >= 85) return 'text-orange-400';
  if (percentage >= 70) return 'text-yellow-400';
  return 'text-green-400';
}

/**
 * Get a human-readable temperature status
 */
export function getTemperatureStatus(current: number, limit: number): string {
  const percentage = (current / limit) * 100;
  if (percentage >= 95) return 'Critical';
  if (percentage >= 85) return 'High';
  if (percentage >= 70) return 'Moderate';
  return 'Normal';
}
