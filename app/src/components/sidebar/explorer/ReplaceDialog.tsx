import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";

interface ReplaceDialogProps {
  name: string;
  onAnswer: (replace: boolean) => void;
}

export function ReplaceDialog({ name, onAnswer }: ReplaceDialogProps) {
  const skip = () => onAnswer(false);
  const replace = () => onAnswer(true);

  return (
    <Modal open onClose={skip} onConfirm={replace} title="Replace file?" width="380px">
      <p className="text-[12px] leading-relaxed text-[rgba(232,234,240,0.55)]">
        <span className="text-[#4F8CFF] font-medium">{name}</span> already exists in this location. Do you want to
        replace it?
      </p>
      <div className="flex justify-end gap-2 mt-3">
        <Button variant="secondary" size="sm" onClick={skip}>
          Skip
        </Button>
        <Button size="sm" onClick={replace}>
          Replace
        </Button>
      </div>
    </Modal>
  );
}
