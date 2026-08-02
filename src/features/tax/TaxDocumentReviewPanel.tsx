import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FileCheck2,
  FileQuestion,
  LoaderCircle,
  RefreshCw,
  XCircle,
} from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import {
  assessTaxDocument,
  type TaxDocumentAssessment,
} from "../../modules/tax/application/assessTaxDocument";
import { formatMoney } from "../../shared/lib/formatters";
import { boundedPage } from "../../shared/lib/boundedPagination";
import type {
  TaxDocumentPage,
  TaxDocumentPageCursor,
} from "../../domain/contracts/WorkspaceGateway";

const TAX_REVIEW_PAGE_SIZE = 20;

function assessmentMessage(assessment: TaxDocumentAssessment): string {
  switch (assessment.state) {
    case "ready":
      return `Coincide con ${assessment.clientName}`;
    case "client_missing":
      return "Falta crear o corregir el cliente con este identificador fiscal.";
    case "duplicate_number":
      return "Ya existe una factura con este número.";
    case "currency_mismatch":
      return "La moneda no coincide con la organización.";
    case "already_imported":
      return "El documento ya fue importado.";
    case "rejected":
      return assessment.reason ?? "El documento fue rechazado.";
  }
}

export function TaxDocumentReviewPanel() {
  const { currency, region } = useCobraClaroSession();
  const { clients, invoices } = useCobraClaroPortfolio();
  const { refreshWorkspace, reviewTaxDocument, taxDocuments,
    loadTaxDocumentPage } = useCobraClaroOperations();
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState("");
  const [authoritativePage, setAuthoritativePage] =
    useState<TaxDocumentPage | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [cursorHistory, setCursorHistory] =
    useState<(TaxDocumentPageCursor | undefined)[]>([undefined]);
  const requestPage = useCallback(async (
    cursor: TaxDocumentPageCursor | undefined,
    nextIndex: number,
  ) => {
    const result = await loadTaxDocumentPage({
      pageSize: TAX_REVIEW_PAGE_SIZE,
      cursor,
    });
    setAuthoritativePage(result);
    setPageIndex(nextIndex);
    return result;
  }, [loadTaxDocumentPage]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void requestPage(undefined, 0).catch((cause) => {
        setError(
          cause instanceof Error
            ? cause.message
            : "No se pudo consultar la bandeja tributaria.",
        );
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [requestPage]);
  const sourceDocuments = authoritativePage?.items ?? taxDocuments;
  const reviews = useMemo(
    () =>
      sourceDocuments.map((document) => ({
        document,
        assessment: assessTaxDocument(
          document,
          clients,
          invoices,
          currency,
        ),
      })),
    [clients, currency, invoices, sourceDocuments],
  );
  const localPage = boundedPage(reviews, 0, TAX_REVIEW_PAGE_SIZE);

  async function review(
    stagedDocumentId: string,
    decision: "import" | "reject",
    rejectionReason?: string,
  ) {
    setBusyId(stagedDocumentId);
    setError("");
    try {
      await reviewTaxDocument(stagedDocumentId, decision, rejectionReason);
      await requestPage(cursorHistory[pageIndex], pageIndex);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo revisar el documento tributario.",
      );
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <section className="panel tax-review-panel">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">BANDEJA TRIBUTARIA</span>
          <h2>{reviews.length} documentos requieren revisión</h2>
        </div>
        <div className="tax-review-heading-actions">
          <span className="live-pill">{region.taxProvider}</span>
          <button
            aria-label="Actualizar bandeja tributaria"
            className="tax-refresh-button"
            disabled={Boolean(busyId)}
            onClick={async () => {
              setBusyId("refresh");
              setError("");
              try {
                await refreshWorkspace();
                setCursorHistory([undefined]);
                await requestPage(undefined, 0);
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "No se pudo actualizar la bandeja.",
                );
              } finally {
                setBusyId(undefined);
              }
            }}
          >
            <RefreshCw
              className={busyId === "refresh" ? "spin" : ""}
              size={14}
            />
            Actualizar
          </button>
        </div>
      </div>
      {error && <p className="field-error tax-review-error">{error}</p>}
      <div className="tax-review-list">
        {localPage.items.map(({ document, assessment }) => {
          const ready = assessment.state === "ready";
          const busy = busyId === document.id;
          return (
            <article className="tax-review-item" key={document.id}>
              <div className="tax-review-document">
                {ready ? (
                  <FileCheck2 size={19} />
                ) : (
                  <FileQuestion size={19} />
                )}
                <div>
                  <strong>{document.number}</strong>
                  <span>
                    {region.taxIdLabel} {document.clientTaxId} · vence{" "}
                    {document.dueAt}
                  </span>
                </div>
              </div>
              <strong className="tax-review-amount">
                {formatMoney(document.amount, document.currency)}
              </strong>
              <div
                className={`tax-review-assessment ${
                  ready ? "is-ready" : "needs-attention"
                }`}
              >
                {ready ? (
                  <CheckCircle2 size={14} />
                ) : (
                  <XCircle size={14} />
                )}
                <span>{assessmentMessage(assessment)}</span>
              </div>
              <div className="tax-review-actions">
                <button
                  className="tax-reject-button"
                  disabled={busy}
                  onClick={() => {
                    const reason = window.prompt(
                      "Motivo del rechazo (quedará auditado):",
                    );
                    const normalizedReason = reason?.trim() ?? "";
                    if (
                      normalizedReason.length >= 3 &&
                      normalizedReason.length <= 500
                    ) {
                      void review(
                        document.id,
                        "reject",
                        normalizedReason,
                      );
                    } else if (reason !== null) {
                      setError(
                        "El motivo debe tener entre 3 y 500 caracteres.",
                      );
                    }
                  }}
                >
                  Rechazar
                </button>
                <button
                  className="tax-import-button"
                  disabled={!ready || busy}
                  onClick={() => void review(document.id, "import")}
                >
                  {busy ? (
                    <LoaderCircle className="spin" size={14} />
                  ) : (
                    <FileCheck2 size={14} />
                  )}
                  Crear factura
                </button>
              </div>
            </article>
          );
        })}
        {!reviews.length && (
          <div className="advanced-empty">
            <CheckCircle2 size={28} />
            <strong>Bandeja al día</strong>
            <span>
              Una sincronización solo mostrará documentos nuevos y pendientes.
            </span>
          </div>
        )}
      </div>
      {(authoritativePage?.hasMore || pageIndex > 0) && (
        <nav className="table-pagination" aria-label="Paginación tributaria">
          <button
            disabled={pageIndex === 0}
            onClick={() => {
              const previousIndex = pageIndex - 1;
              void requestPage(cursorHistory[previousIndex], previousIndex);
            }}
            type="button"
          >
            Anterior
          </button>
          <span aria-live="polite">
            Página {pageIndex + 1}
          </span>
          <button
            disabled={!authoritativePage?.hasMore}
            onClick={() => {
              if (!authoritativePage?.nextCursor) return;
              const nextIndex = pageIndex + 1;
              const nextHistory = cursorHistory.slice(0, nextIndex);
              nextHistory[nextIndex] = authoritativePage.nextCursor;
              setCursorHistory(nextHistory);
              void requestPage(authoritativePage.nextCursor, nextIndex);
            }}
            type="button"
          >
            Siguiente
          </button>
        </nav>
      )}
    </section>
  );
}
