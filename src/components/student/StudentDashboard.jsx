import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  PlayCircle,
  CheckCircle2,
  Clock,
  Lock,
  CalendarDays,
  BookOpen,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import StudentExamRoom from './StudentExamRoom';

export default function StudentDashboard({
  user,
  exams,
  submissions,
  schedules = [],
  refreshData,
  showToast,
  setExamMode,
}) {
  const [activeExam, setActiveExam] = useState(null);
  const [tokenModalExam, setTokenModalExam] = useState(null);
  const [inputToken, setInputToken] = useState('');
  const [activeSessionsMap, setActiveSessionsMap] = useState({});

  const classExams = exams.filter(
    (e) => e.target_class?.toUpperCase() === user.class_name?.toUpperCase()
  );

  const studentSchedules = schedules
    .filter((sched) => {
      const clsStr = (sched.target_classes || '').toUpperCase();
      if (!clsStr || clsStr === 'SEMUA' || clsStr === 'ALL') return true;
      const classList = clsStr.split(',').map((c) => c.trim());
      return classList.includes(user.class_name?.toUpperCase());
    })
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date));

  useEffect(() => {
    const fetchActiveSessions = async () => {
      try {
        const { data, error } = await supabase
          .from('exam_sessions')
          .select('exam_id, answered_count, total_questions, remaining_seconds, status')
          .eq('student_id', user.id)
          .eq('status', 'working');

        if (!error && data) {
          const map = {};
          data.forEach((row) => {
            map[row.exam_id] = row;
          });
          setActiveSessionsMap(map);
        }
      } catch (err) {
        console.error('Gagal memeriksa sesi aktif:', err);
      }
    };
    fetchActiveSessions();
  }, [user.id, activeExam]);

  const handleVerifyToken = async (e) => {
    e.preventDefault();
    if (!tokenModalExam) return;

    if (inputToken.trim().toUpperCase() !== tokenModalExam.token.toUpperCase()) {
      showToast('Token ujian salah! Periksa kembali token dari pengawas.', 'error');
      return;
    }

    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {
      console.warn('Fullscreen request skipped:', err);
    }

    setActiveExam(tokenModalExam);
    setExamMode(true);
    setTokenModalExam(null);
    setInputToken('');
  };

  if (activeExam) {
    return (
      <StudentExamRoom
        user={user}
        exam={activeExam}
        onFinish={() => {
          setActiveExam(null);
          setExamMode(false);
          refreshData();
        }}
        showToast={showToast}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-indigo-900 to-indigo-700 text-white p-6 rounded-3xl shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="px-3 py-1 bg-white/15 rounded-full text-xs font-bold tracking-wider uppercase">
            Kelas {user.class_name}
          </span>
          <h2 className="text-2xl font-extrabold mt-2">Halo, {user.name}!</h2>
          <p className="text-indigo-100 text-sm mt-1">
            Pilih mata pelajaran ujian di bawah ini dan masukkan token dari pengawas untuk memulai.
          </p>
        </div>
        <div className="bg-white/10 backdrop-blur-sm p-4 rounded-2xl border border-white/15 text-xs space-y-1 max-w-xs">
          <p className="font-bold text-amber-300 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            <span>Aturan Anti-Curang Aktif</span>
          </p>
          <p className="text-indigo-100">
            Dilarang keluar dari layar penuh, berpindah tab, atau membuka aplikasi lain. Pelanggaran 3x akan menghentikan ujian otomatis.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {classExams.length === 0 ? (
          <div className="col-span-full bg-white p-12 rounded-3xl border border-dashed border-slate-300 text-center text-slate-400">
            Belum ada jadwal ujian aktif untuk kelas <b>{user.class_name}</b>.
          </div>
        ) : (
          classExams.map((ex) => {
            const sub = submissions.find((s) => s.exam_id === ex.id && s.student_id === user.id);
            const isLocked = sub && sub.status === 'terminated' && !sub.allow_retake;
            const isDone = sub && sub.status !== 'terminated';
            const inProgressSession = !isDone && !isLocked ? activeSessionsMap[ex.id] : null;

            return (
              <div key={ex.id} className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-lg">
                      {ex.subject}
                    </span>
                    <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {ex.duration_minutes} Menit
                    </span>
                  </div>
                  <h3 className="font-bold text-slate-800 text-lg">{ex.title}</h3>
                  <p className="text-xs text-slate-500 mt-1">{ex.questions?.length || 0} Butir Soal</p>

                  {inProgressSession && (
                    <div className="mt-2.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      <span className="font-bold block">💾 Sesi Tersimpan Otomatis!</span>
                      <span>
                        Terjawab {inProgressSession.answered_count}/{inProgressSession.total_questions} soal • Sisa waktu{' '}
                        {Math.ceil((inProgressSession.remaining_seconds || 0) / 60)} menit.
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100">
                  {isDone ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" /> Sudah Dikerjakan
                      </span>
                      <span className="text-sm font-extrabold text-emerald-800">Nilai: {sub.total_score}</span>
                    </div>
                  ) : isLocked ? (
                    <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs text-rose-700 font-bold flex items-center gap-2">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Ujian Dihentikan (Pelanggaran). Hubungi Admin untuk izin ulang.</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => setTokenModalExam(ex)}
                      className={`w-full py-3 text-white font-bold rounded-2xl text-sm flex items-center justify-center gap-2 shadow-md transition ${
                        inProgressSession
                          ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-100'
                          : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100'
                      }`}
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>{inProgressSession ? 'Lanjutkan Ujian' : 'Mulai Ujian'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-800 text-base">
                Jadwal Pelaksanaan Ujian Kelas {user.class_name}
              </h3>
              <p className="text-xs text-slate-500">
                Jadwal resmi mata pelajaran & pengawas ruang yang diterbitkan Panitia / Admin.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-full">
            {studentSchedules.length} Hari Terjadwal
          </span>
        </div>

        {studentSchedules.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">
            Belum ada jadwal ujian resmi yang diterbitkan untuk kelas <b>{user.class_name}</b>.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {studentSchedules.map((sched) => {
              const dateIndo = new Date(`${sched.exam_date}T00:00:00`).toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              });
              const isToday = sched.exam_date === new Date().toISOString().split('T')[0];

              return (
                <div key={sched.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-slate-800 text-sm sm:text-base">{dateIndo}</span>
                      {isToday && (
                        <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-700 text-[11px] font-extrabold rounded-full">
                          HARI INI
                        </span>
                      )}
                    </div>
                    {sched.notes && (
                      <span className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                        📌 {sched.notes}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {(sched.slots || []).map((sl, i) => (
                      <div
                        key={sl.id || i}
                        className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-extrabold text-indigo-700">{sl.session_label}</span>
                          <span className="font-mono font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                            {sl.start_time} - {sl.end_time}
                          </span>
                        </div>
                        <p className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                          <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
                          <span>{sl.subject}</span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Pengawas: <b className="text-slate-700">{sl.proctor_name || 'Panitia Ruang'}</b>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {tokenModalExam && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleVerifyToken} className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl space-y-4">
            <h3 className="font-extrabold text-lg text-slate-800">Masukkan Token Ujian</h3>
            <p className="text-xs text-slate-500">
              Ujian: <b>{tokenModalExam.title}</b> ({tokenModalExam.subject}). Minta 6 digit token kepada pengawas ruang.
            </p>
            <input
              type="text"
              required
              maxLength="6"
              value={inputToken}
              onChange={(e) => setInputToken(e.target.value.toUpperCase())}
              placeholder="CONTOH: A7X9K2"
              className="w-full text-center font-mono text-2xl font-extrabold tracking-widest uppercase py-3 rounded-2xl border-2 border-indigo-300 focus:border-indigo-600 outline-none"
            />
            <div className="flex gap-2 pt-2">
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
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold"
              >
                Masuk Ujian
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
