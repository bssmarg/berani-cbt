import React, { useEffect, useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  Settings,
  Users,
  BookOpen,
  UserCheck,
  UserPlus,
  BarChart3,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  Download,
  Upload,
  Info,
  Sparkles,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Clock,
  CheckSquare,
  Square,
  Layers,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const TABS = [
  { id: 'monitoring', label: 'Progres Nilai', icon: BarChart3 },
  { id: 'assignments', label: 'Plotting Guru Mapel', icon: UserPlus },
  { id: 'homerooms', label: 'Wali Kelas', icon: UserCheck },
  { id: 'subjects', label: 'Mapel & Mapping', icon: BookOpen },
  { id: 'students', label: 'Master Siswa', icon: Users },
  { id: 'settings', label: 'Pengaturan Rapor', icon: Settings },
];

const INITIAL_STUDENT_FORM = {
  id: null,
  name: '',
  username: '',
  password: '',
  class_name: '',
  exam_number: '',
  nis: '',
  nisn: '',
  gender: 'L',
  birth_place: '',
  birth_date: '',
  religion: 'Islam',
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
  photo_url: '',
};

function normalizeToken(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function normalizeSemesterKey(raw) {
  const s = normalizeToken(raw);
  if (!s) return '';
  if (s === '1' || s === 'GANJIL' || s === 'GASAL' || s === 'SEMESTER 1' || s === 'SMT 1') {
    return 'SEMESTER_1';
  }
  if (s === '2' || s === 'GENAP' || s === 'SEMESTER 2' || s === 'SMT 2') {
    return 'SEMESTER_2';
  }
  return s;
}

function normalizeClassKey(raw) {
  return normalizeToken(raw);
}

function normalizeClassList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((c) => normalizeClassKey(c)).filter(Boolean))];
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return [...new Set(parsed.map((c) => normalizeClassKey(c)).filter(Boolean))];
        }
      } catch {
        // lanjut ke split koma
      }
    }
    return [...new Set(trimmed.split(/[,;\n]+/).map((c) => normalizeClassKey(c)).filter(Boolean))];
  }
  return [];
}

function getSubjectAllowedClasses(subj) {
  return normalizeClassList(subj?.target_classes);
}

function pickCell(row, keys = []) {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
      return String(row[key]).trim();
    }
  }
  const lowerMap = new Map(
    Object.entries(row).map(([k, v]) => [String(k).trim().toLowerCase(), v])
  );
  for (const key of keys) {
    const val = lowerMap.get(String(key).trim().toLowerCase());
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function normalizeDateCell(raw) {
  if (!raw && raw !== 0) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && XLSX.SSF?.parse_date_code) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${mm}-${dd}`;
    }
  }
  const str = String(raw).trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const slashMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const dd = slashMatch[1].padStart(2, '0');
    const mm = slashMatch[2].padStart(2, '0');
    return `${slashMatch[3]}-${mm}-${dd}`;
  }
  return str;
}

function parseChildOrderInt(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const digits = String(raw).replace(/[^0-9]/g, '');
  if (!digits) return null;
  const num = parseInt(digits, 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function hasValidScore(val) {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string' && val.trim() === '') return false;
  const num = Number(val);
  return Number.isFinite(num);
}

function selectActiveGradeRows(allGradeRows, activeYear, activeSemester) {
  const rows = Array.isArray(allGradeRows) ? allGradeRows : [];
  if (rows.length === 0) return [];

  const normYear = normalizeToken(activeYear);
  const normSem = normalizeSemesterKey(activeSemester);

  const exactMatches = rows.filter((r) => {
    const ry = normalizeToken(r.academic_year);
    const rs = normalizeSemesterKey(r.semester);
    const yearOk = !normYear || !ry || ry === normYear;
    const semOk = !normSem || !rs || rs === normSem;
    return yearOk && semOk;
  });

  if (exactMatches.length > 0) {
    return exactMatches;
  }

  // Fallback seragam untuk semua kelas & semua mapel jika periode di report_settings berbeda dari baris nilai
  const periodCounts = new Map();
  rows.forEach((r) => {
    const key = `${normalizeToken(r.academic_year)}::${normalizeSemesterKey(r.semester)}`;
    periodCounts.set(key, (periodCounts.get(key) || 0) + 1);
  });

  let bestKey = '';
  let bestCount = -1;
  periodCounts.forEach((count, key) => {
    if (count > bestCount) {
      bestCount = count;
      bestKey = key;
    }
  });

  return rows.filter(
    (r) =>
      `${normalizeToken(r.academic_year)}::${normalizeSemesterKey(r.semester)}` === bestKey
  );
}

export default function ReportAdminModule() {
  const [activeTab, setActiveTab] = useState('monitoring');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const [notice, setNotice] = useState({ text: '', type: 'info' });

  // 1. Pengaturan Rapor (report_settings)
  const [settings, setSettings] = useState({
    id: 1,
    school_name: '',
    npsn: '',
    school_address: '',
    city_name: '',
    province_name: '',
    principal_name: '',
    principal_nip: '',
    academic_year: '2026/2027',
    semester: 'Ganjil',
    report_date: '',
    midterm_report_date: '',
    weight_slm: 40,
    weight_sts: 30,
    weight_sas: 30,
    cocurricular_mode: 'kokurikuler_2025',
    allow_teacher_input: true,
    allow_homeroom_input: true,
    allow_student_download: false,
  });

  // 2. Master Siswa (users role siswa + report_student_profiles)
  const [students, setStudents] = useState([]);
  const [studentForm, setStudentForm] = useState(INITIAL_STUDENT_FORM);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFilterClass, setStudentFilterClass] = useState('');

  // 3. Wali Kelas (report_homerooms + daftar guru dari users)
  const [teachers, setTeachers] = useState([]);
  const [homerooms, setHomerooms] = useState([]);
  const [homeroomForm, setHomeroomForm] = useState({
    id: null,
    class_name: '',
    phase: 'Fase E',
    teacher_id: '',
    teacher_name: '',
    teacher_nip: '',
  });

  // 4. Mapel & Mapping / Gabung Mapel (report_subjects)
  const [subjects, setSubjects] = useState([]);
  const [subjectForm, setSubjectForm] = useState({
    id: null,
    code: '',
    name: '',
    report_label: '',
    subject_group: 'Umum',
    report_group: 'Umum',
    report_sort_order: 1,
    target_grades: 'X,XI,XII',
    target_classes: [],
    kktp: 75,
    merged_into_subject_id: '',
    is_active: true,
  });
  const [customSubjectClassInput, setCustomSubjectClassInput] = useState('');

  // 5. Plotting Guru Mapel (Multi-Pilih Kelas) & Rekap Progres Nilai
  const [assignments, setAssignments] = useState([]);
  const [assignForm, setAssignForm] = useState({
    teacher_id: '',
    subject_id: '',
  });
  const [selectedAssignClasses, setSelectedAssignClasses] = useState([]);
  const [customAssignClassInput, setCustomAssignClassInput] = useState('');
  const [gradeSummaryRows, setGradeSummaryRows] = useState([]);
  const [filterClass, setFilterClass] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const showNotice = (text, type = 'info') => {
    setNotice({ text, type });
    setTimeout(() => setNotice({ text: '', type: 'info' }), 4500);
  };

  const loadTabData = async (tab = activeTab) => {
    setLoading(true);
    try {
      const { data: baseSettings, error: baseSetErr } = await supabase
        .from('report_settings')
        .select('*')
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (baseSetErr) throw baseSetErr;

      const mergedSettings = baseSettings ? { ...settings, ...baseSettings } : settings;
      if (baseSettings) {
        setSettings(mergedSettings);
      }

      if (tab === 'students') {
        const [{ data: usersData, error: uErr }, { data: profilesData, error: pErr }] =
          await Promise.all([
            supabase
              .from('users')
              .select('id, name, username, class_name, exam_number, photo_url')
              .eq('role', 'siswa')
              .order('class_name', { ascending: true })
              .order('name', { ascending: true }),
            supabase
              .from('report_student_profiles')
              .select(
                'student_id, nis, nisn, gender, birth_place, birth_date, religion, family_status, child_order, student_address, student_phone, previous_school, accepted_grade, accepted_date, father_name, mother_name, parent_address, parent_phone, father_job, mother_job, guardian_name, guardian_address, guardian_phone, guardian_job, updated_at'
              ),
          ]);
        if (uErr) throw uErr;
        if (pErr) throw pErr;

        const profileMap = new Map(
          (profilesData || []).map((p) => [String(p.student_id), p])
        );
        const merged = (usersData || []).map((u) => ({
          ...u,
          profile: profileMap.get(String(u.id)) || {},
        }));
        setStudents(merged);
      }

      if (tab === 'homerooms') {
        const [{ data: hrData, error: hrErr }, { data: guruData, error: gErr }] =
          await Promise.all([
            supabase
              .from('report_homerooms')
              .select('id, class_name, phase, teacher_id, teacher_name, teacher_nip')
              .order('class_name', { ascending: true }),
            supabase
              .from('users')
              .select('id, name, username')
              .eq('role', 'guru')
              .order('name', { ascending: true }),
          ]);
        if (hrErr) throw hrErr;
        if (gErr) throw gErr;
        setHomerooms(hrData || []);
        setTeachers(guruData || []);
      }

      if (tab === 'subjects') {
        const [{ data, error }, { data: stuUsers, error: stuErr }, { data: hrData, error: hrErr }] =
          await Promise.all([
            supabase
              .from('report_subjects')
              .select(
                'id, code, name, report_label, subject_group, report_group, report_sort_order, target_grades, target_classes, kktp, merged_into_subject_id, is_active'
              )
              .order('report_sort_order', { ascending: true, nullsFirst: false })
              .order('name', { ascending: true }),
            supabase.from('users').select('id, class_name').eq('role', 'siswa'),
            supabase.from('report_homerooms').select('id, class_name').order('class_name', { ascending: true }),
          ]);
        if (error) throw error;
        if (stuErr) throw stuErr;
        if (hrErr) throw hrErr;
        setSubjects(
          (data || []).map((s) => ({
            ...s,
            target_classes: normalizeClassList(s.target_classes),
          }))
        );
        setStudents(stuUsers || []);
        setHomerooms(hrData || []);
      }

      if (tab === 'assignments' || tab === 'monitoring') {
        const [
          { data: guruData, error: gErr },
          { data: subjData, error: sErr },
          { data: hrData, error: hrErr },
          { data: stuUsers, error: stuErr },
          { data: assignData, error: aErr },
          { data: gradesData, error: grErr },
        ] = await Promise.all([
          supabase
            .from('users')
            .select('id, name, username')
            .eq('role', 'guru')
            .order('name', { ascending: true }),
          supabase
            .from('report_subjects')
            .select('id, code, name, report_label, report_sort_order, target_classes, is_active')
            .order('report_sort_order', { ascending: true, nullsFirst: false })
            .order('name', { ascending: true }),
          supabase
            .from('report_homerooms')
            .select('id, class_name, teacher_id, teacher_name')
            .order('class_name', { ascending: true }),
          supabase
            .from('users')
            .select('id, class_name')
            .eq('role', 'siswa'),
          supabase
            .from('report_teacher_assignments')
            .select('id, academic_year, semester, teacher_id, class_name, subject_id, assignment_role'),
          supabase
            .from('report_grades')
            .select('student_id, class_name, subject_id, final_score, academic_year, semester'),
        ]);

        if (gErr) throw gErr;
        if (sErr) throw sErr;
        if (hrErr) throw hrErr;
        if (stuErr) throw stuErr;
        if (aErr) throw aErr;
        if (grErr) throw grErr;

        const normYear = normalizeToken(mergedSettings.academic_year);
        const normSem = normalizeSemesterKey(mergedSettings.semester);
        const matchingAssigns = (assignData || []).filter((a) => {
          const ay = normalizeToken(a.academic_year);
          const sm = normalizeSemesterKey(a.semester);
          return (!normYear || !ay || ay === normYear) && (!normSem || !sm || sm === normSem);
        });

        setTeachers(guruData || []);
        setSubjects(
          (subjData || []).map((s) => ({
            ...s,
            target_classes: normalizeClassList(s.target_classes),
          }))
        );
        setHomerooms(hrData || []);
        setStudents(stuUsers || []);
        setAssignments(matchingAssigns.length > 0 ? matchingAssigns : assignData || []);
        setGradeSummaryRows(gradesData || []);
      }
    } catch (err) {
      showNotice(`Gagal memuat data: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTabData(activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // --- TEMPLATE & IMPORT EXCEL MASTER SISWA (SELARAS SKEMA SUPABASE) ---
  const handleDownloadStudentTemplate = () => {
    const sampleRows = [
      {
        nama: 'Ahmad Fauzi',
        username: '0091234561',
        password: '123',
        kelas: 'X-A',
        no_peserta: '10-001',
        nis: '252610001',
        nisn: '0091234561',
        jenis_kelamin: 'L',
        tempat_lahir: 'Bandung',
        tanggal_lahir: '2010-05-14',
        agama: 'Islam',
        status_dalam_keluarga: 'Anak Kandung',
        anak_ke: 1,
        alamat_siswa: 'Jl. Melati No. 12, Garut',
        no_hp_siswa: '081234567890',
        sekolah_asal: 'SMPN 1 Garut',
        diterima_di_kelas: 'X-A',
        tanggal_diterima: '2026-07-13',
        nama_ayah: 'Hendra Saputra',
        nama_ibu: 'Siti Nurhaliza',
        alamat_orang_tua: 'Jl. Melati No. 12, Garut',
        no_hp_ortu: '081234567891',
        pekerjaan_ayah: 'Wiraswasta',
        pekerjaan_ibu: 'Ibu Rumah Tangga',
        nama_wali: '',
        alamat_wali: '',
        no_hp_wali: '',
        pekerjaan_wali: '',
        photo_url: '',
      },
      {
        nama: 'Aisyah Putri',
        username: '0091234562',
        password: '123',
        kelas: 'X-A',
        no_peserta: '10-002',
        nis: '252610002',
        nisn: '0091234562',
        jenis_kelamin: 'P',
        tempat_lahir: 'Garut',
        tanggal_lahir: '2010-08-21',
        agama: 'Islam',
        status_dalam_keluarga: 'Anak Kandung',
        anak_ke: 2,
        alamat_siswa: 'Jl. Kenanga No. 45, Garut',
        no_hp_siswa: '081345678901',
        sekolah_asal: 'MTsN 1 Garut',
        diterima_di_kelas: 'X-A',
        tanggal_diterima: '2026-07-13',
        nama_ayah: 'Dedi Kurniawan',
        nama_ibu: 'Rina Marlina',
        alamat_orang_tua: 'Jl. Kenanga No. 45, Garut',
        no_hp_ortu: '081345678902',
        pekerjaan_ayah: 'ASN / Guru',
        pekerjaan_ibu: 'Perawat',
        nama_wali: '',
        alamat_wali: '',
        no_hp_wali: '',
        pekerjaan_wali: '',
        photo_url: '',
      },
    ];

    const guideRows = [
      { kolom: 'nama', wajib: 'Ya', keterangan: 'Nama lengkap peserta didik (tabel users.name)' },
      { kolom: 'username', wajib: 'Ya', keterangan: 'Username login akun siswa (tabel users.username)' },
      { kolom: 'password', wajib: 'Disarankan', keterangan: 'Password awal akun siswa (default 123 jika kosong)' },
      { kolom: 'kelas', wajib: 'Disarankan', keterangan: 'Rombel aktif siswa, misal X-A (tabel users.class_name)' },
      { kolom: 'no_peserta', wajib: 'Opsional', keterangan: 'Nomor peserta ujian/seleksi (tabel users.exam_number)' },
      { kolom: 'nis', wajib: 'Opsional', keterangan: 'Nomor Induk Siswa di sekolah (report_student_profiles.nis)' },
      { kolom: 'nisn', wajib: 'Opsional', keterangan: 'Nomor Induk Siswa Nasional (report_student_profiles.nisn)' },
      { kolom: 'jenis_kelamin', wajib: 'Opsional', keterangan: 'Isi L (Laki-laki) atau P (Perempuan)' },
      { kolom: 'tempat_lahir', wajib: 'Opsional', keterangan: 'Kota/kabupaten tempat lahir' },
      { kolom: 'tanggal_lahir', wajib: 'Opsional', keterangan: 'Format YYYY-MM-DD (contoh: 2010-05-14)' },
      { kolom: 'agama', wajib: 'Opsional', keterangan: 'Contoh: Islam, Kristen, Katolik, Hindu, Buddha, Khonghucu' },
      { kolom: 'status_dalam_keluarga', wajib: 'Opsional', keterangan: 'Contoh: Anak Kandung / Anak Angkat' },
      { kolom: 'anak_ke', wajib: 'Opsional', keterangan: 'Urutan anak dalam keluarga (angka bulat: 1, 2, 3...)' },
      { kolom: 'alamat_siswa', wajib: 'Opsional', keterangan: 'Alamat tempat tinggal siswa (student_address)' },
      { kolom: 'no_hp_siswa', wajib: 'Opsional', keterangan: 'Nomor HP / telepon siswa (student_phone)' },
      { kolom: 'sekolah_asal', wajib: 'Opsional', keterangan: 'Nama SMP/MTs asal (previous_school)' },
      { kolom: 'diterima_di_kelas', wajib: 'Opsional', keterangan: 'Kelas awal diterima di sekolah (accepted_grade)' },
      { kolom: 'tanggal_diterima', wajib: 'Opsional', keterangan: 'Tanggal diterima di sekolah (accepted_date, YYYY-MM-DD)' },
      { kolom: 'nama_ayah / nama_ibu', wajib: 'Opsional', keterangan: 'Nama lengkap ayah & ibu (father_name, mother_name)' },
      { kolom: 'alamat_orang_tua / no_hp_ortu', wajib: 'Opsional', keterangan: 'Alamat & HP orang tua (parent_address, parent_phone)' },
      { kolom: 'pekerjaan_ayah / pekerjaan_ibu', wajib: 'Opsional', keterangan: 'Pekerjaan ayah & ibu (father_job, mother_job)' },
      { kolom: 'nama_wali / alamat_wali / no_hp_wali / pekerjaan_wali', wajib: 'Opsional', keterangan: 'Data wali siswa jika ada (guardian_*)' },
      { kolom: 'photo_url', wajib: 'Opsional', keterangan: 'URL foto formal siswa (users.photo_url)' },
    ];

    const wsData = XLSX.utils.json_to_sheet(sampleRows);
    wsData['!cols'] = Object.keys(sampleRows[0]).map((key) => ({
      wch: Math.max(key.length + 4, 18),
    }));

    const wsGuide = XLSX.utils.json_to_sheet(guideRows);
    wsGuide['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 58 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsData, 'Data_Biodata_Siswa');
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan_Kolom');
    XLSX.writeFile(wb, 'Template_Master_Biodata_Siswa_eRapor.xlsx');
  };

  const handleImportStudentExcel = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportingExcel(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const targetSheetName =
          wb.SheetNames.find((n) => !n.toLowerCase().includes('panduan')) || wb.SheetNames[0];
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[targetSheetName], { defval: '' });

        const prepared = rows
          .map((r) => {
            const name = pickCell(r, ['nama', 'name', 'nama_lengkap', 'full_name']);
            const username = pickCell(r, ['username', 'nisn', 'nis']);
            if (!name || !username) return null;

            const password = pickCell(r, ['password', 'sandi']) || '123';
            const className = normalizeClassKey(pickCell(r, ['kelas', 'class_name', 'rombel']));
            const examNumber = pickCell(r, ['no_peserta', 'exam_number']);
            const nis = pickCell(r, ['nis', 'student_nis']);
            const nisn = pickCell(r, ['nisn', 'student_nisn']);
            const rawGender = pickCell(r, ['jenis_kelamin', 'gender', 'jk']).toUpperCase();
            const gender = rawGender === 'P' || rawGender.startsWith('PEREMPUAN') ? 'P' : 'L';
            const birthPlace = pickCell(r, ['tempat_lahir', 'birth_place']);
            const birthDate = normalizeDateCell(
              pickCell(r, ['tanggal_lahir', 'birth_date', 'tgl_lahir'])
            );
            const religion = pickCell(r, ['agama', 'religion']) || 'Islam';
            const familyStatus =
              pickCell(r, ['status_dalam_keluarga', 'family_status']) || 'Anak Kandung';
            const childOrder = parseChildOrderInt(
              pickCell(r, ['anak_ke', 'child_order'])
            );
            const studentAddress = pickCell(r, [
              'alamat_siswa',
              'student_address',
              'alamat',
              'address',
            ]);
            const studentPhone = pickCell(r, [
              'no_hp_siswa',
              'student_phone',
              'no_hp',
              'phone',
              'telepon',
            ]);
            const previousSchool = pickCell(r, [
              'sekolah_asal',
              'previous_school',
              'asal_sekolah',
            ]);
            const acceptedGrade =
              normalizeClassKey(
                pickCell(r, [
                  'diterima_di_kelas',
                  'accepted_grade',
                  'accepted_class',
                  'kelas_diterima',
                ])
              ) || className;
            const acceptedDate = normalizeDateCell(
              pickCell(r, ['tanggal_diterima', 'accepted_date', 'tgl_diterima'])
            );
            const fatherName = pickCell(r, ['nama_ayah', 'father_name', 'ayah']);
            const motherName = pickCell(r, ['nama_ibu', 'mother_name', 'ibu']);
            const parentAddress =
              pickCell(r, ['alamat_orang_tua', 'parent_address', 'alamat_ortu']) || studentAddress;
            const parentPhone = pickCell(r, [
              'no_hp_ortu',
              'parent_phone',
              'telepon_orang_tua',
              'no_hp_orang_tua',
            ]);
            const fatherJob = pickCell(r, ['pekerjaan_ayah', 'father_job']);
            const motherJob = pickCell(r, ['pekerjaan_ibu', 'mother_job']);
            const guardianName = pickCell(r, ['nama_wali', 'guardian_name', 'wali']);
            const guardianAddress = pickCell(r, ['alamat_wali', 'guardian_address']);
            const guardianPhone = pickCell(r, ['no_hp_wali', 'guardian_phone', 'telepon_wali']);
            const guardianJob = pickCell(r, ['pekerjaan_wali', 'guardian_job']);
            const photoUrl = pickCell(r, ['photo_url', 'foto_url', 'avatar_url']);

            return {
              userPayload: {
                name,
                username,
                password,
                role: 'siswa',
                class_name: className || null,
                exam_number: examNumber || null,
                ...(photoUrl ? { photo_url: photoUrl } : {}),
              },
              profileFields: {
                nis: nis || null,
                nisn: nisn || null,
                gender,
                birth_place: birthPlace || null,
                birth_date: birthDate || null,
                religion: religion || null,
                family_status: familyStatus || null,
                child_order: childOrder,
                student_address: studentAddress || null,
                student_phone: studentPhone || null,
                previous_school: previousSchool || null,
                accepted_grade: acceptedGrade || null,
                accepted_date: acceptedDate || null,
                father_name: fatherName || null,
                mother_name: motherName || null,
                parent_address: parentAddress || null,
                parent_phone: parentPhone || null,
                father_job: fatherJob || null,
                mother_job: motherJob || null,
                guardian_name: guardianName || null,
                guardian_address: guardianAddress || null,
                guardian_phone: guardianPhone || null,
                guardian_job: guardianJob || null,
                updated_at: new Date().toISOString(),
              },
            };
          })
          .filter(Boolean);

        if (prepared.length === 0) {
          showNotice('Baris data kosong atau kolom nama & username belum diisi.', 'error');
          return;
        }

        const userPayloads = prepared.map((p) => p.userPayload);
        const { data: upsertedUsers, error: uErr } = await supabase
          .from('users')
          .upsert(userPayloads, { onConflict: 'username' })
          .select('id, username');

        if (uErr) throw uErr;

        const idByUsername = new Map(
          (upsertedUsers || []).map((u) => [String(u.username ?? '').trim().toLowerCase(), u.id])
        );

        const profilePayloads = prepared
          .map((item) => {
            const uname = String(item.userPayload.username).trim().toLowerCase();
            const uid = idByUsername.get(uname);
            if (!uid) return null;
            return {
              student_id: String(uid),
              ...item.profileFields,
            };
          })
          .filter(Boolean);

        if (profilePayloads.length > 0) {
          const { error: pErr } = await supabase
            .from('report_student_profiles')
            .upsert(profilePayloads, { onConflict: 'student_id' });
          if (pErr) throw pErr;
        }

        await loadTabData('students');
        showNotice(
          `Berhasil mengimpor ${prepared.length} data Master Siswa & biodata lengkap rapor!`
        );
      } catch (err) {
        showNotice(`Gagal import Excel siswa: ${err.message}`, 'error');
      } finally {
        setImportingExcel(false);
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      setImportingExcel(false);
      showNotice('Gagal membaca file Excel dari perangkat.', 'error');
    };
    reader.readAsBinaryString(file);
  };

  // Simpan Pengaturan Rapor
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const totalWeight =
      Number(settings.weight_slm || 0) +
      Number(settings.weight_sts || 0) +
      Number(settings.weight_sas || 0);

    if (totalWeight !== 100) {
      showNotice(`Total bobot nilai harus 100% (saat ini ${totalWeight}%).`, 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...settings,
        weight_slm: Number(settings.weight_slm),
        weight_sts: Number(settings.weight_sts),
        weight_sas: Number(settings.weight_sas),
        report_date: settings.report_date || null,
        midterm_report_date: settings.midterm_report_date || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from('report_settings')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      showNotice('Pengaturan rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan pengaturan: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Simpan Siswa Manual (users + report_student_profiles sesuai kolom asli DB)
  const handleSaveStudent = async (e) => {
    e.preventDefault();
    const cleanName = String(studentForm.name ?? '').trim();
    const cleanUsername = String(studentForm.username ?? '').trim();
    const cleanPassword = String(studentForm.password ?? '').trim();
    const cleanClass = normalizeClassKey(studentForm.class_name);
    const cleanExamNumber = String(studentForm.exam_number ?? '').trim() || null;

    if (!cleanName || !cleanUsername) {
      showNotice('Nama dan username siswa wajib diisi.', 'error');
      return;
    }
    if (!studentForm.id && !cleanPassword) {
      showNotice('Password awal wajib diisi untuk siswa baru.', 'error');
      return;
    }

    setSaving(true);
    try {
      let studentUserId = studentForm.id;
      const cleanPhoto = String(studentForm.photo_url ?? '').trim() || null;

      if (!studentUserId) {
        const { data: createdUser, error: uErr } = await supabase
          .from('users')
          .insert({
            name: cleanName,
            username: cleanUsername,
            password: cleanPassword,
            role: 'siswa',
            class_name: cleanClass || null,
            exam_number: cleanExamNumber,
            ...(cleanPhoto ? { photo_url: cleanPhoto } : {}),
          })
          .select('id')
          .single();
        if (uErr) throw uErr;
        studentUserId = createdUser.id;
      } else {
        const userUpdate = {
          name: cleanName,
          username: cleanUsername,
          class_name: cleanClass || null,
          exam_number: cleanExamNumber,
          ...(cleanPhoto ? { photo_url: cleanPhoto } : {}),
        };
        if (cleanPassword) {
          userUpdate.password = cleanPassword;
        }
        const { error: uErr } = await supabase
          .from('users')
          .update(userUpdate)
          .eq('id', studentUserId);
        if (uErr) throw uErr;
      }

      const cleanStudentAddr = String(studentForm.student_address ?? '').trim() || null;
      const cleanParentAddr =
        String(studentForm.parent_address ?? '').trim() || cleanStudentAddr || null;
      const cleanAcceptedGrade =
        normalizeClassKey(studentForm.accepted_grade) || cleanClass || null;

      const { error: pErr } = await supabase
        .from('report_student_profiles')
        .upsert(
          {
            student_id: String(studentUserId),
            nis: String(studentForm.nis ?? '').trim() || null,
            nisn: String(studentForm.nisn ?? '').trim() || null,
            gender: studentForm.gender || 'L',
            birth_place: String(studentForm.birth_place ?? '').trim() || null,
            birth_date: studentForm.birth_date || null,
            religion: String(studentForm.religion ?? '').trim() || null,
            family_status: String(studentForm.family_status ?? '').trim() || null,
            child_order: parseChildOrderInt(studentForm.child_order),
            student_address: cleanStudentAddr,
            student_phone: String(studentForm.student_phone ?? '').trim() || null,
            previous_school: String(studentForm.previous_school ?? '').trim() || null,
            accepted_grade: cleanAcceptedGrade,
            accepted_date: studentForm.accepted_date || null,
            father_name: String(studentForm.father_name ?? '').trim() || null,
            mother_name: String(studentForm.mother_name ?? '').trim() || null,
            parent_address: cleanParentAddr,
            parent_phone: String(studentForm.parent_phone ?? '').trim() || null,
            father_job: String(studentForm.father_job ?? '').trim() || null,
            mother_job: String(studentForm.mother_job ?? '').trim() || null,
            guardian_name: String(studentForm.guardian_name ?? '').trim() || null,
            guardian_address: String(studentForm.guardian_address ?? '').trim() || null,
            guardian_phone: String(studentForm.guardian_phone ?? '').trim() || null,
            guardian_job: String(studentForm.guardian_job ?? '').trim() || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'student_id' }
        );
      if (pErr) throw pErr;

      setStudentForm({ ...INITIAL_STUDENT_FORM, class_name: cleanClass });
      await loadTabData('students');
      showNotice('Data siswa & biodata lengkap rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan siswa: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEditStudentRow = (s) => {
    const p = s.profile || {};
    setStudentForm({
      id: s.id,
      name: s.name || '',
      username: s.username || '',
      password: '',
      class_name: s.class_name || '',
      exam_number: s.exam_number || '',
      nis: p.nis || '',
      nisn: p.nisn || '',
      gender: p.gender || 'L',
      birth_place: p.birth_place || '',
      birth_date: p.birth_date ? String(p.birth_date).slice(0, 10) : '',
      religion: p.religion || 'Islam',
      family_status: p.family_status || 'Anak Kandung',
      child_order: p.child_order ?? '',
      student_address: p.student_address || '',
      student_phone: p.student_phone || '',
      previous_school: p.previous_school || '',
      accepted_grade: p.accepted_grade || s.class_name || '',
      accepted_date: p.accepted_date ? String(p.accepted_date).slice(0, 10) : '',
      father_name: p.father_name || '',
      mother_name: p.mother_name || '',
      parent_address: p.parent_address || '',
      parent_phone: p.parent_phone || '',
      father_job: p.father_job || '',
      mother_job: p.mother_job || '',
      guardian_name: p.guardian_name || '',
      guardian_address: p.guardian_address || '',
      guardian_phone: p.guardian_phone || '',
      guardian_job: p.guardian_job || '',
      photo_url: s.photo_url || '',
    });
  };

  // Simpan Wali Kelas (report_homerooms + sinkronkan ke report_teacher_assignments)
  const handleSaveHomeroom = async (e) => {
    e.preventDefault();
    const cleanClass = normalizeClassKey(homeroomForm.class_name);
    const cleanTeacherName = String(homeroomForm.teacher_name ?? '').trim();
    const cleanPhase = String(homeroomForm.phase ?? '').trim();
    const cleanNip = String(homeroomForm.teacher_nip ?? '').trim();

    if (!cleanClass || !cleanTeacherName) {
      showNotice('Nama kelas dan nama wali kelas wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const resolvedTeacherId = homeroomForm.teacher_id
        ? String(homeroomForm.teacher_id)
        : cleanTeacherName;

      const payload = {
        class_name: cleanClass,
        phase: cleanPhase || null,
        teacher_id: resolvedTeacherId,
        teacher_name: cleanTeacherName,
        teacher_nip: cleanNip || null,
        updated_at: new Date().toISOString(),
      };
      if (homeroomForm.id) payload.id = homeroomForm.id;

      const { error } = await supabase
        .from('report_homerooms')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      await supabase
        .from('report_teacher_assignments')
        .delete()
        .eq('academic_year', settings.academic_year)
        .eq('semester', settings.semester)
        .eq('class_name', cleanClass)
        .eq('assignment_role', 'homeroom');

      await supabase.from('report_teacher_assignments').insert({
        academic_year: settings.academic_year,
        semester: settings.semester,
        teacher_id: String(resolvedTeacherId),
        class_name: cleanClass,
        subject_id: null,
        assignment_role: 'homeroom',
      });

      setHomeroomForm({
        id: null,
        class_name: '',
        phase: 'Fase E',
        teacher_id: '',
        teacher_name: '',
        teacher_nip: '',
      });
      await loadTabData('homerooms');
      showNotice('Data wali kelas berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan wali kelas: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetSubjectForm = (nextOrder = (subjects.length || 0) + 1) => {
    setSubjectForm({
      id: null,
      code: '',
      name: '',
      report_label: '',
      subject_group: 'Umum',
      report_group: 'Umum',
      report_sort_order: nextOrder,
      target_grades: 'X,XI,XII',
      target_classes: [],
      kktp: 75,
      merged_into_subject_id: '',
      is_active: true,
    });
    setCustomSubjectClassInput('');
  };

  // Simpan Mapel & Mapping Rapor
  const handleSaveSubject = async (e) => {
    e.preventDefault();
    const cleanCode = String(subjectForm.code ?? '').trim().toUpperCase();
    const cleanName = String(subjectForm.name ?? '').trim();
    const cleanLabel = String(subjectForm.report_label ?? '').trim();
    const cleanSubjectGroup = String(subjectForm.subject_group ?? '').trim() || 'Umum';
    const cleanReportGroup =
      String(subjectForm.report_group ?? '').trim() || cleanSubjectGroup || 'Umum';
    const cleanTargetClasses = normalizeClassList(subjectForm.target_classes);
    const cleanTargetGrades =
      String(subjectForm.target_grades ?? '').trim() ||
      (cleanTargetClasses.length > 0 ? 'KHUSUS' : 'X,XI,XII');

    if (!cleanCode || !cleanName) {
      showNotice('Kode dan nama mapel wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        code: cleanCode,
        name: cleanName,
        report_label: cleanLabel || cleanName,
        subject_group: cleanSubjectGroup,
        report_group: cleanReportGroup,
        report_sort_order: Number(subjectForm.report_sort_order) || 1,
        target_grades: cleanTargetGrades,
        target_classes: cleanTargetClasses,
        kktp: Number(subjectForm.kktp) || 75,
        merged_into_subject_id: subjectForm.merged_into_subject_id || null,
        is_active: Boolean(subjectForm.is_active),
      };
      if (subjectForm.id) payload.id = subjectForm.id;

      const { error } = await supabase
        .from('report_subjects')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;

      resetSubjectForm((subjects.length || 0) + 2);
      await loadTabData('subjects');
      showNotice('Mapel & mapping kelas rapor berhasil disimpan.');
    } catch (err) {
      showNotice(`Gagal menyimpan mapel: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async (student) => {
    const label = student?.name || 'siswa ini';
    if (!window.confirm(`Hapus data siswa "${label}" beserta profil rapornya?`)) return;
    setSaving(true);
    try {
      const { error: pErr } = await supabase
        .from('report_student_profiles')
        .delete()
        .eq('student_id', String(student.id));
      if (pErr) throw pErr;

      const { error: uErr } = await supabase
        .from('users')
        .delete()
        .eq('id', student.id);
      if (uErr) throw uErr;

      if (String(studentForm.id) === String(student.id)) {
        setStudentForm(INITIAL_STUDENT_FORM);
      }
      await loadTabData('students');
      showNotice(`Data siswa "${label}" berhasil dihapus.`);
    } catch (err) {
      showNotice(`Gagal menghapus siswa: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSubject = async (subj) => {
    const label = subj?.report_label || subj?.name || 'mapel ini';
    if (!window.confirm(`Hapus mata pelajaran "${label}"?`)) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('report_subjects')
        .delete()
        .eq('id', subj.id);
      if (error) throw error;

      if (String(subjectForm.id) === String(subj.id)) {
        resetSubjectForm((subjects.length || 1) - 1);
      }
      await loadTabData('subjects');
      showNotice(`Mapel "${label}" berhasil dihapus.`);
    } catch (err) {
      showNotice(`Gagal menghapus mapel: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const teacherById = useMemo(() => {
    const map = new Map();
    (teachers || []).forEach((t) => map.set(String(t.id), t));
    return map;
  }, [teachers]);

  const classOptions = useMemo(() => {
    const setCls = new Map();
    (students || []).forEach((s) => {
      const val = normalizeClassKey(s.class_name);
      if (val && !setCls.has(val)) setCls.set(val, val);
    });
    (homerooms || []).forEach((h) => {
      const val = normalizeClassKey(h.class_name);
      if (val && !setCls.has(val)) setCls.set(val, val);
    });
    (assignments || []).forEach((a) => {
      const val = normalizeClassKey(a.class_name);
      if (val && !setCls.has(val)) setCls.set(val, val);
    });
    return [...setCls.values()].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [students, homerooms, assignments]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return (students || []).filter((s) => {
      const cls = normalizeClassKey(s.class_name);
      if (studentFilterClass && cls !== studentFilterClass) return false;
      if (!q) return true;
      const p = s.profile || {};
      const haystack = [
        s.name,
        s.username,
        s.class_name,
        s.exam_number,
        p.nis,
        p.nisn,
        p.father_name,
        p.mother_name,
        p.previous_school,
        p.student_address,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [students, studentSearch, studentFilterClass]);

  const allKnownClassesForSubject = useMemo(() => {
    const setCls = new Set(classOptions);
    normalizeClassList(subjectForm.target_classes).forEach((c) => setCls.add(c));
    return [...setCls].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [classOptions, subjectForm.target_classes]);

  const classGradePrefixes = useMemo(() => {
    const prefixes = new Set();
    classOptions.forEach((cls) => {
      const match = String(cls ?? '').trim().match(/^(\d+|VII|VIII|IX|X|XI|XII)\b/i);
      if (match) prefixes.add(match[1].toUpperCase());
    });
    return [...prefixes];
  }, [classOptions]);

  const toggleSubjectTargetClass = (cls) => {
    const clean = normalizeClassKey(cls);
    if (!clean) return;
    setSubjectForm((prev) => {
      const current = normalizeClassList(prev.target_classes);
      const nextClasses = current.includes(clean)
        ? current.filter((c) => c !== clean)
        : [...current, clean];
      return { ...prev, target_classes: nextClasses };
    });
  };

  const handleToggleSubjectPrefix = (prefix) => {
    const matches = classOptions.filter((cls) =>
      normalizeClassKey(cls).startsWith(prefix.toUpperCase())
    );
    const current = normalizeClassList(subjectForm.target_classes);
    const allSelected = matches.length > 0 && matches.every((m) => current.includes(m));

    setSubjectForm((prev) => {
      const cur = normalizeClassList(prev.target_classes);
      const nextClasses = allSelected
        ? cur.filter((c) => !matches.includes(c))
        : [...new Set([...cur, ...matches])];
      return { ...prev, target_classes: nextClasses };
    });
  };

  const handleAddCustomSubjectClasses = () => {
    const parts = normalizeClassList(customSubjectClassInput);
    if (parts.length === 0) return;
    setSubjectForm((prev) => ({
      ...prev,
      target_classes: [...new Set([...normalizeClassList(prev.target_classes), ...parts])],
    }));
    setCustomSubjectClassInput('');
  };

  const selectedAssignSubject = useMemo(
    () => (subjects || []).find((s) => String(s.id) === String(assignForm.subject_id)) || null,
    [subjects, assignForm.subject_id]
  );

  const assignableClassOptions = useMemo(() => {
    const allowed = getSubjectAllowedClasses(selectedAssignSubject);
    if (allowed.length === 0) return classOptions;
    const merged = new Set([...allowed, ...classOptions.filter((c) => allowed.includes(c))]);
    return [...merged].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
  }, [selectedAssignSubject, classOptions]);

  const assignableGradePrefixes = useMemo(() => {
    const prefixes = new Set();
    assignableClassOptions.forEach((cls) => {
      const match = String(cls ?? '').trim().match(/^(\d+|VII|VIII|IX|X|XI|XII)\b/i);
      if (match) prefixes.add(match[1].toUpperCase());
    });
    return [...prefixes];
  }, [assignableClassOptions]);

  const handleSelectAssignSubject = (nextSubjectId) => {
    setAssignForm((prev) => ({ ...prev, subject_id: nextSubjectId }));
    const nextSubj = (subjects || []).find((s) => String(s.id) === String(nextSubjectId));
    const allowed = getSubjectAllowedClasses(nextSubj);
    if (allowed.length > 0) {
      setSelectedAssignClasses((prev) => prev.filter((c) => allowed.includes(c)));
    }
  };

  const toggleAssignClass = (cls) => {
    const clean = normalizeClassKey(cls);
    if (!clean) return;
    setSelectedAssignClasses((prev) =>
      prev.includes(clean) ? prev.filter((c) => c !== clean) : [...prev, clean]
    );
  };

  const handleToggleAssignPrefix = (prefix) => {
    const matches = assignableClassOptions.filter((cls) =>
      normalizeClassKey(cls).startsWith(prefix.toUpperCase())
    );
    const allSelected =
      matches.length > 0 && matches.every((m) => selectedAssignClasses.includes(m));

    if (allSelected) {
      setSelectedAssignClasses((prev) => prev.filter((c) => !matches.includes(c)));
    } else {
      setSelectedAssignClasses((prev) => [...new Set([...prev, ...matches])]);
    }
  };

  const handleAddCustomAssignClasses = () => {
    const allowed = getSubjectAllowedClasses(selectedAssignSubject);
    const parts = normalizeClassList(customAssignClassInput).filter((cls) =>
      allowed.length > 0 ? allowed.includes(cls) : true
    );
    if (parts.length === 0) {
      if (allowed.length > 0) {
        showNotice(
          `Kelas harus termasuk dalam daftar kelas aktif mapel (${allowed.join(', ')}).`,
          'error'
        );
      }
      return;
    }
    setSelectedAssignClasses((prev) => [...new Set([...prev, ...parts])]);
    setCustomAssignClassInput('');
  };

  const handleAddAssignment = async (e) => {
    e.preventDefault();
    if (!assignForm.teacher_id || !assignForm.subject_id || selectedAssignClasses.length === 0) {
      showNotice('Pilih guru, mata pelajaran, dan minimal 1 kelas terlebih dahulu.', 'error');
      return;
    }

    const allowed = getSubjectAllowedClasses(selectedAssignSubject);
    const invalidClasses =
      allowed.length > 0
        ? selectedAssignClasses.filter((c) => !allowed.includes(normalizeClassKey(c)))
        : [];
    if (invalidClasses.length > 0) {
      showNotice(
        `Kelas ${invalidClasses.join(', ')} tidak terdaftar pada mapel ${
          selectedAssignSubject?.report_label || selectedAssignSubject?.name
        }.`,
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const existingKeys = new Set(
        (assignments || [])
          .filter((a) => a.assignment_role === 'subject_teacher')
          .map(
            (a) =>
              `${String(a.teacher_id).trim()}::${String(a.subject_id).trim()}::${normalizeClassKey(
                a.class_name
              )}`
          )
      );

      const rowsToInsert = selectedAssignClasses
        .map((cls) => normalizeClassKey(cls))
        .filter(Boolean)
        .filter(
          (cleanClass) =>
            !existingKeys.has(
              `${String(assignForm.teacher_id).trim()}::${String(
                assignForm.subject_id
              ).trim()}::${cleanClass}`
            )
        )
        .map((cleanClass) => ({
          academic_year: settings.academic_year,
          semester: settings.semester,
          teacher_id: String(assignForm.teacher_id),
          class_name: cleanClass,
          subject_id: assignForm.subject_id,
          assignment_role: 'subject_teacher',
        }));

      if (rowsToInsert.length === 0) {
        showNotice('Semua kelas yang dipilih sudah terplot untuk guru & mapel tersebut.');
        return;
      }

      const { error } = await supabase.from('report_teacher_assignments').insert(rowsToInsert);
      if (error) throw error;

      setSelectedAssignClasses([]);
      await loadTabData('assignments');
      showNotice(`Berhasil menyimpan ${rowsToInsert.length} plotting kelas sekaligus.`);
    } catch (err) {
      showNotice(`Gagal menyimpan plotting: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAssignment = async (id) => {
    if (!window.confirm('Hapus plotting guru mapel ini?')) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('report_teacher_assignments')
        .delete()
        .eq('id', id);
      if (error) throw error;
      await loadTabData('assignments');
      showNotice('Plotting berhasil dihapus.');
    } catch (err) {
      showNotice(`Gagal menghapus plotting: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const activeSubjects = useMemo(
    () => (subjects || []).filter((s) => s.is_active !== false),
    [subjects]
  );

  const monitoringRows = useMemo(() => {
    const studentIdsByClass = new Map();
    const studentClassById = new Map();

    (students || []).forEach((s) => {
      const sid = String(s.id ?? '').trim();
      const cls = normalizeClassKey(s.class_name);
      if (!sid || !cls) return;
      studentClassById.set(sid, cls);
      if (!studentIdsByClass.has(cls)) studentIdsByClass.set(cls, new Set());
      studentIdsByClass.get(cls).add(sid);
    });

    const homeroomByClass = new Map();
    (homerooms || []).forEach((h) => {
      const cls = normalizeClassKey(h.class_name);
      if (cls) homeroomByClass.set(cls, h.teacher_name);
    });

    const teachersByClassSubj = new Map();
    (assignments || []).forEach((a) => {
      if (a.assignment_role !== 'subject_teacher' || !a.subject_id) return;
      const cls = normalizeClassKey(a.class_name);
      const key = `${cls}__${String(a.subject_id).trim()}`;
      const tName = teacherById.get(String(a.teacher_id))?.name || `Guru (${a.teacher_id})`;
      if (!teachersByClassSubj.has(key)) teachersByClassSubj.set(key, new Set());
      teachersByClassSubj.get(key).add(tName);
    });

    const activeGradeRows = selectActiveGradeRows(
      gradeSummaryRows,
      settings.academic_year,
      settings.semester
    );

    const filledStudentsByClassSubj = new Map();
    activeGradeRows.forEach((g) => {
      if (!hasValidScore(g.final_score)) return;
      const sid = String(g.student_id ?? '').trim();
      const subjId = String(g.subject_id ?? '').trim();
      if (!sid || !subjId) return;

      const cls = normalizeClassKey(g.class_name) || studentClassById.get(sid);
      if (!cls) return;

      // Hanya hitung siswa aktif yang terdaftar di kelas bersangkutan (berlaku untuk semua kelas & mapel)
      const validClassStudents = studentIdsByClass.get(cls);
      if (!validClassStudents || !validClassStudents.has(sid)) return;

      const key = `${cls}__${subjId}`;
      if (!filledStudentsByClassSubj.has(key)) filledStudentsByClassSubj.set(key, new Set());
      filledStudentsByClassSubj.get(key).add(sid);
    });

    const rows = [];
    classOptions.forEach((cls) => {
      const classStudentSet = studentIdsByClass.get(cls) || new Set();
      const totalStudents = classStudentSet.size;
      const waliName = homeroomByClass.get(cls) || '-';

      activeSubjects.forEach((subj) => {
        const allowedClasses = getSubjectAllowedClasses(subj);
        const key = `${cls}__${String(subj.id).trim()}`;
        const guruList = [...(teachersByClassSubj.get(key) || [])];

        if (allowedClasses.length > 0 && !allowedClasses.includes(cls) && guruList.length === 0) {
          return;
        }

        const filledCount = filledStudentsByClassSubj.get(key)?.size || 0;
        const isComplete = totalStudents > 0 && filledCount >= totalStudents;
        const status = isComplete
          ? 'COMPLETE'
          : filledCount > 0
            ? 'PARTIAL'
            : 'NOT_STARTED';

        rows.push({
          key,
          className: cls,
          waliName,
          subjectName: subj.report_label || subj.name,
          guruText: guruList.length > 0 ? guruList.join(', ') : 'Belum di-plotting',
          hasGuru: guruList.length > 0,
          filledCount,
          totalStudents,
          status,
        });
      });
    });

    return rows.filter((r) => {
      if (filterClass && r.className !== filterClass) return false;
      if (filterStatus === 'INCOMPLETE') return r.status !== 'COMPLETE';
      if (filterStatus === 'COMPLETE') return r.status === 'COMPLETE';
      return true;
    });
  }, [
    students,
    homerooms,
    assignments,
    teacherById,
    gradeSummaryRows,
    settings.academic_year,
    settings.semester,
    classOptions,
    activeSubjects,
    filterClass,
    filterStatus,
  ]);

  const subjectTeacherAssignments = useMemo(
    () => (assignments || []).filter((a) => a.assignment_role === 'subject_teacher'),
    [assignments]
  );

  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 outline-none transition';

  const currentSubjectClasses = normalizeClassList(subjectForm.target_classes);

  return (
    <div className="space-y-5 p-5 sm:p-6 bg-slate-50/40">
      {/* HEADER MODERN */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-800 tracking-tight">
                Manajemen e-Rapor Kurikulum Merdeka
              </h2>
              <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-100">
                Panel Admin • {settings.academic_year} ({settings.semester})
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau progres input nilai per mapel, plotting guru mapel &amp; wali kelas, serta kelola master data rapor &amp; biodata siswa.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => loadTabData(activeTab)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:border-slate-300 shadow-2xs transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-indigo-600 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {notice.text && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center gap-2 shadow-2xs ${
            notice.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-indigo-200 bg-indigo-50/90 text-indigo-900'
          }`}
        >
          <Info className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* NAVIGASI PILL SUB-TAB */}
      <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-200/70 border border-slate-200/80">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-white text-indigo-700 shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-indigo-600' : 'text-slate-500'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MONITORING PROGRES INPUT NILAI */}
      {activeTab === 'monitoring' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <select
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700"
              >
                <option value="">Semua Kelas</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700"
              >
                <option value="ALL">Semua Status Kelengkapan</option>
                <option value="INCOMPLETE">Belum / Sebagian Terisi</option>
                <option value="COMPLETE">Sudah Lengkap</option>
              </select>
            </div>

            <div className="text-xs text-slate-500">
              Total baris tampil: <b>{monitoringRows.length}</b>
            </div>
          </div>

          <div className="bg-white overflow-x-auto rounded-2xl border border-slate-200/80 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Wali Kelas</th>
                  <th className="px-4 py-3">Mata Pelajaran</th>
                  <th className="px-4 py-3">Guru Pengampu</th>
                  <th className="px-4 py-3 text-center">Progres Siswa</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monitoringRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-bold text-indigo-700">{row.className}</td>
                    <td className="px-4 py-3 text-slate-600">{row.waliName}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">{row.subjectName}</td>
                    <td className="px-4 py-3">
                      <span className={row.hasGuru ? 'text-slate-700 font-medium' : 'text-rose-600 font-bold'}>
                        {row.guruText}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-bold text-slate-800">
                      {row.filledCount}/{row.totalStudents}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {row.status === 'COMPLETE' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Lengkap
                        </span>
                      ) : row.status === 'PARTIAL' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          <Clock className="h-3 w-3" />
                          Sebagian
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                          <AlertCircle className="h-3 w-3" />
                          Belum Input
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {monitoringRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      Belum ada data kelas/mapel untuk ditampilkan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PLOTTING GURU MAPEL (MULTI-PILIH KELAS) */}
      {activeTab === 'assignments' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddAssignment}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">
                  Plotting Guru Mata Pelajaran Multi-Kelas
                </h3>
                <p className="text-xs text-slate-500">
                  Pilih guru dan mata pelajaran, lalu klik beberapa kelas sekaligus. Jika mapel membatasi kelas (seperti Mulok khusus), pilihan kelas otomatis difilter sesuai pengaturan mapel.
                </p>
              </div>
              {selectedAssignClasses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedAssignClasses([])}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  Reset pilihan ({selectedAssignClasses.length})
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Guru Mapel *</label>
                <select
                  className={inputClass}
                  value={assignForm.teacher_id}
                  onChange={(e) => setAssignForm({ ...assignForm, teacher_id: e.target.value })}
                >
                  <option value="">-- Pilih Guru --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Mata Pelajaran *</label>
                <select
                  className={inputClass}
                  value={assignForm.subject_id}
                  onChange={(e) => handleSelectAssignSubject(e.target.value)}
                >
                  <option value="">-- Pilih Mapel --</option>
                  {activeSubjects.map((s) => {
                    const allowed = getSubjectAllowedClasses(s);
                    return (
                      <option key={s.id} value={s.id}>
                        {s.report_label || s.name}
                        {allowed.length > 0 ? ` (${allowed.join(', ')})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {selectedAssignSubject && getSubjectAllowedClasses(selectedAssignSubject).length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900">
                Mapel <b>{selectedAssignSubject.report_label || selectedAssignSubject.name}</b> dibatasi hanya untuk kelas:{' '}
                <b>{getSubjectAllowedClasses(selectedAssignSubject).join(', ')}</b>.
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-600">
                  Pilih Kelas ({selectedAssignClasses.length} terpilih) *
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  {assignableGradePrefixes.map((prefix) => (
                    <button
                      key={prefix}
                      type="button"
                      onClick={() => handleToggleAssignPrefix(prefix)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
                    >
                      <Layers className="h-3 w-3" />
                      <span>Kelas {prefix}</span>
                    </button>
                  ))}

                  {assignableClassOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedAssignClasses(
                          selectedAssignClasses.length === assignableClassOptions.length
                            ? []
                            : [...assignableClassOptions]
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      {selectedAssignClasses.length === assignableClassOptions.length ? (
                        <>
                          <CheckSquare className="h-3 w-3" />
                          <span>Batal Semua</span>
                        </>
                      ) : (
                        <>
                          <Square className="h-3 w-3" />
                          <span>Semua Kelas</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {assignableClassOptions.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {assignableClassOptions.map((cls) => {
                    const activeCls = selectedAssignClasses.includes(cls);
                    return (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => toggleAssignClass(cls)}
                        className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                          activeCls
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {cls}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Belum ada daftar kelas otomatis dari siswa/plotting. Tambahkan kelas manual di bawah.
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <input
                  type="text"
                  className={`${inputClass} flex-1 min-w-[220px] uppercase`}
                  placeholder="Tambah kelas baru pisah koma (misal: 10.1, 11.1, 12.1)"
                  value={customAssignClassInput}
                  onChange={(e) => setCustomAssignClassInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomAssignClasses();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddCustomAssignClasses}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  + Tambah ke Pilihan
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition"
              >
                <Plus className="h-4 w-4" />
                <span>
                  {saving
                    ? 'Menyimpan...'
                    : `Simpan Plotting (${selectedAssignClasses.length} Kelas)`}
                </span>
              </button>
            </div>
          </form>

          <div className="bg-white overflow-x-auto rounded-2xl border border-slate-200/80 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Guru</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Mata Pelajaran</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectTeacherAssignments.map((a) => {
                  const tName = teacherById.get(String(a.teacher_id))?.name || `ID: ${a.teacher_id}`;
                  const subj = (subjects || []).find((s) => String(s.id) === String(a.subject_id));
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-bold text-slate-800">{tName}</td>
                      <td className="px-4 py-3 font-bold text-indigo-700">{a.class_name}</td>
                      <td className="px-4 py-3 text-slate-700">{subj?.report_label || subj?.name || '-'}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteAssignment(a.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white font-bold transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {subjectTeacherAssignments.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-slate-400">
                      Belum ada plotting guru mapel pada periode ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PENGATURAN RAPOR */}
      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-slate-800">Identitas Satuan Pendidikan &amp; Periode Aktif</h3>
            <p className="text-xs text-slate-500">Data ini otomatis dicetak pada sampul dan halaman pengesahan e-Rapor siswa.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Nama Sekolah</label>
              <input
                className={inputClass}
                placeholder="Contoh: SMA IT Rijalul God"
                value={settings.school_name || ''}
                onChange={(e) => setSettings({ ...settings, school_name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">NPSN</label>
              <input
                className={inputClass}
                placeholder="8 digit NPSN sekolah"
                value={settings.npsn || ''}
                onChange={(e) => setSettings({ ...settings, npsn: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Tahun Ajaran &amp; Semester</label>
              <div className="flex gap-2">
                <input
                  className={inputClass}
                  placeholder="2026/2027"
                  value={settings.academic_year || ''}
                  onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
                />
                <select
                  className={inputClass}
                  value={settings.semester || 'Ganjil'}
                  onChange={(e) => setSettings({ ...settings, semester: e.target.value })}
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Nama Kepala Sekolah</label>
              <input
                className={inputClass}
                placeholder="Nama lengkap beserta gelar"
                value={settings.principal_name || ''}
                onChange={(e) => setSettings({ ...settings, principal_name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">NIP / NUPTK Kepala Sekolah</label>
              <input
                className={inputClass}
                placeholder="Kosongkan jika tidak ada"
                value={settings.principal_nip || ''}
                onChange={(e) => setSettings({ ...settings, principal_nip: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Kota/Kabupaten &amp; Tanggal Rapor</label>
              <div className="flex gap-2">
                <input
                  className={inputClass}
                  placeholder="Contoh: Garut"
                  value={settings.city_name || ''}
                  onChange={(e) => setSettings({ ...settings, city_name: e.target.value })}
                />
                <input
                  type="date"
                  className={inputClass}
                  value={settings.report_date || ''}
                  onChange={(e) => setSettings({ ...settings, report_date: e.target.value })}
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100">
              <label className="block text-xs font-bold text-indigo-950 mb-1">
                Proporsi Bobot Nilai (Total = 100%)
              </label>
              <div className="grid grid-cols-3 gap-2 mt-1.5">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">SLM (%)</span>
                  <input
                    type="number"
                    className={inputClass}
                    value={settings.weight_slm ?? 40}
                    onChange={(e) => setSettings({ ...settings, weight_slm: e.target.value })}
                  />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">STS (%)</span>
                  <input
                    type="number"
                    className={inputClass}
                    value={settings.weight_sts ?? 30}
                    onChange={(e) => setSettings({ ...settings, weight_sts: e.target.value })}
                  />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">SAS (%)</span>
                  <input
                    type="number"
                    className={inputClass}
                    value={settings.weight_sas ?? 30}
                    onChange={(e) => setSettings({ ...settings, weight_sas: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Format Kegiatan Kokurikuler</label>
              <select
                className={inputClass}
                value={settings.cocurricular_mode || 'kokurikuler_2025'}
                onChange={(e) => setSettings({ ...settings, cocurricular_mode: e.target.value })}
              >
                <option value="kokurikuler_2025">Kokurikuler (Mulai TA 2025/2026)</option>
                <option value="p5">Projek P5</option>
              </select>
              <p className="text-[11px] text-slate-500 mt-1.5">Menentukan format lembar kokurikuler/P5 pada cetak rapor.</p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-center gap-2 text-xs font-semibold text-slate-700">
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded text-indigo-600"
                  checked={Boolean(settings.allow_teacher_input)}
                  onChange={(e) => setSettings({ ...settings, allow_teacher_input: e.target.checked })}
                />
                <span>Buka akses input nilai Guru Mapel</span>
              </label>
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded text-indigo-600"
                  checked={Boolean(settings.allow_homeroom_input)}
                  onChange={(e) => setSettings({ ...settings, allow_homeroom_input: e.target.checked })}
                />
                <span>Buka akses input Wali Kelas</span>
              </label>
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded text-indigo-600"
                  checked={Boolean(settings.allow_student_download)}
                  onChange={(e) => setSettings({ ...settings, allow_student_download: e.target.checked })}
                />
                <span>Izinkan Siswa melihat/unduh rapor</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm transition"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Rapor'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: MASTER SISWA & BIODATA RAPOR LENGKAP */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">
                  Import Massal Master Siswa &amp; Biodata Rapor (.xlsx)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Input banyak siswa sekaligus lewat Excel ke tabel <b>users</b> dan <b>report_student_profiles</b>. Template mencakup akun login (<b>nama</b>, <b>username</b>, <b>password</b>, <b>kelas</b>, <b>no_peserta</b>) serta biodata rapor (<b>nis</b>, <b>nisn</b>, <b>jenis_kelamin</b>, <b>tempat_lahir</b>, <b>tanggal_lahir</b>, <b>agama</b>, <b>status_dalam_keluarga</b>, <b>anak_ke</b>, <b>alamat_siswa</b>, <b>no_hp_siswa</b>, <b>sekolah_asal</b>, <b>diterima_di_kelas</b>, <b>tanggal_diterima</b>, data orang tua &amp; wali).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadStudentTemplate}
                className="px-3.5 py-2 rounded-xl border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Template Excel</span>
              </button>
              <label
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition ${
                  importingExcel
                    ? 'bg-emerald-400 cursor-wait'
                    : 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer'
                }`}
              >
                {importingExcel ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{importingExcel ? 'Mengimpor...' : 'Upload File Excel'}</span>
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  disabled={importingExcel}
                  onChange={handleImportStudentExcel}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <form
            onSubmit={handleSaveStudent}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-800">
                  {studentForm.id ? 'Edit Biodata Siswa Terpilih' : 'Input / Edit Biodata Satuan Siswa'}
                </h3>
                <p className="text-xs text-slate-500">
                  Digunakan untuk menambah atau melengkapi biodata Keterangan Tentang Diri Peserta Didik pada cetak rapor.
                </p>
              </div>
              {studentForm.id && (
                <button
                  type="button"
                  onClick={() => setStudentForm(INITIAL_STUDENT_FORM)}
                  className="text-xs font-bold text-rose-600 hover:underline"
                >
                  Batal Edit
                </button>
              )}
            </div>

            {/* BLOK A: AKUN & IDENTITAS DASAR */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                A. Akun Login &amp; Identitas Dasar
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Lengkap *</label>
                  <input
                    className={inputClass}
                    placeholder="Nama Lengkap Siswa *"
                    value={studentForm.name}
                    onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Username Login *</label>
                  <input
                    className={inputClass}
                    placeholder="Username Login *"
                    value={studentForm.username}
                    onChange={(e) => setStudentForm({ ...studentForm, username: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    {studentForm.id ? 'Password Baru (Opsional)' : 'Password Awal *'}
                  </label>
                  <input
                    type="password"
                    className={inputClass}
                    placeholder={studentForm.id ? 'Kosongkan jika tidak diubah' : 'Password Awal *'}
                    value={studentForm.password}
                    onChange={(e) => setStudentForm({ ...studentForm, password: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Kelas / Rombel</label>
                  <input
                    className={inputClass}
                    placeholder="Contoh: X-A"
                    value={studentForm.class_name}
                    onChange={(e) => setStudentForm({ ...studentForm, class_name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">NIS Sekolah</label>
                  <input
                    className={inputClass}
                    placeholder="NIS Sekolah"
                    value={studentForm.nis}
                    onChange={(e) => setStudentForm({ ...studentForm, nis: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">NISN Nasional</label>
                  <input
                    className={inputClass}
                    placeholder="NISN Nasional"
                    value={studentForm.nisn}
                    onChange={(e) => setStudentForm({ ...studentForm, nisn: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">No. Peserta</label>
                  <input
                    className={inputClass}
                    placeholder="Nomor peserta (opsional)"
                    value={studentForm.exam_number}
                    onChange={(e) => setStudentForm({ ...studentForm, exam_number: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Jenis Kelamin</label>
                  <select
                    className={inputClass}
                    value={studentForm.gender}
                    onChange={(e) => setStudentForm({ ...studentForm, gender: e.target.value })}
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* BLOK B: KELAHIRAN, ALAMAT & PENERIMAAN */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                B. Kelahiran, Alamat &amp; Riwayat Penerimaan
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Tempat Lahir</label>
                  <input
                    className={inputClass}
                    placeholder="Kota/Kabupaten lahir"
                    value={studentForm.birth_place}
                    onChange={(e) => setStudentForm({ ...studentForm, birth_place: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Lahir</label>
                  <input
                    type="date"
                    className={inputClass}
                    value={studentForm.birth_date}
                    onChange={(e) => setStudentForm({ ...studentForm, birth_date: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Agama</label>
                  <input
                    className={inputClass}
                    placeholder="Islam"
                    value={studentForm.religion}
                    onChange={(e) => setStudentForm({ ...studentForm, religion: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Status Keluarga</label>
                    <input
                      className={inputClass}
                      placeholder="Anak Kandung"
                      value={studentForm.family_status}
                      onChange={(e) => setStudentForm({ ...studentForm, family_status: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Anak Ke-</label>
                    <input
                      type="number"
                      min="1"
                      className={inputClass}
                      placeholder="1"
                      value={studentForm.child_order}
                      onChange={(e) => setStudentForm({ ...studentForm, child_order: e.target.value })}
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Alamat Peserta Didik</label>
                  <input
                    className={inputClass}
                    placeholder="Alamat lengkap tempat tinggal siswa"
                    value={studentForm.student_address}
                    onChange={(e) => setStudentForm({ ...studentForm, student_address: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">No. HP / Telepon Siswa</label>
                  <input
                    className={inputClass}
                    placeholder="08xxxxxxxxxx"
                    value={studentForm.student_phone}
                    onChange={(e) => setStudentForm({ ...studentForm, student_phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Sekolah Asal (SMP/MTs)</label>
                  <input
                    className={inputClass}
                    placeholder="Nama sekolah asal"
                    value={studentForm.previous_school}
                    onChange={(e) => setStudentForm({ ...studentForm, previous_school: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Diterima di Kelas</label>
                  <input
                    className={inputClass}
                    placeholder="Contoh: X-A"
                    value={studentForm.accepted_grade}
                    onChange={(e) => setStudentForm({ ...studentForm, accepted_grade: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Diterima</label>
                  <input
                    type="date"
                    className={inputClass}
                    value={studentForm.accepted_date}
                    onChange={(e) => setStudentForm({ ...studentForm, accepted_date: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">URL Foto Siswa (Opsional)</label>
                  <input
                    className={inputClass}
                    placeholder="https://..."
                    value={studentForm.photo_url}
                    onChange={(e) => setStudentForm({ ...studentForm, photo_url: e.target.value })}
                  />
                </div>
              </div>
            </div>

            {/* BLOK C: DATA ORANG TUA & WALI */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                C. Data Orang Tua &amp; Wali
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Ayah</label>
                  <input
                    className={inputClass}
                    placeholder="Nama lengkap ayah"
                    value={studentForm.father_name}
                    onChange={(e) => setStudentForm({ ...studentForm, father_name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Ibu</label>
                  <input
                    className={inputClass}
                    placeholder="Nama lengkap ibu"
                    value={studentForm.mother_name}
                    onChange={(e) => setStudentForm({ ...studentForm, mother_name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Pekerjaan Ayah</label>
                  <input
                    className={inputClass}
                    placeholder="Pekerjaan ayah"
                    value={studentForm.father_job}
                    onChange={(e) => setStudentForm({ ...studentForm, father_job: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Pekerjaan Ibu</label>
                  <input
                    className={inputClass}
                    placeholder="Pekerjaan ibu"
                    value={studentForm.mother_job}
                    onChange={(e) => setStudentForm({ ...studentForm, mother_job: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">No. HP Orang Tua</label>
                  <input
                    className={inputClass}
                    placeholder="08xxxxxxxxxx"
                    value={studentForm.parent_phone}
                    onChange={(e) => setStudentForm({ ...studentForm, parent_phone: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Alamat Orang Tua</label>
                  <input
                    className={inputClass}
                    placeholder="Kosongkan jika sama dengan alamat siswa"
                    value={studentForm.parent_address}
                    onChange={(e) => setStudentForm({ ...studentForm, parent_address: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Wali</label>
                  <input
                    className={inputClass}
                    placeholder="Nama wali (jika ada)"
                    value={studentForm.guardian_name}
                    onChange={(e) => setStudentForm({ ...studentForm, guardian_name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Pekerjaan Wali</label>
                  <input
                    className={inputClass}
                    placeholder="Pekerjaan wali"
                    value={studentForm.guardian_job}
                    onChange={(e) => setStudentForm({ ...studentForm, guardian_job: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">No. HP Wali</label>
                  <input
                    className={inputClass}
                    placeholder="No. HP wali"
                    value={studentForm.guardian_phone}
                    onChange={(e) => setStudentForm({ ...studentForm, guardian_phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Alamat Wali</label>
                  <input
                    className={inputClass}
                    placeholder="Alamat wali"
                    value={studentForm.guardian_address}
                    onChange={(e) => setStudentForm({ ...studentForm, guardian_address: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition"
              >
                <Plus className="h-4 w-4" />
                <span>{saving ? 'Menyimpan...' : studentForm.id ? 'Simpan Perubahan Siswa' : 'Tambah Siswa'}</span>
              </button>
            </div>
          </form>

          {/* FILTER & PENCARIAN MASTER SISWA */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <select
                value={studentFilterClass}
                onChange={(e) => setStudentFilterClass(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700"
              >
                <option value="">Semua Kelas</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Cari nama, NIS, NISN, username, orang tua, atau sekolah asal..."
                className={`${inputClass} max-w-md`}
              />
            </div>

            <div className="text-xs text-slate-500">
              Menampilkan <b>{filteredStudents.length}</b> dari <b>{students.length}</b> siswa
            </div>
          </div>

          <div className="bg-white overflow-x-auto rounded-2xl border border-slate-200/80 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nama Lengkap</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">NIS / NISN</th>
                  <th className="px-4 py-3">L/P &amp; TTL</th>
                  <th className="px-4 py-3">Orang Tua / Asal</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => {
                  const p = s.profile || {};
                  const ttlText = [p.birth_place, p.birth_date].filter(Boolean).join(', ');
                  const ortuText = [p.father_name, p.mother_name].filter(Boolean).join(' / ');
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-bold text-slate-800">{s.name}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{s.username}</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold">
                          {s.class_name || '-'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {p.nis || '-'} / {p.nisn || '-'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <span className="font-semibold">{p.gender || '-'}</span>
                        {ttlText ? ` • ${ttlText}` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{ortuText || '-'}</div>
                        {p.previous_school && (
                          <div className="text-[11px] text-slate-400">Asal: {p.previous_school}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEditStudentRow(s)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white font-bold transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleDeleteStudent(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white font-bold transition disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!filteredStudents.length && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      Belum ada data master siswa yang cocok. Silakan download template Excel lalu upload banyak siswa sekaligus atau tambahkan di atas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: WALI KELAS */}
      {activeTab === 'homerooms' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveHomeroom}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4"
          >
            <div>
              <h3 className="text-sm font-extrabold text-slate-800">Penugasan Wali Kelas per Rombel</h3>
              <p className="text-xs text-slate-500">Hubungkan kelas dengan akun guru agar guru dapat mengakses menu Wali Kelas &amp; P5.</p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Kelas *</label>
                <input
                  className={inputClass}
                  placeholder="Contoh: X-A"
                  value={homeroomForm.class_name ?? ''}
                  onChange={(e) => setHomeroomForm({ ...homeroomForm, class_name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Fase Kurikulum</label>
                <input
                  className={inputClass}
                  placeholder="Fase E / Fase F"
                  value={homeroomForm.phase ?? ''}
                  onChange={(e) => setHomeroomForm({ ...homeroomForm, phase: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Pilih Akun Guru</label>
                <select
                  className={inputClass}
                  value={homeroomForm.teacher_id ?? ''}
                  onChange={(e) => {
                    const selected = teachers.find((t) => String(t.id) === e.target.value);
                    setHomeroomForm({
                      ...homeroomForm,
                      teacher_id: e.target.value,
                      teacher_name: selected ? selected.name : homeroomForm.teacher_name,
                    });
                  }}
                >
                  <option value="">-- Pilih Akun Guru --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Tercetak di Rapor *</label>
                <input
                  className={inputClass}
                  placeholder="Nama lengkap &amp; gelar"
                  value={homeroomForm.teacher_name ?? ''}
                  onChange={(e) => setHomeroomForm({ ...homeroomForm, teacher_name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">NIP / NIY &amp; Simpan</label>
                <div className="flex gap-2">
                  <input
                    className={inputClass}
                    placeholder="NIP/NIY (opsional)"
                    value={homeroomForm.teacher_nip ?? ''}
                    onChange={(e) => setHomeroomForm({ ...homeroomForm, teacher_nip: e.target.value })}
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 shrink-0 shadow-xs transition"
                  >
                    Simpan
                  </button>
                </div>
              </div>
            </div>
          </form>

          <div className="bg-white overflow-x-auto rounded-2xl border border-slate-200/80 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Fase</th>
                  <th className="px-4 py-3">Wali Kelas</th>
                  <th className="px-4 py-3">NIP/NIY</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {homerooms.map((hr) => (
                  <tr key={hr.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-bold text-indigo-700">{hr.class_name}</td>
                    <td className="px-4 py-3">{hr.phase || '-'}</td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{hr.teacher_name}</td>
                    <td className="px-4 py-3 text-slate-600">{hr.teacher_nip || '-'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setHomeroomForm({
                            id: hr.id,
                            class_name: hr.class_name ?? '',
                            phase: hr.phase ?? 'Fase E',
                            teacher_id: hr.teacher_id ?? '',
                            teacher_name: hr.teacher_name ?? '',
                            teacher_nip: hr.teacher_nip ?? '',
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white font-bold transition"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {!homerooms.length && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      Belum ada data wali kelas terdaftar.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: MAPEL & MAPPING RAPOR */}
      {activeTab === 'subjects' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveSubject}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">
                  {subjectForm.id ? 'Edit Pengaturan Mata Pelajaran' : 'Tambah & Pemetaan Mata Pelajaran Rapor'}
                </h3>
                <p className="text-xs text-slate-500">
                  Setiap kolom memiliki keterangan fungsi agar urutan, pengelompokan, KKTP, kelas aktif mulok, dan penggabungan nilai di e-Rapor sesuai standar dinas.
                </p>
              </div>
              {subjectForm.id && (
                <button
                  type="button"
                  onClick={() => resetSubjectForm((subjects.length || 0) + 1)}
                  className="text-xs font-bold text-rose-600 hover:underline"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  1. Kode Mapel <span className="text-rose-500">*</span>
                </label>
                <input
                  className={inputClass}
                  placeholder="Contoh: KIM-X atau MTK"
                  value={subjectForm.code ?? ''}
                  onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Kode unik singkat identitas mata pelajaran di database &amp; template Excel.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  2. Nama Mapel (Input Guru) <span className="text-rose-500">*</span>
                </label>
                <input
                  className={inputClass}
                  placeholder="Contoh: Kimia"
                  value={subjectForm.name ?? ''}
                  onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Nama mapel yang dipilih guru pada halaman <b>Input Rapor &amp; TP</b>.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  3. Nama Tercetak di Rapor
                </label>
                <input
                  className={inputClass}
                  placeholder="Kosongkan jika sama dengan Nama Mapel"
                  value={subjectForm.report_label ?? ''}
                  onChange={(e) => setSubjectForm({ ...subjectForm, report_label: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Nama resmi yang dicetak pada tabel nilai PDF e-Rapor Dinas siswa.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  4. Kelompok Rapor
                </label>
                <select
                  className={inputClass}
                  value={subjectForm.report_group ?? 'Umum'}
                  onChange={(e) =>
                    setSubjectForm({
                      ...subjectForm,
                      report_group: e.target.value,
                      subject_group: e.target.value,
                    })
                  }
                >
                  <option value="Umum">A. Kelompok Mata Pelajaran Umum</option>
                  <option value="Pilihan">B. Kelompok Mata Pelajaran Pilihan</option>
                  <option value="Muatan Lokal">C. Muatan Lokal</option>
                </select>
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Menentukan bagian pengelompokan mapel di lembaran cetak rapor &amp; leger.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  5. Nomor Urut di Rapor
                </label>
                <input
                  type="number"
                  min="1"
                  className={inputClass}
                  placeholder="1, 2, 3..."
                  value={subjectForm.report_sort_order ?? 1}
                  onChange={(e) => setSubjectForm({ ...subjectForm, report_sort_order: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Angka urutan baris mapel saat dicetak (angka kecil tampil lebih atas).
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  6. Nilai KKTP (Ketuntasan)
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  className={inputClass}
                  placeholder="75"
                  value={subjectForm.kktp ?? 75}
                  onChange={(e) => setSubjectForm({ ...subjectForm, kktp: e.target.value })}
                />
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Batas minimal ketercapaian tujuan pembelajaran (nilai di bawah KKTP ditandai merah).
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  7. Mapping Penggabungan Nilai
                </label>
                <select
                  className={inputClass}
                  value={subjectForm.merged_into_subject_id || ''}
                  onChange={(e) =>
                    setSubjectForm({ ...subjectForm, merged_into_subject_id: e.target.value })
                  }
                >
                  <option value="">Tampil Mandiri (Tidak Digabung)</option>
                  {subjects
                    .filter((s) => s.id !== subjectForm.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        Gabung ke: {s.report_label || s.name}
                      </option>
                    ))}
                </select>
                <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                  Pilih mapel induk jika nilai mapel ini dirata-rata ke 1 mapel rapor (misal: Fisika/Kimia/Biologi ke IPA).
                </p>
              </div>

              <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-100 flex flex-col justify-between">
                <div>
                  <span className="block text-xs font-bold text-indigo-950 mb-1">8. Simpan Konfigurasi</span>
                  <p className="text-[11px] leading-snug text-slate-600">
                    Pastikan kode, kelompok, kelas aktif, dan urutan sudah benar sebelum menyimpan.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 shadow-xs transition"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{subjectForm.id ? 'Update Mapel' : 'Simpan Mapel'}</span>
                </button>
              </div>
            </div>

            {/* BLOK PEMILIHAN KELAS KHUSUS (UNTUK MULOK / MAPEL TERTENTU) */}
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-800">
                    9. Target Kelas Aktif ({currentSubjectClasses.length === 0 ? 'Semua Kelas' : `${currentSubjectClasses.length} Kelas Dipilih`})
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Kosongkan / lepas semua pilihan jika mapel berlaku untuk seluruh kelas. Centang kelas tertentu saja untuk <b>mapel mulok khusus</b> yang tidak ada di semua kelas.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {classGradePrefixes.map((prefix) => (
                    <button
                      key={prefix}
                      type="button"
                      onClick={() => handleToggleSubjectPrefix(prefix)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
                    >
                      <Layers className="h-3 w-3" />
                      <span>Kelas {prefix}</span>
                    </button>
                  ))}

                  {currentSubjectClasses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSubjectForm((prev) => ({ ...prev, target_classes: [] }))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:text-rose-600"
                    >
                      <span>Bebaskan (Semua Kelas)</span>
                    </button>
                  )}
                </div>
              </div>

              {allKnownClassesForSubject.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {allKnownClassesForSubject.map((cls) => {
                    const activeCls = currentSubjectClasses.includes(cls);
                    return (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => toggleSubjectTargetClass(cls)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          activeCls
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {cls}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <input
                  type="text"
                  className={`${inputClass} flex-1 min-w-[220px] uppercase`}
                  placeholder="Tambah kelas khusus pisah koma (misal: X-A, XI-IPS-1)"
                  value={customSubjectClassInput}
                  onChange={(e) => setCustomSubjectClassInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomSubjectClasses();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddCustomSubjectClasses}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  + Tambah Kelas
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white overflow-x-auto rounded-2xl border border-slate-200/80 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 w-14 text-center">Urut</th>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Mapel Input</th>
                  <th className="px-4 py-3">Label Cetak Rapor</th>
                  <th className="px-4 py-3">Kelompok</th>
                  <th className="px-4 py-3">Kelas Aktif</th>
                  <th className="px-4 py-3 text-center">KKTP</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((subj) => {
                  const allowedCls = getSubjectAllowedClasses(subj);
                  return (
                    <tr key={subj.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 text-center font-bold text-slate-500">
                        {subj.report_sort_order ?? '-'}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-indigo-700">{subj.code}</td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{subj.name}</td>
                      <td className="px-4 py-3 text-slate-700">{subj.report_label || subj.name}</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                          {subj.report_group || subj.subject_group}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {allowedCls.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {allowedCls.map((c) => (
                              <span
                                key={c}
                                className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold text-[11px]"
                              >
                                {c}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium">Semua Kelas</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center font-bold">{subj.kktp ?? 75}</td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSubjectForm({
                              id: subj.id,
                              code: subj.code ?? '',
                              name: subj.name ?? '',
                              report_label: subj.report_label ?? '',
                              subject_group: subj.subject_group ?? 'Umum',
                              report_group: subj.report_group ?? subj.subject_group ?? 'Umum',
                              report_sort_order: subj.report_sort_order ?? 1,
                              target_grades: subj.target_grades ?? 'X,XI,XII',
                              target_classes: getSubjectAllowedClasses(subj),
                              kktp: subj.kktp ?? 75,
                              merged_into_subject_id: subj.merged_into_subject_id ?? '',
                              is_active: subj.is_active !== false,
                            });
                            setCustomSubjectClassInput('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white font-bold transition"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleDeleteSubject(subj)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white font-bold transition disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!subjects.length && (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-400">
                      Belum ada mata pelajaran terdaftar.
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
