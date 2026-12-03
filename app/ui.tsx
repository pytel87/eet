import { ChevronDown } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

// Shared design primitives. Desktop-first layout, but every component also works at phone width.

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40 disabled:pointer-events-none disabled:opacity-50";

export const btn = {
  primary: `${base} bg-teal-700 px-4 py-2.5 text-sm text-white shadow-sm hover:bg-teal-800 active:bg-teal-900`,
  primaryLg: `${base} bg-teal-700 px-5 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-teal-800 active:bg-teal-900`,
  secondary: `${base} border border-zinc-300 bg-white px-4 py-2.5 text-sm text-zinc-800 shadow-xs hover:bg-zinc-50 active:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800`,
  danger: `${base} border border-red-200 bg-white px-4 py-2.5 text-sm text-red-700 shadow-xs hover:bg-red-50 dark:border-red-900 dark:bg-zinc-900 dark:text-red-400 dark:hover:bg-red-950`,
  dangerSolid: `${base} bg-red-600 px-5 py-3 text-base font-semibold text-white shadow-sm hover:bg-red-700`,
  ghost: `${base} px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100`,
  icon: `${base} h-9 w-9 border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800`,
};

export const input =
  "w-full min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[15px] text-zinc-900 shadow-xs outline-none placeholder:text-zinc-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

export function Card({ children, className = "", ...rest }: ComponentProps<"section">) {
  return (
    <section className={`rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900 ${className}`} {...rest}>
      {children}
    </section>
  );
}

export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-zinc-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-zinc-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

const STATUS: Record<string, { label: string; className: string }> = {
  confirmed: { label: "Zaevidováno", className: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300" },
  pending: { label: "Čeká na odeslání", className: "bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-950 dark:text-amber-300" },
  failed_permanent: { label: "Odmítnuto", className: "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950 dark:text-red-300" },
  not_reportable: { label: "Neevidováno", className: "bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300" },
};

export function Badge({ children, className }: { children: ReactNode; className: string }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, className: "bg-zinc-100 text-zinc-700 ring-zinc-500/20" };
  return <Badge className={s.className}>{s.label}</Badge>;
}

export function StornoBadge({ children = "Storno" }: { children?: ReactNode }) {
  return <Badge className="bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950 dark:text-rose-300">{children}</Badge>;
}

export function EnvBadge({ env }: { env: string }) {
  return env === "playground" ? (
    <Badge className="bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-950 dark:text-violet-300">Test</Badge>
  ) : null;
}

export const PAYMENT_LABEL: Record<string, string> = { cash: "Hotově", card: "Kartou", qr: "QR platba" };
/** For refunds, "qr" means the money went back to the customer's account. */
export const REFUND_LABEL: Record<string, string> = { cash: "Hotově", card: "Na kartu", qr: "Na účet" };

export function Alert({ tone, children }: { tone: "info" | "warn" | "error" | "success"; children: ReactNode }) {
  const cls = {
    info: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200",
    warn: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200",
    error: "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  }[tone];
  return <div className={`rounded-lg border px-4 py-3 text-sm ${cls}`}>{children}</div>;
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "accent" }) {
  return (
    <div
      className={`rounded-xl border px-4 py-3 ${
        tone === "accent"
          ? "border-teal-700 bg-teal-700 text-white"
          : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
      }`}
    >
      <div className={`text-xs font-medium uppercase tracking-wide ${tone === "accent" ? "text-teal-100" : "text-zinc-500"}`}>{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {sub && <div className={`text-xs ${tone === "accent" ? "text-teal-100" : "text-zinc-500"}`}>{sub}</div>}
    </div>
  );
}

export function DescList({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
      {items.map(([k, v], i) => (
        <div key={i} className="flex justify-between gap-4 py-2">
          <dt className="text-zinc-500">{k}</dt>
          <dd className="text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SettingsSection({ title, description, children }: { title: string; description: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-4 border-t border-zinc-200 py-8 first:border-t-0 first:pt-0 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10 dark:border-zinc-800">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <div className="mt-1 text-sm text-zinc-500">{description}</div>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Native select with a consistent chevron (the browser's own one is spaced differently per OS/theme). */
export function Select({ className = "", children, ...rest }: ComponentProps<"select">) {
  return (
    <div className={`relative ${className}`}>
      <select className={`${input} appearance-none pr-9`} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
    </div>
  );
}
