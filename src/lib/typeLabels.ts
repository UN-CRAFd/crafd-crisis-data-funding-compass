import labels from "@/config/labels.json";

const typeKeys = Object.keys(labels.investmentTypes) as Array<
  keyof typeof labels.investmentTypes
>;

/** Short name of a product type for tight spaces; falls back to the full name. */
export function getShortTypeName(fullName: string): string {
  const key = typeKeys.find((k) => labels.investmentTypes[k] === fullName);
  return key ? labels.investmentTypesShort[key] : fullName;
}
