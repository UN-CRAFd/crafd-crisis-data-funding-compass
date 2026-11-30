"use client";

import { useEffect, useState } from "react";
import labels from "@/config/labels.json";

export default function SiteFooter() {
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/last-updated")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setLastUpdated(d?.lastUpdated ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <footer className="border-t border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="mx-auto flex max-w-[82rem] flex-col gap-2 px-4 py-5 text-xs text-slate-500 dark:text-slate-500 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p>
            Compiled from public sources. Shows who supports whom. Amounts
            appear only where a source reports them.
          </p>
          {lastUpdated && <p className="shrink-0">Last updated {lastUpdated}</p>}
        </div>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
          <p>
            {labels.footer.dataGatheredBy}{" "}
            <a
              href="https://crafd.io"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium hover:underline"
              style={{ color: "var(--brand-primary)" }}
            >
              {labels.footer.organization}
            </a>
          </p>
          <p>
            {labels.footer.copyright.replace(
              "{year}",
              new Date().getFullYear().toString(),
            )}
          </p>
        </div>
      </div>
    </footer>
  );
}
