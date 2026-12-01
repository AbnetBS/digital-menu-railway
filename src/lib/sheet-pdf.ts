/**
 * DOWNLOAD A PAYROLL SHEET AS PDF (owner, Nov 2026): "he doesnt always print
 * it he may download it and send it to the offices".
 *
 * The PDF is made from the SAME markup the Print button sends to the printer,
 * so the file looks like the paper. The sheet is copied into an off-screen
 * wrapper, the browser's print CSS rules are applied to that copy, and the
 * copy is rendered and saved. The copy is removed afterwards, even on error.
 *
 * Client only (uses the page's DOM). html2pdf.js is loaded when first needed.
 */

export interface SheetPdfOptions {
  /** The printable sheet element: `.print-sheet` (TIN) or `.cash-payroll-panel` (cash). */
  source: HTMLElement;
  /** Shell that the print rules expect: the TIN sheet, or the cash sheet in cash-print-mode. */
  shell: "tin" | "cash";
  filename: string;
  format: "a3" | "a4";
  orientation: "landscape" | "portrait";
}

const PAGE_PX: Record<string, { width: number }> = {
  "a3-landscape": { width: 1512 }, // 420 mm minus 2 x 10 mm margins at 96 dpi
  "a4-portrait": { width: 703 }, // 210 mm minus 2 x 12 mm margins
};

/** The print-only rules the page already has, read from the live stylesheets. */
function collectPrintRules(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // a cross-origin sheet cannot be read; it has no payroll rules anyway
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSMediaRule) || !/print/i.test(rule.conditionText)) continue;
      for (const child of Array.from(rule.cssRules)) {
        // @page is applied by the browser's print dialog only; leave it out here.
        if (child.cssText.startsWith("@page")) continue;
        parts.push(child.cssText);
      }
    }
  }
  return parts.join("\n");
}

export async function downloadSheetPdf(opts: SheetPdfOptions): Promise<void> {
  const key = `${opts.format}-${opts.orientation}`;
  const width = PAGE_PX[key]?.width ?? 1512;

  const styleEl = document.createElement("style");
  styleEl.setAttribute("data-sheet-pdf", "1");
  styleEl.textContent = collectPrintRules();
  document.head.appendChild(styleEl);

  // The copy: same ids and classes, so the print rules that are keyed on them still match.
  const shell = document.createElement("div");
  shell.id = "fana-payroll";
  if (opts.shell === "cash") shell.classList.add("cash-print-mode");
  shell.setAttribute("data-sheet-pdf", "1");
  shell.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;background:#fff;color:#000;`;
  shell.appendChild(opts.source.cloneNode(true));
  document.body.appendChild(shell);

  try {
    const { default: html2pdf } = await import("html2pdf.js");
    await html2pdf()
      .set({
        margin: opts.format === "a3" ? [10, 10, 10, 10] : [12, 12, 12, 12],
        filename: opts.filename,
        image: { type: "jpeg", quality: 0.95 },
        html2canvas: { scale: 2, backgroundColor: "#ffffff", useCORS: true, scrollX: 0, scrollY: 0, windowWidth: width },
        jsPDF: { unit: "mm", format: opts.format, orientation: opts.orientation },
      })
      .from(shell)
      .save();
  } finally {
    shell.remove();
    styleEl.remove();
  }
}

/** "payroll-2019-03-tin.pdf" style names, from the Ethiopian month key. */
export function payrollPdfName(period: string, kind: "tin" | "cash"): string {
  const safe = String(period || "month").replace(/[^0-9A-Za-z-]/g, "");
  return `payroll-${safe}-${kind}.pdf`;
}
