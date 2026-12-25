import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { useDismiss } from "../../hooks/useDismiss";
import { INPUT_CLASS } from "./Input";
import { DROPDOWN_CLASS, filterOptions, type Option, OptionList } from "./OptionList";

interface ComboboxProps {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
}

/** A text field that suggests options, but takes any text. */
export function Combobox({ value, options, onChange, placeholder }: ComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  // All options are shown until the user types.
  const [isFiltering, setIsFiltering] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const close = () => {
    setIsOpen(false);
    setIsFiltering(false);
  };
  useDismiss(ref, isOpen, close);

  return (
    <div ref={ref} className="relative">
      <input
        type="text"
        value={value}
        onChange={(event) => {
          setIsOpen(true);
          setIsFiltering(true);
          onChange(event.target.value);
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={close}
        placeholder={placeholder}
        className={`${INPUT_CLASS} pr-8`}
      />
      <button
        type="button"
        tabIndex={-1}
        title="Show options"
        onMouseDown={(event) => event.preventDefault()}
        onClick={isOpen ? close : () => setIsOpen(true)}
        className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded hover:bg-white/[0.06] transition-all cursor-pointer text-on-surface/40 hover:text-on-surface/70"
      >
        <ChevronDown size={13} className={`transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`} />
      </button>
      {isOpen && (
        <div className={DROPDOWN_CLASS}>
          <OptionList
            options={isFiltering ? filterOptions(options, value) : options}
            selected={value}
            onSelect={(id) => {
              onChange(id);
              close();
            }}
          />
        </div>
      )}
    </div>
  );
}
