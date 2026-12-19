export type CommentExportColumnKey =
  | "index"
  | "authorName"
  | "authorProfileUrl"
  | "text"
  | "publishedAt"
  | "likes"
  | "replyCount"
  | "isReply"
  | "parentAuthor"
  | "commentUrl"
  | "mediaUrl"
  | "postUrl";

export interface CommentExportColumnMeta {
  key: CommentExportColumnKey;
  label: string;
  width: number;
  selectedByDefault: boolean;
}

export const COMMENT_EXPORT_COLUMNS: CommentExportColumnMeta[] = [
  { key: "index", label: "Row number (#)", width: 6, selectedByDefault: true },
  { key: "authorName", label: "Author", width: 28, selectedByDefault: true },
  { key: "authorProfileUrl", label: "Author URL", width: 40, selectedByDefault: false },
  { key: "text", label: "Comment", width: 60, selectedByDefault: true },
  { key: "publishedAt", label: "Time", width: 16, selectedByDefault: true },
  { key: "likes", label: "Likes", width: 10, selectedByDefault: true },
  { key: "replyCount", label: "Replies", width: 10, selectedByDefault: false },
  { key: "isReply", label: "Is reply", width: 10, selectedByDefault: true },
  { key: "parentAuthor", label: "Reply to", width: 24, selectedByDefault: false },
  { key: "commentUrl", label: "Comment URL", width: 48, selectedByDefault: true },
  { key: "mediaUrl", label: "Media URL", width: 48, selectedByDefault: false },
  { key: "postUrl", label: "Post URL", width: 48, selectedByDefault: true },
];

export const COMMENT_EXPORT_COLUMN_KEYS: CommentExportColumnKey[] =
  COMMENT_EXPORT_COLUMNS.map((c) => c.key);

export const DEFAULT_COMMENT_EXPORT_COLUMNS: CommentExportColumnKey[] =
  COMMENT_EXPORT_COLUMNS.filter((c) => c.selectedByDefault).map((c) => c.key);

export function isCommentExportColumnKey(
  value: unknown
): value is CommentExportColumnKey {
  return (
    typeof value === "string" &&
    (COMMENT_EXPORT_COLUMN_KEYS as string[]).includes(value)
  );
}

export type CommentExportFormat = "csv" | "xlsx" | "json";

export const COMMENT_EXPORT_FORMATS: CommentExportFormat[] = ["csv", "xlsx", "json"];

export function isCommentExportFormat(
  value: unknown
): value is CommentExportFormat {
  return (
    typeof value === "string" &&
    (COMMENT_EXPORT_FORMATS as string[]).includes(value)
  );
}
