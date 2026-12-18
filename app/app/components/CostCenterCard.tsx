import { useState } from "react";
import { Link } from "react-router";
import { Card, Badge, DeltaIndicator } from "@cytario/design";
import type { CostCenter, MtdComparison } from "~/types/cost-data";
import { formatUsd, formatPartialPeriodLabel } from "~/lib/format";
import { deltaPair, grossDiffersFromNet } from "~/lib/gross";
import { WorkloadTable } from "./WorkloadTable";

interface CostCenterCardProps {
  costCenter: CostCenter;
  period: string;
  isMtd?: boolean;
  mtdComparison?: MtdComparison;
}

export function CostCenterCard({
  costCenter,
  period,
  isMtd,
  mtdComparison,
}: CostCenterCardProps) {
  const [expanded, setExpanded] = useState(false);

  // Find MTD like-for-like prior cost for this cost center
  const mtdCostCenter =
    isMtd && mtdComparison
      ? mtdComparison.cost_centers.find((mc) => mc.name === costCenter.name)
      : undefined;
  const mtdPriorNet =
    mtdCostCenter !== undefined
      ? mtdCostCenter.prior_partial_cost_usd
      : costCenter.prev_month_cost_usd;

  // Primary figure is the pre-credit on-demand cost; falls back to the
  // amortized value for data written before the gross fields existed.
  const currentCost =
    costCenter.gross_current_cost_usd ?? costCenter.current_cost_usd;
  const mom = deltaPair(
    costCenter.gross_current_cost_usd,
    costCenter.current_cost_usd,
    mtdCostCenter !== undefined
      ? mtdCostCenter.gross_prior_partial_cost_usd
      : costCenter.gross_prev_month_cost_usd,
    mtdPriorNet,
  );
  const yoy =
    costCenter.yoy_cost_usd != null
      ? deltaPair(
          costCenter.gross_current_cost_usd,
          costCenter.current_cost_usd,
          costCenter.gross_yoy_cost_usd,
          costCenter.yoy_cost_usd,
        )
      : null;

  // Top mover uses gross-vs-gross when gross fields are present (comparing
  // like with like), falling back to net.
  const topMover =
    costCenter.workloads.length > 0
      ? costCenter.workloads.reduce(
          (best, wl) => {
            const mtdWl = mtdCostCenter?.workloads.find(
              (mw) => mw.name === wl.name,
            );
            const pair = deltaPair(
              wl.gross_current_cost_usd,
              wl.current_cost_usd,
              mtdWl !== undefined
                ? mtdWl.gross_prior_partial_cost_usd
                : wl.gross_prev_month_cost_usd,
              mtdWl !== undefined
                ? mtdWl.prior_partial_cost_usd
                : wl.prev_month_cost_usd,
            );
            const delta = Math.abs(pair.current - pair.previous);
            return delta > best.delta
              ? {
                  name: wl.name,
                  delta,
                  wl,
                  prev: pair.previous,
                  current: pair.current,
                }
              : best;
          },
          {
            name: "",
            delta: 0,
            wl: costCenter.workloads[0],
            prev:
              costCenter.workloads[0].gross_prev_month_cost_usd ??
              costCenter.workloads[0].prev_month_cost_usd,
            current:
              costCenter.workloads[0].gross_current_cost_usd ??
              costCenter.workloads[0].current_cost_usd,
          },
        )
      : null;

  const topMoverPct =
    topMover && topMover.prev !== 0
      ? (((topMover.current - topMover.prev) / topMover.prev) * 100).toFixed(1)
      : topMover && topMover.current > 0
        ? "New"
        : "0.0";
  const momLabel =
    isMtd && mtdComparison
      ? `vs ${formatPartialPeriodLabel(mtdComparison.prior_partial_start, mtdComparison.prior_partial_end_exclusive)}`
      : "MoM";

  const detailUrl = `/cost-center/${encodeURIComponent(costCenter.name)}?period=${period}`;

  return (
    <Card>
      <div className="p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setExpanded(!expanded)}
              className="hover:bg-gray-100 rounded p-0.5 transition-colors"
              aria-label={expanded ? "Collapse" : "Expand"}
              aria-expanded={expanded}
            >
              <span
                className={`transform transition-transform inline-block ${expanded ? "rotate-90" : ""}`}
              >
                ▶
              </span>
            </button>
            <Link
              to={detailUrl}
              className="font-semibold text-lg text-primary-600 hover:underline"
            >
              {costCenter.name}
            </Link>
            {costCenter.is_split_charge && (
              <Badge color="slate">Split Charge</Badge>
            )}
          </div>
          <span className="text-xl font-semibold">
            {costCenter.is_split_charge ? (
              <span className="text-sm font-normal text-gray-400">
                Allocated
              </span>
            ) : (
              formatUsd(currentCost)
            )}
          </span>
        </div>
        {!costCenter.is_split_charge &&
          grossDiffersFromNet(
            costCenter.gross_current_cost_usd ?? costCenter.current_cost_usd,
            costCenter.gross_current_cost_usd != null
              ? costCenter.current_cost_usd
              : null,
          ) && (
            <div className="mt-1 ml-7 text-xs text-gray-400">
              Amortized: {formatUsd(costCenter.current_cost_usd)}
            </div>
          )}
        {costCenter.is_split_charge ? (
          <div className="mt-2 ml-7 text-sm text-gray-400">
            Costs allocated to other cost centers
          </div>
        ) : (
          <div className="flex items-center gap-6 mt-2 ml-7 text-sm">
            <DeltaIndicator
              current={mom.current}
              previous={mom.previous}
              label={momLabel}
            />
            {isMtd ? (
              <DeltaIndicator
                current={0}
                previous={0}
                unavailable
                unavailableText="YoY N/A (MTD)"
                label=""
              />
            ) : yoy != null ? (
              <DeltaIndicator
                current={yoy.current}
                previous={yoy.previous}
                label="YoY"
              />
            ) : (
              <DeltaIndicator
                current={0}
                previous={0}
                unavailable
                unavailableText="YoY N/A"
              />
            )}
          </div>
        )}
        <div className="mt-1 ml-7 text-xs text-gray-500">
          {costCenter.workloads.length} workloads
          {topMover && (
            <>
              {" "}
              · Top mover: {topMover.name} (
              {topMoverPct === "New" ? "New" : `${topMoverPct}%`}{" "}
              {isMtd && mtdComparison ? "partial" : "MoM"})
            </>
          )}
        </div>
      </div>
      {expanded && (
        <div className="px-4 pb-4 border-t border-gray-200">
          <div className="pt-3">
            <WorkloadTable
              workloads={costCenter.workloads}
              period={period}
              isMtd={isMtd}
              mtdCostCenter={mtdCostCenter}
            />
          </div>
        </div>
      )}
    </Card>
  );
}
