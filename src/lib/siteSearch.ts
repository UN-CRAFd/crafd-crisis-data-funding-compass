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
  /** Short type names ("Platforms") that also count as type mentions in questions */
  typeAliases: Array<{ name: string; alias: string }>;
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
  typeShortNames: Record<string, string> = {},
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
    typeAliases: typeNames
      .map((name) => ({ name, alias: typeShortNames[name] ?? "" }))
      .filter((t) => t.alias && t.alias !== t.name),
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

// ---------------------------------------------------------------------------
// Question understanding: simple rules on top of the search, no AI
// ---------------------------------------------------------------------------

export type BestMatchTarget =
  | { kind: "compare"; funders: string[] }
  | { kind: "funder"; name: string }
  | { kind: "organization"; orgKey: string; name: string }
  | { kind: "type"; name: string }
  | { kind: "theme"; name: string };

export interface BestMatch {
  label: string;
  target: BestMatchTarget;
}

// Alias phrase (normalized) -> funder name as it appears in the data
const FUNDER_ALIASES: Record<string, string> = {
  us: "USA",
  usa: "USA",
  "united states": "USA",
  america: "USA",
  american: "USA",
  uk: "United Kingdom",
  britain: "United Kingdom",
  "great britain": "United Kingdom",
  british: "United Kingdom",
  eu: "European Union",
  european: "European Union",
  un: "United Nations",
  korea: "South Korea",
  czechia: "Czech Republic",
  "russian federation": "Russia",
  german: "Germany",
  french: "France",
  dutch: "Netherlands",
  swiss: "Switzerland",
  swedish: "Sweden",
  norwegian: "Norway",
  japanese: "Japan",
  canadian: "Canada",
};

const COMPARE_WORDS = new Set(["vs", "versus", "compare", "and", "or"]);

// Question filler: never counts as a name, even when an organization is called "WHO"
const FILLER_WORDS = new Set([
  "what",
  "does",
  "do",
  "who",
  "which",
  "the",
  "fund",
  "funds",
  "funding",
  "support",
  "supports",
  "data",
]);

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/u\.s\.a?\.?/g, "usa")
    .replace(/u\.k\.?/g, "uk")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type EntityKind = "funder" | "organization" | "type" | "theme";

interface Candidate {
  kind: EntityKind;
  phrase: string;
  payload: string; // funder name | org key | type name | theme name
  label: string;
}

/**
 * Recognises funders, organizations, types and themes inside a question and returns at most one
 * "best match" action. Returns null when nothing clear can be said (the grouped results still show).
 */
export function interpretQuery(index: SearchIndex, text: string): BestMatch | null {
  const t = ` ${normalize(text)} `;
  if (t.trim().length < 2) return null;

  const candidates: Candidate[] = [];
  const funderByNorm = new Map(index.funders.map((f) => [normalize(f.name), f.name]));
  funderByNorm.forEach((name, phrase) => {
    if (phrase) candidates.push({ kind: "funder", phrase, payload: name, label: name });
  });
  Object.entries(FUNDER_ALIASES).forEach(([phrase, canonical]) => {
    const name = funderByNorm.get(normalize(canonical));
    if (name) candidates.push({ kind: "funder", phrase, payload: name, label: name });
  });
  index.organizations.forEach((o) => {
    const phrases = new Set<string>();
    phrases.add(normalize(o.name));
    const short = normalize(o.shortName);
    if (short.length >= 3) phrases.add(short);
    const beforeColon = normalize(o.name.split(":")[0]);
    if (beforeColon.length >= 3) phrases.add(beforeColon);
    phrases.forEach((phrase) => {
      if (phrase) candidates.push({ kind: "organization", phrase, payload: o.key, label: o.name });
    });
  });
  index.typeNames.forEach((name) =>
    candidates.push({ kind: "type", phrase: normalize(name), payload: name, label: name }),
  );
  index.typeAliases.forEach(({ name, alias }) => {
    // "data" is a filler word in questions, so it never counts as a type mention
    if (normalize(alias) !== "data") {
      candidates.push({ kind: "type", phrase: normalize(alias), payload: name, label: name });
    }
  });
  index.themes.forEach((name) =>
    candidates.push({ kind: "theme", phrase: normalize(name), payload: name, label: name }),
  );

  // Find every whole-word occurrence, then keep non-overlapping spans, longest phrases first
  interface Span {
    start: number;
    end: number;
    kind: EntityKind;
    phrase: string;
    entities: Candidate[];
  }
  const found = new Map<string, Span>();
  for (const c of candidates) {
    if (!c.phrase || FILLER_WORDS.has(c.phrase)) continue;
    let from = 0;
    for (;;) {
      const at = t.indexOf(` ${c.phrase} `, from);
      if (at === -1) break;
      const start = at + 1;
      const key = `${c.kind}|${start}|${c.phrase}`;
      const span = found.get(key);
      if (span) {
        if (!span.entities.some((e) => e.payload === c.payload)) span.entities.push(c);
      } else {
        found.set(key, {
          start,
          end: start + c.phrase.length,
          kind: c.kind,
          phrase: c.phrase,
          entities: [c],
        });
      }
      from = at + 1;
    }
  }
  const kindOrder: EntityKind[] = ["funder", "organization", "type", "theme"];
  const sorted = Array.from(found.values()).sort(
    (a, b) =>
      b.phrase.length - a.phrase.length ||
      kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
      a.start - b.start,
  );
  const chosen: Span[] = [];
  for (const sp of sorted) {
    if (!chosen.some((c) => sp.start < c.end && c.start < sp.end)) chosen.push(sp);
  }
  chosen.sort((a, b) => a.start - b.start);

  // Words outside the recognised names (to spot "vs", "compare", "who funds", ...)
  let leftover = t;
  [...chosen].reverse().forEach((sp) => {
    leftover = leftover.slice(0, sp.start) + " ".repeat(sp.end - sp.start) + leftover.slice(sp.end);
  });
  const leftoverWords = leftover.split(/\s+/).filter(Boolean);
  const wantsCompare = leftoverWords.some((w) => COMPARE_WORDS.has(w));
  const asksWho = /(^| )who (is )?(funds|fund|funding|supports|support|backs|finances)( |$)/.test(t);

  const funders = Array.from(
    new Set(chosen.filter((c) => c.kind === "funder").flatMap((c) => c.entities.map((e) => e.payload))),
  );
  // An organization name shared by several organizations is ambiguous, so it is not an exact match
  const orgSpans = chosen.filter((c) => c.kind === "organization");
  const exactOrgs = orgSpans.filter((c) => c.entities.length === 1).map((c) => c.entities[0]);
  const uniqueOrgs = Array.from(new Map(exactOrgs.map((o) => [o.payload, o])).values());
  const typeOrTheme = chosen.find((c) => c.kind === "type" || c.kind === "theme");

  if (funders.length >= 2 && wantsCompare) {
    const picked = funders.slice(0, 4);
    return {
      label: `Compare ${picked.slice(0, -1).join(", ")} and ${picked[picked.length - 1]}`,
      target: { kind: "compare", funders: picked },
    };
  }
  if (asksWho && uniqueOrgs.length === 1 && orgSpans.length === 1) {
    const o = uniqueOrgs[0];
    return {
      label: `See who funds ${o.label}`,
      target: { kind: "organization", orgKey: o.payload, name: o.label },
    };
  }
  if (asksWho && typeOrTheme) {
    const e = typeOrTheme.entities[0];
    return {
      label: `Organizations working on ${e.label}`,
      target: { kind: typeOrTheme.kind === "type" ? "type" : "theme", name: e.payload },
    };
  }
  if (funders.length === 1) {
    return {
      label: `See what ${funders[0]} funds`,
      target: { kind: "funder", name: funders[0] },
    };
  }
  if (uniqueOrgs.length === 1 && orgSpans.length === 1) {
    const o = uniqueOrgs[0];
    return {
      label: `Open ${o.label}`,
      target: { kind: "organization", orgKey: o.payload, name: o.label },
    };
  }
  return null;
}
