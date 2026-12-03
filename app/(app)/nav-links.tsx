"use client";

import { ClipboardList, Receipt, Settings, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Prodej", icon: ShoppingCart },
  { href: "/sales", label: "Tržby", icon: Receipt },
  { href: "/services", label: "Ceník", icon: ClipboardList },
  { href: "/settings", label: "Nastavení", icon: Settings },
];

function useActive() {
  const path = usePathname();
  return (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
}

export function SidebarNav() {
  const isActive = useActive();
  return (
    <nav className="space-y-0.5 px-3">
      {LINKS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
            isActive(href)
              ? "bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200"
              : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
          }`}
        >
          <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function MobileNav() {
  const isActive = useActive();
  return (
    <nav className="flex gap-1 overflow-x-auto px-2">
      {LINKS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-[15px] font-medium ${
            isActive(href)
              ? "border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-zinc-500 hover:text-zinc-800"
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
