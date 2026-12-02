const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, signDisplay: "exceptZero" });
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });

export function PeriodChange({
  value, previous, kind = "count",
}: { value?: number | null; previous?: number | null; kind?: "count" | "rate" | "position" }) {
  const difference = value == null || previous == null ? null : value - previous;
  const improved = kind === "position" ? (difference ?? 0) < 0 : (difference ?? 0) > 0;
  const color = difference ? improved ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400" : "text-muted-foreground";
  let label = "Sem dados para comparar";
  if (difference !== null) {
    if (difference === 0) label = "Sem variação";
    else if (kind === "rate") label = `${number.format(difference * 100)} p.p.`;
    else if (kind === "count" && previous) label = percent.format(difference / previous);
    else label = number.format(difference);
  }
  return <span className={`block text-xs font-medium ${color}`}>{label}{difference ? " vs. anterior" : ""}</span>;
}
