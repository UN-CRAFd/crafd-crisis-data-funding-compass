import type { OrganizationWithProjects } from "@/types/airtable";

export interface SearchFunder {
  name: string;
  type: string | null;
}

export interface SearchIndex {
  funders: SearchFunder[];
  organizations: Array<{
    key: string;
    name: string;
    shortName: string;
    type: string;
  }>;
  products: Array<{ name: string; orgKey: string; orgName: string }>;
  typeNames: string[];
  themes: string[];
}

export type SearchResult =
  | { kind: "funder"; name: string; type: string | null }
  | { kind: "organization"; name: string; shortName: string; orgKey: string; type: string }
  | { kind: "product"; name: string; orgKey: string; orgName: string }
  | { kind: "type"; name: string }
  | { kind: "theme"; name: string };

export interface SearchGroup {
  heading: string;
  results: SearchResult[];
}

const orgKeyOf = (org: OrganizationWithProjects): string =>
  (typeof org.fields?.["org_key"] === "string" && org.fields["org_key"]) ||
  (typeof org.orgKey === "string" && org.orgKey) ||
  "";

export function buildSearchIndex(
  organizations: OrganizationWithProjects[],
  funders: SearchFunder[],
  typeNames: string[],
): SearchIndex {
  const products = new Map<string, { name: string; orgKey: string; orgName: string }>();
  const themes = new Set<string>();
  organizations.forEach((org) =>
    org.projects.forEach((p) => {
      const k = `${p.id}-${p.projectName}`;
      if (!products.has(k)) {
        products.set(k, { name: p.projectName, orgKey: orgKeyOf(org), orgName: org.organizationName });
      }
      (p.investmentThemes ?? []).forEach((t) => t && themes.add(t));
    }),
  );
  return {
    funders,
    organizations: organizations.map((o) => ({
      key: orgKeyOf(o),
      name: o.organizationName,
      shortName: o.orgShortName ?? "",
      type: o.type,
    })),
    products: Array.from(products.values()),
    typeNames,
    themes: Array.from(themes),
  };
}

// Case-insensitive substring match; names that start with the query come first
function pick<T>(items: T[], nameOf: (item: T) => string[], q: string, limit: number): T[] {
  const matches: Array<{ item: T; prefix: boolean; label: string }> = [];
  for (const item of items) {
    const names = nameOf(item).map((n) => n.toLowerCase());
    if (names.some((n) => n.includes(q))) {
      matches.push({
        item,
        prefix: names.some((n) => n.startsWith(q)),
        label: names[0],
      });
    }
  }
  matches.sort((a, b) => Number(b.prefix) - Number(a.prefix) || a.label.localeCompare(b.label));
  return matches.slice(0, limit).map((m) => m.item);
}

/** Up to `perGroup` results per group; empty groups are left out. */
export function searchIndex(index: SearchIndex, query: string, perGroup = 4): SearchGroup[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const groups: SearchGroup[] = [];

  const funders = pick(index.funders, (f) => [f.name], q, perGroup);
  if (funders.length > 0) {
    groups.push({
      heading: "Funders",
      results: funders.map((f) => ({ kind: "funder", name: f.name, type: f.type })),
    });
  }

  const orgs = pick(index.organizations, (o) => [o.name, o.shortName].filter(Boolean), q, perGroup);
  if (orgs.length > 0) {
    groups.push({
      heading: "Organizations",
      results: orgs.map((o) => ({
        kind: "organization",
        name: o.name,
        shortName: o.shortName,
        orgKey: o.key,
        type: o.type,
      })),
    });
  }

  const products = pick(index.products, (p) => [p.name], q, perGroup);
  if (products.length > 0) {
    groups.push({
      heading: "Products",
      results: products.map((p) => ({
        kind: "product",
        name: p.name,
        orgKey: p.orgKey,
        orgName: p.orgName,
      })),
    });
  }

  const types = pick(index.typeNames, (t) => [t], q, perGroup);
  const themes = pick(index.themes, (t) => [t], q, perGroup);
  const typeThemeResults: SearchResult[] = [
    ...types.map((name): SearchResult => ({ kind: "type", name })),
    ...themes.map((name): SearchResult => ({ kind: "theme", name })),
  ].slice(0, perGroup);
  if (typeThemeResults.length > 0) {
    groups.push({ heading: "Types and themes", results: typeThemeResults });
  }

  return groups;
}
