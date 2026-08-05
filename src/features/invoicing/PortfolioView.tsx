import { useEffect, useMemo, useState } from "react";
import { CircleDollarSign, Clock3, CreditCard, Gauge } from "lucide-react";
import { formatMoney } from "../../shared/lib/formatters";
import type {
  Client,
  CurrencyCode,
  Invoice,
  Payment,
  PaymentPromise,
  PaymentMethod,
} from "../../domain/models";
import type {
  PortfolioSummary,
  PortfolioWindow,
  InvoicePage,
  InvoicePageCursor,
  InvoicePageQuery,
} from "../../domain/contracts/WorkspaceGateway";
import { InvoiceTable, type InvoiceFilter } from "./InvoiceTable";

export function PortfolioView({
  clients,
  invoices,
  today,
  locale,
  taxIdLabel,
  search,
  status,
  onSearch,
  onStatus,
  onPayment,
  onPromise,
  onBulkPayment,
  payments,
  promises,
  portfolioSummary,
  portfolioWindow,
  invoicePage,
  invoicePageLoading,
  loadInvoicePage,
}: {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  promises: PaymentPromise[];
  currency: CurrencyCode;
  today: string;
  locale: string;
  taxIdLabel: string;
  search: string;
  status: InvoiceFilter;
  onSearch: (value: string) => void;
  onStatus: (value: InvoiceFilter) => void;
  onPayment: (invoiceId: string) => void;
  onPromise: (invoiceId: string) => void;
  onBulkPayment?: (
    invoiceIds: string[],
    method: PaymentMethod,
    reference: string,
  ) => Promise<void>;
  portfolioSummary: PortfolioSummary;
  portfolioWindow: PortfolioWindow;
  invoicePage: InvoicePage | null;
  invoicePageLoading: boolean;
  loadInvoicePage: (query: InvoicePageQuery) => Promise<void>;
}) {
  const [cursorHistory, setCursorHistory] = useState<
    Array<InvoicePageCursor | undefined>
  >([undefined]);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageError, setPageError] = useState<string>();
  const pageSize = 50;
  const healthScore = portfolioSummary.portfolio > 0
    ? Math.max(
        0,
        Math.round(
          100 -
            (portfolioSummary.overdueAmount / portfolioSummary.portfolio) * 100,
        ),
      )
    : 100;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCursorHistory([undefined]);
      setPageIndex(0);
      setPageError(undefined);
      void loadInvoicePage({
        search,
        status,
        pageSize,
      }).catch((cause) => {
        setPageError(
          cause instanceof Error
            ? cause.message
            : "No se pudo consultar la cartera.",
        );
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [loadInvoicePage, search, status]);

  const tableClients = useMemo(() => {
    if (!invoicePage) return clients;
    const byId = new Map(clients.map((client) => [client.id, client]));
    invoicePage.clients.forEach((client) => byId.set(client.id, client));
    return [...byId.values()];
  }, [clients, invoicePage]);
  const tableInvoices = invoicePage?.invoices ?? invoices;

  const goToPage = async (
    nextIndex: number,
    cursor: InvoicePageCursor | undefined,
  ) => {
    setPageError(undefined);
    try {
      await loadInvoicePage({ search, status, pageSize, cursor });
      setPageIndex(nextIndex);
      return true;
    } catch (cause) {
      setPageError(
        cause instanceof Error
          ? cause.message
          : "No se pudo consultar la cartera.",
      );
      return false;
    }
  };

  const goNext = async () => {
    if (!invoicePage?.nextCursor) return;
    const nextIndex = pageIndex + 1;
    const nextHistory = cursorHistory.slice(0, nextIndex);
    nextHistory[nextIndex] = invoicePage.nextCursor;
    if (await goToPage(nextIndex, invoicePage.nextCursor)) {
      setCursorHistory(nextHistory);
    }
  };

  const goPrevious = async () => {
    if (pageIndex === 0) return;
    await goToPage(pageIndex - 1, cursorHistory[pageIndex - 1]);
  };

  return (
    <>
      <div className="portfolio-summary">
        <div className="portfolio-health-card">
          <span className="portfolio-summary-icon"><Gauge size={20} /></span>
          <span>Índice de salud</span>
          <strong>{healthScore}/100</strong>
          <progress
            aria-label="Índice de salud de cartera"
            max={100}
            value={healthScore}
          />
        </div>
        <div>
          <span className="portfolio-summary-icon"><CircleDollarSign size={20} /></span>
          <span>Por cobrar</span>
          <strong>{formatMoney(portfolioSummary.portfolio, portfolioSummary.currency)}</strong>
        </div>
        <div>
          <span className="portfolio-summary-icon warning"><Clock3 size={20} /></span>
          <span>Vencido</span>
          <strong>{formatMoney(portfolioSummary.overdueAmount, portfolioSummary.currency)}</strong>
        </div>
        <div>
          <span className="portfolio-summary-icon promise"><CreditCard size={20} /></span>
          <span>Con promesa</span>
          <strong>{portfolioSummary.activePromiseCount}</strong>
        </div>
      </div>
      <InvoiceTable
        clients={tableClients}
        invoices={tableInvoices}
        search={search}
        status={status}
        onSearch={onSearch}
        onStatus={onStatus}
        markPaid={onPayment}
        addPromise={onPromise}
        today={today}
        locale={locale}
        taxIdLabel={taxIdLabel}
        portfolioWindow={invoicePage ? undefined : portfolioWindow}
        onBulkPayment={onBulkPayment}
        payments={payments}
        promises={promises}
      />
      <div className="portfolio-pagination" aria-live="polite">
        <span>
          {invoicePage
            ? `${
                invoicePage.totalCount == null
                  ? ""
                  : `${invoicePage.totalCount} facturas · `
              }página ${pageIndex + 1}`
            : "Preparando consulta autoritativa…"}
        </span>
        {pageError && <strong>{pageError}</strong>}
        <div>
          <button
            type="button"
            disabled={pageIndex === 0 || invoicePageLoading}
            onClick={() => void goPrevious()}
          >
            Anterior
          </button>
          <button
            type="button"
            disabled={!invoicePage?.hasMore || invoicePageLoading}
            onClick={() => void goNext()}
          >
            {invoicePageLoading ? "Consultando…" : "Siguiente"}
          </button>
        </div>
      </div>
    </>
  );
}
