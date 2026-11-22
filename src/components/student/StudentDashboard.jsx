import React, { useState } from 'react';
import {
  ShieldAlert, CheckCircle2, XCircle,
  Clock, Key, Play
} from 'lucide-react';

// ============================================================================
// 4. DASHBOARD SISWA (Daftar Ujian Kelas & Validasi Token 6 Digit)
// ============================================================================
export default function StudentDashboard({ user, exams, submissions, onStartExam, showToast }) {
  const [selectedExam, setSelectedExam] = useState(null);
  const [tokenInput, setTokenInput] = useState('');

  const handleVerifyTokenAndStart = (e) => {
    e.preventDefault();
    if (!selectedExam) return;

    if (tokenInput.trim().toUpperCase() !== selectedExam.token.toUpperCase()) {
      showToast('Token Ujian SALAH! Periksa kembali token dari pengawas.', 'error');
      return;
    }

    onStartExam(selectedExam);
  };

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-indigo-600 to-indigo-800 rounded-3xl p-6 text-white shadow-lg">
        <h2 className="text-xl sm:text-2xl font-extrabold">Selamat Datang, {user.name}!</h2>
        <p className="text-indigo-100 text-xs sm:text-sm mt-1">
          Kelas: <b>{user.class_name}</b> • Pastikan baterai mencukupi dan koneksi internet stabil sebelum memulai ujian.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {exams.map((ex) => {
          const sub = submissions.find((s) => s.exam_id === ex.id);
          const isCompleted = sub && sub.status === 'completed';
          const isTerminatedLocked = sub && sub.status === 'terminated' && !sub.allow_retake;
          const isRetakeAllowed = sub && sub.status === 'terminated' && sub.allow_retake;

          return (
            <div key={ex.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-lg">{ex.subject}</span>
                  <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {ex.duration_minutes} Menit
                  </span>
                </div>
                <h3 className="font-bold text-slate-800 text-base">{ex.title}</h3>
                <p className="text-xs text-slate-500 mt-1">{ex.questions?.length || 0} Butir Soal</p>
              </div>

              {isCompleted && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
                  <p className="text-xs font-bold text-emerald-700 flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Ujian Telah Selesai
                  </p>
                  <p className="text-lg font-extrabold text-emerald-900 mt-0.5">Nilai: {sub.total_score}</p>
                </div>
              )}

              {isTerminatedLocked && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-center space-y-1">
                  <p className="text-xs font-bold text-rose-700">Ujian Dihentikan (Pelanggaran 3x)</p>
                  <p className="text-[11px] text-rose-600">Nilai Anda dikunci permanen ({sub.total_score}). Hubungi Admin.</p>
                </div>
              )}

              {(!sub || isRetakeAllowed) && (
                <button
                  onClick={() => {
                    setSelectedExam(ex);
                    setTokenInput('');
                  }}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md shadow-indigo-100 flex items-center justify-center gap-2 transition"
                >
                  <Play className="w-4 h-4" />
                  <span>{isRetakeAllowed ? 'Kerjakan Ulang Ujian' : 'Mulai Ujian Sekarang'}</span>
                </button>
              )}
            </div>
          );
        })}

        {exams.length === 0 && (
          <div className="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400">
            Belum ada jadwal ujian aktif untuk kelas <b>{user.class_name}</b>.
          </div>
        )}
      </div>

      {/* MODAL KONFIRMASI TOKEN & ATURAN ANTI-CHEAT */}
      {selectedExam && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleVerifyTokenAndStart} className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 bg-indigo-600 text-white flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5" />
                <h3 className="font-bold">Masukkan Token Ujian</h3>
              </div>
              <button type="button" onClick={() => setSelectedExam(null)}>
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-800 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5 text-rose-900">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  PERATURAN PENGAWASAN AKTIF:
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Ujian wajib dalam mode <b>Layar Penuh (Fullscreen)</b>.</li>
                  <li>Dilarang pindah tab, membuka aplikasi lain, split-screen, atau mengambil screenshot.</li>
                  <li><b>3x pelanggaran</b> akan langsung menghentikan ujian Anda secara permanen.</li>
                </ul>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5 text-center">
                  Token 6 Digit dari Pengawas
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                  placeholder="XXXXXX"
                  className="w-full py-3.5 text-center font-mono text-2xl font-extrabold tracking-[0.35em] uppercase rounded-2xl border-2 border-indigo-300 focus:border-indigo-600 outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-lg transition"
              >
                Verifikasi & Masuk Layar Penuh
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
