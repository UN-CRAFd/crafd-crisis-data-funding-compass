"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import SiteFooter from "@/components/SiteFooter";
import FundersTable from "@/components/FundersTable";
import OrganizationsDirectory from "@/components/OrganizationsDirectory";
import SiteSearch from "@/components/SiteSearch";
import { useGeneralContributions } from "@/contexts/GeneralContributionsContext";
import {
  getAllMemberStates,
  processDashboardData,
  setGeneralContributionsEnabled,
} from "@/lib/data";
import { summarizeAllFunders } from "@/lib/funderSupport";
import type { OrganizationWithProjects } from "@/types/airtable";

const KEY_FIGURES_LINKS = {
  funders: "/funders",
  organizations: "/organizations",
  products: "/organizations",
} as const;

// "Explore" links, same destinations as the former question cards.
// The "kinds of data work" card used to scroll to the Browse by type section, which is gone;
// it now opens the Organizations page.
const EXPLORE_LINKS = [
  { title: "What does a funder support?", href: "/insights" },
  { title: "Where do funders overlap?", href: "/insights" },
  { title: "What kinds of data work get funded?", href: "/organizations" },
] as const;

export default function HomePage() {
  const { showGeneralContributions } = useGeneralContributions();

  const [organizations, setOrganizations] = useState<OrganizationWithProjects[] | null>(null);
  const [memberStates, setMemberStates] = useState<Set<string> | null>(null);

  // Keep the module-level general-contributions flag in sync with the context
  useEffect(() => {
    setGeneralContributionsEnabled(showGeneralContributions);
  }, [showGeneralContributions]);

  // Fetch unfiltered dashboard data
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

  // Key figures always count UN entities
  const figures = useMemo(() => {
    if (!organizations || !memberStates) return null;
    const products = new Set<string>();
    organizations.forEach((org) =>
      org.projects.forEach((p) => products.add(`${p.id}-${p.projectName}`)),
    );
    return {
      funders: summarizeAllFunders(organizations, memberStates, true).length,
      organizations: organizations.length,
      products: products.size,
    };
  }, [organizations, memberStates]);

  const keyFigures = [
    {
      key: "funders",
      noun: "funders",
      rest: "provide funding",
      value: figures?.funders,
      href: KEY_FIGURES_LINKS.funders,
    },
    {
      key: "organizations",
      noun: "organizations",
      rest: "receive it",
      value: figures?.organizations,
      href: KEY_FIGURES_LINKS.organizations,
    },
    {
      key: "products",
      noun: "data products",
      rest: "put it to use",
      value: figures?.products,
      href: KEY_FIGURES_LINKS.products,
    },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <PageHeader />

      {/* ── Main content ── */}
      <div className="mx-auto max-w-[82rem] px-4 pt-28 sm:px-6 sm:pt-36 lg:px-8">

        {/* ── 1. Intro ── */}
        <section className="pb-12">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-4xl lg:text-5xl">
            Who supports the data behind crisis response?
          </h1>

          <p className="mt-4 max-w-4xl text-base leading-relaxed text-slate-600 dark:text-slate-400 sm:text-lg">
            The Crisis Data Funding Compass shows which funders support which
            organizations and data products in crisis response. It is compiled
            from public sources and shows who supports whom, not how much.
          </p>

          <SiteSearch organizations={organizations} />

          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Search for a funder, an organization or a data product, or ask a
            simple question like who funds what.
          </p>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Explore
            </span>
            {EXPLORE_LINKS.map(({ title, href }) => (
              <Link
                key={title}
                href={href}
                className="text-sm font-medium hover:underline"
                style={{ color: "var(--brand-primary)" }}
              >
                {title} →
              </Link>
            ))}
          </div>
        </section>

        {/* ── 2. At a glance ── */}
        <section className="pb-12">
          <h2 className="mb-1 text-base font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            At a glance: who funds whom in the crisis data ecosystem?
          </h2>
          <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
            Funders, the organizations they support, and the data products those
            organizations run.
          </p>
          <div className="grid grid-cols-1 divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-700 dark:border-slate-700 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {keyFigures.map(({ key, noun, rest, value, href }) => (
              <Link
                key={key}
                href={href}
                className="group flex items-center justify-between gap-4 px-4 py-5 transition-colors hover:bg-white dark:hover:bg-slate-900 sm:px-6"
              >
                <div className="flex flex-wrap items-baseline gap-x-2">
                  {value === undefined ? (
                    <span
                      aria-hidden="true"
                      className="inline-block h-8 w-16 animate-pulse self-center rounded bg-slate-200 dark:bg-slate-700"
                    />
                  ) : (
                    <span
                      className="text-3xl leading-none font-bold sm:text-4xl"
                      style={{ color: "var(--brand-primary)" }}
                    >
                      {value}
                    </span>
                  )}
                  <span className="text-base text-slate-700 dark:text-slate-300 sm:text-lg">
                    <strong className="font-semibold">{noun}</strong> {rest}
                  </span>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-700 dark:group-hover:text-slate-200" />
              </Link>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            These figures include UN entities and the member states that fund them through core
            contributions. The tables below leave UN entities out by default; turn on &quot;Include
            UN entities&quot; to add them.
          </p>
        </section>
      </div>

      {/* ── 3. Funders ── */}
      <div className="mx-auto max-w-[82rem] px-4 sm:px-6 lg:px-8">
        <h2 className="mb-1 text-base font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Who is funding what?
        </h2>
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          Each row is a funder. Darker cells mean a funder supports more of that type of
          work. Click a funder to see its full profile.
        </p>
        <FundersTable organizations={organizations} limit={10} hideHeading hideShowAllLink />
        <div className="-mt-8 pb-12">
          <Link
            href="/funders"
            className="text-sm font-medium hover:underline"
            style={{ color: "var(--brand-primary)" }}
          >
            See all funders →
          </Link>
        </div>

        <h2 className="mb-1 text-base font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Who is being funded?
        </h2>
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          These are the organizations listed in the Compass, with the
          data products they run. Click an organization to see who supports it.
        </p>
        <OrganizationsDirectory previewLimit={10} />
        <div className="mt-3 pb-12">
          <Link
            href="/organizations"
            className="text-sm font-medium hover:underline"
            style={{ color: "var(--brand-primary)" }}
          >
            See all organizations →
          </Link>
        </div>
      </div>

      {/* ── Footer ── */}
      <SiteFooter />
    </div>
  );
}
