"use client";

function compactDZD(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString("fr-DZ", {
      maximumFractionDigits: 1,
    })} M`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000).toLocaleString("fr-DZ")} k`;
  }
  return value.toLocaleString("fr-DZ");
}

export type MonthBarPoint = {
  key: string;
  label: string;
  amount: number;
};

export function MonthBarChart({
  points,
  color = "#0088E8",
  emptyLabel = "Aucune donnée sur 12 mois.",
  onBarClick,
}: {
  points: MonthBarPoint[];
  color?: string;
  emptyLabel?: string;
  onBarClick?: (point: MonthBarPoint) => void;
}) {
  const max = Math.max(0, ...points.map((point) => point.amount));
  const hasValue = points.some((point) => point.amount > 0);

  if (!hasValue) {
    return <p className="text-sm text-zinc-500">{emptyLabel}</p>;
  }

  const chartHeight = 160;
  const axis = 6;
  const clickable = Boolean(onBarClick);

  return (
    <div className="mt-4">
      <div className="flex h-40 items-end gap-1.5 sm:gap-2">
        {points.map((point) => {
          const height =
            max <= 0
              ? 0
              : Math.max(axis, Math.round((point.amount / max) * chartHeight));
          const canOpen = clickable && point.amount > 0;
          const bar = (
            <>
              <span className="mb-1 hidden text-[10px] font-medium text-zinc-500 sm:block">
                {point.amount > 0 ? compactDZD(point.amount) : ""}
              </span>
              <div
                className={`w-full max-w-8 rounded-t-md transition ${
                  canOpen ? "group-hover:brightness-110" : ""
                }`}
                style={{ height, backgroundColor: color }}
              />
            </>
          );

          return canOpen ? (
            <button
              key={point.key}
              type="button"
              className="group flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-end rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0088E8]"
              title={`${point.label} : ${point.amount.toLocaleString("fr-DZ")} DZD — cliquer pour le détail`}
              onClick={() => onBarClick?.(point)}
            >
              {bar}
            </button>
          ) : (
            <div
              key={point.key}
              className="flex min-w-0 flex-1 flex-col items-center justify-end"
              title={`${point.label} : ${point.amount.toLocaleString("fr-DZ")} DZD`}
            >
              {bar}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5 sm:gap-2">
        {points.map((point) => (
          <p
            key={point.key}
            className="min-w-0 flex-1 truncate text-center text-[10px] text-zinc-500"
          >
            {point.label}
          </p>
        ))}
      </div>
      {clickable ? (
        <p className="mt-2 text-[11px] text-zinc-500">
          Cliquez sur une barre pour voir le détail par employé.
        </p>
      ) : null}
    </div>
  );
}
