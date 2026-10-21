"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Page } from "@/components/layout";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ORGANIZATION_NAME } from "@/lib/branding";
import { navActive, navForRole, PREVIEW_FOOTER, type NavGroup } from "@/lib/shell/nav";
import { sectionFor } from "@/lib/shell/sections";
import { NAV_ICONS } from "./nav-icons";
import { SectionTabs } from "./SectionTabs";
import { Wordmark } from "./Wordmark";

export { Wordmark };

function NavLinks({ groups, role, pathname, onNavigate }: { groups: NavGroup[]; role: string; pathname: string; onNavigate?: () => void }) {
  return groups.map((group) => (
    <div key={group.label} data-slot="nav-group">
      <p data-rail="hide">{group.label}</p>
      {group.items.map((item) => {
        const Icon = NAV_ICONS[item.href] ?? Menu; // every href has a glyph (unit-tested); the fallback only guards a future route
        return (
          <Link key={item.href} href={item.href} aria-current={navActive(role, item, pathname) ? "page" : undefined} aria-label={item.label} onClick={onNavigate}>
            <Icon aria-hidden className="size-4 shrink-0" /><span data-rail="hide">{item.label}</span>
          </Link>
        );
      })}
    </div>
  ));
}

function AccountLink({ name, roleLabel, pathname, onNavigate }: { name: string; roleLabel: string; pathname: string; onNavigate?: () => void }) {
  const here = pathname === "/settings";
  return (
    <Link href="/settings" data-slot="user-menu" aria-current={here ? "page" : undefined} aria-label={`${name}, ${roleLabel}`} onClick={onNavigate}>
      <span data-slot="avatar" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>
      <span data-slot="user-name" data-rail="hide">{name}<small data-slot="user-role">{roleLabel}</small></span>
    </Link>
  );
}

/** `forbidden` stays on the props so the 403 frame can keep passing it. The bar that used it is gone. */
export function ShellFrame({ role, roleLabel, name, showSynthetic, children }: { role: string; roleLabel: string; name: string; showSynthetic: boolean; forbidden?: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const { groups, footer } = navForRole(role);
  const here = sectionFor(pathname, role);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const closeSheet = () => {
    setOpen(false);
    menuRef.current?.focus();
  };
  const note = (rail: boolean) => footer || showSynthetic ? <p data-slot={footer ? "board-footer" : "preview-footer"} data-rail={rail ? "hide" : undefined}>{footer ?? PREVIEW_FOOTER}</p> : null;
  return (
    <div data-slot="app-shell">
      <a href="#main" data-slot="skip">Skip to content</a>
      <aside data-slot="sidebar">
        <div data-slot="brand-block"><Wordmark /><p data-slot="org" data-rail="hide">{ORGANIZATION_NAME}</p></div>
        <nav aria-label="Primary"><NavLinks groups={groups} role={role} pathname={pathname} /></nav>
        <div data-slot="sidebar-foot">{note(true)}<AccountLink name={name} roleLabel={roleLabel} pathname={pathname} /></div>
      </aside>
      <div data-slot="column">
        <header data-slot="topbar">
          <div data-slot="topbar-tools">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <button ref={menuRef} type="button" data-slot="menu-button" aria-label="Open navigation" aria-expanded={open} aria-controls="nav-sheet"><Menu aria-hidden /></button>
              </SheetTrigger>
              <SheetContent
                id="nav-sheet"
                side="left"
                aria-describedby={undefined}
                onOpenAutoFocus={(event) => {
                  event.preventDefault();
                  document.querySelector<HTMLElement>("#nav-sheet nav a")?.focus();
                }}
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  menuRef.current?.focus();
                }}
              >
                <SheetHeader>
                  <SheetTitle className="sr-only">Navigation</SheetTitle>
                  <Wordmark />
                  <p data-slot="org">{ORGANIZATION_NAME}</p>
                </SheetHeader>
                <nav aria-label="Primary"><NavLinks groups={groups} role={role} pathname={pathname} onNavigate={closeSheet} /></nav>
                <div data-slot="sidebar-foot">{note(false)}<AccountLink name={name} roleLabel={roleLabel} pathname={pathname} onNavigate={closeSheet} /></div>
              </SheetContent>
            </Sheet>
            <div data-slot="topbar-brand"><Wordmark /></div>
          </div>
        </header>
        <Page id="main" wide={pathname.startsWith("/staff/grants/matches")}>
          {here ? <SectionTabs section={here.section} current={here.tab.href} /> : null}
          {children}
        </Page>
      </div>
    </div>
  );
}
