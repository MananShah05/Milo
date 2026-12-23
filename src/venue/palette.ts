// Hex colours for the three.js scene and SVG map (they cannot read CSS tokens).
import type { Tier } from "./model";

export const PALETTE = {
  bg: "#090f24",
  ground: "#0c1430",
  floor: "#121a3c",
  concourse: "#1b2552",
  path: "#222d5e",
  wall: "#34407c",
  mint: "#3ef2c0",
  mintDim: "#1f8f78",
  floorTier: "#d6c9ff",
  lower: "#ab97f7",
  upper: "#8370dc",
  sold: "#3a4162",
  stage: "#1d2550",
  truss: "#9aa3c9",
  tower: "#585f85",
  amber: "#ffb84d",
  stairs: "#3d4678",
  kiosk: "#2c3870",
} as const;

export const tierColor = (t: Tier) =>
  t === "floor" ? PALETTE.floorTier : t === "lower" ? PALETTE.lower : PALETTE.upper;
