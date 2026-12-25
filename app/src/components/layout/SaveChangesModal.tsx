import { useState } from "react";
import { notifyError } from "../../lib/notify";
import { discardTab, saveTab } from "../../lib/tabs";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

/** Asks about one file after the other when tabs with unsaved changes are closed. */
export function SaveChangesModal() {
  const [tabId, ...others] = useAppShellStore((state) => state.unsavedTabIds);
  const setUnsavedTabIds = useAppShellStore((state) => state.setUnsavedTabIds);
  const tab = useSessionStore((state) => state.tabs.find((candidate) => candidate.id === tabId));
  const [isSaving, setIsSaving] = useState(false);
  if (!tab) return null;

  const cancel = () => setUnsavedTabIds([]);
  const closeTab = () => {
    discardTab(tab.id);
    setUnsavedTabIds(others);
  };
  const saveAndClose = async () => {
    setIsSaving(true);
    try {
      await saveTab(tab.id);
      closeTab();
    } catch (error) {
      notifyError(error);
      cancel();
    }
    setIsSaving(false);
  };

  return (
    <Modal open onClose={cancel} title="Save changes?" width="420px">
      <p className="text-xs text-on-surface-variant/80 leading-relaxed">
        Do you want to save the changes you made to <span className="text-primary font-medium">{tab.name}</span>?
      </p>
      <p className="text-[10px] text-on-surface-variant/50 mt-1">Your changes will be lost if you don't save them.</p>
      <div className="flex justify-end gap-2 pt-4">
        <Button variant="secondary" size="sm" disabled={isSaving} onClick={closeTab}>
          Don't Save
        </Button>
        <Button variant="ghost" size="sm" disabled={isSaving} onClick={cancel}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" disabled={isSaving} onClick={() => void saveAndClose()}>
          Save
        </Button>
      </div>
    </Modal>
  );
}
