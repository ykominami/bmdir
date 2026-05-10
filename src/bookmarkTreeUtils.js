/**
 * ブックマークツリー走査・パス文字列のユーティリティ
 */

/** @param {chrome.bookmarks.BookmarkTreeNode} node */
export function isFolderNode(node) {
  return !node.url;
}

/**
 * 表示用: ルート相当の先頭 / を付けない階層パス（フォルダ名を / で連結）
 * @param {chrome.bookmarks.BookmarkTreeNode[]} pathNodes ルートから対象フォルダまで（ルートは含めてもスキップする）
 */
export function formatPathForDisplay(pathNodes) {
  const names = pathNodes
    .filter((n) => n.id !== "0" && n.id !== "1")
    .map((n) => n.title || "");
  return names.join("/");
}

/**
 * 診断メッセージ用: 内部でも / 連結で統一（先頭スラッシュ無しでも可）
 * @param {string[]} segments
 */
export function joinPathSegments(segments) {
  return segments.filter(Boolean).join("/");
}

/** @returns {Iterable<chrome.bookmarks.BookmarkTreeNode>} */
export function walkPreOrderRoots(roots, signal) {
  /** @type {chrome.bookmarks.BookmarkTreeNode[]} */
  const stack = [...roots].reverse();
  function* gen() {
    while (stack.length) {
      if (signal?.aborted) {
        return;
      }
      const n = stack.pop();
      if (!n) {
        continue;
      }
      yield n;
      if (n.children && n.children.length) {
        for (let i = n.children.length - 1; i >= 0; i -= 1) {
          stack.push(n.children[i]);
        }
      }
    }
  }
  return gen();
}

/**
 * パス構築: subTree のルートから各ノードまでの親連鎖を map で持つために、
 * traverse で parent を付与する代わりに id->node と getPath を提供。
 * @param {chrome.bookmarks.BookmarkTreeNode} subTreeRoot
 */
export function buildIndexFromSubTree(subTreeRoot) {
  /** @type {Map<string, chrome.bookmarks.BookmarkTreeNode>} */
  const byId = new Map();

  /** @param {chrome.bookmarks.BookmarkTreeNode} n */
  /** @param {string | undefined} parentId */
  function visit(n, parentId) {
    byId.set(n.id, n);
    if (parentId !== undefined && parentId !== n.id) {
      n.__parentId = parentId;
    }
    if (n.children) {
      for (const c of n.children) {
        visit(c, n.id);
      }
    }
  }

  visit(subTreeRoot, undefined);

  /**
   * @param {string} id
   * @returns {{ nodes: chrome.bookmarks.BookmarkTreeNode[], segments: string[] }}
   */
  function pathToFolder(id) {
    const nodes = [];
    const segments = [];
    let cur = byId.get(id);
    let steps = 0;
    while (cur && steps < 200000) {
      steps += 1;
      nodes.unshift(cur);
      segments.unshift(cur.title || "");
      const pid =
        typeof cur.__parentId === "string" ? cur.__parentId : undefined;
      if (!pid) {
        break;
      }
      cur = byId.get(pid);
    }
    return { nodes, segments };
  }

  return {
    byId,
    pathToFolder,
    clearMarks: () => {
      for (const n of byId.values()) {
        delete n.__parentId;
      }
    },
  };
}

/** @returns {Promise<void>} */
export async function yieldToMainThread(signal) {
  if (signal?.aborted) {
    return;
  }
  await new Promise((resolve) => {
    if (typeof scheduler !== "undefined" && typeof scheduler.postTask === "function") {
      scheduler.postTask(() => resolve(undefined), { priority: "background" }).catch(() => resolve(undefined));
    } else if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve(undefined));
    } else {
      setTimeout(resolve, 0);
    }
  });
}
