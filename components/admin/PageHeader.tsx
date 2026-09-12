"use client";

import type { LucideIcon } from "lucide-react";

interface Props {
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

// One consistent header treatment for every admin tab — icon chip, title,
// optional subtitle, and a right-aligned actions slot for whatever each page
// needs (refresh, add, toggles). Used so the tabs read as one app instead of
// each page inventing its own header markup.
export default function PageHeader({ icon: Icon, title, subtitle, actions }: Props) {
  return (
    <div className="flex items-start justify-between gap-3 flex-wrap mb-6 pb-5 border-b border-[#e4e7f2]">
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0">
            <Icon size={19} className="text-purple-700" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 leading-tight truncate">{title}</h1>
          {subtitle && <p className="text-slate-500 text-sm mt-0.5 truncate">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
