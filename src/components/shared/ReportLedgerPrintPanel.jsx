import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trophy,
  Table2,
  SlidersHorizontal,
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

function pickFirstNonEmpty(obj, keys = [], fallback = '') {
  if (!obj || typeof obj !== 'object') return fallback;
  for (const k of keys) {
    const v = obj[k];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      return String(v).trim();
    }
  }
  return fallback;
}

function formatGenderShort(rawGender) {
  const g = String(rawGender || '').trim().toUpperCase();
  if (!g) return '-';
  if (g === 'L' || g === 'LK' || g.startsWith('LAKI') || g === 'MALE') return 'L';
  if (g === 'P' || g === 'PR' || g === 'N' || g.startsWith('PEREMPUAN') || g.startsWith('WANITA') || g === 'FEMALE') {
    return 'P';
  }
  return g;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatIndoNumber(val, decimals = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '-';
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

const JUARA_LABELS = ['PERTAMA', 'KEDUA', 'KETIGA'];
const STORAGE_REKAP_SK_KEY = 'erapor_rekap_juara_sk_settings_v1';

const CLASS_ROW_PALETTES = [
  {
    screenClass: 'bg-sky-50/75 hover:bg-sky-100/70',
    badgeClass: 'bg-sky-100 text-sky-800 border border-sky-200',
    printHex: '#f0f9ff',
  },
  {
    screenClass: 'bg-emerald-50/75 hover:bg-emerald-100/70',
    badgeClass: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    printHex: '#ecfdf5',
  },
  {
    screenClass: 'bg-violet-50/75 hover:bg-violet-100/70',
    badgeClass: 'bg-violet-100 text-violet-800 border border-violet-200',
    printHex: '#f5f3ff',
  },
  {
    screenClass: 'bg-rose-50/75 hover:bg-rose-100/70',
    badgeClass: 'bg-rose-100 text-rose-800 border border-rose-200',
    printHex: '#fff1f2',
  },
  {
    screenClass: 'bg-cyan-50/75 hover:bg-cyan-100/70',
    badgeClass: 'bg-cyan-100 text-cyan-800 border border-cyan-200',
    printHex: '#ecfeff',
  },
  {
    screenClass: 'bg-lime-50/75 hover:bg-lime-100/70',
    badgeClass: 'bg-lime-100 text-lime-800 border border-lime-200',
    printHex: '#f7fee7',
  },
];

export default function ReportLedgerPrintPanel({
  users = [],
  assignedClasses = [],
  showToast = () => {},
}) {
  const [activeTab, setActiveTab] = useState('leger'); // 'leger' | 'rekap_juara'
  const [loading, setLoading] = useState(false);
  const [selectedClass, setSelectedClass] = useState('');
  const [showSkConfig, setShowSkConfig] = useState(false);

  const [settings, setSettings] = useState({
    school_name: 'SMA IT RIJALUL GOD',
    academic_year: '2026/2027',
    semester: 'Ganjil',
    principal_name: 'Kepala Sekolah',
    principal_nip: '-',
    report_date: 'Garut, 23 Desember 2026',
  });

  const savedSkLocal = useMemo(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_REKAP_SK_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }, []);

  const [skNumber, setSkNumber] = useState(
    savedSkLocal.skNumber || '005.06/SMA-IT/Kep.Rank/XII/2026'
  );
  const [eventTitle, setEventTitle] = useState(
    savedSkLocal.eventTitle || 'REKAPITULASI JUARA KEGIATAN SAS TAHUN AJARAN 2026/2027'
  );
  const [wakaRoleTitle, setWakaRoleTitle] = useState(
    savedSkLocal.wakaRoleTitle || 'Wakabid. Kurikulum'
  );
  const [wakaName, setWakaName] = useState(
    savedSkLocal.wakaName || 'Wakabid. Kurikulum'
  );
  const [skTitimangsa, setSkTitimangsa] = useState(
    savedSkLocal.skTitimangsa || 'Garut, 23 Desember 2026'
  );
  const [topPerClassCount, setTopPerClassCount] = useState(
    savedSkLocal.topPerClassCount || 3
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_REKAP_SK_KEY,
        JSON.stringify({
          skNumber,
          eventTitle,
          wakaRoleTitle,
          wakaName,
          skTitimangsa,
          topPerClassCount,
        })
      );
    } catch {
      // Abaikan jika storage penuh
    }
  }, [skNumber, eventTitle, wakaRoleTitle, wakaName, skTitimangsa, topPerClassCount]);

  const [subjects, setSubjects] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [grades, setGrades] = useState([]);
  const [allGradesForRank, setAllGradesForRank] = useState([]);
  const [homeroomRecords, setHomeroomRecords] = useState([]);
  const [studentProfiles, setStudentProfiles] = useState([]);
  const [masterStudents, setMasterStudents] = useState([]);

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

  const allStudentsInScope = useMemo(() => {
    const allowedSet = new Set(classOptions.map(normalizeClassToken));
    return (users || [])
      .filter((u) => {
        if (u.role !== 'siswa') return false;
        const clsNorm = normalizeClassToken(u.class_name);
        if (!clsNorm) return false;
        return allowedSet.size === 0 || allowedSet.has(clsNorm);
      })
      .sort((a, b) => {
        const clsCmp = String(a.class_name || '').localeCompare(String(b.class_name || ''), 'id', {
          numeric: true,
        });
        if (clsCmp !== 0) return clsCmp;
        return String(a.name || '').localeCompare(String(b.name || ''), 'id');
      });
  }, [users, classOptions]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const fetchAllRows = async (tableName) => {
          const pageSize = 1000;
          let from = 0;
          const out = [];
          while (true) {
            const { data, error } = await supabase
              .from(tableName)
              .select('*')
              .range(from, from + pageSize - 1);
            if (error) break;
            const rows = Array.isArray(data) ? data : [];
            out.push(...rows);
            if (rows.length < pageSize) break;
            from += pageSize;
            if (from > 50000) break;
          }
          return out;
        };

        const [
          { data: setRow },
          { data: subjRows },
          { data: assignRows },
          profRows,
          stuMasterRows,
        ] = await Promise.all([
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
          fetchAllRows('report_student_profiles'),
          fetchAllRows('students'),
        ]);

        if (!active) return;
        if (setRow) {
          setSettings((prev) => ({ ...prev, ...setRow }));
          if (!savedSkLocal.eventTitle && setRow.academic_year) {
            setEventTitle(`REKAPITULASI JUARA KEGIATAN SAS TAHUN AJARAN ${setRow.academic_year}`);
          }
        }
        setSubjects(Array.isArray(subjRows) ? subjRows : []);
        setAssignments(Array.isArray(assignRows) ? assignRows : []);
        setStudentProfiles(profRows);
        setMasterStudents(stuMasterRows);
      } catch (err) {
        showToast(`Gagal memuat master leger: ${err.message}`, 'error');
      }
    })();
    return () => {
      active = false;
    };
  }, [showToast, savedSkLocal.eventTitle]);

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

  const loadAllGradesForChampions = async () => {
    setLoading(true);
    try {
      const pageSize = 1000;
      let from = 0;
      const collected = [];
      while (true) {
        const { data: batch, error } = await supabase
          .from('report_grades')
          .select('id, student_id, subject_id, class_name, slm_avg, sts_score, sas_score, final_score')
          .eq('academic_year', settings.academic_year)
          .eq('semester', settings.semester)
          .range(from, from + pageSize - 1);
        if (error) throw error;
        const rows = Array.isArray(batch) ? batch : [];
        collected.push(...rows);
        if (rows.length < pageSize) break;
        from += pageSize;
        if (from > 100000) break;
      }
      setAllGradesForRank(collected);
    } catch (err) {
      showToast(`Gagal memuat data rekap juara: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'leger') {
      loadLedgerData();
    } else {
      loadAllGradesForChampions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, selectedClass, settings.academic_year, settings.semester, studentsInClass]);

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

    const sortedForRank = [...baseRows]
      .filter((r) => r.avgScore !== null)
      .sort((a, b) => b.avgScore - a.avgScore || b.totalScore - a.totalScore);

    const rankMap = new Map();
    sortedForRank.forEach((r, idx) => {
      rankMap.set(r.studentId, idx + 1);
    });

    return baseRows.map((r) => ({
      ...r,
      rank: rankMap.get(r.studentId) || '-',
    }));
  }, [studentsInClass, classSubjects, grades, homeroomRecords]);

  // Kalkulasi Rekapitulasi Juara (Juara 1, 2, 3 per kelas + Juara Umum)
  const rekapJuaraData = useMemo(() => {
    const activeSubjIdSet = new Set(
      (subjects || []).map((s) => String(s.id || '').trim()).filter(Boolean)
    );

    const profByKey = new Map();
    (studentProfiles || []).forEach((p) => {
      [p.student_id, p.user_id, p.id, p.nis, p.nisn, p.username]
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
        .forEach((k) => {
          if (!profByKey.has(k)) profByKey.set(k, p);
        });
    });

    const masterByKey = new Map();
    (masterStudents || []).forEach((m) => {
      [m.id, m.user_id, m.nis, m.nisn, m.username]
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
        .forEach((k) => {
          if (!masterByKey.has(k)) masterByKey.set(k, m);
        });
    });

    const gradesByStudent = new Map();
    (allGradesForRank || []).forEach((gr) => {
      const sid = String(gr.student_id || '').trim();
      const subId = String(gr.subject_id || '').trim();
      if (!sid || !subId) return;
      if (activeSubjIdSet.size > 0 && !activeSubjIdSet.has(subId)) return;
      const score = resolveOfficialScore(gr);
      if (score === null || !Number.isFinite(score)) return;
      if (!gradesByStudent.has(sid)) gradesByStudent.set(sid, new Map());
      gradesByStudent.get(sid).set(subId, score);
    });

    const allEvaluatedStudents = allStudentsInScope.map((stu) => {
      const sid = String(stu.id || '').trim();
      const lookupKeys = [sid, stu.username, stu.nis, stu.nisn]
        .map((v) => String(v ?? '').trim())
        .filter(Boolean);

      let prof = null;
      let master = null;
      for (const k of lookupKeys) {
        if (!prof && profByKey.has(k)) prof = profByKey.get(k);
        if (!master && masterByKey.has(k)) master = masterByKey.get(k);
      }

      const mergedBio = {
        ...(master?.biodata && typeof master.biodata === 'object' ? master.biodata : {}),
        ...(prof || {}),
        ...(master || {}),
        ...(stu || {}),
      };

      const subjMap = gradesByStudent.get(sid) || new Map();
      const scoreValues = Array.from(subjMap.values());
      const totalScore =
        scoreValues.length > 0
          ? Number(scoreValues.reduce((a, b) => a + b, 0).toFixed(2))
          : 0;
      const avgScore =
        scoreValues.length > 0
          ? Number((totalScore / scoreValues.length).toFixed(2))
          : 0;

      const jk = formatGenderShort(
        pickFirstNonEmpty(mergedBio, ['gender', 'jenis_kelamin', 'sex'])
      );
      const fatherName = pickFirstNonEmpty(
        mergedBio,
        ['father_name', 'nama_ayah', 'ayah_nama', 'ayah'],
        '-'
      );
      const address = pickFirstNonEmpty(
        mergedBio,
        ['address', 'alamat', 'alamat_siswa', 'alamat_peserta_didik'],
        '-'
      );

      return {
        studentId: sid,
        name: String(stu.name || '-').toUpperCase(),
        jk,
        className: String(stu.class_name || '-').trim().toUpperCase(),
        fatherName: fatherName.toUpperCase(),
        address,
        subjectCount: scoreValues.length,
        totalScore,
        avgScore,
      };
    });

    // Ranking umum seluruh sekolah berdasarkan Rata-Rata lalu Jumlah Total
    const rankedOverall = [...allEvaluatedStudents]
      .filter((s) => s.subjectCount > 0)
      .sort((a, b) => b.avgScore - a.avgScore || b.totalScore - a.totalScore);

    const overallRankMap = new Map();
    rankedOverall.forEach((s, idx) => {
      overallRankMap.set(s.studentId, idx + 1);
    });

    const withOverallRank = allEvaluatedStudents.map((s) => ({
      ...s,
      overallRank: overallRankMap.get(s.studentId) || '-',
    }));

    // Kelompokkan per kelas dan ambil Juara 1, 2, 3 tiap kelas
    const byClass = new Map();
    withOverallRank.forEach((s) => {
      if (!byClass.has(s.className)) byClass.set(s.className, []);
      byClass.get(s.className).push(s);
    });

    const sortedClassNames = Array.from(byClass.keys()).sort((a, b) =>
      a.localeCompare(b, 'id', { numeric: true })
    );

    const championRows = [];
    const topN = Math.max(1, Math.min(5, Number(topPerClassCount) || 3));

    sortedClassNames.forEach((clsName, clsIdx) => {
      const palette = CLASS_ROW_PALETTES[clsIdx % CLASS_ROW_PALETTES.length];
      const members = (byClass.get(clsName) || [])
        .filter((m) => m.subjectCount > 0)
        .sort((a, b) => b.avgScore - a.avgScore || b.totalScore - a.totalScore);

      members.slice(0, topN).forEach((m, idx) => {
        championRows.push({
          ...m,
          no: championRows.length + 1,
          juaraLabel: JUARA_LABELS[idx] || `KE-${idx + 1}`,
          isUmum: false,
          rowTheme: palette,
        });
      });
    });

    // Baris JUARA UMUM di paling bawah
    const topOverallStudent = rankedOverall[0] || null;
    if (topOverallStudent) {
      championRows.push({
        ...topOverallStudent,
        overallRank: 1,
        no: championRows.length + 1,
        juaraLabel: 'UMUM',
        isUmum: true,
      });
    }

    return {
      championRows,
      totalEvaluated: rankedOverall.length,
    };
  }, [
    subjects,
    studentProfiles,
    masterStudents,
    allGradesForRank,
    allStudentsInScope,
    topPerClassCount,
  ]);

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

  const handleExportChampionsExcel = () => {
    if (rekapJuaraData.championRows.length === 0) {
      showToast('Belum ada data nilai untuk menyusun Rekapitulasi Juara.', 'error');
      return;
    }

    const exportData = rekapJuaraData.championRows.map((r) => ({
      NO: r.no,
      NAMA: r.name,
      JK: r.jk,
      KELAS: r.className,
      AYAH: r.fatherName,
      ALAMAT: r.address,
      JUARA: r.juaraLabel,
      JML_TOTAL: r.totalScore,
      RATA_RATA: r.avgScore,
      RANKING: r.overallRank,
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Juara');
    XLSX.writeFile(
      wb,
      `Rekapitulasi_Juara_${settings.semester}_${settings.academic_year.replace('/', '-')}.xlsx`
    );
    showToast('File Excel Rekapitulasi Juara berhasil diunduh.');
  };

  const handlePrintChampionsPdf = () => {
    if (rekapJuaraData.championRows.length === 0) {
      showToast('Belum ada data nilai untuk dicetak.', 'error');
      return;
    }

    const win = window.open('', '_blank', 'width=1120,height=780');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const rowsHtml = rekapJuaraData.championRows
      .map((r) => {
        const trClass = r.isUmum ? 'row-umum' : '';
        const bgStyle = !r.isUmum && r.rowTheme?.printHex ? `style="background-color:${r.rowTheme.printHex} !important;"` : '';
        return `
          <tr class="${trClass}" ${bgStyle}>
            <td style="text-align:center;">${r.no}</td>
            <td>${escapeHtml(r.name)}</td>
            <td style="text-align:center;">${escapeHtml(r.jk)}</td>
            <td style="text-align:center;">${escapeHtml(r.className)}</td>
            <td>${escapeHtml(r.fatherName)}</td>
            <td>${escapeHtml(r.address)}</td>
            <td style="text-align:center;">${escapeHtml(r.juaraLabel)}</td>
            <td style="text-align:center;">${escapeHtml(formatIndoNumber(r.totalScore, 0))}</td>
            <td style="text-align:center;">${escapeHtml(formatIndoNumber(r.avgScore, 2))}</td>
            <td style="text-align:center;">${escapeHtml(String(r.overallRank))}</td>
          </tr>
        `;
      })
      .join('');

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${escapeHtml(eventTitle)}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            color: #000000;
            font-size: 8.5pt;
            margin: 0;
            padding: 14px;
            background: #ffffff;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .sk-header {
            font-size: 8pt;
            font-weight: 700;
            margin-bottom: 6px;
            text-transform: uppercase;
          }
          .doc-title {
            text-align: center;
            font-size: 11pt;
            font-weight: 700;
            text-transform: uppercase;
            margin: 2px 0 10px 0;
            letter-spacing: 0.3px;
          }
          table.rekap-table {
            width: 100%;
            border-collapse: collapse;
            border: 1.5px solid #000000;
            font-size: 8pt;
          }
          table.rekap-table th,
          table.rekap-table td {
            border: 1px solid #000000;
            padding: 3.5px 5px;
            vertical-align: middle;
          }
          table.rekap-table thead th {
            background-color: #f1f5f9 !important;
            font-weight: 700;
            text-align: center;
            font-size: 8pt;
          }
          .vertical-th {
            writing-mode: vertical-rl;
            transform: rotate(180deg);
            white-space: nowrap;
            padding: 6px 3px !important;
            height: 62px;
          }
          tr.row-umum td {
            font-weight: 700;
            background-color: #f8fafc !important;
            border-top: 1.5px solid #000000;
          }
          .ttd-wrap {
            width: 100%;
            margin-top: 18px;
            display: flex;
            justify-content: space-between;
            padding: 0 28px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .ttd-box {
            text-align: center;
            font-size: 8.5pt;
            line-height: 1.35;
            min-width: 210px;
          }
          .ttd-space {
            height: 48px;
          }
          .ttd-name {
            font-weight: 700;
            text-decoration: underline;
            text-transform: uppercase;
          }
          @media print {
            @page {
              size: A4 landscape;
              margin: 8mm 10mm 8mm 10mm;
            }
            body {
              padding: 0;
            }
          }
        </style>
      </head>
      <body>
        <div class="sk-header">LAMPIRAN SK NOMOR : ${escapeHtml(skNumber)}</div>
        <div class="doc-title">${escapeHtml(eventTitle)}</div>

        <table class="rekap-table">
          <thead>
            <tr>
              <th rowspan="2" style="width:28px;">NO</th>
              <th rowspan="2" style="width:175px;">NAMA</th>
              <th rowspan="2" style="width:28px;">JK</th>
              <th rowspan="2" style="width:54px;">KELAS</th>
              <th rowspan="2" style="width:120px;">AYAH</th>
              <th rowspan="2">ALAMAT</th>
              <th rowspan="2" style="width:68px;">JUARA</th>
              <th colspan="2">NILAI</th>
              <th rowspan="2" style="width:36px;"><div class="vertical-th">RANKING</div></th>
            </tr>
            <tr>
              <th style="width:46px;"><div class="vertical-th">JML TOTAL</div></th>
              <th style="width:48px;"><div class="vertical-th">RATA-RATA</div></th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="ttd-wrap">
          <div class="ttd-box">
            Mengetahui,<br/>
            Kepala Sekolah
            <div class="ttd-space"></div>
            <div class="ttd-name">${escapeHtml(settings.principal_name || 'Kepala Sekolah')}</div>
            ${settings.principal_nip && settings.principal_nip !== '-' ? `<div>NIP. ${escapeHtml(settings.principal_nip)}</div>` : ''}
          </div>

          <div class="ttd-box">
            ${escapeHtml(skTitimangsa)}<br/>
            ${escapeHtml(wakaRoleTitle)}
            <div class="ttd-space"></div>
            <div class="ttd-name">${escapeHtml(wakaName)}</div>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 250);
          };
        </script>
      </body>
      </html>
    `);
    win.document.close();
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
              {activeTab === 'leger'
                ? 'Leger Rapor Peserta Didik (Nilai Resmi Guru Mapel)'
                : 'Rekapitulasi Juara Kelas & Juara Umum (Lampiran SK)'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Periode: <strong>{settings.academic_year}</strong> ({settings.semester}) —{' '}
              {activeTab === 'leger'
                ? 'Menampilkan nilai akhir persis sesuai input guru mata pelajaran.'
                : 'Otomatis menyusun Juara 1, 2, 3 per kelas dan Juara Umum seluruh sekolah.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('leger')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeTab === 'leger'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Leger Per Kelas
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('rekap_juara')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeTab === 'rekap_juara'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" />
                Rekap Juara
              </button>
            </div>

            {activeTab === 'leger' ? (
              <>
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
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowSkConfig((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition ${
                    showSkConfig
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Pengaturan SK &amp; TTD
                </button>

                <button
                  type="button"
                  onClick={loadAllGradesForChampions}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>

                <button
                  type="button"
                  onClick={handleExportChampionsExcel}
                  disabled={rekapJuaraData.championRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Excel
                </button>

                <button
                  type="button"
                  onClick={handlePrintChampionsPdf}
                  disabled={rekapJuaraData.championRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Rekap Juara
                </button>
              </>
            )}
          </div>
        </div>

        {activeTab === 'rekap_juara' && showSkConfig && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Nomor Lampiran SK
              </label>
              <input
                type="text"
                value={skNumber}
                onChange={(e) => setSkNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Judul Rekapitulasi Juara
              </label>
              <input
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Tempat &amp; Tanggal TTD
              </label>
              <input
                type="text"
                value={skTitimangsa}
                onChange={(e) => setSkTitimangsa(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Jabatan &amp; Nama Penandatangan Kanan
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={wakaRoleTitle}
                  onChange={(e) => setWakaRoleTitle(e.target.value)}
                  placeholder="Wakabid. Kurikulum"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                />
                <input
                  type="text"
                  value={wakaName}
                  onChange={(e) => setWakaName(e.target.value)}
                  placeholder="Nama Lengkap"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Jumlah Juara Per Kelas
              </label>
              <select
                value={topPerClassCount}
                onChange={(e) => setTopPerClassCount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white text-slate-800"
              >
                <option value={3}>3 Besar (Pertama, Kedua, Ketiga)</option>
                <option value={1}>Juara 1 Saja per Kelas</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {activeTab === 'rekap_juara' ? (
        loading ? (
          <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            Menghitung peringkat seluruh kelas dan menyusun Rekapitulasi Juara...
          </div>
        ) : (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="pb-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                LAMPIRAN SK NOMOR : {skNumber}
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 uppercase mt-0.5">
                {eventTitle}
              </div>
            </div>

            <div className="overflow-x-auto overflow-hidden rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-xs border-separate border-spacing-0">
                <thead className="bg-slate-100 text-slate-800 uppercase">
                  <tr>
                    <th rowSpan={2} className="px-2.5 py-2.5 text-center border-r border-b-2 border-slate-300 w-10">
                      NO
                    </th>
                    <th rowSpan={2} className="px-3 py-2.5 border-r border-b-2 border-slate-300 min-w-[170px]">
                      NAMA
                    </th>
                    <th rowSpan={2} className="px-2 py-2.5 text-center border-r border-b-2 border-slate-300 w-10">
                      JK
                    </th>
                    <th rowSpan={2} className="px-2.5 py-2.5 text-center border-r border-b-2 border-slate-300 w-20">
                      KELAS
                    </th>
                    <th rowSpan={2} className="px-3 py-2.5 border-r border-b-2 border-slate-300 min-w-[130px]">
                      AYAH
                    </th>
                    <th rowSpan={2} className="px-3 py-2.5 border-r border-b-2 border-slate-300 min-w-[210px]">
                      ALAMAT
                    </th>
                    <th rowSpan={2} className="px-2.5 py-2.5 text-center border-r border-b-2 border-slate-300 w-24">
                      JUARA
                    </th>
                    <th colSpan={2} className="px-2.5 py-1.5 text-center border-r border-b border-slate-300">
                      NILAI
                    </th>
                    <th rowSpan={2} className="px-2.5 py-2.5 text-center border-b-2 border-slate-300 w-20">
                      RANKING
                    </th>
                  </tr>
                  <tr>
                    <th className="px-2.5 py-1.5 text-center border-r border-b-2 border-slate-300 w-20">
                      JML TOTAL
                    </th>
                    <th className="px-2.5 py-1.5 text-center border-r border-b-2 border-slate-300 w-20">
                      RATA-RATA
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rekapJuaraData.championRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-xs text-slate-400">
                        Belum ada nilai rapor yang masuk untuk periode {settings.academic_year} ({settings.semester}).
                      </td>
                    </tr>
                  ) : (
                    rekapJuaraData.championRows.map((r, rowIdx) => {
                      const isLast = rowIdx === rekapJuaraData.championRows.length - 1;
                      const cellBorderB = r.isUmum
                        ? 'border-t-2 border-t-amber-300'
                        : !isLast
                        ? 'border-b border-slate-200/90'
                        : '';
                      const rowBgClass = r.isUmum
                        ? 'bg-amber-100/85 font-extrabold text-slate-900'
                        : `${r.rowTheme?.screenClass || 'bg-white hover:bg-slate-50/80'} text-slate-800`;

                      return (
                        <tr
                          key={`${r.isUmum ? 'umum' : r.className}_${r.studentId}`}
                          className={`${rowBgClass} transition-colors`}
                        >
                          <td className={`px-2.5 py-2 text-center border-r border-slate-200/90 ${cellBorderB}`}>
                            {r.no}
                          </td>
                          <td className={`px-3 py-2 border-r border-slate-200/90 font-bold ${cellBorderB}`}>
                            {r.name}
                          </td>
                          <td className={`px-2 py-2 text-center border-r border-slate-200/90 ${cellBorderB}`}>
                            {r.jk}
                          </td>
                          <td className={`px-2.5 py-2 text-center border-r border-slate-200/90 font-semibold ${cellBorderB}`}>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                                r.isUmum
                                  ? 'bg-amber-200/80 text-amber-950'
                                  : r.rowTheme?.badgeClass || 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {r.className}
                            </span>
                          </td>
                          <td className={`px-3 py-2 border-r border-slate-200/90 ${cellBorderB}`}>
                            {r.fatherName}
                          </td>
                          <td className={`px-3 py-2 border-r border-slate-200/90 ${cellBorderB}`}>
                            {r.address}
                          </td>
                          <td className={`px-2.5 py-2 text-center border-r border-slate-200/90 ${cellBorderB}`}>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                r.isUmum
                                  ? 'bg-amber-500 text-white shadow-2xs'
                                  : r.juaraLabel === 'PERTAMA'
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-white/90 text-slate-700 border border-slate-200'
                              }`}
                            >
                              {r.juaraLabel}
                            </span>
                          </td>
                          <td className={`px-2.5 py-2 text-center border-r border-slate-200/90 ${cellBorderB}`}>
                            {formatIndoNumber(r.totalScore, 0)}
                          </td>
                          <td className={`px-2.5 py-2 text-center border-r border-slate-200/90 ${cellBorderB}`}>
                            {formatIndoNumber(r.avgScore, 2)}
                          </td>
                          <td className={`px-2.5 py-2 text-center font-bold ${cellBorderB}`}>
                            {r.overallRank}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>
                Dihitung otomatis dari {rekapJuaraData.totalEvaluated} peserta didik aktif pada periode{' '}
                {settings.academic_year} ({settings.semester}).
              </span>
              <span>
                Catatan: Jika JK, Ayah, atau Alamat masih bertanda (-), lengkapi pada Biodata / Data Master Siswa.
              </span>
            </div>
          </div>
        )
      ) : !selectedClass ? (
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
                  <th className="px-2.5 py-2.5 text-center border-r border-slate-200">
                    S
                  </th>
                  <th className="px-2.5 py-2.5 text-center border-r border-slate-200">
                    I
                  </th>
                  <th className="px-2.5 py-2.5 text-center">A</th>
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
                    <td className="px-2.5 py-2 text-center border-r border-slate-100">
                      {row.sickDays}
                    </td>
                    <td className="px-2.5 py-2 text-center border-r border-slate-100">
                      {row.permitDays}
                    </td>
                    <td className="px-2.5 py-2 text-center">{row.alphaDays}</td>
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
