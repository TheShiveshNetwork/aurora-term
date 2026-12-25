/** A command that was run in a terminal. */
export interface Block {
  id: string;
  session_id: string;
  command: string;
  started_at: number;
  finished_at?: number;
  exit_code?: number;
  status: "running" | "success" | "error" | "cancelled";
  /** Set when the command is done. */
  output_summary?: string;
}
