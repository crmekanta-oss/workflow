// Single source of truth for adult + kids size lists.
// Apply this everywhere sizes appear — Ready Stock, Orders, Production Board,
// Style Master, QC, all dropdowns.

export const ADULT_SIZES: string[] = [
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "3XL",
  "4XL",
  "5XL",
];

export const KIDS_SIZES: string[] = [
  "0-6M",
  "6-12M",
  "1-2Y",
  "2-3Y",
  "3-4Y",
  "4-5Y",
  "5-6Y",
  "6-7Y",
  "7-8Y",
  "8-9Y",
  "9-10Y",
  "10-11Y",
  "11-12Y",
];

export type Category = "women" | "men" | "kids-girls" | "kids-boys";

export const CATEGORY_OPTIONS: { value: Category; label: string }[] = [
  { value: "women", label: "Women" },
  { value: "men", label: "Men" },
  { value: "kids-girls", label: "Kids-Girls" },
  { value: "kids-boys", label: "Kids-Boys" },
];

export function isKidsCategory(category: string | null | undefined): boolean {
  return (category ?? "").toLowerCase().startsWith("kids");
}

export function sizesForCategory(category: string | null | undefined): readonly string[] {
  return isKidsCategory(category) ? KIDS_SIZES : ADULT_SIZES;
}

/** Case-insensitive validator for a size against a category list. */
export function isValidSizeFor(category: Category, size: string): boolean {
  const list = isKidsCategory(category) ? KIDS_SIZES : ADULT_SIZES;
  const norm = size.trim().toUpperCase();
  return list.some((s) => s.toUpperCase() === norm);
}

/** Returns the canonical (cased) size string if it matches, else null. */
export function canonicalizeSize(category: Category, size: string): string | null {
  const list = isKidsCategory(category) ? KIDS_SIZES : ADULT_SIZES;
  const norm = size.trim().toUpperCase();
  return list.find((s) => s.toUpperCase() === norm) ?? null;
}
