import React, { useState, useEffect } from 'react';
import { Clock, Play, Key } from 'lucide-react';
import { supabase } from '../../lib/supabase';

export default function StudentDashboard({ currentUser, exams, submissions, onStartExam, showToast }) {
  const [tokenModalExam, setTokenModalExam] = useState(null);
  const [inputToken, setInputToken] = useState('');
  const [activeSessionsMap, setActiveSessionsMap] = useState({});

  const classExams = exams.filter(
    (e) => e.target_class?.toUpperCase() === currentUser.class_name?.toUpperCase()
  );

  useEffect(() => {
    const checkSavedSessions = async () => {
      if (!currentUser?.id) return;
      const { data } = await supabase
        .from('exam_sessions')
        .select('*')
        .eq('student_id', currentUser.id)
        .eq('status', 'working');

      if (data) {
        const map = {};
        data.forEach((s) => {
          map[s.exam_id] = s;
        });
        setActiveSessionsMap(map);
      }
    };
    checkSavedSessions();
  }, [currentUser?.id, exams]);

  const handleVerifyToken = (e) => {
    e.preventDefault();
    if (!tokenModalExam) return;

    if (inputToken.trim().toUpperCase() !== tokenModalExam.token.toUpperCase()) {
      showToast('Token ujian salah! Periksa kembali kode dari pengawas.', 'error');
      return;
    }

    try {
      const elem = document.documentElement;
      if (elem.requestFullscreen) elem.requestFullscreen();
      else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen();
    } catch (err) {}

    const examToStart = tokenModalExam;
    setTokenModalExam(null);
    setInputToken('');
    onStartExam(examToStart);
  };

  return (
    <div className="space-y-6">
      <div className="bg-indigo-900 text-white p-5 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="px-3 py-1 bg-indigo-700 rounded-full text-xs font-bold">
            Kelas {currentUser.class_name || 'Umum'}
          </span>
          <h2 className="text-xl font-bold mt-2">Halo, {currentUser.name}</h2>
          <p className="text-xs text-indigo-200 mt-1">
            Jawaban Anda tersimpan otomatis ke server setiap saat. Tetap tenang jika koneksi sempat terganggu.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-bold text-slate-800 text-base">Daftar Ujian Kelas Anda</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {classExams.map((ex) => {
            const mySub = submissions.find((s) => s.exam_id === ex.id && s.student_id === currentUser.id);
            const savedSess = activeSessionsMap[ex.id];
            const hasEssay = ex.questions?.some((q) => q.type === 'ESAI');
            const canTakeExam = !mySub || (mySub.status === 'terminated' && mySub.allow_retake);

            return (
              <div key={ex.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-600 uppercase">{ex.subject}</span>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {ex.duration_minutes} Menit
                    </span>
                  </div>
                  <h4 className="font-bold text-lg text-slate-800 mt-1">{ex.title}</h4>
                  <p className="text-xs text-slate-500 mt-1">{ex.questions?.length || 0} Butir Soal</p>
                </div>

                {canTakeExam && savedSess && savedSess.answered_count > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold">☁️ Sesi Auto-Save Ditemukan</p>
                      <p className="text-[11px]">
                        {savedSess.answered_count} dari {ex.questions?.length || 0} soal terjawab siap dilanjutkan.
                      </p>
                    </div>
                  </div>
                )}

                {mySub && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                      mySub.status === 'terminated'
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold">
                        {mySub.status === 'terminated' ? '⛔ Ujian Dihentikan Paksa' : '✅ Ujian Selesai'}
                      </span>
                      <span className="text-base font-extrabold text-indigo-700">Nilai: {mySub.total_score}</span>
                    </div>

                    {mySub.status === 'terminated' && (
                      <p className="text-[11px] text-rose-700 font-medium">
                        Alasan: {mySub.termination_reason}
                      </p>
                    )}

                    <div className="pt-1 flex items-center justify-between text-[11px]">
                      {!hasEssay ? (
                        <span className="text-emerald-700 font-semibold">Nilai Final (Koreksi Otomatis)</span>
                      ) : mySub.is_essay_graded ? (
                        <span className="text-emerald-700 font-semibold">✓ Esai Sudah Diperiksa Guru</span>
                      ) : (
                        <span className="text-amber-700 font-bold">⏳ Nilai Sementara (Esai Belum Diperiksa)</span>
                      )}
                    </div>
                  </div>
                )}

                {canTakeExam ? (
                  <button
                    onClick={() => setTokenModalExam(ex)}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl flex items-center justify-center gap-2 transition"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      {mySub?.allow_retake
                        ? 'Kerjakan Ujian Ulang (Diizinkan Admin)'
                        : savedSess && savedSess.answered_count > 0
                        ? 'Lanjutkan Ujian (Auto-Save)'
                        : 'Mulai Kerjakan Ujian'}
                    </span>
                  </button>
                ) : (
                  <div className="w-full py-2.5 bg-slate-100 text-slate-500 text-xs font-bold rounded-xl text-center">
                    {mySub?.status === 'terminated'
                      ? 'Terkunci Permanen (Hubungi Admin untuk Izin Ulang)'
                      : 'Anda Sudah Menyelesaikan Ujian Ini'}
                  </div>
                )}
              </div>
            );
          })}

          {classExams.length === 0 && (
            <div className="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-500 text-sm">
              Belum ada jadwal ujian untuk kelas <b>{currentUser.class_name}</b>.
            </div>
          )}
        </div>
      </div>

      {tokenModalExam && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleVerifyToken} className="bg-white w-full max-w-sm rounded-3xl p-6 space-y-4 shadow-2xl">
            <div className="text-center">
              <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center mx-auto mb-3">
                <Key className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-lg text-slate-800">Masukkan Token Ujian</h3>
              <p className="text-xs text-slate-500 mt-1">{tokenModalExam.title}</p>
            </div>

            <input
              type="text"
              maxLength={6}
              required
              autoFocus
              value={inputToken}
              onChange={(e) => setInputToken(e.target.value.toUpperCase())}
              placeholder="XXXXXX"
              className="w-full py-3 text-center font-mono text-2xl font-extrabold tracking-[0.4em] uppercase rounded-2xl border-2 border-indigo-300 focus:border-indigo-600 outline-none"
            />

            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-[11px] text-amber-900 space-y-1">
              <p className="font-bold">⚠️ Aturan Ketertiban Ujian:</p>
              <p>• Layar otomatis masuk mode <b>Fullscreen</b>.</p>
              <p>• Dilarang pindah tab, keluar aplikasi, split-screen, atau copy-paste.</p>
              <p>• <b>3x Peringatan = Ujian Dihentikan Paksa!</b></p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setTokenModalExam(null);
                  setInputToken('');
                }}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                Masuk Ruang Ujian
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
