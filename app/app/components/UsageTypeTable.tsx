import { Table, Badge, DeltaIndicator } from "@cytario/design";
import type { ColumnConfig, CellRenderers } from "@cytario/design";
import type { UsageTypeCostRow } from "~/types/cost-data";
import { formatUsd } from "~/lib/format";
import { aggregateUsageTypes } from "~/lib/aggregate";
import type { AggregatedUsageTypeRow } from "~/lib/aggregate";

interface UsageTypeTableProps {
  rows: UsageTypeCostRow[];
  currentPeriod: string;
  prevPeriod: string;
  yoyPeriod: string;
}

const TABLE_ID = "usage-type-breakdown";

const COLUMNS: ColumnConfig[] = [
  {
    id: "usage_type",
    header: "Usage Type",
    size: 280,
    enableSorting: true,
    anchor: true,
  },
  { id: "category", header: "Category", size: 120 },
  { id: "current", header: "Current", size: 160, align: "right" },
  { id: "prev", header: "vs Last Month", size: 160, align: "right" },
  { id: "yoy", header: "vs Last Year", size: 160, align: "right" },
];

function categoryBadgeVariant(category: string) {
  switch (category) {
    case "Compute":
      return "purple" as const;
    case "Storage":
      return "teal" as const;
    case "Support":
      return "slate" as const;
    default:
      return "slate" as const;
  }
}

export function UsageTypeTable({
  rows,
  currentPeriod,
  prevPeriod,
  yoyPeriod,
}: UsageTypeTableProps) {
  const sorted = aggregateUsageTypes(
    rows,
    currentPeriod,
    prevPeriod,
    yoyPeriod,
  );

  const cellRenderers: CellRenderers<AggregatedUsageTypeRow> = {
    usage_type: (row) => (
      <span className="font-mono text-xs">{row.usage_type}</span>
    ),
    category: (row) => (
      <Badge color={categoryBadgeVariant(row.category)} size="sm">
        {row.category}
      </Badge>
    ),
    current: (row) => (
      <>
        {/* current is the pre-credit (cost_usd) sum — the primary figure */}
        <span className="tabular-nums font-medium">
          {formatUsd(row.current)}
        </span>
        {row.net != null && (
          <span className="block text-xs text-gray-400">
            Amortized: {formatUsd(row.net)}
          </span>
        )}
      </>
    ),
    prev: (row) =>
      row.prev != null ? (
        <DeltaIndicator current={row.current} previous={row.prev} />
      ) : (
        <DeltaIndicator current={0} previous={0} unavailable />
      ),
    yoy: (row) =>
      row.yoy != null ? (
        <DeltaIndicator current={row.current} previous={row.yoy} />
      ) : (
        <DeltaIndicator current={0} previous={0} unavailable />
      ),
  };

  return (
    <Table
      columns={COLUMNS}
      data={sorted}
      cellRenderers={cellRenderers}
      tableId={TABLE_ID}
      ariaLabel="Usage type breakdown"
      getRowId={(row) => row.usage_type}
      showIndex={false}
      showFilters={false}
      defaultSorting={[]}
    />
  );
}
