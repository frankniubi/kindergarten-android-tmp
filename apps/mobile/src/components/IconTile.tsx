import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { IconShape, UiStyle } from "@tracy/shared";
import { COLORS, THEME } from "../lib/theme";

/** Corner radius of a size×size tile in a shape (ANGULAR is drawn as a chamfer; 0 when it can't be). */
export function shapeRadius(size: number, shape: IconShape = THEME.iconShape, style: UiStyle = THEME.style): number {
  if (shape === "CIRCLE") return size / 2;
  if (shape === "ANGULAR") return 0;
  return style === "WARM" ? Math.round(size * 0.24) : style === "MECHANICAL" ? 2 : 4;
}

/** Icon / number tile in the user's icon shape: circle, rounded square or flat-angular (chamfered). */
export function IconTile({
  size = 32,
  bg = COLORS.black,
  border,
  shape = THEME.iconShape,
  uiStyle = THEME.style,
  style,
  children,
}: {
  size?: number;
  bg?: string;
  border?: string;
  shape?: IconShape;
  uiStyle?: UiStyle;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const box: ViewStyle = { width: size, height: size, alignItems: "center", justifyContent: "center" };
  if (shape === "ANGULAR") {
    const c = Math.max(2, Math.round(size * 0.3));
    const i = border ? 0.5 : 0;
    const e = size - i;
    const d = `M${c} ${i} H${e} V${size - c} L${size - c} ${e} H${i} V${c} Z`;
    return (
      <View style={[box, style]}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path d={d} fill={bg} stroke={border || "none"} strokeWidth={border ? 1 : 0} />
        </Svg>
        {children}
      </View>
    );
  }
  return (
    <View
      style={[
        box,
        {
          borderRadius: shapeRadius(size, shape, uiStyle),
          backgroundColor: bg,
          borderWidth: border ? 1 : 0,
          borderColor: border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
