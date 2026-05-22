import { toCSV, downloadCSV } from "@/lib/csv";
export { ADULT_SIZES, KIDS_SIZES } from "@/lib/sizes";

export function downloadBasicTemplate() {
  const rows: string[][] = [
    ["Style Code", "Style Name", "Category", "Sub-Category", "Sub Products", "Tailor Price Per Piece", "Active"],
    [
      "# blank for auto",
      "# required",
      "# Women, Men, Kids-Girls, or Kids-Boys",
      "# optional — must match a Sub-Category name (case-insensitive). Inherits QC checklist & tailor price.",
      "# comma-separated: Dupatta, Pant, Blouse",
      "# number e.g. 250.00 (overridden if Sub-Category set)",
      "# TRUE or FALSE",
    ],
    ["", "Aarna Rust Orange Kurta Set", "Women", "Embroidery Style", "Dupatta, Pant", "", "TRUE"],
    ["EK002", "Prisha Olive Green Kids Pattu Pavadai", "Kids-Girls", "Simple Wear", "", "", "TRUE"],
    ["EK003", "Geetanjali Magenta Mini", "Kids-Girls", "Chettinad Cotton", "", "", "TRUE"],
    ["ES-101", "Mira Pavada Sattai", "Kids-Girls", "", "", "180.00", "TRUE"],
  ];
  downloadCSV("Workchart_StyleMaster_BasicInfo.csv", toCSV(rows));
}

export function downloadBomTemplate() {
  const rows: string[][] = [
    ["Style Name", "Fabric Name", "Size", "Qty Per Piece (metres)"],
    [
      "# must match a Style Name",
      "# free text",
      "# Adult sizes (Women/Men): XS..5XL  |  Kids sizes: 0-6M..11-12Y",
      "# decimal e.g. 2.50",
    ],
    ["Aarna Rust Orange Kurta Set", "Rust Orange Plain Mull", "M", "2.50"],
    ["Aarna Rust Orange Kurta Set", "Cotton Lining", "M", "1.20"],
    ["Mira Pavada Sattai", "Pink Cotton Floral", "3-4Y", "1.80"],
  ];
  downloadCSV("Workchart_StyleMaster_BOM.csv", toCSV(rows));
}
