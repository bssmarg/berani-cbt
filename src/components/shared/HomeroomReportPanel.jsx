import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  UserCheck, Save, RefreshCw, Printer, FileSpreadsheet, Award, BookOpen, Compass, Download, Upload
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const P5_DIMENSIONS = [
  'Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia',
  'Berkebinekaan Global',
  'Bergotong Royong',
  'Mandiri',
  'Bernalar Kritis',
  'Kreatif',
];

const P5_PREDICATES = [
  { code: 'MB', label: 'Mulai Berkembang (MB)' },
  { code: 'SB', label: 'Sedang Berkembang (SB)' },
  { code: 'BSH', label: 'Berkembang Sesuai Harapan (BSH)' },
  { code: 'SAB', label: 'Sangat Berkembang (SAB)' },
];

const HR_META_KEY = 'erapor_sma_hr_meta_v1';
const HR_CLASS_PREFIX = 'erapor_sma_hr_class_v1_';

function readSessionJson(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSessionJson(key, val) {
  try {
    sessionStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Abaikan jika penuh
  }
}

export default function HomeroomReportPanel({
  currentUser,
  users = [],
  showToast,
}) {
  const initialHrMeta = useMemo(() => readSessionJson(HR_META_KEY), []);

  const [settings, setSettings] = useState(initialHrMeta?.settings || null);
  const [homerooms, setHomerooms] = useState(initialHrMeta?.homerooms || []);
  const [subjects, setSubjects] = useState(initialHrMeta?.subjects || []);
  const [selectedClass, setSelectedClass] = useState('');
  const [subTab, setSubTab] = useState('records'); // records | p5 | print_leger

  const [profilesMap, setProfilesMap] = useState({});
  const [gradesList, setGradesList] = useState([]);
  const [hrRecordsMap, setHrRecordsMap] = useState({});
  const [p5RecordsMap, setP5RecordsMap] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [classP5Theme, setClassP5Theme] = useState('Suara Demokrasi / Kewirausahaan');
  const [classP5Title, setClassP5Title] = useState('Membangun Jiwa Kepemimpinan dan Kreativitas Siswa');

  useEffect(() => {
    let active = true;
    const loadMeta = async () => {
      const [cfgRes, hrRes, subjRes] = await Promise.all([
        supabase.from('report_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('report_homerooms').select('*').order('class_name', { ascending: true }),
        supabase
          .from('report_subjects')
          .select('id,code,name,subject_group,target_grades,kktp,sort_order,is_active')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
      ]);
      if (!active) return;
      const nextCfg = cfgRes.data || {};
      const nextHr = hrRes.data || [];
      const nextSubj = subjRes.data || [];
      writeSessionJson(HR_META_KEY, { settings: nextCfg, homerooms: nextHr, subjects: nextSubj });
      setSettings(nextCfg);
      setHomerooms(nextHr);
      setSubjects(nextSubj);
    };
    loadMeta();
    return () => {
      active = false;
    };
  }, []);

  const allowedClasses = useMemo(() => {
    if (currentUser.role === 'admin') {
      const set = new Set();
      users.forEach((u) => {
        if (u.role === 'siswa' && u.class_name) {
          set.add(String(u.class_name).trim().toUpperCase());
        }
      });
      return Array.from(set).sort();
    }
    return homerooms
      .filter((h) => String(h.teacher_id) === String(currentUser.id))
      .map((h) => String(h.class_name).trim().toUpperCase())
      .sort();
  }, [currentUser, users, homerooms]);

  useEffect(() => {
    if (allowedClasses.length === 1 && !selectedClass) {
      setSelectedClass(allowedClasses[0]);
    }
  }, [allowedClasses, selectedClass]);

  const currentHomeroomInfo = useMemo(
    () => homerooms.find((h) => String(h.class_name).toUpperCase() === selectedClass) || null,
    [homerooms, selectedClass]
  );

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return users
      .filter(
        (u) =>
          u.role === 'siswa' &&
          String(u.class_name || '').trim().toUpperCase() === selectedClass
      )
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [users, selectedClass]);

  const classSubjects = useMemo(() => {
    if (!selectedClass) return subjects;
    let gradeRoman = '';
    if (selectedClass.startsWith('10') || selectedClass.startsWith('X.')) gradeRoman = 'X';
    else if (selectedClass.startsWith('11') || selectedClass.startsWith('XI.')) gradeRoman = 'XI';
    else if (selectedClass.startsWith('12') || selectedClass.startsWith('XII')) gradeRoman = 'XII';

    if (!gradeRoman) return subjects;
    return subjects.filter((s) => {
      const targets = String(s.target_grades || 'X,XI,XII')
        .split(',')
        .map((t) => t.trim().toUpperCase());
      return targets.includes(gradeRoman);
    });
  }, [subjects, selectedClass]);

  useEffect(() => {
    if (!selectedClass || !settings || classStudents.length === 0) return;
    let cancelled = false;

    const ay = settings.academic_year || '2026/2027';
    const sem = String(settings.semester || '1');
    const cacheKey = `${HR_CLASS_PREFIX}${ay}_${sem}_${selectedClass}`;

    const cached = readSessionJson(cacheKey);
    if (cached) {
      setProfilesMap(cached.profilesMap || {});
      setGradesList(cached.gradesList || []);
      setHrRecordsMap(cached.hrRecordsMap || {});
      setP5RecordsMap(cached.p5RecordsMap || {});
      if (cached.classP5Theme) setClassP5Theme(cached.classP5Theme);
      if (cached.classP5Title) setClassP5Title(cached.classP5Title);
      setLoading(false);
    } else {
      setLoading(true);
    }

    const loadClassReportData = async () => {
      try {
        const studentIds = classStudents.map((s) => String(s.id));

        const semCandidates = [...new Set([
          sem,
          String(settings.semester || '').trim(),
          sem === '1' || String(settings.semester).toLowerCase() === 'ganjil' ? 'Ganjil' : 'Genap',
          sem === '1' || String(settings.semester).toLowerCase() === 'ganjil' ? '1' : '2',
        ].filter(Boolean))];

        const [profRes, gradeRes, hrRecRes, p5Res] = await Promise.all([
          supabase
            .from('report_student_profiles')
            .select('student_id,nis,nisn')
            .in('student_id', studentIds),
          supabase
            .from('report_grades')
            .select('student_id,subject_id,class_name,academic_year,semester,sts_score,final_score,highest_desc,lowest_desc')
            .eq('academic_year', ay)
            .in('semester', semCandidates),
          supabase
            .from('report_homeroom_records')
            .select('student_id,sick_days,permit_days,alpha_days,extracurriculars,homeroom_note,promotion_status')
            .eq('academic_year', ay)
            .eq('semester', sem)
            .eq('class_name', selectedClass),
          supabase
            .from('report_p5_records')
            .select('student_id,project_theme,project_title,dimensions,process_note')
            .eq('academic_year', ay)
            .eq('semester', sem)
            .eq('class_name', selectedClass),
        ]);

        if (cancelled) return;

        const pMap = {};
        (profRes.data || []).forEach((p) => {
          pMap[String(p.student_id)] = p;
        });

        const studentIdSet = new Set(studentIds.map(String));
        const normSelClass = String(selectedClass || '').trim().toUpperCase();
        const freshGrades = (gradeRes.data || []).filter((g) => {
          const gClass = String(g.class_name || '').trim().toUpperCase();
          return gClass === normSelClass || (!gClass && studentIdSet.has(String(g.student_id)));
        });

        const hrMap = {};
        const existingHr = {};
        (hrRecRes.data || []).forEach((r) => {
          existingHr[String(r.student_id)] = r;
        });

        classStudents.forEach((st) => {
          const ex = existingHr[String(st.id)];
          const eks = Array.isArray(ex?.extracurriculars) && ex.extracurriculars.length > 0
            ? [
                ex.extracurriculars[0] || { name: '', predicate: '', note: '' },
                ex.extracurriculars[1] || { name: '', predicate: '', note: '' },
              ]
            : [
                { name: '', predicate: '', note: '' },
                { name: '', predicate: '', note: '' },
              ];
          hrMap[String(st.id)] = {
            sick_days: ex?.sick_days ?? 0,
            permit_days: ex?.permit_days ?? 0,
            alpha_days: ex?.alpha_days ?? 0,
            extracurriculars: eks,
            homeroom_note: ex?.homeroom_note || 'Tingkatkan terus semangat belajar, kedisiplinan, dan akhlak mulia di sekolah maupun di rumah.',
            promotion_status: ex?.promotion_status || 'Naik ke Kelas berikutnya',
          };
        });

        const p5Map = {};
        const existingP5 = {};
        (p5Res.data || []).forEach((r) => {
          existingP5[String(r.student_id)] = r;
        });

        const firstExistingP5 = (p5Res.data || [])[0];
        const nextTheme = firstExistingP5?.project_theme || classP5Theme;
        const nextTitle = firstExistingP5?.project_title || classP5Title;
        if (firstExistingP5?.project_theme) setClassP5Theme(firstExistingP5.project_theme);
        if (firstExistingP5?.project_title) setClassP5Title(firstExistingP5.project_title);

        classStudents.forEach((st) => {
          const ex = existingP5[String(st.id)];
          const dims =
            Array.isArray(ex?.dimensions) && ex.dimensions.length > 0
              ? ex.dimensions
              : P5_DIMENSIONS.slice(0, 3).map((d) => ({ dimension: d, predicate: 'BSH' }));
          p5Map[String(st.id)] = {
            project_theme: ex?.project_theme || nextTheme,
            project_title: ex?.project_title || nextTitle,
            dimensions: dims,
            process_note:
              ex?.process_note ||
              'Peserta didik mampu berkolaborasi dengan baik dalam kelompok, menunjukkan sikap mandiri, serta menyelesaikan projek tepat waktu.',
          };
        });

        setProfilesMap(pMap);
        setGradesList(freshGrades);
        setHrRecordsMap(hrMap);
        setP5RecordsMap(p5Map);

        writeSessionJson(cacheKey, {
          profilesMap: pMap,
          gradesList: freshGrades,
          hrRecordsMap: hrMap,
          p5RecordsMap: p5Map,
          classP5Theme: nextTheme,
          classP5Title: nextTitle,
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadClassReportData();
    return () => {
      cancelled = true;
    };
  }, [selectedClass, settings?.academic_year, settings?.semester, classStudents.length]);

  const syncHrCache = (nextHrMap, nextP5Map, nextTheme = classP5Theme, nextTitle = classP5Title) => {
    if (!selectedClass || !settings) return;
    const cacheKey = `${HR_CLASS_PREFIX}${settings.academic_year || '2026/2027'}_${String(settings.semester || '1')}_${selectedClass}`;
    writeSessionJson(cacheKey, {
      profilesMap,
      gradesList,
      hrRecordsMap: nextHrMap,
      p5RecordsMap: nextP5Map,
      classP5Theme: nextTheme,
      classP5Title: nextTitle,
    });
  };

  const handleDownloadHomeroomTemplate = () => {
    if (!selectedClass || classStudents.length === 0) return;
    const rows = classStudents.map((st, idx) => {
      const rec = hrRecordsMap[String(st.id)] || {};
      const ek1 = rec.extracurriculars?.[0] || {};
      const ek2 = rec.extracurriculars?.[1] || {};
      return {
        no: idx + 1,
        username_akun: st.username,
        nama_siswa: st.name,
        sakit: rec.sick_days ?? 0,
        izin: rec.permit_days ?? 0,
        alpa: rec.alpha_days ?? 0,
        ekskul_1: ek1.name || '',
        predikat_1: ek1.predicate || '',
        ekskul_2: ek2.name || '',
        predikat_2: ek2.predicate || '',
        catatan_wali_kelas: rec.homeroom_note || '',
        keputusan_kenaikan: rec.promotion_status || 'Naik ke Kelas berikutnya',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `WaliKelas_${selectedClass}`);
    XLSX.writeFile(wb, `Template_Absen_Ekskul_Catatan_Kelas_${selectedClass}.xlsx`);
  };

  const handleImportHomeroomExcel = (e) => {
    const file = e.target.files[0];
    if (!file || !selectedClass) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);

        let matchedCount = 0;
        setHrRecordsMap((prev) => {
          const next = { ...prev };
          rows.forEach((r) => {
            const uname = String(r.username_akun || '').trim().toLowerCase();
            const sname = String(r.nama_siswa || '').trim().toLowerCase();
            const matched = classStudents.find(
              (st) =>
                (uname && String(st.username || '').trim().toLowerCase() === uname) ||
                (sname && String(st.name || '').trim().toLowerCase() === sname)
            );
            if (!matched) return;

            const sid = String(matched.id);
            next[sid] = {
              sick_days: Number(r.sakit) || 0,
              permit_days: Number(r.izin) || 0,
              alpha_days: Number(r.alpa) || 0,
              extracurriculars: [
                {
                  name: String(r.ekskul_1 || '').trim(),
                  predicate: String(r.predikat_1 || '').trim(),
                  note: r.ekskul_1 ? `Aktif mengikuti kegiatan ${String(r.ekskul_1).trim()}.` : '',
                },
                {
                  name: String(r.ekskul_2 || '').trim(),
                  predicate: String(r.predikat_2 || '').trim(),
                  note: r.ekskul_2 ? `Aktif mengikuti kegiatan ${String(r.ekskul_2).trim()}.` : '',
                },
              ],
              homeroom_note: String(r.catatan_wali_kelas || prev[sid]?.homeroom_note || '').trim(),
              promotion_status: String(r.keputusan_kenaikan || prev[sid]?.promotion_status || 'Naik ke Kelas berikutnya').trim(),
            };
            matchedCount++;
          });
          return next;
        });

        showToast(`Berhasil memuat ${matchedCount} data dari Excel! Klik "Simpan Data Wali Kelas" untuk menyimpan ke database.`);
      } catch {
        showToast('Format file Excel tidak valid.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleDownloadP5Template = () => {
    if (!selectedClass || classStudents.length === 0) return;
    const rows = classStudents.map((st, idx) => {
      const rec = p5RecordsMap[String(st.id)] || {};
      const getPred = (dimName) =>
        (rec.dimensions || []).find((d) => d.dimension === dimName)?.predicate || 'BSH';
      return {
        no: idx + 1,
        username_akun: st.username,
        nama_siswa: st.name,
        dimensi_1_beriman_akhlak: getPred(P5_DIMENSIONS[0]),
        dimensi_2_berkebinekaan: getPred(P5_DIMENSIONS[1]),
        dimensi_3_gotong_royong: getPred(P5_DIMENSIONS[2]),
        catatan_proses_projek: rec.process_note || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `P5_${selectedClass}`);
    XLSX.writeFile(wb, `Template_Projek_P5_Kelas_${selectedClass}.xlsx`);
  };

  const handleImportP5Excel = (e) => {
    const file = e.target.files[0];
    if (!file || !selectedClass) return;

    const validPreds = ['MB', 'SB', 'BSH', 'SAB'];
    const normalizePred = (v) => {
      const clean = String(v || 'BSH').trim().toUpperCase();
      return validPreds.includes(clean) ? clean : 'BSH';
    };

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);

        let matchedCount = 0;
        setP5RecordsMap((prev) => {
          const next = { ...prev };
          rows.forEach((r) => {
            const uname = String(r.username_akun || '').trim().toLowerCase();
            const sname = String(r.nama_siswa || '').trim().toLowerCase();
            const matched = classStudents.find(
              (st) =>
                (uname && String(st.username || '').trim().toLowerCase() === uname) ||
                (sname && String(st.name || '').trim().toLowerCase() === sname)
            );
            if (!matched) return;

            const sid = String(matched.id);
            next[sid] = {
              project_theme: classP5Theme,
              project_title: classP5Title,
              dimensions: [
                { dimension: P5_DIMENSIONS[0], predicate: normalizePred(r.dimensi_1_beriman_akhlak) },
                { dimension: P5_DIMENSIONS[1], predicate: normalizePred(r.dimensi_2_berkebinekaan) },
                { dimension: P5_DIMENSIONS[2], predicate: normalizePred(r.dimensi_3_gotong_royong) },
              ],
              process_note: String(r.catatan_proses_projek || prev[sid]?.process_note || '').trim(),
            };
            matchedCount++;
          });
          return next;
        });

        showToast(`Berhasil memuat ${matchedCount} nilai P5 dari Excel! Klik "Simpan Nilai P5" untuk menyimpan ke database.`);
      } catch {
        showToast('Format file Excel P5 tidak valid.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const updateHrField = (studentId, field, value) => {
    setHrRecordsMap((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], [field]: value },
    }));
  };

  const updateEkskul = (studentId, idx, field, value) => {
    setHrRecordsMap((prev) => {
      const list = [...(prev[studentId]?.extracurriculars || [])];
      list[idx] = { ...list[idx], [field]: value };
      return {
        ...prev,
        [studentId]: { ...prev[studentId], extracurriculars: list },
      };
    });
  };

  const handleSaveHomeroomRecords = async () => {
    if (!selectedClass || !settings) return;
    setSaving(true);
    try {
      const ay = settings.academic_year || '2026/2027';
      const sem = String(settings.semester || '1');

      const payloads = classStudents.map((st) => {
        const rec = hrRecordsMap[String(st.id)] || {};
        return {
          academic_year: ay,
          semester: sem,
          class_name: selectedClass,
          student_id: String(st.id),
          sick_days: Number(rec.sick_days) || 0,
          permit_days: Number(rec.permit_days) || 0,
          alpha_days: Number(rec.alpha_days) || 0,
          extracurriculars: (rec.extracurriculars || [])
            .filter((e) => e.name && e.name.trim())
            .map((e) => {
              const cleanName = e.name.trim();
              const cleanPred = (e.predicate || '').trim();
              const autoNote = cleanPred
                ? `Peserta didik mengikuti kegiatan ekstrakurikuler ${cleanName} dengan predikat ${cleanPred}.`
                : `Aktif mengikuti kegiatan ekstrakurikuler ${cleanName}.`;
              return {
                name: cleanName,
                predicate: cleanPred,
                note: (e.note && e.note.trim()) ? e.note.trim() : autoNote,
              };
            }),
          homeroom_note: rec.homeroom_note || '',
          promotion_status: rec.promotion_status || 'Naik ke Kelas berikutnya',
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase
        .from('report_homeroom_records')
        .upsert(payloads, { onConflict: 'academic_year,semester,student_id' });

      if (error) {
        showToast(`Gagal menyimpan data wali kelas: ${error.message}`, 'error');
      } else {
        syncHrCache(hrRecordsMap, p5RecordsMap);
        showToast(`Data Absensi, Ekskul & Catatan Wali Kelas ${selectedClass} berhasil disimpan!`);
      }
    } finally {
      setSaving(false);
    }
  };

  const updateP5Dimension = (studentId, dimName, predicate) => {
    setP5RecordsMap((prev) => {
      const currentDims = prev[studentId]?.dimensions || [];
      const exists = currentDims.some((d) => d.dimension === dimName);
      const nextDims = exists
        ? currentDims.map((d) => (d.dimension === dimName ? { ...d, predicate } : d))
        : [...currentDims, { dimension: dimName, predicate }];
      return {
        ...prev,
        [studentId]: { ...prev[studentId], dimensions: nextDims },
      };
    });
  };

  const handleSaveP5Records = async () => {
    if (!selectedClass || !settings) return;
    setSaving(true);
    try {
      const ay = settings.academic_year || '2026/2027';
      const sem = String(settings.semester || '1');

      const payloads = classStudents.map((st) => {
        const rec = p5RecordsMap[String(st.id)] || {};
        return {
          academic_year: ay,
          semester: sem,
          class_name: selectedClass,
          student_id: String(st.id),
          project_theme: classP5Theme.trim(),
          project_title: classP5Title.trim(),
          dimensions: rec.dimensions || [],
          process_note: rec.process_note || '',
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase
        .from('report_p5_records')
        .upsert(payloads, { onConflict: 'academic_year,semester,student_id' });

      if (error) {
        showToast(`Gagal menyimpan nilai P5: ${error.message}`, 'error');
      } else {
        syncHrCache(hrRecordsMap, p5RecordsMap, classP5Theme, classP5Title);
        showToast(`Penilaian Projek P5 kelas ${selectedClass} berhasil disimpan!`);
      }
    } finally {
      setSaving(false);
    }
  };

  const legerData = useMemo(() => {
    const rows = classStudents.map((st) => {
      const sid = String(st.id);
      const prof = profilesMap[sid] || {};
      const hr = hrRecordsMap[sid] || {};
      const subjectScores = {};
      let sum = 0;
      let count = 0;

      classSubjects.forEach((subj) => {
        const g = gradesList.find(
          (item) => String(item.student_id) === sid && String(item.subject_id) === String(subj.id)
        );
        const val = g && g.final_score !== null && g.final_score !== undefined && String(g.final_score).trim() !== '' ? Math.round(Number(g.final_score)) : null;
        subjectScores[subj.id] = val;
        if (val !== null) {
          sum += val;
          count++;
        }
      });

      const avg = count > 0 ? Number((sum / count).toFixed(2)) : 0;
      return {
        student: st,
        profile: prof,
        hr,
        subjectScores,
        totalScore: sum,
        averageScore: avg,
        filledCount: count,
      };
    });

    const sortedByTotal = [...rows].sort((a, b) => b.totalScore - a.totalScore);
    return rows.map((r) => ({
      ...r,
      rank: sortedByTotal.findIndex((x) => x.student.id === r.student.id) + 1,
    }));
  }, [classStudents, profilesMap, hrRecordsMap, classSubjects, gradesList]);

  const handleExportLegerExcel = () => {
    if (legerData.length === 0) return;

    const excelRows = legerData.map((row, idx) => {
      const base = {
        No: idx + 1,
        NIS: row.profile.nis || row.student.username || '-',
        NISN: row.profile.nisn || '-',
        'Nama Peserta Didik': row.student.name,
      };
      classSubjects.forEach((subj) => {
        base[subj.code || subj.name] = row.subjectScores[subj.id] ?? '-';
      });
      base['Jumlah Nilai'] = row.totalScore;
      base['Rata-Rata'] = row.averageScore;
      base['Peringkat'] = row.rank;
      base['Sakit (S)'] = row.hr.sick_days ?? 0;
      base['Izin (I)'] = row.hr.permit_days ?? 0;
      base['Alpa (A)'] = row.hr.alpha_days ?? 0;
      return base;
    });

    const ws = XLSX.utils.json_to_sheet(excelRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Leger_${selectedClass}`);
    XLSX.writeFile(
      wb,
      `Leger_Nilai_Kelas_${selectedClass}_${(settings?.academic_year || '').replace('/', '-')}_Sem_${settings?.semester || '1'}.xlsx`
    );
  };

  const formatIndoDate = (dStr) => {
    if (!dStr) return '-';
    const d = new Date(`${dStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dStr;
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  const handlePrintStudentReport = (student, mode = 'SAS') => {
    const sid = String(student.id);
    const prof = profilesMap[sid] || {};
    const hr = hrRecordsMap[sid] || {};
    const p5 = p5RecordsMap[sid] || {};
    const cfg = settings || {};
    const phase = currentHomeroomInfo?.phase || (selectedClass.startsWith('10') ? 'E' : 'F');
    const waliName = currentHomeroomInfo?.teacher_name || currentUser.name;
    const waliNip = currentHomeroomInfo?.teacher_nip || '-';
    const semLabel = String(cfg.semester) === '2' ? '2 (Genap)' : '1 (Ganjil)';
    const printDate = mode === 'STS' ? cfg.midterm_report_date : cfg.report_date;

    const win = window.open('', '_blank', 'width=960,height=780');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF rapor.', 'error');
      return;
    }

    const getGroupKey = (s) => {
      const raw = String(s.report_group || s.subject_group || 'UMUM').trim().toUpperCase();
      if (raw.includes('PILIHAN')) return 'PILIHAN';
      if (raw.includes('MULOK') || raw.includes('MUATAN LOKAL')) return 'MULOK';
      return 'UMUM';
    };
    const groupUmum = classSubjects.filter((s) => getGroupKey(s) === 'UMUM');
    const groupPilihan = classSubjects.filter((s) => getGroupKey(s) === 'PILIHAN');
    const groupMulok = classSubjects.filter((s) => getGroupKey(s) === 'MULOK');

    const renderSubjectRows = (list) =>
      list
        .map((subj, i) => {
          const g = gradesList.find(
            (item) => String(item.student_id) === sid && String(item.subject_id) === String(subj.id)
          );
          const scoreVal =
            mode === 'STS'
              ? g?.sts_score !== null && g?.sts_score !== undefined && String(g?.sts_score).trim() !== ''
                ? Math.round(Number(g.sts_score))
                : '-'
              : g?.final_score !== null && g?.final_score !== undefined && String(g?.final_score).trim() !== ''
              ? Math.round(Number(g.final_score))
              : '-';

          const descHtml =
            mode === 'STS'
              ? `Capaian Sumatif Tengah Semester pada mata pelajaran ${subj.name} (KKTP: ${subj.kktp}).`
              : `<div>${g?.highest_desc || '-'}</div>${
                  g?.lowest_desc ? `<div style="margin-top:3px; color:#334155;">${g.lowest_desc}</div>` : ''
                }`;

          return `
            <tr>
              <td style="text-align:center;">${i + 1}</td>
              <td>${subj.name}</td>
              <td style="text-align:center; font-weight:bold; font-size:11pt;">${scoreVal}</td>
              <td style="font-size:9.5pt; line-height:1.35;">${descHtml}</td>
            </tr>
          `;
        })
        .join('');

    const ekskulRows = (hr.extracurriculars || [])
      .filter((e) => e.name && e.name.trim())
      .map(
        (e, idx) => `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td>${e.name}</td>
          <td style="text-align:center; font-weight:bold;">${e.predicate || '-'}</td>
          <td>${e.note || '-'}</td>
        </tr>
      `
      )
      .join('');

    const p5Rows = (p5.dimensions || [])
      .map(
        (d, idx) => `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td>${d.dimension}</td>
          <td style="text-align:center; font-weight:bold;">${d.predicate === 'MB' ? '✓' : ''}</td>
          <td style="text-align:center; font-weight:bold;">${d.predicate === 'SB' ? '✓' : ''}</td>
          <td style="text-align:center; font-weight:bold;">${d.predicate === 'BSH' ? '✓' : ''}</td>
          <td style="text-align:center; font-weight:bold;">${d.predicate === 'SAB' ? '✓' : ''}</td>
        </tr>
      `
      )
      .join('');

    const bodyContent =
      mode === 'P5'
        ? `
          <h2 class="doc-title">LAPORAN PROJEK PENGUATAN PROFIL PELAJAR PANCASILA (P5)</h2>
          <table class="meta-table">
            <tr>
              <td style="width:18%;">Nama Sekolah</td><td style="width:2%;">:</td><td style="width:42%;"><strong>${cfg.school_name || 'SMA IT RIJALUL GOD'}</strong></td>
              <td style="width:16%;">Kelas</td><td style="width:2%;">:</td><td style="width:20%;"><strong>${selectedClass}</strong></td>
            </tr>
            <tr>
              <td>Alamat</td><td>:</td><td>${cfg.school_address || '-'}</td>
              <td>Fase</td><td>:</td><td><strong>Fase ${phase}</strong></td>
            </tr>
            <tr>
              <td>Nama Peserta Didik</td><td>:</td><td><strong>${student.name}</strong></td>
              <td>Semester</td><td>:</td><td>${semLabel}</td>
            </tr>
            <tr>
              <td>NIS / NISN</td><td>:</td><td>${prof.nis || student.username || '-'} / ${prof.nisn || '-'}</td>
              <td>Tahun Pelajaran</td><td>:</td><td>${cfg.academic_year || '2026/2027'}</td>
            </tr>
          </table>

          <div class="p5-box">
            <div><strong>Tema Projek:</strong> ${p5.project_theme || classP5Theme}</div>
            <div style="margin-top:4px;"><strong>Judul Projek:</strong> ${p5.project_title || classP5Title}</div>
          </div>

          <table class="grade-table">
            <thead>
              <tr>
                <th style="width:35px;">No</th>
                <th>Dimensi Profil Pelajar Pancasila</th>
                <th style="width:55px;">MB</th>
                <th style="width:55px;">SB</th>
                <th style="width:55px;">BSH</th>
                <th style="width:55px;">SAB</th>
              </tr>
            </thead>
            <tbody>${p5Rows}</tbody>
          </table>

          <div class="note-box">
            <strong>Catatan Proses Projek:</strong><br/>
            ${p5.process_note || '-'}
          </div>

          <div style="font-size:9pt; margin-top:8px; color:#334155;">
            Keterangan Predikat: <strong>MB</strong> = Mulai Berkembang | <strong>SB</strong> = Sedang Berkembang | <strong>BSH</strong> = Berkembang Sesuai Harapan | <strong>SAB</strong> = Sangat Berkembang
          </div>
        `
        : `
          <h2 class="doc-title">${
            mode === 'STS'
              ? 'LAPORAN HASIL BELAJAR SUMATIF TENGAH SEMESTER (STS)'
              : 'LAPORAN HASIL BELAJAR PESERTA DIDIK (RAPOR)'
          }</h2>
          <table class="meta-table">
            <tr>
              <td style="width:18%;">Nama Sekolah</td><td style="width:2%;">:</td><td style="width:42%;"><strong>${cfg.school_name || 'SMA IT RIJALUL GOD'}</strong></td>
              <td style="width:16%;">Kelas</td><td style="width:2%;">:</td><td style="width:20%;"><strong>${selectedClass}</strong></td>
            </tr>
            <tr>
              <td>Alamat</td><td>:</td><td>${cfg.school_address || '-'}</td>
              <td>Fase</td><td>:</td><td><strong>Fase ${phase}</strong></td>
            </tr>
            <tr>
              <td>Nama Peserta Didik</td><td>:</td><td><strong>${student.name}</strong></td>
              <td>Semester</td><td>:</td><td>${semLabel}</td>
            </tr>
            <tr>
              <td>NIS / NISN</td><td>:</td><td>${prof.nis || student.username || '-'} / ${prof.nisn || '-'}</td>
              <td>Tahun Pelajaran</td><td>:</td><td>${cfg.academic_year || '2026/2027'}</td>
            </tr>
          </table>

          <table class="grade-table">
            <thead>
              <tr>
                <th style="width:35px;">No</th>
                <th style="width:210px;">Mata Pelajaran</th>
                <th style="width:65px;">Nilai Akhir</th>
                <th>Capaian Kompetensi</th>
              </tr>
            </thead>
            <tbody>
              ${
                groupUmum.length > 0
                  ? `<tr><td colspan="4" class="group-row">A. Kelompok Mata Pelajaran Umum</td></tr>${renderSubjectRows(groupUmum)}`
                  : ''
              }
              ${
                groupPilihan.length > 0
                  ? `<tr><td colspan="4" class="group-row">B. Kelompok Mata Pelajaran Pilihan (Fase ${phase})</td></tr>${renderSubjectRows(groupPilihan)}`
                  : ''
              }
              ${
                groupMulok.length > 0
                  ? `<tr><td colspan="4" class="group-row">C. Muatan Lokal</td></tr>${renderSubjectRows(groupMulok)}`
                  : ''
              }
            </tbody>
          </table>

          ${
            mode === 'SAS'
              ? `
            <h3 class="sub-title">Ekstrakurikuler</h3>
            <table class="grade-table">
              <thead>
                <tr>
                  <th style="width:35px;">No</th>
                  <th style="width:180px;">Kegiatan Ekstrakurikuler</th>
                  <th style="width:95px;">Predikat</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                ${
                  ekskulRows ||
                  '<tr><td style="text-align:center;">1</td><td>-</td><td style="text-align:center;">-</td><td>-</td></tr>'
                }
              </tbody>
            </table>

            <div class="bottom-grid">
              <div style="width:42%;">
                <h3 class="sub-title">Ketidakhadiran</h3>
                <table class="grade-table">
                  <tr><td>Sakit</td><td style="width:70px; text-align:center;">${hr.sick_days ?? 0} hari</td></tr>
                  <tr><td>Izin</td><td style="text-align:center;">${hr.permit_days ?? 0} hari</td></tr>
                  <tr><td>Tanpa Keterangan</td><td style="text-align:center;">${hr.alpha_days ?? 0} hari</td></tr>
                </table>
              </div>
              <div style="width:55%;">
                <h3 class="sub-title">Catatan Wali Kelas</h3>
                <div class="note-box">${hr.homeroom_note || '-'}</div>
                ${
                  String(cfg.semester) === '2'
                    ? `<div class="promo-box"><strong>Keputusan:</strong> ${hr.promotion_status || 'Naik ke Kelas berikutnya'}</div>`
                    : ''
                }
              </div>
            </div>
          `
              : ''
          }
        `;

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Rapor ${mode} - ${student.name}</title>
        <style>
          * { box-sizing: border-box; }
          body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 0; padding: 14mm 16mm; font-size: 10pt; }
          h2.doc-title { text-align: center; font-size: 12pt; margin: 0 0 10px 0; text-transform: uppercase; border-bottom: 2px solid #000; padding-bottom: 6px; }
          h3.sub-title { font-size: 10pt; margin: 12px 0 4px 0; text-transform: uppercase; }
          table.meta-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 9.5pt; }
          table.meta-table td { padding: 2px 3px; vertical-align: top; }
          table.grade-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
          table.grade-table th, table.grade-table td { border: 1px solid #000; padding: 5px 7px; vertical-align: top; }
          table.grade-table th { background: #f1f5f9; text-align: center; font-size: 9.5pt; }
          td.group-row { background: #f8fafc; font-weight: bold; font-size: 9.5pt; }
          .bottom-grid { display: flex; justify-content: space-between; gap: 14px; margin-top: 6px; page-break-inside: avoid; }
          .note-box { border: 1px solid #000; padding: 8px; min-height: 54px; font-size: 9.5pt; line-height: 1.4; }
          .p5-box { border: 1px solid #000; background: #f8fafc; padding: 8px 10px; margin-bottom: 10px; font-size: 10pt; }
          .promo-box { border: 1px solid #000; padding: 6px 8px; margin-top: 6px; font-size: 9.5pt; background: #f8fafc; }
          .sign-section { margin-top: 18px; display: flex; justify-content: space-between; font-size: 9.5pt; page-break-inside: avoid; }
          .sign-box { width: 32%; }
          .principal-wrap { margin-top: 14px; display: flex; justify-content: center; font-size: 9.5pt; page-break-inside: avoid; }
          @media print {
            @page { size: A4 portrait; margin: 10mm 12mm; }
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        ${bodyContent}

        <div class="sign-section">
          <div class="sign-box">
            <div>Mengetahui:</div>
            <div>Orang Tua / Wali,</div>
            <br/><br/><br/><br/>
            <div>........................................</div>
          </div>
          <div class="sign-box"></div>
          <div class="sign-box">
            <div>${cfg.city_name || 'Garut'}, ${formatIndoDate(printDate)}</div>
            <div>Wali Kelas,</div>
            <br/><br/><br/><br/>
            <div><strong><u>${waliName}</u></strong></div>
            <div>NIP/NUPTK. ${waliNip}</div>
          </div>
        </div>

        <div class="principal-wrap">
          <div style="width:45%; text-align:left;">
            <div>Mengetahui:</div>
            <div>Kepala Sekolah,</div>
            <br/><br/><br/><br/>
            <div><strong><u>${cfg.principal_name || 'Kepala Sekolah'}</u></strong></div>
            <div>NIP/NUPTK. ${cfg.principal_nip || '-'}</div>
          </div>
        </div>

        <script>
          window.onload = function() { setTimeout(function() { window.print(); }, 300); };
        </script>
      </body>
      </html>
    `);
    win.document.close();
  };

  if (allowedClasses.length === 0) {
    return (
      <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
        <UserCheck className="w-8 h-8 text-slate-400 mx-auto" />
        <h3 className="font-bold text-slate-800 text-sm">Akses Khusus Wali Kelas</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Akun Anda belum ditugaskan sebagai Wali Kelas pada rombel mana pun. Silakan hubungi Admin Sekolah untuk penetapan Wali Kelas di menu <b>Pengaturan Rapor SMA</b>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="font-bold text-slate-800 text-sm sm:text-base">
                Panel Wali Kelas, Projek P5, Leger & Cetak Rapor SMA
              </h2>
              <p className="text-xs text-slate-500">
                Tahun Ajaran <b>{settings?.academic_year || '-'}</b> • Semester <b>{settings?.semester || '-'}</b>
                {currentHomeroomInfo ? ` • Wali Kelas: ${currentHomeroomInfo.teacher_name} (Fase ${currentHomeroomInfo.phase})` : ''}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-60">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold"
            >
              <option value="">-- Pilih Kelas Binaan --</option>
              {allowedClasses.map((cls) => (
                <option key={cls} value={cls}>
                  Kelas {cls}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedClass && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setSubTab('records')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                subTab === 'records'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>1. Absensi, Ekskul & Catatan Wali</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('p5')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                subTab === 'p5'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>2. Kokurikuler (Projek P5)</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('print_leger')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                subTab === 'print_leger'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>3. Leger Kelas & Cetak Rapor PDF</span>
            </button>
          </div>
        )}
      </div>

      {!selectedClass ? (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-400">
          Pilih kelas binaan Anda di atas untuk mulai mengisi data rapor wali kelas.
        </div>
      ) : loading ? (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
          <span>Memuat rekap nilai dan catatan wali kelas {selectedClass}...</span>
        </div>
      ) : (
        <>
          {subTab === 'records' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Input Rekap Absensi, Ekstrakurikuler & Catatan Wali Kelas ({classStudents.length} Siswa)
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadHomeroomTemplate}
                    className="px-3 py-2 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Template Excel</span>
                  </button>
                  <label className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Excel</span>
                    <input type="file" accept=".xlsx, .xls" onChange={handleImportHomeroomExcel} className="hidden" />
                  </label>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveHomeroomRecords}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? 'Menyimpan...' : 'Simpan Data Wali Kelas'}</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-800 text-white uppercase">
                    <tr>
                      <th className="px-3 py-3 w-10 text-center">No</th>
                      <th className="px-3 py-3 min-w-[170px]">Nama Siswa</th>
                      <th className="px-2 py-3 w-16 text-center">Sakit</th>
                      <th className="px-2 py-3 w-16 text-center">Izin</th>
                      <th className="px-2 py-3 w-16 text-center">Alpa</th>
                      <th className="px-3 py-3 min-w-[270px]">Ekstrakurikuler & Predikat</th>
                      <th className="px-3 py-3 min-w-[240px]">Catatan Wali Kelas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {classStudents.map((st, idx) => {
                      const rec = hrRecordsMap[String(st.id)] || {};
                      return (
                        <tr key={st.id} className="hover:bg-slate-50 align-top">
                          <td className="px-3 py-3 text-center font-bold text-slate-500">{idx + 1}</td>
                          <td className="px-3 py-3 font-bold text-slate-800">{st.name}</td>
                          <td className="px-2 py-2.5 text-center">
                            <input
                              type="number"
                              min="0"
                              value={rec.sick_days ?? 0}
                              onChange={(e) => updateHrField(String(st.id), 'sick_days', e.target.value)}
                              className="w-14 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                            />
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            <input
                              type="number"
                              min="0"
                              value={rec.permit_days ?? 0}
                              onChange={(e) => updateHrField(String(st.id), 'permit_days', e.target.value)}
                              className="w-14 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                            />
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            <input
                              type="number"
                              min="0"
                              value={rec.alpha_days ?? 0}
                              onChange={(e) => updateHrField(String(st.id), 'alpha_days', e.target.value)}
                              className="w-14 px-2 py-1.5 rounded-lg border border-slate-300 text-center font-bold"
                            />
                          </td>
                          <td className="px-3 py-2 space-y-1.5">
                            {(rec.extracurriculars || []).map((ek, eIdx) => (
                              <div key={eIdx} className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={ek.name || ''}
                                  onChange={(e) => updateEkskul(String(st.id), eIdx, 'name', e.target.value)}
                                  placeholder={`Ekskul ${eIdx + 1} (misal: Pramuka)`}
                                  className="w-1/2 px-2 py-1 rounded-lg border border-slate-200 text-[11px]"
                                />
                                <select
                                  value={ek.predicate || ''}
                                  onChange={(e) => updateEkskul(String(st.id), eIdx, 'predicate', e.target.value)}
                                  className="w-1/2 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-bold"
                                >
                                  <option value="">- Predikat -</option>
                                  <option value="Sangat Baik">Sangat Baik</option>
                                  <option value="Baik">Baik</option>
                                  <option value="Cukup">Cukup</option>
                                </select>
                              </div>
                            ))}
                          </td>
                          <td className="px-3 py-2 space-y-1.5">
                            <textarea
                              rows="2"
                              value={rec.homeroom_note || ''}
                              onChange={(e) => updateHrField(String(st.id), 'homeroom_note', e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px]"
                            />
                            {String(settings?.semester) === '2' && (
                              <select
                                value={rec.promotion_status || 'Naik ke Kelas berikutnya'}
                                onChange={(e) => updateHrField(String(st.id), 'promotion_status', e.target.value)}
                                className="w-full px-2 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-[11px] font-bold text-emerald-900"
                              >
                                <option value="Naik ke Kelas berikutnya">Naik ke Kelas berikutnya</option>
                                <option value="Tinggal di Kelas sekarang">Tinggal di Kelas sekarang</option>
                                <option value="Lulus dari Satuan Pendidikan">Lulus dari Satuan Pendidikan</option>
                              </select>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'p5' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 bg-indigo-50/70 border-b border-indigo-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-indigo-950">
                    Penilaian Projek Penguatan Profil Pelajar Pancasila (P5) — Kelas {selectedClass}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadP5Template}
                      className="px-3 py-2 rounded-xl border border-indigo-600 text-indigo-700 hover:bg-indigo-100 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Template Excel P5</span>
                    </button>
                    <label className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Import Excel P5</span>
                      <input type="file" accept=".xlsx, .xls" onChange={handleImportP5Excel} className="hidden" />
                    </label>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveP5Records}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Save className="w-4 h-4" />
                      <span>{saving ? 'Menyimpan...' : 'Simpan Nilai P5'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-indigo-900 mb-1">Tema Projek P5 Kelas</label>
                    <input
                      type="text"
                      value={classP5Theme}
                      onChange={(e) => setClassP5Theme(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-indigo-900 mb-1">Judul Projek P5 Kelas</label>
                    <input
                      type="text"
                      value={classP5Title}
                      onChange={(e) => setClassP5Title(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-800 text-white uppercase">
                    <tr>
                      <th className="px-3 py-3 w-10 text-center">No</th>
                      <th className="px-3 py-3 min-w-[170px]">Nama Siswa</th>
                      {P5_DIMENSIONS.slice(0, 3).map((dim) => (
                        <th key={dim} className="px-2 py-3 min-w-[155px] text-center">
                          {dim.split(',')[0]}
                        </th>
                      ))}
                      <th className="px-3 py-3 min-w-[230px]">Catatan Proses Projek</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {classStudents.map((st, idx) => {
                      const rec = p5RecordsMap[String(st.id)] || {};
                      return (
                        <tr key={st.id} className="hover:bg-slate-50 align-top">
                          <td className="px-3 py-3 text-center font-bold text-slate-500">{idx + 1}</td>
                          <td className="px-3 py-3 font-bold text-slate-800">{st.name}</td>
                          {P5_DIMENSIONS.slice(0, 3).map((dim) => {
                            const found = (rec.dimensions || []).find((d) => d.dimension === dim);
                            return (
                              <td key={dim} className="px-2 py-2.5 text-center">
                                <select
                                  value={found?.predicate || 'BSH'}
                                  onChange={(e) => updateP5Dimension(String(st.id), dim, e.target.value)}
                                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-[11px]"
                                >
                                  {P5_PREDICATES.map((p) => (
                                    <option key={p.code} value={p.code}>
                                      {p.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            );
                          })}
                          <td className="px-3 py-2">
                            <textarea
                              rows="2"
                              value={rec.process_note || ''}
                              onChange={(e) =>
                                setP5RecordsMap((prev) => ({
                                  ...prev,
                                  [String(st.id)]: { ...prev[String(st.id)], process_note: e.target.value },
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subTab === 'print_leger' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-800 text-xs sm:text-sm">
                    Leger Rekap Nilai & Cetak PDF Rapor Resmi — Kelas {selectedClass}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Klik tombol cetak di sebelah kanan setiap siswa untuk mencetak Rapor STS, Rapor Akhir Intrakurikuler, atau Rapor P5.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportLegerExcel}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Download Leger Excel (.xlsx)</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-white uppercase">
                    <tr>
                      <th className="px-3 py-3 w-10 text-center">No</th>
                      <th className="px-3 py-3 min-w-[180px]">Nama Peserta Didik</th>
                      <th className="px-3 py-3 text-center">Mapel Terisi</th>
                      <th className="px-3 py-3 text-center">Jumlah</th>
                      <th className="px-3 py-3 text-center">Rata-Rata</th>
                      <th className="px-3 py-3 text-center">Peringkat</th>
                      <th className="px-3 py-3 text-right min-w-[270px]">Cetak PDF Rapor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {legerData.map((row, idx) => (
                      <tr key={row.student.id} className="hover:bg-slate-50">
                        <td className="px-3 py-3 text-center font-bold text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-3">
                          <div className="font-bold text-slate-800">{row.student.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            NIS: {row.profile.nis || row.student.username || '-'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center font-bold">
                          {row.filledCount} / {classSubjects.length}
                        </td>
                        <td className="px-3 py-3 text-center font-extrabold text-indigo-700">
                          {row.totalScore}
                        </td>
                        <td className="px-3 py-3 text-center font-extrabold text-emerald-700">
                          {row.averageScore}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-extrabold">
                            #{row.rank}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handlePrintStudentReport(row.student, 'STS')}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-600 text-sky-800 hover:text-white font-bold inline-flex items-center gap-1 transition"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Rapor STS</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintStudentReport(row.student, 'SAS')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 transition"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Rapor Akhir</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintStudentReport(row.student, 'P5')}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1 transition"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Rapor P5</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
