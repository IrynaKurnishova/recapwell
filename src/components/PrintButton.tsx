"use client";

/** Opens the browser's print dialog; "Save as PDF" is one of its destinations. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-secondary px-3 py-1.5 text-sm">
      Print / Save as PDF
    </button>
  );
}
