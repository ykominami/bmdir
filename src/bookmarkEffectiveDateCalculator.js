/**
 * 要件「更新日時比較」の有効タイムスタンプ
 */

const EPOCH_MS = 0;

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isFiniteNonNegativeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * @param {chrome.bookmarks.BookmarkTreeNode} node ブックマーク（url あり）
 * @returns {number} ミリ秒
 */
export function getEffectiveUpdatedAt(node) {
  if (!node || node.url === undefined) {
    return EPOCH_MS;
  }

  const dmg = node.dateGroupModified;
  if (isFiniteNonNegativeNumber(dmg)) {
    return dmg;
  }

  const added = node.dateAdded;
  if (isFiniteNonNegativeNumber(added)) {
    return added;
  }

  return EPOCH_MS;
}
