import React, { useId } from "react";
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import type { ThemeTokens } from "@tracy/shared";

function mix(hex: string, white: number): string {
  const clean = (hex || "#3E6FB0").replace("#", "");
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const m = (c: number) => Math.round(c + (255 - c) * white);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

export function ThemeBannerSvg({ tokens, height = 128 }: { tokens: ThemeTokens; height?: number }) {
  const gid = "sky" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const scene = tokens.scene || (tokens.animation === "petal" || tokens.animation === "leaf" ? "spring" : "winter");
  const isWinter = scene === "winter" || scene === "ocean";

  return (
    <Svg width="100%" height={height} viewBox="0 0 800 180" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={mix(tokens.secondary, isWinter ? 0.55 : 0.6)} />
          <Stop offset="1" stopColor={mix(tokens.soft, isWinter ? 0.2 : 0.1)} />
        </LinearGradient>
      </Defs>
      <Rect width="800" height="180" fill={`url(#${gid})`} />
      {isWinter ? (
        <>
          <Circle cx="690" cy="52" r="26" fill="#FFFFFF" opacity={0.9} />
          <Circle cx="700" cy="46" r="24" fill={mix(tokens.secondary, 0.55)} />
          <Path d="M0 120 Q120 70 240 112 T480 104 T800 96 V180 H0Z" fill={mix(tokens.secondary, 0.35)} />
          <Path d="M0 140 Q160 104 330 136 T640 128 T800 132 V180 H0Z" fill={mix(tokens.secondary, 0.65)} />
          <Path d="M0 158 Q200 138 420 156 T800 150 V180 H0Z" fill="#FFFFFF" />
          {[
            [560, 118, 1],
            [596, 126, 0.8],
            [628, 116, 1.1],
            [520, 132, 0.7],
          ].map(([x, y, s], i) => (
            <G key={i} transform={`translate(${x} ${y}) scale(${s})`}>
              <Rect x="-3" y="18" width="6" height="12" fill={mix(tokens.primary, 0.2)} />
              <Path d="M0 -26 L16 0 H8 L20 18 H-20 L-8 0 H-16Z" fill={mix(tokens.primary, 0.1)} />
              <Path d="M0 -26 L8 -12 H-8Z M-12 8 H12 L16 14 H-16Z" fill="#FFFFFF" opacity={0.85} />
            </G>
          ))}
          {[
            [80, 30, 3],
            [260, 22, 2.5],
            [470, 18, 3],
            [620, 34, 2.5],
            [760, 20, 3],
            [420, 90, 2],
          ].map(([x, y, r], i) => (
            <Circle key={i} cx={x} cy={y} r={r} fill="#FFFFFF" opacity={0.85} />
          ))}
        </>
      ) : (
        <>
          <Circle cx="690" cy="54" r="28" fill={mix(tokens.accent, 0.35)} />
          <Circle cx="690" cy="54" r="40" fill={mix(tokens.accent, 0.6)} opacity={0.35} />
          <Path d="M0 122 Q140 84 300 118 T600 108 T800 100 V180 H0Z" fill={mix(tokens.secondary, 0.25)} />
          <Path d="M0 146 Q180 116 380 142 T800 136 V180 H0Z" fill={mix(tokens.primary, 0.45)} />
          <Path d="M0 164 Q220 150 440 162 T800 158 V180 H0Z" fill={mix(tokens.primary, 0.25)} />
          {[
            [520, 130],
            [570, 140],
            [620, 128],
            [670, 142],
          ].map(([x, y], i) => (
            <G key={i} transform={`translate(${x} ${y})`}>
              <Line x1="0" y1="0" x2="0" y2="16" stroke={mix(tokens.primary, 0.1)} strokeWidth="2" />
              <Circle cx="-5" cy="0" r="4" fill={i % 2 ? "#F7B6C8" : "#FFFFFF"} />
              <Circle cx="5" cy="0" r="4" fill={i % 2 ? "#F7B6C8" : "#FFFFFF"} />
              <Circle cx="0" cy="-5" r="4" fill={i % 2 ? "#F7B6C8" : "#FFFFFF"} />
              <Circle cx="0" cy="5" r="4" fill={i % 2 ? "#F7B6C8" : "#FFFFFF"} />
              <Circle r="2.5" fill={tokens.accent} />
            </G>
          ))}
          {[
            [420, 60],
            [480, 86],
          ].map(([x, y], i) => (
            <G key={i} transform={`translate(${x} ${y})`}>
              <Ellipse cx="-5" cy="0" rx="6" ry="4" fill="#FFFFFF" opacity={0.9} />
              <Ellipse cx="5" cy="0" rx="6" ry="4" fill={mix(tokens.accent, 0.4)} opacity={0.9} />
            </G>
          ))}
        </>
      )}
    </Svg>
  );
}
