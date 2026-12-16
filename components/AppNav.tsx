"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "./Icon";
import { api } from "./ui";

export function AppNav({ name, email, picture, isStaff, role, currentPath }: { name: string; email: string; picture: string | null; isStaff: boolean; role: string; currentPath?: string }) {
  const routePath = usePathname();
  const path = currentPath ?? routePath;
  const [menu, setMenu] = useState(false);
  // Hide navigation chrome during a live interview so nothing distracts or navigates away by accident.
  if (path.startsWith("/interview/")) return null;
  const items: { href: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
    { href: "/setup", label: "New interview", icon: "add", match: (p) => p === "/setup" },
    { href: "/history", label: "History", icon: "history", match: (p) => p === "/history" || p.startsWith("/interviews/") },
    ...(isStaff ? [{ href: "/team", label: "Team view", icon: "team" as IconName, match: (p: string) => p === "/team" || p.startsWith("/team/") }] : []),
    { href: "/help", label: "Help", icon: "help", match: (p) => p === "/help" },
    { href: "/settings", label: "Settings", icon: "settings", match: (p) => p === "/settings" },
  ];
  return (
    <>
      <header className="appbar glass">
        <Link href="/setup" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark-192.png" alt="" width={34} height={34} className="brand-logo" />
          <span className="wordmark"><span className="wm-llm">LLM</span>terview</span>
        </Link>
        <nav className="navlinks" aria-label="Main">
          {items.map((it) => (
            <Link key={it.href} href={it.href} className="navlink" aria-current={it.match(path) ? "page" : undefined}>
              <Icon name={it.icon} size={18} />
              {it.label}
            </Link>
          ))}
        </nav>
        <span className="spacer" />
        <div style={{ position: "relative" }}>
          <button className="btn btn-text btn-icon" aria-label={`Account: ${email}`} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            {picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picture} alt="" className="avatar" referrerPolicy="no-referrer" />
            ) : (
              <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>
            )}
          </button>
          {menu ? (
            <>
              <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setMenu(false)} />
              <div className="glass popover" style={{ position: "absolute", right: 0, top: 52, zIndex: 41, borderRadius: 20, padding: 16, minWidth: 240 }}>
                <div style={{ fontWeight: 650 }}>{name}</div>
                <div className="muted small">{email}</div>
                {role !== "user" ? <span className="chip info" style={{ marginTop: 8 }}>{role === "team" ? "Team account" : "Instructor account"}</span> : null}
                <Link href="/settings" className="btn btn-text btn-sm" style={{ marginTop: 10, width: "100%", justifyContent: "flex-start" }} onClick={() => setMenu(false)}>
                  <Icon name="settings" size={18} />
                  Settings
                </Link>
                {isStaff ? (
                  <Link href="/team/version" className="btn btn-text btn-sm" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => setMenu(false)}>
                    <Icon name="info" size={18} />
                    Version
                  </Link>
                ) : null}
                <button
                  className="btn btn-tonal btn-sm"
                  style={{ marginTop: 6, width: "100%" }}
                  onClick={async () => {
                    await api("/api/auth/signout", { method: "POST" });
                    window.location.href = "/";
                  }}
                >
                  <Icon name="logout" size={18} />
                  Sign out
                </button>
              </div>
            </>
          ) : null}
        </div>
      </header>
      <nav className="bottomnav glass" aria-label="Main">
        {items.map((it) => (
          <Link key={it.href} href={it.href} aria-current={it.match(path) ? "page" : undefined}>
            <span className="pill">
              <Icon name={it.icon} size={22} />
            </span>
            {it.label === "New interview" ? "New" : it.label === "Team view" ? "Team" : it.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
