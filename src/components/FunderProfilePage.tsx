"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Network, Search } from "lucide-react";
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
const AGENCY_LIMIT = 6;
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
      orgs: [...orgs].sort(
        (a, b) => b.products.length - a.products.length || a.name.localeCompare(b.name),
      ),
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
  const visibleAgencies = showAllAgencies ? agencies : agencies.slice(0, AGENCY_LIMIT);
  const visibleCoFunders = showAllCoFunders
    ? profile.coFunders
    : profile.coFunders.slice(0, CO_FUNDER_LIMIT);
  const chip =
    "rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300";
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

  const displayedOrgs = onlyFilter
    ? profile.orgs.filter((o) => profile.onlyIds.has(o.id))
    : profile.orgs;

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
          {agencies.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {visibleAgencies.map((a) => (
                <span key={a} className={chip}>
                  {a}
                </span>
              ))}
              {agencies.length > AGENCY_LIMIT && (
                <button
                  type="button"
                  onClick={() => setShowAllAgencies((v) => !v)}
                  className="cursor-pointer rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  {showAllAgencies ? "Show fewer" : `+${agencies.length - AGENCY_LIMIT} more`}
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
              const cls = `rounded-xl border p-5 ${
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
                  <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{s.label}</p>
                  {s.sub && (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{s.sub}</p>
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

          {/* A: Portfolio by type | B: Organization types */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div className={card}>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Portfolio by type
              </h2>
              <div className="mt-2 mb-4 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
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

            <div className={card}>
              <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
                Organization types
              </h2>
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
          <section className={card}>
            <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
              Funds alongside
            </h2>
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
          <section ref={orgsTableRef} className={`${card} scroll-mt-28`}>
            <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
              Organizations supported
            </h2>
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
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      <th className="py-2 pr-4">Organization</th>
                      <th className="px-4 py-2">Type</th>
                      <th className="px-4 py-2 text-right">Products</th>
                      <th className="py-2 pl-4 text-right">Other funders</th>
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
                          <td className="py-2 pr-4 text-slate-900 dark:text-white">
                            {o.name}
                            {o.basis === "core" && (
                              <span className="ml-2 text-xs text-slate-400 dark:text-slate-500">
                                Core contribution
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 text-slate-500 dark:text-slate-400">{o.type}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                            {o.products.length}
                          </td>
                          <td className="py-2 pl-4 text-right tabular-nums text-slate-700 dark:text-slate-300">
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
