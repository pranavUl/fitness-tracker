"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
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
const BEFORE_COLOR = "rgba(255,255,255,0.35)";
const GRID_STROKE = "rgba(255,255,255,0.06)";
const TICK_STYLE = { fontSize: 10, fill: "rgba(255,255,255,0.45)" };
const TOOLTIP_STYLE = {
  background: "#1c2420",
  border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: "0.75rem",
  fontSize: "12px",
};

// 6 AM → 3 AM the next morning (a day stays open past midnight until finished)
const START = 6 * 60;
const END = 27 * 60;
const STEP = 30;
const TICKS = [6, 9, 12, 15, 18, 21, 24, 27].map((h) => h * 60);
const AFTERNOON = 15 * 60;
const LATE = 21 * 60;
const MIDNIGHT = 24 * 60;
/** Compare the last N days against the N days right before them. */
const PERIODS = [3, 7, 14] as const;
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

/** Average grams eaten so far by each time of day. */
function gramsCurve(curves: Point[][], m: number): number | null {
  if (curves.length === 0) return null;
  return Math.round(mean(curves.map((c) => valueAt(c, m))));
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
    for (let m = START; m <= END; m += STEP) {
      rows.push({
        m,
        recent: gramsCurve(recent, m),
        before: showBefore ? gramsCurve(before, m) : null,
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

      <div className="flex items-center gap-1.5 mb-3">
        <span className="text-[11px] text-muted-foreground mr-1">Compare</span>
        {PERIODS.map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={cn(
              "h-7 px-2.5 rounded-full border text-xs transition-colors",
              period === p
                ? "border-foreground/40 bg-background font-medium"
                : "border-border text-muted-foreground"
            )}
          >
            {`${p} days`}
          </button>
        ))}
        <span className="text-[11px] text-muted-foreground ml-1">vs the {period} before</span>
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
            <LineChart data={view.rows}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
              <XAxis
                dataKey="m"
                type="number"
                domain={[START, END]}
                ticks={TICKS}
                tickFormatter={tickLabel}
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
              <ReferenceLine x={MIDNIGHT} stroke="rgba(255,255,255,0.15)" strokeDasharray="2 4" />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof view.rows)[number];
                  return (
                    <div style={TOOLTIP_STYLE} className="px-3 py-2 space-y-0.5">
                      <p className="text-[10px] text-muted-foreground">{`By ${formatMinute(row.m)}`}</p>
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
                <Line
                  type="linear"
                  dataKey="before"
                  stroke={BEFORE_COLOR}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  dot={false}
                  activeDot={{ r: 3 }}
                  isAnimationActive={false}
                />
              )}
              <Line
                type="linear"
                dataKey="recent"
                stroke={color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
          <p className="mt-2 text-[10px] text-muted-foreground/60">
            {`Average ${label.toLowerCase()} eaten so far by each time of day (about ${Math.round(view.now!.total)}g/day lately`}
            {view.then ? `, ${Math.round(view.then.total)}g before). ` : "). "}
            {view.showBefore
              ? `Solid = last ${period} days (${view.recentDays}), dashed = the ${period} days before.`
              : `Last ${view.recentDays} day${view.recentDays === 1 ? "" : "s"}; a comparison line appears once the ${period} days before have data.`}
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
