import { useState } from "react";
import type { FileNode } from "../../../lib/ipc";
import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { deleteNodes } from "./fileNodes";
import { errorMessage } from "../../../lib/errors";

interface DeleteDialogProps {
  nodes: FileNode[];
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteDialog({ nodes, onClose, onDeleted }: DeleteDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const single = nodes.length === 1 ? nodes[0] : undefined;
  const subject = single ? (single.is_dir ? "folder" : "file") : `${nodes.length} items`;

  const confirm = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setError(null);
    try {
      await deleteNodes(nodes);
      onDeleted();
    } catch (e) {
      setError(errorMessage(e));
      setIsDeleting(false);
    }
  };

  return (
    <Modal open onClose={onClose} onConfirm={confirm} title={`Delete ${subject}?`} width="380px" dismissible={!isDeleting}>
      <p className="text-[12px] leading-relaxed text-[rgba(232,234,240,0.55)]">
        Are you sure you want to permanently delete{" "}
        <span className="text-[#4F8CFF] font-medium">{single?.name ?? `these ${nodes.length} items`}</span>?
        {nodes.some((node) => node.is_dir) && (
          <span className="text-[rgba(255,107,107,0.75)]"> This will delete all contents inside the folders.</span>
        )}
      </p>
      {error && <p className="text-[11px] mt-2 text-[#FF6B6B]">{error}</p>}
      <div className="flex justify-end gap-2 mt-3">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={isDeleting}>
          Cancel
        </Button>
        <Button variant="danger" size="sm" onClick={confirm} disabled={isDeleting}>
          {isDeleting ? "Deleting…" : "Delete"}
        </Button>
      </div>
    </Modal>
  );
}
