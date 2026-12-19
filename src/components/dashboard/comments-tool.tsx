"use client"

import * as React from "react"
import { toast } from "sonner"
import {
  Download,
  Columns3,
  MessageSquare,
  Link2,
  Loader2,
  LogIn,
  RefreshCw,
  Search,
  Square,
  Users,
  Undo2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu"
import type { FacebookComment, CommentExportRow } from "@/lib/types"
import {
  COMMENT_EXPORT_COLUMNS,
  DEFAULT_COMMENT_EXPORT_COLUMNS,
  type CommentExportColumnKey,
  type CommentExportFormat,
} from "@/lib/comment-export-columns"

interface CommentsProgress {
  phase: string
  current: number
  total: number
  logs: string[]
  running: boolean
}

const FORMAT_LABELS: Record<CommentExportFormat, string> = {
  csv: "CSV",
  xlsx: "Excel (XLSX)",
  json: "JSON",
}

export function CommentsTool() {
  const [postUrl, setPostUrl] = React.useState("")
  const [includeReplies, setIncludeReplies] = React.useState(true)
  const [maxComments, setMaxComments] = React.useState("")
  const [fetching, setFetching] = React.useState(false)
  const [progress, setProgress] = React.useState<CommentsProgress | null>(null)
  const [comments, setComments] = React.useState<FacebookComment[]>([])
  const [fetchedPostUrl, setFetchedPostUrl] = React.useState("")
  const [loggedIn, setLoggedIn] = React.useState<boolean | null>(null)
  const [loginPending, setLoginPending] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  const [exportFormat, setExportFormat] = React.useState<CommentExportFormat>("csv")
  const [exportColumns, setExportColumns] = React.useState<CommentExportColumnKey[]>(
    DEFAULT_COMMENT_EXPORT_COLUMNS
  )
  const [filterText, setFilterText] = React.useState("")
  const [undoSnapshot, setUndoSnapshot] = React.useState<FacebookComment[] | null>(null)
  const abortRef = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    let cancelled = false
    async function checkAuth() {
      try {
        const res = await fetch("/api/auth")
        const data = await res.json()
        if (!cancelled) setLoggedIn(!!data.loggedIn)
      } catch {
        if (!cancelled) setLoggedIn((prev) => (prev === null ? false : prev))
      }
    }
    async function init() {
      await checkAuth()

      try {
        const savedCols = window.localStorage.getItem("commentExportColumns")
        if (savedCols) {
          const parsed = JSON.parse(savedCols)
          if (Array.isArray(parsed)) {
            const valid = parsed.filter((k): k is CommentExportColumnKey =>
              COMMENT_EXPORT_COLUMNS.some((c) => c.key === k)
            )
            if (valid.length > 0 && !cancelled) setExportColumns(valid)
          }
        }
        const savedFormat = window.localStorage.getItem("commentExportFormat")
        if (
          savedFormat === "csv" ||
          savedFormat === "xlsx" ||
          savedFormat === "json"
        ) {
          if (!cancelled) setExportFormat(savedFormat)
        }
        const savedReplies = window.localStorage.getItem("commentIncludeReplies")
        if (savedReplies === "true" || savedReplies === "false") {
          if (!cancelled) setIncludeReplies(savedReplies === "true")
        }
      } catch {
        // ignore
      }
    }
    init()
    const onFocus = () => { void checkAuth() }
    window.addEventListener("focus", onFocus)
    return () => {
      cancelled = true
      window.removeEventListener("focus", onFocus)
    }
  }, [])

  function persistExportColumns(cols: CommentExportColumnKey[]) {
    try {
      window.localStorage.setItem("commentExportColumns", JSON.stringify(cols))
    } catch {}
  }

  function toggleExportColumn(key: CommentExportColumnKey) {
    setExportColumns((prev) => {
      const next = prev.includes(key)
        ? prev.filter((k) => k !== key)
        : COMMENT_EXPORT_COLUMNS.filter(
            (c) => prev.includes(c.key) || c.key === key
          ).map((c) => c.key)
      persistExportColumns(next)
      return next
    })
  }

  function resetExportColumns() {
    setExportColumns(DEFAULT_COMMENT_EXPORT_COLUMNS)
    persistExportColumns(DEFAULT_COMMENT_EXPORT_COLUMNS)
  }

  function updateFormat(format: CommentExportFormat) {
    setExportFormat(format)
    try {
      window.localStorage.setItem("commentExportFormat", format)
    } catch {}
  }

  function updateIncludeReplies(value: boolean) {
    setIncludeReplies(value)
    try {
      window.localStorage.setItem("commentIncludeReplies", String(value))
    } catch {}
  }

  async function openLogin() {
    setLoginPending(true)
    try {
      const res = await fetch("/api/auth", { method: "POST" })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to open login")
        return
      }
      toast.info("A browser window opened. Log in to Facebook there.", {
        duration: 8000,
      })

      const started = Date.now()
      const timer = setInterval(async () => {
        try {
          const r = await fetch("/api/auth")
          const a = await r.json()
          if (a.loggedIn) {
            clearInterval(timer)
            setLoggedIn(true)
            setLoginPending(false)
            toast.success("Logged in to Facebook")
          } else if (Date.now() - started > 300000) {
            clearInterval(timer)
            setLoginPending(false)
          }
        } catch {
          // keep polling
        }
      }, 5000)
    } catch {
      toast.error("Failed to open login browser")
      setLoginPending(false)
    }
  }

  async function fetchComments() {
    const url = postUrl.trim()
    if (!url) {
      toast.error("Enter a Facebook post URL")
      return
    }

    setFetching(true)
    setProgress(null)
    setComments([])
    setUndoSnapshot(null)
    const controller = new AbortController()
    abortRef.current = controller

    const poll = setInterval(async () => {
      try {
        const r = await fetch("/api/comments/progress")
        if (r.ok) setProgress(await r.json())
      } catch {}
    }, 700)

    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          includeReplies,
          maxComments: maxComments.trim() ? Number(maxComments) : undefined,
        }),
        signal: controller.signal,
      })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 401) setLoggedIn(false)
        toast.error(data.error || "Failed to fetch comments")
        return
      }
      const list = Array.isArray(data.comments) ? (data.comments as FacebookComment[]) : []
      setComments(list)
      setFetchedPostUrl(data.postUrl || url)
      toast.success(`Fetched ${list.length} comments`)
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        toast.info("Fetch aborted")
      } else {
        toast.error("Failed to fetch comments")
      }
    } finally {
      clearInterval(poll)
      abortRef.current = null
      setFetching(false)
      // keep progress visible
      try {
        const r = await fetch("/api/comments/progress")
        if (r.ok) setProgress(await r.json())
      } catch {}
    }
  }

  function abortFetch() {
    abortRef.current?.abort()
  }

  function userKey(c: FacebookComment): string {
    const url = c.authorProfileUrl.trim()
    // Facebook comment permalinks include comment_id and are unique per comment.
    // They must not be used as a user identity.
    const profileUrl = /comment_id=|reply_comment_id=/i.test(url) ? "" : url
    return (profileUrl || c.authorName).trim().toLowerCase()
  }

  const duplicateCount = React.useMemo(() => {
    const seen = new Set<string>()
    let dupes = 0
    for (const c of comments) {
      const key = userKey(c)
      if (seen.has(key)) dupes++
      else seen.add(key)
    }
    return dupes
  }, [comments])

  function removeDuplicateUsers() {
    if (comments.length === 0) return
    const seen = new Set<string>()
    const kept: FacebookComment[] = []
    for (const c of comments) {
      const key = userKey(c)
      if (seen.has(key)) continue
      seen.add(key)
      kept.push(c)
    }
    const removed = comments.length - kept.length
    if (removed <= 0) {
      toast.info("No duplicate users found")
      return
    }
    setUndoSnapshot(comments)
    setComments(kept)
    toast.success(`Removed ${removed} duplicate comment${removed === 1 ? "" : "s"}`)
  }

  function undoDuplicateRemoval() {
    if (!undoSnapshot) return
    setComments(undoSnapshot)
    setUndoSnapshot(null)
    toast.success("Restored all comments")
  }

  const filteredComments = React.useMemo(() => {
    const q = filterText.trim().toLowerCase()
    if (!q) return comments
    return comments.filter((c) => {
      return (
        c.authorName.toLowerCase().includes(q) ||
        c.text.toLowerCase().includes(q) ||
        c.publishedAt.toLowerCase().includes(q)
      )
    })
  }, [comments, filterText])

  function buildExportRows(): CommentExportRow[] {
    return filteredComments.map((c, i) => ({
      index: i + 1,
      authorName: c.authorName,
      authorProfileUrl: c.authorProfileUrl,
      text: c.text,
      publishedAt: c.publishedAt,
      likes: c.likes,
      replyCount: c.replyCount,
      isReply: c.isReply,
      parentAuthor: c.parentAuthor,
      commentUrl: c.commentUrl,
      mediaUrl: c.mediaUrl,
      postUrl: fetchedPostUrl || postUrl.trim(),
    }))
  }

  async function exportComments() {
    const rows = buildExportRows()
    if (rows.length === 0) {
      toast.error("No comments to export")
      return
    }
    if (exportColumns.length === 0) {
      toast.error("Select at least one column to export")
      return
    }
    setExporting(true)
    try {
      const res = await fetch("/api/comments/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows,
          columns: exportColumns,
          format: exportFormat,
          postUrl: fetchedPostUrl || postUrl.trim(),
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || "Failed to export comments")
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      const stamp = new Date().toISOString().slice(0, 10)
      a.download = `fb-comments-${stamp}.${exportFormat}`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success(`Exported ${rows.length} comments as ${FORMAT_LABELS[exportFormat]}`)
    } catch {
      toast.error("Failed to export comments")
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Post comments</h2>
        <p className="text-sm text-muted-foreground">
          Fetch comments from a Facebook post URL and export them as CSV, Excel, or JSON.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="size-4" />
              Fetch comments
            </CardTitle>
            <div className="flex items-center gap-2">
              {loggedIn === null ? (
                <span className="text-xs text-muted-foreground">Checking session…</span>
              ) : loggedIn ? (
                <Badge variant="secondary" className="gap-1.5">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Facebook connected
                </Badge>
              ) : (
                <Button size="sm" variant="outline" onClick={openLogin} disabled={loginPending}>
                  <LogIn />
                  {loginPending ? "Opening…" : "Login to Facebook"}
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="post-url">
              Post URL
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="post-url"
                  placeholder="https://www.facebook.com/..."
                  value={postUrl}
                  onChange={(e) => setPostUrl(e.target.value)}
                  className="pl-9"
                  disabled={fetching}
                />
              </div>
              {!fetching ? (
                <Button onClick={fetchComments}>
                  <RefreshCw />
                  Fetch comments
                </Button>
              ) : (
                <Button variant="destructive" onClick={abortFetch}>
                  <Square />
                  Stop
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeReplies}
                onChange={(e) => updateIncludeReplies(e.target.checked)}
                disabled={fetching}
                className="size-4 accent-primary"
              />
              Include replies
            </label>

            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="max-comments">
                Max comments (optional)
              </label>
              <Input
                id="max-comments"
                type="number"
                min={1}
                placeholder="No limit"
                value={maxComments}
                onChange={(e) => setMaxComments(e.target.value)}
                className="h-8 w-36"
                disabled={fetching}
              />
            </div>
          </div>

          {fetching && !progress && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Starting…
            </div>
          )}

          {progress && (
            <div className="rounded-lg border bg-muted/30 p-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                <span className="font-medium">
                  {progress.running ? "Fetching…" : "Status"}: {progress.phase}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {progress.current}
                  {progress.total ? ` / ${progress.total}` : ""} comments
                </span>
              </div>
              <div className="max-h-40 space-y-1 overflow-auto font-mono text-xs text-muted-foreground">
                {progress.logs.slice(-12).map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Results</CardTitle>
              <p className="text-sm text-muted-foreground">
                {comments.length} comments loaded
                {fetchedPostUrl ? ` from ${fetchedPostUrl}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Filter results..."
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  className="h-8 w-44 pl-8"
                />
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={removeDuplicateUsers}
                disabled={comments.length === 0 || duplicateCount === 0}
                title="Keep only the first comment from each user"
              >
                <Users />
                Remove duplicates
                {duplicateCount > 0 && (
                  <Badge variant="secondary" className="ml-0.5 h-4 px-1 text-[10px] tabular-nums">
                    {duplicateCount}
                  </Badge>
                )}
              </Button>

              {undoSnapshot && (
                <Button variant="outline" size="sm" onClick={undoDuplicateRemoval} title="Undo duplicate removal">
                  <Undo2 />
                  Undo
                </Button>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
                  Format: {FORMAT_LABELS[exportFormat]}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Export format</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {(["csv", "xlsx", "json"] as CommentExportFormat[]).map((fmt) => (
                    <DropdownMenuItem key={fmt} onClick={() => updateFormat(fmt)}>
                      {FORMAT_LABELS[fmt]} {exportFormat === fmt ? "✓" : ""}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline" size="sm" />}
                  title="Choose which columns to include in the export"
                >
                  <Columns3 />
                  Columns
                  <Badge variant="secondary" className="ml-0.5 h-4 px-1 text-[10px] tabular-nums">
                    {exportColumns.length}/{COMMENT_EXPORT_COLUMNS.length}
                  </Badge>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Export columns</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {COMMENT_EXPORT_COLUMNS.map((col) => (
                      <DropdownMenuCheckboxItem
                        key={col.key}
                        checked={exportColumns.includes(col.key)}
                        closeOnClick={false}
                        onCheckedChange={() => toggleExportColumn(col.key)}
                      >
                        {col.label}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={resetExportColumns}>
                    Reset to default
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                size="sm"
                onClick={exportComments}
                disabled={exporting || filteredComments.length === 0}
              >
                <Download />
                {exporting ? "Exporting…" : `Export ${FORMAT_LABELS[exportFormat]}`}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {comments.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              {fetching ? "Fetching comments…" : "No comments loaded yet. Paste a post URL and click Fetch comments."}
            </div>
          ) : (
            <div className="overflow-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead>Author</TableHead>
                    <TableHead>Comment</TableHead>
                    <TableHead className="w-28">Time</TableHead>
                    <TableHead className="w-20">Likes</TableHead>
                    <TableHead className="w-20">Reply</TableHead>
                    <TableHead className="w-24">Link</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredComments.slice(0, 200).map((c, i) => (
                    <TableRow key={c.id || i}>
                      <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                      <TableCell className="font-medium">
                        {c.authorProfileUrl ? (
                          <a
                            href={c.authorProfileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline-offset-2 hover:underline"
                          >
                            {c.authorName || "(unknown)"}
                          </a>
                        ) : (
                          c.authorName || <span className="text-muted-foreground">(unknown)</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-md whitespace-pre-wrap break-words text-sm">
                        {c.text || <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{c.publishedAt || "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{c.likes || "—"}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {c.isReply ? `Yes${c.parentAuthor ? ` → ${c.parentAuthor}` : ""}` : "No"}
                      </TableCell>
                      <TableCell>
                        {c.commentUrl ? (
                          <a
                            href={c.commentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline-offset-2 hover:underline"
                          >
                            Open
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {filteredComments.length > 200 && (
                <div className="border-t px-3 py-2 text-xs text-muted-foreground">
                  Showing first 200 of {filteredComments.length} comments. Export to get all rows.
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
