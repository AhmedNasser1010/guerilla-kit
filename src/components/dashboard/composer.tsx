"use client"

import * as React from "react"
import { AlignLeft, AlignRight, FolderDown, ImageIcon, Send, Square, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import type { Collection, Group, PostStatus } from "@/lib/types"

export interface CollectionRunInfo {
  collectionId: string
  name: string
  current: number
  total: number
  success: number
  failed: number
  skipped: number
}

export function Composer({
  content,
  setContent,
  imageFile,
  setImageFile,
  selectedGroup,
  posting,
  postStatus,
  onPost,
  disabled,
  groupId,
  onClearSelection,
  collections,
  skipPosted,
  onSkipPostedChange,
  onPickCollection,
  onPickAll,
  collectionRun,
  onStopRun,
}: {
  content: string
  setContent: (v: string) => void
  imageFile: File | null
  setImageFile: (f: File | null) => void
  selectedGroup: Group | null
  posting: boolean
  postStatus?: PostStatus
  onPost: () => void
  disabled: boolean
  groupId: string | null
  onClearSelection: () => void
  collections: Collection[]
  skipPosted: boolean
  onSkipPostedChange: (v: boolean) => void
  onPickCollection: (collectionId: string) => void
  onPickAll: () => void
  collectionRun: CollectionRunInfo | null
  onStopRun: () => void
}) {
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const [dir, setDir] = React.useState<"ltr" | "rtl">(() => {
    try {
      return window.localStorage.getItem("draftDir") === "rtl" ? "rtl" : "ltr"
    } catch {
      // localStorage unavailable — default direction
      return "ltr"
    }
  })

  function toggleDir() {
    setDir((prev) => {
      const next = prev === "rtl" ? "ltr" : "rtl"
      try {
        window.localStorage.setItem("draftDir", next)
      } catch {
        // localStorage unavailable — direction just won't persist
      }
      return next
    })
  }

  const previewUrl = React.useMemo(
    () => (imageFile ? URL.createObjectURL(imageFile) : null),
    [imageFile]
  )

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const canPost = !disabled && !!content.trim() && !posting && !collectionRun

  return (
    <section
      id="post-panel"
      className="relative overflow-hidden rounded-2xl border bg-card shadow-sm transition-shadow focus-within:shadow-lg focus-within:shadow-primary/5"
    >
      {/* gradient accent line */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />

      <div className="p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <span className="flex size-6 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Send className="size-3.5" />
            </span>
            Compose Post
          </h2>
          {groupId && !selectedGroup && (
            <Badge variant="destructive">Group not found</Badge>
          )}
          {selectedGroup && (
            <Badge variant="secondary" className="max-w-56">
              <span className="truncate">{selectedGroup.name}</span>
              <button
                onClick={onClearSelection}
                aria-label="Clear group selection"
                className="ml-1 rounded-full p-0.5 hover:bg-foreground/10"
              >
                <X className="size-3" />
              </button>
            </Badge>
          )}
        </div>

        {groupId && !selectedGroup && (
          <p className="mb-3 text-sm text-destructive">
            The selected group could not be found. Pick another group below.
          </p>
        )}
        {!groupId && (
          <p className="mb-3 text-sm text-muted-foreground">
            Select a group by clicking <strong>Post</strong> on its card, then
            publish your content here — or pick a collection below and choose
            which of its groups to post to.
          </p>
        )}

        <Textarea
          placeholder="Write your post content here..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
          dir={dir}
          className="min-h-32 resize-y border-none bg-transparent p-0 text-base shadow-none focus-visible:ring-0"
          disabled={disabled}
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] || null
            setImageFile(f)
          }}
        />

        {previewUrl && (
          <div className="relative mt-3 inline-block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Attached image preview"
              className="max-h-40 rounded-lg border object-cover"
            />
            <Button
              size="icon-sm"
              variant="secondary"
              className="absolute -right-2 -top-2 rounded-full shadow-md"
              aria-label="Remove attached image"
              onClick={() => setImageFile(null)}
              disabled={disabled}
            >
              <X />
            </Button>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || !!collectionRun}
            >
              <ImageIcon />
              {imageFile ? "Replace image" : "Add image"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleDir}
              title="Toggle text direction between RTL and LTR"
              aria-label={`Text direction: ${dir === "rtl" ? "right to left" : "left to right"} — click to switch`}
            >
              {dir === "rtl" ? <AlignRight /> : <AlignLeft />}
              {dir === "rtl" ? "RTL" : "LTR"}
            </Button>
            <label
              className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground"
              title="Groups you already marked as posted will be skipped"
            >
              <input
                type="checkbox"
                checked={skipPosted}
                onChange={(e) => onSkipPostedChange(e.target.checked)}
                className="size-3.5 cursor-pointer accent-primary"
                aria-label="Skip already-posted groups in collection runs"
              />
              Skip posted
            </label>
            <span className="text-xs tabular-nums text-muted-foreground">
              {content.length} chars
            </span>
          </div>

          <div className="flex items-center gap-3">
            {postStatus?.status === "error" && postStatus.message && (
              <p className="max-w-56 truncate text-xs text-destructive" title={postStatus.message}>
                {postStatus.message}
              </p>
            )}
            {postStatus?.status === "success" && (
              <p className="max-w-56 truncate text-xs text-emerald-600" title={postStatus.message}>
                {postStatus.message}
              </p>
            )}

            {collectionRun ? (
              <>
                <span className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
                  <span className="size-2 animate-pulse rounded-full bg-primary" />
                  {collectionRun.name}: {collectionRun.current}/{collectionRun.total}
                  {collectionRun.failed > 0 && (
                    <span className="text-destructive">
                      ({collectionRun.failed} failed)
                    </span>
                  )}
                </span>
                <Button
                  variant="destructive"
                  onClick={onStopRun}
                  className="shadow-md shadow-destructive/20"
                >
                  <Square />
                  Stop
                </Button>
              </>
            ) : (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="outline"
                        disabled={
                          disabled ||
                          !content.trim() ||
                          collections.length === 0 ||
                          posting
                        }
                        title={
                          collections.length === 0
                            ? "Create a collection from the Collections menu in the toolbar"
                            : "Pick which groups to post to from the list below, then start the run"
                        }
                      />
                    }
                  >
                    <FolderDown />
                    Post to collection
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-56">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Post to collection</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => onPickAll()}
                        title="Run one post pass over every collection, back to back"
                      >
                        All collections
                        <span className="ml-auto text-xs text-muted-foreground">
                          {collections.length}{" "}
                          {collections.length === 1 ? "collection" : "collections"}
                        </span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      {collections.map((collection) => (
                        <DropdownMenuItem
                          key={collection.id}
                          onClick={() => onPickCollection(collection.id)}
                        >
                          {collection.name}
                          <span className="ml-auto text-xs text-muted-foreground">
                            {collection.groupIds.length} groups
                          </span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  onClick={onPost}
                  disabled={!canPost}
                  className="shadow-md shadow-primary/20 transition-transform active:scale-[0.98]"
                >
                  {posting ? <Send className="animate-pulse" /> : <Send />}
                  {posting
                    ? "Posting…"
                    : groupId
                      ? "Post to Group"
                      : "Select a group to post"}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
