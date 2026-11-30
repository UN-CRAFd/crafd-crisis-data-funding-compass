"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import SiteFooter from "@/components/SiteFooter";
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

const TYPE_KEYS = [
  "data",
  "analytics",
  "infrastructure",
  "human",
  "learning",
  "standards",
] as const;
const TYPE_NAMES = TYPE_KEYS.map((k) => labels.investmentTypes[k]);

const CO_FUNDER_LIMIT = 12;
const AGENCY_LIMIT = 6;

const card =
  "rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900";

export default function FunderProfilePage({ slug }: { slug: string }) {
  const router = useRouter();
  const { showGeneralContributions } = useGeneralContributions();

  const [organizations, setOrganizations] = useState<OrganizationWithProjects[] | null>(null);
  const [memberStates, setMemberStates] = useState<Set<string> | null>(null);
  const [agencies, setAgencies] = useState<string[]>([]);
  const [includeUN, setIncludeUN] = useState(false);
  const [showAllAgencies, setShowAllAgencies] = useState(false);
  const [showAllCoFunders, setShowAllCoFunders] = useState(false);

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

  const profile = useMemo(() => {
    if (!organizations || !memberStates || !funder) return null;
    const orgs = getSupportedOrganizations(organizations, funder, memberStates, includeUN);
    const summary = summarizeFunderSupport(organizations, funder, memberStates, includeUN);
    return {
      summary,
      orgs: [...orgs].sort(
        (a, b) => b.products.length - a.products.length || a.name.localeCompare(b.name),
      ),
      avg: avgFundersPerOrg(orgs),
      onlyCount: onlyFunderOrgs(orgs, funder).length,
      coFunders: coFunders(orgs, funder),
    };
  }, [organizations, memberStates, funder, includeUN]);

  const funderType = funder && memberStates ? getFunderType(funder, memberStates) : null;
  const maxTypeCount = profile
    ? Math.max(...TYPE_NAMES.map((t) => profile.summary.productsByType[t] ?? 0), 1)
    : 1;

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

  const stats: Array<{ value: string; label: string; sub?: string; highlight?: boolean }> = [
    { value: String(profile.summary.organizations), label: "organizations supported" },
    { value: String(profile.summary.products), label: "data products" },
    {
      value: profile.avg === null ? "—" : profile.avg.toFixed(1),
      label: "average funders per organization",
      sub: "Counting funders named in sources",
    },
    {
      value: String(profile.onlyCount),
      label: "where this is the only funder",
      sub: "Organizations with no other funder recorded",
      highlight: true,
    },
  ];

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
          <Link
            href={`/insights?funders=${funderSlug}`}
            className="inline-flex h-9 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Compare with another funder
          </Link>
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
        </div>
      </section>

      {/* Stat cards */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className={`rounded-xl border p-5 ${
              s.highlight
                ? "border-[var(--brand-border)]"
                : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
            }`}
            style={
              s.highlight
                ? { backgroundColor: "color-mix(in srgb, var(--brand-primary) 18%, transparent)" }
                : undefined
            }
          >
            <p
              className="text-3xl leading-none font-bold sm:text-4xl"
              style={{ color: s.highlight ? undefined : "var(--brand-primary)" }}
            >
              <span className={s.highlight ? "text-slate-900 dark:text-white" : undefined}>
                {s.value}
              </span>
            </p>
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{s.label}</p>
            {s.sub && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{s.sub}</p>
            )}
          </div>
        ))}
      </section>

      {/* Portfolio + co-funders */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className={card}>
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
            Portfolio by type
          </h2>
          <div className="space-y-3">
            {TYPE_NAMES.map((typeName) => {
              const count = profile.summary.productsByType[typeName] ?? 0;
              return (
                <div key={typeName} className="flex items-center gap-3">
                  <span className="w-44 shrink-0 truncate text-xs text-slate-600 dark:text-slate-400" title={typeName}>
                    {typeName}
                  </span>
                  <div className="h-2 flex-1 rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-2 rounded-full"
                      style={{
                        width: `${(count / maxTypeCount) * 100}%`,
                        backgroundColor: "var(--brand-primary)",
                      }}
                    />
                  </div>
                  <span className="w-24 shrink-0 text-right text-xs tabular-nums text-slate-600 dark:text-slate-400">
                    {count} {count === 1 ? "product" : "products"}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            A product can belong to more than one type.
          </p>
        </div>

        <div className={card}>
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
            Funds alongside
          </h2>
          {profile.coFunders.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No other funders are named on these organizations.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {visibleCoFunders.map((c) => (
                <Link
                  key={c.funder}
                  href={`/funders/${toUrlSlug(c.funder)}`}
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:bg-[var(--brand-bg-light)] dark:bg-slate-800 dark:text-slate-300 dark:hover:text-slate-900"
                >
                  {c.funder} · {c.shared}
                </Link>
              ))}
              {profile.coFunders.length > CO_FUNDER_LIMIT && (
                <button
                  type="button"
                  onClick={() => setShowAllCoFunders((v) => !v)}
                  className="cursor-pointer rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  {showAllCoFunders
                    ? "Show fewer"
                    : `+${profile.coFunders.length - CO_FUNDER_LIMIT} more`}
                </button>
              )}
            </div>
          )}
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Funders that back the same organizations, with the number shared.
          </p>
        </div>
      </section>

      {/* Organizations supported */}
      <section className={card}>
        <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
          Organizations supported
        </h2>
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
                {profile.orgs.map((o) => {
                  const others = o.namedFunders.filter((f) => f !== funder).length;
                  return (
                    <tr
                      key={o.id}
                      role="link"
                      tabIndex={0}
                      aria-label={`Open organizations: ${o.name}`}
                      onClick={() => router.push("/organizations")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          router.push("/organizations");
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
    </div>,
  );
}
