export const runtime = "nodejs";

import { getBrowserContext, isLoggedIn, closeBrowser } from "@/lib/playwright";
import { scrapeComments } from "@/lib/facebook/comments-scraper";
import {
  resetCommentsProgress,
  setCommentsProgress,
  addCommentsLog,
  finishCommentsProgress,
} from "@/lib/comments-progress";

let commentsLock: Promise<unknown> | null = null;

export async function POST(request: Request) {
  if (commentsLock) {
    return Response.json(
      { error: "A comment fetch is already in progress." },
      { status: 409 }
    );
  }

  let resolveLock: () => void = () => {};
  commentsLock = new Promise<void>((resolve) => {
    resolveLock = resolve;
  });

  try {
    let url = "";
    let includeReplies = true;
    let maxComments: number | undefined;

    try {
      const body = (await request.json()) as {
        url?: string;
        includeReplies?: boolean;
        maxComments?: number;
      } | null;
      url = typeof body?.url === "string" ? body.url.trim() : "";
      includeReplies = body?.includeReplies !== false;
      if (typeof body?.maxComments === "number" && Number.isFinite(body.maxComments)) {
        const n = Math.floor(body.maxComments);
        if (n > 0) maxComments = n;
      }
    } catch {
      // invalid body
    }

    if (!url) {
      return Response.json(
        { error: "Post URL is required." },
        { status: 400 }
      );
    }

    const loggedIn = await isLoggedIn();
    if (!loggedIn) {
      return Response.json(
        { error: "Not logged in to Facebook. Please log in first." },
        { status: 401 }
      );
    }

    resetCommentsProgress();
    setCommentsProgress("starting", 0, maxComments);
    addCommentsLog("Starting comment fetch");
    addCommentsLog(`URL: ${url}`);
    addCommentsLog(
      `Options: includeReplies=${includeReplies ? "on" : "off"}, maxComments=${maxComments ?? "none"}`
    );

    const context = await getBrowserContext();
    const result = await scrapeComments(context, {
      url,
      includeReplies,
      maxComments,
      signal: request.signal,
      onProgress: (u) => {
        setCommentsProgress(u.phase, u.current, u.total);
        if (u.log) addCommentsLog(u.log);
      },
    });

    addCommentsLog(`Done: ${result.comments.length} comments fetched`);

    return Response.json({
      comments: result.comments,
      postUrl: result.postUrl,
      fetchedAt: new Date().toISOString(),
      includeReplies,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch comments";
    addCommentsLog(`Fetch failed: ${message}`);
    return Response.json({ error: message }, { status: 500 });
  } finally {
    addCommentsLog("Closing browser window");
    await closeBrowser().catch(() => {});
    finishCommentsProgress();
    commentsLock = null;
    resolveLock();
  }
}
