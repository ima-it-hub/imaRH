"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { LogOut, Menu, Minus, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";
import {
  ADMIN_NAV_SECTIONS,
  ADMIN_PAGES,
  EMPLOYEE_PAGES,
  canAccessPage,
  type NavLink,
  type PageKey,
} from "@/lib/pages";

const DEFAULT_OPEN_SECTIONS = Object.fromEntries(
  ADMIN_NAV_SECTIONS.filter((section) => section.label).map((section) => [
    section.id,
    true,
  ])
) as Record<string, boolean>;

export function Sidebar() {
  const { user, token, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sectionOpen, setSectionOpen] = useState<Record<string, boolean>>(
    DEFAULT_OPEN_SECTIONS
  );

  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  const pendingBadges = useQuery(
    api.dashboard.navPendingBadges,
    token ? { token } : "skip"
  );
  if (!user) return null;

  const employeeLinks =
    user.role === "admin"
      ? []
      : EMPLOYEE_PAGES.filter((page) =>
          canAccessPage(
            user.allowedPages,
            page.pageKey as PageKey,
            user.role,
            user.department
          )
        );
  const grantedAdminLinks =
    user.role === "admin"
      ? []
      : ADMIN_PAGES.filter((page) =>
          canAccessPage(
            user.allowedPages,
            page.key as PageKey,
            user.role,
            user.department
          )
        );
  function toggleSection(sectionId: string) {
    setSectionOpen((current) => ({
      ...current,
      [sectionId]: !(current[sectionId] ?? true),
    }));
  }

  function renderNavLink(link: NavLink) {
    const active =
      pathname === link.href || pathname.startsWith(link.href + "/");
    const Icon = link.icon;
    const pending = pendingBadges?.[link.key] ?? 0;

    return (
      <Link
        key={link.key}
        href={link.href}
        prefetch={false}
        onClick={() => setOpen(false)}
        className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
          active
            ? "bg-[#0088E8] text-white"
            : "text-zinc-300 hover:bg-white/10 hover:text-white"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate">{link.label}</span>
          {pending > 0 ? (
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
              title={`${pending} en attente`}
              aria-label={`${pending} en attente de confirmation`}
            />
          ) : null}
        </span>
      </Link>
    );
  }

  async function handleLogout() {
    await logout();
    router.replace("/login");
  }

  const nav = (
    <aside className="flex h-full min-h-0 w-72 flex-col overflow-hidden bg-[#1A2744] text-white">
      <div className="shrink-0 border-b border-white/10 px-5 py-6">
        <Logo
          variant="compact"
          className="lg:[&_img]:!max-h-20 lg:[&_img]:!max-w-56"
        />
      </div>

      <nav className="sidebar-scroll min-h-0 flex-1 space-y-4 overflow-x-hidden px-3 py-4">
        {user.role === "admin" ? (
          ADMIN_NAV_SECTIONS.map((section) => {
            const isCollapsible = Boolean(section.label);
            const isExpanded = sectionOpen[section.id] ?? true;

            return (
              <div key={section.id} className="space-y-1">
                {isCollapsible ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    aria-expanded={isExpanded}
                    className="mb-1 flex w-full items-center justify-between gap-2 rounded-md px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500 transition-colors hover:bg-white/5 hover:text-zinc-300"
                  >
                    <span>{section.label}</span>
                    <span
                      className="inline-flex h-5 w-5 items-center justify-center rounded border border-white/15 text-zinc-400"
                      aria-hidden="true"
                    >
                      {isExpanded ? (
                        <Minus className="h-3 w-3" />
                      ) : (
                        <Plus className="h-3 w-3" />
                      )}
                    </span>
                  </button>
                ) : null}
                {(!isCollapsible || isExpanded) &&
                  section.links.map((link) => renderNavLink(link))}
              </div>
            );
          })
        ) : (
          <>
            <div className="space-y-1">
              <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                Espace employé
              </p>
              {employeeLinks.map((link) => renderNavLink(link))}
            </div>
            {grantedAdminLinks.length > 0 ? (
              <div className="space-y-1">
                <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                  Administration autorisée
                </p>
                {grantedAdminLinks.map((link) => renderNavLink(link))}
              </div>
            ) : null}
          </>
        )}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-4">
        <div className="mb-3 rounded-lg bg-white/5 px-3 py-2">
          <p className="truncate text-sm font-medium text-white">{user.name}</p>
          <p className="truncate text-xs text-zinc-400">{user.email}</p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#0088E8]">
            {user.role === "admin"
              ? "Admin / RH"
              : user.department?.toLowerCase().includes("finance")
                ? "Finance"
                : "Employé"}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          Déconnexion
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="fixed inset-y-0 left-0 z-40 hidden h-dvh overflow-hidden lg:block">
        {nav}
      </div>

      <div className="fixed inset-x-0 top-0 z-30 flex h-20 items-center border-b border-zinc-200 bg-white px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="rounded-lg border border-zinc-200 p-2 text-zinc-700"
          aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
          aria-expanded={open}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
        <div className="absolute left-1/2 h-16 w-48 -translate-x-1/2">
          <Logo
            variant="compact"
            className="[&_img]:!max-h-16 [&_img]:!max-w-48"
          />
        </div>
      </div>

      <div
        className={`fixed inset-0 z-50 lg:hidden ${
          open ? "visible" : "invisible"
        }`}
        aria-hidden={!open}
        inert={!open}
      >
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          className={`absolute inset-0 bg-black/50 transition-opacity duration-300 motion-reduce:transition-none ${
            open ? "opacity-100" : "opacity-0"
          }`}
          onClick={() => setOpen(false)}
          aria-label="Fermer le menu"
        />
        <div
          className={`absolute inset-y-0 left-0 transition-transform duration-300 ease-out motion-reduce:transition-none ${
            open ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          {nav}
        </div>
      </div>
    </>
  );
}
