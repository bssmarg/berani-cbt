import React from 'react';

export default function TabButton({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 shrink-0 transition ${
        active
          ? 'bg-sky-600-600 text-white shadow-md shadow-sky-600-200'
          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
