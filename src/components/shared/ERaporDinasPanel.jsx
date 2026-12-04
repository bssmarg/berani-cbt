import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Save,
  Award,
  Users,
  BookOpen,
  CheckCircle2,
  Search,
  Plus,
  Trash2,
  Sparkles,
  FileText,
  Layers,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const pickVal = (obj, keys, fallback = '') => {
  if (!obj || typeof obj !== 'object') return fallback;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      return obj[k];
    }
  }
  return fallback;
};

const toNum = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export default function ERaporDinasPanel({
  currentUser = {},
  users = [],
  exams = [],
  submissions = [],
  showToast = () => {},
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Data tabel rapor dari Supabase sesuai skema aktual
  const [settingsRow, setSettingsRow] = useState(null);
  const [homerooms, setHomerooms] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [tps, setTps] = useState([]);
  const [reportGrades, setReportGrades] = useState([]);
  const [homeroomRecords, setHomeroomRecords] = useState([]);
  const [p5Records, setP5Records] = useState([]);

  // Filter & Navigasi
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubTab, setActiveSubTab] = useState('preview'); // 'preview' | 'input_nilai' | 'wali_kelas' | 'kokurikuler_data'
  const [docType, setDocType] = useState('rapor'); // 'rapor' | 'pelengkap' | 'projek'
  const [printMode, setPrintMode] = useState('student'); // 'student' | 'class_all' | 'individual_per_student'
  const [showSignature, setShowSignature] = useState(true);

  // Draft input nilai, wali kelas, ekskul, kokurikuler, & profil pelengkap
  const [gradeDrafts, setGradeDrafts] = useState({});
  const [homeroomDraft, setHomeroomDraft] = useState({
    sick_days: 0,
    permit_days: 0,
    alpha_days: 0,
    homeroom_note: '',
    promotion_status: 'Naik ke kelas berikutnya',
  });
  const [excurDrafts, setExcurDrafts] = useState([]);
  const [kokurikulerDrafts, setKokurikulerDrafts] = useState([]);
  const [profileDraft, setProfileDraft] = useState({
    nis: '',
    nisn: '',
    gender: '',
    birth_place: '',
    birth_date: '',
    religion: '',
    family_status: 'Anak Kandung',
    child_order: '',
    student_address: '',
    student_phone: '',
    previous_school: '',
    accepted_grade: '',
    accepted_date: '',
    father_name: '',
    mother_name: '',
    parent_address: '',
    parent_phone: '',
    father_job: '',
    mother_job: '',
    guardian_name: '',
    guardian_address: '',
    guardian_phone: '',
    guardian_job: '',
  });

  const fetchAllReportData = useCallback(async () => {
    setLoading(true);
    try {
      const safeSelect = async (table) => {
        const { data, error } = await supabase.from(table).select('*');
        if (error) {
          console.warn(`Gagal memuat tabel ${table}:`, error.message);
          return [];
        }
        return Array.isArray(data) ? data : [];
      };

      const [
        settList,
        hrList,
        profList,
        subjList,
        tpList,
        grList,
        hrRecList,
        p5List,
      ] = await Promise.all([
        safeSelect('report_settings'),
        safeSelect('report_homerooms'),
        safeSelect('report_student_profiles'),
        safeSelect('report_subjects'),
        safeSelect('report_tps'),
        safeSelect('report_grades'),
        safeSelect('report_homeroom_records'),
        safeSelect('report_p5_records'),
      ]);

      setSettingsRow(settList[0] || null);
      setHomerooms(hrList);
      setProfiles(profList);
      setSubjects(subjList);
      setTps(tpList);
      setReportGrades(grList);
      setHomeroomRecords(hrRecList);
      setP5Records(p5List);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllReportData();
  }, [fetchAllReportData]);

  // Informasi identitas sekolah, logo, TTD, & periode dari report_settings
  const raporMeta = useMemo(() => {
    const s = settingsRow || {};
    return {
      school_name: pickVal(s, ['school_name'], 'SMA NEGERI 1 MERDEKA'),
      npsn: pickVal(s, ['npsn'], '-'),
      school_address: pickVal(s, ['school_address'], '-'),
      city_name: pickVal(s, ['city_name'], '-'),
      province_name: pickVal(s, ['province_name'], '-'),
      school_logo_url: pickVal(
        s,
        ['school_logo_url'],
        `${window.location.origin}/logo.png`
      ),
      principal_signature_url: pickVal(s, ['principal_signature_url'], ''),
      cocurricular_mode: pickVal(s, ['cocurricular_mode'], 'kokurikuler'),
      semester: String(pickVal(s, ['semester'], '1')),
      academic_year: String(pickVal(s, ['academic_year'], '2026/2027')),
      report_date: pickVal(
        s,
        ['report_date'],
        new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      ),
      principal_name: pickVal(s, ['principal_name'], 'Kepala Sekolah'),
      principal_nip: pickVal(s, ['principal_nip'], '-'),
      kktp_default: toNum(pickVal(s, ['kktp'], 75), 75),
      weight_slm: toNum(pickVal(s, ['weight_slm'], 0), 0),
      weight_sts: toNum(pickVal(s, ['weight_sts'], 0), 0),
      weight_sas: toNum(pickVal(s, ['weight_sas'], 0), 0),
      allow_teacher_input: s.allow_teacher_input !== false,
      allow_homeroom_input: s.allow_homeroom_input !== false,
      allow_student_download: s.allow_student_download !== false,
    };
  }, [settingsRow]);

  // Daftar siswa dari users + report_student_profiles
  const studentList = useMemo(() => {
    const fromUsers = (Array.isArray(users) ? users : []).filter(
      (u) => String(u.role || '').toLowerCase() === 'siswa'
    );
    return fromUsers.map((u) => {
      const prof = profiles.find(
        (p) => String(pickVal(p, ['student_id'])) === String(u.id)
      );
      const cls = String(u.class_name || '').trim().toUpperCase();
      const ttlParts = [
        pickVal(prof, ['birth_place'], ''),
        pickVal(prof, ['birth_date'], ''),
      ].filter(Boolean);

      return {
        ...u,
        class_name: cls,
        nis: pickVal(prof, ['nis'], u.exam_number || u.username || '-'),
        nisn: pickVal(prof, ['nisn'], u.username || '-'),
        gender: pickVal(prof, ['gender'], '-'),
        birth_place: pickVal(prof, ['birth_place'], ''),
        birth_date: pickVal(prof, ['birth_date'], ''),
        ttl: ttlParts.length > 0 ? ttlParts.join(', ') : '-',
        religion: pickVal(prof, ['religion'], '-'),
        family_status: pickVal(prof, ['family_status'], 'Anak Kandung'),
        child_order: pickVal(prof, ['child_order'], '-'),
        student_address: pickVal(prof, ['student_address'], '-'),
        student_phone: pickVal(prof, ['student_phone'], '-'),
        previous_school: pickVal(prof, ['previous_school'], '-'),
        accepted_grade: pickVal(prof, ['accepted_grade'], cls || '-'),
        accepted_date: pickVal(prof, ['accepted_date'], '-'),
        father_name: pickVal(prof, ['father_name'], '-'),
        mother_name: pickVal(prof, ['mother_name'], '-'),
        parent_address: pickVal(prof, ['parent_address'], '-'),
        parent_phone: pickVal(prof, ['parent_phone'], '-'),
        father_job: pickVal(prof, ['father_job'], '-'),
        mother_job: pickVal(prof, ['mother_job'], '-'),
        guardian_name: pickVal(prof, ['guardian_name'], '-'),
        guardian_address: pickVal(prof, ['guardian_address'], '-'),
        guardian_phone: pickVal(prof, ['guardian_phone'], '-'),
        guardian_job: pickVal(prof, ['guardian_job'], '-'),
      };
    });
  }, [users, profiles]);

  const availableClasses = useMemo(() => {
    const set = new Set();
    studentList.forEach((s) => s.class_name && set.add(s.class_name));
    homerooms.forEach((h) => {
      if (h.class_name) set.add(String(h.class_name).trim().toUpperCase());
    });
    return [...set].sort();
  }, [studentList, homerooms]);

  useEffect(() => {
    if (!selectedClass && availableClasses.length > 0) {
      setSelectedClass(availableClasses[0]);
    }
  }, [selectedClass, availableClasses]);

  const filteredStudents = useMemo(() => {
    return studentList
      .filter((s) => {
        const matchCls =
          !selectedClass ||
          selectedClass === 'ALL' ||
          s.class_name === selectedClass;
        const q = searchQuery.trim().toLowerCase();
        const matchSearch =
          !q ||
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.nis || '').toLowerCase().includes(q) ||
          String(s.nisn || '').toLowerCase().includes(q);
        return matchCls && matchSearch;
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [studentList, selectedClass, searchQuery]);

  useEffect(() => {
    if (filteredStudents.length === 0) {
      setSelectedStudentId('');
      return;
    }
    const stillExists = filteredStudents.some(
      (s) => String(s.id) === String(selectedStudentId)
    );
    if (!stillExists) {
      setSelectedStudentId(String(filteredStudents[0].id));
    }
  }, [filteredStudents, selectedStudentId]);

  const activeStudent = useMemo(
    () =>
      filteredStudents.find((s) => String(s.id) === String(selectedStudentId)) ||
      null,
    [filteredStudents, selectedStudentId]
  );

  const getFaseLabel = (className) => {
    const upper = String(className || '').trim().toUpperCase();
    if (
      upper.startsWith('X') &&
      !upper.startsWith('XI') &&
      !upper.startsWith('XII')
    ) {
      return 'Fase E';
    }
    if (upper.startsWith('XI') || upper.startsWith('XII')) {
      return 'Fase F';
    }
    return '-';
  };

  const activeHomeroom = useMemo(() => {
    const cls = activeStudent?.class_name || selectedClass;
    const found = homerooms.find(
      (h) =>
        String(h.class_name || '').trim().toUpperCase() ===
        String(cls || '').trim().toUpperCase()
    );
    return {
      teacher_name: pickVal(
        found,
        ['teacher_name'],
        currentUser?.name || 'Wali Kelas'
      ),
      teacher_nip: pickVal(found, ['teacher_nip'], '-'),
      phase: pickVal(found, ['phase'], getFaseLabel(cls)),
    };
  }, [activeStudent, selectedClass, homerooms, currentUser]);

  // Nilai referensi otomatis dari tabel submissions + exams
  const buildAutoExamMapForStudent = useCallback(
    (student) => {
      if (!student) return {};
      const map = {};
      const stuSubs = (Array.isArray(submissions) ? submissions : []).filter(
        (sub) => String(sub.student_id) === String(student.id)
      );
      stuSubs.forEach((sub) => {
        const ex = (Array.isArray(exams) ? exams : []).find(
          (e) => String(e.id) === String(sub.exam_id)
        );
        const subjName = String(ex?.subject || '').trim().toLowerCase();
        if (!subjName) return;
        const sc = toNum(sub.total_score ?? sub.pg_score, 0);
        if (!map[subjName]) {
          map[subjName] = [sc];
        } else {
          map[subjName].push(sc);
        }
      });
      const avgMap = {};
      Object.keys(map).forEach((k) => {
        const arr = map[k];
        avgMap[k] = Number(
          (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)
        );
      });
      return avgMap;
    },
    [submissions, exams]
  );

  // Susunan baris mata pelajaran dari report_subjects (memperhatikan is_active, merged_into_subject_id, report_sort_order, report_label, report_group, kktp)
  const buildSubjectRowsForStudent = useCallback(
    (student, useDrafts = false) => {
      const autoExamMap = buildAutoExamMapForStudent(student);
      const activeSubjects = (Array.isArray(subjects) ? subjects : []).filter(
        (s) => s.is_active !== false
      );

      const sortedSubjects = [...activeSubjects].sort(
        (a, b) =>
          toNum(pickVal(a, ['report_sort_order', 'sort_order'], 999)) -
          toNum(pickVal(b, ['report_sort_order', 'sort_order'], 999))
      );

      return sortedSubjects.map((subj, index) => {
        const subjId = subj.id;
        const displayName = pickVal(subj, ['report_label', 'name'], `Mapel ${index + 1}`);
        const rawName = pickVal(subj, ['name'], displayName);
        const groupName = pickVal(
          subj,
          ['report_group', 'subject_group'],
          'Kelompok Umum'
        );
        const kktp = toNum(pickVal(subj, ['kktp'], raporMeta.kktp_default), raporMeta.kktp_default);

        const savedGrade = student
          ? reportGrades.find(
              (g) =>
                String(g.student_id) === String(student.id) &&
                String(g.subject_id) === String(subjId) &&
                String(g.academic_year) === raporMeta.academic_year &&
                String(g.semester) === raporMeta.semester
            ) ||
            reportGrades.find(
              (g) =>
                String(g.student_id) === String(student.id) &&
                String(g.subject_id) === String(subjId)
            )
          : null;

        const draftKey = `${student?.id || ''}::${subjId || displayName}`;
        const draftVal = useDrafts ? gradeDrafts[draftKey] : undefined;

        const examRef =
          savedGrade?.exam_ref_score !== undefined && savedGrade?.exam_ref_score !== null
            ? toNum(savedGrade.exam_ref_score, null)
            : autoExamMap[String(rawName).toLowerCase()] ??
              autoExamMap[String(displayName).toLowerCase()] ??
              null;

        const rawScore =
          draftVal !== undefined
            ? draftVal
            : savedGrade?.final_score !== undefined && savedGrade?.final_score !== null
            ? savedGrade.final_score
            : examRef !== null
            ? Math.round(examRef)
            : '';

        const numericScore = rawScore === '' ? null : Math.round(toNum(rawScore, 0));

        const relatedTps = tps.filter(
          (t) => String(t.subject_id) === String(subjId)
        );

        const tpDescriptions = relatedTps
          .map((t) => pickVal(t, ['tp_description', 'description'], ''))
          .filter(Boolean);

        const description =
          pickVal(savedGrade, ['competency_desc'], '') ||
          (numericScore !== null && tpDescriptions.length > 0
            ? numericScore >= kktp
              ? `Menunjukkan penguasaan yang baik dalam ${tpDescriptions.join('; ')}.`
              : `Perlu bimbingan lanjutan pada capaian: ${tpDescriptions.join('; ')}.`
            : tpDescriptions.join('; ') || '-');

        return {
          id: subjId,
          draftKey,
          no: index + 1,
          name: displayName,
          rawName,
          groupName,
          kktp,
          examRefScore: examRef,
          score: rawScore,
          numericScore,
          isPassed: numericScore !== null ? numericScore >= kktp : null,
          description,
          highestDesc: pickVal(savedGrade, ['highest_desc'], ''),
          lowestDesc: pickVal(savedGrade, ['lowest_desc'], ''),
          mergedIntoSubjectId: subj.merged_into_subject_id || null,
        };
      });
    },
    [
      buildAutoExamMapForStudent,
      subjects,
      raporMeta.kktp_default,
      raporMeta.academic_year,
      raporMeta.semester,
      reportGrades,
      gradeDrafts,
      tps,
    ]
  );

  const subjectRows = useMemo(
    () => buildSubjectRowsForStudent(activeStudent, true),
    [buildSubjectRowsForStudent, activeStudent]
  );

  // Sinkronisasi draft saat siswa berubah
  useEffect(() => {
    if (!activeStudent) return;
    const rec =
      homeroomRecords.find(
        (r) =>
          String(r.student_id) === String(activeStudent.id) &&
          String(r.academic_year) === raporMeta.academic_year &&
          String(r.semester) === raporMeta.semester
      ) ||
      homeroomRecords.find((r) => String(r.student_id) === String(activeStudent.id));

    setHomeroomDraft({
      sick_days: toNum(rec?.sick_days, 0),
      permit_days: toNum(rec?.permit_days, 0),
      alpha_days: toNum(rec?.alpha_days, 0),
      homeroom_note: pickVal(rec, ['homeroom_note'], ''),
      promotion_status: pickVal(
        rec,
        ['promotion_status'],
        'Naik ke kelas berikutnya'
      ),
    });

    const parsedExcur = Array.isArray(rec?.extracurriculars)
      ? rec.extracurriculars
      : [];
    setExcurDrafts(
      parsedExcur.map((ex, idx) => ({
        id: ex?.id || `excur_${idx}`,
        name: pickVal(ex, ['name', 'ekskul', 'title'], ''),
        predicate: pickVal(ex, ['predicate', 'predikat', 'grade'], 'Baik'),
        description: pickVal(
          ex,
          ['description', 'deskripsi', 'keterangan', 'notes'],
          ''
        ),
      }))
    );

    const stuP5 = p5Records.filter(
      (p) => String(p.student_id) === String(activeStudent.id)
    );
    setKokurikulerDrafts(
      stuP5.map((p, idx) => {
        const dimObj =
          p.dimensions && typeof p.dimensions === 'object' ? p.dimensions : {};
        return {
          id: p.id || `p5_${idx}`,
          theme: pickVal(p, ['project_theme'], ''),
          title: pickVal(p, ['project_title'], ''),
          overview: pickVal(dimObj, ['overview', 'ringkasan'], ''),
          predicate_code: pickVal(p, ['predicate_code'], 'BSH'),
          record_type: pickVal(p, ['record_type'], raporMeta.cocurricular_mode),
          process_note: pickVal(p, ['process_note'], ''),
        };
      })
    );

    setProfileDraft({
      nis: activeStudent.nis === '-' ? '' : activeStudent.nis,
      nisn: activeStudent.nisn === '-' ? '' : activeStudent.nisn,
      gender: activeStudent.gender === '-' ? '' : activeStudent.gender,
      birth_place: activeStudent.birth_place || '',
      birth_date: activeStudent.birth_date || '',
      religion: activeStudent.religion === '-' ? '' : activeStudent.religion,
      family_status:
        activeStudent.family_status === '-'
          ? 'Anak Kandung'
          : activeStudent.family_status,
      child_order:
        activeStudent.child_order === '-' ? '' : String(activeStudent.child_order),
      student_address:
        activeStudent.student_address === '-' ? '' : activeStudent.student_address,
      student_phone:
        activeStudent.student_phone === '-' ? '' : activeStudent.student_phone,
      previous_school:
        activeStudent.previous_school === '-'
          ? ''
          : activeStudent.previous_school,
      accepted_grade:
        activeStudent.accepted_grade === '-'
          ? activeStudent.class_name || ''
          : activeStudent.accepted_grade,
      accepted_date:
        activeStudent.accepted_date === '-' ? '' : activeStudent.accepted_date,
      father_name:
        activeStudent.father_name === '-' ? '' : activeStudent.father_name,
      mother_name:
        activeStudent.mother_name === '-' ? '' : activeStudent.mother_name,
      parent_address:
        activeStudent.parent_address === '-' ? '' : activeStudent.parent_address,
      parent_phone:
        activeStudent.parent_phone === '-' ? '' : activeStudent.parent_phone,
      father_job:
        activeStudent.father_job === '-' ? '' : activeStudent.father_job,
      mother_job:
        activeStudent.mother_job === '-' ? '' : activeStudent.mother_job,
      guardian_name:
        activeStudent.guardian_name === '-' ? '' : activeStudent.guardian_name,
      guardian_address:
        activeStudent.guardian_address === '-'
          ? ''
          : activeStudent.guardian_address,
      guardian_phone:
        activeStudent.guardian_phone === '-' ? '' : activeStudent.guardian_phone,
      guardian_job:
        activeStudent.guardian_job === '-' ? '' : activeStudent.guardian_job,
    });
  }, [
    activeStudent,
    homeroomRecords,
    p5Records,
    raporMeta.academic_year,
    raporMeta.semester,
    raporMeta.cocurricular_mode,
  ]);

  const averageScore = useMemo(() => {
    const valid = subjectRows
      .map((r) => r.numericScore)
      .filter((n) => typeof n === 'number' && Number.isFinite(n));
    if (valid.length === 0) return '-';
    return (valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(2);
  }, [subjectRows]);

  const handleSaveGrades = async () => {
    if (!activeStudent || saving) return;
    setSaving(true);
    try {
      const targetClassName = activeStudent.class_name || selectedClass || 'KELAS';

      for (const row of subjectRows) {
        if (row.score === '' || row.score === null || row.score === undefined)
          continue;
        const valInt = Math.min(100, Math.max(0, Math.round(toNum(row.score, 0))));

        const existing = reportGrades.find(
          (g) =>
            String(g.student_id) === String(activeStudent.id) &&
            String(g.subject_id) === String(row.id) &&
            String(g.academic_year) === raporMeta.academic_year &&
            String(g.semester) === raporMeta.semester
        );

        const payload = {
          academic_year: raporMeta.academic_year,
          semester: raporMeta.semester,
          class_name: targetClassName,
          student_id: String(activeStudent.id),
          subject_id: row.id || null,
          final_score: valInt,
          exam_ref_score: row.examRefScore,
          competency_desc: row.description,
          teacher_id: currentUser?.id ? String(currentUser.id) : null,
          updated_at: new Date().toISOString(),
        };

        if (existing?.id) {
          const { error } = await supabase
            .from('report_grades')
            .update(payload)
            .eq('id', existing.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('report_grades').insert([payload]);
          if (error) throw error;
        }
      }

      showToast(`Nilai rapor ${activeStudent.name} berhasil disimpan.`);
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan nilai rapor: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveHomeroomAndExcur = async () => {
    if (!activeStudent || saving) return;
    setSaving(true);
    try {
      const targetClassName = activeStudent.class_name || selectedClass || 'KELAS';
      const validExcur = excurDrafts
        .filter((item) => String(item.name || '').trim() !== '')
        .map((item) => ({
          name: String(item.name).trim(),
          predicate: String(item.predicate || 'Baik').trim(),
          description: String(item.description || '').trim(),
        }));

      const existing =
        homeroomRecords.find(
          (r) =>
            String(r.student_id) === String(activeStudent.id) &&
            String(r.academic_year) === raporMeta.academic_year &&
            String(r.semester) === raporMeta.semester
        ) ||
        homeroomRecords.find((r) => String(r.student_id) === String(activeStudent.id));

      const payload = {
        academic_year: raporMeta.academic_year,
        semester: raporMeta.semester,
        class_name: targetClassName,
        student_id: String(activeStudent.id),
        sick_days: toNum(homeroomDraft.sick_days, 0),
        permit_days: toNum(homeroomDraft.permit_days, 0),
        alpha_days: toNum(homeroomDraft.alpha_days, 0),
        extracurriculars: validExcur,
        homeroom_note: homeroomDraft.homeroom_note,
        promotion_status: homeroomDraft.promotion_status,
        updated_at: new Date().toISOString(),
      };

      if (existing?.id) {
        const { error } = await supabase
          .from('report_homeroom_records')
          .update(payload)
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('report_homeroom_records')
          .insert([payload]);
        if (error) throw error;
      }

      showToast(
        `Absensi, ekstrakurikuler, & catatan wali kelas ${activeStudent.name} disimpan.`
      );
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan data wali kelas: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateKokurikulerNotes = () => {
    setKokurikulerDrafts((prev) =>
      prev.map((item) => {
        const pred = String(item.predicate_code || '').toUpperCase();
        const label =
          pred === 'SAB' || pred === 'MAHIR' || pred === '3'
            ? 'sangat berkembang / mahir'
            : pred === 'BSH' || pred === 'CAKAP' || pred === '2'
            ? 'berkembang sesuai harapan / cakap'
            : 'mulai berkembang';
        return {
          ...item,
          process_note:
            item.process_note && item.process_note.trim()
              ? item.process_note
              : `Peserta didik menunjukkan capaian ${label} pada kegiatan ${
                  item.title || 'kokurikuler/projek'
                } serta mampu bekerja sama dan merefleksikan proses dengan baik.`,
        };
      })
    );
    showToast(
      'Draf catatan kokurikuler/projek berhasil di-generate. Silakan klik Simpan.'
    );
  };

  const handleSaveKokurikuler = async () => {
    if (!activeStudent || saving) return;
    setSaving(true);
    try {
      const targetClassName = activeStudent.class_name || selectedClass || 'KELAS';
      const oldRows = p5Records.filter(
        (p) =>
          String(p.student_id) === String(activeStudent.id) &&
          String(p.academic_year) === raporMeta.academic_year &&
          String(p.semester) === raporMeta.semester
      );

      for (const r of oldRows) {
        if (r.id) {
          const { error } = await supabase
            .from('report_p5_records')
            .delete()
            .eq('id', r.id);
          if (error) throw error;
        }
      }

      const validRows = kokurikulerDrafts.filter(
        (item) => String(item.title || '').trim() !== ''
      );

      if (validRows.length > 0) {
        const insertPayload = validRows.map((item) => ({
          academic_year: raporMeta.academic_year,
          semester: raporMeta.semester,
          class_name: targetClassName,
          student_id: String(activeStudent.id),
          project_theme: String(item.theme || item.title).trim(),
          project_title: String(item.title).trim(),
          dimensions: {
            overview: String(item.overview || '').trim(),
          },
          process_note: String(item.process_note || '').trim(),
          record_type: String(item.record_type || raporMeta.cocurricular_mode).trim(),
          predicate_code: String(item.predicate_code || 'BSH').trim(),
          updated_at: new Date().toISOString(),
        }));

        const { error } = await supabase
          .from('report_p5_records')
          .insert(insertPayload);
        if (error) throw error;
      }

      showToast(`Data kokurikuler/projek ${activeStudent.name} berhasil disimpan.`);
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan kokurikuler/projek: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudentProfile = async () => {
    if (!activeStudent || saving) return;
    setSaving(true);
    try {
      const existing = profiles.find(
        (p) => String(p.student_id) === String(activeStudent.id)
      );
      const parsedChildOrder =
        profileDraft.child_order !== '' && Number.isFinite(Number(profileDraft.child_order))
          ? parseInt(profileDraft.child_order, 10)
          : null;

      const payload = {
        student_id: String(activeStudent.id),
        nis: profileDraft.nis || null,
        nisn: profileDraft.nisn || null,
        gender: profileDraft.gender || null,
        birth_place: profileDraft.birth_place || null,
        birth_date: profileDraft.birth_date || null,
        religion: profileDraft.religion || null,
        family_status: profileDraft.family_status || null,
        child_order: parsedChildOrder,
        student_address: profileDraft.student_address || null,
        student_phone: profileDraft.student_phone || null,
        previous_school: profileDraft.previous_school || null,
        accepted_grade: profileDraft.accepted_grade || null,
        accepted_date: profileDraft.accepted_date || null,
        father_name: profileDraft.father_name || null,
        mother_name: profileDraft.mother_name || null,
        parent_address: profileDraft.parent_address || null,
        parent_phone: profileDraft.parent_phone || null,
        father_job: profileDraft.father_job || null,
        mother_job: profileDraft.mother_job || null,
        guardian_name: profileDraft.guardian_name || null,
        guardian_address: profileDraft.guardian_address || null,
        guardian_phone: profileDraft.guardian_phone || null,
        guardian_job: profileDraft.guardian_job || null,
        updated_at: new Date().toISOString(),
      };

      if (existing) {
        const { error } = await supabase
          .from('report_student_profiles')
          .update(payload)
          .eq('student_id', String(activeStudent.id));
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('report_student_profiles')
          .insert([payload]);
        if (error) throw error;
      }

      showToast(`Data pelengkap ${activeStudent.name} berhasil disimpan.`);
      await fetchAllReportData();
    } catch (err) {
      showToast(`Gagal menyimpan data pelengkap: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const isPredicateChecked = (rawPred, targetCodes = []) => {
    const val = String(rawPred || '').trim().toUpperCase();
    return targetCodes.some((code) => val === code.toUpperCase());
  };

  const buildStudentDocumentHtml = (student, indexInBatch = 0) => {
    const sRows = buildSubjectRowsForStudent(
      student,
      student.id === activeStudent?.id
    );
    const validScores = sRows
      .map((r) => r.numericScore)
      .filter((n) => typeof n === 'number' && Number.isFinite(n));
    const stuAvg =
      validScores.length > 0
        ? (validScores.reduce((a, b) => a + b, 0) / validScores.length).toFixed(2)
        : '-';

    const hrRec =
      homeroomRecords.find(
        (r) =>
          String(r.student_id) === String(student.id) &&
          String(r.academic_year) === raporMeta.academic_year &&
          String(r.semester) === raporMeta.semester
      ) || homeroomRecords.find((r) => String(r.student_id) === String(student.id));

    const sakit =
      student.id === activeStudent?.id
        ? toNum(homeroomDraft.sick_days, 0)
        : toNum(hrRec?.sick_days, 0);
    const izin =
      student.id === activeStudent?.id
        ? toNum(homeroomDraft.permit_days, 0)
        : toNum(hrRec?.permit_days, 0);
    const alpa =
      student.id === activeStudent?.id
        ? toNum(homeroomDraft.alpha_days, 0)
        : toNum(hrRec?.alpha_days, 0);
    const catatanWali =
      student.id === activeStudent?.id
        ? homeroomDraft.homeroom_note
        : pickVal(hrRec, ['homeroom_note'], '');
    const keputusanNaik =
      student.id === activeStudent?.id
        ? homeroomDraft.promotion_status
        : pickVal(hrRec, ['promotion_status'], 'Naik ke kelas berikutnya');

    const stuExcurList =
      student.id === activeStudent?.id
        ? excurDrafts.filter((x) => String(x.name || '').trim() !== '')
        : Array.isArray(hrRec?.extracurriculars)
        ? hrRec.extracurriculars
        : [];

    const stuKokurList =
      student.id === activeStudent?.id
        ? kokurikulerDrafts.filter((x) => String(x.title || '').trim() !== '')
        : p5Records.filter(
            (p) => String(p.student_id) === String(student.id)
          );

    const fase = getFaseLabel(student.class_name);
    const pageBreakPrefix = indexInBatch > 0 ? 'page-break-before: always;' : '';

    const signBlockHtml = showSignature
      ? `
        <div class="ttd-grid">
          <div class="ttd-col">
            <p>Mengetahui,<br/>Orang Tua / Wali</p>
            <div class="ttd-space"></div>
            <p><strong>______________________</strong></p>
          </div>
          <div class="ttd-col">
            <p><br/>Kepala Sekolah</p>
            ${
              raporMeta.principal_signature_url
                ? `<img src="${escapeHtml(raporMeta.principal_signature_url)}" class="sig-img" onerror="this.style.display='none'" />`
                : `<div class="ttd-space"></div>`
            }
            <p><strong><u>${escapeHtml(raporMeta.principal_name)}</u></strong><br/>NIP. ${escapeHtml(raporMeta.principal_nip)}</p>
          </div>
          <div class="ttd-col">
            <p>${escapeHtml(raporMeta.report_date)}<br/>Wali Kelas</p>
            <div class="ttd-space"></div>
            <p><strong><u>${escapeHtml(activeHomeroom.teacher_name)}</u></strong><br/>NIP. ${escapeHtml(activeHomeroom.teacher_nip)}</p>
          </div>
        </div>
      `
      : `
        <div class="ttd-grid">
          <div class="ttd-col">
            <p>Mengetahui,<br/>Orang Tua / Wali</p>
            <div class="ttd-space"></div>
            <p>(______________________)</p>
          </div>
          <div class="ttd-col">
            <p><br/>Kepala Sekolah</p>
            <div class="ttd-space"></div>
            <p>(______________________)</p>
          </div>
          <div class="ttd-col">
            <p>${escapeHtml(raporMeta.report_date)}<br/>Wali Kelas</p>
            <div class="ttd-space"></div>
            <p>(______________________)</p>
          </div>
        </div>
      `;

    if (docType === 'pelengkap') {
      return `
        <div style="${pageBreakPrefix}">
          <div class="cover-page">
            <div class="logo-placeholder">LOGO PEMDA</div>
            <div class="cover-title">SEKOLAH MENENGAH ATAS<br/>(SMA)</div>
            ${
              raporMeta.school_logo_url
                ? `<img src="${escapeHtml(raporMeta.school_logo_url)}" class="logo-img" onerror="this.style.display='none'" />`
                : `<div class="logo-placeholder">LOGO SEKOLAH</div>`
            }
            <div class="cover-student-box">
              <div class="small-label">Nama Peserta Didik</div>
              <div class="bold-value">${escapeHtml(student.name)}</div>
            </div>
            <div class="cover-student-box">
              <div class="small-label">NISN / NIS</div>
              <div class="bold-value">${escapeHtml(student.nisn)} / ${escapeHtml(student.nis)}</div>
            </div>
            <div class="cover-footer">
              KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH<br/>REPUBLIK INDONESIA
            </div>
          </div>

          <div class="page-break"></div>

          <div class="section-center">
            <h3>SEKOLAH MENENGAH ATAS (SMA)</h3>
          </div>
          <table class="info-table">
            <tr><td style="width:210px;">Nama Sekolah</td><td>: <strong>${escapeHtml(raporMeta.school_name)}</strong></td></tr>
            <tr><td>NPSN</td><td>: ${escapeHtml(raporMeta.npsn)}</td></tr>
            <tr><td>Alamat Sekolah</td><td>: ${escapeHtml(raporMeta.school_address)}</td></tr>
            <tr><td>Kota / Kabupaten</td><td>: ${escapeHtml(raporMeta.city_name)}</td></tr>
            <tr><td>Provinsi</td><td>: ${escapeHtml(raporMeta.province_name)}</td></tr>
          </table>

          <div class="page-break"></div>

          <div class="section-center">
            <h3>IDENTITAS PESERTA DIDIK</h3>
          </div>
          <table class="info-table">
            <tr><td style="width:30px;">1.</td><td style="width:220px;">Nama Lengkap Peserta Didik</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
            <tr><td>2.</td><td>Nomor Induk / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
            <tr><td>3.</td><td>Tempat, Tanggal Lahir</td><td>: ${escapeHtml(student.ttl)}</td></tr>
            <tr><td>4.</td><td>Jenis Kelamin</td><td>: ${escapeHtml(student.gender)}</td></tr>
            <tr><td>5.</td><td>Agama</td><td>: ${escapeHtml(student.religion)}</td></tr>
            <tr><td>6.</td><td>Status dalam Keluarga</td><td>: ${escapeHtml(student.family_status)}</td></tr>
            <tr><td>7.</td><td>Anak ke</td><td>: ${escapeHtml(student.child_order)}</td></tr>
            <tr><td>8.</td><td>Alamat Peserta Didik</td><td>: ${escapeHtml(student.student_address)}</td></tr>
            <tr><td>9.</td><td>Nomor Telepon Siswa</td><td>: ${escapeHtml(student.student_phone)}</td></tr>
            <tr><td>10.</td><td>Sekolah Asal</td><td>: ${escapeHtml(student.previous_school)}</td></tr>
            <tr><td>11.</td><td>Diterima di sekolah ini<br/>- Di kelas<br/>- Pada tanggal</td><td>:<br/>: ${escapeHtml(student.accepted_grade)}<br/>: ${escapeHtml(student.accepted_date)}</td></tr>
            <tr><td>12.</td><td>Nama Orang Tua<br/>- Ayah (Pekerjaan)<br/>- Ibu (Pekerjaan)</td><td>:<br/>: ${escapeHtml(student.father_name)} (${escapeHtml(student.father_job)})<br/>: ${escapeHtml(student.mother_name)} (${escapeHtml(student.mother_job)})</td></tr>
            <tr><td>13.</td><td>Alamat &amp; Telepon Ortu</td><td>: ${escapeHtml(student.parent_address)} • ${escapeHtml(student.parent_phone)}</td></tr>
            <tr><td>14.</td><td>Nama Wali Peserta Didik</td><td>: ${escapeHtml(student.guardian_name)} (${escapeHtml(student.guardian_job)})</td></tr>
            <tr><td>15.</td><td>Alamat &amp; Telepon Wali</td><td>: ${escapeHtml(student.guardian_address)} • ${escapeHtml(student.guardian_phone)}</td></tr>
          </table>

          <div class="ttd-grid" style="justify-content:flex-end;">
            <div class="ttd-col">
              <p>${escapeHtml(raporMeta.report_date)}<br/>Kepala Sekolah</p>
              <div class="ttd-space"></div>
              <p><strong><u>${escapeHtml(raporMeta.principal_name)}</u></strong><br/>NIP. ${escapeHtml(raporMeta.principal_nip)}</p>
            </div>
          </div>

          <div class="section-title" style="margin-top:16px;">KETERANGAN PINDAH SEKOLAH (KELUAR)</div>
          <table>
            <thead>
              <tr>
                <th style="width:110px;">Tanggal</th>
                <th style="width:120px;">Kelas yang Ditinggalkan</th>
                <th>Sebab-sebab Keluar atau Atas Permintaan (Tertulis)</th>
                <th style="width:200px;">Tanda Tangan Kepala Sekolah, Stempel Sekolah, dan Tanda Tangan Orang Tua/Wali</th>
              </tr>
            </thead>
            <tbody>
              <tr><td style="height:48px;"></td><td></td><td></td><td></td></tr>
            </tbody>
          </table>

          <div class="section-title">KETERANGAN PINDAH SEKOLAH (MASUK)</div>
          <table>
            <thead>
              <tr>
                <th style="width:36px;">No.</th>
                <th>Nama Siswa</th>
                <th style="width:110px;">Nomor Induk</th>
                <th>Nama Sekolah</th>
                <th style="width:110px;">Masuk Tanggal</th>
                <th style="width:95px;">Tahun Pelajaran</th>
                <th style="width:85px;">Diterima di Kelas</th>
                <th style="width:140px;">Tanda Tangan Kepala Sekolah</th>
              </tr>
            </thead>
            <tbody>
              <tr><td style="text-align:center;">1</td><td>${escapeHtml(student.name)}</td><td>${escapeHtml(student.nis)}</td><td>${escapeHtml(raporMeta.school_name)}</td><td>${escapeHtml(student.accepted_date)}</td><td>${escapeHtml(raporMeta.academic_year)}</td><td style="text-align:center;">${escapeHtml(student.accepted_grade)}</td><td></td></tr>
            </tbody>
          </table>
        </div>
      `;
    }

    if (docType === 'projek') {
      const projDescHtml =
        stuKokurList.length > 0
          ? stuKokurList
              .map((p, idx) => {
                const dimObj =
                  p.dimensions && typeof p.dimensions === 'object' ? p.dimensions : {};
                const title = pickVal(p, ['project_title', 'title'], '-');
                const theme = pickVal(p, ['project_theme', 'theme'], '');
                const overview =
                  pickVal(p, ['overview'], '') ||
                  pickVal(dimObj, ['overview', 'ringkasan'], '') ||
                  pickVal(p, ['process_note', 'notes'], '-');
                return `
                  <div class="proj-block">
                    <div class="proj-heading">Projek ${idx + 1} | ${escapeHtml(title)}${
                      theme ? ` (${escapeHtml(theme)})` : ''
                    }</div>
                    <p>${escapeHtml(overview)}</p>
                  </div>
                `;
              })
              .join('')
          : `<p class="muted">Belum ada data kokurikuler / projek tercatat untuk peserta didik ini.</p>`;

      const projMatrixHtml =
        stuKokurList.length > 0
          ? stuKokurList
              .map((p, idx) => {
                const pred = pickVal(p, ['predicate_code', 'predicate'], '');
                const cMB = isPredicateChecked(pred, ['MB', '1', 'MULAI BERKEMBANG']) ? '✓' : '';
                const cSB = isPredicateChecked(pred, ['SB', '2', 'SEDANG BERKEMBANG', 'CAKAP']) ? '✓' : '';
                const cBSH = isPredicateChecked(pred, ['BSH', '3', 'BERKEMBANG SESUAI HARAPAN', 'MAHIR']) ? '✓' : '';
                const cSAB = isPredicateChecked(pred, ['SAB', '4', 'SANGAT BERKEMBANG']) ? '✓' : '';
                return `
                  <tr>
                    <td style="text-align:center;">${idx + 1}</td>
                    <td><strong>${escapeHtml(pickVal(p, ['project_title', 'title'], '-'))}</strong></td>
                    <td style="text-align:center; font-weight:bold;">${cMB}</td>
                    <td style="text-align:center; font-weight:bold;">${cSB}</td>
                    <td style="text-align:center; font-weight:bold;">${cBSH}</td>
                    <td style="text-align:center; font-weight:bold;">${cSAB}</td>
                  </tr>
                  <tr>
                    <td colspan="6" style="background:#f8fafc; font-size:11px;">
                      <strong>Catatan Proses:</strong> ${escapeHtml(pickVal(p, ['process_note', 'notes'], '-'))}
                    </td>
                  </tr>
                `;
              })
              .join('')
          : `<tr><td colspan="6" style="text-align:center;">Belum ada capaian kokurikuler / projek.</td></tr>`;

      return `
        <div style="${pageBreakPrefix}">
          <div class="stu-header">
            <table class="meta-table">
              <tr><td>Nama</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
              <tr><td>NIS / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
              <tr><td>Nama Sekolah</td><td>: ${escapeHtml(raporMeta.school_name)}</td></tr>
              <tr><td>Alamat</td><td>: ${escapeHtml(raporMeta.school_address)}</td></tr>
            </table>
            <table class="meta-table">
              <tr><td>Kelas</td><td>: <strong>${escapeHtml(student.class_name || '-')}</strong></td></tr>
              <tr><td>Fase</td><td>: ${escapeHtml(fase)}</td></tr>
              <tr><td>Tahun Pelajaran</td><td>: ${escapeHtml(raporMeta.academic_year)}</td></tr>
            </table>
          </div>

          <div class="doc-title">RAPOR PROJEK / KOKURIKULER</div>
          ${projDescHtml}

          <div class="page-break"></div>

          <div class="stu-header">
            <table class="meta-table">
              <tr><td>Nama</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
              <tr><td>NIS / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
              <tr><td>Nama Sekolah</td><td>: ${escapeHtml(raporMeta.school_name)}</td></tr>
              <tr><td>Alamat</td><td>: ${escapeHtml(raporMeta.school_address)}</td></tr>
            </table>
            <table class="meta-table">
              <tr><td>Kelas</td><td>: <strong>${escapeHtml(student.class_name || '-')}</strong></td></tr>
              <tr><td>Fase</td><td>: ${escapeHtml(fase)}</td></tr>
              <tr><td>Tahun Pelajaran</td><td>: ${escapeHtml(raporMeta.academic_year)}</td></tr>
            </table>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width:36px;">No</th>
                <th>Kegiatan Kokurikuler / Projek</th>
                <th style="width:88px;">Mulai Berkembang</th>
                <th style="width:88px;">Sedang Berkembang</th>
                <th style="width:96px;">Berkembang Sesuai Harapan</th>
                <th style="width:88px;">Sangat Berkembang</th>
              </tr>
            </thead>
            <tbody>${projMatrixHtml}</tbody>
          </table>

          ${signBlockHtml}
        </div>
      `;
    }

    // Dokumen Utama: Nilai Rapor 2 Halaman
    const groupedMap = new Map();
    sRows.forEach((r) => {
      const grp = r.groupName || 'Kelompok Umum';
      if (!groupedMap.has(grp)) groupedMap.set(grp, []);
      groupedMap.get(grp).push(r);
    });

    let mapelTableBodyHtml = '';
    groupedMap.forEach((items, grpName) => {
      mapelTableBodyHtml += `
        <tr class="group-row">
          <td colspan="4"><strong>${escapeHtml(grpName)}</strong></td>
        </tr>
      `;
      items.forEach((r) => {
        mapelTableBodyHtml += `
          <tr>
            <td style="text-align:center;">${r.no}</td>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            <td style="text-align:center; font-weight:bold;">${r.numericScore !== null ? r.numericScore : '-'}</td>
            <td style="font-size:11px; line-height:1.45;">${escapeHtml(r.description)}</td>
          </tr>
        `;
      });
    });

    mapelTableBodyHtml += `
      <tr class="avg-row">
        <td colspan="2" style="text-align:right;"><strong>Rata-Rata Nilai</strong></td>
        <td style="text-align:center;"><strong>${escapeHtml(stuAvg)}</strong></td>
        <td style="font-size:11px;">KKTP Acuan: ${escapeHtml(raporMeta.kktp_default)}</td>
      </tr>
    `;

    const kokurBoxHtml =
      stuKokurList.length > 0
        ? stuKokurList
            .map((p) => {
              const title = pickVal(p, ['project_title', 'title'], '-');
              const note = pickVal(p, ['process_note', 'notes'], '') || pickVal(p, ['predicate_code', 'predicate'], '-');
              return `<div style="margin-bottom:4px;"><strong>${escapeHtml(title)}:</strong> ${escapeHtml(note)}</div>`;
            })
            .join('')
        : `<div class="muted" style="min-height:36px;">-</div>`;

    const excurRowsHtml =
      stuExcurList.length > 0
        ? stuExcurList
            .map(
              (ex, idx) => `
              <tr>
                <td style="text-align:center; width:36px;">${idx + 1}</td>
                <td style="width:180px;"><strong>${escapeHtml(
                  pickVal(ex, ['name', 'ekskul', 'title'], '-')
                )}</strong></td>
                <td>${escapeHtml(
                  pickVal(ex, ['description', 'deskripsi', 'keterangan', 'predicate'], '-')
                )}</td>
              </tr>
            `
            )
            .join('')
        : `
          <tr>
            <td style="text-align:center; width:36px;">1</td>
            <td style="width:180px;">-</td>
            <td>-</td>
          </tr>
        `;

    return `
      <div style="${pageBreakPrefix}">
        <!-- HALAMAN 1 RAPOR -->
        <div class="stu-header">
          <table class="meta-table">
            <tr><td style="width:90px;">Nama Murid</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
            <tr><td>NIS / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
            <tr><td>Sekolah</td><td>: ${escapeHtml(raporMeta.school_name)}</td></tr>
            <tr><td>Alamat</td><td>: ${escapeHtml(raporMeta.school_address)}</td></tr>
          </table>
          <table class="meta-table">
            <tr><td style="width:95px;">Kelas</td><td>: <strong>${escapeHtml(student.class_name || '-')}</strong></td></tr>
            <tr><td>Fase</td><td>: ${escapeHtml(fase)}</td></tr>
            <tr><td>Semester</td><td>: ${escapeHtml(raporMeta.semester)}</td></tr>
            <tr><td>Tahun Ajaran</td><td>: ${escapeHtml(raporMeta.academic_year)}</td></tr>
          </table>
        </div>

        <div class="doc-title">LAPORAN HASIL BELAJAR</div>

        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th style="width:165px;">Mata Pelajaran</th>
              <th style="width:72px;">Nilai Akhir</th>
              <th>Capaian Kompetensi</th>
            </tr>
          </thead>
          <tbody>${mapelTableBodyHtml}</tbody>
        </table>

        <div class="section-title">Kokurikuler</div>
        <div class="box-panel">${kokurBoxHtml}</div>

        <div class="page-footer-line">
          <span>${escapeHtml(student.name)} (${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)})</span>
          <span>Halaman 1</span>
        </div>

        <div class="page-break"></div>

        <!-- HALAMAN 2 RAPOR -->
        <div class="stu-header">
          <table class="meta-table">
            <tr><td style="width:90px;">Nama Murid</td><td>: <strong>${escapeHtml(student.name)}</strong></td></tr>
            <tr><td>NIS / NISN</td><td>: ${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)}</td></tr>
            <tr><td>Sekolah</td><td>: ${escapeHtml(raporMeta.school_name)}</td></tr>
            <tr><td>Alamat</td><td>: ${escapeHtml(raporMeta.school_address)}</td></tr>
          </table>
          <table class="meta-table">
            <tr><td style="width:95px;">Kelas</td><td>: <strong>${escapeHtml(student.class_name || '-')}</strong></td></tr>
            <tr><td>Fase</td><td>: ${escapeHtml(fase)}</td></tr>
            <tr><td>Semester</td><td>: ${escapeHtml(raporMeta.semester)}</td></tr>
            <tr><td>Tahun Ajaran</td><td>: ${escapeHtml(raporMeta.academic_year)}</td></tr>
          </table>
        </div>

        <div class="section-title">Ekstrakurikuler</div>
        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th style="width:180px;">Ekstrakurikuler</th>
              <th>Keterangan</th>
            </tr>
          </thead>
          <tbody>${excurRowsHtml}</tbody>
        </table>

        <div class="two-col-grid">
          <div class="col-half">
            <div class="section-title">Ketidakhadiran</div>
            <table>
              <tr><td>Sakit</td><td style="text-align:center; width:80px;">${sakit} hari</td></tr>
              <tr><td>Izin</td><td style="text-align:center;">${izin} hari</td></tr>
              <tr><td>Tanpa Keterangan</td><td style="text-align:center;">${alpa} hari</td></tr>
            </table>
          </div>
          <div class="col-half">
            <div class="section-title">Catatan Wali Kelas</div>
            <div class="box-panel" style="min-height:86px;">${escapeHtml(catatanWali || '-')}</div>
          </div>
        </div>

        <div class="section-title">Keterangan Kenaikan Kelas</div>
        <div class="box-panel"><strong>${escapeHtml(keputusanNaik || '-')}</strong></div>

        <div class="section-title">Tanggapan Orang Tua / Wali Murid</div>
        <div class="box-panel" style="min-height:54px;"></div>

        ${signBlockHtml}

        <div class="page-footer-line">
          <span>${escapeHtml(student.name)} (${escapeHtml(student.nis)} / ${escapeHtml(student.nisn)})</span>
          <span>Halaman 2</span>
        </div>
      </div>
    `;
  };

  const openPrintWindowWithStudents = (studentsToPrint, windowTitle) => {
    const printWin = window.open('', '_blank', 'width=980,height=780');
    if (!printWin) {
      showToast(
        'Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.',
        'error'
      );
      return;
    }

    const bodyContent = studentsToPrint
      .map((stu, idx) => buildStudentDocumentHtml(stu, idx))
      .join('');

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${escapeHtml(windowTitle)}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            color: #0f172a;
            padding: 16px;
            font-size: 11.5px;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .stu-header {
            display: flex;
            justify-content: space-between;
            gap: 20px;
            border-bottom: 1.5px solid #334155;
            padding-bottom: 8px;
            margin-bottom: 10px;
          }
          .meta-table td { padding: 1.5px 4px; vertical-align: top; font-size: 11px; }
          .doc-title {
            text-align: center;
            font-weight: bold;
            font-size: 13px;
            text-transform: uppercase;
            margin: 8px 0 10px;
            letter-spacing: 0.4px;
          }
          .section-center { text-align: center; margin: 10px 0 8px; }
          .section-center h3 { margin: 0; font-size: 13px; text-transform: uppercase; }
          .section-title { font-weight: bold; font-size: 11.5px; margin: 10px 0 5px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
          th, td { border: 1px solid #334155; padding: 5px 7px; vertical-align: top; }
          th { background: #f1f5f9; font-size: 11px; text-align: center; }
          .group-row td { background: #e2e8f0; font-size: 11px; }
          .avg-row td { background: #f8fafc; }
          .box-panel {
            border: 1px solid #334155;
            padding: 7px 9px;
            margin-bottom: 8px;
            font-size: 11px;
            line-height: 1.45;
          }
          .two-col-grid { display: flex; gap: 12px; align-items: flex-start; }
          .col-half { flex: 1; }
          .ttd-grid {
            display: flex;
            justify-content: space-between;
            text-align: center;
            margin-top: 16px;
            page-break-inside: avoid;
          }
          .ttd-col { width: 31%; font-size: 11px; }
          .ttd-space { height: 52px; }
          .sig-img { max-height: 50px; object-fit: contain; margin: 2px auto; display: block; }
          .page-footer-line {
            display: flex;
            justify-content: space-between;
            font-size: 10px;
            color: #475569;
            border-top: 1px solid #cbd5e1;
            padding-top: 4px;
            margin-top: 8px;
          }
          .page-break { page-break-after: always; }
          .cover-page { text-align: center; padding: 24px 16px; }
          .logo-img { width: 76px; height: 76px; object-fit: contain; margin: 10px auto; display: block; }
          .logo-placeholder {
            width: 84px; height: 84px; border: 1px dashed #64748b;
            display: inline-flex; align-items: center; justify-content: center;
            font-size: 10px; font-weight: bold; margin: 10px auto;
          }
          .cover-title { font-size: 15px; font-weight: bold; margin: 12px 0; }
          .cover-student-box {
            border: 1.5px solid #0f172a;
            max-width: 340px;
            margin: 14px auto;
            padding: 8px 12px;
          }
          .small-label { font-size: 10px; color: #475569; }
          .bold-value { font-size: 13px; font-weight: bold; margin-top: 2px; }
          .cover-footer { margin-top: 36px; font-weight: bold; font-size: 12px; }
          .proj-block { border: 1px solid #cbd5e1; padding: 8px 10px; margin-bottom: 8px; border-radius: 4px; }
          .proj-heading { font-weight: bold; margin-bottom: 4px; font-size: 11.5px; }
          .muted { color: #64748b; }
          .info-table td { border: none; padding: 3px 6px; }
          @media print {
            body { padding: 0; }
            @page { size: A4; margin: 12mm; }
          }
        </style>
      </head>
      <body>
        ${bodyContent}
        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 250);
          };
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
  };

  const handlePrintERapor = () => {
    if (printMode === 'class_all') {
      if (filteredStudents.length === 0) {
        showToast('Tidak ada peserta didik pada kelas terpilih.', 'error');
        return;
      }
      openPrintWindowWithStudents(
        filteredStudents,
        `e-Rapor Kelas ${selectedClass || 'Semua'} (${docType})`
      );
      return;
    }

    if (!activeStudent) {
      showToast(
        'Pilih peserta didik terlebih dahulu untuk mencetak e-Rapor.',
        'error'
      );
      return;
    }
    openPrintWindowWithStudents(
      [activeStudent],
      `e-Rapor - ${activeStudent.name} (${docType})`
    );
  };

  const handleGenerateSingleStudentPdf = (student) => {
    openPrintWindowWithStudents(
      [student],
      `Rapor_${student.name}_${docType}`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Kontrol Utama */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-800 text-base sm:text-lg">
                e-Rapor Dinas (Terintegrasi Database Rapor & Ujian)
              </h2>
              <p className="text-xs text-slate-500">
                Tahun Ajaran {raporMeta.academic_year} • Semester {raporMeta.semester} • Rata-rata Siswa: <strong>{averageScore}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              aria-label="Jenis Dokumen Cetak"
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              <option value="rapor">Dokumen: Nilai Rapor (2 Hal.)</option>
              <option value="pelengkap">Dokumen: Pelengkap Rapor</option>
              <option value="projek">Dokumen: Kokurikuler / Projek</option>
            </select>

            <select
              value={printMode}
              onChange={(e) => setPrintMode(e.target.value)}
              aria-label="Mode Cetak"
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              <option value="student">Cetak Siswa Terpilih</option>
              <option value="class_all">Cetak Seluruh Kelas (1 PDF)</option>
              <option value="individual_per_student">Generate Per Siswa</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={showSignature}
                onChange={(e) => setShowSignature(e.target.checked)}
              />
              <span>Tampilkan TTD</span>
            </label>

            <button
              type="button"
              onClick={fetchAllReportData}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>

            <button
              type="button"
              onClick={handlePrintERapor}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
            >
              <Printer className="w-4 h-4" />
              <span>
                {printMode === 'class_all'
                  ? `Cetak Kelas (${filteredStudents.length})`
                  : 'Cetak / Simpan PDF'}
              </span>
            </button>
          </div>
        </div>

        {/* Filter Kelas, Siswa, dan Pencarian */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              1. Pilih Kelas / Rombel
            </label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold text-slate-800"
            >
              <option value="ALL">Semua Kelas</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  Kelas {cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              2. Pilih Peserta Didik
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold text-slate-800"
            >
              {filteredStudents.map((stu) => (
                <option key={stu.id} value={stu.id}>
                  {stu.name} ({stu.nis})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              3. Cari Nama / NIS / NISN
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ketik nama, NIS, atau NISN..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* Sub-navigasi mode */}
        <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveSubTab('preview')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubTab === 'preview'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Pratinjau Lembar e-Rapor</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('input_nilai')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubTab === 'input_nilai'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Input & Koreksi Nilai Mapel</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('wali_kelas')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubTab === 'wali_kelas'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Absensi, Ekskul & Wali Kelas</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('kokurikuler_data')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubTab === 'kokurikuler_data'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Kokurikuler/Projek & Data Pelengkap</span>
          </button>
        </div>
      </div>

      {/* Mode Generate PDF Per Siswa */}
      {printMode === 'individual_per_student' && (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Generate Dokumen Per Siswa ({filteredStudents.length} Siswa)
              </h3>
              <p className="text-xs text-slate-500">
                Klik tombol cetak pada baris siswa untuk membuka PDF khusus siswa tersebut sesuai jenis dokumen terpilih.
              </p>
            </div>
            <FileText className="w-5 h-5 text-indigo-600" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 w-12 text-center">No</th>
                  <th className="px-3 py-2">Nama Peserta Didik</th>
                  <th className="px-3 py-2">NIS / NISN</th>
                  <th className="px-3 py-2">Kelas</th>
                  <th className="px-3 py-2 text-right">Aksi Cetak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((stu, idx) => (
                  <tr key={stu.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-center font-bold">{idx + 1}</td>
                    <td className="px-3 py-2 font-bold text-slate-800">{stu.name}</td>
                    <td className="px-3 py-2">
                      {stu.nis} / {stu.nisn}
                    </td>
                    <td className="px-3 py-2">{stu.class_name || '-'}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleGenerateSingleStudentPdf(stu)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak PDF Siswa</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!activeStudent ? (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center text-sm text-slate-400">
          Tidak ada data peserta didik pada filter yang dipilih.
        </div>
      ) : activeSubTab === 'input_nilai' ? (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Input Nilai Rapor — {activeStudent.name} ({activeStudent.class_name})
              </h3>
              <p className="text-xs text-slate-500">
                Disimpan ke <code>report_grades</code> (TA {raporMeta.academic_year}, Semester {raporMeta.semester}, <code>final_score</code> integer).
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveGrades}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Nilai Rapor'}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border border-slate-200 rounded-xl overflow-hidden">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 w-12 text-center">No</th>
                  <th className="px-4 py-2.5">Mata Pelajaran</th>
                  <th className="px-4 py-2.5 w-20 text-center">KKTP</th>
                  <th className="px-4 py-2.5 w-32 text-center">Nilai (0-100)</th>
                  <th className="px-4 py-2.5">Capaian Kompetensi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectRows.map((row) => (
                  <tr key={row.draftKey} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-center font-bold text-slate-500">{row.no}</td>
                    <td className="px-4 py-2.5 font-bold text-slate-800">{row.name}</td>
                    <td className="px-4 py-2.5 text-center font-semibold text-slate-600">{row.kktp}</td>
                    <td className="px-4 py-2.5 text-center">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={row.score}
                        onChange={(e) =>
                          setGradeDrafts((prev) => ({
                            ...prev,
                            [row.draftKey]: e.target.value,
                          }))
                        }
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-center font-bold text-indigo-700"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{row.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeSubTab === 'wali_kelas' ? (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Ketidakhadiran, Ekstrakurikuler & Catatan Wali Kelas — {activeStudent.name}
              </h3>
              <p className="text-xs text-slate-500">
                Disimpan ke <code>report_homeroom_records</code> termasuk kolom <code>extracurriculars</code> (jsonb) & <code>promotion_status</code>.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveHomeroomAndExcur}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Data Wali Kelas'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Sakit (Hari)</label>
              <input
                type="number"
                min="0"
                value={homeroomDraft.sick_days}
                onChange={(e) => setHomeroomDraft((d) => ({ ...d, sick_days: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Izin (Hari)</label>
              <input
                type="number"
                min="0"
                value={homeroomDraft.permit_days}
                onChange={(e) => setHomeroomDraft((d) => ({ ...d, permit_days: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanpa Keterangan / Alpa (Hari)
              </label>
              <input
                type="number"
                min="0"
                value={homeroomDraft.alpha_days}
                onChange={(e) => setHomeroomDraft((d) => ({ ...d, alpha_days: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
          </div>

          {/* Input Ekstrakurikuler -> jsonb extracurriculars */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                Ekstrakurikuler & Keterangan Capaian
              </label>
              <button
                type="button"
                onClick={() =>
                  setExcurDrafts((prev) => [
                    ...prev,
                    { id: `new_${Date.now()}`, name: '', predicate: 'Baik', description: '' },
                  ])
                }
                className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Ekskul</span>
              </button>
            </div>

            {excurDrafts.map((ex, i) => (
              <div
                key={ex.id || i}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start bg-slate-50 p-3 rounded-xl border border-slate-200"
              >
                <input
                  type="text"
                  value={ex.name}
                  onChange={(e) =>
                    setExcurDrafts((prev) =>
                      prev.map((row, idx) => (idx === i ? { ...row, name: e.target.value } : row))
                    )
                  }
                  placeholder="Nama Ekskul (mis. Pramuka)"
                  className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                />
                <select
                  value={ex.predicate}
                  onChange={(e) =>
                    setExcurDrafts((prev) =>
                      prev.map((row, idx) => (idx === i ? { ...row, predicate: e.target.value } : row))
                    )
                  }
                  className="md:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                >
                  <option value="Sangat Baik">Sangat Baik</option>
                  <option value="Baik">Baik</option>
                  <option value="Cukup">Cukup</option>
                  <option value="Kurang">Kurang</option>
                </select>
                <input
                  type="text"
                  value={ex.description}
                  onChange={(e) =>
                    setExcurDrafts((prev) =>
                      prev.map((row, idx) =>
                        idx === i ? { ...row, description: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Deskripsi / keterangan ketercapaian..."
                  className="md:col-span-6 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <button
                  type="button"
                  onClick={() => setExcurDrafts((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label="Hapus Ekskul"
                  className="md:col-span-1 p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Keterangan Kenaikan Kelas / Kelulusan
              </label>
              <input
                type="text"
                value={homeroomDraft.promotion_status}
                onChange={(e) =>
                  setHomeroomDraft((d) => ({ ...d, promotion_status: e.target.value }))
                }
                placeholder="Contoh: Naik ke kelas XI"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Catatan Wali Kelas
              </label>
              <textarea
                rows={2}
                value={homeroomDraft.homeroom_note}
                onChange={(e) =>
                  setHomeroomDraft((d) => ({ ...d, homeroom_note: e.target.value }))
                }
                placeholder="Tuliskan motivasi atau catatan perkembangan peserta didik..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
        </div>
      ) : activeSubTab === 'kokurikuler_data' ? (
        <div className="space-y-5">
          {/* Input Kokurikuler / Projek -> report_p5_records */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                  Kokurikuler / Projek — {activeStudent.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Disimpan ke <code>report_p5_records</code> (<code>project_theme</code>, <code>project_title</code>, <code>predicate_code</code>, <code>process_note</code>, <code>dimensions</code>).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleGenerateKokurikulerNotes}
                  className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Generate Catatan</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setKokurikulerDrafts((prev) => [
                      ...prev,
                      {
                        id: `kokur_${Date.now()}`,
                        theme: '',
                        title: '',
                        overview: '',
                        predicate_code: 'BSH',
                        record_type: raporMeta.cocurricular_mode,
                        process_note: '',
                      },
                    ])
                  }
                  className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Kegiatan</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveKokurikuler}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Kokurikuler'}</span>
                </button>
              </div>
            </div>

            {kokurikulerDrafts.map((item, idx) => (
              <div key={item.id || idx} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) =>
                      setKokurikulerDrafts((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r))
                      )
                    }
                    placeholder="Judul Kokurikuler / Projek"
                    className="md:col-span-4 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={item.theme}
                    onChange={(e) =>
                      setKokurikulerDrafts((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, theme: e.target.value } : r))
                      )
                    }
                    placeholder="Tema / Dimensi"
                    className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <select
                    value={item.predicate_code}
                    onChange={(e) =>
                      setKokurikulerDrafts((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, predicate_code: e.target.value } : r
                        )
                      )
                    }
                    className="md:col-span-4 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                  >
                    <option value="MB">MB (Mulai Berkembang)</option>
                    <option value="SB">SB (Sedang Berkembang)</option>
                    <option value="BSH">BSH (Berkembang Sesuai Harapan)</option>
                    <option value="SAB">SAB (Sangat Berkembang)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setKokurikulerDrafts((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Hapus Kegiatan"
                    className="md:col-span-1 p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  value={item.overview}
                  onChange={(e) =>
                    setKokurikulerDrafts((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, overview: e.target.value } : r))
                    )
                  }
                  placeholder="Ringkasan kegiatan / projek (ditampilkan pada halaman 1 Rapor Projek)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <textarea
                  rows={2}
                  value={item.process_note}
                  onChange={(e) =>
                    setKokurikulerDrafts((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, process_note: e.target.value } : r))
                    )
                  }
                  placeholder="Catatan proses / capaian kokurikuler..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
            ))}
          </div>

          {/* Input Data Pelengkap Siswa -> report_student_profiles */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                  Data Pelengkap Peserta Didik — {activeStudent.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Disimpan ke <code>report_student_profiles</code> untuk dokumen Pelengkap Rapor.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveStudentProfile}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Data Pelengkap'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">NIS</label>
                <input
                  type="text"
                  value={profileDraft.nis}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, nis: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">NISN</label>
                <input
                  type="text"
                  value={profileDraft.nisn}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, nisn: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Jenis Kelamin</label>
                <input
                  type="text"
                  value={profileDraft.gender}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, gender: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tempat Lahir</label>
                <input
                  type="text"
                  value={profileDraft.birth_place}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, birth_place: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tanggal Lahir (YYYY-MM-DD)</label>
                <input
                  type="date"
                  value={profileDraft.birth_date}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, birth_date: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Agama</label>
                <input
                  type="text"
                  value={profileDraft.religion}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, religion: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Status dalam Keluarga</label>
                <input
                  type="text"
                  value={profileDraft.family_status}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, family_status: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Anak ke</label>
                <input
                  type="number"
                  min="1"
                  value={profileDraft.child_order}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, child_order: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Sekolah Asal</label>
                <input
                  type="text"
                  value={profileDraft.previous_school}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, previous_school: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Diterima di Kelas</label>
                <input
                  type="text"
                  value={profileDraft.accepted_grade}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, accepted_grade: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tanggal Diterima</label>
                <input
                  type="date"
                  value={profileDraft.accepted_date}
                  onChange={(e) =>
                    setProfileDraft((p) => ({ ...p, accepted_date: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Alamat &amp; Telepon Siswa</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={profileDraft.student_address}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, student_address: e.target.value }))
                    }
                    placeholder="Alamat"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    value={profileDraft.student_phone}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, student_phone: e.target.value }))
                    }
                    placeholder="No. HP"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Ayah &amp; Pekerjaan</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={profileDraft.father_name}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, father_name: e.target.value }))
                    }
                    placeholder="Nama Ayah"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    value={profileDraft.father_job}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, father_job: e.target.value }))
                    }
                    placeholder="Pekerjaan"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Ibu &amp; Pekerjaan</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={profileDraft.mother_name}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, mother_name: e.target.value }))
                    }
                    placeholder="Nama Ibu"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    value={profileDraft.mother_job}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, mother_job: e.target.value }))
                    }
                    placeholder="Pekerjaan"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Alamat &amp; Telepon Ortu</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={profileDraft.parent_address}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, parent_address: e.target.value }))
                    }
                    placeholder="Alamat Ortu"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    value={profileDraft.parent_phone}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, parent_phone: e.target.value }))
                    }
                    placeholder="Telp Ortu"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Wali &amp; Pekerjaan</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={profileDraft.guardian_name}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, guardian_name: e.target.value }))
                    }
                    placeholder="Nama Wali"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    value={profileDraft.guardian_job}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, guardian_job: e.target.value }))
                    }
                    placeholder="Pekerjaan Wali"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Alamat &amp; Telepon Wali</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={profileDraft.guardian_address}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, guardian_address: e.target.value }))
                    }
                    placeholder="Alamat Wali"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    value={profileDraft.guardian_phone}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, guardian_phone: e.target.value }))
                    }
                    placeholder="Telepon Wali"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Pratinjau Lembar e-Rapor Dinas */
        <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-300 shadow-sm space-y-6">
          <div className="text-center border-b-2 border-slate-800 pb-3">
            <h3 className="font-extrabold text-slate-900 text-lg uppercase tracking-wide">
              {raporMeta.school_name}
            </h3>
            <p className="text-xs text-slate-600">
              NPSN: {raporMeta.npsn} • {raporMeta.school_address}
            </p>
            <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-800 mt-2 underline">
              {docType === 'pelengkap'
                ? 'Pelengkap Rapor Peserta Didik'
                : docType === 'projek'
                ? 'Rapor Kokurikuler / Projek'
                : 'Laporan Hasil Belajar Peserta Didik (Halaman 1 & 2)'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-slate-50/70 p-4 rounded-xl border border-slate-200">
            <div className="space-y-1">
              <div className="flex">
                <span className="w-36 text-slate-500">Nama Peserta Didik</span>
                <span className="font-bold text-slate-900">: {activeStudent.name}</span>
              </div>
              <div className="flex">
                <span className="w-36 text-slate-500">NIS / NISN</span>
                <span className="font-semibold text-slate-800">
                  : {activeStudent.nis} / {activeStudent.nisn}
                </span>
              </div>
              <div className="flex">
                <span className="w-36 text-slate-500">Satuan Pendidikan</span>
                <span className="font-semibold text-slate-800">: {raporMeta.school_name}</span>
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex">
                <span className="w-32 text-slate-500">Kelas / Fase</span>
                <span className="font-bold text-slate-900">
                  : {activeStudent.class_name || '-'} ({getFaseLabel(activeStudent.class_name)})
                </span>
              </div>
              <div className="flex">
                <span className="w-32 text-slate-500">Semester</span>
                <span className="font-semibold text-slate-800">: {raporMeta.semester}</span>
              </div>
              <div className="flex">
                <span className="w-32 text-slate-500">Tahun Pelajaran</span>
                <span className="font-semibold text-slate-800">: {raporMeta.academic_year}</span>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-300">
              <thead className="bg-slate-100 text-slate-800 uppercase">
                <tr>
                  <th className="border border-slate-300 px-3 py-2 w-12 text-center">No</th>
                  <th className="border border-slate-300 px-3 py-2 w-48">Mata Pelajaran</th>
                  <th className="border border-slate-300 px-3 py-2 w-16 text-center">KKTP</th>
                  <th className="border border-slate-300 px-3 py-2 w-24 text-center">Nilai Akhir</th>
                  <th className="border border-slate-300 px-3 py-2">Capaian Kompetensi / Deskripsi</th>
                </tr>
              </thead>
              <tbody>
                {subjectRows.map((row) => (
                  <tr key={row.draftKey}>
                    <td className="border border-slate-300 px-3 py-2 text-center font-semibold">{row.no}</td>
                    <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">{row.name}</td>
                    <td className="border border-slate-300 px-3 py-2 text-center">{row.kktp}</td>
                    <td className="border border-slate-300 px-3 py-2 text-center font-extrabold text-indigo-900">
                      {row.numericScore !== null ? row.numericScore : '-'}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-700 leading-relaxed">
                      {row.description}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={3} className="border border-slate-300 px-3 py-2 text-right">
                    Rata-Rata Nilai
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-center text-indigo-900">
                    {averageScore}
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-slate-500 font-normal">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Tersinkronisasi dengan skema database rapor & hasil ujian
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Blok Kokurikuler / Projek */}
          <div className="border border-slate-300 rounded-xl overflow-hidden text-xs">
            <div className="bg-slate-100 px-3 py-2 font-bold uppercase text-slate-800 border-b border-slate-300">
              Kokurikuler / Projek
            </div>
            <div className="p-3 space-y-1.5 text-slate-700">
              {kokurikulerDrafts.length > 0 ? (
                kokurikulerDrafts.map((p, idx) => (
                  <div key={p.id || idx}>
                    <strong>{p.title || `Kegiatan ${idx + 1}`}:</strong>{' '}
                    {p.process_note || p.overview || p.predicate_code || '-'}
                  </div>
                ))
              ) : (
                <span className="text-slate-400">Belum ada catatan kokurikuler/projek.</span>
              )}
            </div>
          </div>

          {/* Blok Ekstrakurikuler */}
          <div className="border border-slate-300 rounded-xl overflow-hidden text-xs">
            <div className="bg-slate-100 px-3 py-2 font-bold uppercase text-slate-800 border-b border-slate-300">
              Ekstrakurikuler
            </div>
            <div className="divide-y divide-slate-200">
              {excurDrafts.length > 0 ? (
                excurDrafts.map((ex, idx) => (
                  <div key={ex.id || idx} className="px-3 py-2 flex justify-between gap-2">
                    <span className="font-bold text-slate-800">{ex.name || '-'}</span>
                    <span className="text-slate-600">
                      {ex.description || ex.predicate || '-'}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-3 py-2 text-slate-400">Belum ada data ekstrakurikuler.</div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-slate-100 px-3 py-2 font-bold uppercase text-slate-800 border-b border-slate-300">
                Ketidakhadiran
              </div>
              <div className="divide-y divide-slate-200">
                <div className="flex justify-between px-3 py-1.5">
                  <span>Sakit</span>
                  <span className="font-bold">{homeroomDraft.sick_days} hari</span>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <span>Izin</span>
                  <span className="font-bold">{homeroomDraft.permit_days} hari</span>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <span>Tanpa Keterangan</span>
                  <span className="font-bold">{homeroomDraft.alpha_days} hari</span>
                </div>
              </div>
            </div>

            <div className="border border-slate-300 rounded-xl overflow-hidden flex flex-col">
              <div className="bg-slate-100 px-3 py-2 font-bold uppercase text-slate-800 border-b border-slate-300">
                Catatan Wali Kelas & Kenaikan
              </div>
              <div className="p-3 text-slate-700 flex-1 space-y-1">
                <p>{homeroomDraft.homeroom_note || 'Belum ada catatan wali kelas.'}</p>
                <p className="font-bold text-slate-800 pt-1">
                  Keputusan: {homeroomDraft.promotion_status || '-'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 text-center text-xs">
            <div>
              <p>Mengetahui,<br />Orang Tua / Wali</p>
              <div className="h-14" />
              <p className="font-bold underline">______________________</p>
            </div>
            <div>
              <p><br />Kepala Sekolah,</p>
              <div className="h-14" />
              <p className="font-bold underline">{raporMeta.principal_name}</p>
              <p className="text-slate-500">NIP. {raporMeta.principal_nip}</p>
            </div>
            <div>
              <p>{raporMeta.report_date}<br />Wali Kelas,</p>
              <div className="h-14" />
              <p className="font-bold underline">{activeHomeroom.teacher_name}</p>
              <p className="text-slate-500">NIP. {activeHomeroom.teacher_nip}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
