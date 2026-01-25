/**
 * MarketModule - Market category dashboard layout
 *
 * Displays panels related to earnings and market operations:
 * - Earnings (primary)
 * - Spot Bidding (primary)
 * - Bid Assistant (secondary)
 * - Market Heat Map (secondary)
 * - Opportunity Alerts (secondary)
 * - Dynamic Pricing (tertiary)
 * - Spot History (tertiary)
 */
import { EarningsPanel } from '../EarningsPanel';
import { SpotBidPanel } from '../SpotBidPanel';
import { BidAssistant } from '../BidAssistant';
import { MarketHeatMap } from '../MarketHeatMap';
import { OpportunityAlertsPanel } from '../OpportunityAlertsPanel';
import { PricingPanel } from '../PricingPanel';
import { SpotHistoryChart } from '../SpotHistoryChart';
import { PanelErrorBoundary } from '@/components/ErrorBoundary';

export function MarketModule() {
  return (
    <div
      id="market-module"
      role="tabpanel"
      aria-labelledby="module-switcher-market"
      className="grid grid-cols-3 gap-density-md h-full overflow-hidden"
      data-testid="market-module"
    >
      {/* Column 1 - Earnings */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Earnings">
          <EarningsPanel prominence="primary" />
        </PanelErrorBoundary>
        <PanelErrorBoundary name="Spot History">
          <SpotHistoryChart prominence="tertiary" />
        </PanelErrorBoundary>
      </div>

      {/* Column 2 - Bidding */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Spot Bidding">
          <SpotBidPanel prominence="primary" />
        </PanelErrorBoundary>
        <PanelErrorBoundary name="Bid Assistant">
          <BidAssistant prominence="secondary" />
        </PanelErrorBoundary>
      </div>

      {/* Column 3 - Market Intel */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Market Heat Map">
          <MarketHeatMap prominence="secondary" />
        </PanelErrorBoundary>
        <PanelErrorBoundary name="Opportunity Alerts">
          <OpportunityAlertsPanel prominence="secondary" />
        </PanelErrorBoundary>
        <PanelErrorBoundary name="Pricing">
          <PricingPanel prominence="tertiary" />
        </PanelErrorBoundary>
      </div>
    </div>
  );
}
