"use client"

import * as React from "react"
import { Send, MessageSquare } from "lucide-react"
import { Dashboard } from "@/components/dashboard"
import { CommentsTool } from "@/components/dashboard/comments-tool"
import { ThemeToggle } from "@/components/theme-toggle"

type Tool = "groups" | "comments"

export function AppTools() {
  const [tool, setTool] = React.useState<Tool>("groups")

  return (
    <div className="min-h-screen">
      <div className="border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 sm:px-6">
          <div className="flex items-center rounded-full border bg-card p-0.5">
            <button
              onClick={() => setTool("groups")}
              aria-pressed={tool === "groups"}
              className={
                "flex h-8 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors " +
                (tool === "groups"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              <Send className="size-3.5" />
              Groups
            </button>
            <button
              onClick={() => setTool("comments")}
              aria-pressed={tool === "comments"}
              className={
                "flex h-8 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors " +
                (tool === "comments"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              <MessageSquare className="size-3.5" />
              Post comments
            </button>
          </div>
          <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            <span className="hidden sm:inline">GuerillaKit tools</span>
            {tool === "comments" && <ThemeToggle />}
          </div>
        </div>
      </div>

      <div style={{ display: tool === "groups" ? "block" : "none" }}>
        <Dashboard />
      </div>
      <div style={{ display: tool === "comments" ? "block" : "none" }}>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
          <CommentsTool />
        </main>
      </div>
    </div>
  )
}
