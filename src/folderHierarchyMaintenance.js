import { getEffectiveUpdatedAt } from "./bookmarkEffectiveDateCalculator.js";
import {
  bookmarksGetChildren,
  bookmarksMove,
  bookmarksRemove,
  bookmarksUpdate,
} from "./chromePromises.js";
import { isFolderNode, yieldToMainThread } from "./bookmarkTreeUtils.js";

/**
 * @param {string[]} titles
 * @returns {Set<number>}
 */
function collectUsedSuffixNumbers(titles) {
  const used = new Set();
  const re = /-(\d+)$/;
  for (const t of titles) {
    const m = String(t).match(re);
    if (m) {
      used.add(parseInt(m[1], 10));
    }
  }
  return used;
}

/**
 * @param {Set<number>} used
 * @returns {number}
 */
function allocateMinPositive(used) {
  let n = 1;
  while (used.has(n)) {
    n += 1;
  }
  used.add(n);
  return n;
}

/**
 * @param {AbortSignal | undefined} signal
 */
function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
}

/**
 * @param {string} parentId
 * @param {AbortSignal | undefined} signal
 */
async function mergeDuplicateFoldersAtParent(parentId, signal) {
  const children = await bookmarksGetChildren(parentId);
  const folders = children.filter((c) => isFolderNode(c));
  /** @type {Map<string, chrome.bookmarks.BookmarkTreeNode[]>} */
  const groups = new Map();
  for (const f of folders) {
    const t = f.title || "";
    const arr = groups.get(t);
    if (arr) {
      arr.push(f);
    } else {
      groups.set(t, [f]);
    }
  }

  for (const [, arr] of groups) {
    if (arr.length < 2) {
      continue;
    }
    const survivor = arr[0];
    const dups = arr.slice(1);
    for (const dup of dups) {
      throwIfAborted(signal);
      let moving = await bookmarksGetChildren(dup.id);
      while (moving.length > 0) {
        throwIfAborted(signal);
        const batch = [...moving];
        moving = [];
        for (const c of batch) {
          await bookmarksMove(c.id, { parentId: survivor.id });
          await yieldToMainThread(signal);
        }
      }
      await bookmarksRemove(dup.id);
      await yieldToMainThread(signal);
    }
  }
}

/**
 * @param {AbortSignal | undefined} signal
 * @param {{node:chrome.bookmarks.BookmarkTreeNode; index:number}[]} group
 */
async function dedupeCompleteGroup(signal, group) {
  let best = group[0];
  for (const item of group) {
    const da = getEffectiveUpdatedAt(item.node);
    const db = getEffectiveUpdatedAt(best.node);
    if (da > db) {
      best = item;
    } else if (da === db && item.index < best.index) {
      best = item;
    }
  }
  for (const item of group) {
    if (item.node.id !== best.node.id) {
      throwIfAborted(signal);
      await bookmarksRemove(item.node.id);
      await yieldToMainThread(signal);
    }
  }
}

/**
 * @param {string} parentId
 * @param {AbortSignal | undefined} signal
 */
async function processBookmarksAtParent(parentId, signal) {
  let children = await bookmarksGetChildren(parentId);
  /** @type {{node:chrome.bookmarks.BookmarkTreeNode; index:number}[]} */
  const indexed = [];
  children.forEach((node, index) => {
    if (!node.url) {
      return;
    }
    indexed.push({ node, index });
  });

  /** @type {Map<string, typeof indexed>} */
  const compMap = new Map();
  for (const it of indexed) {
    const key = `${it.node.title || ""}\x00${it.node.url || ""}`;
    const arr = compMap.get(key);
    if (arr) {
      arr.push(it);
    } else {
      compMap.set(key, [it]);
    }
  }

  for (const g of compMap.values()) {
    if (g.length <= 1) {
      continue;
    }
    await dedupeCompleteGroup(signal, g);
  }

  children = await bookmarksGetChildren(parentId);
  indexed.length = 0;
  children.forEach((node, index) => {
    if (!node.url) {
      return;
    }
    indexed.push({ node, index });
  });

  /** @type {Map<string, typeof indexed>} */
  const byTitle = new Map();
  for (const it of indexed) {
    const t = it.node.title || "";
    const arr = byTitle.get(t);
    if (arr) {
      arr.push(it);
    } else {
      byTitle.set(t, [it]);
    }
  }

  for (const [title, group] of byTitle) {
    if (group.length <= 1) {
      continue;
    }
    const urls = new Set(group.map((g) => g.node.url || ""));
    if (urls.size <= 1) {
      continue;
    }

    let best = group[0];
    for (const item of group) {
      const da = getEffectiveUpdatedAt(item.node);
      const db = getEffectiveUpdatedAt(best.node);
      if (da > db) {
        best = item;
      } else if (da === db && item.index < best.index) {
        best = item;
      }
    }

    const orderedLosers = group
      .filter((item) => item.node.id !== best.node.id)
      .slice()
      .sort((a, b) => a.index - b.index);

    async function bookmarkTitlesSnapshot() {
      const sibs = await bookmarksGetChildren(parentId);
      return sibs.filter((x) => !!x.url).map((x) => x.title || "");
    }

    for (const item of orderedLosers) {
      throwIfAborted(signal);
      const titleSnap = await bookmarkTitlesSnapshot();
      const used = collectUsedSuffixNumbers(titleSnap);
      const n = allocateMinPositive(used);
      await bookmarksUpdate(item.node.id, {
        title: `${title}-${n}`,
      });
      await yieldToMainThread(signal);
    }
  }
}

/**
 * @param {string} folderId
 * @param {AbortSignal | undefined} signal
 */
async function maintainFolderRecursive(folderId, signal) {
  throwIfAborted(signal);
  const children = await bookmarksGetChildren(folderId);
  const folderKids = children.filter((c) => isFolderNode(c));
  for (const fk of folderKids) {
    await maintainFolderRecursive(fk.id, signal);
  }
  await mergeDuplicateFoldersAtParent(folderId, signal);
  await processBookmarksAtParent(folderId, signal);
}

/**
 * @param {string} rootFolderId
 * @param {{ signal?: AbortSignal }} [options]
 */
export async function maintain(rootFolderId, options = {}) {
  const { signal } = options;
  await maintainFolderRecursive(rootFolderId, signal);
}
