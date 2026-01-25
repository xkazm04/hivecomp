import { useEffect, useState, useMemo, useRef, useLayoutEffect } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { useOpportunityStore } from '@/stores';
import type { HeatMapCell } from '@/types/opportunity';

type DataType = 'demand' | 'pricing' | 'earnings';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

// Pre-computed intensity buckets (0-3 representing the 4 intensity levels)
const getIntensityBucket = (intensity: number): number => {
  if (intensity > 0.75) return 3;
  if (intensity > 0.5) return 2;
  if (intensity > 0.25) return 1;
  return 0;
};

// CSS variable names for each data type and intensity level
// These are set once at mount and referenced via inline styles
const HEATMAP_CSS_VARS = {
  demand: ['--heatmap-demand-0', '--heatmap-demand-1', '--heatmap-demand-2', '--heatmap-demand-3'],
  pricing: [
    '--heatmap-pricing-0',
    '--heatmap-pricing-1',
    '--heatmap-pricing-2',
    '--heatmap-pricing-3',
  ],
  earnings: [
    '--heatmap-earnings-0',
    '--heatmap-earnings-1',
    '--heatmap-earnings-2',
    '--heatmap-earnings-3',
  ],
} as const;

// Pre-computed color values for CSS custom properties
// Colors correspond to: gray-700/30, level-1/40, level-2/60, level-3/80
const HEATMAP_COLORS = {
  demand: [
    'rgba(55, 65, 81, 0.3)', // gray-700/30
    'rgba(234, 179, 8, 0.4)', // yellow-500/40
    'rgba(249, 115, 22, 0.6)', // orange-500/60
    'rgba(239, 68, 68, 0.8)', // red-500/80
  ],
  pricing: [
    'rgba(55, 65, 81, 0.3)', // gray-700/30
    'rgba(14, 116, 144, 0.4)', // cyan-700/40
    'rgba(8, 145, 178, 0.6)', // cyan-600/60
    'rgba(0, 255, 255, 0.8)', // comqute-cyan/80 (approximated)
  ],
  earnings: [
    'rgba(55, 65, 81, 0.3)', // gray-700/30
    'rgba(4, 120, 87, 0.4)', // emerald-700/40
    'rgba(5, 150, 105, 0.6)', // emerald-600/60
    'rgba(16, 185, 129, 0.8)', // emerald-500/80
  ],
} as const;

interface HeatMapCellProps {
  cell: HeatMapCell;
  isCurrentHour: boolean;
  isCurrentDay: boolean;
  dataType: DataType;
}

function HeatMapCellComponent({ cell, isCurrentHour, isCurrentDay, dataType }: HeatMapCellProps) {
  const isHighlight = isCurrentHour && isCurrentDay;
  const bucket = getIntensityBucket(cell.intensity);
  const cssVar = HEATMAP_CSS_VARS[dataType][bucket];

  return (
    <div
      className={`
        w-3 h-3 rounded-sm cursor-pointer transition-all duration-200
        ${isHighlight ? 'ring-2 ring-white ring-offset-1 ring-offset-comqute-dark' : ''}
        hover:scale-125 hover:z-10
      `}
      style={{ backgroundColor: `var(${cssVar})` }}
      title={cell.tooltip}
      data-testid={`heatmap-cell-${cell.dayOfWeek}-${cell.hour}`}
    />
  );
}

// Hook to initialize CSS custom properties once at mount
function useHeatMapCSSVars(containerRef: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Set all CSS custom properties for heatmap colors
    (Object.keys(HEATMAP_COLORS) as DataType[]).forEach((dataType) => {
      HEATMAP_COLORS[dataType].forEach((color, index) => {
        container.style.setProperty(HEATMAP_CSS_VARS[dataType][index], color);
      });
    });
  }, [containerRef]);
}

function ModelDemandList() {
  const { modelDemands, fetchModelDemands, isLoading } = useOpportunityStore();

  useEffect(() => {
    fetchModelDemands();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isLoading && modelDemands.length === 0) {
    return (
      <div className="flex justify-center py-4">
        <Spinner size="sm" />
      </div>
    );
  }

  const getDemandColor = (level: string) => {
    switch (level) {
      case 'surge':
        return 'text-red-400 bg-red-900/30';
      case 'high':
        return 'text-orange-400 bg-orange-900/30';
      case 'medium':
        return 'text-yellow-400 bg-yellow-900/30';
      default:
        return 'text-green-400 bg-green-900/30';
    }
  };

  const getChangeIndicator = (change: number) => {
    if (change > 20) return { icon: '++', color: 'text-emerald-400' };
    if (change > 0) return { icon: '+', color: 'text-emerald-400' };
    if (change < -20) return { icon: '--', color: 'text-red-400' };
    if (change < 0) return { icon: '-', color: 'text-red-400' };
    return { icon: '', color: 'text-gray-500' };
  };

  return (
    <div className="space-y-density-xs" data-testid="model-demand-list">
      {modelDemands.slice(0, 4).map((model) => {
        const change = getChangeIndicator(model.demandChange);
        return (
          <div
            key={model.modelId}
            className="flex items-center justify-between p-2 bg-comqute-surface/50 rounded-lg"
            data-testid={`model-demand-${model.modelId}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-8 h-8 rounded flex items-center justify-center text-xs font-bold ${getDemandColor(model.demandLevel)}`}
              >
                {model.demandScore}
              </div>
              <div className="min-w-0">
                <div className="text-fluid-sm text-white font-medium truncate">
                  {model.modelName}
                </div>
                <div className="text-[10px] text-gray-500 flex items-center gap-1">
                  <span>{model.demandLevel.toUpperCase()}</span>
                  {change.icon && <span className={change.color}>{change.icon}</span>}
                  {!model.isEnabled && <span className="text-yellow-500 ml-1">(disabled)</span>}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-fluid-sm font-medium text-comqute-cyan">
                {model.rateMultiplier.toFixed(1)}x
              </div>
              <div className="text-[10px] text-gray-500">{model.queueLength} queued</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface MarketHeatMapProps {
  prominence?: CardProminence;
}

export function MarketHeatMap({ prominence }: MarketHeatMapProps) {
  const { heatMapData, isLoadingHeatMap, fetchHeatMapData } = useOpportunityStore();
  const [dataType, setDataType] = useState<DataType>('demand');
  const [showModelList, setShowModelList] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

  // Initialize CSS custom properties once at mount
  useHeatMapCSSVars(containerRef);

  useEffect(() => {
    fetchHeatMapData(dataType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataType]);

  // Generate time labels (every 4 hours)
  const timeLabels = useMemo(
    () =>
      HOURS.filter((h) => h % 4 === 0).map((h) => {
        const period = h >= 12 ? 'PM' : 'AM';
        const hour = h === 0 ? 12 : h > 12 ? h - 12 : h;
        return `${hour}${period}`;
      }),
    []
  );

  const dataTypeLabels: Record<DataType, string> = {
    demand: 'Demand',
    pricing: 'Pricing',
    earnings: 'Earnings',
  };

  return (
    <Card
      ref={containerRef}
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="market-heat-map"
      role="region"
      aria-label="Market demand heat map"
      aria-roledescription="market-heatmap"
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg
              className="w-5 h-5 text-comqute-fuchsia"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
              />
            </svg>
            <span>Market Heat</span>
            {isLoadingHeatMap && <Spinner size="sm" />}
          </div>
          {/* Toggle View */}
          <button
            onClick={() => setShowModelList(!showModelList)}
            className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
            data-testid="toggle-view-btn"
          >
            {showModelList ? 'Show Grid' : 'Show Models'}
          </button>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-hidden flex flex-col">
        {/* Data Type Selector */}
        <div className="flex gap-1 mb-3">
          {(Object.keys(dataTypeLabels) as DataType[]).map((type) => (
            <button
              key={type}
              onClick={() => setDataType(type)}
              className={`
                px-2 py-1 text-xs font-medium rounded transition-colors
                ${
                  dataType === type
                    ? 'bg-comqute-cyan/20 text-comqute-cyan'
                    : 'bg-comqute-surface text-gray-400 hover:text-white'
                }
              `}
              data-testid={`data-type-${type}`}
            >
              {dataTypeLabels[type]}
            </button>
          ))}
        </div>

        {showModelList ? (
          /* Model Demand List View */
          <div className="flex-1 overflow-y-auto">
            <ModelDemandList />
          </div>
        ) : (
          /* Heat Map Grid View */
          <div className="flex-1 overflow-hidden">
            {heatMapData ? (
              <div className="h-full flex flex-col">
                {/* Time labels */}
                <div className="flex mb-1 pl-8">
                  {timeLabels.map((label) => (
                    <div
                      key={label}
                      className="text-[9px] text-gray-500"
                      style={{ width: `${100 / 6}%` }}
                    >
                      {label}
                    </div>
                  ))}
                </div>

                {/* Grid */}
                <div className="flex-1 flex flex-col gap-0.5">
                  {DAYS.map((day, dayIndex) => (
                    <div key={day} className="flex items-center gap-1">
                      <div className="w-7 text-[9px] text-gray-500">{day}</div>
                      <div className="flex-1 flex gap-0.5">
                        {heatMapData.cells[dayIndex]?.map((cell, hourIndex) => (
                          <HeatMapCellComponent
                            key={`${dayIndex}-${hourIndex}`}
                            cell={cell}
                            isCurrentHour={hourIndex === heatMapData.currentHour}
                            isCurrentDay={dayIndex === heatMapData.currentDay}
                            dataType={dataType}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Legend */}
                <div className="flex items-center justify-center gap-2 mt-2 pt-2 border-t border-comqute-border">
                  <span className="text-[9px] text-gray-500">Low</span>
                  <div className="flex gap-0.5">
                    <div className="w-3 h-3 rounded-sm bg-gray-700/30" />
                    <div
                      className={`w-3 h-3 rounded-sm ${
                        dataType === 'demand'
                          ? 'bg-yellow-500/40'
                          : dataType === 'pricing'
                            ? 'bg-cyan-700/40'
                            : 'bg-emerald-700/40'
                      }`}
                    />
                    <div
                      className={`w-3 h-3 rounded-sm ${
                        dataType === 'demand'
                          ? 'bg-orange-500/60'
                          : dataType === 'pricing'
                            ? 'bg-cyan-600/60'
                            : 'bg-emerald-600/60'
                      }`}
                    />
                    <div
                      className={`w-3 h-3 rounded-sm ${
                        dataType === 'demand'
                          ? 'bg-red-500/80'
                          : dataType === 'pricing'
                            ? 'bg-comqute-cyan/80'
                            : 'bg-emerald-500/80'
                      }`}
                    />
                  </div>
                  <span className="text-[9px] text-gray-500">High</span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center h-full">
                <Spinner size="md" />
              </div>
            )}
          </div>
        )}

        {/* Current Time Indicator */}
        {heatMapData && (
          <div className="mt-2 pt-2 border-t border-comqute-border text-center">
            <span className="text-[10px] text-gray-500">
              Now: {DAYS[heatMapData.currentDay]} {heatMapData.currentHour}:00
              <span className="inline-block w-2 h-2 bg-white rounded-full ml-1 animate-pulse" />
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
