import { bookmarksGetTree } from "./chromePromises.js";
import { BookmarkFolderOperationRunner } from "./bookmarkFolderOperationRunner.js";

export class BookmarkFolderPopupUI {
  constructor() {
    /** @type {string | null} */
    this.sourceId = null;
    /** @type {string | null} */
    this.destId = null;
    this.sourceTitle = "";
    this.destTitle = "";

    this.operationLocked = false;

    this.fieldSource = /** @type {HTMLInputElement} */ (
      document.getElementById("field-source")
    );
    this.fieldDest = /** @type {HTMLInputElement} */ (
      document.getElementById("field-destination")
    );
    this.messagePanel = /** @type {HTMLDivElement} */ (
      document.getElementById("message-panel")
    );
    this.treeRoot = /** @type {HTMLDivElement} */ (
      document.getElementById("folder-tree")
    );
    /** @type {NodeListOf<HTMLInputElement>} */
    this.targetRadios = document.querySelectorAll(
      'input[name="displayTarget"]',
    );
    /** @type {NodeListOf<HTMLInputElement>} */
    this.copyModeRadios = document.querySelectorAll('input[name="copyMode"]');
    /** @type {HTMLButtonElement} */
    this.btnMaintainSource = /** @type {HTMLButtonElement} */ (
      document.getElementById("btn-maintain-source")
    );
    /** @type {HTMLButtonElement} */
    this.btnMaintainDest = /** @type {HTMLButtonElement} */ (
      document.getElementById("btn-maintain-dest")
    );
    /** @type {HTMLButtonElement} */
    this.btnRun = /** @type {HTMLButtonElement} */ (
      document.getElementById("btn-run")
    );
    /** @type {HTMLButtonElement} */
    this.btnCancel = /** @type {HTMLButtonElement} */ (
      document.getElementById("btn-cancel")
    );

    /** @type {ReturnType<typeof setTimeout> | null} */
    this.diagTimer = null;

    this.runner = new BookmarkFolderOperationRunner({
      setBusy: (v) => this.setBusy(v),
      setDiagnosticsText: (s) => this.setDiagnosticsText(s),
      showAlert: (msg) => window.alert(msg),
    });
  }

  snapshot() {
    return { sourceId: this.sourceId, destId: this.destId };
  }

  /** @param {boolean} v */
  setBusy(v) {
    this.operationLocked = v;
    this.btnMaintainSource.disabled = v;
    this.btnMaintainDest.disabled = v;
    this.btnRun.disabled = v;
    this.btnCancel.disabled = false;
    this.targetRadios.forEach((r) => {
      r.disabled = v;
    });
    this.copyModeRadios.forEach((r) => {
      r.disabled = v;
    });
  }

  /** @param {string} text */
  setDiagnosticsText(text) {
    this.messagePanel.textContent = text;
  }

  /** @returns {Promise<void>} */
  async reloadTree() {
    const tree = await bookmarksGetTree();
    this.renderTree(tree);
    this.applySelectionStyles();
  }

  /** @returns {'source'|'destination'} */
  currentDisplayTarget() {
    for (const r of this.targetRadios) {
      if (r.checked) {
        return /** @type {'source'|'destination'} */ (r.value);
      }
    }
    return "source";
  }

  /** @returns {'A'|'B'} */
  currentCopyMode() {
    for (const r of this.copyModeRadios) {
      if (r.checked) {
        return /** @type {'A'|'B'} */ (r.value);
      }
    }
    return "B";
  }

  scheduleDiagnosticsRefresh() {
    if (this.diagTimer) {
      clearTimeout(this.diagTimer);
    }
    this.diagTimer = window.setTimeout(async () => {
      this.diagTimer = null;
      try {
        await this.runner.refreshLabels(this.snapshot());
      } catch {
        //
      }
    }, 250);
  }

  /**
   * @param {chrome.bookmarks.BookmarkTreeNode[]} roots
   */
  renderTree(roots) {
    this.treeRoot.textContent = "";
    for (const r of roots) {
      const frag = this.renderFolderNode(r, 0);
      if (frag) {
        this.treeRoot.appendChild(frag);
      }
    }
  }

  /**
   * @param {chrome.bookmarks.BookmarkTreeNode} node
   * @param {number} depth
   * @returns {HTMLDivElement | null}
   */
  renderFolderNode(node, depth) {
    if (node.url) {
      return null;
    }

    /** @type {chrome.bookmarks.BookmarkTreeNode[]} */
    const folderChildren =
      node.children?.filter((c) => !c.url) ??
      [];

    const row = document.createElement("div");
    row.className = "tree-item";
    row.style.paddingLeft = `${depth * 12}px`;
    row.dataset.folderId = node.id;
    row.textContent = node.title || "";

    row.addEventListener("click", (evt) => {
      evt.stopPropagation();
      if (this.operationLocked) {
        return;
      }

      if (this.currentDisplayTarget() === "source") {
        this.sourceId = node.id;
        this.sourceTitle = node.title || "";
        this.fieldSource.value = this.sourceTitle;
      } else {
        this.destId = node.id;
        this.destTitle = node.title || "";
        this.fieldDest.value = this.destTitle;
      }

      this.applySelectionStyles();
      this.scheduleDiagnosticsRefresh();
    });

    const wrap = document.createElement("div");
    wrap.appendChild(row);

    for (const fc of folderChildren) {
      const nested = this.renderFolderNode(fc, depth + 1);
      if (nested) {
        wrap.appendChild(nested);
      }
    }

    return wrap;
  }

  applySelectionStyles() {
    /** @type {NodeListOf<HTMLDivElement>} */
    const rows = this.treeRoot.querySelectorAll(".tree-item[data-folder-id]");
    rows.forEach((row) => {
      const id = row.dataset.folderId || "";
      const on =
        (!!this.sourceId && id === this.sourceId) ||
        (!!this.destId && id === this.destId);
      row.classList.toggle("selected", on);
    });
  }

  /** @returns {Promise<void>} */
  async init() {
    this.fieldSource.value = "";
    this.fieldDest.value = "";

    this.btnMaintainSource.addEventListener("click", async () => {
      await this.runner.onClickMaintainSource(this.sourceId, this.destId);
      await this.reloadTree();
    });

    this.btnMaintainDest.addEventListener("click", async () => {
      await this.runner.onClickMaintainDestination(this.sourceId, this.destId);
      await this.reloadTree();
    });

    this.btnRun.addEventListener("click", async () => {
      const mode = this.currentCopyMode();
      await this.runner.onClickRun(mode, this.sourceId, this.destId);
      await this.reloadTree();
    });

    this.btnCancel.addEventListener("click", () => {
      this.runner.onClickCancel();
    });

    this.targetRadios.forEach((r) => {
      r.addEventListener("change", () => {
        this.applySelectionStyles();
      });
    });

    await this.reloadTree();
    await this.runner.onOpenOrReady(this.snapshot());
  }
}
