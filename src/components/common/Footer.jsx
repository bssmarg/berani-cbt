import React from 'react';

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-slate-200 bg-white/80 backdrop-blur-sm py-4 px-4 text-center text-xs text-slate-500">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
        <p className="font-semibold text-slate-600">
          © {currentYear} MTs Subanul Yaum. Hak Cipta Dilindungi Undang-Undang.
        </p>
        <p className="text-[11px] text-slate-400">
          Sistem Ujian Online Berbasis Komputer (CBT)
        </p>
      </div>
    </footer>
  );
}
