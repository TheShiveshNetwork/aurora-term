import { LSPPlugin, Workspace, type WorkspaceFile } from "@codemirror/lsp-client";
import type { ChangeSet, Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { openFile } from "../../lib/tabs";
import { uriToPath } from "./languageId";

const OPEN_TIMEOUT_MS = 8000;

class OpenFile implements WorkspaceFile {
  constructor(
    readonly uri: string,
    readonly languageId: string,
    public version: number,
    public doc: Text,
    public view: EditorView,
  ) {}

  getView() {
    return this.view;
  }
}

/** Tells a language server about the files in the editors. */
export class AuroraWorkspace extends Workspace {
  files: OpenFile[] = [];
  private versions = new Map<string, number>();
  /** Callers of `displayFile` that wait for the editor of a file. */
  private waiting = new Map<string, (view: EditorView | null) => void>();
  /** Servers ignore files that are opened before they are initialized. */
  private isInitialized = false;

  private nextVersion(uri: string): number {
    const version = (this.versions.get(uri) ?? -1) + 1;
    this.versions.set(uri, version);
    return version;
  }

  syncFiles() {
    const updates: { file: OpenFile; prevDoc: Text; changes: ChangeSet }[] = [];
    for (const file of this.files) {
      const plugin = LSPPlugin.get(file.view);
      if (!plugin || plugin.unsyncedChanges.empty) continue;
      updates.push({ file, changes: plugin.unsyncedChanges, prevDoc: file.doc });
      file.doc = file.view.state.doc;
      file.version = this.nextVersion(file.uri);
      plugin.clear();
    }
    return updates;
  }

  private sendOpened(file: OpenFile) {
    // The server can know the file from an earlier connection, and then it
    // refuses to open it again.
    this.client.didClose(file.uri);
    this.client.didOpen(file);
  }

  openFile(uri: string, languageId: string, view: EditorView): void {
    const file = new OpenFile(uri, languageId, this.nextVersion(uri), view.state.doc, view);
    // Another editor can still have the file, with a different text.
    this.files = [...this.files.filter((other) => other.uri !== uri), file];
    if (this.isInitialized) this.sendOpened(file);
    this.waiting.get(uri)?.(view);
  }

  closeFile(uri: string, view: EditorView): void {
    const file = this.files.find((candidate) => candidate.uri === uri);
    // Another editor can have taken the file over.
    if (!file || file.view !== view) return;
    this.files = this.files.filter((candidate) => candidate !== file);
    if (this.isInitialized) this.client.didClose(uri);
  }

  connected(): void {
    this.isInitialized = true;
    for (const file of this.files) this.sendOpened(file);
  }

  async displayFile(uri: string): Promise<EditorView | null> {
    openFile(uriToPath(uri));
    const existing = this.files.find((file) => file.uri === uri);
    if (existing) return existing.view;

    return new Promise((resolve) => {
      const finish = (view: EditorView | null) => {
        clearTimeout(timer);
        this.waiting.delete(uri);
        resolve(view);
      };
      const timer = setTimeout(() => finish(null), OPEN_TIMEOUT_MS);
      this.waiting.set(uri, finish);
    });
  }
}
