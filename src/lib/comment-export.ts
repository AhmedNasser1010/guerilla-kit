import ExcelJS from "exceljs";
import type { CommentExportRow } from "./types";
import {
  COMMENT_EXPORT_COLUMNS,
  type CommentExportColumnKey,
  type CommentExportColumnMeta,
} from "./comment-export-columns";

const COLORS = {
  titleBg: "FF1E293B",
  headerBg: "FF0F766E",
  headerFg: "FFFFFFFF",
  border: "FFCBD5E1",
  band: "FFF8FAFC",
  white: "FFFFFFFF",
  slateText: "FF334155",
  mutedText: "FF94A3B8",
  yesBg: "FFDCFCE7",
  yesFg: "FF166534",
  noFg: "FFCBD5E1",
  linkFg: "FF2563EB",
} as const;

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: COLORS.border } },
  left: { style: "thin", color: { argb: COLORS.border } },
  bottom: { style: "thin", color: { argb: COLORS.border } },
  right: { style: "thin", color: { argb: COLORS.border } },
};

function fill(argb: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function resolveColumns(
  columnKeys: CommentExportColumnKey[]
): CommentExportColumnMeta[] {
  const selected = new Set(columnKeys);
  const columns = COMMENT_EXPORT_COLUMNS.filter((c) => selected.has(c.key));
  return columns.length > 0 ? columns : COMMENT_EXPORT_COLUMNS;
}

function cellValue(
  key: CommentExportColumnKey,
  row: CommentExportRow
): string | number | boolean {
  switch (key) {
    case "index":
      return row.index;
    case "authorName":
      return row.authorName;
    case "authorProfileUrl":
      return row.authorProfileUrl;
    case "text":
      return row.text;
    case "publishedAt":
      return row.publishedAt;
    case "likes":
      return row.likes;
    case "replyCount":
      return row.replyCount;
    case "isReply":
      return row.isReply ? "Yes" : "No";
    case "parentAuthor":
      return row.parentAuthor;
    case "commentUrl":
      return row.commentUrl;
    case "mediaUrl":
      return row.mediaUrl;
    case "postUrl":
      return row.postUrl;
  }
}

function csvEscape(value: string | number | boolean): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCommentsCsv(
  rows: CommentExportRow[],
  columnKeys: CommentExportColumnKey[]
): Buffer {
  const columns = resolveColumns(columnKeys);
  const header = columns.map((c) => csvEscape(c.label)).join(",");
  const lines = rows.map((row) =>
    columns.map((c) => csvEscape(cellValue(c.key, row))).join(",")
  );
  // UTF-8 BOM so Excel opens Arabic text correctly.
  const bom = "\uFEFF";
  return Buffer.from(bom + [header, ...lines].join("\r\n"), "utf-8");
}

export function buildCommentsJson(
  rows: CommentExportRow[],
  columnKeys: CommentExportColumnKey[]
): Buffer {
  const columns = resolveColumns(columnKeys);
  const data = rows.map((row) => {
    const out: Record<string, string | number | boolean> = {};
    for (const col of columns) {
      out[col.key] = cellValue(col.key, row);
    }
    return out;
  });
  return Buffer.from(JSON.stringify(data, null, 2), "utf-8");
}

function applyBaseStyle(cell: ExcelJS.Cell, banded: boolean) {
  if (banded) cell.fill = fill(COLORS.band);
  cell.border = thinBorder;
  cell.font = { color: { argb: COLORS.slateText } };
  cell.alignment = { vertical: "top", wrapText: true };
}

export async function buildCommentsWorkbook(
  rows: CommentExportRow[],
  columnKeys: CommentExportColumnKey[],
  postUrl: string
): Promise<Buffer> {
  const columns = resolveColumns(columnKeys);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "GuerillaKit";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Comments", {
    views: [{ state: "frozen", ySplit: 2 }],
  });

  sheet.columns = columns.map((c) => ({ width: c.width }));

  const lastCol = columns.length;
  const headerRowNumber = 2;

  // Title row
  const titleRow = sheet.getRow(1);
  titleRow.height = 26;
  sheet.mergeCells(1, 1, 1, lastCol);
  const titleCell = titleRow.getCell(1);
  const label = postUrl ? ` — ${postUrl}` : "";
  titleCell.value = `GuerillaKit — Post comments export (${new Date().toLocaleString()})${label}`;
  titleCell.font = { bold: true, size: 12, color: { argb: COLORS.headerFg } };
  titleCell.alignment = { vertical: "middle", horizontal: "left" };
  for (let c = 1; c <= lastCol; c++) {
    const cell = titleRow.getCell(c);
    cell.fill = fill(COLORS.titleBg);
    cell.border = thinBorder;
  }

  // Header row
  const headerRow = sheet.getRow(headerRowNumber);
  headerRow.height = 20;
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.label;
    cell.font = { bold: true, color: { argb: COLORS.headerFg } };
    cell.fill = fill(COLORS.headerBg);
    cell.border = thinBorder;
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  rows.forEach((row, rowIndex) => {
    const dataRow = sheet.getRow(headerRowNumber + 1 + rowIndex);
    const banded = rowIndex % 2 === 1;
    columns.forEach((col, i) => {
      const cell = dataRow.getCell(i + 1);
      applyBaseStyle(cell, banded);
      const key = col.key;

      if (key === "index") {
        cell.value = row.index;
        cell.alignment = { vertical: "top", horizontal: "center", wrapText: true };
        return;
      }

      if (key === "isReply") {
        cell.value = row.isReply ? "Yes" : "No";
        cell.alignment = { vertical: "top", horizontal: "center", wrapText: true };
        if (row.isReply) {
          cell.fill = fill(COLORS.yesBg);
          cell.font = { color: { argb: COLORS.yesFg }, bold: true };
        } else {
          cell.font = { color: { argb: COLORS.noFg } };
        }
        return;
      }

      const urlKeys: CommentExportColumnKey[] = [
        "authorProfileUrl",
        "commentUrl",
        "mediaUrl",
        "postUrl",
      ];
      const raw = cellValue(key, row);
      if (urlKeys.includes(key) && typeof raw === "string" && raw) {
        cell.value = { text: raw, hyperlink: raw };
        cell.font = { color: { argb: COLORS.linkFg }, underline: true };
        return;
      }

      cell.value = raw as string | number;
      if (raw === "" || raw === "N/A") {
        cell.font = { color: { argb: COLORS.mutedText } };
      }
    });
  });

  sheet.autoFilter = {
    from: { row: headerRowNumber, column: 1 },
    to: { row: headerRowNumber, column: lastCol },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
