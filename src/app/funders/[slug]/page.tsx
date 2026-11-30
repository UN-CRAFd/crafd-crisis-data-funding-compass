import { Suspense } from "react";
import FunderProfilePage from "@/components/FunderProfilePage";

export default async function FunderPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <Suspense>
      <FunderProfilePage slug={decodeURIComponent(slug)} />
    </Suspense>
  );
}
