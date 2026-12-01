"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import SiteFooter from "@/components/SiteFooter";
import OrgLogo from "@/components/OrgLogo";
import { useGeneralContributions } from "@/contexts/GeneralContributionsContext";
import {
  getAllMemberStates,
  processDashboardData,
  setGeneralContributionsEnabled,
} from "@/lib/data";
import {
  isCoreFunded,
  namedFundersForOrg,
  productHasType,
} from "@/lib/funderSupport";
import { getShortTypeName } from "@/lib/typeLabels";
import { toUrlSlug } from "@/lib/urlShortcuts";
import { getFunderType } from "@/config/funderTypes";
import labels from "@/config/labels.json";
import type { OrganizationWithProjects, ProjectData } from "@/types/airtable";

const PRODUCT_ROWS_COLLAPSED = 8;
const PRODUCT_TYPE_NAMES = [
  "data",
  "analytics",
  "infrastructure",
  "human",
  "learning",
  "standards",
].map((k) => labels.investmentTypes[k as keyof typeof labels.investmentTypes]);

const card =
  "rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900";
const cardTitle = "mb-4 text-sm font-semibold text-slate-900 dark:text-white";
const linkClass = "font-medium hover:underline";

/** Strip utm_* tracking parameters; returns null for empty or non-http(s) values. */
function cleanUrl(value: unknown): string | null {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    Array.from(url.searchParams.keys())
      .filter((k) => k.toLowerCase().startsWith("utm_"))
      .forEach((k) => url.searchParams.delete(k));
    return url.toString();
  } catch {
    return null;
  }
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function formatBudget(value: unknown): string | null {
  const n = typeof value === "number" ? value : Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(n) || n <= 0) {
    return null;
  }
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${Math.round(n / 1e3)}K`;
}

// Only the year of "Last Updated" is real data, so show just the year
function formatYear(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return String(d.getUTCFullYear());
}

// The data spells CRAF'd with a curly apostrophe; match both forms
const isCrafdFunded = (p: ProjectData) =>
  (p.donorCountries ?? []).some((d) => d.replace(/[‘’]/g, "'") === "CRAF'd");

export default function OrganizationProfilePage({ orgKey }: { orgKey: string }) {
  const { showGeneralContributions } = useGeneralContributions();
  const [organizations, setOrganizations] = useState<OrganizationWithProjects[] | null>(null);
  const [memberStates, setMemberStates] = useState<Set<string> | null>(null);
  const [showAllProducts, setShowAllProducts] = useState(false);

  // Same data loading as the Organizations directory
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

  const org = useMemo(() => {
    if (!organizations) return null;
    return (
      organizations.find((o) => {
        const key =
          (typeof o.fields?.["org_key"] === "string" && o.fields["org_key"]) ||
          (typeof o.orgKey === "string" && o.orgKey) ||
          "";
        return key === orgKey || (!key && toUrlSlug(o.organizationName) === orgKey);
      }) ?? null
    );
  }, [organizations, orgKey]);

  // Products counted once each
  const products = useMemo(() => {
    if (!org) return [];
    const seen = new Map<string, ProjectData>();
    org.projects.forEach((p) => {
      const k = `${p.id}-${p.projectName}`;
      if (!seen.has(k)) seen.set(k, p);
    });
    return Array.from(seen.values());
  }, [org]);

  const funders = useMemo(
    () => (org ? namedFundersForOrg(org).sort((a, b) => a.localeCompare(b)) : []),
    [org],
  );

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <PageHeader />
      <div className="mx-auto max-w-[82rem] px-4 pt-28 sm:px-6 sm:pt-36 lg:px-8">{children}</div>
      <SiteFooter />
    </div>
  );

  if (!ready) {
    return shell(
      <div className="space-y-6 pb-12">
        <div className="h-4 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-16 w-96 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>,
    );
  }

  if (!org) {
    return shell(
      <div className="pb-12">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Organization not found
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-400">
          We couldn&apos;t find an organization matching this address.{" "}
          <Link
            href="/organizations"
            className={linkClass}
            style={{ color: "var(--brand-primary)" }}
          >
            Back to all organizations
          </Link>
        </p>
      </div>,
    );
  }

  const fields = org.fields ?? {};
  const name = org.organizationName;
  const breadcrumbName = org.orgShortName || name;
  const key =
    (typeof fields["org_key"] === "string" && fields["org_key"]) ||
    (typeof org.orgKey === "string" && org.orgKey) ||
    "";
  const website = cleanUrl(fields["Org Website"]);
  const hq = typeof fields["Org HQ Country"] === "string" ? fields["Org HQ Country"] : "";
  const budget = formatBudget(fields["Est. Org Budget"]);
  const updated = formatYear(fields["Last Updated"]);
  const description = typeof fields["Org Description"] === "string" ? fields["Org Description"] : "";
  const budgetSource = typeof fields["Budget Source"] === "string" ? fields["Budget Source"] : "";
  const budgetSourceLink = cleanUrl(fields["Link to Budget Source"]);
  const programmeLink = cleanUrl(fields["Org Programme Budget"]);
  const core = isCoreFunded(org);
  const visibleProducts = showAllProducts ? products : products.slice(0, PRODUCT_ROWS_COLLAPSED);
  const brandLink = { color: "var(--brand-primary)" };

  const metaParts: React.ReactNode[] = [];
  if (org.type) metaParts.push(<span key="type">{org.type}</span>);
  if (website) {
    metaParts.push(
      <a
        key="web"
        href={website}
        target="_blank"
        rel="noopener noreferrer"
        className="hover:underline"
      >
        {domainOf(website)}
      </a>,
    );
  }
  if (hq) metaParts.push(<span key="hq">{hq}</span>);

  return shell(
    <div className="space-y-6 pb-12">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500 dark:text-slate-400">
        <Link href="/organizations" className="hover:underline">
          Organizations
        </Link>{" "}
        <span aria-hidden="true">›</span>{" "}
        <span className="text-slate-700 dark:text-slate-200">{breadcrumbName}</span>
      </nav>

      {/* Header */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <OrgLogo orgKey={key} name={name} shortName={org.orgShortName} size={64} />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl lg:text-4xl">
              {name}
            </h1>
            {metaParts.length > 0 && (
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
                {metaParts.map((part, i) => (
                  <span key={i} className="inline-flex items-center gap-2">
                    {i > 0 && <span aria-hidden="true">·</span>}
                    {part}
                  </span>
                ))}
              </p>
            )}
            {budget && updated && (
              <span
                className="mt-3 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium text-slate-900"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--brand-primary) 30%, transparent)",
                }}
              >
                Budget checked {updated}
              </span>
            )}
          </div>
        </div>
        <a
          href={`mailto:crafd@un.org?subject=${encodeURIComponent(`Correction: ${name} (Funding Compass)`)}`}
          className="inline-flex h-9 shrink-0 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Suggest a correction
        </a>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main column */}
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className={card}>
            <h2 className={cardTitle}>About</h2>
            {description ? (
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {description}
              </p>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">No description yet.</p>
            )}
          </section>

          <section className={card}>
            <h2 className={cardTitle}>Products ({products.length})</h2>
            {products.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No products recorded.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        <th className="py-2 pr-4">Product</th>
                        <th className="px-4 py-2">Types</th>
                        <th className="py-2 pl-4">Themes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleProducts.map((p) => {
                        const link = cleanUrl(p.website) ?? cleanUrl(p.projectWebsite);
                        const types = PRODUCT_TYPE_NAMES.filter((t) => productHasType(p, t));
                        const themes = (p.investmentThemes ?? []).filter(Boolean);
                        return (
                          <tr
                            key={`${p.id}-${p.projectName}`}
                            className="border-b border-slate-100 align-top last:border-b-0 dark:border-slate-800"
                          >
                            <td className="py-2.5 pr-4">
                              {link ? (
                                <a
                                  href={link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-slate-900 hover:underline dark:text-white"
                                >
                                  {p.projectName}
                                </a>
                              ) : (
                                <span className="font-medium text-slate-900 dark:text-white">
                                  {p.projectName}
                                </span>
                              )}
                              {isCrafdFunded(p) && (
                                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                  CRAF&apos;d funded
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex flex-wrap gap-1">
                                {types.length === 0 ? (
                                  <span className="text-slate-400 dark:text-slate-500">—</span>
                                ) : (
                                  types.map((t) => (
                                    <span
                                      key={t}
                                      title={t}
                                      className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                    >
                                      {getShortTypeName(t)}
                                    </span>
                                  ))
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 pl-4 text-xs text-slate-500 dark:text-slate-400">
                              {themes.length > 0 ? themes.join(", ") : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {products.length > PRODUCT_ROWS_COLLAPSED && (
                  <button
                    type="button"
                    onClick={() => setShowAllProducts((v) => !v)}
                    className="mt-3 cursor-pointer text-xs font-medium hover:underline"
                    style={brandLink}
                  >
                    {showAllProducts ? "Show fewer" : `Show all ${products.length}`}
                  </button>
                )}
              </>
            )}
          </section>
        </div>

        {/* Sidebar */}
        <div className="min-w-0 space-y-6">
          <section className={card}>
            <h2 className={cardTitle}>Funded by</h2>
            {funders.length === 0 && !core ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No funders recorded yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {funders.map((f) => {
                  const type = memberStates ? getFunderType(f, memberStates) : null;
                  return (
                    <Link
                      key={f}
                      href={`/funders/${toUrlSlug(f)}`}
                      title={type ? `${f} (${type})` : f}
                      className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      {f}
                    </Link>
                  );
                })}
              </div>
            )}
            {core && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Core funding: counted for all UN member states.
              </p>
            )}
          </section>

          <section className={card}>
            <h2 className={cardTitle}>Budget</h2>
            {budget ? (
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Organization budget</dt>
                  <dd className="text-lg font-semibold text-slate-900 dark:text-white">{budget}</dd>
                </div>
                {budgetSource && (
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Source</dt>
                    <dd className="text-slate-700 dark:text-slate-300">
                      {budgetSourceLink ? (
                        <a
                          href={budgetSourceLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={linkClass}
                          style={brandLink}
                        >
                          {budgetSource}
                        </a>
                      ) : (
                        budgetSource
                      )}
                    </dd>
                  </div>
                )}
                {updated && (
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Checked</dt>
                    <dd className="text-slate-700 dark:text-slate-300">{updated}</dd>
                  </div>
                )}
                {programmeLink && (
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Programme budget</dt>
                    <dd>
                      <a
                        href={programmeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={linkClass}
                        style={brandLink}
                      >
                        View source
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">Not yet recorded.</p>
            )}
          </section>

          <section className="rounded-xl bg-slate-100 p-5 dark:bg-slate-800/50">
            <h2 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              How we count
            </h2>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Products are counted once here. Funders are those named in published donor lists, on
              the organization or on any of its products.
            </p>
          </section>
        </div>
      </div>
    </div>,
  );
}
