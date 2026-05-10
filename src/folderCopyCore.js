import {
  bookmarksCreate,
  bookmarksGetChildren,
  bookmarksGetSubTree,
  bookmarksRemoveTree,
} from "./chromePromises.js";
import { isFolderNode, yieldToMainThread } from "./bookmarkTreeUtils.js";

/**
 * @param {AbortSignal | undefined} signal
 */
function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
}

/**
 * @param {string} rootId
 * @returns {Promise<Set<string>>}
 */
export async function collectSubtreeIds(rootId) {
  const nodes = await bookmarksGetSubTree(rootId);
  const out = new Set();
  /** @param {chrome.bookmarks.BookmarkTreeNode} n */
  function walk(n) {
    out.add(n.id);
    if (n.children) {
      for (const c of n.children) {
        walk(c);
      }
    }
  }
  if (nodes[0]) {
    walk(nodes[0]);
  }
  return out;
}

/**
 * @param {string} sourceFolderId
 * @param {string} destinationFolderId
 */
export async function assertCopySafety(sourceFolderId, destinationFolderId) {
  if (sourceFolderId === destinationFolderId) {
    throw new Error("コピー元とコピー先が同じです。");
  }
  const srcSet = await collectSubtreeIds(sourceFolderId);
  if (srcSet.has(destinationFolderId)) {
    throw new Error("コピー先がコピー元ツリーの子孫になっています。実行できません。");
  }
  const destSet = await collectSubtreeIds(destinationFolderId);
  if (destSet.has(sourceFolderId)) {
    throw new Error("コピー元がコピー先ツリーの子孫になっています。実行できません。");
  }
}

/**
 * @param {string[]} rollbackIds
 */
export async function rollbackCreates(rollbackIds) {
  for (let i = rollbackIds.length - 1; i >= 0; i -= 1) {
    const id = rollbackIds[i];
    try {
      await bookmarksRemoveTree(id);
    } catch {
      //
    }
  }
}

/**
 * @param {string} parentId
 * @param {string} title
 * @param {string[]} rollbackStack
 * @param {AbortSignal | undefined} signal
 */
export async function resolveOrCreateFolder(parentId, title, rollbackStack, signal) {
  throwIfAborted(signal);
  const kids = await bookmarksGetChildren(parentId);
  const found = kids.find((c) => isFolderNode(c) && (c.title || "") === (title || ""));
  if (found) {
    return found;
  }
  const created = await bookmarksCreate({ parentId, title });
  rollbackStack.push(created.id);
  return created;
}

/**
 * folderNode 自身の直下のフォルダ階層のみ destParent に再帰コピー（ブックマーク無視）。
 * @param {chrome.bookmarks.BookmarkTreeNode} folderNode
 * @param {string} destParentId
 * @param {{ signal?: AbortSignal; rollbackIds: string[] }} opts
 */
export async function copyFolderSubtreeFoldersOnly(folderNode, destParentId, opts) {
  const { signal, rollbackIds } = opts;
  throwIfAborted(signal);

  /** @type {chrome.bookmarks.BookmarkTreeNode[]} */
  const kidsRaw = folderNode.children || [];

  /** @type {chrome.bookmarks.BookmarkTreeNode[]} */
  const folderKidsOnly = [];

  kidsRaw.forEach((c) => {
    if (!c.url) {
      folderKidsOnly.push(c);
    }
  });

  for (const child of folderKidsOnly) {
    throwIfAborted(signal);
    const created = await resolveOrCreateFolder(
      destParentId,
      child.title || "",
      rollbackIds,
      signal,
    );

    /** @type {chrome.bookmarks.BookmarkTreeNode | undefined} */
    let subtree = child;
    try {
      const fresh = await bookmarksGetSubTree(child.id);
      if (fresh && fresh[0]) {
        subtree = fresh[0];
      }
    } catch {
      //
    }

    await copyFolderSubtreeFoldersOnly(subtree, created.id, opts);
    await yieldToMainThread(signal);
  }
}
