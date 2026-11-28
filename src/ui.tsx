import React, { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Eye, EyeOff, Search } from "lucide-react";

export function PasswordField({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input
          {...props}
          required
          id={id}
          type={visible ? "text" : "password"}
        />
        <button
          type="button"
          className="icon-button"
          aria-label={`${visible ? "Ocultar" : "Mostrar"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}

function nodeText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node))
    return nodeText(node.props.children);
  return "";
}
export function Select({
  label,
  children,
  value,
  defaultValue,
  onChange,
  name,
  disabled,
  required = true,
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const options = React.Children.toArray(children)
    .filter(React.isValidElement)
    .map((child) => {
      const p = (
        child as React.ReactElement<
          React.OptionHTMLAttributes<HTMLOptionElement>
        >
      ).props;
      return {
        value: String(p.value ?? nodeText(p.children)),
        text: nodeText(p.children),
        disabled: p.disabled,
      };
    });
  const [local, setLocal] = useState(
    String(defaultValue ?? value ?? options[0]?.value ?? ""),
  );
  const selected = String(value ?? local);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const native = useRef<HTMLSelectElement>(null);
  const id = useId();
  const choices = options.filter(
    (option) =>
      !option.disabled &&
      option.text.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  const chosen = options.find((option) => option.value === selected);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  function choose(next: string) {
    setLocal(next);
    setOpen(false);
    setQuery("");
    if (native.current) {
      native.current.value = next;
      native.current.dispatchEvent(new Event("change", { bubbles: true }));
    }
    button.current?.focus();
  }
  function expand() {
    setUp(
      (button.current?.getBoundingClientRect().bottom || 0) >
        window.innerHeight - 280,
    );
    setOpen(true);
    setQuery("");
    setActive(
      Math.max(
        0,
        choices.findIndex((o) => o.value === selected),
      ),
    );
  }
  return (
    <div
      ref={root}
      className="field custom-select"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          if (!open) return;
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          if (!open) expand();
          else
            setActive(
              (index) =>
                (index +
                  (event.key === "ArrowDown" ? 1 : -1) +
                  choices.length) %
                Math.max(choices.length, 1),
            );
        }
        if (open && event.key === "Enter") {
          event.preventDefault();
          if (choices[active]) choose(choices[active].value);
        }
        if (event.key === "Home" && open) {
          event.preventDefault();
          setActive(0);
        }
        if (event.key === "End" && open) {
          event.preventDefault();
          setActive(choices.length - 1);
        }
      }}
    >
      <span id={`${id}-label`}>{label}</span>
      <select
        ref={native}
        name={name}
        value={selected}
        onChange={onChange}
        hidden
        aria-hidden="true"
        tabIndex={-1}
      >
        {children}
      </select>
      <button
        ref={button}
        type="button"
        role="combobox"
        className={`select-trigger ${!selected ? "placeholder" : ""}`}
        disabled={disabled}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-controls={`${id}-list`}
        aria-expanded={open}
        aria-required={required}
        aria-activedescendant={
          open && choices[active] ? `${id}-${active}` : undefined
        }
        onClick={() => (open ? setOpen(false) : expand())}
      >
        <span id={`${id}-value`}>
          {chosen?.text || "Selecciona una opción"}
        </span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className={`select-popup ${up ? "up" : ""}`}>
          <div className="select-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="Buscar…"
              aria-label={`Buscar ${label.toLowerCase()}`}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
            />
          </div>
          <div
            id={`${id}-list`}
            role="listbox"
            aria-labelledby={`${id}-label`}
            className="select-options"
          >
            {choices.map((option, index) => (
              <button
                key={option.value}
                id={`${id}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={selected === option.value}
                className={index === active ? "highlighted" : ""}
                onPointerMove={() => setActive(index)}
                onClick={() => choose(option.value)}
              >
                <span>{option.text}</span>
                {selected === option.value && <Check size={16} />}
              </button>
            ))}
            {!choices.length && <p className="select-empty">Sin resultados</p>}
          </div>
        </div>
      )}
    </div>
  );
}
