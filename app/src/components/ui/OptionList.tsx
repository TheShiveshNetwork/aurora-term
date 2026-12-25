import { Check } from "lucide-react";

export interface Option<Id extends string = string> {
  id: Id;
  label: string;
}

export function filterOptions<Id extends string>(options: Option<Id>[], search: string): Option<Id>[] {
  const query = search.toLowerCase();
  return options.filter(({ id, label }) => id.toLowerCase().includes(query) || label.toLowerCase().includes(query));
}

interface OptionListProps<Id extends string> {
  options: Option<Id>[];
  selected: string;
  onSelect: (id: Id) => void;
}

export function OptionList<Id extends string>({ options, selected, onSelect }: OptionListProps<Id>) {
  return (
    <div className="max-h-52 overflow-y-auto p-1 scrollbar-thin">
      {options.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onSelect(id)}
          className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-[11px] text-left cursor-pointer rounded-[6px] transition-colors ${
            id === selected ? "bg-primary-container text-primary" : "hover:bg-white/[0.06] text-on-background"
          }`}
        >
          <span className="truncate flex-1 min-w-0">{label}</span>
          {id === selected && <Check size={12} className="shrink-0" />}
        </button>
      ))}
      {options.length === 0 && (
        <div className="px-2.5 py-3 text-[11px] text-on-surface/30 text-center">No matches</div>
      )}
    </div>
  );
}

export const DROPDOWN_CLASS =
  "absolute z-[99999] left-0 right-0 top-full mt-1 bg-surface border border-outline rounded-[8px] overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.03),0_16px_40px_rgba(0,0,0,0.5)]";
