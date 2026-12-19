"use client";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DormGraph } from "@/domain/types";
import { shortWon } from "@/lib/format";

export default function CostGraph({ graph, days }: { graph: DormGraph; days: number }) {
  const now = graph.points[days - 1];
  return (
    <div className="chart" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <LineChart
          data={graph.points}
          margin={{ left: 0, right: 16, bottom: 0, top: 14 }}
          accessibilityLayer={false}
        >
          <CartesianGrid vertical={false} stroke="#e1e9eb" strokeDasharray="4 4" />
          <XAxis
            type="number"
            dataKey="days"
            domain={[1, graph.points.length]}
            axisLine={false}
            tickLine={false}
            tickFormatter={(n) => n + "일"}
            tick={{ fontSize: 12, fill: "#546576" }}
            minTickGap={16}
          />
          <YAxis
            tickFormatter={(n) => n / 10000 + "만"}
            width={52}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 12, fill: "#546576" }}
          />
          <Tooltip
            formatter={(value) => shortWon(Number(value))}
            labelFormatter={(d) => d + "일"}
            contentStyle={{ borderRadius: 12 }}
          />
          <ReferenceLine x={days} strokeDasharray="4 3" stroke="#758ca1" />
          <Line
            type="linear"
            name="통학"
            dataKey="homeKrw"
            stroke="#007b6b"
            strokeWidth={3}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="linear"
            name="수경재"
            dataKey="dormKrw"
            stroke="#d18125"
            strokeWidth={3}
            dot={false}
            isAnimationActive={false}
          />
          <ReferenceDot
            x={days}
            y={now.homeKrw}
            fill="#007b6b"
            stroke="white"
            strokeWidth={2}
            r={6}
          />
          <ReferenceDot
            x={days}
            y={now.dormKrw}
            fill="#d18125"
            stroke="white"
            strokeWidth={2}
            r={6}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
