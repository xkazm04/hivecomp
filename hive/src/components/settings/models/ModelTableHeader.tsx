export function ModelTableHeader() {
  return (
    <div className="grid grid-cols-[1fr_70px_70px_90px_180px] gap-2 px-3 py-2 bg-comqute-surface/50 text-xs text-comqute-muted font-medium border-b border-comqute-border flex-shrink-0">
      <div>Model</div>
      <div className="text-right">Size</div>
      <div className="text-right">Price</div>
      <div className="text-right">Demand</div>
      <div className="text-center">Actions</div>
    </div>
  );
}
