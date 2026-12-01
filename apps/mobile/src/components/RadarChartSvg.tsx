import React from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Polygon, Text as SvgText } from "react-native-svg";

export interface RadarDatum {
  label: string;
  value: number; // 0..1
}

export function RadarChartSvg({
  data,
  color = "#3E6FB0",
  size = 280,
}: {
  data: RadarDatum[];
  color?: string;
  size?: number;
}) {
  const n = data.length;
  if (n < 3) return null;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 52;
  const pt = (i: number, radius: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [cx + radius * Math.cos(a), cy + radius * Math.sin(a)] as const;
  };
  const ring = (k: number) => data.map((_, i) => pt(i, r * k).join(",")).join(" ");
  const clamp = (v: number) => Math.max(0.08, Math.min(1, v));
  const valuePts = data.map((d, i) => pt(i, r * clamp(d.value)).join(",")).join(" ");

  return (
    <View style={{ alignItems: "center" }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {[0.25, 0.5, 0.75, 1].map((k) => (
          <Polygon
            key={k}
            points={ring(k)}
            fill={k === 1 ? "rgba(255,255,255,0.65)" : "none"}
            stroke="#DFE4EC"
            strokeWidth={1}
            strokeDasharray={k === 1 ? undefined : "3,3"}
          />
        ))}
        {data.map((_, i) => {
          const [x, y] = pt(i, r);
          return <Line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#E6EAF0" strokeWidth={1} />;
        })}
        <Polygon points={valuePts} fill={color} fillOpacity={0.2} stroke={color} strokeWidth={2.2} />
        {data.map((d, i) => {
          const [x, y] = pt(i, r * clamp(d.value));
          return <Circle key={i} cx={x} cy={y} r={3.5} fill="#FFFFFF" stroke={color} strokeWidth={2} />;
        })}
        {data.map((d, i) => {
          const [x, y] = pt(i, r + 18);
          const anchor = x < cx - 6 ? "end" : x > cx + 6 ? "start" : "middle";
          return (
            <SvgText key={i} x={x} y={y + 4} fontSize={10.5} fontWeight="700" fill="#5B6472" textAnchor={anchor}>
              {d.label}
            </SvgText>
          );
        })}
      </Svg>
    </View>
  );
}
