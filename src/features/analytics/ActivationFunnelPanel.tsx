import { useEffect, useMemo, useState } from "react";
import type { ActivationFunnel } from "../../domain/contracts/ActivationFunnelGateway";
import {
  activationEventNames,
  type ActivationEventName,
} from "../../domain/contracts/OperationalTelemetryGateway";
import { useI18n } from "../../shared/i18n/I18nContext";
import type { CatalogKey } from "../../shared/i18n/es";

const eventLabelKeys: Record<ActivationEventName, CatalogKey> = {
  "csv_import.completed": "activationFunnel.event.csv_import.completed",
  "payment.registered": "activationFunnel.event.payment.registered",
  "promise.registered": "activationFunnel.event.promise.registered",
  "client.created": "activationFunnel.event.client.created",
};

function formatDay(day: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

export function ActivationFunnelPanel({
  loadFunnel,
  locale,
}: {
  loadFunnel: () => Promise<ActivationFunnel>;
  locale: string;
}) {
  const [funnel, setFunnel] = useState<ActivationFunnel | null>(null);
  const [failed, setFailed] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    let active = true;
    loadFunnel()
      .then((loaded) => {
        if (active) {
          setFunnel(loaded);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [loadFunnel]);

  const totals = useMemo(() => {
    const result = new Map<ActivationEventName, number>(
      activationEventNames.map((name) => [name, 0]),
    );
    for (const entry of funnel?.entries ?? []) {
      result.set(entry.event, (result.get(entry.event) ?? 0) + entry.count);
    }
    return result;
  }, [funnel]);

  return (
    <section
      className="panel table-panel"
      aria-label={t("activationFunnel.ariaLabel")}
    >
      <div className="table-toolbar">
        <div>
          <span className="eyebrow">{t("activationFunnel.eyebrow")}</span>
          <h2>{t("activationFunnel.title")}</h2>
        </div>
      </div>
      {failed
        ? <p role="alert">{t("activationFunnel.loadError")}</p>
        : (
          <>
            <div className="analytics-grid">
              {activationEventNames.map((name) => (
                <article className="analytics-card" key={name}>
                  <span>{t(eventLabelKeys[name])}</span>
                  <strong>{totals.get(name) ?? 0}</strong>
                </article>
              ))}
            </div>
            {!funnel || funnel.entries.length === 0
              ? <p>{t("activationFunnel.emptyState")}</p>
              : (
                <table>
                  <thead>
                    <tr>
                      <th>{t("activationFunnel.dayColumn")}</th>
                      <th>{t("activationFunnel.eventColumn")}</th>
                      <th>{t("activationFunnel.totalColumn")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {funnel.entries.map((entry) => (
                      <tr key={`${entry.day}-${entry.event}`}>
                        <td>{formatDay(entry.day, locale)}</td>
                        <td>{t(eventLabelKeys[entry.event])}</td>
                        <td>{entry.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
          </>
        )}
    </section>
  );
}
