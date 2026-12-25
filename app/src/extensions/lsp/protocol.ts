/** The parts of the language server protocol that the editor handles itself. */

interface Position {
  line: number;
  character: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export interface Location {
  uri: string;
  range: Range;
}

interface LocationLink {
  targetUri: string;
  targetRange: Range;
  targetSelectionRange: Range;
}

export type DefinitionResult = Location | (Location | LocationLink)[] | null;

interface TextEdit {
  range: Range;
  newText: string;
}

export interface WorkspaceEdit {
  changes?: Record<string, TextEdit[]>;
  /** Can also create, rename and delete files, which have no `edits`. */
  documentChanges?: { textDocument?: { uri: string }; edits?: TextEdit[] }[];
}

export interface Command {
  title: string;
  command: string;
  arguments?: unknown[];
}

interface CodeAction {
  title: string;
  edit?: WorkspaceEdit;
  command?: Command;
}

/** Servers can offer a command without an action around it. */
export type CodeActionResult = (Command | CodeAction)[] | null;

export function toLocations(result: DefinitionResult): Location[] {
  if (!result) return [];
  return (Array.isArray(result) ? result : [result]).map((target) =>
    "targetUri" in target ? { uri: target.targetUri, range: target.targetSelectionRange } : target,
  );
}

/** The edits of both forms, each with the file that it is for. */
export function toFileEdits(edit: WorkspaceEdit): { uri: string; edits: TextEdit[] }[] {
  if (edit.documentChanges) {
    return edit.documentChanges.flatMap(({ textDocument, edits }) =>
      textDocument && edits ? [{ uri: textDocument.uri, edits }] : [],
    );
  }
  return Object.entries(edit.changes ?? {}).map(([uri, edits]) => ({ uri, edits }));
}
