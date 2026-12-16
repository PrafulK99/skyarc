/**
 * Engines Skyarc can run on. Plan engines start the vendor's own CLI, which
 * the user signed in to; API engines run Skyarc's own agent loop.
 */
export type EngineKind = "plan" | "api" | "local";

export interface EngineInfo {
  readonly id: string;
  readonly kind: EngineKind;
  readonly label: string;
  /** Command started for plan engines. Never a path into vendor credential folders. */
  readonly command?: string;
}

export const ENGINES: readonly EngineInfo[] = [
  { id: "claude-plan", kind: "plan", label: "Claude plan (Claude Code)", command: "claude" },
  { id: "antigravity-plan", kind: "plan", label: "Antigravity plan", command: "agy" },
  { id: "chatgpt-plan", kind: "plan", label: "ChatGPT plan (Codex)", command: "codex" },
  { id: "anthropic-api", kind: "api", label: "Anthropic API key" },
  { id: "ollama", kind: "local", label: "Local model (Ollama)" },
];

export function findEngine(id: string): EngineInfo | undefined {
  return ENGINES.find((engine) => engine.id === id);
}
