export const runtime = "nodejs";

import {
  buildCommentsCsv,
  buildCommentsJson,
  buildCommentsWorkbook,
} from "@/lib/comment-export";
import {
  DEFAULT_COMMENT_EXPORT_COLUMNS,
  isCommentExportColumnKey,
  isCommentExportFormat,
  type CommentExportColumnKey,
  type CommentExportFormat,
} from "@/lib/comment-export-columns";
import type { CommentExportRow } from "@/lib/types";

function isCommentExportRow(value: unknown): value is CommentExportRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.index === "number" &&
    typeof row.authorName === "string" &&
    typeof row.text === "string" &&
    typeof row.commentUrl === "string" &&
    typeof row.postUrl === "string" &&
    typeof row.isReply === "boolean"
  );
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      rows?: unknown;
      columns?: unknown;
      format?: unknown;
      postUrl?: unknown;
    } | null;

    const rows = body?.rows;
    if (!Array.isArray(rows) || !rows.every(isCommentExportRow)) {
      return Response.json(
        { error: "Invalid export payload: expected an array of comment rows." },
        { status: 400 }
      );
    }

    if (rows.length === 0) {
      return Response.json(
        { error: "There are no comments to export." },
        { status: 400 }
      );
    }

    let columns: CommentExportColumnKey[] = DEFAULT_COMMENT_EXPORT_COLUMNS;
    if (body?.columns !== undefined) {
      if (
        !Array.isArray(body.columns) ||
        !body.columns.every(isCommentExportColumnKey)
      ) {
        return Response.json(
          { error: "Invalid export payload: unknown column selection." },
          { status: 400 }
        );
      }
      if (body.columns.length === 0) {
        return Response.json(
          { error: "Select at least one column to export." },
          { status: 400 }
        );
      }
      columns = body.columns;
    }

    const format: CommentExportFormat = isCommentExportFormat(body?.format)
      ? body.format
      : "csv";

    const postUrl = typeof body?.postUrl === "string" ? body.postUrl : "";
    const stamp = new Date().toISOString().slice(0, 10);
    const baseName = `fb-comments-${stamp}`;

    if (format === "json") {
      const buffer = buildCommentsJson(rows, columns);
      return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseName}.json"`,
          "Content-Length": String(buffer.byteLength),
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "xlsx") {
      const buffer = await buildCommentsWorkbook(rows, columns, postUrl);
      return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
          "Content-Length": String(buffer.byteLength),
          "Cache-Control": "no-store",
        },
      });
    }

    // csv
    const buffer = buildCommentsCsv(rows, columns);
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.csv"`,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to build the export";
    return Response.json({ error: message }, { status: 500 });
  }
}
