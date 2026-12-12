export type ConditionAveragePoint = {
  key: string;
  label: string;
  department: string;
  average: number;
  sampleCount: number;
};

export function ConditionAverageChart({
  points,
}: {
  points: ConditionAveragePoint[];
}) {
  if (!points.length) {
    return (
      <p className="text-sm text-zinc-500">
        Aucune note de condition pour cette période.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {points.map((point) => (
        <div key={point.key}>
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-zinc-800">{point.label}</p>
            <p className="text-sm font-semibold text-zinc-900">
              {point.average.toLocaleString("fr-FR", {
                maximumFractionDigits: 1,
              })}
              /5
            </p>
          </div>
          <div
            className="h-2.5 overflow-hidden rounded-full bg-zinc-100"
            role="img"
            aria-label={`${point.label} : ${point.average} sur 5`}
          >
            <div
              className="h-full rounded-full bg-[#0088E8]"
              style={{ width: `${Math.min(100, (point.average / 5) * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {point.department} · {point.sampleCount} note(s)
          </p>
        </div>
      ))}
    </div>
  );
}

export type WeeklyCoveragePoint = {
  key: string;
  label: string;
  weekStart: string;
  submitted: number;
  expected: number;
  percentage: number;
};

export function WeeklyCoverageChart({
  points,
}: {
  points: WeeklyCoveragePoint[];
}) {
  if (!points.length) {
    return (
      <p className="text-sm text-zinc-500">
        Aucune semaine dans la période sélectionnée.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <div
        className="flex h-56 min-w-max items-end gap-3 px-1"
        role="img"
        aria-label="Taux de couverture des évaluations par semaine"
      >
        {points.map((point) => (
          <div
            key={point.key}
            className="flex h-full w-16 flex-col items-center justify-end gap-1"
            title={`${point.weekStart} : ${point.submitted}/${point.expected} évaluation(s)`}
          >
            <span className="text-xs font-semibold text-zinc-700">
              {point.expected ? `${point.percentage}%` : "—"}
            </span>
            <div className="flex h-36 w-10 items-end overflow-hidden rounded-t-md bg-zinc-100">
              <div
                className="w-full rounded-t-md bg-[#0088E8]"
                style={{
                  height: `${Math.min(100, point.percentage)}%`,
                }}
              />
            </div>
            <span className="text-xs font-medium text-zinc-700">
              {point.label}
            </span>
            <span className="text-[10px] text-zinc-500">
              {point.weekStart.slice(8, 10)}/{point.weekStart.slice(5, 7)}
            </span>
            <span className="text-[10px] text-zinc-500">
              {point.submitted}/{point.expected}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
