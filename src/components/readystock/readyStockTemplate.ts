import { toCSV, downloadCSV, parseCSV, rowsToObjects } from "@/lib/csv";

export const READY_STOCK_TEMPLATE_HEADERS = [
  "Style Name",
  "Category",
  "Size",
  "Qty",
  "Type",
  "Condition",
  "Notes",
];

export function downloadReadyStockTemplate(stockType: "semi_stitched" | "fully_stitched") {
  const exampleType = stockType;
  const rows: string[][] = [
    READY_STOCK_TEMPLATE_HEADERS,
    [
      "# must match a Style Name",
      "# Women, Men, Kids-Girls, or Kids-Boys",
      "# Adult sizes (Women/Men): XS..5XL  |  Kids sizes (Kids-Girls/Kids-Boys): 0-6M..11-12Y",
      "# whole number > 0",
      "# semi_stitched OR fully_stitched",
      "# New OR Returned-Sellable (fully only)",
      "# optional",
    ],
    [
      "Aarna Rust Orange Kurta Set",
      "Women",
      "M",
      "5",
      exampleType,
      stockType === "fully_stitched" ? "New" : "",
      "",
    ],
  ];
  const filename =
    stockType === "semi_stitched"
      ? "Workchart_ReadyStock_SemiStitched_Template.csv"
      : "Workchart_ReadyStock_FullyStitched_Template.csv";
  downloadCSV(filename, toCSV(rows));
}

export function parseReadyStockCsv(text: string): Record<string, string>[] {
  const rows = parseCSV(text);
  // Drop hint rows that begin with "#" in the first cell.
  const objs = rowsToObjects(rows);
  return objs.filter((o) => {
    const first = (o["Style Name"] ?? "").trim();
    return first.length > 0 && !first.startsWith("#");
  });
}
