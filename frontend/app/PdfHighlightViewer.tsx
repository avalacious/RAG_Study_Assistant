"use client";

import { useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";

// Load PDF.js worker from CDN so Next.js doesn't need custom webpack config
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

type Props = {
  url: string;
  pageNumber: number;
  onExplain: (snippet: string) => void;
  onAddWeakSpot: (snippet: string) => void;
};

export default function PdfHighlightViewer({
  url,
  pageNumber,
  onExplain,
  onAddWeakSpot,
}: Props) {
  const [selectedText, setSelectedText] = useState("");
  const [popupPos, setPopupPos] = useState<{ x: number; y: number } | null>(null);

  const handleMouseUp = () => {
    const selection = window.getSelection();
    const text = selection?.toString().trim() || "";

    if (text.length > 3 && text.length < 400 && selection && selection.rangeCount > 0) {
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      setSelectedText(text);
      setPopupPos({ x: rect.left + rect.width / 2, y: rect.top - 10 });
    } else {
      setSelectedText("");
      setPopupPos(null);
    }
  };

  return (
    <div
      onMouseUp={handleMouseUp}
      className="relative flex-1 overflow-auto bg-[#F3F1EB] p-3 flex justify-center"
    >
      {/* Floating popup right above the highlighted text */}
      {selectedText && popupPos && (
        <div
          style={{
            position: "fixed",
            left: `${popupPos.x}px`,
            top: `${Math.max(popupPos.y, 60)}px`,
            transform: "translate(-50%, -100%)",
          }}
          className="z-50 flex items-center gap-1.5 rounded-xl border border-[#C9DDD5] bg-white px-2 py-1.5 shadow-lg"
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onExplain(selectedText);
              setSelectedText("");
              setPopupPos(null);
              window.getSelection()?.removeAllRanges();
            }}
            className="rounded-lg bg-[#2F5D50] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#264D42]"
          >
            Explain this
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onAddWeakSpot(selectedText);
              setSelectedText("");
              setPopupPos(null);
              window.getSelection()?.removeAllRanges();
            }}
            className="rounded-lg bg-[#FCF2DD] border border-[#EDD8AB] px-2.5 py-1 text-[11px] font-semibold text-[#9E6B1E]"
          >
            + Weak Spot
          </button>
        </div>
      )}

      <Document
        file={url}
        loading={<p className="text-xs text-[#707570] py-10">Loading PDF page...</p>}
        error={<p className="text-xs text-red-600 py-10">Could not load PDF.</p>}
      >
        <Page
          pageNumber={pageNumber}
          width={480}
          renderTextLayer={true}
          renderAnnotationLayer={true}
          className="shadow-md rounded-md overflow-hidden"
        />
      </Document>
    </div>
  );
}