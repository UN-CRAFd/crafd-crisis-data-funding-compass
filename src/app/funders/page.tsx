"use client";

import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import SiteFooter from "@/components/SiteFooter";
import FundersTable from "@/components/FundersTable";
import { useGeneralContributions } from "@/contexts/GeneralContributionsContext";
import { processDashboardData, setGeneralContributionsEnabled } from "@/lib/data";
import type { OrganizationWithProjects } from "@/types/airtable";

export default function FundersPage() {
  const { showGeneralContributions } = useGeneralContributions();
  const [organizations, setOrganizations] = useState<OrganizationWithProjects[] | null>(null);

  // Same data loading as the Home page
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

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <PageHeader />

      <div className="mx-auto max-w-[82rem] px-4 pt-28 sm:px-6 sm:pt-36 lg:px-8">
        <section className="pb-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl lg:text-4xl">
            The funders behind crisis data
          </h1>
          <p className="mt-4 max-w-4xl text-base leading-relaxed text-slate-600 dark:text-slate-400 sm:text-lg">
            Who pays for crisis data, and the organizations each funder supports.
          </p>
        </section>

        <FundersTable organizations={organizations} showTypeFilter maxHeight="calc(100vh - 200px)" />
      </div>

      <SiteFooter />
    </div>
  );
}
