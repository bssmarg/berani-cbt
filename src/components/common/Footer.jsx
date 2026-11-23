import React from 'react';

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="mt-auto bg-sky-600-950 text-white border-t border-sky-600-900 py-4 px-4 text-center text-xs shadow-inner">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
        <p className="font-semibold text-sky-600-100">
          Copyright © {currentYear} by Fatwa Hadi. All Rights Reserved.
        </p>
        <p className="text-[11px] text-sky-600-300">
          Sistem Ujian Online Berbasis Komputer (CBT)
        </p>
      </div>
    </footer>
  );
}
