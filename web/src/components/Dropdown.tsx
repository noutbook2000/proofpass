import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export type DropOption<T extends string> = { value: T; label: string; note?: string };

/**
 * The one dropdown on the site (the role and network pickers, the issuer pickers in the lab and
 * on Verify). A button opens a listbox that drops in under it; arrows, Home/End, Enter, Space and
 * Escape work as in a native select, and focus returns to the button when it closes.
 * `variant` sets the look: a topbar pill, a full-width form field, or a word inside a sentence.
 */
export function Dropdown<T extends string>({
  value,
  options,
  onChange,
  label,
  prefix,
  placeholder = "Choose",
  align = "left",
  variant = "pill",
  className = "",
  onOpenChange,
}: {
  value: T;
  options: DropOption<T>[];
  onChange: (v: T) => void;
  /** accessible name of the control; the visible prefix, when given, should match it */
  label: string;
  prefix?: ReactNode;
  placeholder?: string;
  align?: "left" | "right";
  variant?: "pill" | "field" | "inline";
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpenState] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const index = options.findIndex((o) => o.value === value);
  const current = index >= 0 ? options[index] : null;

  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
  };

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, index));
    const raf = requestAnimationFrame(() => list.current?.focus({ preventScroll: true }));
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("pointerdown", outside);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // keep the highlighted option in view in a long list
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const pick = (i: number) => {
    const o = options[i];
    if (o && o.value !== value) onChange(o.value);
    setOpen(false);
    btn.current?.focus({ preventScroll: true });
  };

  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const last = options.length - 1;
    if (e.key === "ArrowDown") setActive((a) => Math.min(last, a + 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Enter" || e.key === " ") pick(active);
    else if (e.key === "Escape") {
      setOpen(false);
      btn.current?.focus({ preventScroll: true });
    } else if (e.key === "Tab") {
      setOpen(false);
      return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div ref={root} className={`dd dd-${variant}${open ? " is-open" : ""} ${className}`} data-align={align}>
      <button
        ref={btn}
        type="button"
        className="dd-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={`${label}: ${current?.label ?? placeholder}`}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {prefix && <span className="dd-prefix">{prefix}</span>}
        <span className="dd-value">{current?.label ?? placeholder}</span>
        <span className="dd-chev" aria-hidden="true" />
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          className="dd-list"
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={`${id}-o${active}`}
          onKeyDown={onListKey}
          data-lenis-prevent
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-o${i}`}
              data-i={i}
              role="option"
              aria-selected={o.value === value}
              className={i === active ? "is-active" : undefined}
              style={{ ["--i" as string]: i } as CSSProperties}
              onPointerEnter={() => setActive(i)}
              onClick={() => pick(i)}
            >
              <span className="dd-check" aria-hidden="true" />
              <span className="dd-label">{o.label}</span>
              {o.note && <span className="dd-note">{o.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
