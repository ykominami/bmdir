import { bookmarksGetSubTree } from "./chromePromises.js";
import {
  assertCopySafety,
  copyFolderSubtreeFoldersOnly,
  resolveOrCreateFolder,
  rollbackCreates,
} from "./folderCopyCore.js";
import { isFolderNode } from "./bookmarkTreeUtils.js";

/**
 * @typedef {{ signal?: AbortSignal }} CopyOpts
 */

/**
 * @typedef {{ ok: true } | { ok: false; message: string; aborted?: boolean; rolledBack?: boolean }} CopyResult
 */

/**
 * @param {string} sourceFolderId
 * @param {string} destinationFolderId
 * @param {CopyOpts} [options]
 * @returns {Promise<CopyResult>}
 */
export async function execute(sourceFolderId, destinationFolderId, options = {}) {
  const { signal } = options;

  /** @type {string[]} */
  const rollbackIds = [];

  try {
    await assertCopySafety(sourceFolderId, destinationFolderId);

    const srcRoots = await bookmarksGetSubTree(sourceFolderId);
    const srcRoot = srcRoots && srcRoots[0];
    if (!srcRoot || srcRoot.url) {
      return { ok: false, message: "コピー元がフォルダではありません。" };
    }

    const anchor = await resolveOrCreateFolder(
      destinationFolderId,
      srcRoot.title || "",
      rollbackIds,
      signal,
    );

    const foldersOnly = srcRoot.children
      ? srcRoot.children.filter((c) => isFolderNode(c))
      : [];

    for (const ch of foldersOnly) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      /** @type {chrome.bookmarks.BookmarkTreeNode | undefined} */
      let subtree = ch;
      try {
        const fresh = await bookmarksGetSubTree(ch.id);
        if (fresh && fresh[0]) {
          subtree = fresh[0];
        }
      } catch {
        //
      }
      if (subtree) {
        await copyFolderSubtreeFoldersOnly(subtree, anchor.id, {
          signal,
          rollbackIds,
        });
      }
    }

    return { ok: true };
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === "AbortError";
    await rollbackCreates(rollbackIds);
    return {
      ok: false,
      message: aborted ? "中断されました。" : String((e && e.message) || e),
      aborted,
      rolledBack: rollbackIds.length > 0,
    };
  }
}
