import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users,
  Sparkles,
  Save,
  RefreshCw,
  CheckCircle2,
  ClipboardCheck,
  BookOpen,
  UserCheck,
  Search,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const P5_DIMENSI_OPTIONS = [
  'Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia',
  'Berkebinekaan Global',
  'Bergotong Royong',
  'Mandiri',
  'Bernalar Kritis',
  'Kreatif',
];

const P5_CAPAIAN_OPTIONS = ['MB', 'SB', 'BSH', 'SAB'];

const CAPAIAN_LABEL = {
  MB: 'Mulai Berkembang',
  SB: 'Sedang Berkembang',
  BSH: 'Berkembang Sesuai Harapan',
  SAB: 'Sangat Berkembang',
};

const STORAGE_PREFIX_HOMEROOM = 'cbt_homeroom_p5_v1_homeroom';
const STORAGE_PREFIX_P5 = 'cbt_homeroom_p5_v1_p5';

function safeStorageGet(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Abaikan error storage
  }
}

function normalizeClassName(val) {
  return String(val || '').trim().toUpperCase();
}

export default function HomeroomP5Page({
  currentUser = {},
  users = [],
  showToast = () => {},
}) {
  const [activeMode, setActiveMode] = useState('homeroom'); // 'homeroom' | 'p5'

  // Filter periode & kelas
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [semester, setSemester] = useState('Ganjil');
  const [selectedClass, setSelectedClass] = useState('');
  const [studentSearch, setStudentSearch] = useState('');

  // Daftar siswa dari props users
  const studentList = useMemo(() => {
    const list = Array.isArray(users) ? users : [];
    return list
      .filter((u) => String(u.role || '').toLowerCase() === 'siswa')
      .map((u) => ({
        ...u,
        class_name: normalizeClassName(u.class_name),
      }));
  }, [users]);

  const availableClasses = useMemo(() => {
    const setCls = new Set(
      studentList.map((s) => s.class_name).filter(Boolean)
    );
    return [...setCls].sort();
  }, [studentList]);

  useEffect(() => {
    if (!selectedClass && availableClasses.length > 0) {
      const userCls = normalizeClassName(currentUser?.class_name);
      if (userCls && availableClasses.includes(userCls)) {
        setSelectedClass(userCls);
      } else {
        setSelectedClass(availableClasses[0]);
      }
    }
  }, [availableClasses, currentUser?.class_name, selectedClass]);

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    const q = studentSearch.trim().toLowerCase();
    return studentList
      .filter((s) => s.class_name === normalizeClassName(selectedClass))
      .filter((s) => {
        if (!q) return true;
        return (
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.username || '').toLowerCase().includes(q) ||
          String(s.exam_number || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [studentList, selectedClass, studentSearch]);

  // =========================================================
  // BAGIAN 1: WALI KELAS (report_homeroom_records)
  // =========================================================
  const [homeroomMap, setHomeroomMap] = useState({});
  const [loadingHomeroom, setLoadingHomeroom] = useState(false);
  const [savingHomeroom, setSavingHomeroom] = useState(false);
  const [homeroomDbHint, setHomeroomDbHint] = useState('');

  const homeroomStorageKey = useMemo(
    () =>
      `${STORAGE_PREFIX_HOMEROOM}::${academicYear}::${semester}::${normalizeClassName(selectedClass)}`,
    [academicYear, semester, selectedClass]
  );

  const loadHomeroomData = useCallback(async () => {
    if (!selectedClass) {
      setHomeroomMap({});
      return;
    }

    setLoadingHomeroom(true);
    setHomeroomDbHint('');
    const localCache = safeStorageGet(homeroomStorageKey) || {};

    try {
      const { data, error } = await supabase
        .from('report_homeroom_records')
        .select('*')
        .eq('class_name', normalizeClassName(selectedClass))
        .eq('academic_year', academicYear)
        .eq('semester', semester);

      if (error) {
        setHomeroomDbHint(
          'Mode lokal aktif sementara: periksa tabel report_homeroom_records di Supabase jika ingin sinkronisasi cloud penuh.'
        );
        setHomeroomMap(localCache);
      } else {
        const merged = { ...localCache };
        (data || []).forEach((row) => {
          const sid = String(row.student_id);
          merged[sid] = {
            id: row.id,
            sick_days: Number(row.sick_days ?? 0),
            permit_days: Number(row.permit_days ?? 0),
            absent_days: Number(row.absent_days ?? 0),
            extracurricular: row.extracurricular || '',
            homeroom_note: row.homeroom_note || '',
            promotion_status: row.promotion_status || 'Naik Kelas / Lulus',
          };
        });
        setHomeroomMap(merged);
        safeStorageSet(homeroomStorageKey, merged);
      }
    } catch {
      setHomeroomMap(localCache);
    } finally {
      setLoadingHomeroom(false);
    }
  }, [selectedClass, academicYear, semester, homeroomStorageKey]);

  useEffect(() => {
    if (activeMode === 'homeroom') {
      loadHomeroomData();
    }
  }, [activeMode, loadHomeroomData]);

  const updateStudentHomeroomField = (studentId, field, value) => {
    const sid = String(studentId);
    setHomeroomMap((prev) => {
      const current = prev[sid] || {
        sick_days: 0,
        permit_days: 0,
        absent_days: 0,
        extracurricular: '',
        homeroom_note: '',
        promotion_status: 'Naik Kelas / Lulus',
      };
      const next = {
        ...prev,
        [sid]: {
          ...current,
          [field]: value,
        },
      };
      safeStorageSet(homeroomStorageKey, next);
      return next;
    });
  };

  const handleSaveHomeroomAll = async () => {
    if (!selectedClass || classStudents.length === 0 || savingHomeroom) return;
    setSavingHomeroom(true);

    try {
      const clsUpper = normalizeClassName(selectedClass);
      safeStorageSet(homeroomStorageKey, homeroomMap);

      const payloadRows = classStudents.map((stu) => {
        const rec = homeroomMap[String(stu.id)] || {};
        return {
          student_id: stu.id,
          class_name: clsUpper,
          academic_year: academicYear,
          semester,
          homeroom_teacher_id: currentUser?.id || null,
          sick_days: Math.max(0, Number(rec.sick_days) || 0),
          permit_days: Math.max(0, Number(rec.permit_days) || 0),
          absent_days: Math.max(0, Number(rec.absent_days) || 0),
          extracurricular: String(rec.extracurricular || '').trim(),
          homeroom_note: String(rec.homeroom_note || '').trim(),
          promotion_status: String(rec.promotion_status || 'Naik Kelas / Lulus').trim(),
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase
        .from('report_homeroom_records')
        .upsert(payloadRows, {
          onConflict: 'academic_year,semester,student_id',
        });

      if (error) {
        let fallbackOk = true;
        for (const row of payloadRows) {
          const { data: existingRow } = await supabase
            .from('report_homeroom_records')
            .select('id')
            .eq('academic_year', row.academic_year)
            .eq('semester', row.semester)
            .eq('student_id', row.student_id)
            .maybeSingle();

          const { error: singleErr } = existingRow?.id
            ? await supabase
                .from('report_homeroom_records')
                .update(row)
                .eq('id', existingRow.id)
            : await supabase
                .from('report_homeroom_records')
                .insert([row]);

          if (singleErr) {
            fallbackOk = false;
            break;
          }
        }
        if (!fallbackOk) {
          showToast(
            `Catatan wali kelas tersimpan lokal. Cek skema tabel report_homeroom_records: ${error.message}`,
            'error'
          );
          return;
        }
      }

      showToast(
        `Data Wali Kelas (${clsUpper} • ${academicYear} ${semester}) berhasil disimpan!`
      );
      await loadHomeroomData();
    } finally {
      setSavingHomeroom(false);
    }
  };

  // =========================================================
  // BAGIAN 2: PROJEK / KOKURIKULER (report_p5_records)
  // =========================================================
  const [projectTitle, setProjectTitle] = useState('Projek Penguatan Profil Pelajar Pancasila');
  const [projectTheme, setProjectTheme] = useState('Gaya Hidup Berkelanjutan');
  const [projectDimension, setProjectDimension] = useState(P5_DIMENSI_OPTIONS[0]);
  const [projectDescription, setProjectDescription] = useState('');
  const [p5StudentMap, setP5StudentMap] = useState({});
  const [loadingP5, setLoadingP5] = useState(false);
  const [savingP5, setSavingP5] = useState(false);
  const [p5DbHint, setP5DbHint] = useState('');

  const p5StorageKey = useMemo(
    () =>
      `${STORAGE_PREFIX_P5}::${academicYear}::${semester}::${normalizeClassName(selectedClass)}::${String(projectTitle || '').trim().toLowerCase()}`,
    [academicYear, semester, selectedClass, projectTitle]
  );

  const loadP5Data = useCallback(async () => {
    if (!selectedClass) {
      setP5StudentMap({});
      return;
    }

    setLoadingP5(true);
    setP5DbHint('');
    const localCache = safeStorageGet(p5StorageKey) || {};

    try {
      const { data, error } = await supabase
        .from('report_p5_records')
        .select('*')
        .eq('class_name', normalizeClassName(selectedClass))
        .eq('academic_year', academicYear)
        .eq('semester', semester);

      if (error) {
        setP5DbHint(
          'Mode lokal aktif sementara: periksa tabel report_p5_records di Supabase jika ingin sinkronisasi cloud penuh.'
        );
        setP5StudentMap(localCache);
      } else {
        const merged = { ...localCache };
        (data || []).forEach((row) => {
          if (row.project_title) setProjectTitle(row.project_title);
          if (row.project_theme) setProjectTheme(row.project_theme);
          if (row.dimension) setProjectDimension(row.dimension);
          if (row.description) setProjectDescription(row.description);

          const sid = String(row.student_id);
          merged[sid] = {
            id: row.id,
            achievement_level: row.achievement_level || row.predicate || 'BSH',
            notes: row.notes || row.project_note || '',
          };
        });
        setP5StudentMap(merged);
        safeStorageSet(p5StorageKey, merged);
      }
    } catch {
      setP5StudentMap(localCache);
    } finally {
      setLoadingP5(false);
    }
  }, [selectedClass, academicYear, semester, p5StorageKey]);

  useEffect(() => {
    if (activeMode === 'p5') {
      loadP5Data();
    }
  }, [activeMode, loadP5Data]);

  const updateStudentP5Field = (studentId, field, value) => {
    const sid = String(studentId);
    setP5StudentMap((prev) => {
      const current = prev[sid] || {
        achievement_level: 'BSH',
        notes: '',
      };
      const next = {
        ...prev,
        [sid]: {
          ...current,
          [field]: value,
        },
      };
      safeStorageSet(p5StorageKey, next);
      return next;
    });
  };

  const applyAchievementToAllStudents = (level) => {
    if (!P5_CAPAIAN_OPTIONS.includes(level)) return;
    setP5StudentMap((prev) => {
      const next = { ...prev };
      classStudents.forEach((stu) => {
        const sid = String(stu.id);
        next[sid] = {
          ...(next[sid] || { notes: '' }),
          achievement_level: level,
        };
      });
      safeStorageSet(p5StorageKey, next);
      return next;
    });
    showToast(`Capaian ${level} diterapkan ke ${classStudents.length} siswa di kelas ${selectedClass}.`);
  };

  const handleSaveP5All = async () => {
    if (!selectedClass || classStudents.length === 0 || savingP5) return;
    if (!String(projectTitle || '').trim()) {
      showToast('Judul projek / kokurikuler wajib diisi.', 'error');
      return;
    }

    setSavingP5(true);
    try {
      const clsUpper = normalizeClassName(selectedClass);
      const cleanTitle = String(projectTitle).trim();
      safeStorageSet(p5StorageKey, p5StudentMap);

      const payloadRows = classStudents.map((stu) => {
        const rec = p5StudentMap[String(stu.id)] || {};
        const level = P5_CAPAIAN_OPTIONS.includes(rec.achievement_level)
          ? rec.achievement_level
          : 'BSH';
        return {
          student_id: stu.id,
          class_name: clsUpper,
          academic_year: academicYear,
          semester,
          project_title: cleanTitle,
          project_theme: String(projectTheme || '').trim(),
          dimension: String(projectDimension || '').trim(),
          description: String(projectDescription || '').trim(),
          achievement_level: level,
          notes: String(rec.notes || '').trim(),
          updated_by: currentUser?.id || null,
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase
        .from('report_p5_records')
        .upsert(payloadRows, {
          onConflict: 'academic_year,semester,student_id',
        });

      if (error) {
        let fallbackOk = true;
        for (const row of payloadRows) {
          const { data: existingRow } = await supabase
            .from('report_p5_records')
            .select('id')
            .eq('academic_year', row.academic_year)
            .eq('semester', row.semester)
            .eq('student_id', row.student_id)
            .maybeSingle();

          const { error: singleErr } = existingRow?.id
            ? await supabase
                .from('report_p5_records')
                .update(row)
                .eq('id', existingRow.id)
            : await supabase
                .from('report_p5_records')
                .insert([row]);

          if (singleErr) {
            fallbackOk = false;
            break;
          }
        }
        if (!fallbackOk) {
          showToast(
            `Capaian projek tersimpan lokal. Cek skema tabel report_p5_records: ${error.message}`,
            'error'
          );
          return;
        }
      }

      showToast(
        `Capaian Projek "${cleanTitle}" (${clsUpper}) berhasil disimpan!`
      );
      await loadP5Data();
    } finally {
      setSavingP5(false);
    }
  };

  const isLoadingCurrent = activeMode === 'homeroom' ? loadingHomeroom : loadingP5;
  const isSavingCurrent = activeMode === 'homeroom' ? savingHomeroom : savingP5;
  const currentHint = activeMode === 'homeroom' ? homeroomDbHint : p5DbHint;

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* Header & Switcher Mode */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-800 flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-indigo-600" />
            <span>Wali Kelas & Projek / Kokurikuler (P5)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola kehadiran, catatan wali kelas (<code>report_homeroom_records</code>) dan capaian projek siswa (<code>report_p5_records</code>).
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setActiveMode('homeroom')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeMode === 'homeroom'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Wali Kelas</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('p5')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeMode === 'p5'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Projek / Kokurikuler (P5)</span>
          </button>
        </div>
      </div>

      {/* Filter Periode & Kelas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Tahun Ajaran
          </label>
          <select
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800"
          >
            <option value="2025/2026">2025/2026</option>
            <option value="2026/2027">2026/2027</option>
            <option value="2027/2028">2027/2028</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Semester
          </label>
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800"
          >
            <option value="Ganjil">Ganjil</option>
            <option value="Genap">Genap</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Pilih Kelas
          </label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-indigo-700"
          >
            <option value="">-- Pilih Kelas --</option>
            {availableClasses.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Cari Siswa
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Nama / NISN / No. Peserta..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs sm:text-sm"
            />
          </div>
        </div>
      </div>

      {currentHint && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
          {currentHint}
        </div>
      )}

      {/* Form Konfigurasi Projek P5 saat mode P5 aktif */}
      {activeMode === 'p5' && (
        <div className="bg-indigo-50/50 border border-indigo-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-indigo-950 flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 text-indigo-600" />
              <span>Identitas Projek / Kokurikuler</span>
            </h3>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-600 mr-1">
                Set semua siswa:
              </span>
              {P5_CAPAIAN_OPTIONS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => applyAchievementToAllStudents(lvl)}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-600 text-indigo-700 hover:text-white border border-indigo-200 text-[11px] font-extrabold transition"
                  title={CAPAIAN_LABEL[lvl]}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Judul Projek / Kokurikuler
              </label>
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="Contoh: Pengolahan Sampah Organik"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Tema Projek
              </label>
              <input
                type="text"
                value={projectTheme}
                onChange={(e) => setProjectTheme(e.target.value)}
                placeholder="Contoh: Kearifan Lokal / Gaya Hidup Berkelanjutan"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Dimensi Profil Pelajar Pancasila
              </label>
              <select
                value={projectDimension}
                onChange={(e) => setProjectDimension(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold"
              >
                {P5_DIMENSI_OPTIONS.map((dim) => (
                  <option key={dim} value={dim}>
                    {dim}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Deskripsi Singkat Projek
            </label>
            <input
              type="text"
              value={projectDescription}
              onChange={(e) => setProjectDescription(e.target.value)}
              placeholder="Ringkasan kegiatan projek / kokurikuler semester ini..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
            />
          </div>
        </div>
      )}

      {/* Action Bar Simpan */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Users className="w-4 h-4 text-indigo-600" />
          <span>
            Kelas <b>{selectedClass || '-'}</b> • Menampilkan{' '}
            <b>{classStudents.length}</b> siswa
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isLoadingCurrent || !selectedClass}
            onClick={() =>
              activeMode === 'homeroom' ? loadHomeroomData() : loadP5Data()
            }
            className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoadingCurrent ? 'animate-spin' : ''}`}
            />
            <span>Muat Ulang</span>
          </button>

          <button
            type="button"
            disabled={isSavingCurrent || !selectedClass || classStudents.length === 0}
            onClick={() =>
              activeMode === 'homeroom'
                ? handleSaveHomeroomAll()
                : handleSaveP5All()
            }
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
          >
            {isSavingCurrent ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>
              {isSavingCurrent
                ? 'Menyimpan...'
                : activeMode === 'homeroom'
                ? 'Simpan Data Wali Kelas'
                : 'Simpan Capaian Projek'}
            </span>
          </button>
        </div>
      </div>

      {/* Tabel Input Siswa */}
      {!selectedClass ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-10 text-center text-xs sm:text-sm text-slate-500">
          Pilih kelas terlebih dahulu untuk mengisi data siswa.
        </div>
      ) : isLoadingCurrent ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
          <p className="text-xs font-bold text-slate-600">
            Memuat data siswa & catatan rapor...
          </p>
        </div>
      ) : classStudents.length === 0 ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-10 text-center text-xs sm:text-sm text-slate-500">
          Tidak ada data siswa pada kelas <b>{selectedClass}</b>.
        </div>
      ) : activeMode === 'homeroom' ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase border-b border-slate-200">
              <tr>
                <th className="px-3 py-3 w-12 text-center">No</th>
                <th className="px-3 py-3">Siswa</th>
                <th className="px-2.5 py-3 w-20 text-center">Sakit</th>
                <th className="px-2.5 py-3 w-20 text-center">Izin</th>
                <th className="px-2.5 py-3 w-20 text-center">Alpha</th>
                <th className="px-3 py-3 min-w-[160px]">Ekstrakurikuler</th>
                <th className="px-3 py-3 min-w-[220px]">Catatan Wali Kelas</th>
                <th className="px-3 py-3 w-44">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classStudents.map((stu, idx) => {
                const sid = String(stu.id);
                const rec = homeroomMap[sid] || {
                  sick_days: 0,
                  permit_days: 0,
                  absent_days: 0,
                  extracurricular: '',
                  homeroom_note: '',
                  promotion_status: 'Naik Kelas / Lulus',
                };

                return (
                  <tr key={stu.id} className="hover:bg-slate-50/70 align-top">
                    <td className="px-3 py-3 text-center text-xs font-bold text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-bold text-slate-800">{stu.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {stu.exam_number || stu.username || '-'}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input
                        type="number"
                        min="0"
                        value={rec.sick_days ?? 0}
                        onChange={(e) =>
                          updateStudentHomeroomField(
                            stu.id,
                            'sick_days',
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-center text-xs font-bold"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input
                        type="number"
                        min="0"
                        value={rec.permit_days ?? 0}
                        onChange={(e) =>
                          updateStudentHomeroomField(
                            stu.id,
                            'permit_days',
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-center text-xs font-bold"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input
                        type="number"
                        min="0"
                        value={rec.absent_days ?? 0}
                        onChange={(e) =>
                          updateStudentHomeroomField(
                            stu.id,
                            'absent_days',
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-center text-xs font-bold"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={rec.extracurricular || ''}
                        onChange={(e) =>
                          updateStudentHomeroomField(
                            stu.id,
                            'extracurricular',
                            e.target.value
                          )
                        }
                        placeholder="Pramuka, Rohis, Bulutangkis..."
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <textarea
                        rows={2}
                        value={rec.homeroom_note || ''}
                        onChange={(e) =>
                          updateStudentHomeroomField(
                            stu.id,
                            'homeroom_note',
                            e.target.value
                          )
                        }
                        placeholder="Catatan perkembangan sikap & belajar siswa..."
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs resize-y"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={rec.promotion_status || 'Naik Kelas / Lulus'}
                        onChange={(e) =>
                          updateStudentHomeroomField(
                            stu.id,
                            'promotion_status',
                            e.target.value
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold"
                      >
                        <option value="Naik Kelas / Lulus">Naik Kelas / Lulus</option>
                        <option value="Tinggal Kelas / Perbaikan">Tinggal Kelas / Perbaikan</option>
                        <option value="Melanjutkan Semester">Melanjutkan Semester</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 text-[11px] uppercase border-b border-slate-200">
              <tr>
                <th className="px-3 py-3 w-12 text-center">No</th>
                <th className="px-3 py-3">Siswa</th>
                <th className="px-3 py-3 w-48">Capaian Projek</th>
                <th className="px-3 py-3">Catatan / Refleksi Siswa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classStudents.map((stu, idx) => {
                const sid = String(stu.id);
                const rec = p5StudentMap[sid] || {
                  achievement_level: 'BSH',
                  notes: '',
                };
                const level = rec.achievement_level || 'BSH';

                return (
                  <tr key={stu.id} className="hover:bg-slate-50/70 align-top">
                    <td className="px-3 py-3 text-center text-xs font-bold text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-bold text-slate-800">{stu.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {stu.exam_number || stu.username || '-'}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={level}
                        onChange={(e) =>
                          updateStudentP5Field(
                            stu.id,
                            'achievement_level',
                            e.target.value
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700"
                      >
                        {P5_CAPAIAN_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt} — {CAPAIAN_LABEL[opt]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={rec.notes || ''}
                        onChange={(e) =>
                          updateStudentP5Field(stu.id, 'notes', e.target.value)
                        }
                        placeholder="Catatan keterlibatan atau hasil projek siswa..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer Info */}
      <div className="flex items-center gap-2 text-[11px] text-slate-400">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>
          Predikat P5: <b>MB</b> = Mulai Berkembang, <b>SB</b> = Sedang Berkembang, <b>BSH</b> = Berkembang Sesuai Harapan, <b>SAB</b> = Sangat Berkembang.
        </span>
      </div>
    </div>
  );
}
