import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Printer,
  FileSpreadsheet,
  BookOpen,
  ClipboardCheck,
  Sparkles,
  UserCheck,
  SlidersHorizontal,
  Layers,
  PenLine,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabase';

const DOC_TYPES = [
  {
    id: 'dokumen_pelengkap',
    label: 'Dokumen Pelengkap',
    shortDesc: 'Sampul rapor, keterangan tentang diri peserta didik (1–17), serta keterangan pindah sekolah',
    icon: ClipboardCheck,
  },
  {
    id: 'nilai_rapor',
    label: 'Laporan Hasil Belajar (Rapor)',
    shortDesc: 'Format 4 kolom (No, Mata Pelajaran, Nilai, Capaian Kompetensi), Ekstrakurikuler, Catatan Wali Kelas, Ketidakhadiran & TTD',
    icon: BookOpen,
  },
  {
    id: 'kokurikuler',
    label: 'Kokurikuler / Projek',
    shortDesc: 'Rapor Projek / Kokurikuler: deskripsi projek, matriks capaian (MB/SB/BSH/SAB), catatan & TTD',
    icon: Sparkles,
  },
];

// Struktur Pengelompokan sesuai format gambar referensi (Kelompok A, B, C)
const SUBJECT_GROUPS = [
  {
    id: 'kelompok_a',
    parentHeader: null,
    label: 'Kelompok A (Umum)',
  },
  {
    id: 'kelompok_b',
    parentHeader: null,
    label: 'Kelompok B (Umum)',
  },
  {
    id: 'kelompok_c',
    parentHeader: null,
    label: 'Kelompok C (Peminatan)',
  },
];

// Urutan prioritas mata pelajaran di dalam masing-masing kelompok
const SUBJECT_ORDER_PRIORITY = [
  // Kelompok A (Umum)
  { group: 'kelompok_a', order: 1, keywords: ['pendidikan agama', 'pai', 'agama islam'] },
  { group: 'kelompok_a', order: 2, keywords: ['pendidikan pancasila', 'pkn', 'ppkn'] },
  { group: 'kelompok_a', order: 3, keywords: ['bahasa indonesia', 'bind', 'b indo', 'b. indo'] },
  { group: 'kelompok_a', order: 4, keywords: ['matematika', 'mtk'] },
  { group: 'kelompok_a', order: 5, keywords: ['geografi'] },
  { group: 'kelompok_a', order: 6, keywords: ['bahasa inggris', 'bahasa inggrs', 'bing', 'b inggris', 'b. inggris'] },
  { group: 'kelompok_a', order: 7, keywords: ['pendidikan jasmani', 'pjok', 'penjas', 'olahraga'] },

  // Kelompok B (Umum)
  { group: 'kelompok_b', order: 1, keywords: ['seni budaya', 'seni dan budaya', 'sbk'] },
  { group: 'kelompok_b', order: 2, keywords: ['ekonomi'] },
  { group: 'kelompok_b', order: 3, keywords: ['sejarah'] },
  { group: 'kelompok_b', order: 4, keywords: ['sosiologi'] },
  { group: 'kelompok_b', order: 5, keywords: ['akuntansi'] },
  { group: 'kelompok_b', order: 6, keywords: ['prakarya', 'kewirausahaan', 'pkwu'] },
  { group: 'kelompok_b', order: 7, keywords: ['informatika', 'tik', 'teknologi informasi'] },

  // Kelompok C (Peminatan)
  { group: 'kelompok_c', order: 1, keywords: ['bahasa arab', 'arab'] },
  { group: 'kelompok_c', order: 2, keywords: ['bahasa jawa', 'bahasa sunda', 'sunda', 'mulok', 'muatan lokal', 'bahasa daerah'] },
  { group: 'kelompok_c', order: 3, keywords: ['biologi'] },
  { group: 'kelompok_c', order: 4, keywords: ['fisika'] },
  { group: 'kelompok_c', order: 5, keywords: ['kimia'] },
  { group: 'kelompok_c', order: 6, keywords: ['sosiologi dakwah', 'dakwah', 'nahwu', 'shorof', 'fiqih', 'tahfidz'] },
];

const SUBJECT_ALIAS_GROUPS = [
  ['pkn', 'ppkn', 'pendidikan pancasila', 'pendidikan pancasila dan kewarganegaraan'],
  ['pai', 'pendidikan agama islam', 'agama islam', 'pendidikan agama dan budi pekerti'],
  ['bind', 'b. indo', 'b indo', 'bahasa indonesia'],
  ['bing', 'b. inggris', 'b inggris', 'bahasa inggris', 'bahasa inggrs'],
  ['mtk', 'matematika'],
  [
    'penjas',
    'pjok',
    'pendidikan jasmani',
    'pendidikan jasmani dan olahraga',
    'pendidikan jasmani olahraga dan kesehatan',
    'pendidikan jasmani dan kesehatan',
    'olahraga',
  ],
  ['sbk', 'seni budaya', 'seni dan budaya'],
  ['tik', 'informatika', 'teknologi informasi dan komunikasi', 'tik informatika', 'informatika tik'],
  ['bahasa sunda', 'b sunda', 'b. sunda', 'sunda', 'bahasa daerah'],
  ['sejarah', 'sejarah indonesia'],
  ['prakarya', 'prakarya dan kewirausahaan', 'pkwu'],
];

function normalizeTargetClassesList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .flatMap((item) => String(item ?? '').split(','))
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return normalizeTargetClassesList(parsed);
        }
      } catch {
        // fallback ke split koma
      }
    }
    return trimmed
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
  }
  return [];
}

function isSubjectAllowedForClass(subj, className) {
  const cls = String(className || '').trim().toUpperCase();
  if (!cls || cls === 'ALL') return true;
  const targets = normalizeTargetClassesList(subj?.target_classes);
  if (targets.length === 0) return true;
  if (targets.includes(cls)) return true;
  const compactCls = cls.replace(/[^A-Z0-9]/g, '');
  return targets.some((t) => t.replace(/[^A-Z0-9]/g, '') === compactCls);
}

function canonicalSubjectKey(name) {
  const cleaned = String(name || '')
    .toLowerCase()
    .replace(/\((muatan lokal|mulok|wajib|pilihan|peminatan|umum|lanjutan|tingkat lanjut)\)/gi, ' ')
    .replace(/\b(muatan lokal|mulok|wajib|pilihan|peminatan|umum|lanjutan|tingkat lanjut)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  for (let i = 0; i < SUBJECT_ALIAS_GROUPS.length; i += 1) {
    if (SUBJECT_ALIAS_GROUPS[i].includes(cleaned)) {
      return `alias_${i}`;
    }
  }

  if (
    cleaned === 'pjok' ||
    cleaned === 'penjas' ||
    cleaned.startsWith('pendidikan jasmani') ||
    cleaned.includes('jasmani olahraga') ||
    cleaned.includes('jasmani dan kesehatan')
  ) {
    return 'alias_5';
  }

  return cleaned;
}

function isFormalSubjectLabel(label) {
  const clean = String(label || '').trim();
  if (!clean) return false;
  return !/^(pjok|penjas|pkn|pai|bind|bing|mtk|sbk|tik)$/i.test(clean);
}

function choosePreferredSubjectLabel(existingLabel, candidateLabel, hasCandidateScore = false, hasExistingScore = false) {
  if (!existingLabel) return candidateLabel;
  if (!candidateLabel) return existingLabel;
  if (hasCandidateScore && !hasExistingScore) return candidateLabel;
  if (hasExistingScore && !hasCandidateScore) return existingLabel;

  const existingFormal = isFormalSubjectLabel(existingLabel);
  const candidateFormal = isFormalSubjectLabel(candidateLabel);
  if (candidateFormal && !existingFormal) return candidateLabel;
  if (existingFormal && !candidateFormal) return existingLabel;

  if (candidateLabel.length > existingLabel.length) return candidateLabel;
  return existingLabel;
}

function matchSubjectRule(subjectName) {
  const s = String(subjectName || '').trim().toLowerCase();
  if (s.includes('sosiologi dakwah')) {
    return { group: 'kelompok_c', order: 6 };
  }
  for (const rule of SUBJECT_ORDER_PRIORITY) {
    if (rule.keywords.some((kw) => s.includes(kw))) {
      return { group: rule.group, order: rule.order };
    }
  }
  return { group: 'kelompok_c', order: 99 };
}

function inferSubjectGroup(subjectName) {
  return matchSubjectRule(subjectName).group;
}

function getSubjectOrderWeight(subjectName) {
  return matchSubjectRule(subjectName).order;
}

function cleanDeskripsiText(rawText) {
  return String(rawText || '')
    .replace(/\s*\(TP\s*TP-\d+\)/gi, '')
    .replace(/\s*\(TP-\d+\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDeskripsiWithArabicHtml(rawText) {
  const cleaned = cleanDeskripsiText(rawText);
  const escaped = escapeHtml(cleaned);
  return escaped.replace(
    /([\u0600-\u06FF]+(?:\s+[\u0600-\u06FF]+)*)/g,
    '<span class="arabic-text">$1</span>'
  );
}

function getPredicateLetter(score, kkm = 65) {
  const n = Number(score);
  const k = Number(kkm) || 65;
  if (!Number.isFinite(n)) return '-';
  if (n >= 88) return 'A';
  if (n >= 76) return 'B';
  if (n >= k) return 'C';
  return 'D';
}

function getPredicateShort(score, kktp = 65) {
  const n = Number(score);
  if (!Number.isFinite(n)) return '-';
  if (n >= 88) return 'Sangat Baik';
  if (n >= 76) return 'Baik';
  if (n >= kktp) return 'Cukup';
  return 'Perlu Bimbingan';
}

function getCapaianDeskripsi(subject, score, kktp = 65) {
  const n = Number(score);
  const subj = subject || 'mata pelajaran';
  if (!Number.isFinite(n)) {
    return `Belum terdapat capaian kompetensi pada mata pelajaran ${subj}.`;
  }
  if (n >= 88) {
    return `Sangat Baik dalam memahami dan menerapkan konsep ${subj} secara mandiri dan konsisten.`;
  }
  if (n >= 76) {
    return `Baik dalam memahami, mengolah, dan menerapkan materi ${subj} pada berbagai permasalahan.`;
  }
  if (n >= kktp) {
    return `Cukup dalam memahami materi pokok ${subj}; perlu penguatan lanjutan pada beberapa bahasan tertentu.`;
  }
  return `Perlu bimbingan dan pendampingan terarah untuk mencapai kompetensi dasar pada mata pelajaran ${subj}.`;
}

function resolveTeacherDescription(gradeRecord, subjectName, score, kktp = 65) {
  if (gradeRecord) {
    const directDesc = cleanDeskripsiText(gradeRecord.competency_desc || '');
    if (directDesc) return directDesc;

    const highText = cleanDeskripsiText(gradeRecord.highest_desc || '');
    const lowText = cleanDeskripsiText(gradeRecord.lowest_desc || '');
    if (highText || lowText) {
      const subjLabel = subjectName ? ` mata pelajaran ${subjectName}` : '';
      if (highText && lowText) {
        return `Pada${subjLabel}, peserta didik ${highText.replace(/\.$/, '')}; namun ${lowText.charAt(0).toLowerCase()}${lowText.slice(1)}`;
      }
      return `Pada${subjLabel}, peserta didik ${(highText || lowText).charAt(0).toLowerCase()}${(highText || lowText).slice(1)}`;
    }
  }
  return getCapaianDeskripsi(subjectName, score, kktp);
}

function generateCatatanWaliKelas({
  nama,
  sakit = 0,
  izin = 0,
  alpha = 0,
  rataRata = 0,
  batasBimbingan = 65,
}) {
  const cleanName = String(nama || 'Peserta didik').trim();
  const totalAlpha = Number(alpha) || 0;
  const totalSakit = Number(sakit) || 0;
  const totalIzin = Number(izin) || 0;
  const totalTidakHadir = totalAlpha + totalSakit + totalIzin;
  const avg = Number(rataRata);
  const hasAvg = Number.isFinite(avg);

  const seed = cleanName
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  const pick = (list) => list[seed % list.length];

  let bagianNilai;
  if (!hasAvg) {
    bagianNilai = pick([
      `${cleanName} menunjukkan perkembangan belajar yang cukup baik selama semester ini`,
      `${cleanName} mampu mengikuti proses pembelajaran dengan baik pada semester ini`,
    ]);
  } else if (avg >= 85) {
    bagianNilai = pick([
      `${cleanName} menunjukkan capaian belajar yang sangat baik selama semester ini`,
      `Prestasi akademik ${cleanName} tergolong sangat baik dan konsisten sepanjang semester`,
    ]);
  } else if (avg >= batasBimbingan) {
    bagianNilai = pick([
      `${cleanName} menunjukkan perkembangan belajar yang cukup baik selama semester ini`,
      `${cleanName} mampu mengikuti pembelajaran dengan baik pada semester ini`,
    ]);
  } else {
    bagianNilai = pick([
      `${cleanName} masih memerlukan pendampingan akademik pada beberapa mata pelajaran`,
      `Capaian belajar ${cleanName} perlu ditingkatkan lagi melalui bimbingan dan latihan rutin`,
    ]);
  }

  let bagianAbsen;
  if (totalAlpha >= 10) {
    bagianAbsen = pick([
      `Namun, catatan alpha mencapai ${totalAlpha} hari sehingga perlu evaluasi kedisiplinan dan komunikasi intensif dengan orang tua.`,
      `Perlu perhatian serius karena terdapat ${totalAlpha} hari alpha; diharapkan kedisiplinan kehadiran segera diperbaiki.`,
    ]);
  } else if (totalAlpha >= 4) {
    bagianAbsen = pick([
      `Namun, terdapat ${totalAlpha} hari alpha yang perlu ditertibkan agar tidak menghambat ketuntasan belajar.`,
      `Catatan alpha sebanyak ${totalAlpha} hari menjadi perhatian utama untuk segera diperbaiki pada semester berikutnya.`,
    ]);
  } else if (totalAlpha >= 1) {
    bagianAbsen = pick([
      `Terdapat ${totalAlpha} hari alpha; tingkatkan kedisiplinan agar kehadiran semakin optimal.`,
      `Perlu memperhatikan ${totalAlpha} hari alpha agar kebiasaan hadir tepat waktu terus terjaga.`,
    ]);
  } else if (totalTidakHadir === 0) {
    bagianAbsen = pick([
      `Tingkat kehadiran sangat baik (tanpa ketidakhadiran) dan patut dipertahankan.`,
      `Kehadiran penuh tanpa absen menunjukkan komitmen belajar yang sangat baik.`,
    ]);
  } else {
    const rincian = [];
    if (totalSakit > 0) rincian.push(`sakit ${totalSakit} hari`);
    if (totalIzin > 0) rincian.push(`izin ${totalIzin} hari`);
    bagianAbsen = pick([
      `Ketidakhadiran hanya berupa ${rincian.join(' dan ')} tanpa alpha; tingkatkan konsistensi belajar ke depan.`,
      `Secara umum kehadiran cukup baik (${rincian.join(', ')}, alpha 0 hari); pertahankan semangat belajar.`,
    ]);
  }

  return `${bagianNilai}. ${bagianAbsen}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function clampScore(val) {
  return Number(Math.min(100, Math.max(0, val)).toFixed(2));
}

function parseScoreNumber(val) {
  if (val === '' || val === null || val === undefined) return NaN;
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  const normalized = String(val).trim().replace(',', '.');
  if (!normalized) return NaN;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

function isValidNumber(val) {
  return Number.isFinite(parseScoreNumber(val));
}

function getStudentIdentityKeys(stu) {
  if (!stu || typeof stu !== 'object') return [];
  const rawKeys = [stu.id, stu.username, stu.nis, stu.nisn];
  const unique = new Set();
  rawKeys.forEach((v) => {
    const trimmed = String(v ?? '').trim();
    if (trimmed) {
      unique.add(trimmed);
      unique.add(trimmed.toLowerCase());
    }
  });
  return Array.from(unique);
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

function formatBirthPlaceDate(stu) {
  const ttlRaw = pickFirstNonEmpty(stu, [
    'birth_place_date',
    'ttl',
    'tempat_tanggal_lahir',
    'place_and_date_of_birth',
  ]);
  if (ttlRaw) return ttlRaw;

  const place = pickFirstNonEmpty(stu, ['birth_place', 'tempat_lahir', 'pob']);
  const dateVal = pickFirstNonEmpty(stu, ['birth_date', 'tanggal_lahir', 'dob']);

  if (place && dateVal) return `${place}, ${dateVal}`;
  if (place) return `${place}, -`;
  if (dateVal) return `- , ${dateVal}`;
  return '';
}

function formatGenderLabel(stu) {
  const raw = pickFirstNonEmpty(stu, ['gender', 'jenis_kelamin', 'sex']);
  if (!raw) return '';
  const low = raw.toLowerCase();
  if (low === 'l' || low === 'lk' || low === 'laki-laki' || low === 'laki laki' || low === 'male') {
    return 'Laki-laki';
  }
  if (low === 'p' || low === 'pr' || low === 'perempuan' || low === 'wanita' || low === 'female') {
    return 'Perempuan';
  }
  return raw;
}

function extractStudentBiodata(rawStu, fallbackSchoolYear = '2026/2027', prof = null) {
  const stu = {
    ...(prof && typeof prof === 'object' ? prof : {}),
    ...(rawStu && typeof rawStu === 'object' ? rawStu : {}),
  };
  if (prof && typeof prof === 'object') {
    Object.keys(prof).forEach((k) => {
      const pVal = prof[k];
      const sVal = rawStu?.[k];
      const sEmpty = sVal === null || sVal === undefined || String(sVal).trim() === '';
      const pHas = pVal !== null && pVal !== undefined && String(pVal).trim() !== '';
      if (sEmpty && pHas) {
        stu[k] = pVal;
      }
    });
  }
  const fullName = pickFirstNonEmpty(stu, ['name', 'full_name', 'nama_lengkap']);
  const nis = pickFirstNonEmpty(stu, ['nis', 'student_nis']);
  const nisn = pickFirstNonEmpty(stu, ['nisn', 'student_nisn']);
  const username = pickFirstNonEmpty(stu, ['username']);
  const combinedNisNisn =
    nis && nisn
      ? `${nis} / ${nisn}`
      : nisn || nis || username || '-';

  const birthPlaceDate = formatBirthPlaceDate(stu);
  const gender = formatGenderLabel(stu);
  const religion = pickFirstNonEmpty(stu, ['religion', 'agama']);
  const familyStatus = pickFirstNonEmpty(stu, ['family_status', 'status_dalam_keluarga', 'status_keluarga']);
  const childOrder = pickFirstNonEmpty(stu, ['child_order', 'anak_ke', 'birth_order']);
  const studentAddress = pickFirstNonEmpty(stu, ['address', 'alamat', 'alamat_siswa', 'alamat_peserta_didik']);
  const homePhone = pickFirstNonEmpty(stu, ['phone', 'home_phone', 'no_hp', 'telepon', 'nomor_telepon_rumah']);
  const previousSchool = pickFirstNonEmpty(stu, [
    'previous_school',
    'sekolah_asal',
    'asal_sekolah',
    'smp_asal',
  ]);
  const acceptedClass = pickFirstNonEmpty(stu, [
    'accepted_class',
    'diterima_di_kelas',
    'entry_class',
    'class_name',
  ]);
  const acceptedDate = pickFirstNonEmpty(stu, [
    'accepted_date',
    'diterima_pada_tanggal',
    'entry_date',
    'tanggal_diterima',
  ]);
  const fatherName = pickFirstNonEmpty(stu, ['father_name', 'nama_ayah', 'ayah_nama']);
  const motherName = pickFirstNonEmpty(stu, ['mother_name', 'nama_ibu', 'ibu_nama']);
  const parentAddress = pickFirstNonEmpty(stu, [
    'parent_address',
    'alamat_orang_tua',
    'alamat_ortu',
  ]);
  const parentPhone = pickFirstNonEmpty(stu, [
    'parent_phone',
    'no_hp_ortu',
    'telepon_orang_tua',
    'nomor_telepon_orang_tua',
  ]);
  const fatherJob = pickFirstNonEmpty(stu, ['father_job', 'pekerjaan_ayah', 'ayah_pekerjaan']);
  const motherJob = pickFirstNonEmpty(stu, ['mother_job', 'pekerjaan_ibu', 'ibu_pekerjaan']);
  const guardianName = pickFirstNonEmpty(stu, ['guardian_name', 'nama_wali', 'wali_nama']);
  const guardianAddress = pickFirstNonEmpty(stu, ['guardian_address', 'alamat_wali']);
  const guardianPhone = pickFirstNonEmpty(stu, ['guardian_phone', 'telepon_wali', 'no_hp_wali']);
  const guardianJob = pickFirstNonEmpty(stu, ['guardian_job', 'pekerjaan_wali']);
  const photoUrl = pickFirstNonEmpty(stu, ['photo_url', 'avatar_url', 'foto_url']);
  const examNumber = pickFirstNonEmpty(stu, ['exam_number', 'no_peserta']);

  return {
    fullName,
    nis: nis || '-',
    nisn: nisn || username || '-',
    combinedNisNisn,
    birthPlaceDate,
    gender,
    religion,
    familyStatus,
    childOrder,
    studentAddress,
    homePhone,
    previousSchool,
    acceptedClass,
    acceptedDate,
    fatherName,
    motherName,
    parentAddress,
    parentPhone,
    fatherJob,
    motherJob,
    guardianName,
    guardianAddress,
    guardianPhone,
    guardianJob,
    photoUrl,
    examNumber: examNumber || '-',
    schoolYear: fallbackSchoolYear,
  };
}

export default function ERaporDinasPanel({
  currentUser = {},
  users = [],
  exams = [],
  submissions = [],
  showToast = () => {},
  initialView = 'cetak_rapor',
}) {
  const [viewMode] = useState(initialView || 'cetak_rapor');
  const [docType, setDocType] = useState('nilai_rapor');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('ALL');

  const [showAdvancedConfig, setShowAdvancedConfig] = useState(false);
  const [showSubjectGrouping, setShowSubjectGrouping] = useState(false);
  const [showGradeAdjustment, setShowGradeAdjustment] = useState(false);

  const [subjectGroupOverrides, setSubjectGroupOverrides] = useState({});
  const [gradeAdjustmentsMap, setGradeAdjustmentsMap] = useState({});
  const [activeEditorStudentId, setActiveEditorStudentId] = useState('');

  const [reportSubjectsById, setReportSubjectsById] = useState(new Map());
  const [reportSubjectsAliasMap, setReportSubjectsAliasMap] = useState(new Map());
  const [reportGradesList, setReportGradesList] = useState([]);
  const [reportHomeroomRecordsList, setReportHomeroomRecordsList] = useState([]);
  const [studentProfilesList, setStudentProfilesList] = useState([]);

  const [schoolName, setSchoolName] = useState('SMA IT RIJALUL GOD');
  const [npsn, setNpsn] = useState('-');
  const [schoolAddress, setSchoolAddress] = useState('Kabupaten Garut, Jawa Barat');
  const [semesterLabel, setSemesterLabel] = useState('1 (Ganjil)');
  const [schoolYear, setSchoolYear] = useState('2026/2027');
  const [faseLabel, setFaseLabel] = useState('E');
  const [kktpValue, setKktpValue] = useState(65);
  const [ketKenaikan, setKetKenaikan] = useState('Naik ke kelas XI');
  const [titimangsa, setTitimangsa] = useState('Garut, 05 Desember 2026');

  const [principalName, setPrincipalName] = useState('Kepala Sekolah');
  const [principalNip, setPrincipalNip] = useState('-');
  const [homeroomName, setHomeroomName] = useState(currentUser?.name || 'Wali Kelas');
  const [homeroomNip, setHomeroomNip] = useState('-');

  const [kokurikulerTitle, setKokurikulerTitle] = useState(
    'Gaya Hidup Berkelanjutan & Literasi Sains Lingkungan'
  );
  const [kokurikulerDesc, setKokurikulerDesc] = useState(
    'Melalui kegiatan projek kokurikuler ini, peserta didik berlatih mengamati isu lingkungan sekitar, merancang solusi berbasis sains, berkolaborasi dalam kelompok, serta merefleksikan aksi nyata secara bertanggung jawab.'
  );
  const [kokurikulerDimensi, setKokurikulerDimensi] = useState(
    'Bernalar Kritis & Gotong Royong'
  );
  const [kokurikulerNotesMap, setKokurikulerNotesMap] = useState({});

  const students = useMemo(
    () =>
      Array.isArray(users)
        ? users.filter((u) => String(u?.role || '').trim().toLowerCase() === 'siswa')
        : [],
    [users]
  );

  const studentCanonicalIdLookup = useMemo(() => {
    const map = new Map();
    students.forEach((stu) => {
      const primaryId = String(stu.id ?? '').trim();
      if (!primaryId) return;
      getStudentIdentityKeys(stu).forEach((k) => {
        if (!map.has(k)) map.set(k, primaryId);
      });
    });
    return map;
  }, [students]);

  const resolveCanonicalStudentId = useCallback(
    (rawStudentId) => {
      const clean = String(rawStudentId ?? '').trim();
      if (!clean) return '';
      return (
        studentCanonicalIdLookup.get(clean) ||
        studentCanonicalIdLookup.get(clean.toLowerCase()) ||
        clean
      );
    },
    [studentCanonicalIdLookup]
  );

  const availableClasses = useMemo(
    () =>
      [
        ...new Set(
          students
            .map((s) => String(s.class_name || '').trim().toUpperCase())
            .filter(Boolean)
        ),
      ].sort(),
    [students]
  );

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    const list =
      selectedClass === 'ALL'
        ? students
        : students.filter(
            (s) =>
              String(s.class_name || '').trim().toUpperCase() ===
              String(selectedClass).trim().toUpperCase()
          );
    return [...list].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  }, [students, selectedClass]);

  const targetStudents = useMemo(() => {
    if (!selectedStudentId || selectedStudentId === 'ALL') return classStudents;
    return classStudents.filter((s) => String(s.id).trim() === String(selectedStudentId).trim());
  }, [classStudents, selectedStudentId]);

  useEffect(() => {
    if (!targetStudents.length) {
      setActiveEditorStudentId('');
      return;
    }
    const stillValid = targetStudents.some(
      (s) => String(s.id) === String(activeEditorStudentId)
    );
    if (!stillValid) {
      setActiveEditorStudentId(String(targetStudents[0].id));
    }
  }, [targetStudents, activeEditorStudentId]);

  const targetStudentIdSet = useMemo(() => {
    const set = new Set();
    targetStudents.forEach((s) => {
      const primaryId = String(s.id ?? '').trim();
      if (primaryId) set.add(primaryId);
      getStudentIdentityKeys(s).forEach((k) => set.add(k));
    });
    return set;
  }, [targetStudents]);

  const resolveSubjectMeta = useCallback(
    (rawSubjectRef) => {
      const clean = String(rawSubjectRef ?? '').trim();
      if (!clean) return null;
      const lower = clean.toLowerCase();
      return (
        reportSubjectsById.get(clean) ||
        reportSubjectsById.get(lower) ||
        reportSubjectsAliasMap.get(clean) ||
        reportSubjectsAliasMap.get(lower) ||
        null
      );
    },
    [reportSubjectsById, reportSubjectsAliasMap]
  );

  const loadTeacherReportData = useCallback(async () => {
    try {
      const fetchAllReportGrades = async () => {
        const pageSize = 1000;
        let from = 0;
        const collected = [];
        while (true) {
          const { data: batch, error: batchErr } = await supabase
            .from('report_grades')
            .select('*')
            .order('id', { ascending: true })
            .range(from, from + pageSize - 1);
          if (batchErr) throw batchErr;
          const rows = Array.isArray(batch) ? batch : [];
          collected.push(...rows);
          if (rows.length < pageSize) break;
          from += pageSize;
          if (from > 100000) break;
        }
        return collected;
      };
