"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Compass, Link2, Network, Plus, Search, X } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import SiteFooter from "@/components/SiteFooter";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGeneralContributions } from "@/contexts/GeneralContributionsContext";
import {
  getAllMemberStates,
  processDashboardData,
  setGeneralContributionsEnabled,
} from "@/lib/data";
import {
  avgFundersPerOrg,
  getSupportedOrganizations,
  onlyFunderOrgs,
  summarizeAllFunders,
  summarizeFunderSupport,
  type SupportedOrganization,
} from "@/lib/funderSupport";
import { matchesUrlSlug, toUrlSlug } from "@/lib/urlShortcuts";
import { getFunderType } from "@/config/funderTypes";
import labels from "@/config/labels.json";
import type { OrganizationWithProjects } from "@/types/airtable";

const NetworkGraph = dynamic(() => import("@/components/NetworkGraph"), {
  ssr: false,
});

const MAX_FUNDERS = 4;
const LIST_ROWS_COLLAPSED = 8;

// Fixed colour per selected funder, in selection order
const FUNDER_COLORS = [
  {
    bg: "bg-[var(--brand-primary)]",
    border: "border-[var(--brand-primary)]",
    fill: "fill-[var(--brand-primary)]",
    stroke: "stroke-[var(--brand-primary)]",
  },
  {
    bg: "bg-slate-700",
    border: "border-slate-700",
    fill: "fill-slate-700",
    stroke: "stroke-slate-700",
  },
  {
    bg: "bg-teal-600",
    border: "border-teal-600",
    fill: "fill-teal-600",
    stroke: "stroke-teal-600",
  },
  {
    bg: "bg-violet-600",
    border: "border-violet-600",
    fill: "fill-violet-600",
    stroke: "stroke-violet-600",
  },
] as const;

const TYPE_KEYS = [
  "data",
  "analytics",
  "infrastructure",
  "human",
  "learning",
  "standards",
] as const;
const TYPE_NAMES = TYPE_KEYS.map((k) => labels.investmentTypes[k]);

const EMPTY_STRINGS: string[] = [];
const NOOP = () => {};
const EMPTY_THEMES: Record<string, string[]> = {};

interface FunderData {
  name: string;
  slug: string;
  color: (typeof FUNDER_COLORS)[number];
  orgs: SupportedOrganization[];
  organizations: number;
  products: number;
  productsByType: Record<string, number>;
  avg: number | null;
  onlyCount: number;
}

const card =
  "rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900";
const cardTitle = "mb-4 text-sm font-semibold text-slate-900 dark:text-white";

const pct = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

function Dot({
  color,
  outline,
  title,
}: {
  color: (typeof FUNDER_COLORS)[number];
  outline?: boolean;
  title?: string;
}) {
  return (
    <span
      title={title}
      aria-hidden="true"
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
        outline ? `border-2 bg-transparent ${color.border}` : color.bg
      }`}
    />
  );
}

interface OverlapOrg {
  id: string;
  key: string;
  name: string;
  type: string;
  funders: Array<{ f: FunderData; core: boolean }>;
}

// One list of organizations: compact rows with the name (truncated) and the type on the right.
// A grey "Core" tag marks core contributions. Shows 8 rows, then "Show all".
function OrgList({
  items,
  emptyText,
  showSupporters,
  collapsedRows = LIST_ROWS_COLLAPSED,
}: {
  items: OverlapOrg[];
  emptyText: string;
  showSupporters?: boolean;
  collapsedRows?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) {
    return <p className="text-sm text-slate-400 dark:text-slate-500">{emptyText}</p>;
  }
  const visible = expanded ? items : items.slice(0, collapsedRows);
  return (
    <>
      <ul>
        {visible.map((o) => {
          const coreFunders = o.funders.filter((x) => x.core).map((x) => x.f.name);
          return (
            <li
              key={o.id}
              className="flex items-baseline gap-3 border-b border-slate-200 py-1.5 last:border-b-0 dark:border-slate-700"
            >
              <span className="flex min-w-0 items-baseline gap-2">
                <Link
                  href={`/organizations/${o.key || toUrlSlug(o.name)}`}
                  className="truncate text-sm text-slate-900 hover:text-[var(--brand-primary)] hover:underline dark:text-white"
                  title={
                    showSupporters
                      ? `${o.name} (supported by ${o.funders.map((x) => x.f.name).join(", ")})`
                      : o.name
                  }
                >
                  {o.name}
                </Link>
                {coreFunders.length > 0 && (
                  <span
                    className="shrink-0 text-xs text-slate-400 dark:text-slate-500"
                    title={
                      o.funders.length > 1
                        ? `Core contribution (${coreFunders.join(", ")})`
                        : "Core contribution"
                    }
                  >
                    Core
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {items.length > collapsedRows && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-3 cursor-pointer text-xs font-medium hover:underline"
          style={{ color: "var(--brand-primary)" }}
        >
          {expanded ? "Show fewer" : `Show all (${items.length})`}
        </button>
      )}
    </>
  );
}

// Two-funder overlap: the colour bar doubles as the column headers. Column widths follow the
// organization counts (180px minimum), and the three bars read as one continuous bar on wide screens.
function BarOverlap({
  A,
  B,
  onlyA,
  both,
  onlyB,
}: {
  A: FunderData;
  B: FunderData;
  onlyA: OverlapOrg[];
  both: OverlapOrg[];
  onlyB: OverlapOrg[];
}) {
  const columns = [
    {
      label: `Only ${A.name}`,
      items: onlyA,
      bar: `${A.color.bg} rounded-full lg:rounded-l-full lg:rounded-r-none`,
    },
    {
      label: "Both",
      items: both,
      bar: "bg-slate-300 dark:bg-slate-600 rounded-full lg:rounded-none",
    },
    {
      label: `Only ${B.name}`,
      items: onlyB,
      bar: `${B.color.bg} rounded-full lg:rounded-l-none lg:rounded-r-full`,
    },
  ];

  return (
    <div
      className="grid grid-cols-1 gap-6 lg:gap-1 lg:[grid-template-columns:var(--overlap-cols)]"
      style={
        {
          "--overlap-cols": columns
            .map((c) => `minmax(180px, ${Math.max(c.items.length, 1)}fr)`)
            .join(" "),
        } as React.CSSProperties
      }
    >
      {columns.map((col) => (
        <div key={col.label} className="min-w-0">
          <div aria-hidden="true" className={`h-2.5 ${col.bar}`} />
          <h3 className="mt-2 mb-1 truncate text-sm" title={`${col.label} · ${col.items.length}`}>
            <span className="font-semibold text-slate-700 dark:text-slate-200">{col.label}</span>{" "}
            <span className="text-slate-500 dark:text-slate-400">· {col.items.length}</span>
          </h3>
          <OrgList items={col.items} emptyText="None" collapsedRows={6} />
        </div>
      ))}
    </div>
  );
}

export default function ComparePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showGeneralContributions } = useGeneralContributions();

  // URL state is read on the first render, before anything is shown
  const [slugs, setSlugs] = useState<string[]>(() =>
    (searchParams.get("funders") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, MAX_FUNDERS),
  );
  const [includeUN, setIncludeUN] = useState(() => searchParams.get("un") === "1");

  const [organizations, setOrganizations] = useState<OrganizationWithProjects[] | null>(null);
  const [memberStates, setMemberStates] = useState<Set<string> | null>(null);
  const [pickerSelection, setPickerSelection] = useState<string[]>([]);
  const [pickerSearch, setPickerSearch] = useState("");
  const [addSearch, setAddSearch] = useState("");
  const [showNetwork, setShowNetwork] = useState(true);
  const [copied, setCopied] = useState(false);
  const [orgAgenciesMap, setOrgAgenciesMap] = useState<
    Record<string, Record<string, string[]>>
  >({});

  // Same data loading as the Home, Funders and funder profile pages
  useEffect(() => {
    setGeneralContributionsEnabled(showGeneralContributions);
  }, [showGeneralContributions]);

  useEffect(() => {
    let cancelled = false;
    processDashboardData({})
      .then((data) => {
        if (cancelled) return;
        if (data?.allOrganizations) {
          setOrganizations(data.allOrganizations as OrganizationWithProjects[]);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showGeneralContributions]);

  useEffect(() => {
    let cancelled = false;
    getAllMemberStates().then((states) => {
      if (!cancelled) setMemberStates(new Set(states));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const ready = organizations !== null && memberStates !== null;

  // Funder list under the UN setting (picker / add dropdown) and the full list (slug resolution)
  const listedFunders = useMemo(() => {
    if (!organizations || !memberStates) return [];
    return summarizeAllFunders(organizations, memberStates, includeUN)
      .map((s) => s.funder)
      .sort((a, b) => a.localeCompare(b));
  }, [organizations, memberStates, includeUN]);

  const allFunderNames = useMemo(() => {
    if (!organizations || !memberStates) return [];
    return summarizeAllFunders(organizations, memberStates, true).map((s) => s.funder);
  }, [organizations, memberStates]);

  const names = useMemo(
    () =>
      slugs
        .map((s) => allFunderNames.find((n) => matchesUrlSlug(s, n)))
        .filter((n): n is string => Boolean(n)),
    [slugs, allFunderNames],
  );

  // Exactly one funder: go to that funder's profile page
  const redirecting = ready && names.length === 1;
  useEffect(() => {
    if (!redirecting) return;
    router.replace(`/funders/${toUrlSlug(names[0])}${includeUN ? "?un=1" : ""}`);
  }, [redirecting, names, includeUN, router]);

  // Keep the URL in sync (router.replace, no reload)
  useEffect(() => {
    if (!ready || redirecting) return;
    const desiredFunders = names.map(toUrlSlug).join(",");
    const desiredUn = includeUN ? "1" : "";
    const currentFunders = searchParams.get("funders") ?? "";
    const currentUn = searchParams.get("un") === "1" ? "1" : "";
    if (desiredFunders === currentFunders && desiredUn === currentUn) return;
    const params = new URLSearchParams();
    if (desiredFunders) params.set("funders", desiredFunders);
    if (includeUN) params.set("un", "1");
    const qs = params.toString();
    router.replace(qs ? `/insights?${qs}` : "/insights", { scroll: false });
  }, [ready, redirecting, names, includeUN, searchParams, router]);

  const comparing = ready && names.length >= 2;

  // Per-funder numbers, all from the shared rule
  const funderData = useMemo<FunderData[]>(() => {
    if (!organizations || !memberStates || names.length < 2) return [];
    return names.map((name, i) => {
      const orgs = getSupportedOrganizations(organizations, name, memberStates, includeUN);
      const summary = summarizeFunderSupport(organizations, name, memberStates, includeUN);
      return {
        name,
        slug: toUrlSlug(name),
        color: FUNDER_COLORS[i],
        orgs,
        organizations: summary.organizations,
        products: summary.products,
        productsByType: summary.productsByType,
        avg: avgFundersPerOrg(orgs),
        onlyCount: onlyFunderOrgs(orgs, name).length,
      };
    });
  }, [organizations, memberStates, names, includeUN]);

  // Organization overlap
  const overlap = useMemo(() => {
    const byOrg = new Map<
      string,
      { id: string; key: string; name: string; type: string; funders: Array<{ f: FunderData; core: boolean }> }
    >();
    funderData.forEach((f) =>
      f.orgs.forEach((o) => {
        const entry = byOrg.get(o.id) ?? { id: o.id, key: o.key, name: o.name, type: o.type, funders: [] };
        entry.funders.push({ f, core: o.basis === "core" });
        byOrg.set(o.id, entry);
      }),
    );
    const all = Array.from(byOrg.values());
    const k = funderData.length;
    return {
      shared: all
        .filter((o) => o.funders.length >= 2)
        .sort((a, b) => b.funders.length - a.funders.length || a.name.localeCompare(b.name)),
      justOne: all
        .filter((o) => o.funders.length === 1)
        .sort((a, b) => a.name.localeCompare(b.name)),
      allK: all
        .filter((o) => o.funders.length === k)
        .sort((a, b) => a.name.localeCompare(b.name)),
      some: all
        .filter((o) => o.funders.length >= 2 && o.funders.length < k)
        .sort((a, b) => b.funders.length - a.funders.length || a.name.localeCompare(b.name)),
    };
  }, [funderData]);

  // Network graph: the full organizations (with projects) that the selected funders support
  // (union across funders, respecting the UN toggle), from the list the page already has
  const networkOrgs = useMemo(() => {
    if (!organizations) return [];
    const ids = new Set(funderData.flatMap((f) => f.orgs.map((o) => o.id)));
    return organizations.filter((o) => ids.has(o.id));
  }, [organizations, funderData]);

  useEffect(() => {
    if (!comparing) return;
    let cancelled = false;
    fetch("/api/modal-maps")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.orgAgenciesMap) setOrgAgenciesMap(d.orgAgenciesMap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [comparing]);

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <PageHeader />
      <div className="mx-auto max-w-[82rem] px-4 pt-28 sm:px-6 sm:pt-36 lg:px-8">
        {children}
      </div>
      <SiteFooter />
    </div>
  );

  // Neutral loading state: never flash the start screen while a URL with funders loads
  if (!ready || redirecting) {
    return shell(
      <div className="flex items-center justify-center py-24">
        <Compass className="mr-3 h-8 w-8 animate-spin text-[var(--brand-primary)]" />
        <span className="text-slate-500 dark:text-slate-400">Loading…</span>
      </div>,
    );
  }

  const unToggle = (
    <button
      type="button"
      role="switch"
      aria-checked={includeUN}
      onClick={() => setIncludeUN((v) => !v)}
      className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:outline-none ${
        includeUN
          ? "border-[var(--brand-border)] bg-[var(--brand-bg-lighter)] text-slate-800 dark:border-[var(--brand-border)] dark:bg-slate-800 dark:text-slate-200"
          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-4 w-7 rounded-full transition-colors ${includeUN ? "bg-[var(--brand-primary)]" : "bg-slate-300 dark:bg-slate-600"}`}
      >
        <span
          className={`block h-4 w-4 rounded-full bg-white shadow transition-transform ${includeUN ? "translate-x-3" : "translate-x-0"}`}
        />
      </span>
      <span className="whitespace-nowrap">Include UN entities</span>
    </button>
  );

  // ---------------------------------------------------------------- start screen
  if (!comparing) {
    const q = pickerSearch.trim().toLowerCase();
    const pickerList = listedFunders.filter((f) => !q || f.toLowerCase().includes(q));
    const atMax = pickerSelection.length >= MAX_FUNDERS;
    return shell(
      <div className="space-y-6 pb-12">
        <section>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
            Compare funders
          </h1>
          <p className="mt-4 max-w-4xl text-base leading-relaxed text-slate-600 dark:text-slate-400 sm:text-lg">
            Pick two or more funders to see where they overlap and where support is thin.
          </p>
        </section>

        <section className={card}>
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search funders"
                aria-label="Search funders"
                className="h-9 pl-9 text-sm"
              />
            </div>
            <div className="flex items-center gap-3">
              {unToggle}
              <button
                type="button"
                disabled={pickerSelection.length < 2}
                onClick={() => {
                  setSlugs(pickerSelection.map(toUrlSlug));
                  setPickerSelection([]);
                }}
                className="inline-flex h-9 items-center rounded-md px-4 text-sm font-medium whitespace-nowrap text-slate-900 transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
                style={{ backgroundColor: "var(--brand-primary)" }}
              >
                Compare{pickerSelection.length >= 2 ? ` ${pickerSelection.length} funders` : ""}
              </button>
            </div>
          </div>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            {pickerSelection.length} of {MAX_FUNDERS} selected
            {atMax ? " (maximum)" : ""}
          </p>
          <div className="grid max-h-96 gap-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {pickerList.length === 0 ? (
              <p className="text-sm text-slate-500">No funders found</p>
            ) : (
              pickerList.map((f) => {
                const checked = pickerSelection.includes(f);
                const type = memberStates ? getFunderType(f, memberStates) : null;
                return (
                  <button
                    key={f}
                    type="button"
                    disabled={!checked && atMax}
                    onClick={() =>
                      setPickerSelection((prev) =>
                        checked ? prev.filter((x) => x !== f) : [...prev, f],
                      )
                    }
                    className={`flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      checked
                        ? "border-[var(--brand-border)] bg-[var(--brand-bg-lighter)] dark:bg-slate-800"
                        : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-slate-300 dark:border-slate-600"
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-slate-900 dark:text-white">{f}</span>
                      {type && (
                        <span className="block text-xs text-slate-400 dark:text-slate-500">
                          {type}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>,
    );
  }

  // ---------------------------------------------------------------- comparison
  const k = funderData.length;
  const [A, B] = funderData;
  const both = k === 2 ? overlap.shared.length : 0;

  const addList = listedFunders.filter((f) => {
    const q = addSearch.trim().toLowerCase();
    return !names.includes(f) && (!q || f.toLowerCase().includes(q));
  });

  const removeFunder = (name: string) =>
    setSlugs(names.filter((n) => n !== name).map(toUrlSlug));

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  const sideBySideRows: Array<{ label: string; value: (f: FunderData) => string }> = [
    { label: "Organizations supported", value: (f) => String(f.organizations) },
    { label: "Data products", value: (f) => String(f.products) },
    {
      label: "Average funders per organization",
      value: (f) => (f.avg === null ? "—" : f.avg.toFixed(1)),
    },
    { label: "Where it's the only funder", value: (f) => String(f.onlyCount) },
  ];

  return shell(
    <div className="space-y-6 pb-12">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
        Compare funders
      </h1>

      {/* Toolbar */}
      <section className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Comparing:</span>
        {funderData.map((f) => (
          <span
            key={f.name}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pr-1.5 pl-3 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Dot color={f.color} />
            {f.name}
            <button
              type="button"
              onClick={() => removeFunder(f.name)}
              aria-label={`Remove ${f.name}`}
              className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <DropdownMenu onOpenChange={(open) => !open && setAddSearch("")}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={k >= MAX_FUNDERS}
              title={k >= MAX_FUNDERS ? `You can compare up to ${MAX_FUNDERS} funders` : undefined}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 text-sm whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add funder
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="w-72 border border-slate-200 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-800"
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <div className="relative p-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                autoFocus
                value={addSearch}
                onChange={(e) => setAddSearch(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Search funders"
                aria-label="Search funders to add"
                className="h-8 pl-8 text-sm"
              />
            </div>
            <div className="max-h-64 overflow-y-auto">
              {addList.length === 0 ? (
                <div className="px-3 py-2 text-sm text-slate-500">No funders found</div>
              ) : (
                addList.map((f) => (
                  <DropdownMenuItem
                    key={f}
                    className="cursor-pointer text-sm"
                    onSelect={() => setSlugs([...names.map(toUrlSlug), toUrlSlug(f)])}
                  >
                    {f}
                  </DropdownMenuItem>
                ))
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs whitespace-nowrap text-slate-600 transition-colors hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy link"}
          </button>
          {unToggle}
        </div>
      </section>

      {/* 1. Side by side */}
      <section className={card}>
        <h2 className={cardTitle}>Side by side</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left dark:border-slate-700">
                <th className="py-2 pr-4" />
                {funderData.map((f) => (
                  <th key={f.name} className="px-4 py-2 text-right text-xs font-semibold">
                    <Link
                      href={`/funders/${f.slug}`}
                      className="inline-flex items-center gap-2 text-slate-800 hover:underline dark:text-slate-200"
                    >
                      <Dot color={f.color} />
                      {f.name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sideBySideRows.map((row) => (
                <tr key={row.label} className="border-b border-slate-100 last:border-b-0 dark:border-slate-800">
                  <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-400">{row.label}</td>
                  {funderData.map((f) => (
                    <td
                      key={f.name}
                      className="px-4 py-2.5 text-right text-base font-semibold tabular-nums text-slate-900 dark:text-white"
                    >
                      {row.value(f)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Overlap */}
      <section className={card}>
        <h2 className={cardTitle}>Overlap</h2>
        {k === 2 ? (
          <>
            <p className="mb-4 text-sm text-slate-700 dark:text-slate-300">
              {both > 0
                ? `${A.name} and ${B.name} both support ${both} ${both === 1 ? "organization" : "organizations"}.`
                : `${A.name} and ${B.name} don't support any of the same organizations.`}
            </p>
            <BarOverlap
              A={A}
              B={B}
              onlyA={overlap.justOne.filter((o) => o.funders[0].f === A)}
              both={overlap.shared}
              onlyB={overlap.justOne.filter((o) => o.funders[0].f === B)}
            />
          </>
        ) : (
          <div className="grid grid-cols-1 divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-700 dark:border-slate-700 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {[
              {
                label: `Supported by all ${k}`,
                items: overlap.allK,
                line: "bg-slate-500 dark:bg-slate-400",
              },
              {
                label: "Supported by some",
                items: overlap.some,
                line: "bg-slate-400 dark:bg-slate-500",
              },
              {
                label: "Supported by just one",
                items: overlap.justOne,
                line: "bg-slate-300 dark:bg-slate-600",
              },
            ].map((col) => (
              <div key={col.label} className="min-w-0 px-4 py-5 lg:px-6">
                <div aria-hidden="true" className={`h-[3px] w-6 rounded-full ${col.line}`} />
                <p className="mt-2 mb-3 truncate text-sm" title={`${col.label} · ${col.items.length}`}>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {col.label}
                  </span>{" "}
                  <span className="text-slate-500 dark:text-slate-400">· {col.items.length}</span>
                </p>
                <OrgList items={col.items} emptyText="None" showSupporters />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Portfolio by type */}
      <section className={card}>
        <h2 className={cardTitle}>Portfolio by type</h2>
        <div className="space-y-5">
          {TYPE_NAMES.map((typeName) => (
            <div key={typeName}>
              <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                {typeName}
              </p>
              <div className="space-y-1.5">
                {funderData.map((f) => {
                  const count = f.productsByType[typeName] ?? 0;
                  const share = pct(count, f.products);
                  return (
                    <div key={f.name} className="flex items-center gap-3">
                      <span className="flex w-36 shrink-0 items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <Dot color={f.color} />
                        <span className="truncate" title={f.name}>
                          {f.name}
                        </span>
                      </span>
                      <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-1.5 rounded-full ${f.color.bg}`}
                          style={{ width: `${share}%` }}
                        />
                      </div>
                      <span className="w-20 shrink-0 text-right text-xs tabular-nums text-slate-600 dark:text-slate-400">
                        {count} · {share}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          Shares of each funder&apos;s own products. A product can belong to more than one type.
        </p>
      </section>

      {/* 4. Network graph */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setShowNetwork((v) => !v)}
          aria-expanded={showNetwork}
          className="flex w-full items-center justify-between p-6 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Network className="h-4 w-4 text-[var(--brand-primary)]" />
            Network graph
          </span>
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform ${showNetwork ? "rotate-180" : ""}`}
          />
        </button>
        {showNetwork && (
          <div className="border-t border-slate-100 dark:border-slate-700">
            <div style={{ height: 520 }}>
              <NetworkGraph
                organizationsWithProjects={networkOrgs}
                allOrganizations={networkOrgs}
                onOpenOrganizationModal={() => router.push("/organizations")}
                onOpenProjectModal={() => router.push("/organizations")}
                onOpenDonorModal={(country) => router.push(`/funders/${toUrlSlug(country)}`)}
                combinedDonors={names}
                availableDonorCountries={listedFunders}
                onDonorsChange={NOOP}
                investmentThemes={EMPTY_STRINGS}
                allKnownInvestmentThemes={EMPTY_STRINGS}
                investmentThemesByType={EMPTY_THEMES}
                onThemesChange={NOOP}
                investmentTypes={EMPTY_STRINGS}
                allKnownInvestmentTypes={TYPE_NAMES}
                onTypesChange={NOOP}
                onResetFilters={NOOP}
                orgAgenciesMap={orgAgenciesMap}
              />
            </div>
          </div>
        )}
      </section>
    </div>,
  );
}
