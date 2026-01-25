/**
 * Spot Bidding Domain Module
 *
 * This module contains all spot bidding-related types for the AWS Spot-instance
 * inspired bidding system where workers can set maximum rates they are willing
 * to accept and get matched with jobs above their threshold.
 *
 * @example
 * ```typescript
 * // Import types
 * import { SpotBid, SpotRateHistory, BidSuggestion } from '@/types/spot-bidding';
 *
 * // Create a new bid
 * const bid: SpotBid = {
 *   id: 'bid-123',
 *   workerId: 'worker-456',
 *   minRateCents: 50,
 *   maxRateCents: 150,
 *   jobTypes: ['image_generation', 'txt2img'],
 *   status: 'active',
 *   // ...
 * };
 * ```
 */

export * from './types';
