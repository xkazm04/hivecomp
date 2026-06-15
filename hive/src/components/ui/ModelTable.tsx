import type { ReactNode } from 'react';

export interface ModelTableColumn {
  key: string;
  header: string;
  width: string;
  align?: 'left' | 'right' | 'center';
}

export interface ModelTableProps<T> {
  columns: ModelTableColumn[];
  items: T[];
  renderCell: (item: T, columnKey: string) => ReactNode;
  keyExtractor: (item: T) => string;
  /** Optional section divider before a subset of items */
  sectionDivider?: {
    label: string;
    afterIndex: number;
  };
  /** Extra class for row styling (e.g., opacity for incompatible items) */
  rowClassName?: (item: T, index: number) => string;
  /** Whether the table body should scroll */
  scrollable?: boolean;
  maxHeight?: string;
  isLoading?: boolean;
  loadingText?: string;
  className?: string;
}

function getAlignClass(align?: 'left' | 'right' | 'center') {
  if (align === 'right') return 'text-right';
  if (align === 'center') return 'text-center';
  return '';
}

export function ModelTable<T>({
  columns,
  items,
  renderCell,
  keyExtractor,
  sectionDivider,
  rowClassName,
  scrollable = false,
  maxHeight = '300px',
  isLoading = false,
  loadingText = 'Loading models...',
  className,
}: ModelTableProps<T>) {
  const gridClass = `grid gap-2 px-3`;
  const gridStyle = { gridTemplateColumns: columns.map((c) => c.width).join(' ') };

  return (
    <div
      className={`border border-comqute-border rounded-lg overflow-hidden ${scrollable ? 'flex flex-col' : ''} ${className ?? ''}`}
    >
      {/* Header */}
      <div
        className={`${gridClass} py-2 bg-comqute-surface/50 text-xs text-comqute-muted font-medium border-b border-comqute-border ${scrollable ? 'flex-shrink-0' : ''}`}
        style={gridStyle}
      >
        {columns.map((col) => (
          <div key={col.key} className={getAlignClass(col.align)}>
            {col.header}
          </div>
        ))}
      </div>

      {/* Body */}
      <div
        className={scrollable ? `flex-1 overflow-y-auto` : undefined}
        style={scrollable ? { maxHeight } : undefined}
      >
        {isLoading ? (
          <div className="flex items-center justify-center py-8 text-comqute-muted">
            {loadingText}
          </div>
        ) : (
          items.map((item, index) => {
            const key = keyExtractor(item);
            const showDivider = sectionDivider && index === sectionDivider.afterIndex;

            return (
              <div key={key}>
                {showDivider && (
                  <div className="px-3 py-1.5 bg-comqute-surface/30 text-xs text-comqute-muted border-b border-comqute-border">
                    {sectionDivider.label}
                  </div>
                )}
                <div
                  className={`${gridClass} py-2 text-sm border-b border-comqute-border/50 last:border-b-0 hover:bg-comqute-surface/30 ${rowClassName?.(item, index) ?? ''}`}
                  style={gridStyle}
                >
                  {columns.map((col) => (
                    <div key={col.key} className={`flex items-center ${col.align === 'right' ? 'justify-end' : col.align === 'center' ? 'justify-center' : ''}`}>
                      {renderCell(item, col.key)}
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
