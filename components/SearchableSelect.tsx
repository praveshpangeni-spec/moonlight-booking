"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, Check } from "lucide-react";

export interface Option {
  value: string;
  label: string;
  prefix?: string;   // e.g. a flag emoji
  hint?: string;     // dimmed text on the right, e.g. a UTC offset
  keywords?: string; // extra searchable text that isn't displayed
}

interface Props {
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  compact?: boolean; // match the smaller admin form fields
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const PANEL_MAX = 300;

// Drill-down picker for long lists (200 countries, 400+ timezones). Typing
// ranks prefix matches first, so "ne" puts Nepal above Netherlands and
// New Zealand rather than burying it among every name containing "ne".
//
// The panel renders in a portal because several callers sit inside cards with
// `overflow-hidden`, which would otherwise clip the dropdown.
export default function SearchableSelect({
  value, options, onChange,
  placeholder = "Select...",
  searchPlaceholder = "Type to search...",
  emptyText = "No matches",
  disabled = false,
  compact = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean; max: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = options.find(o => o.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    const starts: Option[] = [], word: Option[] = [], sub: Option[] = [];
    const wordRe = new RegExp("\\b" + escapeRe(q));
    for (const o of options) {
      const label = o.label.toLowerCase();
      const hay = `${label} ${(o.keywords ?? "").toLowerCase()}`;
      if (label.startsWith(q)) starts.push(o);
      else if (wordRe.test(hay)) word.push(o);
      else if (hay.includes(q)) sub.push(o);
    }
    return [...starts, ...word, ...sub];
  }, [options, query]);

  const measure = () => {
    const el = boxRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const up = below < PANEL_MAX && r.top > below;
    setPos({
      left: r.left,
      width: r.width,
      top: up ? r.top - 4 : r.bottom + 4,
      up,
      max: Math.max(160, Math.min(PANEL_MAX, (up ? r.top : below) - 12)),
    });
  };

  useEffect(() => {
    if (!open) { setPos(null); return; }
    measure();
    setQuery(""); setActive(0);
    inputRef.current?.focus();

    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!boxRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    // `true` so we also catch scrolling inside any ancestor container
    const reposition = () => measure();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, [open]);

  // Keep the highlighted row visible while arrowing through a long list
  useEffect(() => {
    (listRef.current?.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (v: string) => { onChange(v); setOpen(false); };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(i => Math.min(i + 1, filtered.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (filtered[active]) pick(filtered[active].value); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  };

  const panel = open && pos ? createPortal(
    <div
      ref={panelRef}
      className="rounded-xl border border-[#e4e7f2] bg-white shadow-lg overflow-hidden"
      style={{
        position: "fixed",
        left: pos.left,
        top: pos.top,
        width: pos.width,
        transform: pos.up ? "translateY(-100%)" : undefined,
        zIndex: 60,
      }}
    >
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#e4e7f2]">
        <Search size={14} className="text-slate-500 shrink-0" />
        <input
          ref={inputRef}
          className="flex-1 min-w-0 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
          placeholder={searchPlaceholder}
          value={query}
          onChange={e => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
        />
      </div>

      <div ref={listRef} className="overflow-y-auto overscroll-contain" style={{ maxHeight: pos.max }}>
        {filtered.length === 0 ? (
          <p className="px-3 py-4 text-sm text-slate-500 text-center">{emptyText}</p>
        ) : (
          filtered.map((o, i) => (
            <button
              type="button"
              key={o.value}
              onClick={() => pick(o.value)}
              onMouseEnter={() => setActive(i)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm transition-colors ${
                i === active ? "bg-purple-500/10" : ""
              } ${o.value === value ? "text-purple-700 font-medium" : "text-slate-700"}`}
            >
              {o.prefix && <span className="shrink-0">{o.prefix}</span>}
              <span className="flex-1 min-w-0 truncate">{o.label}</span>
              {o.hint && <span className="shrink-0 text-xs text-slate-500">{o.hint}</span>}
              {o.value === value && <Check size={14} className="shrink-0 text-purple-700" />}
            </button>
          ))
        )}
      </div>
    </div>,
    document.body,
  ) : null;

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        className={`${
          compact
            ? "bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-3 py-2 text-slate-800 text-sm outline-none focus:border-purple-500"
            : "input-cosmic"
        } w-full flex items-center gap-2 text-left disabled:opacity-50`}
      >
        <span className="flex-1 min-w-0 truncate">
          {selected
            ? <>{selected.prefix ? `${selected.prefix} ` : ""}{selected.label}</>
            : <span className="text-slate-400">{placeholder}</span>}
        </span>
        <ChevronDown size={15} className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {panel}
    </div>
  );
}
