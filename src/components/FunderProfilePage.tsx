"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronUp, Info, Network, Search } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import SiteFooter from "@/components/SiteFooter";
import OrgLogo from "@/components/OrgLogo";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGeneralContributions } from "@/contexts/GeneralContributionsContext";
import {
  getAgenciesForDonors,
  getAllMemberStates,
  processDashboardData,
  setGeneralContributionsEnabled,
} from "@/lib/data";
import {
  avgFundersPerOrg,
  coFunders,
  getSupportedOrganizations,
  onlyFunderOrgs,
  summarizeAllFunders,
  summarizeFunderSupport,
} from "@/lib/funderSupport";
import { matchesUrlSlug, toUrlSlug } from "@/lib/urlShortcuts";
import { getFunderType } from "@/config/funderTypes";
import labels from "@/config/labels.json";
import type { OrganizationWithProjects } from "@/types/airtable";

const NetworkGraph = dynamic(() => import("@/components/NetworkGraph"), {
  ssr: false,
});

const TYPE_KEYS = [
  "data",
  "analytics",
  "infrastructure",
  "human",
  "learning",
  "standards",
] as const;
const TYPE_NAMES = TYPE_KEYS.map((k) => labels.investmentTypes[k]);

const CO_FUNDER_LIMIT = 10;
const AGENCY_LIMIT = 3;

// In-page navigation: section ids and labels, in page order
const NAV_SECTIONS = [
  { id: "portfolio", label: "Portfolio" },
  { id: "org-types", label: "Organization types" },
  { id: "funds-alongside", label: "Funds alongside" },
  { id: "network", label: "Network" },
  { id: "organizations", label: "Organizations" },
] as const;
const EMPTY_STRINGS: string[] = [];
const NOOP = () => {};
const EMPTY_THEMES: Record<string, string[]> = {};

const card =
  "rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900";

const pct = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

export default function FunderProfilePage({ slug }: { slug: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showGeneralContributions } = useGeneralContributions();

  const [organizations, setOrganizations] = useState<OrganizationWithProjects[] | null>(null);
  const [memberStates, setMemberStates] = useState<Set<string> | null>(null);
  const [agencies, setAgencies] = useState<string[]>([]);
  const [includeUN, setIncludeUN] = useState(() => searchParams.get("un") === "1");
  const [showAllAgencies, setShowAllAgencies] = useState(false);
  const [onlyFilter, setOnlyFilter] = useState(false);
  const orgsTableRef = useRef<HTMLElement>(null);
  const [showAllCoFunders, setShowAllCoFunders] = useState(false);
  const [compareSearch, setCompareSearch] = useState("");
  const [showNetwork, setShowNetwork] = useState(true);
  const [activeSection, setActiveSection] = useState<string>(NAV_SECTIONS[0].id);
  const preferredSection = useRef<string | null>(null);
  const [orgSort, setOrgSort] = useState<{ key: "name" | "products" | "others"; dir: "asc" | "desc" }>({
    key: "name",
    dir: "asc",
  });
  const [orgAgenciesMap, setOrgAgenciesMap] = useState<
    Record<string, Record<string, string[]>>
  >({});

  // Same data loading as the Home and Funders pages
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

  const loading = organizations === null || memberStates === null;

  // Every funder with its counts under the page's UN setting (also drives the compare list and averages)
  const allSummaries = useMemo(() => {
    if (!organizations || !memberStates) return [];
    return summarizeAllFunders(organizations, memberStates, includeUN);
  }, [organizations, memberStates, includeUN]);

  // Resolve the slug against every funder (UN included) so UN-only funders still resolve
  const funder = useMemo(() => {
    if (!organizations || !memberStates) return null;
    return (
      summarizeAllFunders(organizations, memberStates, true).find((r) =>
        matchesUrlSlug(slug, r.funder),
      )?.funder ?? null
    );
  }, [organizations, memberStates, slug]);

  useEffect(() => {
    if (!funder) return;
    let cancelled = false;
    getAgenciesForDonors([funder])
      .then((map) => {
        if (!cancelled) setAgencies(map.get(funder) ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [funder]);

  // Network graph: the full organizations (with projects) this funder supports,
  // from the list the page already has (respecting the UN toggle)
  const networkOrgs = useMemo(() => {
    if (!organizations || !memberStates || !funder) return [];
    const ids = new Set(
      getSupportedOrganizations(organizations, funder, memberStates, includeUN).map((o) => o.id),
    );
    return organizations.filter((o) => ids.has(o.id));
  }, [organizations, memberStates, funder, includeUN]);

  useEffect(() => {
    if (!funder) return;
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
  }, [funder]);

  const profile = useMemo(() => {
    if (!organizations || !memberStates || !funder) return null;
    const orgs = getSupportedOrganizations(organizations, funder, memberStates, includeUN);
    const summary = summarizeFunderSupport(organizations, funder, memberStates, includeUN);
    const only = onlyFunderOrgs(orgs, funder);
    const orgTypeCounts = new Map<string, number>();
    orgs.forEach((o) => orgTypeCounts.set(o.type, (orgTypeCounts.get(o.type) ?? 0) + 1));
    return {
      summary,
      orgs: [...orgs].sort((a, b) => a.name.localeCompare(b.name)),
      avg: avgFundersPerOrg(orgs),
      onlyCount: only.length,
      onlyIds: new Set(only.map((o) => o.id)),
      coFunders: coFunders(orgs, funder),
      orgTypes: Array.from(orgTypeCounts, ([type, count]) => ({ type, count })).sort(
        (a, b) => b.count - a.count || a.type.localeCompare(b.type),
      ),
    };
  }, [organizations, memberStates, funder, includeUN]);

  // Is the page empty only because UN entities are hidden?
  const onlyUnOrgs = useMemo(() => {
    if (!organizations || !memberStates || !funder || includeUN) return false;
    return (
      getSupportedOrganizations(organizations, funder, memberStates, false).length === 0 &&
      getSupportedOrganizations(organizations, funder, memberStates, true).length > 0
    );
  }, [organizations, memberStates, funder, includeUN]);

  // Highlight the jump link of the section currently in view
  const hasSections = profile !== null && !onlyUnOrgs;
  useEffect(() => {
    if (!hasSections) return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        });
        // Portfolio and Organization types sit side by side, so a clicked link wins while visible
        const preferred = preferredSection.current;
        if (preferred && !visible.has(preferred)) preferredSection.current = null;
        const pick =
          preferredSection.current ?? NAV_SECTIONS.find((sec) => visible.has(sec.id))?.id;
        if (pick) setActiveSection(pick);
      },
      { rootMargin: "-150px 0px -55% 0px" },
    );
    NAV_SECTIONS.forEach((sec) => {
      const el = document.getElementById(sec.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [hasSections]);

  // Average share of each type across all funders (average of each funder's share)
  const averageShare = useMemo(() => {
    const withProducts = allSummaries.filter((s) => s.products > 0);
    const out: Record<string, number> = {};
    TYPE_NAMES.forEach((t) => {
      out[t] = withProducts.length
        ? withProducts.reduce((sum, s) => sum + (s.productsByType[t] ?? 0) / s.products, 0) /
          withProducts.length
        : 0;
    });
    return out;
  }, [allSummaries]);

  const compareList = useMemo(() => {
    const q = compareSearch.trim().toLowerCase();
    return allSummaries
      .map((s) => s.funder)
      .filter((f) => f !== funder && (!q || f.toLowerCase().includes(q)))
      .sort((a, b) => a.localeCompare(b));
  }, [allSummaries, funder, compareSearch]);

  const funderType = funder && memberStates ? getFunderType(funder, memberStates) : null;

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <PageHeader />
      <div className="mx-auto max-w-[82rem] px-4 pt-28 sm:px-6 sm:pt-36 lg:px-8">
        {children}
      </div>
      <SiteFooter />
    </div>
  );

  if (loading) {
    return shell(
      <div className="space-y-6 pb-12">
        <div className="h-4 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-10 w-72 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>,
    );
  }

  if (!funder || !profile) {
    return shell(
      <div className="pb-12">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Funder not found
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-400">
          We couldn&apos;t find a funder matching this address.{" "}
          <Link
            href="/funders"
            className="font-medium hover:underline"
            style={{ color: "var(--brand-primary)" }}
          >
            Back to all funders
          </Link>
        </p>
      </div>,
    );
  }

  const funderSlug = toUrlSlug(funder);
  const agencyList = agencies.filter((a) => !/^unspecified agency$/i.test(a.trim()));
  const visibleAgencies = showAllAgencies ? agencyList : agencyList.slice(0, AGENCY_LIMIT);
  const visibleCoFunders = showAllCoFunders
    ? profile.coFunders
    : profile.coFunders.slice(0, CO_FUNDER_LIMIT);
  const chip =
    "rounded-full bg-slate-100 px-2 py-px text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300";
  const totalOrgs = profile.summary.organizations;
  const totalProducts = profile.summary.products;
  const maxOrgTypeCount = Math.max(...profile.orgTypes.map((t) => t.count), 1);

  const unToggle = (
    <button
      type="button"
      role="switch"
      aria-checked={includeUN}
      onClick={() => {
        const next = !includeUN;
        setIncludeUN(next);
        setOnlyFilter(false);
        router.replace(next ? `${pathname}?un=1` : pathname, { scroll: false });
      }}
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

  const scrollToOrgs = () =>
    orgsTableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const stats: Array<{
    value: string;
    label: string;
    sub?: string;
    highlight?: boolean;
    onClick?: () => void;
  }> = [
    {
      value: String(totalOrgs),
      label: "organizations supported",
      onClick: () => {
        setOnlyFilter(false);
        scrollToOrgs();
      },
    },
    { value: String(totalProducts), label: "data products" },
    {
      value: profile.avg === null ? "—" : profile.avg.toFixed(1),
      label: "average funders per organization",
    },
    {
      value: String(profile.onlyCount),
      label: "where this is the only funder",
      sub: "Organizations with no other funder recorded",
      highlight: true,
      onClick:
        profile.onlyCount > 0
          ? () => {
              setOnlyFilter(true);
              scrollToOrgs();
            }
          : undefined,
    },
  ];

  const filteredOrgs = onlyFilter
    ? profile.orgs.filter((o) => profile.onlyIds.has(o.id))
    : profile.orgs;
  const othersOf = (o: (typeof profile.orgs)[number]) =>
    o.basis === "core" ? -1 : o.namedFunders.filter((f) => f !== funder).length;
  const displayedOrgs = [...filteredOrgs].sort((a, b) => {
    const dir = orgSort.dir === "asc" ? 1 : -1;
    if (orgSort.key === "products") {
      return dir * (a.products.length - b.products.length) || a.name.localeCompare(b.name);
    }
    if (orgSort.key === "others") {
      return dir * (othersOf(a) - othersOf(b)) || a.name.localeCompare(b.name);
    }
    return dir * a.name.localeCompare(b.name);
  });
  const toggleOrgSort = (key: "name" | "products" | "others") =>
    setOrgSort((cur) =>
      cur.key === key
        ? { key, dir: cur.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "name" ? "asc" : "desc" },
    );
  const orgSortIndicator = (key: "name" | "products" | "others") =>
    orgSort.key === key ? (
      orgSort.dir === "asc" ? (
        <ChevronUp className="h-3 w-3" aria-hidden="true" />
      ) : (
        <ChevronDown className="h-3 w-3" aria-hidden="true" />
      )
    ) : null;
  const orgAriaSort = (key: "name" | "products" | "others") =>
    orgSort.key === key
      ? orgSort.dir === "asc"
        ? ("ascending" as const)
        : ("descending" as const)
      : ("none" as const);

  return shell(
    <div className="space-y-6 pb-12">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500 dark:text-slate-400">
        <Link href="/funders" className="hover:underline">
          Funders
        </Link>{" "}
        <span aria-hidden="true">›</span>{" "}
        <span className="text-slate-700 dark:text-slate-200">{funder}</span>
      </nav>

      {/* Header */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div
            aria-hidden="true"
            className="mb-3 h-1 w-12 rounded-full"
            style={{ backgroundColor: "var(--brand-primary)" }}
          />
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
            {funder}
          </h1>
          {funderType && (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{funderType}</p>
          )}
          <p className="mt-3 max-w-3xl text-lg text-slate-700 dark:text-slate-200">
            {totalOrgs > 0 ? (
              <>
                {funder} supports <strong className="font-bold">{totalOrgs}</strong>{" "}
                {totalOrgs === 1 ? "organization" : "organizations"} working on crisis data.
              </>
            ) : (
              <>{funder} supports organizations working on crisis data.</>
            )}{" "}
            Below you can see what kind of work it funds, who it funds alongside, and which
            organizations it supports.
          </p>
          {agencyList.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                Funds crisis data through:
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="cursor-default" aria-label="About agencies">
                        <Info className="h-3.5 w-3.5 text-slate-400" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-xs text-xs">
                      The government agencies, ministries or departments through which this
                      funder&apos;s support is recorded.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </span>
              {visibleAgencies.map((a) => (
                <span key={a} className={chip}>
                  {a}
                </span>
              ))}
              {agencyList.length > AGENCY_LIMIT && (
                <button
                  type="button"
                  onClick={() => setShowAllAgencies((v) => !v)}
                  className="cursor-pointer rounded-full bg-slate-100 px-2 py-px text-[11px] text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  {showAllAgencies ? "Show fewer" : `+${agencyList.length - AGENCY_LIMIT} more`}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <DropdownMenu onOpenChange={(open) => !open && setCompareSearch("")}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Compare with another funder
                <ChevronDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-72 border border-slate-200 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-800"
              onCloseAutoFocus={(e) => e.preventDefault()}
            >
              <div className="relative p-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  autoFocus
                  value={compareSearch}
                  onChange={(e) => setCompareSearch(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Search funders"
                  aria-label="Search funders to compare"
                  className="h-8 pl-8 text-sm"
                />
              </div>
              <div className="max-h-64 overflow-y-auto">
                {compareList.length === 0 ? (
                  <div className="px-3 py-2 text-sm text-slate-500">No funders found</div>
                ) : (
                  compareList.map((f) => (
                    <DropdownMenuItem
                      key={f}
                      className="cursor-pointer text-sm"
                      onSelect={() =>
                        router.push(
                          `/insights?funders=${funderSlug},${toUrlSlug(f)}${includeUN ? "&un=1" : ""}`,
                        )
                      }
                    >
                      {f}
                    </DropdownMenuItem>
                  ))
                )}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
          {unToggle}
        </div>
      </section>

      {onlyUnOrgs ? (
        <section className={card}>
          <p className="text-sm text-slate-700 dark:text-slate-300">
            All organizations this funder supports are UN entities. Turn on
            &quot;Include UN entities&quot; to see them.
          </p>
        </section>
      ) : (
        <>
          {/* Stat cards */}
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {stats.map((s) => {
              const cls = `flex flex-col items-start justify-start rounded-xl border p-4 ${
                s.highlight
                  ? "border-[var(--brand-border)]"
                  : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
              }`;
              const style = s.highlight
                ? { backgroundColor: "color-mix(in srgb, var(--brand-primary) 18%, transparent)" }
                : undefined;
              const inner = (
                <>
                  <p className="text-3xl leading-none font-bold sm:text-4xl">
                    <span
                      className={s.highlight ? "text-slate-900 dark:text-white" : undefined}
                      style={s.highlight ? undefined : { color: "var(--brand-primary)" }}
                    >
                      {s.value}
                    </span>
                  </p>
                  <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300">{s.label}</p>
                  {s.sub && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.sub}</p>
                  )}
                </>
              );
              return s.onClick ? (
                <button
                  key={s.label}
                  type="button"
                  onClick={s.onClick}
                  className={`${cls} cursor-pointer text-left transition-colors focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:outline-none ${
                    s.highlight
                      ? "hover:border-[var(--brand-primary-dark)]"
                      : "hover:border-slate-400 dark:hover:border-slate-500"
                  }`}
                  style={style}
                >
                  {inner}
                </button>
              ) : (
                <div key={s.label} className={cls} style={style}>
                  {inner}
                </div>
              );
            })}
          </section>

          {/* In-page navigation: sticks under the fixed site header */}
          <nav
            aria-label="On this page"
            className="sticky top-[72px] z-20 border-b border-slate-200 bg-white/85 backdrop-blur dark:border-slate-700 dark:bg-slate-950/85"
          >
            <ul className="flex items-center gap-1 overflow-x-auto py-2 text-sm whitespace-nowrap">
              {NAV_SECTIONS.map((sec, i) => (
                <li key={sec.id} className="flex items-center gap-1">
                  {i > 0 && (
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                  )}
                  <a
                    href={`#${sec.id}`}
                    aria-current={activeSection === sec.id ? "true" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      preferredSection.current = sec.id;
                      setActiveSection(sec.id);
                      document
                        .getElementById(sec.id)
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className={`rounded-full px-3 py-1 transition-colors ${
                      activeSection === sec.id
                        ? "font-semibold"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`}
                    style={activeSection === sec.id ? { color: "var(--brand-primary)" } : undefined}
                  >
                    {sec.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* A: Portfolio by type | B: Organization types */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div id="portfolio" className={`${card} scroll-mt-36`}>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Portfolio by type
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                The kinds of data work this funder supports, by type of data product.
              </p>
              <div className="mt-3 mb-4 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-4 rounded-full"
                    style={{ backgroundColor: "var(--brand-primary)" }}
                  />
                  This funder
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block h-3 w-0.5 bg-slate-800 dark:bg-slate-200"
                  />
                  Average funder
                </span>
              </div>
              <div className="space-y-3">
                {TYPE_NAMES.map((typeName) => {
                  const count = profile.summary.productsByType[typeName] ?? 0;
                  const share = totalProducts > 0 ? count / totalProducts : 0;
                  const avgShare = averageShare[typeName] ?? 0;
                  return (
                    <div key={typeName} className="flex items-center gap-3">
                      <span
                        className="w-40 shrink-0 truncate text-xs text-slate-600 dark:text-slate-400"
                        title={typeName}
                      >
                        {typeName}
                      </span>
                      <div className="relative h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-2 rounded-full"
                          style={{
                            width: `${share * 100}%`,
                            backgroundColor: "var(--brand-primary)",
                          }}
                        />
                        <div
                          aria-hidden="true"
                          title={`Average funder: ${Math.round(avgShare * 100)}%`}
                          className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-slate-800 dark:bg-slate-200"
                          style={{ left: `${Math.min(avgShare, 1) * 100}%` }}
                        />
                      </div>
                      <span className="w-28 shrink-0 text-right text-xs tabular-nums text-slate-600 dark:text-slate-400">
                        {count} {count === 1 ? "product" : "products"} · {pct(count, totalProducts)}%
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                A product can belong to more than one type, so shares can add up to more than 100%.
              </p>
            </div>

            <div id="org-types" className={`${card} scroll-mt-36`}>
              <h2 className="mb-1 text-lg font-semibold text-slate-900 dark:text-white">
                Organization types
              </h2>
              <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
                The kinds of organizations that receive its support.
              </p>
              {profile.orgTypes.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No organizations to show.
                </p>
              ) : (
                <div className="space-y-3">
                  {profile.orgTypes.map(({ type, count }) => (
                    <div key={type} className="flex items-center gap-3">
                      <span
                        className="w-40 shrink-0 truncate text-xs text-slate-600 dark:text-slate-400"
                        title={type}
                      >
                        {type}
                      </span>
                      <div className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-2 rounded-full"
                          style={{
                            width: `${(count / maxOrgTypeCount) * 100}%`,
                            backgroundColor: "var(--brand-primary)",
                          }}
                        />
                      </div>
                      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-slate-600 dark:text-slate-400">
                        {count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* C: Funds alongside */}
          <section id="funds-alongside" className={`${card} scroll-mt-36`}>
            <h2 className="mb-1 text-lg font-semibold text-slate-900 dark:text-white">
              Funds alongside
            </h2>
            <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
              Other funders that support the same organizations as {funder}.
            </p>
            {profile.coFunders.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No other funders are named on these organizations.
              </p>
            ) : (
              <div className="space-y-2.5">
                {visibleCoFunders.map((c) => (
                  <div key={c.funder} className="flex items-center gap-3">
                    <Link
                      href={`/funders/${toUrlSlug(c.funder)}`}
                      className="w-48 shrink-0 truncate text-sm text-slate-800 hover:underline dark:text-slate-200"
                      title={c.funder}
                    >
                      {c.funder}
                    </Link>
                    <div className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-2 rounded-full bg-slate-500 dark:bg-slate-400"
                        style={{ width: `${pct(c.shared, totalOrgs)}%` }}
                      />
                    </div>
                    <span className="w-36 shrink-0 text-right text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {c.shared} of {totalOrgs} ({pct(c.shared, totalOrgs)}%)
                    </span>
                  </div>
                ))}
                {profile.coFunders.length > CO_FUNDER_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAllCoFunders((v) => !v)}
                    className="mt-1 cursor-pointer text-xs font-medium hover:underline"
                    style={{ color: "var(--brand-primary)" }}
                  >
                    {showAllCoFunders ? "Show fewer" : `Show all ${profile.coFunders.length}`}
                  </button>
                )}
              </div>
            )}
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              Share of this funder&apos;s organizations that each funder also supports. Counts
              funders named in sources.
            </p>
          </section>

          {/* D: Network graph */}
          <section
            id="network"
            className="scroll-mt-36 rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => setShowNetwork((v) => !v)}
              aria-expanded={showNetwork}
              className="flex w-full items-center justify-between p-6 text-left"
            >
              <span className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
                <Network className="h-4 w-4 text-[var(--brand-primary)]" />
                Network graph
              </span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${showNetwork ? "rotate-180" : ""}`}
              />
            </button>
            {showNetwork && (
              <p className="-mt-3 px-6 pb-5 text-sm text-slate-600 dark:text-slate-400">
                Each point is a funder, organization or data product, and lines show who supports
                whom. Hover over a point to highlight its connections, click an organization to
                open its profile, drag points to rearrange them, and scroll to zoom.
              </p>
            )}
            {showNetwork && (
              <div className="border-t border-slate-100 dark:border-slate-700">
                <div style={{ height: 520 }}>
                  <NetworkGraph
                    organizationsWithProjects={networkOrgs}
                    allOrganizations={networkOrgs}
                    onOpenOrganizationModal={() => router.push("/organizations")}
                    onOpenProjectModal={() => router.push("/organizations")}
                    onOpenDonorModal={(country) =>
                      router.push(`/funders/${toUrlSlug(country)}`)
                    }
                    combinedDonors={[funder]}
                    availableDonorCountries={allSummaries.map((s) => s.funder)}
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

          {/* Organizations supported */}
          <section id="organizations" ref={orgsTableRef} className={`${card} scroll-mt-36`}>
            <h2 className="mb-1 text-lg font-semibold text-slate-900 dark:text-white">
              Organizations supported
            </h2>
            <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
              Every organization {funder} supports. Click one to see its full profile.
            </p>
            {onlyFilter && (
              <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <span>Only organizations where {funder} is the only funder</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setOnlyFilter(false)}
                  className="cursor-pointer font-medium hover:underline"
                  style={{ color: "var(--brand-primary)" }}
                >
                  Clear
                </button>
              </p>
            )}
            {profile.orgs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No organizations to show with the current settings.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                <table className="w-full min-w-[560px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700">
                      <th
                        aria-sort={orgAriaSort("name")}
                        className="px-3 py-2 text-left text-xs font-semibold text-slate-500 dark:text-slate-400"
                      >
                        <button
                          type="button"
                          onClick={() => toggleOrgSort("name")}
                          className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          Organization {orgSortIndicator("name")}
                        </button>
                      </th>
                      <th
                        aria-sort={orgAriaSort("products")}
                        className="px-3 py-2 text-right text-xs font-semibold text-slate-500 dark:text-slate-400"
                      >
                        <button
                          type="button"
                          onClick={() => toggleOrgSort("products")}
                          className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          Products {orgSortIndicator("products")}
                        </button>
                      </th>
                      <th
                        aria-sort={orgAriaSort("others")}
                        className="px-3 py-2 text-right text-xs font-semibold text-slate-500 dark:text-slate-400"
                      >
                        <button
                          type="button"
                          onClick={() => toggleOrgSort("others")}
                          className="inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          Other funders {orgSortIndicator("others")}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedOrgs.map((o) => {
                      const others = o.namedFunders.filter((f) => f !== funder).length;
                      return (
                        <tr
                          key={o.id}
                          role="link"
                          tabIndex={0}
                          aria-label={`Open ${o.name}`}
                          onClick={() => router.push(`/organizations/${o.key || toUrlSlug(o.name)}`)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              router.push(`/organizations/${o.key || toUrlSlug(o.name)}`);
                            }
                          }}
                          className="cursor-pointer border-b border-slate-100 transition-colors last:border-b-0 hover:bg-[var(--brand-bg-lighter)] focus-visible:bg-[var(--brand-bg-lighter)] focus-visible:outline-none dark:border-slate-800 dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800"
                        >
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-3">
                              <OrgLogo orgKey={o.key} name={o.name} size={28} />
                              <div className="min-w-0">
                                <div className="flex items-baseline gap-2">
                                  <span className="font-bold text-slate-900 dark:text-white">
                                    {o.name}
                                  </span>
                                  {o.basis === "core" && (
                                    <span className="shrink-0 text-xs text-slate-400 dark:text-slate-500">
                                      Core contribution
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-400 dark:text-slate-500">
                                  {o.type}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                            {o.products.length}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                            {o.basis === "core" ? "—" : others}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>,
  );
}
