/** Rust sends an error as `{ "<kind>": "<message>" }`. */
const TITLES: Record<string, string> = {
  Pty: "Terminal Error",
  Ai: "AI Error",
  Db: "Database Error",
  Config: "Config Error",
  Io: "Error",
  Sidecar: "Agent Error",
  Lsp: "Language Server Error",
  Update: "Update Error",
};

export function errorTitle(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const kind = Object.keys(error).find((key) => key in TITLES);
  return kind && TITLES[kind];
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error !== "object" || error === null) return String(error);
  const text = Object.values(error).find((value) => typeof value === "string" && value !== "");
  return typeof text === "string" ? text : JSON.stringify(error);
}
