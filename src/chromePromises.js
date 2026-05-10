/**
 * chrome.bookmarks コールバック API の薄い Promise ラッパ
 */

/** @returns {Promise<chrome.bookmarks.BookmarkTreeNode[]>} */
export function bookmarksGetSubTree(id) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getSubTree(id, (nodes) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve(nodes);
    });
  });
}

/** @returns {Promise<chrome.bookmarks.BookmarkTreeNode[]>} */
export function bookmarksGetTree() {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getTree((nodes) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve(nodes);
    });
  });
}

/** @returns {Promise<chrome.bookmarks.BookmarkTreeNode[]>} */
export function bookmarksGetChildren(parentId) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getChildren(parentId, (nodes) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve(nodes);
    });
  });
}

/**
 * @param {chrome.bookmarks.BookmarkCreateArg} bookmark
 * @returns {Promise<chrome.bookmarks.BookmarkTreeNode>}
 */
export function bookmarksCreate(bookmark) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.create(bookmark, (node) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve(node);
    });
  });
}

/** @returns {Promise<chrome.bookmarks.BookmarkTreeNode>} */
export function bookmarksUpdate(id, changes) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.update(id, changes, (node) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve(node);
    });
  });
}

/** @returns {Promise<void>} */
export function bookmarksRemove(id) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.remove(id, () => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve();
    });
  });
}

/** @returns {Promise<void>} */
export function bookmarksRemoveTree(id) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.removeTree(id, () => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve();
    });
  });
}

/** @returns {Promise<chrome.bookmarks.BookmarkTreeNode>} */
export function bookmarksMove(id, destination) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.move(id, destination, (node) => {
      const err = chrome.runtime.lastError;
      if (err) {
        reject(new Error(err.message));
        return;
      }
      resolve(node);
    });
  });
}
