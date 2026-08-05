export function ClientDirectoryPagination({
  pageIndex, loading, hasMore, error, onPrevious, onNext,
}: {
  pageIndex: number;
  loading: boolean;
  hasMore: boolean;
  error: string;
  onPrevious: () => Promise<void>;
  onNext: () => Promise<void>;
}) {
  return <div className="portfolio-pagination" aria-live="polite">
    <span>{error || `Página ${pageIndex + 1}`}</span>
    <div><button type="button" disabled={pageIndex === 0 || loading}
      onClick={() => void onPrevious()}>Anterior</button>
      <button type="button" disabled={!hasMore || loading}
        onClick={() => void onNext()}>{loading ? "Consultando…" : "Siguiente"}</button></div>
  </div>;
}
