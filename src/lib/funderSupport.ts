import labels from "@/config/labels.json";
import type { OrganizationWithProjects, ProjectData } from "@/types/airtable";

/**
 * Shared rule for "which organizations and products does a funder support".
 * Pure functions, no fetching: callers pass the organizations and the member states.
 *
 * A funder supports an organization if ANY of these is true:
 *  1. The funder is listed on the organization (org.donorCountries).
 *  2. The funder is listed on any of the organization's products (project.donorCountries).
 *  3. The funder is a member state AND org.fields["Funding Type"] === "Core"
 *     (mirrors injectMemberStateDonors on the server).
 *
 * Products counted: distinct `${id}-${projectName}`.
 *  - Support via rule 1 or 3: all of the organization's products.
 *  - Support via rule 2 only: just the products that list the funder.
 */

export interface FunderSupportSummary {
  organizations: number;
  products: number;
  /** Distinct counted products per product type (full type name); a product with several types counts in each. */
  productsByType: Record<string, number>;
}

const TYPE_NAMES: string[] = Object.values(labels.investmentTypes);

/** Same two-way substring match the server and Insights use for product types. */
export function productHasType(p: ProjectData, typeName: string): boolean {
  const tn = typeName.toLowerCase();
  return (p.investmentTypes ?? []).some((t) => {
    const tl = t.toLowerCase().trim();
    return tl !== "" && (tl.includes(tn) || tn.includes(tl));
  });
}

function countByType(products: Iterable<ProjectData>): Record<string, number> {
  const counts: Record<string, number> = Object.fromEntries(
    TYPE_NAMES.map((t) => [t, 0]),
  );
  for (const p of products) {
    TYPE_NAMES.forEach((t) => {
      if (productHasType(p, t)) counts[t]++;
    });
  }
  return counts;
}

export const isUnEntity = (org: OrganizationWithProjects): boolean =>
  org.type === "United Nations";

const productKey = (p: ProjectData): string => `${p.id}-${p.projectName}`;

/** Products of `org` that count for `funder`, or null if the funder does not support `org`. */
export function getSupportedProducts(
  org: OrganizationWithProjects,
  funder: string,
  memberStates: ReadonlySet<string>,
): ProjectData[] | null {
  if (org.donorCountries?.includes(funder)) return org.projects;
  if (memberStates.has(funder) && org.fields?.["Funding Type"] === "Core") {
    return org.projects;
  }
  const own = org.projects.filter((p) => p.donorCountries?.includes(funder));
  return own.length > 0 ? own : null;
}

export function summarizeFunderSupport(
  organizations: OrganizationWithProjects[],
  funder: string,
  memberStates: ReadonlySet<string>,
  includeUN: boolean,
): FunderSupportSummary {
  const products = new Map<string, ProjectData>();
  let orgCount = 0;
  organizations.forEach((org) => {
    if (!includeUN && isUnEntity(org)) return;
    const supported = getSupportedProducts(org, funder, memberStates);
    if (!supported) return;
    orgCount++;
    supported.forEach((p) => products.set(productKey(p), p));
  });
  return {
    organizations: orgCount,
    products: products.size,
    productsByType: countByType(products.values()),
  };
}

/** One summary per funder named on an organization or product; funders with 0 organizations are dropped. */
export function summarizeAllFunders(
  organizations: OrganizationWithProjects[],
  memberStates: ReadonlySet<string>,
  includeUN: boolean,
): Array<FunderSupportSummary & { funder: string }> {
  const funders = new Set<string>();
  organizations.forEach((org) => {
    if (!includeUN && isUnEntity(org)) return;
    (org.donorCountries ?? []).forEach((f) => funders.add(f));
    org.projects.forEach((p) =>
      (p.donorCountries ?? []).forEach((f) => funders.add(f)),
    );
  });
  return Array.from(funders)
    .map((funder) => ({
      funder,
      ...summarizeFunderSupport(organizations, funder, memberStates, includeUN),
    }))
    .filter((r) => r.organizations > 0);
}

// ---------------------------------------------------------------------------
// Per-funder organization list (funder profile page)
// ---------------------------------------------------------------------------

export interface SupportedOrganization {
  id: string;
  /** Organization key used in URLs (/organizations/{key}). */
  key: string;
  name: string;
  type: string;
  /** Products counted for this funder at this organization (same rule as the headline counts). */
  products: ProjectData[];
  /** "named": funder is on the org or any of its products (rules 1-2). "core": counts only through rule 3. */
  basis: "named" | "core";
  /** All funders named on the org or its products (rules 1-2 only, never the Core rule). */
  namedFunders: string[];
}

function namedFundersOf(org: OrganizationWithProjects): string[] {
  const set = new Set<string>(org.donorCountries ?? []);
  org.projects.forEach((p) =>
    (p.donorCountries ?? []).forEach((f) => set.add(f)),
  );
  return Array.from(set);
}

/** Organizations a funder supports under the shared rule (UN entities dropped when includeUN is false). */
export function getSupportedOrganizations(
  organizations: OrganizationWithProjects[],
  funder: string,
  memberStates: ReadonlySet<string>,
  includeUN: boolean,
): SupportedOrganization[] {
  const result: SupportedOrganization[] = [];
  organizations.forEach((org) => {
    if (!includeUN && isUnEntity(org)) return;
    const products = getSupportedProducts(org, funder, memberStates);
    if (!products) return;
    const namedFunders = namedFundersOf(org);
    result.push({
      id: org.id,
      key:
        (typeof org.fields?.["org_key"] === "string" && org.fields["org_key"]) ||
        (typeof org.orgKey === "string" && org.orgKey) ||
        "",
      name: org.organizationName,
      type: org.type,
      products,
      basis: namedFunders.includes(funder) ? "named" : "core",
      namedFunders,
    });
  });
  return result;
}

/** Average number of named funders per supported organization (null when there are none). */
export function avgFundersPerOrg(orgs: SupportedOrganization[]): number | null {
  if (orgs.length === 0) return null;
  return orgs.reduce((sum, o) => sum + o.namedFunders.length, 0) / orgs.length;
}

/** Organizations where this funder is the only named funder. */
export function onlyFunderOrgs(
  orgs: SupportedOrganization[],
  funder: string,
): SupportedOrganization[] {
  return orgs.filter(
    (o) => o.namedFunders.length === 1 && o.namedFunders[0] === funder,
  );
}

/** Other funders named on the supported organizations, with the number of organizations shared, most shared first. */
export function coFunders(
  orgs: SupportedOrganization[],
  funder: string,
): Array<{ funder: string; shared: number }> {
  const counts = new Map<string, number>();
  orgs.forEach((o) =>
    o.namedFunders.forEach((f) => {
      if (f !== funder) counts.set(f, (counts.get(f) ?? 0) + 1);
    }),
  );
  return Array.from(counts, ([f, shared]) => ({ funder: f, shared })).sort(
    (a, b) => b.shared - a.shared || a.funder.localeCompare(b.funder),
  );
}

// ---------------------------------------------------------------------------
// Organization helpers (organizations directory)
// ---------------------------------------------------------------------------

/** Funders named on the organization or any of its products (rules 1-2 only, never the Core rule). */
export function namedFundersForOrg(org: OrganizationWithProjects): string[] {
  return namedFundersOf(org);
}

/** True when the organization is funded through core member-state contributions. */
export function isCoreFunded(org: OrganizationWithProjects): boolean {
  return org.fields?.["Funding Type"] === "Core";
}
