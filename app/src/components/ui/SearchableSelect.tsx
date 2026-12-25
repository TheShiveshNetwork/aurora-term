import { ChevronDown, Search } from "lucide-react";
import { type KeyboardEvent, useRef, useState } from "react";
import { useDismiss } from "../../hooks/useDismiss";
import { DROPDOWN_CLASS, filterOptions, type Option, OptionList } from "./OptionList";

interface SearchableSelectProps<Id extends string> {
  value: string;
  options: Option<Id>[];
  onChange: (value: Id) => void;
  placeholder?: string;
  className?: string;
}

/** Lets the user choose one of the options. */
export function SearchableSelect<Id extends string>(props: SearchableSelectProps<Id>) {
  const { value, options, onChange, placeholder = "Select…", className = "" } = props;
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find(({ id }) => id === value);

  const close = () => {
    setIsOpen(false);
    setSearch("");
  };
  useDismiss(ref, isOpen, close);

  const shown = filterOptions(options, search);
  const choose = (id: Id) => {
    onChange(id);
    close();
  };

  // Without `stopPropagation`, these keys would also close or confirm the dialog around it.
  const closeOnEscape = (event: KeyboardEvent) => {
    if (!isOpen || event.key !== "Escape") return;
    event.stopPropagation();
    close();
  };
  const chooseOnEnter = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    const [first] = shown;
    if (!search.trim()) close();
    else if (first) choose(first.id);
  };

  return (
    <div ref={ref} onKeyDown={closeOnEscape} className={`relative ${className}`}>
      <button
        type="button"
        onClick={isOpen ? close : () => setIsOpen(true)}
        className="w-full flex items-center justify-between gap-2 bg-background border border-outline rounded-[8px] px-2.5 py-1.5 text-[11px] font-code-base text-on-background outline-none cursor-pointer select-none hover:border-primary/40 transition-colors"
      >
        <span className={`truncate ${selected ? "" : "text-on-surface/35"}`}>{selected?.label ?? placeholder}</span>
        <ChevronDown
          size={13}
          className={`shrink-0 text-on-surface/40 transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div className={DROPDOWN_CLASS}>
          <div className="relative px-2 pt-2 pb-1">
            <Search
              size={12}
              className="absolute left-4 top-1/2 -translate-y-1/3 text-on-surface/30 pointer-events-none"
            />
            <input
              autoFocus
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={chooseOnEnter}
              placeholder="Search…"
              className="w-full bg-background border border-outline rounded-[6px] pl-6 pr-2 py-1 text-[11px] font-code-base text-on-background outline-none placeholder:text-on-surface/25"
            />
          </div>
          <OptionList
            options={shown}
            selected={value}
            onSelect={choose}
          />
        </div>
      )}
    </div>
  );
}
