import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type PaginationState = {
  page: number;
  pageCount: number;
  start: number;
  end: number;
  total: number;
  setPage: Dispatch<SetStateAction<number>>;
};

export function useAdminPagination<T>(items: T[], pageSize = 8, filterKey = '') {
  const [requestedPage, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, pageCount - 1);
  const start = page * pageSize;

  useEffect(() => setPage(0), [filterKey]);
  useEffect(() => {
    setPage((current) => Math.min(current, pageCount - 1));
  }, [pageCount]);

  return {
    items: items.slice(start, start + pageSize),
    page,
    pageCount,
    start,
    end: Math.min(start + pageSize, items.length),
    total: items.length,
    setPage
  };
}

export default function AdminPagination({ pagination, label }: { pagination: PaginationState; label: string }) {
  if (pagination.total === 0) return null;

  return (
    <div className="admin-record-pagination">
      <p className="form-help" role="status">
        Zobrazeno {pagination.start + 1}–{pagination.end} z {pagination.total}
      </p>
      {pagination.pageCount > 1 && (
        <nav className="admin-record-page-controls" aria-label={`Stránkování ${label}`}>
          <button
            className="pagination-btn"
            type="button"
            aria-label="Předchozí strana"
            disabled={pagination.page === 0}
            onClick={() => pagination.setPage(pagination.page - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <span aria-live="polite">{pagination.page + 1} / {pagination.pageCount}</span>
          <button
            className="pagination-btn"
            type="button"
            aria-label="Následující strana"
            disabled={pagination.page === pagination.pageCount - 1}
            onClick={() => pagination.setPage(pagination.page + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </nav>
      )}
    </div>
  );
}
