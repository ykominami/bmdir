import { diagnose, hasErrorLevel } from "./folderHierarchyDiagnostics.js";
import { maintain } from "./folderHierarchyMaintenance.js";
import { execute as copyAExecute } from "./folderOnlyCopyA.js";
import { execute as copyBExecute } from "./folderOnlyCopyB.js";

/**
 * @typedef {{
 *   setBusy: (v:boolean)=>void,
 *   setDiagnosticsText: (s:string)=>void,
 *   showAlert: (msg:string)=>void,
 * }} RunnerUiPort
 */

export class BookmarkFolderOperationRunner {
  /**
   * @param {RunnerUiPort} ui
   */
  constructor(ui) {
    this.ui = ui;
    /** @type {AbortController | null} */
    this.abortCtrl = null;
    /** @type {(()=>void) | null} */
    this.disposeDeadline = null;
    this.busy = false;
  }

  finishOp() {
    if (this.disposeDeadline) {
      this.disposeDeadline();
      this.disposeDeadline = null;
    }
    this.abortCtrl = null;
    this.busy = false;
    this.ui.setBusy(false);
  }

  /**
   * @returns {AbortSignal}
   */
  armDeadlineSignal() {
    if (this.disposeDeadline) {
      this.disposeDeadline();
      this.disposeDeadline = null;
    }
    const ctrl = new AbortController();
    this.abortCtrl = ctrl;
    const timer = window.setTimeout(() => {
      ctrl.abort();
    }, 60_000);
    this.disposeDeadline = () => {
      window.clearTimeout(timer);
    };
    return ctrl.signal;
  }

  /**
   * @param {{ sourceId:string|null; destId:string|null }} sel
   * @returns {Promise<string>}
   */
  async buildDiagnosticsPresentation(sel) {
    /** @type {string[]} */
    const lines = [];

    /**
     * @param {string} tag
     * @param {Awaited<ReturnType<typeof diagnose>>} reps
     */
    async function appendSection(tag, reps) {
      lines.push(tag);
      if (reps.length === 0) {
        lines.push("  （問題検出なし）");
      } else {
        for (const r of reps) {
          lines.push(`  [${r.level}] ${r.message}`);
        }
      }
      lines.push("");
    }

    if (sel.sourceId) {
      const reps = await diagnose(sel.sourceId, {});
      await appendSection("【コピー元】診断", reps);
    } else {
      lines.push("【コピー元】（未選択）", "");
      lines.push("");
    }

    if (sel.destId) {
      const reps = await diagnose(sel.destId, {});
      await appendSection("【コピー先】診断", reps);
    } else {
      lines.push("【コピー先】（未選択）", "");
      lines.push("");
    }

    return lines.join("\n").trimEnd();
  }

  /**
   * @param {{ sourceId:string|null; destId:string|null }} selSnapshot
   * @returns {Promise<void>}
   */
  async onOpenOrReady(selSnapshot) {
    try {
      const text = await this.buildDiagnosticsPresentation(selSnapshot);
      this.ui.setDiagnosticsText(text);
    } catch {
      //
    }
  }

  /**
   * @param {string|null} folderIdToMaintain
   * @param {string} emptyMessage
   * @param {{ sourceId:string|null; destId:string|null }} snap
   * @returns {Promise<void>}
   */
  async runMaintain(folderIdToMaintain, emptyMessage, snap) {
    if (!folderIdToMaintain) {
      this.ui.showAlert(emptyMessage);
      return;
    }

    if (this.busy) {
      return;
    }

    try {
      this.busy = true;
      this.ui.setBusy(true);
      const signal = this.armDeadlineSignal();

      const pre = await diagnose(folderIdToMaintain, { signal });
      if (hasErrorLevel(pre)) {
        this.ui.showAlert("同名フォルダなどのため保守できません。診断 error を解消してください。");
        await this.refreshLabels(snap);
        return;
      }

      await maintain(folderIdToMaintain, { signal });

      if (signal.aborted) {
        this.ui.showAlert("タイムアウトまたは中断しました。");
      }

      await this.refreshLabels(snap);
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === "AbortError";
      if (aborted) {
        this.ui.showAlert("タイムアウトまたは中断しました。");
      } else {
        this.ui.showAlert(String((e && /** @type {any} */ (e).message) || e));
      }
      await this.refreshLabels(snap);
    } finally {
      this.finishOp();
    }
  }

  /** @returns {Promise<void>} */
  async onClickMaintainSource(sourceId, destId) {
    return this.runMaintain(sourceId, "コピー元が選択されていません。", {
      sourceId,
      destId,
    });
  }

  /** @returns {Promise<void>} */
  async onClickMaintainDestination(sourceId, destId) {
    return this.runMaintain(destId, "コピー先が選択されていません。", {
      sourceId,
      destId,
    });
  }

  /**
   * @param {'A'|'B'} mode
   * @param {string|null} sourceId
   * @param {string|null} destId
   * @returns {Promise<void>}
   */
  async onClickRun(mode, sourceId, destId) {
    if (this.busy) {
      return;
    }
    if (!sourceId || !destId) {
      this.ui.showAlert("コピー元フォルダおよびコピー先フォルダの両方を選択してください。");
      return;
    }

    /** @type {{ sourceId:string; destId:string }} */
    const snap = { sourceId, destId };

    try {
      this.busy = true;
      this.ui.setBusy(true);
      const signal = this.armDeadlineSignal();

      const repSrc = await diagnose(sourceId, { signal });
      const repDst = await diagnose(destId, { signal });

      if (hasErrorLevel(repSrc) || hasErrorLevel(repDst)) {
        await this.refreshLabels(snap);
        this.ui.showAlert(
          "コピー元またはコピー先に診断 error があるため実行できません。",
        );
        return;
      }

      const result =
        mode === "A"
          ? await copyAExecute(sourceId, destId, { signal })
          : await copyBExecute(sourceId, destId, { signal });

      if (signal.aborted) {
        this.ui.showAlert("タイムアウトまたは中断しました。");
      } else if (!result.ok) {
        this.ui.showAlert(result.message || "コピーに失敗しました。");
      }

      await this.refreshLabels(snap);
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === "AbortError";
      if (aborted) {
        this.ui.showAlert("タイムアウトまたは中断しました。");
      } else {
        this.ui.showAlert(String((e && /** @type {any} */ (e).message) || e));
      }
      await this.refreshLabels(snap);
    } finally {
      this.finishOp();
    }
  }

  /**
   * @param {{ sourceId:string|null; destId:string|null }} snap
   */
  async refreshLabels(snap) {
    const text = await this.buildDiagnosticsPresentation(snap);
    this.ui.setDiagnosticsText(text);
  }

  onClickCancel() {
    if (this.abortCtrl) {
      this.abortCtrl.abort();
    }
    if (this.disposeDeadline) {
      this.disposeDeadline();
      this.disposeDeadline = null;
    }
    window.close();
  }
}
