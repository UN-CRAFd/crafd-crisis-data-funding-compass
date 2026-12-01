import { Suspense } from "react";
import { Compass } from "lucide-react";
import OrganizationProfilePage from "@/components/OrganizationProfilePage";

export default async function OrganizationProfile({
  params,
}: {
  params: Promise<{ orgKey: string }>;
}) {
  const { orgKey } = await params;
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
          <Compass className="mr-3 h-10 w-10 animate-spin text-[var(--brand-primary)]" />
        </div>
      }
    >
      <OrganizationProfilePage orgKey={decodeURIComponent(orgKey)} />
    </Suspense>
  );
}
