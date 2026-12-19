import { memo, useState, useEffect, useRef } from "react";
import {
  AreaChart,
  Area,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
} from "recharts";
import { useTunnelStore } from "../../store/tunnelStore";
import { formatClockTime } from "../../workers/dataProcessorCore";
import { StatusDot } from "../ui";

interface DataPoint {
  time: string;
  download: number;
  upload: number;
}

const SAMPLE_COUNT = 20;

export const TrafficChart = memo(function TrafficChart() {
  const [data, setData] = useState<DataPoint[]>(() =>
    Array.from({ length: SAMPLE_COUNT }, () => ({
      time: "",
      download: 0,
      upload: 0,
    })),
  );
  const [liveStats, setLiveStats] = useState({ dl: 0, ul: 0 });
  const lastStatsRef = useRef({ dl: 0, ul: 0 });

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    if (typeof window !== "undefined" && window.api?.onTrafficData) {
      unsubscribe = window.api.onTrafficData((download, upload) => {
        lastStatsRef.current = {
          dl: Math.round(download),
          ul: Math.round(upload),
        };
      });
    }

    const interval = setInterval(() => {
      if (document.hidden) return;
      const isTunnelLive = useTunnelStore
        .getState()
        .tunnels.some((t) => t.status === "running");
      const nextStats = isTunnelLive ? lastStatsRef.current : { dl: 0, ul: 0 };
      setLiveStats(nextStats);
      const timeLabel = formatClockTime(Date.now());
      setData((currentData) => [
        ...currentData.slice(1),
        {
          time: timeLabel,
          download: nextStats.dl,
          upload: nextStats.ul,
        },
      ]);
    }, 1000);

    return () => {
      clearInterval(interval);
      unsubscribe?.();
    };
  }, []);

  const isRunning = useTunnelStore((state) =>
    state.tunnels.some((t) => t.status === "running"),
  );
  const isConnecting = useTunnelStore((state) =>
    state.tunnels.some((t) => t.status === "starting" || t.status === "reconnecting"),
  );

  const tone = isRunning ? "live" : isConnecting ? "connecting" : "idle";
  const statusText = isRunning ? "Live" : isConnecting ? "Connecting" : "Offline";

  return (
    <div className="w-full rounded-lg border border-(--border) bg-(--surface-card) p-3">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-1.5">
          <StatusDot tone={tone} className="w-1.5 h-1.5" />
          <span className="text-[11px] font-medium text-(--text-secondary)">
            Throughput
          </span>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-(--text-muted)">
          {statusText}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-2.5">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[11px] text-(--text-muted) flex items-center gap-1.5">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-(--chart-down)" />
            Down
          </span>
          <span className="font-mono text-[12px] font-medium text-(--text-primary) tabular-nums truncate">
            {liveStats.dl} KB/s
          </span>
        </div>
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[11px] text-(--text-muted) flex items-center gap-1.5">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-(--chart-up)" />
            Up
          </span>
          <span className="font-mono text-[12px] font-medium text-(--text-primary) tabular-nums truncate">
            {liveStats.ul} KB/s
          </span>
        </div>
      </div>

      <div className="h-14 w-full min-h-14 min-w-25">
        <ResponsiveContainer width="100%" height={56} minWidth={100} minHeight={56}>
          <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} strokeDasharray="2 2" />
            <XAxis dataKey="time" hide />
            <YAxis hide domain={[0, "dataMax + 10"]} />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--surface-elevated)",
                border: "1px solid var(--border-strong)",
                borderRadius: "8px",
                fontSize: "11px",
                fontFamily: "var(--font-code)",
                padding: "4px 8px",
                color: "var(--text-primary)",
                boxShadow: "var(--shadow-popover)",
              }}
              itemStyle={{ padding: "1px 0", color: "var(--text-primary)" }}
              labelStyle={{ color: "var(--text-muted)", marginBottom: "2px", fontSize: "11px" }}
              formatter={(value, name) => [`${String(value ?? 0)} KB/s`, name === "download" ? "Down" : "Up"]}
            />
            <Area
              type="monotone"
              dataKey="download"
              stroke="var(--chart-down)"
              strokeWidth={1.5}
              fill="var(--chart-down)"
              fillOpacity={0.14}
              isAnimationActive={false}
            />
            <Area
              type="monotone"
              dataKey="upload"
              stroke="var(--chart-up)"
              strokeWidth={1.5}
              fill="var(--chart-up)"
              fillOpacity={0.10}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});
