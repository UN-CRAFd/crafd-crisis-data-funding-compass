"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import OrgLogo from "@/components/OrgLogo";
import { Input } from "@/components/ui/input";
import { getAllMemberStates } from "@/lib/data";
import { summarizeAllFunders } from "@/lib/funderSupport";
import {
  buildSearchIndex,
  interpretQuery,
  searchIndex,
  type BestMatch,
  type SearchResult,
} from "@/lib/siteSearch";
import { getShortTypeName } from "@/lib/typeLabels";
import { toUrlSlug } from "@/lib/urlShortcuts";
import { getFunderType } from "@/config/funderTypes";
import labels from "@/config/labels.json";
import type { OrganizationWithProjects } from "@/types/airtable";

const SUGGESTIONS = ["What does the US fund?", "Who funds ACLED?", "UK vs Germany"];
const PLACEHOLDER = "Search or ask, e.g. What does the US fund?";
const TYPE_NAMES = Object.values(labels.investmentTypes);

function hrefFor(r: SearchResult): string {
  switch (r.kind) {
    case "funder":
      return `/funders/${toUrlSlug(r.name)}`;
    case "organization":
    case "product":
      return `/organizations/${r.orgKey || toUrlSlug(r.kind === "product" ? r.orgName : r.name)}`;
    case "type":
      return `/organizations?type=${encodeURIComponent(r.name)}`;
    case "theme":
      return `/organizations?theme=${encodeURIComponent(r.name)}`;
  }
}

function bestMatchHref(m: BestMatch): string {
  const t = m.target;
  switch (t.kind) {
    case "compare":
      return `/insights?funders=${t.funders.map(toUrlSlug).join(",")}`;
    case "funder":
      return `/funders/${toUrlSlug(t.name)}`;
    case "organization":
      return `/organizations/${t.orgKey || toUrlSlug(t.name)}`;
    case "type":
      return `/organizations?type=${encodeURIComponent(t.name)}`;
    case "theme":
      return `/organizations?theme=${encodeURIComponent(t.name)}`;
  }
}

type Option = { kind: "best"; match: BestMatch } | { kind: "result"; result: SearchResult };

export default function SiteSearch({
  organizations,
}: {
  organizations: OrganizationWithProjects[] | null;
}) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [memberStates, setMemberStates] = useState<Set<string> | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);

  useEffect(() => {
    let cancelled = false;
    getAllMemberStates().then((states) => {
      if (!cancelled) setMemberStates(new Set(states));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const index = useMemo(() => {
    if (!organizations || !memberStates) return null;
    const funders = summarizeAllFunders(organizations, memberStates, true).map((s) => ({
      name: s.funder,
      type: getFunderType(s.funder, memberStates),
    }));
    const shortNames = Object.fromEntries(TYPE_NAMES.map((n) => [n, getShortTypeName(n)]));
    return buildSearchIndex(organizations, funders, TYPE_NAMES, shortNames);
  }, [organizations, memberStates]);

  const groups = useMemo(
    () => (index ? searchIndex(index, query) : []),
    [index, query],
  );
  const best = useMemo(
    () => (index && query.trim().length >= 2 ? interpretQuery(index, query) : null),
    [index, query],
  );
  // The best match (if any) is the first option and highlighted by default
  const flat = useMemo<Option[]>(
    () => [
      ...(best ? [{ kind: "best" as const, match: best }] : []),
      ...groups.flatMap((g) => g.results.map((result) => ({ kind: "result" as const, result }))),
    ],
    [best, groups],
  );
  const active = highlight >= 0 ? highlight : best ? 0 : -1;
  const showDropdown = open && query.trim().length >= 2;

  // Clicking outside closes the dropdown
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const searchAll = () => {
    const q = query.trim();
    router.push(q ? `/organizations?q=${encodeURIComponent(q)}` : "/organizations");
  };

  const go = (o: Option) => {
    setOpen(false);
    router.push(o.kind === "best" ? bestMatchHref(o.match) : hrefFor(o.result));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      if (flat.length > 0) setHighlight((active + 1) % flat.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flat.length > 0) setHighlight(active <= 0 ? flat.length - 1 : active - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (showDropdown && active >= 0 && flat[active]) go(flat[active]);
      else searchAll();
    } else if (e.key === "Escape") {
      setOpen(false);
      setHighlight(-1);
    }
  };

  let optionIndex = best ? 0 : -1;

  return (
    <div ref={rootRef} className="relative mt-6 max-w-3xl">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <Input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls="site-search-results"
            aria-activedescendant={active >= 0 ? `site-search-option-${active}` : undefined}
            aria-label="Search funders, organizations, products or types"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setHighlight(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder={PLACEHOLDER}
            className="h-12 w-full border-slate-200 bg-white pr-4 pl-12 text-base dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <button
          type="button"
          onClick={searchAll}
          className="h-12 shrink-0 rounded-md bg-slate-900 px-6 text-sm font-medium text-white transition-colors hover:bg-slate-700 focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:outline-none dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
        >
          Search
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setQuery(s);
              setOpen(true);
              setHighlight(-1);
              inputRef.current?.focus();
            }}
            className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {s}
          </button>
        ))}
      </div>

      {showDropdown && (
        <div
          id="site-search-results"
          role="listbox"
          className="absolute z-30 mt-2 max-h-[28rem] w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {best && (
            <div className="pb-1">
              <div
                id="site-search-option-0"
                role="option"
                aria-selected={active === 0}
                onMouseEnter={() => setHighlight(0)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go({ kind: "best", match: best })}
                className={`flex cursor-pointer items-center gap-3 px-4 py-3 ${
                  active === 0 ? "bg-slate-100 dark:bg-slate-800" : ""
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                    Best match
                  </span>
                  <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">
                    {best.label}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              </div>
            </div>
          )}
          {flat.length === 0 ? (
            <p className="px-4 py-4 text-sm text-slate-500 dark:text-slate-400">
              {index
                ? "No matches. Press Enter to search all organizations."
                : "Loading…"}
            </p>
          ) : (
            groups.map((g) => (
              <div key={g.heading} className="pb-1">
                <p className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                  {g.heading}
                </p>
                {g.results.map((r) => {
                  optionIndex += 1;
                  const i = optionIndex;
                  return (
                    <div
                      key={`${r.kind}-${r.name}-${i}`}
                      id={`site-search-option-${i}`}
                      role="option"
                      aria-selected={active === i}
                      onMouseEnter={() => setHighlight(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => go({ kind: "result", result: r })}
                      className={`flex cursor-pointer items-center gap-3 px-4 py-2 ${
                        active === i ? "bg-slate-100 dark:bg-slate-800" : ""
                      }`}
                    >
                      {r.kind === "organization" && (
                        <OrgLogo orgKey={r.orgKey} name={r.name} shortName={r.shortName} size={20} />
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm text-slate-900 dark:text-white">
                        {r.name}
                      </span>
                      <span className="max-w-[45%] shrink-0 truncate text-xs text-slate-400 dark:text-slate-500">
                        {r.kind === "funder" && r.type}
                        {r.kind === "organization" && r.type}
                        {r.kind === "product" && `by ${r.orgName}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
