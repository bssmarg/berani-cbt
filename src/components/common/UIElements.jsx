import React, { useRef } from 'react';
import { Volume2 } from 'lucide-react';

// Komponen Pemutar Audio Soal untuk Siswa (Mendukung Batas Pemutaran Opsional)
export function StudentQuestionAudioPlayer({ audioSrc, maxPlays = 0, playCount = 0, onPlayIncrement }) {
  const audioRef = useRef(null);
  if (!audioSrc) return null;

  const limit = Number(maxPlays) || 0;
  const isExhausted = limit > 0 && playCount >= limit;

  const handlePlay = () => {
    if (isExhausted && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      return;
    }
    if (onPlayIncrement) onPlayIncrement();
  };

  return (
    <div className="bg-indigo-50/80 border border-indigo-200 p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
          <Volume2 className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs font-extrabold text-indigo-950">Audio Listening / Simakan Soal</p>
          <p className="text-[11px] text-indigo-700">
            {limit > 0
              ? `Batas pemutaran: ${playCount} / ${limit} kali digunakan`
              : 'Dengarkan rekaman audio berikut dengan saksama'}
          </p>
        </div>
      </div>

      {isExhausted ? (
        <span className="px-3 py-1.5 rounded-xl bg-rose-100 text-rose-700 text-xs font-bold">
          Batas Pemutaran Audio Habis ({limit}x)
        </span>
      ) : (
        <audio
          ref={audioRef}
          controls
          controlsList="nodownload"
          src={audioSrc}
          onPlay={handlePlay}
          className="h-9 w-full sm:w-72"
        />
      )}
    </div>
  );
}

// ============================================================================
// KOMPONEN UI PENDUKUNG
// ============================================================================
export function StatCard({ icon, label, value, bg }) {
  return (
    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3.5">
      <div className={`w-11 h-11 rounded-2xl ${bg} flex items-center justify-center shrink-0`}>{icon}</div>
      <div>
        <p className="text-xs text-slate-500 font-medium">{label}</p>
        <p className="text-xl font-extrabold text-slate-800">{value}</p>
      </div>
    </div>
  );
}

export function TabButton({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 shrink-0 transition ${
        active
          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
