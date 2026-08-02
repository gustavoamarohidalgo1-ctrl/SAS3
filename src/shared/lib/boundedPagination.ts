export function boundedPage<T>(
  items: readonly T[],
  pageIndex: number,
  pageSize: number,
) {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new RangeError("pageSize debe estar entre 1 y 100.");
  }
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const safeIndex = Math.min(Math.max(0, pageIndex), pageCount - 1);
  const start = safeIndex * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    pageIndex: safeIndex,
    pageCount,
    hasPrevious: safeIndex > 0,
    hasNext: safeIndex + 1 < pageCount,
  };
}
