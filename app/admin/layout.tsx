"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { BusinessProvider } from "@/lib/business";
import {
  LayoutDashboard, Calendar, Clock, Users, Wallet, LogOut, X, BadgeCheck, Settings, MoreHorizontal,
} from "lucide-react";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/bookings", label: "Bookings", icon: Calendar },
  { href: "/admin/availability", label: "Availability", icon: Clock },
  { href: "/admin/clients", label: "Clients", icon: Users },
  { href: "/admin/payments", label: "Payments", icon: Wallet },
  { href: "/admin/setup", label: "Setup", icon: Settings },
  { href: "/admin/subscription", label: "Subscription", icon: BadgeCheck },
];

// The 4 tabs used every day get a thumb-reachable bottom bar, like a native
// app; everything else (used far less often) sits behind "More".
const MOBILE_PRIMARY = [NAV[0], NAV[1], NAV[3], NAV[4]]; // Dashboard, Bookings, Clients, Payments
const MOBILE_MORE = [NAV[2], NAV[5], NAV[6]];             // Availability, Setup, Subscription

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [checking, setChecking] = useState(true);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session && pathname !== "/admin/login") router.push("/admin/login");
      // The platform super admin has no business here — send them to /super.
      if (session) {
        supabase.rpc("is_super_admin").then(({ data }) => {
          if (data) router.replace("/super");
          else setChecking(false);
        });
      } else {
        setChecking(false);
      }
    });
  }, []);

  const nav = NAV;

  if (pathname === "/admin/login") return <>{children}</>;
  if (checking) return (
    <div className="min-h-screen bg-cosmic-gradient flex items-center justify-center">
      <div className="text-4xl animate-spin">✨</div>
    </div>
  );

  const signOut = async () => {
    await supabase.auth.signOut();
    router.push("/admin/login");
  };

  return (
    <BusinessProvider>
    <div className="min-h-screen bg-[#f4f6fb] flex">
      {/* Sidebar — desktop */}
      <aside className="hidden md:flex flex-col w-60 border-r border-[#e4e7f2] bg-[#ffffff] shrink-0">
        <div className="px-5 py-5 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-violet-500 flex items-center justify-center text-base shrink-0">✨</div>
          <div className="min-w-0">
            <p className="text-slate-900 font-bold text-sm leading-tight truncate">Astro Booking</p>
            <p className="text-slate-400 text-[11px] leading-tight">Admin Panel</p>
          </div>
        </div>
        <nav className="flex-1 px-3 space-y-0.5">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex items-center gap-3 pl-3.5 pr-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-purple-500/10 text-purple-700"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                }`}
              >
                {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-purple-600" />}
                <Icon size={17} strokeWidth={active ? 2.25 : 2} />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3 mt-2 border-t border-[#e4e7f2]">
          <button
            onClick={signOut}
            className="flex items-center gap-3 pl-3.5 pr-3 py-2.5 rounded-lg text-sm text-slate-400 hover:text-red-600 hover:bg-red-500/5 w-full transition-colors"
          >
            <LogOut size={17} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile top bar — branding only; navigation lives in the bottom tab bar */}
      <div className="pwa-safe-top md:hidden fixed top-0 left-0 right-0 z-40 bg-[#ffffff]/90 backdrop-blur-md border-b border-[#e4e7f2] px-4 py-3 flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-purple-600 to-violet-500 flex items-center justify-center text-sm">✨</div>
        <span className="text-slate-900 font-bold text-sm">Astro Booking</span>
      </div>

      {/* Mobile bottom tab bar — thumb-reachable, like a native app */}
      <nav className="admin-bottom-nav md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#ffffff]/95 backdrop-blur-md border-t border-[#e4e7f2] grid grid-cols-5">
        {MOBILE_PRIMARY.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
                active ? "text-purple-700" : "text-slate-500"
              }`}
            >
              {active && <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-full bg-purple-600" />}
              <Icon size={20} strokeWidth={active ? 2.25 : 2} />
              {label}
            </Link>
          );
        })}
        <button
          onClick={() => setOpen(o => !o)}
          className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
            open || MOBILE_MORE.some(n => n.href === pathname) ? "text-purple-700" : "text-slate-500"
          }`}
        >
          {(open || MOBILE_MORE.some(n => n.href === pathname)) && (
            <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-full bg-purple-600" />
          )}
          <MoreHorizontal size={20} strokeWidth={open ? 2.25 : 2} />
          More
        </button>
      </nav>

      {/* "More" bottom sheet — the tabs used rarely enough not to need a thumb slot */}
      {open && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[2px] transition-opacity"
          onClick={() => setOpen(false)}
        >
          <div
            className="admin-sheet fixed left-0 right-0 bottom-0 bg-[#ffffff] rounded-t-2xl border-t border-[#e4e7f2] px-3 pt-2 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-center relative mb-2">
              <div className="w-9 h-1 rounded-full bg-slate-200" />
              <button
                onClick={() => setOpen(false)}
                className="absolute right-0 text-slate-400 hover:text-slate-600 p-1 -mr-1 rounded-lg transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            <nav className="space-y-0.5 pb-2">
              {MOBILE_MORE.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    className={`relative flex items-center gap-3 pl-3.5 pr-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                      active ? "bg-purple-500/10 text-purple-700" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-purple-600" />}
                    <Icon size={18} strokeWidth={active ? 2.25 : 2} /> {label}
                  </Link>
                );
              })}
              <div className="border-t border-[#e4e7f2] mt-2 pt-2">
                <button
                  onClick={signOut}
                  className="flex items-center gap-3 pl-3.5 pr-3 py-3 rounded-lg text-sm text-slate-400 hover:text-red-600 w-full transition-colors"
                >
                  <LogOut size={18} /> Sign Out
                </button>
              </div>
            </nav>
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="admin-main flex-1 overflow-auto">
        {children}
        <footer className="text-center text-slate-400 text-xs py-6">
          Developed by Pravesh Pangeni
        </footer>
      </main>
    </div>
    </BusinessProvider>
  );
}
