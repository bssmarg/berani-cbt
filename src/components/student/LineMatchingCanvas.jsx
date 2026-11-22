import React, { useState, useEffect, useRef } from 'react';

// ============================================================================
// KOMPONEN SOAL MENJODOHKAN INTERAKTIF (TARIK GARIS SVG + SENTUH HP/TABLET)
// ============================================================================
export default function LineMatchingCanvas({ question, value = {}, onChange }) {
  const containerRef = useRef(null);
  const leftDotRefs = useRef([]);
  const rightDotRefs = useRef([]);

  const [selectedLeft, setSelectedLeft] = useState(null);
  const [dragPos, setDragPos] = useState(null);
  const [lineCoords, setLineCoords] = useState([]);

  const [shuffledRight] = useState(() => {
    const arr = (question.pairs || []).map((p, idx) => ({ id: `r_${idx}`, text: p.right }));
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  });

  const recomputeLines = () => {
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const lines = [];

    (question.pairs || []).forEach((_, lIdx) => {
      const targetText = value[lIdx];
      if (!targetText) return;
      const rIdx = shuffledRight.findIndex((r) => r.text === targetText);
      const lEl = leftDotRefs.current[lIdx];
      const rEl = rightDotRefs.current[rIdx];
      if (lEl && rEl) {
        const lRect = lEl.getBoundingClientRect();
        const rRect = rEl.getBoundingClientRect();
        lines.push({
          lIdx,
          x1: lRect.left + lRect.width / 2 - cRect.left,
          y1: lRect.top + lRect.height / 2 - cRect.top,
          x2: rRect.left + rRect.width / 2 - cRect.left,
          y2: rRect.top + rRect.height / 2 - cRect.top,
        });
      }
    });
    setLineCoords(lines);
  };

  useEffect(() => {
    recomputeLines();
    const timer = setTimeout(recomputeLines, 150);
    window.addEventListener('resize', recomputeLines);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', recomputeLines);
    };
  }, [value, shuffledRight]);

  const handlePointerDownLeft = (lIdx, e) => {
    e.stopPropagation();
    setSelectedLeft(lIdx);
    const container = containerRef.current;
    const lEl = leftDotRefs.current[lIdx];
    if (container && lEl) {
      const cRect = container.getBoundingClientRect();
      const lRect = lEl.getBoundingClientRect();
      const startX = lRect.left + lRect.width / 2 - cRect.left;
      const startY = lRect.top + lRect.height / 2 - cRect.top;
      setDragPos({ x1: startX, y1: startY, x2: startX, y2: startY });
    }
  };

  const handlePointerMove = (e) => {
    if (selectedLeft === null || !dragPos || !containerRef.current) return;
    const cRect = containerRef.current.getBoundingClientRect();
    setDragPos((prev) => ({
      ...prev,
      x2: e.clientX - cRect.left,
      y2: e.clientY - cRect.top,
    }));
  };

  const connectLeftToRight = (lIdx, rightText) => {
    const updated = { ...value };
    Object.keys(updated).forEach((k) => {
      if (updated[k] === rightText) delete updated[k];
    });
    updated[lIdx] = rightText;
    onChange(updated);
    setSelectedLeft(null);
    setDragPos(null);
  };

  const handlePointerUpGlobal = (e) => {
    if (selectedLeft === null) return;
    const hitIdx = rightDotRefs.current.findIndex((el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      return (
        e.clientX >= rect.left - 24 &&
        e.clientX <= rect.right + 24 &&
        e.clientY >= rect.top - 18 &&
        e.clientY <= rect.bottom + 18
      );
    });
    if (hitIdx !== -1 && shuffledRight[hitIdx]) {
      connectLeftToRight(selectedLeft, shuffledRight[hitIdx].text);
    } else {
      setDragPos(null);
    }
  };

  const handleClickRight = (rightText) => {
    if (selectedLeft !== null) {
      connectLeftToRight(selectedLeft, rightText);
    }
  };

  const handleDisconnectLeft = (lIdx) => {
    const updated = { ...value };
    delete updated[lIdx];
    onChange(updated);
  };

  return (
    <div className="space-y-2.5 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-teal-50 border border-teal-200 px-3 py-2 rounded-xl text-xs text-teal-900">
        <span>
          <b>Cara Menjawab:</b> Klik / tarik garis dari titik <b>Kiri</b> ke titik pasangan <b>Kanan</b>.
        </span>
        {Object.keys(value).length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChange({});
              setSelectedLeft(null);
              setDragPos(null);
            }}
            className="text-rose-600 font-bold hover:underline"
          >
            Reset Semua Garis
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpGlobal}
        className="relative grid grid-cols-2 gap-8 sm:gap-14 py-2 touch-none"
      >
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
          {lineCoords.map((ln) => (
            <g key={ln.lIdx}>
              <line
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke="#0d9488"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <circle cx={ln.x1} cy={ln.y1} r="4" fill="#0f766e" />
              <circle cx={ln.x2} cy={ln.y2} r="4" fill="#0f766e" />
            </g>
          ))}
          {dragPos && (
            <line
              x1={dragPos.x1}
              y1={dragPos.y1}
              x2={dragPos.x2}
              y2={dragPos.y2}
              stroke="#6366f1"
              strokeWidth="3"
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
          )}
        </svg>

        <div className="space-y-3 z-20">
          {(question.pairs || []).map((pair, lIdx) => {
            const isConnected = Boolean(value[lIdx]);
            const isSelected = selectedLeft === lIdx;
            return (
              <div
                key={lIdx}
                onPointerDown={(e) => handlePointerDownLeft(lIdx, e)}
                className={`p-3 rounded-xl border-2 flex items-center justify-between gap-2 cursor-pointer transition ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50 shadow-sm'
                    : isConnected
                    ? 'border-teal-500 bg-teal-50/70'
                    : 'border-slate-200 bg-white hover:border-teal-400'
                }`}
              >
                <div className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">
                  <span className="font-bold text-slate-400 mr-1.5">{lIdx + 1}.</span>
                  {pair.left}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isConnected && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDisconnectLeft(lIdx);
                      }}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold"
                      title="Putus Garis"
                    >
                      ✕
                    </button>
                  )}
                  <span
                    ref={(el) => (leftDotRefs.current[lIdx] = el)}
                    className={`w-4 h-4 rounded-full border-2 transition ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-200 scale-125'
                        : isConnected
                        ? 'bg-teal-600 border-teal-200'
                        : 'bg-slate-200 border-slate-400'
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-3 z-20">
          {shuffledRight.map((rItem, rIdx) => {
            const isMatched = Object.values(value).includes(rItem.text);
            return (
              <div
                key={rItem.id}
                onClick={() => handleClickRight(rItem.text)}
                className={`p-3 rounded-xl border-2 flex items-center gap-2.5 cursor-pointer transition ${
                  isMatched
                    ? 'border-teal-500 bg-teal-50/70'
                    : selectedLeft !== null
                    ? 'border-indigo-300 bg-indigo-50/40 hover:border-indigo-600'
                    : 'border-slate-200 bg-white hover:border-teal-400'
                }`}
              >
                <span
                  ref={(el) => (rightDotRefs.current[rIdx] = el)}
                  className={`w-4 h-4 rounded-full border-2 shrink-0 transition ${
                    isMatched
                      ? 'bg-teal-600 border-teal-200'
                      : selectedLeft !== null
                      ? 'bg-indigo-500 border-indigo-200 animate-pulse'
                      : 'bg-slate-200 border-slate-400'
                  }`}
                />
                <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">
                  {rItem.text}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
