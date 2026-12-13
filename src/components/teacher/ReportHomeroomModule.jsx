import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabase';

function doesSubjectApplyToClass(subj, className) {
  const cls = String(className || '').trim().toUpperCase();
  if (!cls) return true;

  let targetClasses = [];
  if (Array.isArray(subj?.target_classes)) {
    targetClasses = subj.target_classes;
  } else if (typeof subj?.target_classes === 'string' && subj.target_classes.trim()) {
    try {
      const parsed = JSON.parse(subj.target_classes);
      if (Array.isArray(parsed)) targetClasses = parsed;
    } catch {
      targetClasses = subj.target_classes.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  const normalizedClasses = targetClasses
    .map((c) => String(c || '').trim().toUpperCase())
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

  // Ekstrak tingkat/jenjang dari nama kelas, mis. "10.2" -> "10" & "X", "11.1" -> "11" & "XI", "12.1" -> "12" & "XII"
  const prefixMatch = cls.match(/^(12|11|10|XII|XI|X)\b/i);
  const token = prefixMatch ? prefixMatch[1].toUpperCase() : cls.split('.')[0];

  const romanToArabic = { X: '10', XI: '11', XII: '12' };
  const arabicToRoman = { '10': 'X', '11': 'XI', '12': 'XII' };

  const candidates = new Set([token]);
  if (romanToArabic[token]) candidates.add(romanToArabic[token]);
  if (arabicToRoman[token]) candidates.add(arabicToRoman[token]);

  return gradeTokens.some((g) => candidates.has(g));
}


  ClipboardCheck,
  Award,
  Sparkles,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Lock,
} from 'lucide-react';

const PREDICATE_OPTIONS = [
  { code: 'SB', label: 'Sangat Baik (SB)' },
  { code: 'BSH', label: 'Berkembang Sesuai Harapan (BSH)' },
  { code: 'B', label: 'Baik (B)' },
  { code: 'MB', label: 'Mulai Berkembang (MB)' },
];

const PROMOTION_OPTIONS = [
  'Naik ke Kelas XI',
  'Naik ke Kelas XII',
  'Lulus',
  'Tinggal di Kelas',
  'Belum Ditetapkan',
];

function parseDayCount(val, fallback = 0) {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = Number(String(val).trim());
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

export default function ReportHomeroomModule({
  currentUser,
  users = [],
  assignedClasses = [],
  showToast,
}) {
  const [subTab, setSubTab] = useState('homeroom'); // 'homeroom' | 'cocurricular' | 'checklist'
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const homeroomFileInputRef = useRef(null);
  const cocoFileInputRef = useRef(null);

  const [period, setPeriod] = useState({
    academic_year: '2026/2027',
    semester: 'Ganjil',
    cocurricular_mode: 'kokurikuler_2025',
    allow_homeroom_input: true,
  });

  const [selectedClass, setSelectedClass] = useState('');
  const [homeroomRows, setHomeroomRows] = useState([]);
  const [cocurricularRows, setCocurricularRows] = useState([]);
  const [activeSubjects, setActiveSubjects] = useState([]);
  const [classGrades, setClassGrades] = useState([]);

  const [cucoForm, setCucoForm] = useState({
    studentId: '',
    recordType: 'kokurikuler',
    projectTheme: '',
    projectTitle: '',
    predicateCode: 'SB',
    processNote: '',
  });

  const notify = (msg, type = 'success') => {
    if (typeof showToast === 'function') {
      showToast(msg, type);
    }
  };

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
    } else if (
      selectedClass &&
      classOptions.length > 0 &&
      !classOptions.includes(selectedClass)
    ) {
      setSelectedClass(classOptions[0]);
    }
  }, [classOptions, selectedClass]);

  const studentsInClass = useMemo(() => {
    if (!selectedClass) return [];
    return (users || [])
      .filter(
        (u) =>
          u.role === 'siswa' &&
          String(u.class_name || '').trim().toUpperCase() === selectedClass.toUpperCase()
      )
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [users, selectedClass]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ data: setData }, { data: subjData }] = await Promise.all([
          supabase
            .from('report_settings')
            .select('academic_year, semester, cocurricular_mode, allow_homeroom_input')
            .order('id', { ascending: true })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('report_subjects')
            .select('id, code, name, report_label, target_grades, target_classes, report_sort_order, is_active')
            .order('report_sort_order', { ascending: true, nullsFirst: false })
            .order('name', { ascending: true }),
        ]);

        if (!active) return;
        if (setData) {
          setPeriod({
            academic_year: setData.academic_year || '2026/2027',
            semester: setData.semester || 'Ganjil',
            cocurricular_mode: setData.cocurricular_mode || 'kokurikuler_2025',
            allow_homeroom_input: setData.allow_homeroom_input !== false,
          });
          setCucoForm((prev) => ({
            ...prev,
            recordType: setData.cocurricular_mode === 'p5' ? 'p5' : 'kokurikuler',
          }));
        }
        setActiveSubjects((subjData || []).filter((s) => s.is_active !== false));
      } catch (err) {
        notify(`Gagal memuat pengaturan periode: ${err.message}`, 'error');
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadClassHomeroomData = async () => {
    if (!selectedClass) {
      setHomeroomRows([]);
      setCocurricularRows([]);
      setClassGrades([]);
      return;
    }

    setLoading(true);
    try {
      const [
        { data: hrRecs, error: hrErr },
        { data: cuRecs, error: cuErr },
        { data: grRecs, error: grErr },
      ] = await Promise.all([
        supabase
          .from('report_homeroom_records')
          .select(
            'id, student_id, sick_days, permit_days, alpha_days, extracurriculars, homeroom_note, promotion_status'
          )
          .eq('academic_year', period.academic_year)
          .eq('semester', period.semester)
          .eq('class_name', selectedClass),
        supabase
          .from('report_p5_records')
          .select(
            'id, student_id, record_type, project_theme, project_title, predicate_code, dimensions, process_note'
          )
          .eq('academic_year', period.academic_year)
          .eq('semester', period.semester)
          .eq('class_name', selectedClass),
        supabase
          .from('report_grades')
          .select('student_id, subject_id, final_score')
          .eq('academic_year', period.academic_year)
          .eq('semester', period.semester)
          .eq('class_name', selectedClass),
      ]);

      if (hrErr) throw hrErr;
      if (cuErr) throw cuErr;
      if (grErr) throw grErr;

      const hrMap = new Map(
        (hrRecs || []).map((r) => [String(r.student_id), r])
      );

      const mergedHr = studentsInClass.map((stu) => {
        const existing = hrMap.get(String(stu.id)) || {};
        const exList = Array.isArray(existing.extracurriculars)
          ? existing.extracurriculars
          : [];

        return {
          recordId: existing.id || null,
          studentId: String(stu.id),
          studentName: stu.name,
          username: stu.username,
          sickDays: existing.sick_days ?? 0,
          permitDays: existing.permit_days ?? 0,
          alphaDays: existing.alpha_days ?? 0,
          extracurriculars: exList,
          homeroomNote: existing.homeroom_note || '',
          promotionStatus: existing.promotion_status || 'Belum Ditetapkan',
        };
      });

      setHomeroomRows(mergedHr);
      setCocurricularRows(cuRecs || []);
      setClassGrades(grRecs || []);
      if (studentsInClass[0]) {
        setCucoForm((prev) => ({
          ...prev,
          studentId: prev.studentId || String(studentsInClass[0].id),
        }));
      }
    } catch (err) {
      notify(`Gagal memuat data wali kelas: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClassHomeroomData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, period.academic_year, period.semester, studentsInClass.length]);

  const filteredSubjectsForClass = useMemo(() => {
    return (activeSubjects || []).filter((subj) =>
      doesSubjectApplyToClass(subj, selectedClass)
    );
  }, [activeSubjects, selectedClass]);

function doesSubjectApplyToClass(subj, className) {
  const cls = String(className || '').trim().toUpperCase();
  if (!cls) return true;

  let targetClasses = [];
  if (Array.isArray(subj?.target_classes)) {
    targetClasses = subj.target_classes;
  } else if (typeof subj?.target_classes === 'string' && subj.target_classes.trim()) {
    try {
      const parsed = JSON.parse(subj.target_classes);
      if (Array.isArray(parsed)) targetClasses = parsed;
    } catch {
      targetClasses = subj.target_classes.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  const normalizedClasses = targetClasses
    .map((c) => String(c || '').trim().toUpperCase())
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

  // Ekstrak tingkat/jenjang dari nama kelas, mis. "10.2" -> "10" & "X", "11.1" -> "11" & "XI", "12.1" -> "12" & "XII"
  const prefixMatch = cls.match(/^(12|11|10|XII|XI|X)\b/i);
  const token = prefixMatch ? prefixMatch[1].toUpperCase() : cls.split('.')[0];

  const romanToArabic = { X: '10', XI: '11', XII: '12' };
  const arabicToRoman = { '10': 'X', '11': 'XI', '12': 'XII' };

  const candidates = new Set([token]);
  if (romanToArabic[token]) candidates.add(romanToArabic[token]);
  if (arabicToRoman[token]) candidates.add(arabicToRoman[token]);

  return gradeTokens.some((g) => candidates.has(g));
}

  const gradeChecklist = useMemo(() => {
    const totalStudents = studentsInClass.length;
    const filledBySubj = new Map();

    (classGrades || []).forEach((g) => {
      const hasScore =
        g.final_score !== null && g.final_score !== undefined && g.final_score !== '';
      if (!hasScore) return;
      const key = String(g.subject_id || '');
      if (!filledBySubj.has(key)) filledBySubj.set(key, new Set());
      filledBySubj.get(key).add(String(g.student_id));
    });

    return filteredSubjectsForClass.map((subj) => {
      const filled = filledBySubj.get(String(subj.id))?.size || 0;
      const complete = totalStudents > 0 && filled >= totalStudents;
      return {
        id: subj.id,
        name: subj.report_label || subj.name,
        filled,
        total: totalStudents,
        complete,
      };
    });
  }, [studentsInClass.length, classGrades, filteredSubjectsForClass]);

  const incompleteSubjects = useMemo(
    () => gradeChecklist.filter((item) => !item.complete),
    [gradeChecklist]
  );

  const updateRowField = (studentId, field, value) => {
    setHomeroomRows((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, [field]: value } : r))
    );
  };

  const addExtracurricular = (studentId) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = [
          ...(r.extracurriculars || []),
          { name: '', predicate: 'Baik', note: '' },
        ];
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  const updateExtracurricular = (studentId, idx, key, value) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = (r.extracurriculars || []).map((item, i) =>
          i === idx ? { ...item, [key]: value } : item
        );
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  const removeExtracurricular = (studentId, idx) => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextList = (r.extracurriculars || []).filter((_, i) => i !== idx);
        return { ...r, extracurriculars: nextList };
      })
    );
  };

  const generateHomeroomNotes = () => {
    setHomeroomRows((prev) =>
      prev.map((r) => {
        const totalAlpha = Number(r.alphaDays || 0);
        const totalSickPermit = Number(r.sickDays || 0) + Number(r.permitDays || 0);
        const ekskulCount = (r.extracurriculars || []).filter((e) => e.name?.trim()).length;

        let note = `${r.studentName} menunjukkan perkembangan belajar yang baik selama semester ${period.semester}.`;
        if (totalAlpha === 0 && totalSickPermit <= 2) {
          note += ' Tingkat kehadiran sangat baik dan patut dipertahankan.';
        } else if (totalAlpha > 0) {
          note += ` Perlu peningkatan kedisiplinan kehadiran (alpa ${totalAlpha} hari).`;
        }
        if (ekskulCount > 0) {
          note += ` Aktif mengikuti ${ekskulCount} kegiatan ekstrakurikuler.`;
        }
        return { ...r, homeroomNote: note };
      })
    );
    notify('Catatan wali kelas berhasil disusun otomatis.');
  };

  const handleDownloadHomeroomTemplate = () => {
    if (!selectedClass || homeroomRows.length === 0) {
      notify('Pilih kelas binaan dengan data siswa terlebih dahulu.', 'error');
      return;
    }

    const rows = homeroomRows.map((r, idx) => {
      const ekskulSummary = (r.extracurriculars || [])
        .filter((e) => e.name?.trim())
        .map((e) => `${e.name.trim()}:${(e.predicate || 'Baik').trim()}`)
        .join('; ');

      return {
        No: idx + 1,
        NIS_NISN: r.username || '',
        Nama_Siswa: r.studentName || '',
        Sakit: r.sickDays ?? 0,
        Izin: r.permitDays ?? 0,
        Alpa: r.alphaDays ?? 0,
        Ekstrakurikuler: ekskulSummary,
        Catatan_Wali_Kelas: r.homeroomNote || '',
        Status_Kenaikan: r.promotionStatus || 'Belum Ditetapkan',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Wali_Kelas');
    XLSX.writeFile(wb, `Template_Absensi_WaliKelas_${selectedClass}.xlsx`);
    notify('Template Excel Absensi & Catatan Wali Kelas berhasil diunduh.');
  };

  const handleImportHomeroomExcel = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

      if (!rawRows.length) {
        notify('File Excel kosong.', 'error');
        return;
      }

      const byUsername = new Map();
      const byName = new Map();
      homeroomRows.forEach((r) => {
        if (r.username) byUsername.set(String(r.username).trim().toLowerCase(), r.studentId);
        if (r.studentName) byName.set(String(r.studentName).trim().toLowerCase(), r.studentId);
      });

      const patchMap = new Map();
      rawRows.forEach((item) => {
        const nisnVal = String(
          item.NIS_NISN ?? item.nis_nisn ?? item.NISN ?? item.Username ?? ''
        )
          .trim()
          .toLowerCase();
        const nameVal = String(item.Nama_Siswa ?? item.nama_siswa ?? item.Nama ?? '')
          .trim()
          .toLowerCase();

        const matchedId = (nisnVal && byUsername.get(nisnVal)) || (nameVal && byName.get(nameVal));
        if (!matchedId) return;

        const rawEx = String(item.Ekstrakurikuler ?? item.ekstrakurikuler ?? '').trim();
        let parsedEx = null;
        if (rawEx) {
          parsedEx = rawEx
            .split(';')
            .map((part) => part.trim())
            .filter(Boolean)
            .map((part) => {
              const [exName, exPred] = part.split(':').map((s) => (s || '').trim());
              return {
                name: exName || '',
                predicate: exPred || 'Baik',
                note: '',
              };
            })
            .filter((x) => x.name);
        }

        patchMap.set(matchedId, {
          sickDays: parseDayCount(item.Sakit ?? item.sakit, null),
          permitDays: parseDayCount(item.Izin ?? item.izin, null),
          alphaDays: parseDayCount(item.Alpa ?? item.alfa ?? item.Alpha, null),
          extracurriculars: parsedEx,
          homeroomNote: String(
            item.Catatan_Wali_Kelas ?? item.catatan_wali_kelas ?? item.Catatan ?? ''
          ).trim(),
          promotionStatus: String(
            item.Status_Kenaikan ?? item.status_kenaikan ?? item.Kenaikan ?? ''
          ).trim(),
        });
      });

      if (patchMap.size === 0) {
        notify('Tidak ada baris Excel yang cocok dengan siswa kelas ini.', 'error');
        return;
      }

      setHomeroomRows((prev) =>
        prev.map((row) => {
          const p = patchMap.get(row.studentId);
          if (!p) return row;
          return {
            ...row,
            sickDays: p.sickDays !== null ? p.sickDays : row.sickDays,
            permitDays: p.permitDays !== null ? p.permitDays : row.permitDays,
            alphaDays: p.alphaDays !== null ? p.alphaDays : row.alphaDays,
            extracurriculars:
              p.extracurriculars !== null ? p.extracurriculars : row.extracurriculars,
            homeroomNote: p.homeroomNote || row.homeroomNote,
            promotionStatus: p.promotionStatus || row.promotionStatus,
          };
        })
      );

      notify(
        `Berhasil mengimpor data ${patchMap.size} siswa. Klik "Simpan Data Wali Kelas" untuk menyimpan ke database.`
      );
    } catch (err) {
      notify(`Gagal mengimpor Excel wali kelas: ${err.message}`, 'error');
    }
  };

  const handleSaveHomeroomBatch = async () => {
    if (!period.allow_homeroom_input) {
      notify('Input wali kelas sedang ditutup oleh Admin.', 'error');
      return;
    }
    if (!selectedClass || homeroomRows.length === 0) return;

    setSaving(true);
    try {
      const payload = homeroomRows.map((r) => {
        const cleanEx = (r.extracurriculars || []).filter((e) => e.name && e.name.trim());
        const item = {
          academic_year: period.academic_year,
          semester: period.semester,
          class_name: selectedClass,
          student_id: r.studentId,
          sick_days: Number(r.sickDays) || 0,
          permit_days: Number(r.permitDays) || 0,
          alpha_days: Number(r.alphaDays) || 0,
          extracurriculars: cleanEx,
          homeroom_note: r.homeroomNote || null,
          promotion_status: r.promotionStatus || null,
          updated_at: new Date().toISOString(),
        };
        if (r.recordId) item.id = r.recordId;
        return item;
      });

      const { error } = await supabase
        .from('report_homeroom_records')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      await loadClassHomeroomData();
      notify(`Data wali kelas untuk ${payload.length} siswa berhasil disimpan.`);
    } catch (err) {
      notify(`Gagal menyimpan data wali kelas: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCocoTemplate = () => {
    if (!selectedClass || studentsInClass.length === 0) {
      notify('Pilih kelas binaan terlebih dahulu.', 'error');
      return;
    }

    const defaultType = period.cocurricular_mode === 'p5' ? 'p5' : 'kokurikuler';
    const rows = studentsInClass.map((s, idx) => {
      const existing = cocurricularRows.find((c) => String(c.student_id) === String(s.id));
      return {
        No: idx + 1,
        NIS_NISN: s.username || '',
        Nama_Siswa: s.name || '',
        Jenis: existing?.record_type || defaultType,
        Tema: existing?.project_theme || '',
        Judul_Projek: existing?.project_title || '',
        Predikat: existing?.predicate_code || 'SB',
        Catatan: existing?.process_note || '',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Kokurikuler_P5');
    XLSX.writeFile(wb, `Template_Kokurikuler_P5_${selectedClass}.xlsx`);
    notify('Template Excel Kokurikuler / P5 berhasil diunduh.');
  };

  const handleImportCocoExcel = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedClass) return;

    setSaving(true);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

      const byUsername = new Map();
      const byName = new Map();
      studentsInClass.forEach((s) => {
        if (s.username) byUsername.set(String(s.username).trim().toLowerCase(), String(s.id));
        if (s.name) byName.set(String(s.name).trim().toLowerCase(), String(s.id));
      });

      const defaultType = period.cocurricular_mode === 'p5' ? 'p5' : 'kokurikuler';
      const recordsToUpsert = [];

      rawRows.forEach((item) => {
        const nisnVal = String(item.NIS_NISN ?? item.nis_nisn ?? item.NISN ?? '')
          .trim()
          .toLowerCase();
        const nameVal = String(item.Nama_Siswa ?? item.nama_siswa ?? item.Nama ?? '')
          .trim()
          .toLowerCase();

        const studentId = (nisnVal && byUsername.get(nisnVal)) || (nameVal && byName.get(nameVal));
        const title = String(
          item.Judul_Projek ?? item.judul_projek ?? item.Judul ?? item.Kegiatan ?? ''
        ).trim();
        if (!studentId || !title) return;

        const rawType = String(item.Jenis ?? item.jenis ?? defaultType)
          .trim()
          .toLowerCase();
        const recordType = rawType === 'p5' ? 'p5' : 'kokurikuler';

        const existing = cocurricularRows.find(
          (c) => String(c.student_id) === studentId && (c.record_type || 'p5') === recordType
        );

        const rawPred = String(item.Predikat ?? item.predikat ?? 'SB')
          .trim()
          .toUpperCase();
        const validPred = ['SB', 'BSH', 'B', 'MB'].includes(rawPred) ? rawPred : 'SB';

        const rec = {
          academic_year: period.academic_year,
          semester: period.semester,
          class_name: selectedClass,
          student_id: studentId,
          record_type: recordType,
          project_theme:
            String(item.Tema ?? item.tema ?? item.Dimensi ?? '').trim() || null,
          project_title: title,
          predicate_code: validPred,
          process_note:
            String(item.Catatan ?? item.catatan ?? item.Catatan_Proses ?? '').trim() || null,
        };
        if (existing?.id) rec.id = existing.id;
        recordsToUpsert.push(rec);
      });

      if (recordsToUpsert.length === 0) {
        notify(
          'Tidak ada baris valid untuk diimpor (pastikan Nama_Siswa/NIS_NISN dan Judul_Projek terisi).',
          'error'
        );
        return;
      }

      const { error } = await supabase
        .from('report_p5_records')
        .upsert(recordsToUpsert, { onConflict: 'id' });
      if (error) throw error;

      await loadClassHomeroomData();
      notify(`Berhasil mengimpor ${recordsToUpsert.length} catatan Kokurikuler / P5.`);
    } catch (err) {
      notify(`Gagal mengimpor Excel Kokurikuler / P5: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCocurricular = async (e) => {
    e.preventDefault();
    if (!selectedClass || !cucoForm.studentId) {
      notify('Pilih siswa terlebih dahulu.', 'error');
      return;
    }
    if (!cucoForm.projectTitle.trim()) {
      notify('Judul kegiatan / projek wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const existing = cocurricularRows.find(
        (c) =>
          String(c.student_id) === String(cucoForm.studentId) &&
          (c.record_type || 'p5') === cucoForm.recordType
      );

      const payload = {
        academic_year: period.academic_year,
        semester: period.semester,
        class_name: selectedClass,
        student_id: String(cucoForm.studentId),
        record_type: cucoForm.recordType,
        project_theme: cucoForm.projectTheme.trim() || null,
        project_title: cucoForm.projectTitle.trim(),
        predicate_code: cucoForm.predicateCode || 'SB',
        process_note: cucoForm.processNote.trim() || null,
      };
      if (existing?.id) payload.id = existing.id;

      const { error } = await supabase
        .from('report_p5_records')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      setCucoForm((prev) => ({
        ...prev,
        projectTitle: '',
        processNote: '',
      }));
      await loadClassHomeroomData();
      notify('Catatan kokurikuler / P5 berhasil disimpan.');
    } catch (err) {
      notify(`Gagal menyimpan kokurikuler / P5: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCocurricular = async (id) => {
    if (!window.confirm('Hapus catatan kokurikuler / P5 ini?')) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('report_p5_records').delete().eq('id', id);
      if (error) throw error;
      await loadClassHomeroomData();
      notify('Catatan berhasil dihapus.');
    } catch (err) {
      notify(`Gagal menghapus catatan: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const studentNameMap = useMemo(() => {
    const map = new Map();
    studentsInClass.forEach((s) => map.set(String(s.id), s.name));
    return map;
  }, [studentsInClass]);

  if (classOptions.length === 0) {
    return (
      <div className="p-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-amber-950">
            Akun Belum Terdaftar Sebagai Wali Kelas
          </h3>
          <p className="text-xs text-amber-800 max-w-md mx-auto">
            Hubungi Admin untuk menetapkan rombel perwalian Anda pada periode aktif (<b>{period.academic_year} • {period.semester}</b>).
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <input
        ref={homeroomFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleImportHomeroomExcel}
      />
      <input
        ref={cocoFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleImportCocoExcel}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-800">
            e-Rapor Wali Kelas, Ekskul &amp; Kokurikuler / P5
          </h2>
          <p className="text-xs text-slate-500">
            Periode aktif: <b>{period.academic_year}</b> ({period.semester}) • Mode:{' '}
            <b>
              {period.cocurricular_mode === 'p5'
                ? 'Projek P5'
                : 'Kokurikuler (TA 2025/2026+)'}
            </b>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('homeroom')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'homeroom'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Absensi, Ekskul &amp; Catatan
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cocurricular')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'cocurricular'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            Kokurikuler / P5 ({cocurricularRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('checklist')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'checklist'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Cek Nilai Mapel ({incompleteSubjects.length} belum)
          </button>
        </div>
      </div>

      {/* Filter Kelas Binaan */}
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="w-full sm:w-64">
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Kelas Binaan Anda
          </label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
          >
            {classOptions.length > 1 && <option value="">-- Pilih Kelas --</option>}
            {classOptions.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={loadClassHomeroomData}
          disabled={loading || !selectedClass}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {!selectedClass ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
          Pilih <b>Kelas Binaan</b> terlebih dahulu.
        </div>
      ) : subTab === 'checklist' ? (
        <div className="space-y-3">
          {incompleteSubjects.length > 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
              <div className="font-extrabold mb-1">
                Masih ada {incompleteSubjects.length} mata pelajaran yang nilainya belum lengkap di Kelas {selectedClass}:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {incompleteSubjects.map((item) => (
                  <span
                    key={item.id}
                    className="px-2.5 py-0.5 rounded-lg bg-white border border-amber-300 font-bold text-amber-900"
                  >
                    {item.name} ({item.filled}/{item.total})
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-bold text-emerald-900">
              Seluruh mata pelajaran di Kelas {selectedClass} sudah terisi lengkap untuk semua siswa.
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="p-3">Mata Pelajaran</th>
                  <th className="p-3 text-center">Siswa Terisi</th>
                  <th className="p-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gradeChecklist.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="p-3 font-bold text-slate-800">{row.name}</td>
                    <td className="p-3 text-center font-mono font-bold">
                      {row.filled}/{row.total}
                    </td>
                    <td className="p-3 text-center">
                      {row.complete ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Lengkap
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                          <AlertCircle className="h-3 w-3" />
                          Belum Lengkap
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === 'homeroom' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="text-xs text-slate-600">
              Siswa Kelas <b>{selectedClass}</b>: <b>{homeroomRows.length}</b>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadHomeroomTemplate}
                disabled={homeroomRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Template Absensi
              </button>
              <button
                type="button"
                onClick={() => homeroomFileInputRef.current?.click()}
                disabled={homeroomRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Excel Absensi
              </button>
              <button
                type="button"
                onClick={generateHomeroomNotes}
                disabled={homeroomRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-600 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Susun Catatan Otomatis
              </button>
              <button
                type="button"
                onClick={handleSaveHomeroomBatch}
                disabled={saving || homeroomRows.length === 0 || !period.allow_homeroom_input}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Data Wali Kelas'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="p-2.5 min-w-[150px]">Siswa</th>
                  <th className="p-2 w-16 text-center">Sakit</th>
                  <th className="p-2 w-16 text-center">Izin</th>
                  <th className="p-2 w-16 text-center">Alpa</th>
                  <th className="p-2.5 min-w-[230px]">Ekstrakurikuler</th>
                  <th className="p-2.5 min-w-[220px]">Catatan Wali Kelas</th>
                  <th className="p-2.5 min-w-[150px]">Kenaikan / Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {homeroomRows.map((row) => (
                  <tr key={row.studentId} className="align-top hover:bg-slate-50/60">
                    <td className="p-2.5 font-bold text-slate-800">
                      <div>{row.studentName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{row.username}</div>
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center text-xs"
                        value={row.sickDays}
                        onChange={(e) => updateRowField(row.studentId, 'sickDays', e.target.value)}
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center text-xs"
                        value={row.permitDays}
                        onChange={(e) => updateRowField(row.studentId, 'permitDays', e.target.value)}
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <input
                        type="number"
                        min="0"
                        className="w-12 rounded border border-slate-300 px-1 py-1 text-center text-xs"
                        value={row.alphaDays}
                        onChange={(e) => updateRowField(row.studentId, 'alphaDays', e.target.value)}
                      />
                    </td>
                    <td className="p-2 space-y-1.5">
                      {(row.extracurriculars || []).map((ex, idx) => (
                        <div key={idx} className="flex items-center gap-1">
                          <input
                            className="w-28 rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                            placeholder="Nama ekskul"
                            value={ex.name || ''}
                            onChange={(e) =>
                              updateExtracurricular(row.studentId, idx, 'name', e.target.value)
                            }
                          />
                          <input
                            className="w-20 rounded border border-slate-300 px-1.5 py-1 text-[11px]"
                            placeholder="Predikat"
                            value={ex.predicate || ''}
                            onChange={(e) =>
                              updateExtracurricular(row.studentId, idx, 'predicate', e.target.value)
                            }
                          />
                          <button
                            type="button"
                            onClick={() => removeExtracurricular(row.studentId, idx)}
                            className="text-rose-600 hover:underline text-[11px]"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => addExtracurricular(row.studentId)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                      >
                        <Plus className="h-3 w-3" />
                        Tambah Ekskul
                      </button>
                    </td>
                    <td className="p-1.5">
                      <textarea
                        rows={2}
                        className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]"
                        placeholder="Catatan wali kelas..."
                        value={row.homeroomNote}
                        onChange={(e) => updateRowField(row.studentId, 'homeroomNote', e.target.value)}
                      />
                    </td>
                    <td className="p-1.5">
                      <select
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold"
                        value={row.promotionStatus}
                        onChange={(e) =>
                          updateRowField(row.studentId, 'promotionStatus', e.target.value)
                        }
                      >
                        {PROMOTION_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-2.5">
            <span className="text-xs text-slate-600">
              Input catatan Kokurikuler / P5 satu per satu atau impor massal lewat Excel.
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadCocoTemplate}
                disabled={studentsInClass.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Template Kokurikuler / P5
              </button>
              <button
                type="button"
                onClick={() => cocoFileInputRef.current?.click()}
                disabled={saving || studentsInClass.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Excel Kokurikuler / P5
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSaveCocurricular}
            className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 p-4 md:grid-cols-6"
          >
            <select
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
              value={cucoForm.studentId}
              onChange={(e) => setCucoForm({ ...cucoForm, studentId: e.target.value })}
            >
              {studentsInClass.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
              value={cucoForm.recordType}
              onChange={(e) => setCucoForm({ ...cucoForm, recordType: e.target.value })}
            >
              <option value="kokurikuler">Kokurikuler (TA 2025/2026+)</option>
              <option value="p5">Projek P5</option>
            </select>

            <input
              className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
              placeholder="Tema / Dimensi"
              value={cucoForm.projectTheme}
              onChange={(e) => setCucoForm({ ...cucoForm, projectTheme: e.target.value })}
            />

            <input
              className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
              placeholder="Judul Kegiatan / Projek *"
              value={cucoForm.projectTitle}
              onChange={(e) => setCucoForm({ ...cucoForm, projectTitle: e.target.value })}
            />

            <select
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
              value={cucoForm.predicateCode}
              onChange={(e) => setCucoForm({ ...cucoForm, predicateCode: e.target.value })}
            >
              {PREDICATE_OPTIONS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Simpan
            </button>

            <input
              className="md:col-span-6 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              placeholder="Catatan capaian / proses kegiatan siswa..."
              value={cucoForm.processNote}
              onChange={(e) => setCucoForm({ ...cucoForm, processNote: e.target.value })}
            />
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="p-2.5">Siswa</th>
                  <th className="p-2.5">Jenis</th>
                  <th className="p-2.5">Tema &amp; Judul Kegiatan</th>
                  <th className="p-2.5">Predikat</th>
                  <th className="p-2.5">Catatan</th>
                  <th className="p-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cocurricularRows.map((c) => (
                  <tr key={c.id}>
                    <td className="p-2.5 font-bold">
                      {studentNameMap.get(String(c.student_id)) || c.student_id}
                    </td>
                    <td className="p-2.5 uppercase font-semibold">{c.record_type || 'p5'}</td>
                    <td className="p-2.5">
                      <div className="font-bold text-slate-800">{c.project_title}</div>
                      <div className="text-[11px] text-slate-500">{c.project_theme || '-'}</div>
                    </td>
                    <td className="p-2.5 font-bold text-indigo-700">{c.predicate_code || '-'}</td>
                    <td className="p-2.5 text-slate-600">{c.process_note || '-'}</td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteCocurricular(c.id)}
                        className="text-rose-600 font-bold hover:underline inline-flex items-center gap-0.5"
                      >
                        <Trash2 className="h-3 w-3" />
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
                {cocurricularRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">
                      Belum ada catatan kokurikuler / P5 untuk kelas {selectedClass}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
