import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabase';

function normalizeClassToken(val) {
  return String(val || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function doesSubjectApplyToClass(subj, className) {
  const cls = normalizeClassToken(className);
  if (!cls) return true;

  let targetClasses = [];
  if (Array.isArray(subj?.target_classes)) {
    targetClasses = subj.target_classes;
  } else if (typeof subj?.target_classes === 'string' && subj.target_classes.trim()) {
    try {
      const parsed = JSON.parse(subj.target_classes);
      if (Array.isArray(parsed)) targetClasses = parsed;
    } catch {
      targetClasses = subj.target_classes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  const normalizedClasses = targetClasses
    .map((c) => normalizeClassToken(c))
    .filter(Boolean);

  if (normalizedClasses.length > 0) {
    return normalizedClasses.includes(cls);
  }

  const rawGrades = String(subj?.target_grades || '').trim().toUpperCase();
  if (!rawGrades) return true;

  const gradeTokens = rawGrades
    .split(/[,;/|\s]+/)
    .map((g) => g.trim())
    .filter(Boolean);

  if (gradeTokens.length === 0) return true;

  const prefixMatch = cls.match(/^(12|11|10|XII|XI|X)\b/i);
  const token = prefixMatch ? prefixMatch[1].toUpperCase() : cls.split('.')[0];

  const romanToArabic = { X: '10', XI: '11', XII: '12' };
  const arabicToRoman = { '10': 'X', '11': 'XI', '12': 'XII' };

  const candidates = new Set([token]);
  if (romanToArabic[token]) candidates.add(romanToArabic[token]);
  if (arabicToRoman[token]) candidates.add(arabicToRoman[token]);

  return gradeTokens.some((g) => candidates.has(g));
}

function resolveOfficialScore(gradeRow) {
  if (!gradeRow) return null;
  if (
    gradeRow.final_score !== null &&
    gradeRow.final_score !== undefined &&
    gradeRow.final_score !== ''
  ) {
    const parsed = Number(gradeRow.final_score);
    if (Number.isFinite(parsed)) return parsed;
  }

  const parts = [gradeRow.slm_avg, gradeRow.sts_score, gradeRow.sas_score]
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(Number)
    .filter((n) => Number.isFinite(n));

  if (parts.length > 0) {
    const avg = parts.reduce((a, b) => a + b, 0) / parts.length;
    return Number(avg.toFixed(2));
  }

  return null;
}

export default function ReportLedgerPrintPanel({
  users = [],
  assignedClasses = [],
  showToast = () => {},
}) {
  const [loading, setLoading] = useState(false);
  const [selectedClass, setSelectedClass] = useState('');
  const [settings, setSettings] = useState({
    school_name: 'SMA IT RIJALUL GOD',
    academic_year: '2026/2027',
    semester: 'Ganjil',
    principal_name: 'Kepala Sekolah',
    principal_nip: '-',
    report_date: 'Garut, Desember 2026',
  });

  const [subjects, setSubjects] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [grades, setGrades] = useState([]);
  const [homeroomRecords, setHomeroomRecords] = useState([]);

  const classOptions = useMemo(() => {
    if (Array.isArray(assignedClasses) && assignedClasses.length > 0) {
      return [...new Set(assignedClasses.map((c) => String(c).trim().toUpperCase()))].sort();
    }
    const list = (users || [])
      .filter((u) => u.role === 'siswa' && u.class_name)
      .map((u) => String(u.class_name).trim().toUpperCase());
    return [...new Set(list)].sort();
  }, [assignedClasses, users]);

  useEffect(() => {
    if (classOptions.length === 1 && !selectedClass) {
      setSelectedClass(classOptions[0]);
    }
  }, [classOptions, selectedClass]);

  const studentsInClass = useMemo(() => {
    if (!selectedClass) return [];
    const targetCls = normalizeClassToken(selectedClass);
    return (users || [])
      .filter(
        (u) =>
          u.role === 'siswa' &&
          normalizeClassToken(u.class_name) === targetCls
      )
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [users, selectedClass]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ data: setRow }, { data: subjRows }, { data: assignRows }] =
          await Promise.all([
            supabase
              .from('report_settings')
              .select('*')
              .order('id', { ascending: true })
              .limit(1)
              .maybeSingle(),
            supabase
              .from('report_subjects')
              .select('id, code, name, report_label, target_grades, target_classes, report_sort_order, is_active')
              .eq('is_active', true)
              .order('report_sort_order', { ascending: true, nullsFirst: false })
              .order('name', { ascending: true }),
            supabase
              .from('report_teacher_assignments')
              .select('teacher_id, class_name, subject_id, assignment_role, academic_year, semester'),
          ]);

        if (!active) return;
        if (setRow) {
          setSettings((prev) => ({ ...prev, ...setRow }));
        }
        setSubjects(Array.isArray(subjRows) ? subjRows : []);
        setAssignments(Array.isArray(assignRows) ? assignRows : []);
      } catch (err) {
        showToast(`Gagal memuat master leger: ${err.message}`, 'error');
      }
    })();
    return () => {
      active = false;
    };
  }, [showToast]);

  const loadLedgerData = async () => {
    if (!selectedClass) {
      setGrades([]);
      setHomeroomRecords([]);
      return;
    }

    setLoading(true);
    try {
      const studentIds = studentsInClass
        .map((s) => String(s.id || '').trim())
        .filter(Boolean);

      const [{ data: grRows, error: grErr }, { data: hrRows, error: hrErr }] =
        await Promise.all([
          studentIds.length > 0
            ? supabase
                .from('report_grades')
                .select(
                  'id, student_id, subject_id, class_name, slm_avg, sts_score, sas_score, final_score'
                )
                .eq('academic_year', settings.academic_year)
                .eq('semester', settings.semester)
                .in('student_id', studentIds)
            : Promise.resolve({ data: [], error: null }),
          supabase
            .from('report_homeroom_records')
            .select('student_id, sick_days, permit_days, alpha_days, promotion_status')
            .eq('academic_year', settings.academic_year)
            .eq('semester', settings.semester)
            .eq('class_name', selectedClass),
        ]);

      if (grErr) throw grErr;
      if (hrErr) throw hrErr;

      setGrades(Array.isArray(grRows) ? grRows : []);
      setHomeroomRecords(Array.isArray(hrRows) ? hrRows : []);
    } catch (err) {
      showToast(`Gagal memuat leger rapor: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLedgerData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, settings.academic_year, settings.semester, studentsInClass]);

  const classSubjects = useMemo(() => {
    const targetCls = normalizeClassToken(selectedClass);
    const plottedIds = new Set(
      (assignments || [])
        .filter((a) => {
          const roleOk = !a.assignment_role || a.assignment_role === 'subject_teacher';
          const ayOk = !a.academic_year || a.academic_year === settings.academic_year;
          const semOk = !a.semester || a.semester === settings.semester;
          const clsOk = !a.class_name || normalizeClassToken(a.class_name) === targetCls;
          return roleOk && ayOk && semOk && clsOk;
        })
        .map((a) => String(a.subject_id || '').trim())
        .filter(Boolean)
    );

    const gradedIds = new Set(
      (grades || []).map((g) => String(g.subject_id || '').trim()).filter(Boolean)
    );

    return (subjects || []).filter(
      (subj) =>
        doesSubjectApplyToClass(subj, selectedClass) ||
        plottedIds.has(String(subj.id)) ||
        gradedIds.has(String(subj.id))
    );
  }, [subjects, assignments, grades, selectedClass, settings.academic_year, settings.semester]);

  const ledgerRows = useMemo(() => {
    const gradeLookup = new Map();
    (grades || []).forEach((g) => {
      const key = `${String(g.student_id).trim()}__${String(g.subject_id).trim()}`;
      gradeLookup.set(key, g);
    });

    const hrLookup = new Map();
    (homeroomRecords || []).forEach((h) => {
      hrLookup.set(String(h.student_id).trim(), h);
    });

    const baseRows = studentsInClass.map((stu, idx) => {
      const sid = String(stu.id).trim();
      const scoresBySubj = {};
      const validScores = [];

      classSubjects.forEach((subj) => {
        const subId = String(subj.id).trim();
        const rec = gradeLookup.get(`${sid}__${subId}`);
        const exactScore = resolveOfficialScore(rec);
        scoresBySubj[subId] = exactScore;
        if (exactScore !== null && Number.isFinite(exactScore)) {
          validScores.push(exactScore);
        }
      });

      const totalScore =
        validScores.length > 0
          ? Number(validScores.reduce((a, b) => a + b, 0).toFixed(2))
          : 0;
      const avgScore =
        validScores.length > 0
          ? Number((totalScore / validScores.length).toFixed(2))
          : null;

      const hr = hrLookup.get(sid) || {};

      return {
        no: idx + 1,
        studentId: sid,
        nis: stu.username || '-',
        name: stu.name || '-',
        scoresBySubj,
        totalScore,
        avgScore,
        sickDays: hr.sick_days ?? 0,
        permitDays: hr.permit_days ?? 0,
        alphaDays: hr.alpha_days ?? 0,
        promotionStatus: hr.promotion_status || '-',
      };
    });

    // Hitung peringkat berdasarkan rata-rata nilai
    const sortedForRank = [...baseRows]
      .filter((r) => r.avgScore !== null)
      .sort((a, b) => b.avgScore - a.avgScore);

    const rankMap = new Map();
    sortedForRank.forEach((r, idx) => {
      rankMap.set(r.studentId, idx + 1);
    });

    return baseRows.map((r) => ({
      ...r,
      rank: rankMap.get(r.studentId) || '-',
    }));
  }, [studentsInClass, classSubjects, grades, homeroomRecords]);

  const handleExportExcel = () => {
    if (!selectedClass || ledgerRows.length === 0) {
      showToast('Tidak ada data leger untuk diunduh.', 'error');
      return;
    }

    const exportData = ledgerRows.map((r) => {
      const row = {
        No: r.no,
        NIS: r.nis,
        Nama_Peserta_Didik: r.name,
      };
      classSubjects.forEach((subj) => {
        const label = subj.report_label || subj.name;
        const val = r.scoresBySubj[String(subj.id).trim()];
        row[label] = val !== null && val !== undefined ? val : '';
      });
      row.Jumlah = r.totalScore || '';
      row.Rata_Rata = r.avgScore !== null ? r.avgScore : '';
      row.Peringkat = r.rank;
      row.Sakit = r.sickDays;
      row.Izin = r.permitDays;
      row.Alpa = r.alphaDays;
      return row;
    });

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Leger_${selectedClass}`);
    XLSX.writeFile(
      wb,
      `Leger_Rapor_${selectedClass}_${settings.semester}_${settings.academic_year.replace('/', '-')}.xlsx`
    );
    showToast(`Leger Excel kelas ${selectedClass} berhasil diunduh.`);
  };

  const handlePrintLedger = () => {
    if (!selectedClass || ledgerRows.length === 0) {
      showToast('Tidak ada data leger untuk dicetak.', 'error');
      return;
    }
    window.print();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold text-slate-800 text-base">
              Leger Rapor Peserta Didik (Nilai Resmi Guru Mapel)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Periode: <strong>{settings.academic_year}</strong> ({settings.semester}) — Menampilkan nilai akhir persis sesuai input guru mata pelajaran.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white text-slate-800 focus:border-indigo-500 outline-none"
            >
              <option value="">-- Pilih Kelas --</option>
              {classOptions.map((cls) => (
                <option key={cls} value={cls}>
                  Kelas {cls}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadLedgerData}
              disabled={!selectedClass || loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!selectedClass || ledgerRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>

            <button
              type="button"
              onClick={handlePrintLedger}
              disabled={!selectedClass || ledgerRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak Leger
            </button>
          </div>
        </div>
      </div>

      {!selectedClass ? (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
          Pilih kelas terlebih dahulu untuk menampilkan leger rapor.
        </div>
      ) : loading ? (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
          Menyusun data leger rapor kelas {selectedClass}...
        </div>
      ) : (
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="hidden print:block text-center border-b border-slate-800 pb-3 mb-3">
            <div className="font-bold text-base uppercase">{settings.school_name}</div>
            <div className="font-bold text-sm">
              LEGER NILAI RAPOR PESERTA DIDIK — KELAS {selectedClass}
            </div>
            <div className="text-xs">
              Tahun Pelajaran {settings.academic_year} • Semester {settings.semester}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 text-slate-700 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-2.5 py-2.5 text-center border-r border-slate-200 w-10">
                    No
                  </th>
                  <th className="px-3 py-2.5 border-r border-slate-200 min-w-[180px]">
                    Nama Peserta Didik
                  </th>
                  {classSubjects.map((subj) => (
                    <th
                      key={subj.id}
                      className="px-2.5 py-2.5 text-center border-r border-slate-200 min-w-[76px]"
                      title={subj.name}
                    >
                      {subj.report_label || subj.name}
                    </th>
                  ))}
                  <th className="px-2.5 py-2.5 text-center border-r border-slate-200 bg-indigo-50/60">
                    Jumlah
                  </th>
                  <th className="px-2.5 py-2.5 text-center border-r border-slate-200 bg-indigo-50/60">
                    Rata-Rata
                  </th>
                  <th className="px-2.5 py-2.5 text-center border-r border-slate-200">
                    Rank
                  </th>
                  <th className="px-2 py-2.5 text-center border-r border-slate-200">
                    S
                  </th>
                  <th className="px-2 py-2.5 text-center border-r border-slate-200">
                    I
                  </th>
                  <th className="px-2 py-2.5 text-center">A</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerRows.map((row) => (
                  <tr key={row.studentId} className="hover:bg-slate-50/70">
                    <td className="px-2.5 py-2 text-center border-r border-slate-100 text-slate-500">
                      {row.no}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-100">
                      <div className="font-bold text-slate-800">{row.name}</div>
                      <div className="text-[10px] text-slate-400">{row.nis}</div>
                    </td>
                    {classSubjects.map((subj) => {
                      const val = row.scoresBySubj[String(subj.id).trim()];
                      return (
                        <td
                          key={subj.id}
                          className="px-2.5 py-2 text-center border-r border-slate-100 font-semibold text-slate-800"
                        >
                          {val !== null && val !== undefined ? val : '-'}
                        </td>
                      );
                    })}
                    <td className="px-2.5 py-2 text-center border-r border-slate-100 font-bold text-slate-800 bg-indigo-50/30">
                      {row.totalScore || '-'}
                    </td>
                    <td className="px-2.5 py-2 text-center border-r border-slate-100 font-extrabold text-indigo-700 bg-indigo-50/30">
                      {row.avgScore !== null ? row.avgScore : '-'}
                    </td>
                    <td className="px-2.5 py-2 text-center border-r border-slate-100 font-bold">
                      {row.rank}
                    </td>
                    <td className="px-2 py-2 text-center border-r border-slate-100">
                      {row.sickDays}
                    </td>
                    <td className="px-2 py-2 text-center border-r border-slate-100">
                      {row.permitDays}
                    </td>
                    <td className="px-2 py-2 text-center">{row.alphaDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 print:hidden">
            {grades.length > 0 ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  Tersinkronisasi dengan {grades.length} entri nilai rapor resmi dari guru mata pelajaran.
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Belum ada nilai tersimpan di tabel <code>report_grades</code> untuk periode {settings.academic_year} ({settings.semester}).
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
