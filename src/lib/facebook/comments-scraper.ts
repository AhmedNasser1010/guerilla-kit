import type { BrowserContext, Locator, Page } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FacebookComment } from "../types";

type Scope = Page | Locator;

export interface ScrapeCommentsOptions {
  url: string;
  includeReplies?: boolean;
  maxComments?: number;
  signal?: AbortSignal;
  onProgress?: (update: {
    phase: string;
    current?: number;
    total?: number;
    log?: string;
  }) => void;
}

export interface ScrapeCommentsResult {
  comments: FacebookComment[];
  postUrl: string;
}


function normalizePostUrl(input: string): string {
  const url = input.trim();
  if (!url) throw new Error("Post URL is required");
  // Allow users to paste without protocol.
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("www.") || url.includes("facebook.com")) return `https://${url}`;
  throw new Error("Please provide a valid Facebook post URL");
}

async function dismissDialogs(page: Page): Promise<void> {
  // Be very conservative: share links may open the post as a dialog overlay.
  // Clicking generic "Close" / pressing Escape can close the post and drop to feed.
  const selectors = [
    'div[role="dialog"] button:has-text("Not now")',
    'div[role="dialog"] button:has-text("Not Now")',
    'div[role="dialog"] button:has-text("ليس الآن")',
  ];
  for (const sel of selectors) {
    try {
      const btn = page.locator(sel).first();
      if (await btn.isVisible({ timeout: 500 }).catch(() => false)) {
        await btn.click({ timeout: 1000 }).catch(() => {});
        await page.waitForTimeout(300);
      }
    } catch {
      // ignore
    }
  }
}

async function dumpHtml(page: Page, tag: string): Promise<void> {
  if (!process.env.FB_DEBUG_HTML) return;
  try {
    const dir = path.join(process.cwd(), "debug");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${tag}.html`), await page.content());
  } catch {
    // best effort
  }
}

async function clickIfVisible(locator: Locator, timeout = 800): Promise<boolean> {
  try {
    const first = locator.first();
    if (await first.isVisible({ timeout }).catch(() => false)) {
      await first.click({ timeout: 1500 }).catch(() => {});
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

async function trySwitchToAllComments(page: Page, scope: Scope, log: (m: string) => void): Promise<void> {
  // Facebook often shows "Most relevant" / "الأكثر صلة" as a menu button above comments.
  const sortButtonCandidates = [
    scope.getByRole("button", { name: /most relevant|الأكثر صلة|الأكثر ملاءمة/i }).first(),
    scope.getByRole("button", { name: /all comments|كل التعليقات|جميع التعليقات/i }).first(),
    scope.locator('[role="button"]:has-text("Most relevant")').first(),
    scope.locator('[role="button"]:has-text("الأكثر صلة")').first(),
  ];

  for (const btn of sortButtonCandidates) {
    if (await btn.isVisible({ timeout: 800 }).catch(() => false)) {
      const label = ((await btn.textContent().catch(() => "")) || "").trim();
      // If it's already "All comments", nothing to do.
      if (/all comments|كل التعليقات|جميع التعليقات/i.test(label)) {
        log("Comment sort already set to all comments.");
        return;
      }
      await btn.click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(600);

      // Pick "All comments" from the menu (menu can render outside dialog).
      const allOption = [
        page.getByRole("menuitem", { name: /all comments|كل التعليقات|جميع التعليقات/i }).first(),
        page.getByRole("menuitemradio", { name: /all comments|كل التعليقات|جميع التعليقات/i }).first(),
        page.locator('[role="menuitem"]:has-text("All comments")').first(),
        page.locator('[role="menuitem"]:has-text("كل التعليقات")').first(),
        page.locator('[role="menuitem"]:has-text("جميع التعليقات")').first(),
        page.locator('span:has-text("All comments")').first(),
        page.locator('span:has-text("كل التعليقات")').first(),
      ];
      for (const opt of allOption) {
        if (await clickIfVisible(opt, 800)) {
          log("Switched comment sort to All comments.");
          await page.waitForTimeout(1000);
          return;
        }
      }

      // Close menu if we couldn't pick. Don't press Escape here because it can
      // close a post overlay on share links; just click away.
      await page.mouse.click(10, 10).catch(() => {});
      return;
    }
  }
}

async function expandSeeMoreInComments(scope: Scope): Promise<number> {
  // Expand truncated "See more" inside comment bodies (not the "view more comments" loader).
  const selectors = [
    'div[role="button"]:has-text("See more")',
    'div[role="button"]:has-text("عرض المزيد")',
  ];
  let clicked = 0;
  for (const sel of selectors) {
    const btns = scope.locator(sel);
    const count = await btns.count().catch(() => 0);
    for (let i = 0; i < Math.min(count, 20); i++) {
      const btn = btns.nth(i);
      if (await btn.isVisible().catch(() => false)) {
        // Skip "View more comments/replies" style loaders — those are handled separately.
        const text = ((await btn.textContent().catch(() => "")) || "").trim();
        if (/comments|replies|ردود|تعليقات|answers|إجابات/i.test(text)) continue;
        await btn.click({ timeout: 800 }).catch(() => {});
        clicked++;
      }
    }
  }
  return clicked;
}

async function clickLoadMoreComments(scope: Scope, page: Page): Promise<number> {
  const selectors = [
    'div[role="button"]:has-text("View more comments")',
    'div[role="button"]:has-text("View previous comments")',
    'div[role="button"]:has-text("عرض المزيد من التعليقات")',
    'div[role="button"]:has-text("عرض تعليقات سابقة")',
    'div[role="button"]:has-text("عرض المزيد من التعليقات السابقة")',
    'span:has-text("View more comments")',
    'span:has-text("عرض المزيد من التعليقات")',
  ];
  let clicked = 0;
  for (const sel of selectors) {
    const loc = scope.locator(sel);
    const count = await loc.count().catch(() => 0);
    for (let i = 0; i < Math.min(count, 10); i++) {
      const el = loc.nth(i);
      if (await el.isVisible().catch(() => false)) {
        await el.click({ timeout: 1200 }).catch(() => {});
        clicked++;
        await page.waitForTimeout(500);
      }
    }
  }
  return clicked;
}

async function clickLoadMoreReplies(scope: Scope, page: Page): Promise<number> {
  const selectors = [
    'div[role="button"]:has-text("repl")', // "1 reply", "View 3 replies", etc.
    'div[role="button"]:has-text("رد")',   // Arabic replies
    'div[role="button"]:has-text("ردود")',
    'span:has-text("View more replies")',
    'span:has-text("عرض المزيد من الردود")',
    'span:has-text("عرض رد")',
  ];
  let clicked = 0;
  for (const sel of selectors) {
    const loc = scope.locator(sel);
    const count = await loc.count().catch(() => 0);
    // Click a limited number per pass to avoid long loops.
    for (let i = 0; i < Math.min(count, 15); i++) {
      const el = loc.nth(i);
      if (await el.isVisible().catch(() => false)) {
        const text = ((await el.textContent().catch(() => "")) || "").trim();
        // Only click reply-expansion controls, not "Reply" action buttons.
        const isExpansion =
          /\d|more|view|عرض|المزيد|كل|all/i.test(text) &&
          /repl|رد/i.test(text);
        if (!isExpansion) continue;
        await el.click({ timeout: 1200 }).catch(() => {});
        clicked++;
        await page.waitForTimeout(400);
      }
    }
  }
  return clicked;
}

async function extractComments(page: Page, includeReplies: boolean, rootSelector?: string): Promise<FacebookComment[]> {
  // Runs in the browser. Keep it self-contained.
  return page.evaluate((opts) => {
    const { includeReplies: withReplies, rootSelector: selector } = opts as { includeReplies: boolean; rootSelector?: string };

    const COMMENT_LINK_RE_IN = /[?&]comment_id=([^&#]+)/;
    const REPLY_LINK_RE_IN = /[?&]reply_comment_id=([^&#]+)/;

    function norm(s: string | null | undefined): string {
      return (s || "").replace(/[\u200e\u200f\u200b-\u200f\xa0]/g, " ").replace(/\s+/g, " ").trim();
    }

    function absUrl(href: string | null | undefined): string {
      if (!href) return "";
      try {
        return new URL(href, window.location.origin).toString();
      } catch {
        return href;
      }
    }

    function isUiLabel(text: string): boolean {
      if (!text) return true;
      if (/^(like|liked|reply|replies|share|see more|view more|عرض المزيد|أعجبني|رد|ردود|مشاركة|إعجاب|by author|بواسطة المؤلف|pinned comment|تعليق مثبت)$/i.test(text)) return true;
      if (/^\d+\s*(h|m|s|d|w|y|س|د|ث|أ|ي|شهر|ساعة|دقيقة|يوم)$/i.test(text)) return true;
      if (/^(just now|الآن|منذ|now)$/i.test(text)) return true;
      return false;
    }

    function pickText(article: HTMLElement, authorName: string): string {
      // The direct dir=auto leaves include author/time/UI plus the real body.
      // Filter those out, prefer the longest remaining string.
      const blocks = Array.from(article.querySelectorAll('div[dir="auto"], span[dir="auto"]')) as HTMLElement[];
      const candidates: string[] = [];
      for (const b of blocks) {
        if (b.closest('[role="button"]')) continue;
        if (b.closest('[contenteditable="true"]')) continue;
        const text = norm(b.textContent);
        if (!text || isUiLabel(text)) continue;
        if (authorName && text === authorName) continue;
        if (authorName && text.toLowerCase().startsWith(authorName.toLowerCase() + " ·")) continue;
        if (/^(monday|tuesday|wednesday|thursday|friday|saturday|sunday|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت|الأحد)\b/i.test(text)) continue;
        candidates.push(text);
      }
      if (candidates.length === 0) return "";
      // Drop strings that are only @mentions.
      const meaningful = candidates.filter((c) => !/^@[\s\S]+$/.test(c));
      const pool = meaningful.length > 0 ? meaningful : candidates;
      const sorted = pool.sort((a, b) => b.length - a.length);
      return sorted[0] || "";
    }

    function pickAuthor(article: HTMLElement): { name: string; url: string; publishedAt: string } {
      const label = norm(article.getAttribute("aria-label"));
      const lm = label.match(/^Comment by\s+(.+?)\s+(?:\d+\s+(?:second|minute|hour|day|week|month|year)s?\s+ago|just now)/i);
      const labelName = lm ? norm(lm[1]) : "";

      const anchors = Array.from(article.querySelectorAll("a")) as HTMLAnchorElement[];
      const dirautos = Array.from(article.querySelectorAll('[dir="auto"]')) as HTMLElement[];

      // Author name: prefer the dir=auto leaf that starts with the aria-label name
      // (or is the first non-UI dir=auto leaf when no aria-label match).
      let name = labelName;
      if (name) {
        for (const el of dirautos) {
          const t = norm(el.textContent);
          if (t === name || t.toLowerCase().startsWith(name.toLowerCase())) {
            name = t.split(/\s+·\s+/)[0].trim();
            break;
          }
        }
      } else {
        for (const el of dirautos) {
          const t = norm(el.textContent);
          if (!t || t.length > 100 || isUiLabel(t)) continue;
          if (/^(monday|tuesday|wednesday|thursday|friday|saturday|sunday|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت|الأحد)\b/i.test(t)) continue;
          name = t.split(/\s+·\s+/)[0].trim();
          break;
        }
      }

      // Time: the short anchor that carries comment_id.
      let publishedAt = "";
      for (const a of anchors) {
        const href = absUrl(a.getAttribute("href"));
        if (!COMMENT_LINK_RE_IN.test(href) && !REPLY_LINK_RE_IN.test(href)) continue;
        const t = norm(a.textContent);
        if (t && t.length < 60) {
          if (!publishedAt && !/^[\p{L}\s.]+$/u.test(t)) publishedAt = t;
          else if (!publishedAt && /^\d+\s*[smhdwy]\b/i.test(t)) publishedAt = t;
          else if (!publishedAt && /^(just now|الآن)$/i.test(t)) publishedAt = t;
        }
      }

      // Author profile URL: a matching name anchor that is not a comment permalink.
      let profileUrl = "";
      for (const a of anchors) {
        const href = absUrl(a.getAttribute("href"));
        if (COMMENT_LINK_RE_IN.test(href) || REPLY_LINK_RE_IN.test(href)) continue;
        const t = norm(a.textContent);
        if (t && name && t.toLowerCase() === name.toLowerCase()) {
          profileUrl = href;
          break;
        }
      }

      return { name, url: profileUrl, publishedAt };
    }

    function pickLikes(article: HTMLElement): string {
      const els = Array.from(article.querySelectorAll('[aria-label], [role="button"], span, div')) as HTMLElement[];
      for (const el of els) {
        const aria = norm(el.getAttribute("aria-label"));
        const m =
          aria.match(/([\d,.]+[KkMm]?)\s*(?:reactions?|likes?|people|أشخاص|تفاعل|إعجاب)/i) ||
          aria.match(/(?:reactions?|likes?|تفاعل|إعجاب)\s*:?\s*([\d,.]+[KkMm]?)/i);
        if (m) return m[1];
      }
      // Fallback: the article text ends with "LikeReply<n>" (en) / "أعجبنيرد<n>" (ar)
      const text = norm(article.textContent);
      const m = text.match(/(?:like|أعجبني|إعجاب)\s*reply\s*(\d+)/i) ||
                text.match(/(\d+)\s*(?:likes?|reactions?|إعجاب|تفاعل)/i);
      return m ? m[1] : "";
    }

    function pickReplyCount(article: HTMLElement): string {
      const els = Array.from(article.querySelectorAll('[role="button"], span')) as HTMLElement[];
      for (const el of els) {
        const t = norm(el.textContent);
        const m =
          t.match(/(?:view\s+)?(\d+)\s+(?:more\s+)?repl(?:y|ies)/i) ||
          t.match(/^(\d+)\s*repl(?:y|ies)$/i) ||
          t.match(/(?:عرض\s+)?(\d+)\s+(?:من\s+)?(?:الردود|رد)/i) ||
          t.match(/^(\d+)\s*(?:ردود|رد)$/i);
        if (m) return m[1];
      }
      return "";
    }

    function pickMediaUrl(article: HTMLElement): string {
      const imgs = Array.from(article.querySelectorAll("img")) as HTMLImageElement[];
      for (const img of imgs) {
        const src = img.getAttribute("src") || "";
        if (!src) continue;
        // Avatar images are tiny s40x40 / s100x100 and often width/height attrs; skip them.
        if (/s40x40|cp0_dst-jpg_tt[0-9]+|ctp=s[0-9]+x[0-9]+/.test(src)) continue;
        const widthAttr = img.getAttribute("width");
        const heightAttr = img.getAttribute("height");
        const width = widthAttr ? parseInt(widthAttr, 10) : 0;
        const height = heightAttr ? parseInt(heightAttr, 10) : 0;
        if (width > 0 && width <= 60) continue;
        if (height > 0 && height <= 60) continue;
        if (src.includes("scontent") || src.includes("fbcdn")) return src;
      }
      return "";
    }

    const root = (selector ? document.querySelector(selector) : null) || document;
    const articles = Array.from(root.querySelectorAll('[role="article"]')) as HTMLElement[];
    const results: FacebookComment[] = [];
    const seen = new Set<string>();
    const parentByThread = new Map<string, string>();

    // First pass: top-level comments only (used for reply parent names).
    for (const article of articles) {
      const label = norm(article.getAttribute("aria-label"));
      if (!/^comment by\b/i.test(label)) continue;
      if (/reply/i.test(label) && !withReplies) continue;

      let commentUrl = "";
      let threadKey = "";
      let replyId = "";
      for (const a of Array.from(article.querySelectorAll("a")) as HTMLAnchorElement[]) {
        const href = absUrl(a.getAttribute("href"));
        const cm = href.match(COMMENT_LINK_RE_IN);
        const rm = href.match(REPLY_LINK_RE_IN);
        if (cm) threadKey = cm[1];
        if (rm) replyId = rm[1];
        if (cm && !commentUrl) commentUrl = href;
      }
      if (!commentUrl) continue;

      const author = pickAuthor(article);
      const id = replyId ? `${threadKey}_${replyId}` : threadKey || commentUrl;
      if (seen.has(id)) continue;
      seen.add(id);

      const isReply = /reply/i.test(label) || !!replyId;
      if (isReply && !withReplies) continue;

      if (!isReply && author.name) parentByThread.set(threadKey, author.name);

      const text = pickText(article, author.name);
      if (!author.name && !text) continue;

      let parentAuthor = "";
      if (isReply) {
        parentAuthor = parentByThread.get(threadKey) || "";
        if (!parentAuthor) {
          const m = norm(article.textContent).match(/(?:replying to|ردًا على|رداً على)\s+([^·\n]+)/i);
          if (m) parentAuthor = norm(m[1]);
        }
      }

      results.push({
        id,
        authorName: author.name,
        authorProfileUrl: author.url,
        text,
        publishedAt: author.publishedAt,
        likes: pickLikes(article),
        replyCount: pickReplyCount(article),
        isReply,
        parentAuthor,
        commentUrl,
        mediaUrl: pickMediaUrl(article),
      });
    }

    return results;
  }, { includeReplies, rootSelector });
}

export async function scrapeComments(
  context: BrowserContext,
  options: ScrapeCommentsOptions
): Promise<ScrapeCommentsResult> {
  const url = normalizePostUrl(options.url);
  const includeReplies = options.includeReplies !== false;
  const maxComments = options.maxComments;
  const onProgress = options.onProgress;
  const report = (phase: string, current?: number, total?: number, log?: string) => {
    if (log) onProgress?.({ phase, current, total, log });
    else onProgress?.({ phase, current, total });
  };

  const page = await context.newPage();
  try {
    report("loading", 0, maxComments, `Opening post: ${url}`);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(3500);
    await dismissDialogs(page);

    let currentUrl = page.url();
    report("loading", 0, maxComments, `Resolved URL: ${currentUrl}`);
    if (currentUrl.includes("/login") || currentUrl.includes("checkpoint")) {
      throw new Error("Not logged in to Facebook");
    }

    // Share links (/share/p/...) sometimes open as an overlay on top of the feed.
    // Pressing Escape or scrolling the feed would be bad. Try to resolve the real
    // permalink and navigate to it directly.
    const resolvedPostUrl = await page.evaluate(() => {
      const canon = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      const og = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
      const candidates = [canon?.href, og?.content].filter(Boolean) as string[];
      for (const c of candidates) {
        if (/facebook\.com\/.+/.test(c) && !/facebook\.com\/?$/.test(c)) return c;
      }
      return "";
    }).catch(() => "");

    const isFeedLike =
      /^https?:\/\/(www\.)?facebook\.com\/?(\?.*)?$/.test(currentUrl) ||
      currentUrl.includes("/home.php");

    if (resolvedPostUrl && (isFeedLike || currentUrl.includes("/share/"))) {
      report("loading", 0, maxComments, `Following resolved permalink: ${resolvedPostUrl}`);
      await page.goto(resolvedPostUrl, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
      await page.waitForTimeout(3000);
      await dismissDialogs(page);
      currentUrl = page.url();
      report("loading", 0, maxComments, `Post URL: ${currentUrl}`);
    } else if (isFeedLike) {
      throw new Error(
        "The URL resolved to the Facebook home feed, not a post. Please paste the post's direct permalink URL."
      );
    }

    // Share links may open the post as an overlay dialog. Detect it so we scroll/click
    // inside the post (not the feed behind it).
    // Facebook often has a Messenger chat dialog as the first role=dialog.
    // Pick the dialog that actually contains comment permalinks (or the modal
    // post dialog) instead of blindly using .first().
    const marker = await page.evaluate(() => {
      const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]')) as HTMLElement[];
      let best: HTMLElement | null = null;
      let bestScore = -1;
      for (const d of dialogs) {
        const links = d.querySelectorAll('a[href*="comment_id="]').length;
        const modal = d.getAttribute("aria-modal") === "true" ? 1 : 0;
        const score = links * 10 + modal;
        if (score > bestScore) {
          bestScore = score;
          best = d;
        }
      }
      if (!best || bestScore <= 0) return "";
      best.setAttribute("data-gk-post-dialog", "1");
      return "[data-gk-post-dialog=\"1\"]";
    }).catch(() => "");

    const dialog = marker ? page.locator(marker).first() : null;
    const inDialog = !!dialog && await dialog.isVisible().catch(() => false);
    const scope: Scope = inDialog && dialog ? dialog : page;
    const rootSelector = inDialog ? marker : undefined;
    if (inDialog && dialog) {
      report("loading", 0, maxComments, "Post opened as overlay dialog; scoping to dialog.");
      // Move mouse over the dialog so wheel/scroll events target it.
      await dialog.hover({ timeout: 1000 }).catch(() => {});
    }

    const scrollCommentsArea = async () => {
      if (inDialog) {
        await page.evaluate(() => {
          const dialog = document.querySelector('[data-gk-post-dialog="1"]') as HTMLElement | null;
          if (!dialog) return;
          const els = Array.from(dialog.querySelectorAll("div")) as HTMLElement[];
          let best: HTMLElement | null = null;
          let bestScore = 0;
          for (const el of els) {
            const style = window.getComputedStyle(el);
            const overflowY = style.overflowY;
            const scrollable = overflowY === "auto" || overflowY === "scroll" || el.scrollHeight > el.clientHeight + 120;
            if (!scrollable) continue;
            const score = el.scrollHeight - el.clientHeight;
            if (score > bestScore && el.clientHeight > 150) {
              bestScore = score;
              best = el;
            }
          }
          const target = best || dialog;
          target.scrollTop = target.scrollHeight;
        }).catch(() => {});
        await page.mouse.wheel(0, 1200).catch(() => {});
      } else {
        await page.evaluate(() => window.scrollBy(0, 900)).catch(() => {});
      }
    };

    // Make sure we're in the comments area.
    await scrollCommentsArea();
    await page.waitForTimeout(1000);

    report("preparing", 0, maxComments, "Preparing comments view…");
    await trySwitchToAllComments(page, scope, (m) => report("preparing", undefined, undefined, m));
    await page.waitForTimeout(1000);

    let lastCount = 0;
    let stableRounds = 0;
    const maxRounds = 40;

    for (let round = 0; round < maxRounds && stableRounds < 3; round++) {
      if (options.signal?.aborted) throw new Error("Aborted");

      await expandSeeMoreInComments(scope).catch(() => {});

      const moreComments = await clickLoadMoreComments(scope, page).catch(() => 0);

      let moreReplies = 0;
      if (includeReplies) {
        moreReplies = await clickLoadMoreReplies(scope, page).catch(() => 0);
      }

      // Scroll to trigger lazy loading (inside dialog when present).
      await scrollCommentsArea();
      await page.waitForTimeout(900);
      await scrollCommentsArea();
      await page.waitForTimeout(700);

      const current = await extractComments(page, includeReplies, rootSelector).catch(() => [] as FacebookComment[]);
      const count = current.length;

      if (maxComments && count >= maxComments) {
        report("collecting", count, maxComments, `Reached max comments limit (${maxComments}).`);
        break;
      }

      const gained = count - lastCount;
      if (gained <= 0 && moreComments === 0 && moreReplies === 0) {
        stableRounds++;
      } else {
        stableRounds = 0;
        lastCount = count;
      }

      report(
        "collecting",
        count,
        maxComments,
        `Round ${round + 1}/${maxRounds}: +${Math.max(0, gained)} comments · ${count} total${stableRounds > 0 ? ` · no new comments ${stableRounds}/3` : ""}${moreComments ? ` · loaded more comments (${moreComments})` : ""}${moreReplies ? ` · expanded replies (${moreReplies})` : ""}`
      );

      if (moreComments === 0 && moreReplies === 0 && gained <= 0) {
        await page.waitForTimeout(500);
      }
    }

    const comments = await extractComments(page, includeReplies, rootSelector);
    const limited = maxComments ? comments.slice(0, maxComments) : comments;

    await dumpHtml(page, "comments-scrape");

    report("done", limited.length, maxComments, `Finished: ${limited.length} comments extracted${includeReplies ? " (including replies)" : " (top-level only)"}${inDialog ? " (overlay dialog)" : ""}.`);
    return { comments: limited, postUrl: currentUrl || url };
  } finally {
    await page.close().catch(() => {});
  }
}
