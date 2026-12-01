/** Constants for AgentCard. */

/** Known model → chip colour (matches the design mock). */
export const MODEL_COLOR: Record<string, string> = {
  "gpt-4.1": "#3b82f6",
  "gpt-4o": "#10b981",
  "gpt-4o-mini": "#8b5cf6",
  o1: "#f59e0b",
};

/** Colours for models not listed above. Chosen so neighbouring hues stay distinct. */
export const MODEL_PALETTE: readonly string[] = [
  "#ec4899",
  "#06b6d4",
  "#ef4444",
  "#84cc16",
  "#f97316",
  "#14b8a6",
  "#a855f7",
  "#eab308",
];
