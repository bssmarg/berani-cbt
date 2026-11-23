import React, { useState, useEffect, useRef, useCallback } from 'react';
import { RotateCcw } from 'lucide-react';

export default function LineMatchingCanvas({ question, leftAnswerPool, valueObj = {}, onChange }) {
  const containerRef = useRef(null);
  const leftDotRefs = useRef([]);
  const rightDotRefs = useRef([]);

  const [lines, setLines] = useState([]);
  const [draggingLeftIdx, setDraggingLeftIdx] = useState(null);
  const [pointerPos, setPointerPos] = useState(null);
  const [selectedLeftIdx, setSelectedLeftIdx] = useState(null);

  const pairs = question.pairs || [];
  const rightAnswerPool = leftAnswerPool;
  const LINE_COLORS = ['#0d9488', '#4f46e5', '#d97706', '#db2777', '#059669', '#7c3aed', '#2563eb', '#e11d48'];

  const recalculateLines = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const newLines = [];

    pairs.forEach((_, leftIdx) => {
      const chosenRightText = valueObj[leftIdx];
      if (!chosenRightText) return;
      const rightIdx = rightAnswerPool.findIndex((txt) => txt === chosenRightText);
      if (rightIdx === -1) return;

      const leftEl = leftDotRefs.current[leftIdx];
      const rightEl = rightDotRefs.current[rightIdx];
      if (leftEl && rightEl) {
        const lRect = leftEl.getBoundingClientRect();
        const rRect = rightEl.getBoundingClientRect();
        newLines.push({
          leftIdx,
          rightIdx,
          x1: lRect.left + lRect.width / 2 - cRect.left,
          y1: lRect.top + lRect.height / 2 - cRect.top,
          x2: rRect.left + rRect.width / 2 - cRect.left,
          y2: rRect.top + rRect.height / 2 - cRect.top,
          color: LINE_COLORS[leftIdx % LINE_COLORS.length],
        });
      }
    });

    setLines(newLines);
  }, [pairs, valueObj, rightAnswerPool]);

  useEffect(() => {
    recalculateLines();
    window.addEventListener('resize', recalculateLines);
    return () => window.removeEventListener('resize', recalculateLines);
  }, [recalculateLines]);

  useEffect(() => {
    if (draggingLeftIdx === null) return;

    const handleGlobalMove = (e) => {
      if (!containerRef.current) return;
      const cRect = containerRef.current.getBoundingClientRect();
      setPointerPos({
        x: e.clientX - cRect.left,
        y: e.clientY - cRect.top,
      });
    };

    const handleGlobalUp = (e) => {
      const hitEl = document.elementFromPoint(e.clientX, e.clientY);
      const rightCard = hitEl?.closest('[data-right-idx]');
      if (rightCard) {
        const rightIdx = Number(rightCard.getAttribute('data-right-idx'));
        const chosenText = rightAnswerPool[rightIdx];
        if (chosenText) {
          onChange({ ...valueObj, [draggingLeftIdx]: chosenText });
          setSelectedLeftIdx(null);
        }
      }
      setDraggingLeftIdx(null);
      setPointerPos(null);
    };

    window.addEventListener('pointermove', handleGlobalMove);
    window.addEventListener('pointerup', handleGlobalUp);
    window.addEventListener('pointercancel', handleGlobalUp);

    return () => {
      window.removeEventListener('pointermove', handleGlobalMove);
      window.removeEventListener('pointerup', handleGlobalUp);
      window.removeEventListener('pointercancel', handleGlobalUp);
    };
  }, [draggingLeftIdx, rightAnswerPool, onChange, valueObj]);

  const startDragFromLeftDot = (e, leftIdx) => {
    e.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    setDraggingLeftIdx(leftIdx);
    setSelectedLeftIdx(leftIdx);
    setPointerPos({
      x: e.clientX - cRect.left,
      y: e.clientY - cRect.top,
    });
  };

  const handleLeftItemClick = (leftIdx) => {
    setSelectedLeftIdx((prev) => (prev === leftIdx ? null : leftIdx));
  };

  const handleRightItemClick = (rightIdx) => {
    if (selectedLeftIdx === null) return;
    const chosenText = rightAnswerPool[rightIdx];
    onChange({ ...valueObj, [selectedLeftIdx]: chosenText });
    setSelectedLeftIdx(null);
  };

  const removeConnection = (leftIdx) => {
    const updated = { ...valueObj };
    delete updated[leftIdx];
    onChange(updated);
  };

  let activeDragStart = null;
  if (draggingLeftIdx !== null && containerRef.current && leftDotRefs.current[draggingLeftIdx]) {
    const cRect = containerRef.current.getBoundingClientRect();
    const lRect = leftDotRefs.current[draggingLeftIdx].getBoundingClientRect();
    activeDragStart = {
      x: lRect.left + lRect.width / 2 - cRect.left,
      y: lRect.top + lRect.height / 2 - cRect.top,
    };
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-teal-50/80 border border-teal-200 px-3.5 py-2.5 rounded-xl text-xs text-teal-900">
        <span>
          💡 <b>Cara Menjawab:</b> Seret <b>titik bulat</b> dari Pernyataan (Kiri) ke Jawaban (Kanan), atau cukup <b>ketuk kotak Pernyataan lalu ketuk kotak Jawaban</b>.
        </span>
        {Object.keys(valueObj).length > 0 && (
          <button
            type="button"
            onClick={() => onChange({})}
            className="px-2.5 py-1 bg-white border border-teal-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 rounded-lg font-bold inline-flex items-center gap-1 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Garis</span>
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        className="relative grid grid-cols-2 gap-10 sm:gap-24 py-2 px-1"
      >
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible">
          {lines.map((ln) => (
            <g
              key={ln.leftIdx}
              onClick={() => removeConnection(ln.leftIdx)}
              className="pointer-events-auto cursor-pointer group"
            >
              <line x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} stroke="transparent" strokeWidth="18" />
              <line
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke={ln.color}
                strokeWidth="3.5"
                strokeLinecap="round"
                className="group-hover:stroke-rose-600 transition-colors"
              />
            </g>
          ))}

          {activeDragStart && pointerPos && (
            <line
              x1={activeDragStart.x}
              y1={activeDragStart.y}
              x2={pointerPos.x}
              y2={pointerPos.y}
              stroke="#0d9488"
              strokeWidth="3"
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
          )}
        </svg>

        <div className="space-y-3 z-20">
          <div className="text-center text-[11px] font-extrabold uppercase tracking-wider text-teal-700 bg-teal-50 py-1.5 rounded-lg border border-teal-100">
            Pernyataan / Soal
          </div>
          {pairs.map((pair, lIdx) => {
            const isConnected = Boolean(valueObj[lIdx]);
            const isSelected = selectedLeftIdx === lIdx || draggingLeftIdx === lIdx;
            const color = LINE_COLORS[lIdx % LINE_COLORS.length];

            return (
              <div
                key={lIdx}
                onClick={() => handleLeftItemClick(lIdx)}
                style={isConnected ? { borderColor: color } : undefined}
                className={`relative p-3 sm:p-3.5 pr-5 rounded-2xl border-2 bg-white shadow-sm transition cursor-pointer flex items-center min-h-[56px] ${
                  isSelected
                    ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-200'
                    : isConnected
                    ? 'bg-slate-50/90'
                    : 'border-slate-200 hover:border-teal-400'
                }`}
              >
                <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">{pair.left}</span>

                <div
                  onPointerDown={(e) => startDragFromLeftDot(e, lIdx)}
                  className="absolute -right-[22px] top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing z-30"
                  title="Tarik garis dari titik ini"
                >
                  <span
                    ref={(el) => (leftDotRefs.current[lIdx] = el)}
                    style={isConnected ? { backgroundColor: color, borderColor: color } : undefined}
                    className={`w-4 h-4 rounded-full border-2 bg-white shadow-sm transition ${
                      isSelected ? 'border-teal-600 bg-teal-600 scale-125' : !isConnected ? 'border-teal-600' : ''
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-3 z-20">
          <div className="text-center text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 bg-indigo-50 py-1.5 rounded-lg border border-indigo-100">
            Pilihan Jawaban
          </div>
          {rightAnswerPool.map((ansText, rIdx) => {
            const matchedLine = lines.find((l) => l.rightIdx === rIdx);
            const isTargetHint = selectedLeftIdx !== null || draggingLeftIdx !== null;

            return (
              <div
                key={rIdx}
                data-right-idx={rIdx}
                onClick={() => handleRightItemClick(rIdx)}
                style={matchedLine ? { borderColor: matchedLine.color } : undefined}
                className={`relative p-3 sm:p-3.5 pl-5 rounded-2xl border-2 bg-white shadow-sm transition cursor-pointer flex items-center min-h-[56px] ${
                  matchedLine
                    ? 'bg-slate-50/90'
                    : isTargetHint
                    ? 'border-dashed border-indigo-400 hover:bg-indigo-50/60'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <span
                  ref={(el) => (rightDotRefs.current[rIdx] = el)}
                  style={matchedLine ? { backgroundColor: matchedLine.color, borderColor: matchedLine.color } : undefined}
                  className={`absolute -left-[9px] top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 bg-white shadow-sm transition z-30 ${
                    matchedLine ? 'scale-110' : 'border-indigo-500'
                  }`}
                />

                <span className="text-xs sm:text-sm font-semibold text-slate-800 leading-snug">{ansText}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
