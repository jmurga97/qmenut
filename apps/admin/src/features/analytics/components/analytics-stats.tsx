import { i18n } from "~/lib/i18n";
import { formatNumber } from "~/shared/services/format";

export function DetailStat({ label, note, value }: { label: string; note?: string; value: string }) {
  return (
    <div className={"analytics-detail-stat"}>
      <span>{label}</span>
      <strong>{value}</strong>
      {note ? <small>{note}</small> : null}
    </div>
  );
}

export function InlineStat({ label, value }: { label: string; value: string }) {
  return (
    <div className={"analytics-inline-stat"}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function PeakHours({ hours, unit }: { hours: { id: string; count: number }[]; unit: string }) {
  return (
    <div className={"analytics-subsection"}>
      <h3>{i18n.t("analytics___Horas punta")}</h3>
      {hours.length === 0 ? (
        <p className={"analytics-empty-detail"}>{i18n.t("analytics___No hay horas punta disponibles todavía.")}</p>
      ) : (
        <ul className={"analytics-chip-list"}>
          {hours.map((hour) => (
            <li key={hour.id}>
              <strong>{`${hour.id.padStart(2, "0")}:00`}</strong>
              <span>
                {formatNumber(hour.count)} {unit}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
