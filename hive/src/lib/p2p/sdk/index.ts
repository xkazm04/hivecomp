/**
 * GPU Hive P2P Developer SDK
 *
 * TypeScript SDK for developers to submit jobs and receive results via P2P.
 *
 * @example
 * ```typescript
 * import { GPUHiveClient } from '@gpuhive/sdk';
 *
 * const client = new GPUHiveClient({
 *   apiKey: 'sk_live_xxx',
 *   coordinatorUrl: 'https://api.gpuhive.io',
 * });
 *
 * const job = await client.generate({
 *   model: 'sdxl-turbo',
 *   prompt: 'a cyberpunk cityscape at night',
 *   width: 1024,
 *   height: 1024,
 * });
 *
 * job.on('progress', (progress) => {
 *   console.log(`${progress.stage}: ${progress.current_step}/${progress.total_steps}`);
 * });
 *
 * const result = await job.wait();
 * await result.save('output.png');
 * ```
 */

export { GPUHiveClient } from './client';
export { P2PJobHandler } from './job-handler';
export { CryptoHelper } from './crypto';
export type {
  GPUHiveClientConfig,
  GenerationRequest,
  GenerationResult,
  JobProgress,
  JobState,
} from './types';
