// Types of non-country funders, keyed by the name exactly as it appears in the data.
// Country funders that are UN member states get the type "Government".

const NON_COUNTRY_FUNDER_TYPES: Record<string, string> = {
  "European Union": "Intergovernmental",
  "African Union": "Intergovernmental",
  "United Nations": "Multilateral",
  "International Organizations": "Multilateral",
  "International Financial Institutions (IFIs)": "Multilateral",
  Foundations: "Foundations",
  "CRAF'd": "Pooled fund",
  "Non-Governmental Organizations": "NGOs",
  "International Red Cross and Red Crescent Movement": "Red Cross",
  "Private Firms": "Private sector",
  "Research / Think Tank": "Research",
};

// The data spells CRAF'd with a curly apostrophe; match both forms.
const normalizeName = (name: string): string => name.replace(/[‘’]/g, "'");

const TYPE_BY_NORMALIZED_NAME = new Map(
  Object.entries(NON_COUNTRY_FUNDER_TYPES).map(([name, type]) => [
    normalizeName(name),
    type,
  ]),
);

export const FUNDER_TYPES = [
  "Government",
  "Intergovernmental",
  "Multilateral",
  "Pooled fund",
  "Foundations",
  "NGOs",
  "Red Cross",
  "Private sector",
  "Research",
] as const;

export function getFunderType(
  name: string,
  memberStates: ReadonlySet<string>,
): string | null {
  if (memberStates.has(name)) return "Government";
  return TYPE_BY_NORMALIZED_NAME.get(normalizeName(name)) ?? null;
}
