import { bookmarksGetSubTree } from "./chromePromises.js";
import { buildIndexFromSubTree, isFolderNode, yieldToMainThread } from "./bookmarkTreeUtils.js";

/**
 * @typedef {{ level: 'error' | 'warning' | 'none'; message: string }} DiagnosticReport
 */

/**
 * @param {DiagnosticReport[]} reports
 */
export function hasErrorLevel(reports) {
  return reports.some((r) => r.level === "error");
}

/**
 * @param {chrome.bookmarks.BookmarkTreeNode[]} folders
 * @param {string} parentPath
 * @param {DiagnosticReport[]} out
 */
function reportDuplicateFolderGroups(folders, parentPath, out) {
  /** @type {Map<string, chrome.bookmarks.BookmarkTreeNode[]>} */
  const byTitle = new Map();
  for (const f of folders) {
    const t = f.title || "";
    const arr = byTitle.get(t);
    if (arr) {
      arr.push(f);
    } else {
      byTitle.set(t, [f]);
    }
  }
  for (const [title, group] of byTitle) {
    if (group.length <= 1) {
      continue;
    }
    const label = parentPath || "(選択フォルダ配下)";
    const names = group.map((g) => g.title || "").join(", ");
    out.push({
      level: "error",
      message: `[同名フォルダ] ${label} — 名前「${title}」が ${group.length} 件 (${names})`,
    });
  }
}

/**
 * @param {chrome.bookmarks.BookmarkTreeNode[]} bookmarks
 * @param {string} parentPath
 * @param {DiagnosticReport[]} out
 */
function reportBookmarkClusters(bookmarks, parentPath, out) {
  if (bookmarks.length === 0) {
    return;
  }

  const parentLabel = parentPath || "(選択フォルダ配下)";

  /** @type {Map<string, chrome.bookmarks.BookmarkTreeNode[]>} */
  const complete = new Map();
  for (const b of bookmarks) {
    const k = `${b.title || ""}\x00${b.url || ""}`;
    const g = complete.get(k);
    if (g) {
      g.push(b);
    } else {
      complete.set(k, [b]);
    }
  }
  for (const [, group] of complete) {
    if (group.length <= 1) {
      continue;
    }
    const titles = group.map((x) => x.title || "").join(", ");
    out.push({
      level: "warning",
      message: `[完全同一ブックマーク] ${parentLabel} — Titles: ${titles}`,
    });
  }

  /** @type {Map<string, chrome.bookmarks.BookmarkTreeNode[]>} */
  const byTitle = new Map();
  for (const b of bookmarks) {
    const t = b.title || "";
    const g = byTitle.get(t);
    if (g) {
      g.push(b);
    } else {
      byTitle.set(t, [b]);
    }
  }
  for (const [title, group] of byTitle) {
    if (group.length <= 1) {
      continue;
    }
    const urls = new Set(group.map((item) => item.url || ""));
    if (urls.size <= 1) {
      out.push({
        level: "none",
        message: "",
      });
    } else {
      const titles = group.map((x) => x.title || "").join(", ");
      out.push({
        level: "warning",
        message: `[同一タイトル（URLが複数）] ${parentLabel} — 「${title}」 — ${titles}`,
      });
    }
  }

  /** @type {Map<string, chrome.bookmarks.BookmarkTreeNode[]>} */
  const byUrl = new Map();
  for (const b of bookmarks) {
    const u = b.url || "";
    const g = byUrl.get(u);
    if (g) {
      g.push(b);
    } else {
      byUrl.set(u, [b]);
    }
  }
  for (const [url, group] of byUrl) {
    if (group.length <= 1 || !url) {
      continue;
    }
    const titles = new Set(group.map((item) => item.title || ""));
    if (titles.size <= 1) {
      out.push({
        level: "none",
        message: "",
      });
    } else {
      const titleList = [...titles].join(", ");
      out.push({
        level: "warning",
        message: `[同一URL（タイトルが複数）] ${parentLabel} — ${titleList} — ${url}`,
      });
    }
  }
}

/**
 * @param {string} rootFolderId
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<DiagnosticReport[]>}
 */
export async function diagnose(rootFolderId, options = {}) {
  const { signal } = options;
  const nodes = await bookmarksGetSubTree(rootFolderId);
  if (!nodes || nodes.length === 0) {
    return [];
  }
  const root = nodes[0];
  const index = buildIndexFromSubTree(root);
  /** @type {DiagnosticReport[]} */
  const out = [];

  /** @param {chrome.bookmarks.BookmarkTreeNode} node */
  async function visit(node) {
    if (signal?.aborted) {
      return;
    }
    await yieldToMainThread(signal);
    if (!node.children || node.children.length === 0) {
      return;
    }
    const { segments } = index.pathToFolder(node.id);
    const parentPath = segments.filter(Boolean).join("/");

    const folderKids = node.children.filter((c) => isFolderNode(c));
    reportDuplicateFolderGroups(folderKids, parentPath, out);

    const bookmarkKids = node.children.filter((c) => !!c.url);
    reportBookmarkClusters(bookmarkKids, parentPath, out);

    for (const kid of folderKids) {
      await visit(kid);
    }
  }

  try {
    await visit(root);
  } finally {
    index.clearMarks();
  }

  return out;
}
