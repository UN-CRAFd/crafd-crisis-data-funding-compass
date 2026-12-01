import { redirect } from "next/navigation";

export default async function Explore({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const org = Array.isArray(params.org) ? params.org[0] : params.org;
  redirect(org ? `/organizations/${encodeURIComponent(org)}` : "/organizations");
}
