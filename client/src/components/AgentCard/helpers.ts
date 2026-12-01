import { MODEL_COLOR, MODEL_PALETTE } from "./constants";

/** Stable palette colour for a model name (same name → same colour on every card and reload). */
export function paletteColor(model: string): string {
  let h = 0;
  for (let i = 0; i < model.length; i++) h = (h * 31 + model.charCodeAt(i)) >>> 0;
  return MODEL_PALETTE[h % MODEL_PALETTE.length]!;
}

/** Chip colour for an agent's model: the fixed colour if known, else a stable palette colour. */
export function modelColor(model: string): string {
  return MODEL_COLOR[model] ?? paletteColor(model);
}
