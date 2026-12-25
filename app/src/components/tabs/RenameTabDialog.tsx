import type { Tab } from "@aurora/types";
import { type FormEvent, useState } from "react";
import { useSessionStore } from "../../stores/useSessionStore";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export function RenameTabDialog({ tab, onClose }: { tab: Tab; onClose: () => void }) {
  const [name, setName] = useState(tab.name);

  const rename = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) {
      useSessionStore.getState().updateTab(tab.id, { name: name.trim(), manuallyRenamed: true, streaming: false });
    }
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Rename Terminal Tab"
      description="Provide a descriptive name for this terminal session."
      width="360px"
    >
      <form onSubmit={rename} className="flex flex-col gap-4">
        <input
          autoFocus
          onFocus={(event) => event.target.select()}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. Server Logs, Build Terminal"
          className="w-full px-3.5 py-2.5 text-[13px] outline-none rounded-lg bg-white/[0.03] border border-white/[0.08] focus:border-primary/40 text-on-surface select-text"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm">
            Rename
          </Button>
        </div>
      </form>
    </Modal>
  );
}
