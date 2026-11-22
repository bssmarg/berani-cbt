import React, { useState, useEffect, useRef, useCallback } from 'react';
import { RotateCcw } from 'lucide-react';

export default function LineMatchingCanvas({ question, currentAnswer = {}, onChangeAnswer }) {
  const pairs = question.pairs || [];
  const containerRef = useRef(null);
  const leftDotRefs = useRef([]);
  const rightDotRefs = useRef([]);

  const [selectedLeft, setSelectedLeft] = useState(null);
  const [draggingFromLeft, setDraggingFromLeft] = useState(null);
  const [pointerPos, setPointerPos] = useState(null);
  const [lines, setLines] = useState([]);

  const [shuffledRight] = useState(() => {
    const items = pairs.map((p) => p.right);
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  });

  const lineColors = [
    '#4f46e5',
    '#059669',
    '#d97706',
    '#e11d48',
    '#7c3aed',
    '#0284c7',
    '#ea580c',
  ];

  const recalculateLines = useCallback(() => {
    if (!containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const computed = [];

    pairs.forEach((_, leftIdx) => {
      const rightText = currentAnswer?.[leftIdx];
      if (!rightText) return;
      const rightIdx = shuffledRight.indexOf(rightText);
      if (rightIdx === -1) return;

      const leftEl = leftDotRefs.current[leftIdx];
      const rightEl = rightDotRefs.current[rightIdx];
      if (!leftEl || !rightEl) return;

      const lRect = leftEl.getBoundingClientRect();
      const rRect = rightEl.getBoundingClientRect();

      computed.push({
        leftIdx,
        rightIdx,
        x1: lRect.left + lRect.width / 2 - containerRect.left,
        y1: lRect.top + lRect.height / 2 - containerRect.top,
        x2: rRect.left + rRect.width / 2 - containerRect.left,
        y2: rRect.top + rRect.height / 2 - containerRect.top,
        color: lineColors[leftIdx % lineColors.length],
      });
    });

    setLines(computed);
  }, [currentAnswer, pairs, shuffledRight]);

  useEffect(() => {
    recalculateLines();
    const timer = setTimeout(recalculateLines, 120);
    window.addEventListener('resize', recalculateLines);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', recalculateLines);
    };
  }, [recalculateLines]);

  const connectPair = (leftIdx, rightText) => {
    const nextAnswer = { ...currentAnswer };
    Object.keys(nextAnswer).forEach((k) => {
      if (nextAnswer[k] === rightText) {
        delete nextAnswer[k];
      }
    });
    nextAnswer[leftIdx] = rightText;
    onChangeAnswer(nextAnswer);
  };

  const disconnectLeft = (leftIdx) => {
    const nextAnswer = { ...currentAnswer };
    delete nextAnswer[leftIdx];
    onChangeAnswer(nextAnswer);
    if (selectedLeft === leftIdx) setSelectedLeft(null);
  };

  const handlePointerDownLeft = (e, leftIdx) => {
    e.preventDefault();
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setDraggingFromLeft(leftIdx);
    setSelectedLeft(leftIdx);
    setPointerPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handlePointerMove = (e) => {
    if (draggingFromLeft === null || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setPointerPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handlePointerUp = (e) => {
    if (draggingFromLeft === null) return;
    const targetEl = document.elementFromPoint(e.clientX, e.clientY);
    const rightCard = targetEl?.closest('[data-right-idx]');
    if (rightCard) {
      const rIdx = Number(rightCard.getAttribute('data-right-idx'));
      if (!Number.isNaN(rIdx) && shuffledRight[rIdx] !== undefined) {
        connectPair(draggingFromLeft, shuffledRight[rIdx]);
        setSelectedLeft(null);
      }
    }
    setDraggingFromLeft(null);
    setPointerPos(null);
  };

  const handleLeftClick = (leftIdx) => {
    if (selectedLeft === leftIdx) {
      setSelectedLeft(null);
    } else {
      setSelectedLeft(leftIdx);
    }
  };

  const handleRightClick = (rightText) => {
    if (selectedLeft !== null) {
      connectPair(selectedLeft, rightText);
      setSelectedLeft(null);
    }
  };

  const handleResetAll = () => {
    onChangeAnswer({});
    setSelectedLeft(null);
  };

  const activeDragStart = (() => {
    if (draggingFromLeft === null || !containerRef.current) return null;
    const leftEl = leftDotRefs.current[draggingFromLeft];
    if (!leftEl) return null;
    const cRect = containerRef.current.getBoundingClientRect();
    const lRect = leftEl.getBoundingClientRect();
    return {
      x: lRect.left + lRect.width / 2 - cRect.left,
      y: lRect.top + lRect.height / 2 - cRect.top,
    };
  })();

  return (
    <div className="space-y-3 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-50/70 border border-indigo-100 px-3.5 py-2.5 rounded-xl">
        <p className="text-xs text-indigo-900 font-medium">
          💡 <b>Cara Menjawab:</b> Seret garis dari titik kolom kiri ke kotak kanan, atau klik item kiri lalu klik pasangannya di kanan.
        </p>
        {Object.keys(currentAnswer || {}).length > 0 && (
          <button
            type="button"
            onClick={handleResetAll}
            className="text-xs font-bold text-rose-600 hover:underline flex items-center gap-1 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Semua Garis</span>
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative grid grid-cols-12 gap-4 sm:gap-10 items-stretch py-2 touch-none"
      >
        <svg className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible">
          {lines.map((ln) => {
            const dx = Math.abs(ln.x2 - ln.x1) * 0.45;
            const pathD = `M ${ln.x1} ${ln.y1} C ${ln.x1 + dx} ${ln.y1}, ${ln.x2 - dx} ${ln.y2}, ${ln.x2} ${ln.y2}`;
            return (
              <g key={`${ln.leftIdx}-${ln.rightIdx}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={ln.color}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <circle cx={ln.x1} cy={ln.y1} r="5" fill={ln.color} />
                <circle cx={ln.x2} cy={ln.y2} r="5" fill={ln.color} />
              </g>
            );
          })}

          {activeDragStart && pointerPos && (
            <path
              d={`M ${activeDragStart.x} ${activeDragStart.y} L ${pointerPos.x} ${pointerPos.y}`}
              fill="none"
              stroke="#6366f1"
              strokeWidth="3"
              strokeDasharray="6 6"
              strokeLinecap="round"
            />
          )}
        </svg>

        <div className="col-span-5 space-y-3 z-20">
          {pairs.map((p, idx) => {
            const isMatched = Boolean(currentAnswer?.[idx]);
            const isSelected = selectedLeft === idx;
            const badgeColor = lineColors[idx % lineColors.length];

            return (
              <div
                key={idx}
                onClick={() => handleLeftClick(idx)}
                onPointerDown={(e) => handlePointerDownLeft(e, idx)}
                className={`relative p-3 sm:p-3.5 pr-7 rounded-2xl border-2 text-xs sm:text-sm font-semibold cursor-pointer transition flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200 text-indigo-950'
                    : isMatched
                    ? 'border-slate-300 bg-white text-slate-800 shadow-sm'
                    : 'border-slate-200 bg-slate-50 hover:border-indigo-300 text-slate-700'
                }`}
              >
                <span className="leading-snug">{p.left}</span>

                {isMatched && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      disconnectLeft(idx);
                    }}
                    className="text-[10px] font-bold text-rose-500 hover:text-rose-700 px-1.5 py-0.5 rounded bg-rose-50 shrink-0"
                    title="Putus garis ini"
                  >
                    Lepas
                  </button>
                )}

                <span
                  ref={(el) => (leftDotRefs.current[idx] = el)}
                  style={{ backgroundColor: isMatched || isSelected ? badgeColor : '#94a3b8' }}
                  className="absolute -right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-white shadow cursor-grab active:cursor-grabbing"
                />
              </div>
            );
          })}
        </div>

        <div className="col-span-2" />

        <div className="col-span-5 space-y-3 z-20">
          {shuffledRight.map((rightText, rIdx) => {
            const matchedLeftIdx = Object.keys(currentAnswer || {}).find(
              (k) => currentAnswer[k] === rightText
            );
            const isMatched = matchedLeftIdx !== undefined;
            const badgeColor = isMatched
              ? lineColors[Number(matchedLeftIdx) % lineColors.length]
              : '#94a3b8';

            return (
              <div
                key={rIdx}
                data-right-idx={rIdx}
                onClick={() => handleRightClick(rightText)}
                className={`relative p-3 sm:p-3.5 pl-7 rounded-2xl border-2 text-xs sm:text-sm font-semibold cursor-pointer transition flex items-center ${
                  selectedLeft !== null && !isMatched
                    ? 'border-dashed border-indigo-400 bg-indigo-50/40 hover:bg-indigo-100/70 text-slate-800'
                    : isMatched
                    ? 'border-slate-300 bg-white text-slate-800 shadow-sm'
                    : 'border-slate-200 bg-slate-50 hover:border-indigo-300 text-slate-700'
                }`}
              >
                <span
                  ref={(el) => (rightDotRefs.current[rIdx] = el)}
                  style={{ backgroundColor: badgeColor }}
                  className="absolute -left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-white shadow"
                />
                <span className="leading-snug">{rightText}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
