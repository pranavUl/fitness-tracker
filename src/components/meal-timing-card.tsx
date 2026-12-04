"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Clock } from "lucide-react";
import {
  amountAfter,
  finalOf,
  formatMinute,
  mean,
  pastCurves,
  useIntakeEvents,
  valueAt,
  type IntakeField,
  type Point,
} from "@/lib/intake";
import { computeOpenDay } from "@/lib/nutrition-day";
import { cn } from "@/lib/utils";

const FIELDS: Record<IntakeField, { label: string; color: string }> = {
  protein: { label: "Protein", color: "#ea580c" },
  carbs: { label: "Carbs", color: "#d97706" },
};
const BEFORE_COLOR = "rgba(255,255,255,0.28)";
const GRID_STROKE = "rgba(255,255,255,0.06)";
const TICK_STYLE = { fontSize: 10, fill: "rgba(255,255,255,0.45)" };
const TOOLTIP_STYLE = {
  background: "#1c2420",
  border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: "0.75rem",
  fontSize: "12px",
};

// Full 24 hours in 3-hour blocks, 6 AM → 6 AM the next morning (a day stays
// open past midnight until finished). Anything before 6 AM lands in the first
// block and anything after the next 6 AM in the last, so the blocks add up to
// the day's total.
const START = 6 * 60;
const BLOCK = 3 * 60;
const BLOCKS = 8;
const AFTERNOON = 15 * 60;
const LATE = 21 * 60;
const MIDNIGHT = 24 * 60;
/** Compare the last N days against the N days right before them. */
const PERIODS = [7, 14] as const;
type Period = (typeof PERIODS)[number];

function tickLabel(m: number): string {
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`;
}

interface Stats {
  byAfternoon: number;
  late: number;
  afterMidnight: number;
  total: number;
}

/** Average grams per day: in by 3 PM, after 9 PM, after midnight, and in total. */
function stats(curves: Point[][]): Stats | null {
  if (curves.length === 0) return null;
  return {
    byAfternoon: mean(curves.map((c) => valueAt(c, AFTERNOON))),
    late: mean(curves.map((c) => amountAfter(c, LATE))),
    afterMidnight: mean(curves.map((c) => amountAfter(c, MIDNIGHT))),
    total: mean(curves.map(finalOf)),
  };
}

/** Running total just before this minute (an entry at exactly 9:00 counts toward 9–12). */
function totalBefore(c: Point[], m: number): number {
  return valueAt(c, m - 0.01);
}

/** Average grams eaten in block i (0 = 6–9 AM). */
function blockGrams(curves: Point[][], i: number): number | null {
  if (curves.length === 0) return null;
  const from = START + i * BLOCK;
  return Math.round(
    mean(
      curves.map((c) => {
        const start = i === 0 ? 0 : totalBefore(c, from);
        const end = i === BLOCKS - 1 ? finalOf(c) : totalBefore(c, from + BLOCK);
        return end - start;
      })
    )
  );
}

/** When in the day food gets eaten: the last few days vs the same stretch before. */
export function MealTimingCard() {
  const events = useIntakeEvents();
  const [field, setField] = useState<IntakeField>("protein");
  const [period, setPeriod] = useState<Period>(7);
  const [openDay, setOpenDay] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setOpenDay(computeOpenDay()), 0);
    return () => clearTimeout(t);
  }, []);

  const view = useMemo(() => {
    if (!events || !openDay) return null;
    const recent = pastCurves(events, field, openDay, 1, period);
    const before = pastCurves(events, field, openDay, period + 1, period * 2);
    const showBefore = before.length >= 2;
    const rows = [];
    for (let i = 0; i < BLOCKS; i++) {
      const m = START + i * BLOCK;
      rows.push({
        m,
        label: tickLabel(m),
        recent: blockGrams(recent, i),
        before: showBefore ? blockGrams(before, i) : null,
      });
    }
    return {
      days: pastCurves(events, field, openDay, 1, 28).length,
      recentDays: recent.length,
      rows,
      showBefore,
      now: stats(recent),
      then: showBefore ? stats(before) : null,
    };
  }, [events, field, openDay, period]);

  const { color, label } = FIELDS[field];

  return (
    <div className="rounded-2xl border border-border bg-card p-4 mb-4">
      <div className="flex items-center gap-2 mb-3">
        <Clock className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold">Meal Timing</h2>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted/40 border border-border p-0.5 mb-3">
        {(Object.keys(FIELDS) as IntakeField[]).map((f) => (
          <button
            key={f}
            onClick={() => setField(f)}
            className={cn(
              "h-8 rounded-md text-sm transition-colors",
              field === f ? "bg-background font-medium" : "text-muted-foreground"
            )}
          >
            {FIELDS[f].label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted/40 border border-border p-0.5 mb-3">
        {PERIODS.map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={cn(
              "h-7 rounded-md text-xs whitespace-nowrap transition-colors",
              period === p ? "bg-background font-medium" : "text-muted-foreground"
            )}
          >
            {`Last ${p} days`}
          </button>
        ))}
      </div>

      {!view ? (
        <div className="h-[230px] rounded-lg bg-muted/30 animate-pulse" />
      ) : view.recentDays === 0 ? (
        <div className="h-[170px] flex items-center justify-center rounded-lg border border-dashed border-border">
          <p className="text-xs text-muted-foreground text-center px-6">
            {view.days === 0
              ? `Fills in as you log ${label.toLowerCase()} through the day on Home. Log food as you eat it and finish the day when you're done.`
              : `No ${label.toLowerCase()} timing in the last ${period} days. Log it as you eat on Home.`}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 mb-3">
            <StatTile
              label="By 3 PM"
              value={view.now!.byAfternoon}
              delta={view.then ? view.now!.byAfternoon - view.then.byAfternoon : null}
              higherIsBetter
            />
            <StatTile
              label="After 9 PM"
              value={view.now!.late}
              delta={view.then ? view.now!.late - view.then.late : null}
            />
            <StatTile
              label="After midnight"
              value={view.now!.afterMidnight}
              delta={view.then ? view.now!.afterMidnight - view.then.afterMidnight : null}
            />
          </div>

          <ResponsiveContainer width="100%" height={170}>
            <BarChart data={view.rows} barGap={2} barCategoryGap="18%">
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
              <XAxis
                dataKey="label"
                interval={0}
                tick={TICK_STYLE}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                domain={[0, "auto"]}
                tickCount={4}
                allowDecimals={false}
                tickFormatter={(v: number) => `${v}g`}
                tick={TICK_STYLE}
                tickLine={false}
                axisLine={false}
                width={36}
              />
              <Tooltip
                cursor={{ fill: "rgba(255,255,255,0.05)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof view.rows)[number];
                  return (
                    <div style={TOOLTIP_STYLE} className="px-3 py-2 space-y-0.5">
                      <p className="text-[10px] text-muted-foreground">
                        {`${formatMinute(row.m)} – ${formatMinute(row.m + BLOCK)}`}
                      </p>
                      {row.recent != null && (
                        <p className="text-sm font-semibold" style={{ color }}>
                          {`${row.recent}g · last ${period} days`}
                        </p>
                      )}
                      {row.before != null && (
                        <p className="text-xs text-muted-foreground">{`${row.before}g · ${period} before`}</p>
                      )}
                    </div>
                  );
                }}
              />
              {view.showBefore && (
                <Bar dataKey="before" fill={BEFORE_COLOR} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              )}
              <Bar dataKey="recent" fill={color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-2 text-[10px] text-muted-foreground/60">
            {`Average ${label.toLowerCase()} eaten in each 3-hour block, by start time (about ${Math.round(view.now!.total)}g/day lately`}
            {view.then ? `, ${Math.round(view.then.total)}g before). ` : "). "}
            {view.showBefore
              ? `Color = last ${period} days (${view.recentDays}), gray = the ${period} days before.`
              : `Last ${view.recentDays} day${view.recentDays === 1 ? "" : "s"}; gray comparison bars appear once the ${period} days before have data.`}
          </p>
        </>
      )}
    </div>
  );
}

/** Average grams per day, with the change vs the period before. */
function StatTile({
  label,
  value,
  delta,
  higherIsBetter = false,
}: {
  label: string;
  value: number;
  delta: number | null;
  higherIsBetter?: boolean;
}) {
  const d = delta == null ? 0 : Math.round(delta);
  const good = higherIsBetter ? d > 0 : d < 0;
  return (
    <div className="rounded-lg bg-muted/30 px-2.5 py-2">
      <p className="text-base font-bold tabular-nums leading-tight">{`${Math.round(value)}g`}</p>
      <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
      {d !== 0 && (
        <p
          className={cn(
            "text-[10px] font-medium tabular-nums mt-0.5",
            good ? "text-emerald-400" : "text-amber-400"
          )}
        >
          {`${d > 0 ? "+" : "−"}${Math.abs(d)}g vs before`}
        </p>
      )}
    </div>
  );
}
