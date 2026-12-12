export type BreakdownPoint = {
  key: string;
  label: string;
  active: number;
  resigned: number;
};

export type GenderPoint = {
  key: string;
  label: string;
  value: number;
  color: string;
};

export type MovementPoint = {
  key: string;
  label: string;
  value: number;
  color: string;
};

function percent(part: number, total: number) {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (part / total) * 100));
}

export function GenderDonutChart({ points }: { points: GenderPoint[] }) {
  const total = points.reduce((sum, point) => sum + point.value, 0);
  if (total <= 0) {
    return (
      <p className="text-sm text-zinc-500">
        Aucune donnée de sexe pour les actifs filtrés.
      </p>
    );
  }

  let cursor = 0;
  const segments = points
    .filter((point) => point.value > 0)
    .map((point) => {
      const start = cursor;
      const share = (point.value / total) * 100;
      cursor += share;
      return `${point.color} ${start}% ${cursor}%`;
    });

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div
        className="relative h-40 w-40 shrink-0 rounded-full"
        style={{
          background: `conic-gradient(${segments.join(", ")})`,
        }}
        role="img"
        aria-label="Répartition par sexe"
      >
        <div className="absolute inset-6 flex flex-col items-center justify-center rounded-full bg-white text-center">
          <span className="text-2xl font-semibold tabular-nums text-zinc-900">
            {total}
          </span>
          <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
            Actifs
          </span>
        </div>
      </div>
      <div className="w-full space-y-3 text-sm">
        {points.map((point) => (
          <div key={point.key} className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-zinc-700">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: point.color }}
              />
              {point.label}
            </span>
            <span className="font-semibold tabular-nums text-zinc-900">
              {point.value}
              <span className="ml-1 text-xs font-medium text-zinc-500">
                {percent(point.value, total).toLocaleString("fr-DZ", {
                  maximumFractionDigits: 1,
                })}
                %
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MovementBarChart({ points }: { points: MovementPoint[] }) {
  const max = Math.max(0, ...points.map((point) => point.value));
  if (max <= 0) {
    return (
      <p className="text-sm text-zinc-500">
        Aucun mouvement sur la période sélectionnée.
      </p>
    );
  }

  return (
    <div
      className="flex h-52 items-end gap-3"
      role="img"
      aria-label="Mouvements de la période"
    >
      {points.map((point) => {
        const height = Math.max(8, Math.round((point.value / max) * 160));
        return (
          <div
            key={point.key}
            className="flex min-w-0 flex-1 flex-col items-center justify-end gap-2"
            title={`${point.label} : ${point.value}`}
          >
            <span className="text-xs font-semibold tabular-nums text-zinc-700">
              {point.value.toLocaleString("fr-DZ", {
                maximumFractionDigits: 1,
              })}
            </span>
            <div className="flex h-40 w-full items-end justify-center">
              <div
                className="w-full max-w-14 rounded-t-md"
                style={{ height, backgroundColor: point.color }}
              />
            </div>
            <span className="text-center text-[11px] font-medium leading-tight text-zinc-600">
              {point.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function BreakdownBarChart({
  points,
  emptyLabel,
  rtlLabels = false,
}: {
  points: BreakdownPoint[];
  emptyLabel: string;
  rtlLabels?: boolean;
}) {
  const max = Math.max(
    0,
    ...points.map((point) => point.active + point.resigned)
  );

  if (!points.length || max <= 0) {
    return <p className="text-sm text-zinc-500">{emptyLabel}</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 text-xs font-medium text-zinc-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#0088E8]" />
          Actifs
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" />
          Démissionnaires
        </span>
      </div>
      <div className="space-y-3" role="img" aria-label="Répartition">
        {points.map((point) => {
          const total = point.active + point.resigned;
          const activeWidth = percent(point.active, max);
          const resignedWidth = percent(point.resigned, max);
          return (
            <div key={point.key}>
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <p
                  dir={rtlLabels ? "rtl" : undefined}
                  className={`min-w-0 truncate text-sm font-medium text-zinc-800 ${
                    rtlLabels ? "text-right" : ""
                  }`}
                  title={point.label}
                >
                  {point.label}
                </p>
                <p className="shrink-0 text-xs tabular-nums text-zinc-500">
                  {point.active}
                  {point.resigned > 0 ? ` + ${point.resigned}` : ""}
                </p>
              </div>
              <div className="flex h-3 overflow-hidden rounded-full bg-zinc-100">
                <span
                  className="block h-full bg-[#0088E8]"
                  style={{ width: `${activeWidth}%` }}
                  title={`Actifs : ${point.active}`}
                />
                <span
                  className="block h-full bg-rose-400"
                  style={{ width: `${resignedWidth}%` }}
                  title={`Démissionnaires : ${point.resigned}`}
                />
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">
                Total {total} ·{" "}
                {percent(point.active, total).toLocaleString("fr-DZ", {
                  maximumFractionDigits: 0,
                })}
                % actifs
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
