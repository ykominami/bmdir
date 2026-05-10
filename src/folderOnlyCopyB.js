import { bookmarksGetSubTree, bookmarksGetChildren } from "./chromePromises.js";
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

    const kids = await bookmarksGetChildren(sourceFolderId);
    const folderKids = kids.filter((c) => isFolderNode(c));
    if (folderKids.length === 0) {
      return { ok: true };
    }

    for (const child of folderKids) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      const anchor = await resolveOrCreateFolder(
        destinationFolderId,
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
