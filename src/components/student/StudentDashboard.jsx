import React, { useState } from 'react';
import {
  Play, KeyRound, Calendar, Award, CheckCircle2, ShieldAlert,
  Clock, BookOpen, AlertTriangle, RotateCcw, RefreshCw
} from 'lucide-react';
import TabButton from '../common/TabButton';
import StudentReportModule from './StudentReportModule';

export default function StudentDashboard({ currentUser, exams, submissions, schedules = [], onStartExam, showToast }) {
  const [tab, setTab] = useState('available'); // available | schedule | completed | report
  const [tokenInputs, setTokenInputs] = useState({});
  const [startingExamId, setStartingExamId] = useState(null);

  // Filter Hari & Tanggal
  const [availDayFilter, setAvailDayFilter] = useState('ALL');
  const [availDateFilter, setAvailDateFilter] = useState('ALL');
  const [schedDayFilter, setSchedDayFilter] = useState('ALL');
  const [schedDateFilter, setSchedDateFilter] = useState('ALL');

  const myClass = String(currentUser.class_name || '').trim().toUpperCase();
  const classExams = exams.filter(
    (ex) => String(ex.target_class || '').trim().toUpperCase() === myClass
  );
  const mySubmissions = submissions.filter((sub) => sub.student_id === currentUser.id);

  const formatIndoDate = (dateStr) => {
    if (!dateStr) return '-';
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const getDayName = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('id-ID', { weekday: 'long' });
  };

  // Jadwal yang relevan dengan kelas siswa
  const mySchedules = schedules
    .map((sch) => {
      const matchedSlots = (sch.slots || []).filter((sl) => {
        const slotCls = String(sl.class_name || sl.target_class || '').trim().toUpperCase();
        return !slotCls || slotCls === myClass;
      });
      return { ...sch, matchedSlots };
    })
    .filter((sch) => sch.matchedSlots.length > 0);

  // Mencocokkan ujian kelas dengan jadwal ujian untuk filter hari & tanggal pada tab Ujian Tersedia
  const findExamScheduleInfo = (ex) => {
    const subjLower = String(ex.subject || '').trim().toLowerCase();
    for (const sch of mySchedules) {
      const slot = sch.matchedSlots.find(
        (sl) => String(sl.subject || '').trim().toLowerCase() === subjLower
      );
      if (slot) {
        return {
          exam_date: sch.exam_date,
          day_name: getDayName(sch.exam_date),
          start_time: slot.start_time,
          end_time: slot.end_time,
          room: slot.room,
        };
      }
    }
    return null;
  };

  const availableExamsList = classExams
    .map((ex) => {
      const sub = mySubmissions.find((s) => s.exam_id === ex.id);
      const isAvailable = !sub || Boolean(sub.allow_retake);
      const scheduleInfo = findExamScheduleInfo(ex);
      return { exam: ex, submission: sub, isAvailable, scheduleInfo };
    })
    .filter((item) => item.isAvailable);

  const filteredAvailableExams = availableExamsList.filter((item) => {
    if (availDateFilter !== 'ALL') {
      if (item.scheduleInfo?.exam_date !== availDateFilter) return false;
    }
    if (availDayFilter !== 'ALL') {
      if (item.scheduleInfo?.day_name !== availDayFilter) return false;
    }
    return true;
  });

  const filteredMySchedules = mySchedules.filter((sch) => {
    if (schedDateFilter !== 'ALL' && sch.exam_date !== schedDateFilter) return false;
    if (schedDayFilter !== 'ALL' && getDayName(sch.exam_date) !== schedDayFilter) return false;
    return true;
  });

  const availableScheduleDates = [...new Set(mySchedules.map((s) => s.exam_date).filter(Boolean))].sort();
  const availableScheduleDays = [...new Set(mySchedules.map((s) => getDayName(s.exam_date)).filter(Boolean))];

  const handleEnterExam = (exam) => {
    const enteredToken = String(tokenInputs[exam.id] || '').trim().toUpperCase();
    const validToken = String(exam.token || '').trim().toUpperCase();

    if (!enteredToken) {
      showToast('Masukkan Token Ujian terlebih dahulu!', 'error');
      return;
    }
    if (enteredToken !== validToken) {
      showToast('Token Ujian tidak sesuai! Periksa kembali token dari pengawas.', 'error');
      return;
    }

    setStartingExamId(exam.id);
    try {
      const elem = document.documentElement;
      if (elem.requestFullscreen) {
        elem.requestFullscreen().catch(() => {});
      } else if (elem.webkitRequestFullscreen) {
        elem.webkitRequestFullscreen();
      }
    } catch (e) {}

    setTimeout(() => {
      setStartingExamId(null);
      onStartExam(exam);
    }, 250);
  };

  return (
    <div className="space-y-6">
      {/* Kartu Identitas Siswa */}
      <div className="bg-gradient-to-r from-sky-900 to-sky-800 text-white p-5 rounded-3xl shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {currentUser.photo_url ? (
            <img
              src={currentUser.photo_url}
              alt={currentUser.name}
              className="w-12 h-14 rounded-xl object-cover border-2 border-sky-300 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center font-extrabold text-lg">
              {currentUser.name?.charAt(0)}
            </div>
          )}
          <div>
            <h2 className="font-extrabold text-base sm:text-lg">{currentUser.name}</h2>
            <p className="text-xs text-sky-200">
              Kelas <b>{currentUser.class_name || '-'}</b>
              {currentUser.exam_number ? ` • No. Peserta: ${currentUser.exam_number}` : ` • NISN: ${currentUser.username}`}
            </p>
          </div>
        </div>
        <div className="flex gap-3 text-center">
          <div className="bg-white/10 px-3.5 py-2 rounded-2xl">
            <span className="text-[10px] uppercase text-sky-200 block">Tersedia</span>
            <span className="font-extrabold text-base">{availableExamsList.length}</span>
          </div>
          <div className="bg-white/10 px-3.5 py-2 rounded-2xl">
            <span className="text-[10px] uppercase text-sky-200 block">Selesai</span>
            <span className="font-extrabold text-base">{mySubmissions.length}</span>
          </div>
        </div>
      </div>

      {/* Sub Menu Siswa */}
      <div className="flex overflow-x-auto gap-2 pb-1">
        <TabButton
          active={tab === 'available'}
          onClick={() => setTab('available')}
          icon={<BookOpen className="w-4 h-4" />}
          label={`Ujian Tersedia (${availableExamsList.length})`}
        />
        <TabButton
          active={tab === 'schedule'}
          onClick={() => setTab('schedule')}
          icon={<Calendar className="w-4 h-4" />}
          label={`Jadwal Ujian (${mySchedules.length})`}
        />
        <TabButton
          active={tab === 'completed'}
          onClick={() => setTab('completed')}
          icon={<Award className="w-4 h-4" />}
          label={`Ujian Selesai & Nilai (${mySubmissions.length})`}
        />
        <TabButton
          active={tab === 'report'}
          onClick={() => setTab('report')}
          icon={<BookOpen className="w-4 h-4" />}
          label="Rapor Saya"
        />
      </div>

      {/* TAB 1: UJIAN TERSEDIA (FILTER HARI / TANGGAL) */}
      {tab === 'available' && (
        <div className="space-y-4">
          {availableScheduleDates.length > 0 && (
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Filter Hari Ujian</label>
                <select
                  value={availDayFilter}
                  onChange={(e) => setAvailDayFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 bg-white"
                >
                  <option value="ALL">Semua Hari</option>
                  {availableScheduleDays.map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Filter Tanggal Ujian</label>
                <select
                  value={availDateFilter}
                  onChange={(e) => setAvailDateFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 bg-white"
                >
                  <option value="ALL">Semua Tanggal</option>
                  {availableScheduleDates.map((dt) => (
                    <option key={dt} value={dt}>
                      {formatIndoDate(dt)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredAvailableExams.map(({ exam, submission, scheduleInfo }) => (
              <div key={exam.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="px-2.5 py-0.5 bg-sky-50 text-sky-700 font-bold text-xs rounded-lg">
                      {exam.subject}
                    </span>
                    {submission?.allow_retake && (
                      <span className="px-2.5 py-0.5 bg-amber-100 text-amber-900 font-bold text-[11px] rounded-full inline-flex items-center gap-1">
                        <RotateCcw className="w-3 h-3" /> Izin Ujian Ulang Aktif
                      </span>
                    )}
                  </div>
                  <h3 className="font-extrabold text-slate-800 text-base">{exam.title}</h3>
                  <div className="text-xs text-slate-500 space-y-0.5">
                    <p>
                      Durasi: <b>{exam.duration_minutes} Menit</b> • Jumlah Soal: <b>{exam.questions?.length || 0} Butir</b>
                    </p>
                    {scheduleInfo && (
                      <p className="text-sky-700 font-medium">
                        Jadwal: {formatIndoDate(scheduleInfo.exam_date)} ({scheduleInfo.start_time} - {scheduleInfo.end_time})
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Masukkan Token..."
                      value={tokenInputs[exam.id] || ''}
                      onChange={(e) => setTokenInputs({ ...tokenInputs, [exam.id]: e.target.value.toUpperCase() })}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 font-mono text-xs uppercase font-bold"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={startingExamId === exam.id}
                    onClick={() => handleEnterExam(exam)}
                    className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shrink-0 shadow-sm"
                  >
                    {startingExamId === exam.id ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Play className="w-4 h-4" />
                    )}
                    <span>{startingExamId === exam.id ? 'Memuat...' : 'Mulai Ujian'}</span>
                  </button>
                </div>
              </div>
            ))}

            {filteredAvailableExams.length === 0 && (
              <div className="col-span-full bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
                Tidak ada ujian yang tersedia untuk kelas Anda pada filter saat ini.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: JADWAL UJIAN */}
      {tab === 'schedule' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Filter Hari</label>
              <select
                value={schedDayFilter}
                onChange={(e) => setSchedDayFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 bg-white"
              >
                <option value="ALL">Semua Hari</option>
                {availableScheduleDays.map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Filter Tanggal</label>
              <select
                value={schedDateFilter}
                onChange={(e) => setSchedDateFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 bg-white"
              >
                <option value="ALL">Semua Tanggal</option>
                {availableScheduleDates.map((dt) => (
                  <option key={dt} value={dt}>
                    {formatIndoDate(dt)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredMySchedules.map((sch) => (
            <div key={sch.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="bg-sky-950 text-white px-5 py-3 flex items-center justify-between">
                <span className="font-bold text-sm">{formatIndoDate(sch.exam_date)}</span>
                <span className="text-xs bg-white/15 px-2.5 py-0.5 rounded-lg">Kelas {myClass}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">Sesi & Waktu</th>
                      <th className="px-4 py-2.5">Mata Pelajaran</th>
                      <th className="px-4 py-2.5">Ruang</th>
                      <th className="px-4 py-2.5">Pengawas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sch.matchedSlots.map((slot, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-bold text-sky-700">
                          Sesi {slot.session || i + 1} ({slot.start_time || '-'} - {slot.end_time || '-'})
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">{slot.subject || '-'}</td>
                        <td className="px-4 py-3">{slot.room || '-'}</td>
                        <td className="px-4 py-3 text-slate-600">{slot.proctor_name || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {filteredMySchedules.length === 0 && (
            <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
              Belum ada jadwal ujian untuk kelas Anda pada filter ini.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: UJIAN SELESAI, NILAI (SEMENTARA / FINAL) & CATATAN PELANGGARAN */}
      {tab === 'completed' && (
        <div className="space-y-4">
          {mySubmissions.map((sub) => {
            const ex = exams.find((e) => e.id === sub.exam_id);
            const violationList = Array.isArray(sub.violations) ? sub.violations : [];
            const isTerminated = sub.status === 'terminated';

            return (
              <div key={sub.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 bg-sky-50 text-sky-700 font-bold text-xs rounded-lg">
                        {ex?.subject || 'Mata Pelajaran'}
                      </span>
                      {sub.is_essay_graded ? (
                        <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 font-bold text-[11px] rounded-full inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Nilai Final
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 bg-amber-100 text-amber-900 font-bold text-[11px] rounded-full inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Nilai Sementara (Menunggu Koreksi Esai)
                        </span>
                      )}
                      {isTerminated && (
                        <span className="px-2.5 py-0.5 bg-rose-100 text-rose-700 font-bold text-[11px] rounded-full inline-flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" /> Dihentikan Paksa
                        </span>
                      )}
                    </div>
                    <h3 className="font-extrabold text-slate-800 text-base mt-1.5">{ex?.title || 'Paket Ujian'}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Dikumpulkan: {sub.submitted_at ? new Date(sub.submitted_at).toLocaleString('id-ID') : '-'}
                    </p>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-2xl text-right shrink-0">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      {sub.is_essay_graded ? 'Nilai Akhir' : 'Nilai Sementara'}
                    </span>
                    <span className="text-2xl font-extrabold text-sky-700">{sub.total_score}</span>
                    <span className="text-[11px] text-slate-500 block">
                      Auto: <b>{sub.pg_score}</b> | Esai: <b>{sub.essay_score}</b>
                    </span>
                  </div>
                </div>

                {/* Catatan Pelanggaran Siswa Selama Ujian */}
                <div
                  className={`p-3.5 rounded-xl border text-xs ${
                    violationList.length > 0
                      ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                      : 'bg-emerald-50/60 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {violationList.length === 0 ? (
                    <p className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Bersih — Tidak ada pelanggaran tercatat selama ujian berlangsung.</span>
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="font-bold flex items-center gap-1.5 text-rose-800">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>Catatan Pelanggaran Selama Ujian ({violationList.length}x Pelanggaran):</span>
                      </p>
                      {sub.termination_reason && (
                        <p className="text-[11px] font-semibold bg-rose-100 px-2.5 py-1 rounded-lg">
                          {sub.termination_reason}
                        </p>
                      )}
                      <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-rose-800">
                        {violationList.map((v, idx) => (
                          <li key={idx}>
                            <b>[{v.time || '-'}]</b> {v.reason || 'Pelanggaran tata tertib ujian'}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {mySubmissions.length === 0 && (
            <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-slate-400 text-sm">
              Anda belum memiliki riwayat ujian yang telah selesai dikerjakan.
            </div>
          )}
        </div>
      )}

      {/* TAB 4: RAPOR SAYA */}
      {tab === 'report' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <StudentReportModule
            currentUser={currentUser}
            showToast={showToast}
          />
        </div>
      )}
    </div>
  );
}
