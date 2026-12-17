"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import SiteFooter from "@/components/SiteFooter";
import OrgLogo from "@/components/OrgLogo";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGeneralContributions } from "@/contexts/GeneralContributionsContext";
import {
  getAllMemberStates,
  processDashboardData,
  setGeneralContributionsEnabled,
} from "@/lib/data";
import {
  getSupportedProducts,
  isCoreFunded,
  isUnEntity,
  namedFundersForOrg,
  productHasType,
  summarizeAllFunders,
} from "@/lib/funderSupport";
import { getShortTypeName } from "@/lib/typeLabels";
import { toUrlSlug } from "@/lib/urlShortcuts";
import labels from "@/config/labels.json";
import type { OrganizationWithProjects } from "@/types/airtable";

const PAGE_SIZE = 25;
const PRODUCT_TYPE_NAMES = [
  "data",
  "analytics",
  "infrastructure",
  "human",
  "learning",
  "standards",
].map((k) => labels.investmentTypes[k as keyof typeof labels.investmentTypes]);

type SortKey = "organization" | "hq" | "budget" | "funders" | "productTypes";
type SortDir = "asc" | "desc";

interface OrgRow {
  org: OrganizationWithProjects;
  id: string;
  key: string;
  name: string;
  shortName: string;
  type: string;
  hq: string | null;
  budget: number | null;
  funderCount: number;
  core: boolean;
  productTypes: string[];
}

function formatBudget(value: number | null): string | null {
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  return `$${Math.round(value / 1e3)}K`;
}

function MultiSelect({
  placeholder,
  options,
  selected,
  onChange,
  emptyText,
}: {
  placeholder: string;
  options: string[];
  selected: string[];
  onChange: (values: string[]) => void;
  emptyText?: string;
}) {
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const visible = options.filter((o) => !q || o.toLowerCase().includes(q));
  return (
    <DropdownMenu onOpenChange={(open) => !open && setSearch("")}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`inline-flex h-9 items-center justify-between gap-2 rounded-md border bg-white px-3 text-sm transition-colors hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:outline-none dark:bg-slate-900 ${
            selected.length > 0
              ? "border-[var(--brand-border)] text-slate-900 dark:text-white"
              : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
          }`}
        >
          <span className="max-w-[160px] truncate">
            {selected.length === 0
              ? placeholder
              : selected.length === 1
                ? selected[0]
                : `${selected.length} selected`}
          </span>
          <ChevronDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-64 border border-slate-200 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-800"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {options.length === 0 ? (
          <div className="px-3 py-2 text-sm text-slate-500">{emptyText ?? "No options"}</div>
        ) : (
          <>
            <div className="relative p-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Search"
                aria-label={`Search ${placeholder}`}
                className="h-8 pl-8 text-sm"
              />
            </div>
            <div className="max-h-64 overflow-y-auto">
              {visible.length === 0 ? (
                <div className="px-3 py-2 text-sm text-slate-500">Nothing found</div>
              ) : (
                visible.map((o) => (
                  <DropdownMenuCheckboxItem
                    key={o}
                    checked={selected.includes(o)}
                    onCheckedChange={(checked) =>
                      onChange(checked ? [...selected, o] : selected.filter((x) => x !== o))
                    }
                    onSelect={(e) => e.preventDefault()}
                    className="cursor-pointer"
                  >
                    {o}
                  </DropdownMenuCheckboxItem>
                ))
              )}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={selected.length === 0}
              onSelect={() => onChange([])}
              className="cursor-pointer text-xs"
            >
              Clear
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function OrganizationsDirectory({
  previewLimit,
}: {
  /** Preview mode (homepage): only the table, first N rows A-Z, no search, filters or page chrome */
  previewLimit?: number;
} = {}) {
  const preview = previewLimit !== undefined;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showGeneralContributions } = useGeneralContributions();

  const [organizations, setOrganizations] = useState<OrganizationWithProjects[] | null>(null);
  const [memberStates, setMemberStates] = useState<Set<string> | null>(null);
  const [includeUN, setIncludeUN] = useState(false);
  const [query, setQuery] = useState(() => (preview ? "" : (searchParams.get("q") ?? "")));
  const [funderFilter, setFunderFilter] = useState<string[]>([]);
  const [typeFilter, setTypeFilter] = useState<string[]>([]);
  const [productTypeFilter, setProductTypeFilter] = useState<string[]>(() =>
    (preview ? [] : searchParams.getAll("type"))
      .map((t) => PRODUCT_TYPE_NAMES.find((n) => n.toLowerCase() === t.trim().toLowerCase()))
      .filter((t): t is string => Boolean(t)),
  );
  const [themeFilter, setThemeFilter] = useState<string[]>(() =>
    preview ? [] : searchParams.getAll("theme").filter(Boolean),
  );
  const [sortKey, setSortKey] = useState<SortKey>("organization");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const pageSize = previewLimit ?? PAGE_SIZE;
  const [visibleCount, setVisibleCount] = useState(pageSize);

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

  // Keep ?q=, ?type= and ?theme= in the URL (type and theme repeat once per selected value)
  useEffect(() => {
    if (preview) return;
    const params = new URLSearchParams(searchParams.toString());
    const trimmed = query.trim();
    if (trimmed) params.set("q", trimmed);
    else params.delete("q");
    params.delete("type");
    productTypeFilter.forEach((t) => params.append("type", t));
    params.delete("theme");
    themeFilter.forEach((t) => params.append("theme", t));
    if (params.toString() === searchParams.toString()) return;
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [query, productTypeFilter, themeFilter]);

  const ready = organizations !== null && memberStates !== null;

  // Base list: organizations under the UN toggle
  const baseOrgs = useMemo(
    () => (organizations ?? []).filter((o) => includeUN || !isUnEntity(o)),
    [organizations, includeUN],
  );

  const rows = useMemo<OrgRow[]>(
    () =>
      baseOrgs.map((org) => {
        const fields = org.fields ?? {};
        const rawBudget = fields["Est. Org Budget"];
        const budget =
          rawBudget === null || rawBudget === undefined || rawBudget === ""
            ? null
            : Number(rawBudget);
        const hq = fields["Org HQ Country"];
        const key =
          (typeof fields["org_key"] === "string" && fields["org_key"]) ||
          (typeof org.orgKey === "string" && org.orgKey) ||
          "";
        return {
          org,
          id: org.id,
          key,
          name: org.organizationName,
          shortName: org.orgShortName,
          type: org.type,
          hq: typeof hq === "string" && hq ? hq : null,
          budget: budget !== null && Number.isFinite(budget) ? budget : null,
          funderCount: namedFundersForOrg(org).length,
          core: isCoreFunded(org),
          productTypes: PRODUCT_TYPE_NAMES.filter((t) =>
            org.projects.some((p) => productHasType(p, t)),
          ),
        };
      }),
    [baseOrgs],
  );

  const figures = useMemo(() => {
    if (!memberStates) return null;
    const products = new Set<string>();
    baseOrgs.forEach((o) => o.projects.forEach((p) => products.add(`${p.id}-${p.projectName}`)));
    return {
      organizations: baseOrgs.length,
      funders: summarizeAllFunders(baseOrgs, memberStates, true).length,
      products: products.size,
    };
  }, [baseOrgs, memberStates, rows]);

  const funderOptions = useMemo(
    () =>
      memberStates
        ? summarizeAllFunders(baseOrgs, memberStates, true)
            .map((s) => s.funder)
            .sort((a, b) => a.localeCompare(b))
        : [],
    [baseOrgs, memberStates],
  );
  const typeOptions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.type).filter(Boolean))).sort(),
    [rows],
  );
  const themeOptions = useMemo(() => {
    const set = new Set<string>();
    baseOrgs.forEach((o) =>
      o.projects.forEach((p) => (p.investmentThemes ?? []).forEach((t) => t && set.add(t))),
    );
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [baseOrgs]);

  // Filters combine with AND; values inside one multi-select combine with OR
  const filtered = useMemo(() => {
    if (!memberStates) return [];
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.shortName?.toLowerCase().includes(q) &&
        !r.org.projects.some((p) => p.projectName.toLowerCase().includes(q))
      ) {
        return false;
      }
      if (
        funderFilter.length > 0 &&
        !funderFilter.some((f) => getSupportedProducts(r.org, f, memberStates) !== null)
      ) {
        return false;
      }
      if (typeFilter.length > 0 && !typeFilter.includes(r.type)) return false;
      if (
        productTypeFilter.length > 0 &&
        !productTypeFilter.some((t) => r.productTypes.includes(t))
      ) {
        return false;
      }
      if (
        themeFilter.length > 0 &&
        !r.org.projects.some((p) => (p.investmentThemes ?? []).some((t) => themeFilter.includes(t)))
      ) {
        return false;
      }
      return true;
    });
  }, [rows, memberStates, query, funderFilter, typeFilter, productTypeFilter, themeFilter]);

  const sorted = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    const byName = (a: OrgRow, b: OrgRow) => a.name.localeCompare(b.name);
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "organization":
          return dir * byName(a, b);
        case "hq": {
          if (a.hq === null && b.hq !== null) return 1;
          if (b.hq === null && a.hq !== null) return -1;
          return dir * (a.hq ?? "").localeCompare(b.hq ?? "") || byName(a, b);
        }
        case "budget": {
          if (a.budget === null && b.budget !== null) return 1;
          if (b.budget === null && a.budget !== null) return -1;
          return dir * ((a.budget ?? 0) - (b.budget ?? 0)) || byName(a, b);
        }
        case "productTypes":
          return dir * (a.productTypes.length - b.productTypes.length) || byName(a, b);
        default:
          return dir * (a.funderCount - b.funderCount) || byName(a, b);
      }
    });
  }, [filtered, sortKey, sortDir]);

  // Back to the first page whenever the list changes
  useEffect(() => {
    setVisibleCount(pageSize);
  }, [query, funderFilter, typeFilter, productTypeFilter, themeFilter, sortKey, sortDir, includeUN]);

  const shown = sorted.slice(0, visibleCount);
  const maxFunders = Math.max(...shown.map((r) => r.funderCount), 0);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "organization" || key === "hq" ? "asc" : "desc");
    }
  };

  const openOrg = (r: OrgRow) => router.push(`/organizations/${r.key || toUrlSlug(r.name)}`);

  const th = "px-3 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400";
  const sortBtn = "inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200";
  const ariaSort = (key: SortKey) =>
    sortKey === key ? (sortDir === "asc" ? ("ascending" as const) : ("descending" as const)) : ("none" as const);
  const indicator = (key: SortKey) =>
    sortKey === key ? (
      sortDir === "asc" ? (
        <ChevronUp className="h-3 w-3" aria-hidden="true" />
      ) : (
        <ChevronDown className="h-3 w-3" aria-hidden="true" />
      )
    ) : null;

  const figureCards: Array<{ value: number | undefined; label: string }> = [
    { value: figures?.organizations, label: "organizations" },
    { value: figures?.funders, label: "funders" },
    { value: figures?.products, label: "data products" },
  ];

  const tableBlock = (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700">
                <th aria-sort={ariaSort("organization")} className={`${th} text-left`}>
                  <button type="button" onClick={() => toggleSort("organization")} className={sortBtn}>
                    Organization {indicator("organization")}
                  </button>
                </th>
                <th aria-sort={ariaSort("hq")} className={`${th} text-left`}>
                  <button type="button" onClick={() => toggleSort("hq")} className={sortBtn}>
                    HQ {indicator("hq")}
                  </button>
                </th>
                <th aria-sort={ariaSort("budget")} className={`${th} text-left`}>
                  <button type="button" onClick={() => toggleSort("budget")} className={sortBtn}>
                    Budget {indicator("budget")}
                  </button>
                </th>
                <th aria-sort={ariaSort("funders")} className={`${th} min-w-[170px] text-left`}>
                  <button type="button" onClick={() => toggleSort("funders")} className={sortBtn}>
                    Funders {indicator("funders")}
                  </button>
                </th>
                <th aria-sort={ariaSort("productTypes")} className={`${th} text-left`}>
                  <button type="button" onClick={() => toggleSort("productTypes")} className={sortBtn}>
                    Product types {indicator("productTypes")}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {!ready ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                    <td colSpan={5} className="px-3 py-3">
                      <div className="h-6 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                    </td>
                  </tr>
                ))
              ) : shown.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    No organizations match the current filters.
                  </td>
                </tr>
              ) : (
                shown.map((r) => {
                  const budget = formatBudget(r.budget);
                  return (
                    <tr
                      key={r.id}
                      role="link"
                      tabIndex={0}
                      aria-label={`Open ${r.name}`}
                      onClick={() => openOrg(r)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          openOrg(r);
                        }
                      }}
                      className="cursor-pointer border-b border-slate-100 transition-colors last:border-b-0 hover:bg-[var(--brand-bg-lighter)] focus-visible:bg-[var(--brand-bg-lighter)] focus-visible:outline-none dark:border-slate-800 dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800"
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-3">
                          <OrgLogo orgKey={r.key} name={r.name} shortName={r.shortName} size={28} />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white">{r.name}</div>
                            <div className="text-xs text-slate-400 dark:text-slate-500">{r.type}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">{r.hq ?? "—"}</td>
                      <td className="px-3 py-2.5">
                        {budget ? (
                          <span className="text-slate-700 tabular-nums dark:text-slate-300">{budget}</span>
                        ) : (
                          <span className="text-slate-700 dark:text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="w-6 shrink-0 text-right tabular-nums text-slate-700 dark:text-slate-300">
                            {r.funderCount}
                          </span>
                          <div className="h-1.5 w-full min-w-[60px] rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-1.5 rounded-full bg-slate-700 dark:bg-slate-300"
                              style={{
                                width: `${maxFunders ? (r.funderCount / maxFunders) * 100 : 0}%`,
                              }}
                            />
                          </div>
                          {r.core && (
                            <span className="shrink-0 text-xs text-slate-400 dark:text-slate-500">
                              + Core
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {r.productTypes.slice(0, 3).map((t) => (
                            <span
                              key={t}
                              title={t}
                              className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {getShortTypeName(t)}
                            </span>
                          ))}
                          {r.productTypes.length > 3 && (
                            <span
                              title={r.productTypes.slice(3).join(", ")}
                              className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                            >
                              +{r.productTypes.length - 3}
                            </span>
                          )}
                          {r.productTypes.length === 0 && (
                            <span className="text-slate-400 dark:text-slate-500">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
  );

  // Homepage preview: just the table and its caption (no search, filters, heading or page chrome)
  if (preview) {
    return (
      <div>
        {tableBlock}
        {ready && (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Showing {shown.length} of {sorted.length} organizations.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <PageHeader />

      <div className="mx-auto max-w-[82rem] px-4 pt-28 sm:px-6 sm:pt-36 lg:px-8">
        <section className="pb-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl lg:text-4xl">
            Organizations
          </h1>
          <p className="mt-4 max-w-4xl text-base leading-relaxed text-slate-600 dark:text-slate-400 sm:text-lg">
            Organizations that produce or host crisis data products, with the funders that support
            them.
          </p>
        </section>

        {/* Figures */}
        <section className="grid grid-cols-1 gap-4 pb-8 sm:grid-cols-3">
          {figureCards.map((f) => (
            <div
              key={f.label}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900"
            >
              {f.value === undefined ? (
                <div className="h-8 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
              ) : (
                <p
                  className="text-3xl leading-none font-bold sm:text-4xl"
                  style={{ color: "var(--brand-primary)" }}
                >
                  {f.value}
                </p>
              )}
              <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{f.label}</p>
            </div>
          ))}
        </section>

        {/* Controls */}
        <section className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search organizations or products"
              aria-label="Search organizations or products"
              className="h-9 border-slate-200 bg-white pr-8 pl-9 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <MultiSelect
            placeholder="Funder"
            options={funderOptions}
            selected={funderFilter}
            onChange={setFunderFilter}
          />
          <MultiSelect
            placeholder="Type"
            options={typeOptions}
            selected={typeFilter}
            onChange={setTypeFilter}
          />
          <MultiSelect
            placeholder="Product type"
            options={PRODUCT_TYPE_NAMES}
            selected={productTypeFilter}
            onChange={setProductTypeFilter}
          />
          <MultiSelect
            placeholder="Theme"
            options={themeOptions}
            selected={themeFilter}
            onChange={setThemeFilter}
            emptyText="No themes in the data yet"
          />
          <button
            type="button"
            role="switch"
            aria-checked={includeUN}
            onClick={() => setIncludeUN((v) => !v)}
            className={`ml-auto flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:outline-none ${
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
        </section>

        {/* Table */}
        {tableBlock}

        {ready && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing {shown.length} of {sorted.length} organizations.
            </p>
            {shown.length < sorted.length && (
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Load more
              </button>
            )}
          </div>
        )}

        <p className="mt-6 pb-12 text-xs text-slate-500 dark:text-slate-400">
          Budgets are organization-wide estimates from published sources. Funders are those named
          in published donor lists.
        </p>
      </div>

      <SiteFooter />
    </div>
  );
}
