import { Link } from "react-router";
import { Table, DeltaIndicator } from "@cytario/design";
import type { ColumnConfig, CellRenderers } from "@cytario/design";
import type { Workload, MtdCostCenter } from "~/types/cost-data";
import { formatUsd } from "~/lib/format";
import { deltaPair, grossDiffersFromNet } from "~/lib/gross";

interface WorkloadTableProps {
  workloads: Workload[];
  period: string;
  isMtd?: boolean;
  mtdCostCenter?: MtdCostCenter;
}

const TABLE_ID = "workload-breakdown";

function columns(isMtd?: boolean): ColumnConfig[] {
  return [
    {
      id: "name",
      header: "Workload",
      size: 240,
      enableSorting: true,
      anchor: true,
    },
    { id: "current", header: "Current", size: 160, align: "right" },
    {
      id: "mom",
      header: isMtd ? "vs Prior Partial" : "vs Last Month",
      size: 160,
      align: "right",
    },
    { id: "yoy", header: "vs Last Year", size: 160, align: "right" },
  ];
}

export function WorkloadTable({
  workloads,
  period,
  isMtd,
  mtdCostCenter,
}: WorkloadTableProps) {
  const cellRenderers: CellRenderers<Workload> = {
    name: (wl) =>
      wl.name === "Untagged" ? (
        <span className="font-medium text-red-700">{wl.name}</span>
      ) : (
        <Link
          to={`/workload/${encodeURIComponent(wl.name)}?period=${period}`}
          className="text-primary-600 hover:underline"
        >
          {wl.name}
        </Link>
      ),
    current: (wl) => {
      const currentCost = wl.gross_current_cost_usd ?? wl.current_cost_usd;
      return (
        <>
          <span className="tabular-nums font-medium">
            {formatUsd(currentCost)}
          </span>
          {grossDiffersFromNet(
            wl.gross_current_cost_usd ?? wl.current_cost_usd,
            wl.gross_current_cost_usd != null ? wl.current_cost_usd : null,
          ) && (
            <span className="block text-xs text-gray-400">
              Amortized: {formatUsd(wl.current_cost_usd)}
            </span>
          )}
        </>
      );
    },
    mom: (wl) => {
      const mtdWl = mtdCostCenter?.workloads.find((mw) => mw.name === wl.name);
      const momPrevious =
        mtdWl !== undefined
          ? mtdWl.prior_partial_cost_usd
          : wl.prev_month_cost_usd;
      const mom = deltaPair(
        wl.gross_current_cost_usd,
        wl.current_cost_usd,
        mtdWl !== undefined
          ? mtdWl.gross_prior_partial_cost_usd
          : wl.gross_prev_month_cost_usd,
        momPrevious,
      );
      return <DeltaIndicator current={mom.current} previous={mom.previous} />;
    },
    yoy: (wl) => {
      if (isMtd) {
        return (
          <DeltaIndicator
            current={0}
            previous={0}
            unavailable
            unavailableText="N/A (MTD)"
          />
        );
      }
      if (wl.yoy_cost_usd == null) {
        return <DeltaIndicator current={0} previous={0} unavailable />;
      }
      const yoy = deltaPair(
        wl.gross_current_cost_usd,
        wl.current_cost_usd,
        wl.gross_yoy_cost_usd,
        wl.yoy_cost_usd,
      );
      return <DeltaIndicator current={yoy.current} previous={yoy.previous} />;
    },
  };

  return (
    <Table
      columns={columns(isMtd)}
      data={workloads}
      cellRenderers={cellRenderers}
      tableId={TABLE_ID}
      ariaLabel="Workload breakdown"
      getRowId={(wl) => wl.name}
      showIndex={false}
      showFilters={false}
      defaultSorting={[]}
    />
  );
}
