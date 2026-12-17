"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown, ChevronUp, Search, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { getCountryFlagUrl } from "@/components/CountryFlag";
import { toUrlSlug } from "@/lib/urlShortcuts";
import { getAllMemberStates } from "@/lib/data";
import { summarizeAllFunders } from "@/lib/funderSupport";
import { getShortTypeName } from "@/lib/typeLabels";
import { FUNDER_TYPES, getFunderType } from "@/config/funderTypes";
import labels from "@/config/labels.json";
import type { OrganizationWithProjects } from "@/types/airtable";

// Column order of the type heatmap
const TYPE_KEYS = [
  "data",
  "analytics",
  "infrastructure",
  "human",
  "learning",
  "standards",
] as const;
const TYPES = TYPE_KEYS.map((k) => ({
  key: k,
  fullName: labels.investmentTypes[k],
  shortName: getShortTypeName(labels.investmentTypes[k]),
}));

// 5 soft shades of the brand yellow, lightest to darkest
const SHADE_PERCENT = [6, 16, 28, 42, 58];
const shadeColor = (level: number) =>
  `color-mix(in srgb, var(--brand-primary) ${SHADE_PERCENT[level]}%, transparent)`;

function shadeLevel(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return 1 + Math.min(3, Math.floor((value / max) * 4));
}

type SortKey = "funder" | "organizations" | string; // string = full type name
type SortDir = "asc" | "desc";

interface FunderRow {
  funder: string;
  organizations: number;
  products: number;
  productsByType: Record<string, number>;
  funderType: string | null;
}

function FunderFlag({ name }: { name: string }) {
  const url = getCountryFlagUrl(name);
  if (!url) {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-6 w-6 shrink-0 rounded-full bg-slate-200 dark:bg-slate-700"
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      aria-hidden="true"
      width={24}
      height={24}
      className="h-6 w-6 shrink-0 rounded-full object-cover grayscale"
    />
  );
}

export default function FundersTable({
  organizations,
  limit,
  maxHeight,
  showTypeFilter,
  hideHeading = false,
  hideShowAllLink = false,
}: {
  organizations: OrganizationWithProjects[] | null;
  limit?: number;
  maxHeight?: string;
  showTypeFilter?: boolean;
  hideHeading?: boolean;
  hideShowAllLink?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("funder");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [includeUN, setIncludeUN] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [memberStates, setMemberStates] = useState<Set<string> | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAllMemberStates().then((states) => {
      if (!cancelled) setMemberStates(new Set(states));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Counts come from the shared rule in @/lib/funderSupport (same as the Insights profile)
  const rows = useMemo<FunderRow[]>(() => {
    if (!organizations || !memberStates) return [];
    return summarizeAllFunders(organizations, memberStates, includeUN).map(
      (r) => ({ ...r, funderType: getFunderType(r.funder, memberStates) }),
    );
  }, [organizations, memberStates, includeUN]);

  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = rows.filter(
      (r) =>
        (!q || r.funder.toLowerCase().includes(q)) &&
        (selectedTypes.length === 0 ||
          (r.funderType !== null && selectedTypes.includes(r.funderType))),
    );
    const dir = sortDir === "asc" ? 1 : -1;
    const valueOf = (r: FunderRow) =>
      sortKey === "organizations" ? r.organizations : r.productsByType[sortKey] ?? 0;
    return [...filtered].sort((a, b) => {
      if (sortKey === "funder") return dir * a.funder.localeCompare(b.funder);
      return dir * (valueOf(a) - valueOf(b)) || a.funder.localeCompare(b.funder);
    });
  }, [rows, query, sortKey, sortDir, selectedTypes]);

  const shown = useMemo(
    () => (limit ? sorted.slice(0, limit) : sorted),
    [sorted, limit],
  );

  const maxByType = useMemo(() => {
    const m: Record<string, number> = {};
    TYPES.forEach((t) => {
      m[t.fullName] = Math.max(...shown.map((r) => r.productsByType[t.fullName] ?? 0), 0);
    });
    return m;
  }, [shown]);

  const openFunder = (funder: string) =>
    router.push(`/funders/${toUrlSlug(funder)}`);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "funder" ? "asc" : "desc");
    }
  };

  const sortLabel =
    sortKey === "funder"
      ? "Funder"
      : sortKey === "organizations"
        ? "Funded organizations"
        : getShortTypeName(sortKey);

  const loading = organizations === null || memberStates === null;

  const sortIndicator = (column: SortKey) =>
    sortKey === column ? (
      sortDir === "asc" ? (
        <ChevronUp className="h-3 w-3" aria-hidden="true" />
      ) : (
        <ChevronDown className="h-3 w-3" aria-hidden="true" />
      )
    ) : null;

  const ariaSort = (column: SortKey) =>
    sortKey === column
      ? sortDir === "asc"
        ? ("ascending" as const)
        : ("descending" as const)
      : ("none" as const);

  const th =
    "px-3 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400";
  const sortBtn =
    "inline-flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200";

  return (
    <section id="funders" className="pb-12">
      {!hideHeading && (
        <h2 className="mb-4 text-base font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Funders
        </h2>
      )}

      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search funders"
            aria-label="Search funders"
            className="h-9 w-full border-slate-200 bg-white pr-8 pl-9 text-sm dark:border-slate-700 dark:bg-slate-900"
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
        {showTypeFilter && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 transition-colors hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                <span>
                  {selectedTypes.length === 0
                    ? "Select type(s)"
                    : selectedTypes.length === 1
                      ? selectedTypes[0]
                      : `${selectedTypes.length} types`}
                </span>
                <ChevronDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="min-w-[200px] border border-slate-200 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-800"
              onCloseAutoFocus={(e) => e.preventDefault()}
            >
              {FUNDER_TYPES.map((type) => (
                <DropdownMenuCheckboxItem
                  key={type}
                  checked={selectedTypes.includes(type)}
                  onCheckedChange={(checked) =>
                    setSelectedTypes((prev) =>
                      checked ? [...prev, type] : prev.filter((t) => t !== type),
                    )
                  }
                  onSelect={(e) => e.preventDefault()}
                  className="cursor-pointer"
                >
                  {type}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={selectedTypes.length === 0}
                onSelect={() => setSelectedTypes([])}
                className="cursor-pointer text-xs"
              >
                Clear
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={includeUN}
          onClick={() => setIncludeUN((v) => !v)}
          className={`flex items-center gap-2 self-start rounded-full border px-3 py-1.5 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:outline-none ${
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
      </div>

      <TooltipProvider delayDuration={100}>
        <div
          className={`rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 ${
            // With a max height the table body scrolls inside the box. Without one the page scrolls,
            // so the box must not be a scroll container on wide screens or the sticky header
            // would stick to the box instead of the viewport.
            maxHeight ? "overflow-auto" : "overflow-x-auto xl:overflow-visible"
          }`}
          style={maxHeight ? { maxHeight } : undefined}
        >
          <table className="w-full min-w-[1000px] table-fixed border-collapse text-sm">
            <colgroup>
              <col className="w-[240px]" />
              <col className="w-[180px]" />
              {TYPES.map((t) => (
                <col key={t.key} />
              ))}
              <col className="w-[56px]" />
            </colgroup>
            <thead
              className={`sticky z-10 bg-white shadow-[0_1px_0_0_#e2e8f0] dark:bg-slate-900 dark:shadow-[0_1px_0_0_#334155] ${
                maxHeight ? "top-0" : "top-[72px]"
              }`}
            >
              <tr>
                <th rowSpan={2} aria-sort={ariaSort("funder")} className={`${th} text-left align-bottom`}>
                  <button type="button" onClick={() => toggleSort("funder")} className={sortBtn}>
                    Funder {sortIndicator("funder")}
                  </button>
                </th>
                <th rowSpan={2} aria-sort={ariaSort("organizations")} className={`${th} text-center align-bottom`}>
                  <button type="button" onClick={() => toggleSort("organizations")} className={sortBtn}>
                    Funded organizations {sortIndicator("organizations")}
                  </button>
                </th>
                <th colSpan={TYPES.length} className={`${th} border-b border-slate-100 text-center dark:border-slate-800`}>
                  Data products
                </th>
                <th rowSpan={2} className={th}>
                  <span className="sr-only">Open funder profile</span>
                </th>
              </tr>
              <tr className="border-b border-slate-200 dark:border-slate-700">
                {TYPES.map((t) => (
                  <th key={t.key} aria-sort={ariaSort(t.fullName)} className={`${th} text-center align-bottom`}>
                    <button
                      type="button"
                      title={t.fullName}
                      onClick={() => toggleSort(t.fullName)}
                      className={sortBtn}
                    >
                      {t.shortName} {sortIndicator(t.fullName)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b border-slate-100 dark:border-slate-800">
                    <td colSpan={3 + TYPES.length} className="px-3 py-3">
                      <div className="h-5 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                    </td>
                  </tr>
                ))
              ) : shown.length === 0 ? (
                <tr>
                  <td colSpan={3 + TYPES.length} className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    No funders match &quot;{query.trim()}&quot;.
                  </td>
                </tr>
              ) : (
                shown.map((row) => (
                  <tr
                    key={row.funder}
                    role="link"
                    tabIndex={0}
                    aria-label={`Open ${row.funder} profile`}
                    onClick={() => openFunder(row.funder)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        openFunder(row.funder);
                      }
                    }}
                    className="cursor-pointer border-b border-slate-100 transition-colors last:border-b-0 hover:bg-[var(--brand-bg-lighter)] focus-visible:bg-[var(--brand-bg-lighter)] focus-visible:outline-none dark:border-slate-800 dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800"
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <FunderFlag name={row.funder} />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {row.funder}
                          </div>
                          {row.funderType && (
                            <div className="text-xs text-slate-400 dark:text-slate-500">
                              {row.funderType}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                        {row.organizations}
                      </span>
                    </td>
                    {TYPES.map((t) => {
                      const value = row.productsByType[t.fullName] ?? 0;
                      const level = shadeLevel(value, maxByType[t.fullName]);
                      return (
                        <td key={t.key} className="px-1 py-0.5">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div
                                className="h-6 w-full min-w-[48px] rounded"
                                style={{ backgroundColor: shadeColor(level) }}
                                aria-label={`${row.funder}, ${t.shortName}: ${value} ${value === 1 ? "product" : "products"}`}
                              />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="text-xs">
                              {row.funder} · {t.shortName}: {value}{" "}
                              {value === 1 ? "product" : "products"}
                            </TooltipContent>
                          </Tooltip>
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </TooltipProvider>

      {!loading && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
              <span>More</span>
              {[4, 3, 2, 1, 0].map((level) => (
                <span
                  key={level}
                  aria-hidden="true"
                  className="inline-block h-3 w-3 rounded-sm"
                  style={{ backgroundColor: shadeColor(level) }}
                />
              ))}
              <span>Fewer</span>
              </span>
              <span>
                Darker means the funder supports more products of that type than
                other funders do.
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {query.trim() || selectedTypes.length > 0
                ? `${sorted.length} of ${rows.length}`
                : limit && rows.length > limit
                  ? `Showing ${limit} of ${rows.length}`
                  : `All ${rows.length}`}{" "}
              funders, sorted by {sortLabel}. Select a heading to change the sort.
            </p>
          </div>
          {!hideShowAllLink && limit && rows.length > limit && (
            <Link
              href="/funders"
              className="text-sm font-medium hover:underline"
              style={{ color: "var(--brand-primary)" }}
            >
              Show all funders →
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
