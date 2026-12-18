import { useEffect, useState, lazy, Suspense } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { MetricCard, DeltaIndicator, Banner } from "@cytario/design";
import type { CostSummary, UsageTypeCostRow } from "~/types/cost-data";
import { fetchSummary } from "~/lib/data";
import { initAuth, isAuthenticated, login } from "~/lib/auth";
import { getConfig } from "~/lib/config";
import { getAwsCredentials } from "~/lib/credentials";
import { buildS3ConfigStatements } from "~/lib/duckdb-config";
import { formatUsd } from "~/lib/format";
import { grossDiffersFromNet } from "~/lib/gross";
import { queryUsageTypeRows } from "~/lib/parquet-query";
import { Header } from "~/components/Header";
import { Footer } from "~/components/Footer";

const UsageTypeTable = lazy(() =>
  import("~/components/UsageTypeTable").then((m) => ({
    default: m.UsageTypeTable,
  })),
);

export function meta() {
  return [{ title: "Dapanoskop — Workload Detail" }];
}

export default function WorkloadDetail() {
  const { name } = useParams();
  const [searchParams] = useSearchParams();
  const period = searchParams.get("period") ?? "";

  const [summary, setSummary] = useState<CostSummary | null>(null);
  const [usageRows, setUsageRows] = useState<UsageTypeCostRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let worker: Worker | undefined;
    let db: import("@duckdb/duckdb-wasm").AsyncDuckDB | undefined;

    async function loadData() {
      try {
        const summaryData = await fetchSummary(period);
        if (cancelled) return;
        setSummary(summaryData);

        const cfg = await getConfig();
        const duckdb = await import("@duckdb/duckdb-wasm");
        if (cancelled) return;

        const DUCKDB_BUNDLES = {
          mvp: {
            mainModule: `${window.location.origin}/duckdb/duckdb-eh.wasm`,
            mainWorker: `${window.location.origin}/duckdb/duckdb-browser-eh.worker.js`,
          },
          eh: {
            mainModule: `${window.location.origin}/duckdb/duckdb-eh.wasm`,
            mainWorker: `${window.location.origin}/duckdb/duckdb-browser-eh.worker.js`,
          },
        };

        const bundle = await duckdb.selectBundle(DUCKDB_BUNDLES);
        if (!bundle.mainWorker) throw new Error("DuckDB bundle has no worker");
        worker = new Worker(bundle.mainWorker);
        const logger = new duckdb.VoidLogger();
        db = new duckdb.AsyncDuckDB(logger, worker);
        await db.instantiate(bundle.mainModule);
        if (cancelled) return;

        let parquetSource: string;
        const conn = await db.connect();

        if (cfg.authBypass) {
          const dataBase = import.meta.env.VITE_DATA_BASE_URL ?? "/data";
          const parquetUrl = `${dataBase}/${period}/cost-by-usage-type.parquet`;
          const response = await fetch(parquetUrl);
          if (!response.ok)
            throw new Error(`Failed to fetch parquet: ${response.status}`);
          const buffer = new Uint8Array(await response.arrayBuffer());
          await db.registerFileBuffer("usage.parquet", buffer);
          parquetSource = "'usage.parquet'";
        } else {
          await conn.query("SET builtin_httpfs = false");
          await conn.query("LOAD httpfs");
          await conn.query("SET enable_object_cache = true");
          await conn.query("SET http_keep_alive = true");
          const creds = await getAwsCredentials();
          const stmts = buildS3ConfigStatements({
            region: cfg.awsRegion,
            accessKeyId: creds.accessKeyId,
            secretAccessKey: creds.secretAccessKey,
            sessionToken: creds.sessionToken,
          });
          for (const stmt of stmts) {
            await conn.query(stmt);
          }
          parquetSource = `'s3://${cfg.dataBucketName}/${period}/cost-by-usage-type.parquet'`;
        }

        try {
          const { rows } = await queryUsageTypeRows(
            async (sql) => {
              const stmt = await conn.prepare(sql);
              try {
                return await stmt.query(name);
              } finally {
                await stmt.close();
              }
            },
            parquetSource,
            "WHERE workload = ?\n            ORDER BY cost_usd DESC",
          );

          if (!cancelled) setUsageRows(rows);
        } finally {
          await conn.close();
        }
      } catch (e) {
        if (!cancelled) {
          setError(
            import.meta.env.DEV
              ? `Failed to load workload detail: ${e}`
              : "Failed to load workload detail. Please try again later.",
          );
        }
      } finally {
        if (db) await db.terminate().catch(() => {});
        if (worker) worker.terminate();
        if (!cancelled) setLoading(false);
      }
    }

    async function init() {
      await initAuth();
      if (cancelled) return;
      if (!isAuthenticated()) {
        login();
        return;
      }
      if (!period || !name) return;
      if (!/^\d{4}-\d{2}$/.test(period)) return;
      await loadData();
    }
    init();

    return () => {
      cancelled = true;
    };
  }, [period, name]);

  // Find workload in summary. If duplicate workload names exist across cost
  // centers, this picks the first match — acceptable since App tag values are
  // unique identifiers and duplicates would indicate a data issue upstream.
  const workload = summary?.cost_centers
    .flatMap((cc) => cc.workloads.map((wl) => ({ ...wl, costCenter: cc.name })))
    .find((wl) => wl.name === name);

  return (
    <div className="min-h-screen bg-gray-50">
      <Header period={period} />

      <main className="max-w-5xl mx-auto px-6 py-6 space-y-6">
        <div className="flex items-center gap-4">
          <Link
            to={`/?period=${period}`}
            className="text-primary-600 hover:underline text-sm"
          >
            &larr; Back to Report
          </Link>
          {summary && (
            <span className="text-sm text-gray-500">
              {new Date(
                parseInt(period.split("-")[0]),
                parseInt(period.split("-")[1]) - 1,
              ).toLocaleDateString("en-US", {
                month: "long",
                year: "numeric",
              })}
            </span>
          )}
        </div>

        {workload && (
          <>
            <div>
              <h2 className="text-2xl font-bold">Workload: {workload.name}</h2>
              <p className="text-sm text-gray-500 mt-1">
                Cost Center: {workload.costCenter}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <MetricCard
                label="Current"
                value={formatUsd(
                  workload.gross_current_cost_usd ?? workload.current_cost_usd,
                )}
                secondary={
                  grossDiffersFromNet(
                    workload.gross_current_cost_usd ??
                      workload.current_cost_usd,
                    workload.gross_current_cost_usd != null
                      ? workload.current_cost_usd
                      : null,
                  )
                    ? `Amortized: ${formatUsd(workload.current_cost_usd)}`
                    : undefined
                }
              />
              <MetricCard
                label="vs Last Month"
                value={
                  <DeltaIndicator
                    current={
                      workload.gross_current_cost_usd ??
                      workload.current_cost_usd
                    }
                    previous={
                      workload.gross_prev_month_cost_usd ??
                      workload.prev_month_cost_usd
                    }
                  />
                }
              />
              <MetricCard
                label="vs Last Year"
                value={
                  workload.yoy_cost_usd != null ? (
                    <DeltaIndicator
                      current={
                        workload.gross_current_cost_usd ??
                        workload.current_cost_usd
                      }
                      previous={
                        workload.gross_yoy_cost_usd ?? workload.yoy_cost_usd
                      }
                    />
                  ) : (
                    <DeltaIndicator current={0} previous={0} unavailable />
                  )
                }
              />
            </div>
          </>
        )}

        {loading && (
          <div className="text-center py-12">
            <div className="inline-block animate-pulse text-primary-600 font-medium">
              Loading usage type data...
            </div>
          </div>
        )}

        {error && <Banner variant="danger">{error}</Banner>}

        {!loading && usageRows.length > 0 && summary && (
          <Suspense fallback={<div>Loading table...</div>}>
            <UsageTypeTable
              rows={usageRows}
              currentPeriod={summary.periods.current}
              prevPeriod={summary.periods.prev_month}
              yoyPeriod={summary.periods.yoy}
            />
          </Suspense>
        )}
      </main>

      <Footer />
    </div>
  );
}
