import { useState, useEffect, useCallback, useRef } from 'react';
import { useDisplayStore } from '@/stores';

/** Panel relationship definitions - maps source panels to their related targets */
export interface PanelRelationship {
  sourceId: string;
  targetId: string;
  label: string;
  color: 'cyan' | 'fuchsia' | 'yellow' | 'green';
}

/** Predefined relationships between dashboard panels */
const PANEL_RELATIONSHIPS: PanelRelationship[] = [
  {
    sourceId: 'job-queue-panel',
    targetId: 'earnings-panel',
    label: 'Jobs generate earnings',
    color: 'yellow',
  },
  {
    sourceId: 'job-queue-panel',
    targetId: 'pricing-panel',
    label: 'Queue affects pricing',
    color: 'cyan',
  },
  {
    sourceId: 'pricing-panel',
    targetId: 'earnings-panel',
    label: 'Pricing impacts earnings',
    color: 'fuchsia',
  },
  {
    sourceId: 'benchmark-panel',
    targetId: 'optimization-advisor',
    label: 'Benchmark informs optimization',
    color: 'green',
  },
  {
    sourceId: 'market-heat-map',
    targetId: 'opportunity-alerts-panel',
    label: 'Market drives opportunities',
    color: 'cyan',
  },
  {
    sourceId: 'reputation-panel',
    targetId: 'priority-settings-panel',
    label: 'Reputation affects priority',
    color: 'fuchsia',
  },
  {
    sourceId: 'network-health-panel',
    targetId: 'smart-scheduler',
    label: 'Network status affects scheduling',
    color: 'green',
  },
];

interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

interface ConnectionLine {
  relationship: PanelRelationship;
  sourceRect: PanelRect;
  targetRect: PanelRect;
}

const COLOR_MAP = {
  cyan: '#22d3ee',
  fuchsia: '#e879f9',
  yellow: '#facc15',
  green: '#10b981',
};

function getPanelRect(panelId: string, containerRef: HTMLElement | null): PanelRect | null {
  if (!containerRef) return null;

  const panel = containerRef.querySelector(`[data-testid="${panelId}"]`) as HTMLElement | null;
  if (!panel) return null;

  const containerRect = containerRef.getBoundingClientRect();
  const panelRect = panel.getBoundingClientRect();

  const x = panelRect.left - containerRect.left;
  const y = panelRect.top - containerRect.top;
  const width = panelRect.width;
  const height = panelRect.height;

  return {
    x,
    y,
    width,
    height,
    centerX: x + width / 2,
    centerY: y + height / 2,
  };
}

function getConnectionPath(source: PanelRect, target: PanelRect): string {
  // Calculate the edge points for connection
  const sourceCenterX = source.centerX;
  const sourceCenterY = source.centerY;
  const targetCenterX = target.centerX;
  const targetCenterY = target.centerY;

  // Determine which edges to connect based on relative positions
  let sourceX: number, sourceY: number, targetX: number, targetY: number;

  const dx = targetCenterX - sourceCenterX;
  const dy = targetCenterY - sourceCenterY;

  // Horizontal distance is greater - connect left/right edges
  if (Math.abs(dx) > Math.abs(dy)) {
    if (dx > 0) {
      // Target is to the right
      sourceX = source.x + source.width;
      sourceY = source.centerY;
      targetX = target.x;
      targetY = target.centerY;
    } else {
      // Target is to the left
      sourceX = source.x;
      sourceY = source.centerY;
      targetX = target.x + target.width;
      targetY = target.centerY;
    }
  } else {
    // Vertical distance is greater - connect top/bottom edges
    if (dy > 0) {
      // Target is below
      sourceX = source.centerX;
      sourceY = source.y + source.height;
      targetX = target.centerX;
      targetY = target.y;
    } else {
      // Target is above
      sourceX = source.centerX;
      sourceY = source.y;
      targetX = target.centerX;
      targetY = target.y + target.height;
    }
  }

  // Create a curved path using quadratic bezier
  const midX = (sourceX + targetX) / 2;
  const midY = (sourceY + targetY) / 2;

  // Control point offset for curve
  const controlOffset = Math.min(Math.abs(dx), Math.abs(dy)) * 0.3;

  // Adjust control point based on direction
  let controlX = midX;
  let controlY = midY;

  if (Math.abs(dx) > Math.abs(dy)) {
    controlY = midY + (dy > 0 ? controlOffset : -controlOffset);
  } else {
    controlX = midX + (dx > 0 ? controlOffset : -controlOffset);
  }

  return `M ${sourceX} ${sourceY} Q ${controlX} ${controlY} ${targetX} ${targetY}`;
}

export function PanelConnectionLines() {
  const showConnections = useDisplayStore((s) => s.showPanelConnections);
  const [hoveredPanel, setHoveredPanel] = useState<string | null>(null);
  const [connectionLines, setConnectionLines] = useState<ConnectionLine[]>([]);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const containerRef = useRef<HTMLElement | null>(null);

  // Find the main content container
  useEffect(() => {
    const mainContent = document.querySelector('#main-content') as HTMLElement | null;
    containerRef.current = mainContent;

    if (mainContent) {
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          setContainerSize({
            width: entry.contentRect.width,
            height: entry.contentRect.height,
          });
        }
      });

      resizeObserver.observe(mainContent);
      return () => resizeObserver.disconnect();
    }
  }, []);

  // Handle panel hover events
  const handleMouseEnter = useCallback(
    (panelId: string) => {
      if (!showConnections) return;
      setHoveredPanel(panelId);
    },
    [showConnections]
  );

  const handleMouseLeave = useCallback(() => {
    setHoveredPanel(null);
  }, []);

  // Reset hovered panel when connections are disabled
  // This is intentional - we're synchronizing state with the showConnections prop
  useEffect(() => {
    if (!showConnections && hoveredPanel !== null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Intentional state reset on prop change
      setHoveredPanel(null);
    }
  }, [showConnections, hoveredPanel]);

  // Set up hover listeners on panels
  useEffect(() => {
    if (!showConnections) {
      return;
    }

    const panelIds = new Set<string>();
    PANEL_RELATIONSHIPS.forEach((rel) => {
      panelIds.add(rel.sourceId);
      panelIds.add(rel.targetId);
    });

    const handlers = new Map<Element, { enter: () => void; leave: () => void }>();

    panelIds.forEach((panelId) => {
      const panel = document.querySelector(`[data-testid="${panelId}"]`);
      if (panel) {
        const enter = () => handleMouseEnter(panelId);
        const leave = () => handleMouseLeave();
        handlers.set(panel, { enter, leave });
        panel.addEventListener('mouseenter', enter);
        panel.addEventListener('mouseleave', leave);
      }
    });

    return () => {
      handlers.forEach(({ enter, leave }, panel) => {
        panel.removeEventListener('mouseenter', enter);
        panel.removeEventListener('mouseleave', leave);
      });
    };
  }, [showConnections, handleMouseEnter, handleMouseLeave]);

  // Reset connection lines when there's no hovered panel
  // This is intentional - we're clearing derived state when source state changes
  useEffect(() => {
    if (!hoveredPanel && connectionLines.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Intentional state reset when hoveredPanel clears
      setConnectionLines([]);
    }
  }, [hoveredPanel, connectionLines.length]);

  // Calculate connection lines when hovered panel changes
  useEffect(() => {
    if (!hoveredPanel || !containerRef.current) {
      return;
    }

    const relevantRelationships = PANEL_RELATIONSHIPS.filter(
      (rel) => rel.sourceId === hoveredPanel || rel.targetId === hoveredPanel
    );

    const lines: ConnectionLine[] = [];

    relevantRelationships.forEach((rel) => {
      const sourceRect = getPanelRect(rel.sourceId, containerRef.current);
      const targetRect = getPanelRect(rel.targetId, containerRef.current);

      if (sourceRect && targetRect) {
        lines.push({
          relationship: rel,
          sourceRect,
          targetRect,
        });
      }
    });

    // eslint-disable-next-line react-hooks/set-state-in-effect -- Calculating derived state from DOM measurements
    setConnectionLines(lines);
  }, [hoveredPanel, containerSize]);

  if (!showConnections || connectionLines.length === 0) {
    return null;
  }

  return (
    <svg
      className="panel-connection-svg pointer-events-none absolute inset-0 z-40"
      width={containerSize.width}
      height={containerSize.height}
      data-testid="panel-connection-lines"
      aria-hidden="true"
    >
      <defs>
        {/* Arrowhead markers for each color */}
        {Object.entries(COLOR_MAP).map(([colorName, colorValue]) => (
          <marker
            key={`arrow-${colorName}`}
            id={`arrow-${colorName}`}
            markerWidth="10"
            markerHeight="10"
            refX="8"
            refY="5"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L10,5 L0,10 L2,5 Z" fill={colorValue} opacity={0.8} />
          </marker>
        ))}
      </defs>

      {connectionLines.map((line, index) => {
        const path = getConnectionPath(line.sourceRect, line.targetRect);
        const color = COLOR_MAP[line.relationship.color];
        const isSource = line.relationship.sourceId === hoveredPanel;

        return (
          <g key={`${line.relationship.sourceId}-${line.relationship.targetId}-${index}`}>
            {/* Background glow */}
            <path
              d={path}
              fill="none"
              stroke={color}
              strokeWidth="6"
              strokeOpacity="0.15"
              strokeLinecap="round"
              className="panel-connection-glow"
            />
            {/* Main line */}
            <path
              d={path}
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeDasharray="8 4"
              strokeLinecap="round"
              markerEnd={isSource ? `url(#arrow-${line.relationship.color})` : undefined}
              markerStart={!isSource ? `url(#arrow-${line.relationship.color})` : undefined}
              className="panel-connection-line"
              style={{
                ['--connection-color' as string]: color,
              }}
            />
            {/* Tooltip label at midpoint */}
            <text
              x={(line.sourceRect.centerX + line.targetRect.centerX) / 2}
              y={(line.sourceRect.centerY + line.targetRect.centerY) / 2 - 10}
              textAnchor="middle"
              fill={color}
              fontSize="11"
              fontWeight="500"
              className="panel-connection-label"
            >
              <tspan
                style={{
                  filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.8))',
                }}
              >
                {line.relationship.label}
              </tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
}
