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
  Save,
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

const INDO_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function extractCityName(schoolAddress = '', fallbackCity = 'Garut') {
  const addr = String(schoolAddress || '').trim();
  if (!addr) return fallbackCity;
  const kabMatch = addr.match(/kabupaten\s+([a-zA-Z\s]+?)(?:,|$)/i);
  if (kabMatch && kabMatch[1]) return kabMatch[1].trim();
  const kotaMatch = addr.match(/kota\s+([a-zA-Z\s]+?)(?:,|$)/i);
  if (kotaMatch && kotaMatch[1]) return kotaMatch[1].trim();
  const firstPart = addr.split(',')[0].trim();
  return firstPart || fallbackCity;
}

function formatTitimangsaIndonesia(rawVal, schoolAddress = '') {
  const clean = String(rawVal || '').trim();
  if (!clean) return 'Garut, 23 Desember 2026';

  const city = extractCityName(schoolAddress, 'Garut');

  // Format YYYY-MM-DD (atau dengan timestamp T...)
  const isoMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const year = isoMatch[1];
    const monthIdx = Number(isoMatch[2]) - 1;
    const day = String(Number(isoMatch[3])).padStart(2, '0');
    const monthName = INDO_MONTHS[monthIdx] || isoMatch[2];
    return `${city}, ${day} ${monthName} ${year}`;
  }

  // Format DD-MM-YYYY atau DD/MM/YYYY
  const dmyMatch = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = String(Number(dmyMatch[1])).padStart(2, '0');
    const monthIdx = Number(dmyMatch[2]) - 1;
    const year = dmyMatch[3];
    const monthName = INDO_MONTHS[monthIdx] || dmyMatch[2];
    return `${city}, ${day} ${monthName} ${year}`;
  }

  // Jika sudah teks seperti "23 Desember 2026" namun belum ada "Kota, "
  if (!clean.includes(',') && /^\d{1,2}\s+[A-Za-z]+\s+\d{4}$/.test(clean)) {
    return `${city}, ${clean}`;
  }

  return clean;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function mergeNonEmptyObjects(...sources) {
  const result = {};
  sources.forEach((src) => {
    if (!src || typeof src !== 'object') return;
    Object.keys(src).forEach((k) => {
      const val = src[k];
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        result[k] = val;
      }
    });
  });
  return result;
}

function formatBirthPlaceDateFlexible(stu) {
  const ttlRaw = pickFirstNonEmpty(stu, [
    'birth_place_date',
    'ttl',
    'tempat_tanggal_lahir',
    'place_and_date_of_birth',
  ]);
  if (ttlRaw) return ttlRaw;

  const place = pickFirstNonEmpty(stu, ['birth_place', 'tempat_lahir', 'pob', 'tmp_lahir']);
  const dateVal = pickFirstNonEmpty(stu, ['birth_date', 'tanggal_lahir', 'dob', 'tgl_lahir']);

  if (place && dateVal) return `${place}, ${dateVal}`;
  if (place) return place;
  if (dateVal) return dateVal;
  return '';
}

function extractStudentBiodata(rawStu, fallbackSchoolYear = '2026/2027', prof = null, masterUser = null) {
  const nestedMeta =
    (masterUser?.biodata && typeof masterUser.biodata === 'object' ? masterUser.biodata : null) ||
    (masterUser?.profile && typeof masterUser.profile === 'object' ? masterUser.profile : null) ||
    (rawStu?.biodata && typeof rawStu.biodata === 'object' ? rawStu.biodata : null) ||
    null;

  const stu = mergeNonEmptyObjects(nestedMeta, prof, masterUser, rawStu);

  const fullName = pickFirstNonEmpty(stu, ['name', 'full_name', 'nama_lengkap', 'nama']);
  const nis = pickFirstNonEmpty(stu, ['nis', 'student_nis', 'no_induk']);
  const nisn = pickFirstNonEmpty(stu, ['nisn', 'student_nisn']);
  const username = pickFirstNonEmpty(stu, ['username']);
  const combinedNisNisn =
    nis && nisn
      ? `${nis} / ${nisn}`
      : nisn || nis || username || '-';

  const birthPlaceDate = formatBirthPlaceDateFlexible(stu);
  const gender = formatGenderLabel(stu);
  const religion = pickFirstNonEmpty(stu, ['religion', 'agama']);
  const familyStatus = pickFirstNonEmpty(stu, ['family_status', 'status_dalam_keluarga', 'status_keluarga']);
  const childOrder = pickFirstNonEmpty(stu, ['child_order', 'anak_ke', 'birth_order']);
  const studentAddress = pickFirstNonEmpty(stu, ['address', 'alamat', 'alamat_siswa', 'alamat_peserta_didik']);
  const homePhone = pickFirstNonEmpty(stu, ['phone', 'home_phone', 'no_hp', 'telepon', 'nomor_telepon_rumah', 'no_telp']);
  const previousSchool = pickFirstNonEmpty(stu, [
    'previous_school',
    'sekolah_asal',
    'asal_sekolah',
    'smp_asal',
    'prev_school',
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
  const fatherName = pickFirstNonEmpty(stu, ['father_name', 'nama_ayah', 'ayah_nama', 'ayah']);
  const motherName = pickFirstNonEmpty(stu, ['mother_name', 'nama_ibu', 'ibu_nama', 'ibu']);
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
    'hp_ortu',
  ]);
  const fatherJob = pickFirstNonEmpty(stu, ['father_job', 'pekerjaan_ayah', 'ayah_pekerjaan']);
  const motherJob = pickFirstNonEmpty(stu, ['mother_job', 'pekerjaan_ibu', 'ibu_pekerjaan']);
  const guardianName = pickFirstNonEmpty(stu, ['guardian_name', 'nama_wali', 'wali_nama', 'wali']);
  const guardianAddress = pickFirstNonEmpty(stu, ['guardian_address', 'alamat_wali']);
  const guardianPhone = pickFirstNonEmpty(stu, ['guardian_phone', 'telepon_wali', 'no_hp_wali', 'hp_wali']);
  const guardianJob = pickFirstNonEmpty(stu, ['guardian_job', 'pekerjaan_wali']);
  const photoUrl = pickFirstNonEmpty(stu, ['photo_url', 'avatar_url', 'foto_url', 'photo', 'foto']);
  const examNumber = pickFirstNonEmpty(stu, ['exam_number', 'no_peserta', 'nomor_peserta']);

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
  const [masterStudentsList, setMasterStudentsList] = useState([]);

  const STORAGE_SETTINGS_KEY = 'erapor_dinas_permanent_settings_v1';

  const readSavedLocalSettings = () => {
    try {
      const raw = window.localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const initialLocalCfg = useMemo(() => readSavedLocalSettings(), []);

  const [reportSettingsRowId, setReportSettingsRowId] = useState(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [schoolName, setSchoolName] = useState(initialLocalCfg.schoolName || 'SMA IT RIJALUL GOD');
  const [npsn, setNpsn] = useState(initialLocalCfg.npsn || '-');
  const [schoolAddress, setSchoolAddress] = useState(initialLocalCfg.schoolAddress || 'Kabupaten Garut, Jawa Barat');
  const [semesterLabel, setSemesterLabel] = useState(initialLocalCfg.semesterLabel || '1 (Ganjil)');
  const [schoolYear, setSchoolYear] = useState(initialLocalCfg.schoolYear || '2026/2027');
  const [faseLabel, setFaseLabel] = useState(initialLocalCfg.faseLabel || 'E');
  const [kktpValue, setKktpValue] = useState(initialLocalCfg.kktpValue ?? 65);
  const [ketKenaikan, setKetKenaikan] = useState(initialLocalCfg.ketKenaikan || 'Naik ke kelas XI');
  const [titimangsa, setTitimangsa] = useState(
    initialLocalCfg.titimangsa
      ? formatTitimangsaIndonesia(initialLocalCfg.titimangsa, initialLocalCfg.schoolAddress || 'Kabupaten Garut, Jawa Barat')
      : 'Garut, 23 Desember 2026'
  );

  const [principalName, setPrincipalName] = useState(initialLocalCfg.principalName || 'Kepala Sekolah');
  const [principalNip, setPrincipalNip] = useState(initialLocalCfg.principalNip || '-');
  const [homeroomName, setHomeroomName] = useState(
    initialLocalCfg.homeroomName || currentUser?.name || 'Wali Kelas'
  );
  const [homeroomNip, setHomeroomNip] = useState(initialLocalCfg.homeroomNip || '-');

  const [kokurikulerTitle, setKokurikulerTitle] = useState(
    initialLocalCfg.kokurikulerTitle || 'Gaya Hidup Berkelanjutan & Literasi Sains Lingkungan'
  );
  const [kokurikulerDesc, setKokurikulerDesc] = useState(
    initialLocalCfg.kokurikulerDesc ||
      'Melalui kegiatan projek kokurikuler ini, peserta didik berlatih mengamati isu lingkungan sekitar, merancang solusi berbasis sains, berkolaborasi dalam kelompok, serta merefleksikan aksi nyata secara bertanggung jawab.'
  );
  const [kokurikulerDimensi, setKokurikulerDimensi] = useState(
    initialLocalCfg.kokurikulerDimensi || 'Bernalar Kritis & Gotong Royong'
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

      const fetchAllHomeroomRecords = async () => {
        const pageSize = 1000;
        let from = 0;
        const collected = [];
        while (true) {
          const { data: batch, error: batchErr } = await supabase
            .from('report_homeroom_records')
            .select('*')
            .order('updated_at', { ascending: false })
            .range(from, from + pageSize - 1);
          if (batchErr) {
            break;
          }
          const rows = Array.isArray(batch) ? batch : [];
          collected.push(...rows);
          if (rows.length < pageSize) break;
          from += pageSize;
          if (from > 50000) break;
        }
        return collected;
      };

      const fetchTableAll = async (tableName) => {
        const pageSize = 1000;
        let from = 0;
        const collected = [];
        while (true) {
          const { data: batch, error: batchErr } = await supabase
            .from(tableName)
            .select('*')
            .range(from, from + pageSize - 1);
          if (batchErr) {
            break;
          }
          const rows = Array.isArray(batch) ? batch : [];
          collected.push(...rows);
          if (rows.length < pageSize) break;
          from += pageSize;
          if (from > 50000) break;
        }
        return collected;
      };

      const [
        { data: setRow },
        { data: subjRows, error: sErr },
        gradeRows,
        homeroomRecRows,
        profileRows,
        usersMasterRows,
        studentsMasterRows,
      ] = await Promise.all([
        supabase
          .from('report_settings')
          .select('*')
          .order('id', { ascending: true })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('report_subjects')
          .select('*')
          .range(0, 1999),
        fetchAllReportGrades(),
        fetchAllHomeroomRecords(),
        fetchTableAll('report_student_profiles'),
        fetchTableAll('users'),
        fetchTableAll('students'),
      ]);

      if (sErr) throw sErr;

      if (setRow && typeof setRow === 'object') {
        if (setRow.id !== undefined && setRow.id !== null) {
          setReportSettingsRowId(setRow.id);
        }
        const localSaved = readSavedLocalSettings();
        const pickCfg = (dbKeys, localKey) => {
          for (const dk of dbKeys) {
            const val = setRow[dk];
            if (val !== null && val !== undefined && String(val).trim() !== '') {
              return String(val).trim();
            }
          }
          if (localSaved[localKey] !== undefined && String(localSaved[localKey]).trim() !== '') {
            return localSaved[localKey];
          }
          return null;
        };

        const dbSchool = pickCfg(['school_name', 'nama_sekolah'], 'schoolName');
        const dbNpsn = pickCfg(['npsn'], 'npsn');
        const dbAddr = pickCfg(['school_address', 'alamat_sekolah'], 'schoolAddress');
        const dbSem = pickCfg(['semester', 'semester_label'], 'semesterLabel');
        const dbYear = pickCfg(['academic_year', 'school_year', 'tahun_pelajaran'], 'schoolYear');
        const dbFase = pickCfg(['fase', 'fase_label'], 'faseLabel');
        const dbKktp = pickCfg(['kktp', 'kkm'], 'kktpValue');
        const dbKenaikan = pickCfg(['ket_kenaikan', 'promotion_note'], 'ketKenaikan');
        const dbTitimangsa = pickCfg(['titimangsa', 'report_date', 'tanggal_rapor'], 'titimangsa');
        const dbPrinName = pickCfg(['principal_name', 'kepala_sekolah'], 'principalName');
        const dbPrinNip = pickCfg(['principal_nip', 'nip_kepala_sekolah'], 'principalNip');
        const dbHomeName = pickCfg(['homeroom_name', 'wali_kelas'], 'homeroomName');
        const dbHomeNip = pickCfg(['homeroom_nip', 'nip_wali_kelas'], 'homeroomNip');
        const dbKokuTitle = pickCfg(['kokurikuler_title', 'judul_projek'], 'kokurikulerTitle');
        const dbKokuDesc = pickCfg(['kokurikuler_desc', 'deskripsi_projek'], 'kokurikulerDesc');
        const dbKokuDim = pickCfg(['kokurikuler_dimensi', 'dimensi_projek'], 'kokurikulerDimensi');

        if (dbSchool) setSchoolName(dbSchool);
        if (dbNpsn) setNpsn(dbNpsn);
        if (dbAddr) setSchoolAddress(dbAddr);
        if (dbSem) setSemesterLabel(dbSem);
        if (dbYear) setSchoolYear(dbYear);
        if (dbFase) setFaseLabel(dbFase);
        if (dbKktp !== null) setKktpValue(Number(dbKktp) || 65);
        if (dbKenaikan) setKetKenaikan(dbKenaikan);
        if (dbTitimangsa) setTitimangsa(formatTitimangsaIndonesia(dbTitimangsa, dbAddr || schoolAddress));
        if (dbPrinName) setPrincipalName(dbPrinName);
        if (dbPrinNip) setPrincipalNip(dbPrinNip);
        if (dbHomeName) setHomeroomName(dbHomeName);
        if (dbHomeNip) setHomeroomNip(dbHomeNip);
        if (dbKokuTitle) setKokurikulerTitle(dbKokuTitle);
        if (dbKokuDesc) setKokurikulerDesc(dbKokuDesc);
        if (dbKokuDim) setKokurikulerDimensi(dbKokuDim);
      }

      const normalizePeriodKey = (v) =>
        String(v || '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');

      const activeAyNorm = normalizePeriodKey(setRow?.academic_year || schoolYear);
      const activeSemRaw = String(setRow?.semester || semesterLabel || '').trim();
      const activeSemNorm = normalizePeriodKey(activeSemRaw);

      const allGrades = (Array.isArray(gradeRows) ? gradeRows : []).map((gr) => {
        const candidates = [
          gr?.final_score,
          gr?.score,
          gr?.nilai_akhir,
          gr?.nilai,
          gr?.grade,
          gr?.nilai_rapor,
        ];
        const resolvedScore = candidates.find((v) => isValidNumber(v)) ?? null;
        const resolvedSubjectRef =
          gr?.subject_id ??
          gr?.subject_code ??
          gr?.subject_name ??
          gr?.subject ??
          gr?.mapel ??
          gr?.mata_pelajaran ??
          gr?.nama_mapel ??
          null;
        return {
          ...gr,
          subject_id: gr?.subject_id ?? resolvedSubjectRef,
          final_score: resolvedScore,
        };
      });

      const isPeriodMatched = (gr) => {
        const rowAyNorm = normalizePeriodKey(gr.academic_year);
        const rowSemNorm = normalizePeriodKey(gr.semester);

        const ayOk =
          !activeAyNorm ||
          !rowAyNorm ||
          rowAyNorm === activeAyNorm ||
          rowAyNorm.includes(activeAyNorm) ||
          activeAyNorm.includes(rowAyNorm);

        const isGanjilActive = activeSemRaw.toLowerCase().includes('ganjil') || activeSemRaw.startsWith('1');
        const isGenapActive = activeSemRaw.toLowerCase().includes('genap') || activeSemRaw.startsWith('2');
        const rowIsGanjil = rowSemNorm.includes('ganjil') || rowSemNorm === '1';
        const rowIsGenap = rowSemNorm.includes('genap') || rowSemNorm === '2';

        let semOk = true;
        if (rowSemNorm && activeSemNorm) {
          if (isGanjilActive) semOk = rowIsGanjil || rowSemNorm === activeSemNorm;
          else if (isGenapActive) semOk = rowIsGenap || rowSemNorm === activeSemNorm;
          else semOk = rowSemNorm === activeSemNorm;
        }

        return ayOk && semOk;
      };

      const buildGradeLookupKey = (gr) => {
        const canonStuId = resolveCanonicalStudentId(gr.student_id);
        const subjRef = String(gr.subject_id ?? '').trim().toLowerCase();
        return `${canonStuId}::${subjRef}`;
      };

      const periodMatchedGrades = allGrades.filter(isPeriodMatched);
      const validPeriodMatchedKeys = new Set(
        periodMatchedGrades
          .filter((gr) => isValidNumber(gr.final_score))
          .map(buildGradeLookupKey)
      );
      const fallbackUnmatchedGrades = allGrades.filter((gr) => {
        const k = buildGradeLookupKey(gr);
        return !validPeriodMatchedKeys.has(k) && isValidNumber(gr.final_score);
      });

      const finalGradesToUse =
        periodMatchedGrades.length > 0
          ? [...periodMatchedGrades, ...fallbackUnmatchedGrades]
          : allGrades;

      const rawSubjList = Array.isArray(subjRows) ? subjRows : [];
      const byIdRaw = new Map();
      rawSubjList.forEach((s) => {
        const sid = String(s.id ?? '').trim();
        if (sid) byIdRaw.set(sid, s);
      });

      const resolveMergedSubject = (s) => {
        let curr = s;
        const visited = new Set();
        while (curr && curr.merged_into_subject_id) {
          const targetId = String(curr.merged_into_subject_id ?? '').trim();
          if (!targetId || visited.has(String(curr.id ?? '').trim())) break;
          visited.add(String(curr.id ?? '').trim());
          const parent = byIdRaw.get(targetId);
          if (!parent) break;
          curr = {
            ...parent,
            kktp: curr.kktp ?? parent.kktp,
            target_classes: parent.target_classes || curr.target_classes,
          };
        }
        return curr;
      };

      const idMap = new Map();
      const aliasMap = new Map();

      rawSubjList.forEach((rawSubj) => {
        const resolvedSubj = resolveMergedSubject(rawSubj);
        const rawId = String(rawSubj.id ?? '').trim();
        const resolvedId = String(resolvedSubj.id ?? '').trim();

        if (rawId) {
          idMap.set(rawId, resolvedSubj);
          idMap.set(rawId.toLowerCase(), resolvedSubj);
        }
        if (resolvedId) {
          idMap.set(resolvedId, resolvedSubj);
          idMap.set(resolvedId.toLowerCase(), resolvedSubj);
        }

        const codeKey = String(resolvedSubj.code ?? '').trim().toLowerCase();
        const nameKey = String(resolvedSubj.name ?? '').trim().toLowerCase();
        const labelKey = String(resolvedSubj.report_label ?? '').trim().toLowerCase();
        [codeKey, nameKey, labelKey]
          .filter(Boolean)
          .forEach((k) => {
            if (!aliasMap.has(k) || resolvedSubj.is_active !== false) {
              aliasMap.set(k, resolvedSubj);
            }
          });
      });

      const allHomeroomRecs = Array.isArray(homeroomRecRows) ? homeroomRecRows : [];
      const periodMatchedHomeroomRecs = allHomeroomRecs.filter(isPeriodMatched);
      const finalHomeroomRecsToUse =
        periodMatchedHomeroomRecs.length > 0 ? periodMatchedHomeroomRecs : allHomeroomRecs;

      setReportSubjectsById(idMap);
      setReportSubjectsAliasMap(aliasMap);
      setReportGradesList(finalGradesToUse);
      setReportHomeroomRecordsList(finalHomeroomRecsToUse);
      setStudentProfilesList(Array.isArray(profileRows) ? profileRows : []);
      setMasterStudentsList([
        ...(Array.isArray(studentsMasterRows) ? studentsMasterRows : []),
        ...(Array.isArray(usersMasterRows) ? usersMasterRows : []),
      ]);
    } catch {
      // Biarkan state kosong bila tabel belum tersedia
    }
  }, [schoolYear, semesterLabel, resolveCanonicalStudentId]);

  useEffect(() => {
    loadTeacherReportData();
  }, [loadTeacherReportData]);

  useEffect(() => {
    try {
      const payload = {
        schoolName,
        npsn,
        schoolAddress,
        semesterLabel,
        schoolYear,
        faseLabel,
        kktpValue,
        ketKenaikan,
        titimangsa,
        principalName,
        principalNip,
        homeroomName,
        homeroomNip,
        kokurikulerTitle,
        kokurikulerDesc,
        kokurikulerDimensi,
      };
      window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(payload));
    } catch {
      // Abaikan jika storage penuh / diblokir
    }
  }, [
    schoolName,
    npsn,
    schoolAddress,
    semesterLabel,
    schoolYear,
    faseLabel,
    kktpValue,
    ketKenaikan,
    titimangsa,
    principalName,
    principalNip,
    homeroomName,
    homeroomNip,
    kokurikulerTitle,
    kokurikulerDesc,
    kokurikulerDimensi,
  ]);

  const handleSavePermanentSettings = async () => {
    setIsSavingSettings(true);
    try {
      const localPayload = {
        schoolName,
        npsn,
        schoolAddress,
        semesterLabel,
        schoolYear,
        faseLabel,
        kktpValue,
        ketKenaikan,
        titimangsa,
        principalName,
        principalNip,
        homeroomName,
        homeroomNip,
        kokurikulerTitle,
        kokurikulerDesc,
        kokurikulerDimensi,
      };
      window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(localPayload));

      const dbPayload = {
        school_name: schoolName,
        npsn,
        school_address: schoolAddress,
        semester: semesterLabel,
        academic_year: schoolYear,
        fase: faseLabel,
        kktp: Number(kktpValue) || 65,
        ket_kenaikan: ketKenaikan,
        titimangsa,
        principal_name: principalName,
        principal_nip: principalNip,
        homeroom_name: homeroomName,
        homeroom_nip: homeroomNip,
        kokurikuler_title: kokurikulerTitle,
        kokurikuler_desc: kokurikulerDesc,
        kokurikuler_dimensi: kokurikulerDimensi,
      };

      const { data: existingRow } = await supabase
        .from('report_settings')
        .select('*')
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (existingRow && existingRow.id !== undefined && existingRow.id !== null) {
        const existingCols = Object.keys(existingRow);
        const filteredUpdate = {};
        Object.keys(dbPayload).forEach((k) => {
          if (existingCols.includes(k)) {
            filteredUpdate[k] = dbPayload[k];
          }
        });
        if (Object.keys(filteredUpdate).length > 0) {
          const { error: updErr } = await supabase
            .from('report_settings')
            .update(filteredUpdate)
            .eq('id', existingRow.id);
          if (updErr) throw updErr;
        }
        setReportSettingsRowId(existingRow.id);
      } else {
        const { data: inserted, error: insErr } = await supabase
          .from('report_settings')
          .insert([{ academic_year: schoolYear, semester: semesterLabel }])
          .select('*')
          .maybeSingle();
        if (!insErr && inserted) {
          setReportSettingsRowId(inserted.id);
          const existingCols = Object.keys(inserted);
          const filteredUpdate = {};
          Object.keys(dbPayload).forEach((k) => {
            if (existingCols.includes(k)) {
              filteredUpdate[k] = dbPayload[k];
            }
          });
          if (Object.keys(filteredUpdate).length > 0) {
            await supabase
              .from('report_settings')
              .update(filteredUpdate)
              .eq('id', inserted.id);
          }
        }
      }

      showToast('Pengaturan sekolah & TTD berhasil disimpan permanen.');
    } catch {
      showToast('Pengaturan tersimpan di browser ini.', 'success');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const relevantSubmissions = useMemo(
    () =>
      (Array.isArray(submissions) ? submissions : []).filter((sub) => {
        const rawId = String(sub.student_id ?? '').trim();
        const canonId = resolveCanonicalStudentId(rawId);
        return targetStudentIdSet.has(rawId) || targetStudentIdSet.has(canonId);
      }),
    [submissions, targetStudentIdSet, resolveCanonicalStudentId]
  );

  const officialSubjectsByCanonicalKey = useMemo(() => {
    const map = new Map();
    const uniqueSubjects = new Map();

    [...reportSubjectsById.values()].forEach((subj) => {
      if (!subj || subj.is_active === false) return;
      const sid = String(subj.id ?? '').trim();
      if (sid && !uniqueSubjects.has(sid)) {
        uniqueSubjects.set(sid, subj);
      }
    });

    uniqueSubjects.forEach((subj) => {
      const label = String(subj?.report_label || subj?.name || '').trim();
      const key = canonicalSubjectKey(label);
      if (!key) return;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, subj);
      } else {
        const existingLabel = String(existing?.report_label || existing?.name || '').trim();
        const chosen = choosePreferredSubjectLabel(existingLabel, label);
        if (chosen === label) {
          map.set(key, subj);
        }
      }
    });

    return map;
  }, [reportSubjectsById]);

  const availableSubjects = useMemo(() => {
    const byCanonical = new Map();
    const activeClassUpper = String(selectedClass || '').trim().toUpperCase();
    const classStudentIdSet = new Set(
      classStudents.flatMap((s) => [String(s.id ?? '').trim(), ...getStudentIdentityKeys(s)])
    );

    const registerOfficialSubject = (subj, options = {}) => {
      if (!subj || subj.is_active === false) return;
      const cleanLabel = String(subj?.report_label || subj?.name || '').trim();
      if (!cleanLabel) return;
      const key = canonicalSubjectKey(cleanLabel);
      if (!key) return;

      if (
        !options.bypassClassFilter &&
        activeClassUpper &&
        activeClassUpper !== 'ALL' &&
        !isSubjectAllowedForClass(subj, activeClassUpper)
      ) {
        return;
      }

      const prevEntry = byCanonical.get(key);
      if (!prevEntry) {
        byCanonical.set(key, {
          label: cleanLabel,
          hasScore: Boolean(options.hasScore),
        });
      } else {
        const nextLabel = choosePreferredSubjectLabel(
          prevEntry.label,
          cleanLabel,
          Boolean(options.hasScore),
          prevEntry.hasScore
        );
        byCanonical.set(key, {
          label: nextLabel,
          hasScore: prevEntry.hasScore || Boolean(options.hasScore),
        });
      }
    };

    officialSubjectsByCanonicalKey.forEach((subj) => {
      registerOfficialSubject(subj);
    });

    (Array.isArray(reportGradesList) ? reportGradesList : []).forEach((gr) => {
      const rawStuId = String(gr.student_id || '').trim();
      const canonStuId = resolveCanonicalStudentId(rawStuId);
      if (!classStudentIdSet.has(rawStuId) && !classStudentIdSet.has(canonStuId)) return;

      const hasScore = isValidNumber(gr.final_score);
      const subj = resolveSubjectMeta(gr.subject_id);
      if (subj) {
        registerOfficialSubject(subj, {
          bypassClassFilter: hasScore,
          hasScore,
        });
      } else if (hasScore) {
        const fallbackLabel = String(
          gr?.subject_name || gr?.subject || gr?.subject_label || gr?.subject_id || ''
        ).trim();
        if (fallbackLabel) {
          registerOfficialSubject(
            { id: gr.subject_id, name: fallbackLabel, report_label: fallbackLabel, is_active: true },
            { bypassClassFilter: true, hasScore: true }
          );
        }
      }
    });

    return [...byCanonical.values()]
      .map((item) => item.label)
      .sort((a, b) => {
        const grpA = SUBJECT_GROUPS.findIndex((g) => g.id === inferSubjectGroup(a));
        const grpB = SUBJECT_GROUPS.findIndex((g) => g.id === inferSubjectGroup(b));
        if (grpA !== grpB) return grpA - grpB;
        const wA = getSubjectOrderWeight(a);
        const wB = getSubjectOrderWeight(b);
        if (wA !== wB) return wA - wB;
        return a.localeCompare(b, 'id');
      });
  }, [
    officialSubjectsByCanonicalKey,
    reportGradesList,
    classStudents,
    selectedClass,
    resolveCanonicalStudentId,
    resolveSubjectMeta,
  ]);

  const getSubjectGroupId = (subjName) => {
    const key = canonicalSubjectKey(subjName);
    return subjectGroupOverrides[key] || inferSubjectGroup(subjName);
  };

  const handleChangeSubjectGroup = (subjName, groupId) => {
    const key = canonicalSubjectKey(subjName);
    setSubjectGroupOverrides((prev) => ({
      ...prev,
      [key]: groupId,
    }));
  };

  const getAdjustmentEntry = (studentId, subjName) => {
    const key = `${String(studentId).trim()}::${canonicalSubjectKey(subjName)}`;
    return (
      gradeAdjustmentsMap[key] || {
        nonFinalScore: '',
        adjustment: '',
        finalOverride: '',
      }
    );
  };

  const updateAdjustmentEntry = (studentId, subjName, patch) => {
    const key = `${String(studentId).trim()}::${canonicalSubjectKey(subjName)}`;
    setGradeAdjustmentsMap((prev) => {
      const current = prev[key] || {
        nonFinalScore: '',
        adjustment: '',
        finalOverride: '',
      };
      return {
        ...prev,
        [key]: {
          ...current,
          ...patch,
        },
      };
    });
  };

  const computeEffectiveSubjectScore = (studentId, subjName, baseExamScore, teacherFinalScore) => {
    const entry = getAdjustmentEntry(studentId, subjName);
    const teacherNum = parseScoreNumber(teacherFinalScore);
    const examNum = parseScoreNumber(baseExamScore);
    const hasTeacherFinal = Number.isFinite(teacherNum);
    const hasBaseExam = Number.isFinite(examNum);

    const primaryScore = hasTeacherFinal ? teacherNum : null;

    const nonFinalParsed = parseScoreNumber(entry.nonFinalScore);
    const hasNonFinal = Number.isFinite(nonFinalParsed);
    const nonFinalNum = hasNonFinal ? nonFinalParsed : null;

    let combinedScore = null;
    if (hasNonFinal && primaryScore !== null) {
      combinedScore = Number((0.5 * nonFinalNum + 0.5 * primaryScore).toFixed(2));
    } else if (hasNonFinal) {
      combinedScore = Number(nonFinalNum.toFixed(2));
    } else if (primaryScore !== null) {
      combinedScore = Number(primaryScore.toFixed(2));
    }

    const adjParsed = parseScoreNumber(entry.adjustment);
    const hasAdj = Number.isFinite(adjParsed);
    const adjNum = hasAdj ? adjParsed : 0;

    const computedFinal =
      combinedScore !== null
        ? hasAdj
          ? clampScore(combinedScore + adjNum)
          : combinedScore
        : hasAdj
        ? clampScore(adjNum)
        : null;

    const overrideParsed = parseScoreNumber(entry.finalOverride);
    const hasOverride = Number.isFinite(overrideParsed);
    const finalScore = hasOverride
      ? clampScore(overrideParsed)
      : computedFinal;

    return {
      examScore: hasBaseExam ? examNum : null,
      teacherFinalScore: hasTeacherFinal ? teacherNum : null,
      nonFinalScore: nonFinalNum,
      hasNonFinal,
      hasAdj,
      adjustment: adjNum,
      hasOverride,
      finalScore,
    };
  };

  const findRecordForStudent = useCallback(
    (list, stu) => {
      const stuKeys = new Set([String(stu?.id ?? '').trim(), ...getStudentIdentityKeys(stu)]);
      const stuNameNorm = String(stu?.name || '').trim().toLowerCase();
      const matched = (Array.isArray(list) ? list : []).filter((item) => {
        const candidates = [
          item?.student_id,
          item?.user_id,
          item?.id,
          item?.nisn,
          item?.nis,
          item?.username,
        ]
          .map((v) => String(v ?? '').trim())
          .filter(Boolean);
        if (
          candidates.some(
            (c) => stuKeys.has(c) || stuKeys.has(resolveCanonicalStudentId(c))
          )
        ) {
          return true;
        }
        const itemNameNorm = String(item?.name || item?.full_name || '').trim().toLowerCase();
        return Boolean(stuNameNorm && itemNameNorm && stuNameNorm === itemNameNorm);
      });
      if (matched.length === 0) return null;
      return mergeNonEmptyObjects(...matched);
    },
    [resolveCanonicalStudentId]
  );

  const findStudentProfile = useCallback(
    (stu) => findRecordForStudent(studentProfilesList, stu),
    [findRecordForStudent, studentProfilesList]
  );

  const findMasterStudent = useCallback(
    (stu) => findRecordForStudent(masterStudentsList, stu),
    [findRecordForStudent, masterStudentsList]
  );

  const docPelengkapRows = useMemo(() => {
    return targetStudents.map((stu, idx) => {
      const stuKeys = new Set([String(stu.id ?? '').trim(), ...getStudentIdentityKeys(stu)]);
      const stuGrades = (Array.isArray(reportGradesList) ? reportGradesList : []).filter(
        (gr) =>
          (stuKeys.has(String(gr.student_id ?? '').trim()) ||
            stuKeys.has(resolveCanonicalStudentId(gr.student_id))) &&
          isValidNumber(gr.final_score)
      );
      const prof = findStudentProfile(stu);
      const bio = extractStudentBiodata(stu, schoolYear, prof, findMasterStudent(stu));
      const hasPhoto = Boolean(bio.photoUrl);
      const hasExamNum = Boolean(stu.exam_number);
      const hasFinalGrades = stuGrades.length > 0;

      const items = [];
      if (hasExamNum) items.push(`No. Peserta (${stu.exam_number})`);
      if (hasPhoto) items.push('Pas Foto');
      if (hasFinalGrades) items.push(`${stuGrades.length} Nilai Rapor Guru`);

      const isComplete = hasExamNum && hasPhoto && hasFinalGrades;
      return {
        no: idx + 1,
        student: stu,
        bio,
        examNumber: bio.examNumber,
        nisn: bio.combinedNisNisn,
        name: bio.fullName || '-',
        className: stu.class_name || '-',
        itemsText: items.length > 0 ? items.join(' • ') : 'Belum ada kelengkapan',
        statusLabel: isComplete ? 'Lengkap & Final' : 'Perlu Dilengkapi',
        isComplete,
      };
    });
  }, [targetStudents, reportGradesList, schoolYear, resolveCanonicalStudentId, findStudentProfile, findMasterStudent]);

  const nilaiRaporStudentBlocks = useMemo(() => {
    const kktpNum = Number(kktpValue) || 65;

    return targetStudents.map((stu, idx) => {
      const stuPrimaryId = String(stu.id ?? '').trim();
      const stuIdCandidates = new Set([stuPrimaryId, ...getStudentIdentityKeys(stu)]);

      const stuSubs = relevantSubmissions.filter((s) => {
        const rawSubStu = String(s.student_id || '').trim();
        return (
          stuIdCandidates.has(rawSubStu) ||
          stuIdCandidates.has(resolveCanonicalStudentId(rawSubStu))
        );
      });

      const bestExamByCanonical = new Map();
      stuSubs.forEach((sub) => {
        const ex = (Array.isArray(exams) ? exams : []).find(
          (e) => String(e.id) === String(sub.exam_id)
        );
        const subjName = String(ex?.subject || '').trim();
        const canonKey = canonicalSubjectKey(subjName);
        if (!canonKey) return;
        const rawScore = parseScoreNumber(sub.total_score);
        if (!Number.isFinite(rawScore)) return;
        const prevBest = bestExamByCanonical.get(canonKey);
        if (prevBest === undefined || rawScore >= prevBest.score) {
          bestExamByCanonical.set(canonKey, {
            label: subjName,
            score: rawScore,
          });
        }
      });

      const gradeRecByCanonical = new Map();
      (Array.isArray(reportGradesList) ? reportGradesList : []).forEach((gr) => {
        const rawGrStu = String(gr.student_id || '').trim();
        if (
          !stuIdCandidates.has(rawGrStu) &&
          !stuIdCandidates.has(resolveCanonicalStudentId(rawGrStu))
        ) {
          return;
        }

        const subj = resolveSubjectMeta(gr.subject_id);
        const rawFallbackLabel = String(
          gr?.subject_name || gr?.subject || gr?.subject_label || gr?.subject_id || ''
        ).trim();
        const label = String(subj?.report_label || subj?.name || rawFallbackLabel || '').trim();
        const canonKey = canonicalSubjectKey(label);
        if (!canonKey) return;
        if (!subj && !isValidNumber(gr.final_score)) return;

        const existing = gradeRecByCanonical.get(canonKey);
        const candidateHasScore = isValidNumber(gr.final_score);
        const existingHasScore = existing ? isValidNumber(existing.final_score) : false;
        const candidateHasDesc = Boolean(
          String(gr.competency_desc || gr.highest_desc || gr.lowest_desc || '').trim()
        );
        const existingHasDesc = existing
          ? Boolean(
              String(existing.competency_desc || existing.highest_desc || existing.lowest_desc || '').trim()
            )
          : false;

        let shouldReplace = false;
        if (!existing) {
          shouldReplace = true;
        } else if (candidateHasScore && !existingHasScore) {
          shouldReplace = true;
        } else if (candidateHasScore === existingHasScore) {
          if (candidateHasDesc && !existingHasDesc) {
            shouldReplace = true;
          } else if (candidateHasDesc === existingHasDesc) {
            const preferred = choosePreferredSubjectLabel(
              existing.subjectLabel,
              label,
              candidateHasScore,
              existingHasScore
            );
            shouldReplace = preferred === label;
          }
        }

        if (shouldReplace) {
          gradeRecByCanonical.set(canonKey, {
            ...gr,
            subjectLabel: label,
            kktp: subj?.kktp ?? kktpNum,
          });
        }
      });

      const stuClassUpper = String(stu.class_name || '').trim().toUpperCase();
      const mergedSubjectByCanonical = new Map();

      availableSubjects.forEach((subjName) => {
        const key = canonicalSubjectKey(subjName);
        const metaSubj = officialSubjectsByCanonicalKey.get(key);
        if (
          key &&
          !mergedSubjectByCanonical.has(key) &&
          metaSubj &&
          isSubjectAllowedForClass(metaSubj, stuClassUpper)
        ) {
          mergedSubjectByCanonical.set(key, String(metaSubj.report_label || metaSubj.name || subjName).trim());
        }
      });

      gradeRecByCanonical.forEach((rec, key) => {
        const metaSubj =
          resolveSubjectMeta(rec.subject_id) ||
          officialSubjectsByCanonicalKey.get(key);
        const hasScore = isValidNumber(rec.final_score);
        const allowedByClass = !metaSubj || isSubjectAllowedForClass(metaSubj, stuClassUpper);
        if (rec.subjectLabel && (allowedByClass || hasScore)) {
          const currentLabel = mergedSubjectByCanonical.get(key);
          const nextLabel = choosePreferredSubjectLabel(
            currentLabel,
            rec.subjectLabel,
            hasScore,
            false
          );
          mergedSubjectByCanonical.set(key, nextLabel);
        }
      });

      const allSubjectRows = Array.from(mergedSubjectByCanonical.entries()).map(
        ([canonKey, subjName]) => {
          const matchedGradeRec = gradeRecByCanonical.get(canonKey);
          const matchedExam = bestExamByCanonical.get(canonKey);
          const displayLabel = matchedGradeRec?.subjectLabel || subjName;

          const calc = computeEffectiveSubjectScore(
            stu.id,
            displayLabel,
            matchedExam?.score,
            matchedGradeRec?.final_score
          );

          const groupId = getSubjectGroupId(displayLabel);
          const groupMeta =
            SUBJECT_GROUPS.find((g) => g.id === groupId) || SUBJECT_GROUPS[0];
          const displayScore =
            calc.finalScore !== null ? Math.round(calc.finalScore) : '-';
          const effectiveKktp = matchedGradeRec?.kktp ?? kktpNum;

          return {
            canonKey,
            subject: displayLabel,
            orderWeight: getSubjectOrderWeight(displayLabel),
            groupId,
            groupLabel: groupMeta.label,
            kkm: effectiveKktp,
            examScore: calc.examScore !== null ? calc.examScore : '-',
            teacherFinalScore:
              calc.teacherFinalScore !== null ? calc.teacherFinalScore : '-',
            nonFinalScore: calc.nonFinalScore !== null ? calc.nonFinalScore : '-',
            adjustment: calc.adjustment,
            hasOverride: calc.hasOverride,
            score: displayScore,
            numericScore: calc.finalScore,
            predicateLetter:
              calc.finalScore !== null
                ? getPredicateLetter(calc.finalScore, effectiveKktp)
                : '-',
            predicate:
              calc.finalScore !== null
                ? getPredicateShort(calc.finalScore, effectiveKktp)
                : '-',
            capaian: resolveTeacherDescription(
              matchedGradeRec,
              displayLabel,
              calc.finalScore,
              effectiveKktp
            ),
          };
        }
      );

      const groupedSections = SUBJECT_GROUPS.map((grp) => {
        const rowsInGroup = allSubjectRows
          .filter((r) => r.groupId === grp.id)
          .sort((a, b) => {
            if (a.orderWeight !== b.orderWeight) return a.orderWeight - b.orderWeight;
            return a.subject.localeCompare(b.subject, 'id');
          });
        const validNums = rowsInGroup
          .map((r) => r.numericScore)
          .filter((n) => typeof n === 'number' && Number.isFinite(n));
        const grpAvg =
          validNums.length > 0
            ? (validNums.reduce((a, b) => a + b, 0) / validNums.length).toFixed(2)
            : '-';
        return {
          groupId: grp.id,
          parentHeader: grp.parentHeader,
          groupLabel: grp.label,
          rows: rowsInGroup,
          avgScore: grpAvg,
        };
      });

      const allValidNums = allSubjectRows
        .map((r) => r.numericScore)
        .filter((n) => typeof n === 'number' && Number.isFinite(n));
      const avgScore =
        allValidNums.length > 0
          ? Number(
              (
                allValidNums.reduce((acc, n) => acc + n, 0) /
                allValidNums.length
              ).toFixed(2)
            )
          : null;

      const matchedHomeroomRec = (
        Array.isArray(reportHomeroomRecordsList) ? reportHomeroomRecordsList : []
      ).find((hr) => {
        const rawHrStu = String(hr?.student_id ?? '').trim();
        if (!rawHrStu) return false;
        return (
          stuIdCandidates.has(rawHrStu) ||
          stuIdCandidates.has(resolveCanonicalStudentId(rawHrStu))
        );
      });

      const toDayCount = (val) => {
        const num = Number(val);
        return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : 0;
      };

      const attendance = {
        sick: toDayCount(matchedHomeroomRec?.sick_days),
        permit: toDayCount(matchedHomeroomRec?.permit_days),
        alpha: toDayCount(matchedHomeroomRec?.alpha_days),
      };

      const dbHomeroomNote = String(matchedHomeroomRec?.homeroom_note || '').trim();
      const generatedCatatanWali = generateCatatanWaliKelas({
        nama: stu.name,
        sakit: attendance.sick,
        izin: attendance.permit,
        alpha: attendance.alpha,
        rataRata: avgScore,
        batasBimbingan: kktpNum,
      });
      const catatanWali =
        kokurikulerNotesMap[`wali_${stu.id}`] ??
        (dbHomeroomNote || generatedCatatanWali);

      const promotionStatus = String(matchedHomeroomRec?.promotion_status || '').trim();
      const extracurriculars = Array.isArray(matchedHomeroomRec?.extracurriculars)
        ? matchedHomeroomRec.extracurriculars.filter((e) => e && String(e.name || '').trim() !== '')
        : [];

      return {
        no: idx + 1,
        student: stu,
        subjectRows: allSubjectRows,
        groupedSections,
        avgScore: avgScore !== null ? avgScore.toFixed(2) : '-',
        avgPredicate:
          avgScore !== null ? getPredicateShort(avgScore, kktpNum) : '-',
        attendance,
        extracurriculars,
        catatanWali,
        promotionStatus,
      };
    });
  }, [
    targetStudents,
    relevantSubmissions,
    exams,
    availableSubjects,
    kktpValue,
    kokurikulerNotesMap,
    subjectGroupOverrides,
    gradeAdjustmentsMap,
    reportGradesList,
    reportHomeroomRecordsList,
    officialSubjectsByCanonicalKey,
    resolveCanonicalStudentId,
    resolveSubjectMeta,
  ]);

  const kokurikulerRows = useMemo(() => {
    return nilaiRaporStudentBlocks.map((blk) => {
      const stu = blk.student;
      const numericAvg = parseScoreNumber(blk.avgScore);
      const avg = Number.isFinite(numericAvg) ? numericAvg : 82;

      let level = 'BSH';
      if (avg >= 90) level = 'SAB';
      else if (avg >= 80) level = 'BSH';
      else if (avg >= 75) level = 'SB';
      else level = 'MB';

      const levelLabel =
        level === 'SAB'
          ? 'Sangat Berkembang (SAB)'
          : level === 'BSH'
          ? 'Berkembang Sesuai Harapan (BSH)'
          : level === 'SB'
          ? 'Sedang Berkembang (SB)'
          : 'Mulai Berkembang (MB)';

      const catatan =
        kokurikulerNotesMap[stu.id] ??
        `Dalam mengerjakan projek "${kokurikulerTitle}", peserta didik menunjukkan sikap kolaboratif, menyusun gagasan dengan runtut, serta berperan aktif dalam kegiatan kelompok.`;

      return {
        no: blk.no,
        student: stu,
        name: stu.name || '-',
        nisn: stu.username || '-',
        className: stu.class_name || '-',
        level,
        levelLabel,
        catatan,
      };
    });
  }, [nilaiRaporStudentBlocks, kokurikulerTitle, kokurikulerNotesMap]);

  const legerRows = useMemo(() => {
    return nilaiRaporStudentBlocks.map((blk) => {
      const scoreMap = {};
      blk.subjectRows.forEach((sr) => {
        scoreMap[canonicalSubjectKey(sr.subject)] = sr.score;
      });
      return {
        no: blk.no,
        name: blk.student.name || '-',
        nisn: blk.student.username || '-',
        className: blk.student.class_name || '-',
        scoreMap,
        avgScore: blk.avgScore,
        avgPredicate: blk.avgPredicate,
      };
    });
  }, [nilaiRaporStudentBlocks]);

  const activeDocMeta =
    DOC_TYPES.find((d) => d.id === docType) || DOC_TYPES[0];

  const buildPrintCss = () => `
    * { box-sizing: border-box; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #000000;
      font-size: 8.5pt;
      line-height: 1.28;
      margin: 0;
      padding: 12px;
      background: #ffffff;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sheet-page {
      page-break-after: always;
      break-after: page;
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .sheet-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .sheet-body {
      flex: 1;
    }

    table {
      page-break-inside: auto;
      border-collapse: collapse;
    }
    tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    thead {
      display: table-header-group;
    }
    tfoot {
      display: table-footer-group;
    }

    /* Judul Laporan Hasil Belajar (Rapor) sesuai gambar referensi */
    .rapor-main-title {
      text-align: center;
      font-size: 10.5pt;
      font-weight: 700;
      letter-spacing: 0.3px;
      text-transform: uppercase;
      color: #000000;
      margin: 0 0 8px 0;
    }

    /* Identitas Siswa 2 Kolom tanpa garis kotak */
    .student-ident-wrap {
      margin-bottom: 6px;
    }
    .header-block-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.2pt;
    }
    .header-block-table td {
      padding: 1.8px 3px;
      vertical-align: top;
      color: #000000;
    }
    .ident-label {
      font-weight: 700;
    }

    /* Tabel Utama Rapor (4 Kolom dengan Header Biru Muda & Garis Bawah Ganda) */
    .rapor-main-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.2px solid #000000;
      margin-bottom: 8px;
      font-size: 8pt;
      line-height: 1.25;
    }
    .rapor-main-table th,
    .rapor-main-table td {
      border: 1px solid #000000;
      padding: 2.6px 6px;
      vertical-align: middle;
      color: #000000;
    }
    .rapor-main-table thead th {
      background-color: #dbeafe !important;
      color: #000000;
      font-weight: 700;
      text-align: center;
      font-size: 8.2pt;
      padding: 4px 6px;
      border-bottom: 3px double #000000;
    }
    .rapor-group-row td {
      background-color: #ffffff !important;
      color: #000000;
      font-weight: 700;
      font-size: 8.2pt;
      padding: 3.5px 6px;
      text-align: left;
    }
    .desc-cell {
      font-size: 7.8pt;
      line-height: 1.25;
      text-align: left;
    }
    .arabic-text {
      font-family: "Traditional Arabic", "Amiri", Arial, sans-serif;
      font-size: 9.5pt;
      direction: rtl;
      unicode-bidi: isolate;
    }

    /* Tabel Ekstrakurikuler */
    .ekskul-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.2px solid #000000;
      margin-bottom: 6px;
      font-size: 7.8pt;
      line-height: 1.2;
    }
    .ekskul-table th,
    .ekskul-table td {
      border: 1px solid #000000;
      padding: 2.5px 6px;
      vertical-align: middle;
      color: #000000;
    }
    .ekskul-table thead th {
      background-color: #dbeafe !important;
      color: #000000;
      font-weight: 700;
      text-align: center;
      font-size: 8pt;
      padding: 3px 6px;
      border-bottom: 3px double #000000;
    }

    /* Pembungkus Bawah Terpadu: Ketidakhadiran + Catatan Wali Tinggi Sama Persis */
    .rapor-bottom-block {
      width: 100%;
      page-break-inside: avoid;
      break-inside: avoid;
      margin-top: 10px;
    }
    .rapor-mid-flex {
      display: flex;
      align-items: stretch;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 16px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .rapor-mid-left {
      width: 35%;
      display: flex;
      flex-direction: column;
    }
    .rapor-mid-right {
      width: 65%;
      display: flex;
      flex-direction: column;
    }

    /* Kotak Ketidakhadiran di Kiri (tinggi menyatu 100%) */
    .absensi-table {
      width: 100%;
      height: 100%;
      border-collapse: collapse;
      border: 1.2px solid #000000;
      font-size: 8pt;
    }
    .absensi-table th {
      background-color: #dbeafe !important;
      color: #000000;
      font-weight: 700;
      text-align: left;
      font-size: 8.2pt;
      padding: 4px 7px;
      border: 1px solid #000000;
      border-bottom: 3px double #000000;
      height: 26px;
    }
    .absensi-table td {
      border: 1px solid #000000;
      padding: 4px 7px;
      color: #000000;
    }

    /* Kotak Catatan Wali Kelas di Kanan (tinggi sama persis dengan Ketidakhadiran) */
    .catatan-table {
      width: 100%;
      height: 100%;
      border-collapse: collapse;
      border: 1.2px solid #000000;
      font-size: 8pt;
    }
    .catatan-table th {
      background-color: #dbeafe !important;
      color: #000000;
      font-weight: 700;
      text-align: left;
      font-size: 8.2pt;
      padding: 4px 7px;
      border: 1px solid #000000;
      border-bottom: 3px double #000000;
      height: 26px;
    }
    .catatan-table td {
      border: 1px solid #000000;
      padding: 6px 8px;
      vertical-align: top;
      line-height: 1.35;
      color: #000000;
    }

    /* Baris Tanda Tangan Sejajar Kiri-Kanan */
    .ttd-aligned-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
      font-size: 8pt;
      line-height: 1.3;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .ttd-aligned-table td {
      vertical-align: top;
      color: #000000;
      padding: 0 6px;
    }
    .ttd-gap {
      height: 40px;
    }
    .ttd-name-plain {
      font-weight: 700;
      color: #000000;
      text-transform: uppercase;
    }

    /* Style Dokumen Pelengkap & Kokurikuler */
    .cover-box {
      border: 1.5px solid #000000;
      border-radius: 4px;
      padding: 36px 24px;
      text-align: center;
      min-height: 820px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #ffffff;
    }
    .cover-title {
      font-size: 16pt;
      font-weight: 700;
      color: #000000;
      margin: 4px 0;
      letter-spacing: 0.4px;
    }
    .cover-sub {
      font-size: 11pt;
      font-weight: 600;
      color: #111827;
      margin: 4px 0 24px 0;
    }
    .cover-logo {
      width: 84px;
      height: 84px;
      object-fit: contain;
      margin: 14px auto;
    }
    .cover-field-box {
      border-bottom: 1px solid #000000;
      padding: 6px 12px;
      margin: 6px auto 16px auto;
      max-width: 340px;
      font-weight: 700;
      font-size: 10.5pt;
      color: #000000;
    }
    .cover-footer {
      font-size: 9.5pt;
      font-weight: 600;
      color: #111827;
      border-top: 1px solid #000000;
      padding-top: 12px;
      margin-top: 24px;
    }
    .dinas-bio-sheet {
      padding: 4px 2px;
      color: #000000;
    }
    .dinas-doc-title {
      text-align: center;
      font-size: 10.5pt;
      font-weight: 700;
      letter-spacing: 0.6px;
      text-transform: uppercase;
      color: #000000;
      border-bottom: 1.5px solid #000000;
      padding-bottom: 6px;
      margin: 0 0 12px 0;
    }
    .bio-form-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.3pt;
      line-height: 1.38;
      margin-bottom: 10px;
    }
    .bio-form-table td {
      padding: 2.2px 4px;
      vertical-align: top;
    }
    .bio-no { width: 24px; text-align: left; font-weight: 600; }
    .bio-label { width: 205px; }
    .bio-sub-label { padding-left: 16px !important; }
    .bio-colon { width: 12px; text-align: center; font-weight: 700; }
    .bio-value { border-bottom: 0.5px dotted #64748b; }
    .bio-bottom-grid {
      width: 100%;
      border-collapse: collapse;
      margin-top: 12px;
      page-break-inside: avoid;
    }
    .bio-bottom-grid td { vertical-align: top; }
    .photo-3x4-box {
      width: 3cm;
      height: 4cm;
      border: 1px solid #000000;
      background-color: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      font-size: 7.5pt;
      color: #334155;
      overflow: hidden;
      margin-left: 18px;
    }
    .photo-3x4-box img { width: 100%; height: 100%; object-fit: cover; }
    .principal-sign-block { font-size: 8.3pt; line-height: 1.42; padding-right: 12px; }
    .principal-sign-gap { height: 46px; }
    .principal-sign-name { font-weight: 700; text-decoration: underline; }
    .page-roman-footer { text-align: right; font-size: 7.8pt; color: #475569; margin-top: 8px; font-style: italic; }

    .section-banner {
      text-align: center;
      font-weight: 700;
      font-size: 9.5pt;
      letter-spacing: 0.5px;
      margin: 8px 0 6px 0;
      padding: 3px 0;
      color: #000000;
      border-bottom: 1px solid #000000;
      text-transform: uppercase;
    }
    .grid-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.2px solid #000000;
      margin-bottom: 8px;
      font-size: 7.8pt;
      line-height: 1.28;
    }
    .grid-table th,
    .grid-table td {
      border: 1px solid #000000;
      padding: 3px 5px;
      vertical-align: middle;
      color: #000000;
    }
    .grid-table thead th {
      background-color: #dbeafe !important;
      color: #000000;
      font-weight: 700;
      text-align: center;
      font-size: 8pt;
      border-bottom: 3px double #000000;
    }
    .sub-box-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #000000;
      margin-bottom: 8px;
      font-size: 7.8pt;
      line-height: 1.32;
    }
    .sub-box-table th,
    .sub-box-table td {
      border: 1px solid #000000;
      padding: 4px 6px;
      vertical-align: middle;
    }
    .sub-box-table th {
      background-color: #dbeafe !important;
      color: #000000;
      text-align: center;
      font-weight: 700;
      border-bottom: 3px double #000000;
    }
    .ttd-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 12px;
      font-size: 8pt;
      line-height: 1.35;
      page-break-inside: avoid;
    }
    .ttd-table td {
      width: 33.33%;
      text-align: center;
      vertical-align: top;
      padding: 2px 6px;
    }
    .ttd-name { font-weight: 700; text-decoration: underline; color: #000000; display: inline-block; }
    .ttd-nip { font-size: 7.4pt; color: #111827; display: inline-block; }
    .check-mark {
      font-weight: 700;
      font-size: 10pt;
      text-align: center;
      color: #000000;
    }
    .projek-intro { font-size: 8.2pt; margin-bottom: 8px; padding: 4px 0; text-align: justify; }
    .projek-heading { font-weight: 700; font-size: 8.8pt; color: #000000; margin: 6px 0 4px 0; }

    @media print {
      @page {
        size: A4 portrait;
        margin: 6mm 9mm 6mm 9mm;
      }
      body {
        padding: 0;
        margin: 0;
      }
      .sheet-page {
        min-height: 280mm;
        padding: 0;
      }
      .cover-box {
        min-height: 255mm;
      }
    }
  `;

  const buildStudentMiniHeader = (stu) => {
    const prof = findStudentProfile(stu);
    const bio = extractStudentBiodata(stu, schoolYear, prof, findMasterStudent(stu));
    return `
      <div class="rapor-main-title">LAPORAN HASIL BELAJAR (RAPOR)</div>
      <div class="student-ident-wrap">
        <table class="header-block-table">
          <tr>
            <td class="ident-label" style="width:16%;">Nama</td>
            <td style="width:2%;">:</td>
            <td style="width:42%;">${escapeHtml(String(stu.name || '-').toUpperCase())}</td>
            <td class="ident-label" style="width:16%;">Kelas</td>
            <td style="width:2%;">:</td>
            <td style="width:22%;">${escapeHtml(stu.class_name || '-')}</td>
          </tr>
          <tr>
            <td class="ident-label">NIS/NISN</td>
            <td>:</td>
            <td>${escapeHtml(bio.combinedNisNisn)}</td>
            <td class="ident-label">Fase</td>
            <td>:</td>
            <td>${escapeHtml(faseLabel)}</td>
          </tr>
          <tr>
            <td class="ident-label">Nama Sekolah</td>
            <td>:</td>
            <td>${escapeHtml(String(schoolName || '-').toUpperCase())}</td>
            <td class="ident-label">Semester</td>
            <td>:</td>
            <td>${escapeHtml(semesterLabel)}</td>
          </tr>
          <tr>
            <td class="ident-label">Alamat Sekolah</td>
            <td>:</td>
            <td>${escapeHtml(schoolAddress)}</td>
            <td class="ident-label">Tahun Pelajaran</td>
            <td>:</td>
            <td>${escapeHtml(schoolYear)}</td>
          </tr>
        </table>
      </div>
    `;
  };

  const buildThreeColSignatures = () => `
    <table class="ttd-table">
      <tr>
        <td>
          Orang Tua / Wali Murid
          <div class="ttd-gap"></div>
          ( .............................................. )
        </td>
        <td>
          Kepala Sekolah
          <div class="ttd-gap"></div>
          <span class="ttd-name">${escapeHtml(principalName)}</span><br/>
          <span class="ttd-nip">NIP. ${escapeHtml(principalNip)}</span>
        </td>
        <td>
          ${escapeHtml(formatTitimangsaIndonesia(titimangsa, schoolAddress))}<br/>
          Wali Kelas
          <div class="ttd-gap"></div>
          <span class="ttd-name">${escapeHtml(homeroomName)}</span><br/>
          <span class="ttd-nip">NIP. ${escapeHtml(homeroomNip)}</span>
        </td>
      </tr>
    </table>
  `;

  const buildTwoColRaporSignatures = () => `
    <table class="ttd-two-col">
      <tr>
        <td style="width:55%; padding-left:36px;">
          <br/>
          Orang Tua/Wali,
          <div class="ttd-gap"></div>
        </td>
        <td style="width:45%; text-align:left; padding-left:24px;">
          ${escapeHtml(formatTitimangsaIndonesia(titimangsa, schoolAddress))}<br/>
          Wali Kelas,
          <div class="ttd-gap"></div>
          <span class="ttd-name-plain">${escapeHtml(homeroomName)}</span>
        </td>
      </tr>
    </table>
  `;

  const buildKeteranganDiriPage = (bio) => {
    const photoContent = bio.photoUrl
      ? `<img src="${escapeHtml(bio.photoUrl)}" alt="Pas Foto 3x4" onerror="this.parentNode.innerHTML='Pas Foto<br/>3 &times; 4 cm'" />`
      : `<div>Pas Foto<br/>3 &times; 4 cm</div>`;

    return `
      <div class="sheet-page">
        <div class="dinas-bio-sheet">
          <div class="dinas-doc-title">KETERANGAN TENTANG DIRI PESERTA DIDIK</div>

          <table class="bio-form-table">
            <tbody>
              <tr>
                <td class="bio-no">1.</td>
                <td class="bio-label">Nama Peserta Didik (Lengkap)</td>
                <td class="bio-colon">:</td>
                <td class="bio-value"><strong>${escapeHtml(bio.fullName || '-')}</strong></td>
              </tr>
              <tr>
                <td class="bio-no">2.</td>
                <td class="bio-label">NIS / NISN</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.combinedNisNisn)}</td>
              </tr>
              <tr>
                <td class="bio-no">3.</td>
                <td class="bio-label">Tempat Tanggal Lahir</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.birthPlaceDate)}</td>
              </tr>
              <tr>
                <td class="bio-no">4.</td>
                <td class="bio-label">Jenis Kelamin</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.gender)}</td>
              </tr>
              <tr>
                <td class="bio-no">5.</td>
                <td class="bio-label">Agama</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.religion)}</td>
              </tr>
              <tr>
                <td class="bio-no">6.</td>
                <td class="bio-label">Status dalam Keluarga</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.familyStatus)}</td>
              </tr>
              <tr>
                <td class="bio-no">7.</td>
                <td class="bio-label">Anak ke</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.childOrder)}</td>
              </tr>
              <tr>
                <td class="bio-no">8.</td>
                <td class="bio-label">Alamat Peserta Didik</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.studentAddress)}</td>
              </tr>
              <tr>
                <td class="bio-no">9.</td>
                <td class="bio-label">Nomor Telepon Rumah</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.homePhone)}</td>
              </tr>
              <tr>
                <td class="bio-no">10.</td>
                <td class="bio-label">Sekolah Asal (SMP/MTs)</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.previousSchool)}</td>
              </tr>
              <tr>
                <td class="bio-no">11.</td>
                <td class="bio-label">Diterima di sekolah ini</td>
                <td class="bio-colon">:</td>
                <td class="bio-value-plain"></td>
              </tr>
              <tr>
                <td class="bio-no"></td>
                <td class="bio-label bio-sub-label">Di kelas</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.acceptedClass)}</td>
              </tr>
              <tr>
                <td class="bio-no"></td>
                <td class="bio-label bio-sub-label">Pada tanggal</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.acceptedDate)}</td>
              </tr>
              <tr>
                <td class="bio-no">12.</td>
                <td class="bio-label">Nama Orang Tua</td>
                <td class="bio-colon">:</td>
                <td class="bio-value-plain"></td>
              </tr>
              <tr>
                <td class="bio-no"></td>
                <td class="bio-label bio-sub-label">a. Ayah</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.fatherName)}</td>
              </tr>
              <tr>
                <td class="bio-no"></td>
                <td class="bio-label bio-sub-label">b. Ibu</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.motherName)}</td>
              </tr>
              <tr>
                <td class="bio-no">13.</td>
                <td class="bio-label">Alamat Orang Tua</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.parentAddress)}</td>
              </tr>
              <tr>
                <td class="bio-no"></td>
                <td class="bio-label bio-sub-label">Nomor Telepon Rumah</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.parentPhone)}</td>
              </tr>
              <tr>
                <td class="bio-no">14.</td>
                <td class="bio-label">Pekerjaan Orang Tua</td>
                <td class="bio-colon">:</td>
                <td class="bio-value-plain"></td>
              </tr>
              <tr>
                <td class="bio-no"></td>
                <td class="bio-label bio-sub-label">a. Ayah</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.fatherJob)}</td>
              </tr>
              <tr>
                <td class="bio-no"></td>
                <td class="bio-label bio-sub-label">b. Ibu</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.motherJob)}</td>
              </tr>
              <tr>
                <td class="bio-no">15.</td>
                <td class="bio-label">Nama Wali Peserta Didik</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.guardianName)}</td>
              </tr>
              <tr>
                <td class="bio-no">16.</td>
                <td class="bio-label">Alamat Wali Peserta Didik</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.guardianAddress)}</td>
              </tr>
              <tr>
                <td class="bio-no"></td>
                <td class="bio-label bio-sub-label">Nomor Telepon Rumah</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.guardianPhone)}</td>
              </tr>
              <tr>
                <td class="bio-no">17.</td>
                <td class="bio-label">Pekerjaan Wali Peserta Didik</td>
                <td class="bio-colon">:</td>
                <td class="bio-value">${escapeHtml(bio.guardianJob)}</td>
              </tr>
            </tbody>
          </table>

          <table class="bio-bottom-grid">
            <tr>
              <td style="width: 34%;">
                <div class="photo-3x4-box">${photoContent}</div>
              </td>
              <td style="width: 66%;">
                <div class="principal-sign-block">
                  ${escapeHtml(formatTitimangsaIndonesia(titimangsa, schoolAddress))}<br/>
                  Kepala Sekolah,<br/>
                  <div class="principal-sign-gap"></div>
                  <span class="principal-sign-name">${escapeHtml(principalName)}</span><br/>
                  <span>NIP. ${escapeHtml(principalNip)}</span>
                </div>
              </td>
            </tr>
          </table>

        </div>
      </div>
    `;
  };

  const handlePrintPdf = () => {
    if (!selectedClass) {
      showToast('Pilih kelas terlebih dahulu sebelum mencetak PDF.', 'error');
      return;
    }
    if (targetStudents.length === 0) {
      showToast('Tidak ada data siswa untuk dicetak.', 'error');
      return;
    }

    const win = window.open('', '_blank', 'width=1020,height=740');
    if (!win) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const logoUrl = `${window.location.origin}/logo.png`;
    const formattedTitimangsa = formatTitimangsaIndonesia(titimangsa, schoolAddress);
    const buildStudentPageFooter = (pageNo, totalPages) =>
      `<div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px; font-size:7.8pt; color:#475569;"><span style="font-style:normal; font-weight:600;">${escapeHtml(schoolName)}</span><span style="font-style:italic;">Hal - ${pageNo} / ${totalPages}</span></div>`;

    let pagesHtml = '';

    if (docType === 'dokumen_pelengkap') {
      pagesHtml = targetStudents
        .map((stu) => {
          const pel = docPelengkapRows.find(
            (r) => String(r.student.id) === String(stu.id)
          );
          const bio = pel?.bio || extractStudentBiodata(stu, schoolYear, findStudentProfile(stu), findMasterStudent(stu));
          const ketDiriHtml = buildKeteranganDiriPage(bio).replace(
            /<\/div>\s*<\/div>\s*$/,
            `</div>${buildStudentPageFooter(2, 3)}</div>`
          );

          return `
            <div class="sheet-page">
              <div class="sheet-body">
                <div class="cover-box">
                  <div>
                    <div class="cover-title">RAPOR PESERTA DIDIK</div>
                    <div class="cover-sub">SEKOLAH MENENGAH ATAS (SMA)</div>
                    <img src="${logoUrl}" alt="Logo" class="cover-logo" onerror="this.style.display='none'" />
                    <div style="font-size:8.5pt; color:#475569; margin-top:8px;">Nama Peserta Didik</div>
                    <div class="cover-field-box">${escapeHtml(bio.fullName || '-')}</div>
                    <div style="font-size:8.5pt; color:#475569; margin-top:8px;">NIS / NISN</div>
                    <div class="cover-field-box">${escapeHtml(bio.combinedNisNisn)}</div>
                  </div>
                  <div class="cover-footer">
                    ${escapeHtml(schoolName)} &bull; TAHUN AJARAN ${escapeHtml(schoolYear)}
                  </div>
                </div>
              </div>
              ${buildStudentPageFooter(1, 3)}
            </div>

            ${ketDiriHtml}

            <div class="sheet-page">
              <div class="sheet-body">
                <div class="section-banner">IDENTITAS SATUAN PENDIDIKAN &amp; PESERTA DIDIK</div>
                <table class="grid-table">
                  <thead>
                    <tr>
                      <th style="width:36px;">No</th>
                      <th style="width:210px;">Uraian Data</th>
                      <th>Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style="text-align:center;">1</td>
                      <td><strong>Nama Satuan Pendidikan</strong></td>
                      <td>${escapeHtml(schoolName)}</td>
                    </tr>
                    <tr>
                      <td style="text-align:center;">2</td>
                      <td><strong>NPSN</strong></td>
                      <td>${escapeHtml(npsn)}</td>
                    </tr>
                    <tr>
                      <td style="text-align:center;">3</td>
                      <td><strong>Alamat Satuan Pendidikan</strong></td>
                      <td>${escapeHtml(schoolAddress)}</td>
                    </tr>
                    <tr>
                      <td style="text-align:center;">4</td>
                      <td><strong>Nama Peserta Didik</strong></td>
                      <td><strong>${escapeHtml(bio.fullName || '-')}</strong></td>
                    </tr>
                    <tr>
                      <td style="text-align:center;">5</td>
                      <td><strong>NIS / NISN</strong></td>
                      <td>${escapeHtml(bio.combinedNisNisn)}</td>
                    </tr>
                    <tr>
                      <td style="text-align:center;">6</td>
                      <td><strong>Kelas / Fase</strong></td>
                      <td>${escapeHtml(stu.class_name || '-')} / Fase ${escapeHtml(faseLabel)}</td>
                    </tr>
                    <tr>
                      <td style="text-align:center;">7</td>
                      <td><strong>Nomor Peserta Ujian</strong></td>
                      <td>${escapeHtml(bio.examNumber)}</td>
                    </tr>
                    <tr>
                      <td style="text-align:center;">8</td>
                      <td><strong>Kelengkapan Berkas &amp; Nilai</strong></td>
                      <td>${escapeHtml(pel?.itemsText || '-')} (${escapeHtml(pel?.statusLabel || '-')})</td>
                    </tr>
                  </tbody>
                </table>

                <div class="section-banner">KETERANGAN PINDAH SEKOLAH</div>
                <table class="grid-table">
                  <thead>
                    <tr>
                      <th style="width:80px;">Tanggal</th>
                      <th style="width:90px;">Kelas yang Ditinggalkan</th>
                      <th>Sebab-sebab Keluar atau Atas Permintaan (Tertulis)</th>
                      <th style="width:175px;">Tanda Tangan Kepala Sekolah, Stempel Sekolah, dan Tanda Tangan Orang Tua/Wali</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style="height:64px;">
                      <td></td>
                      <td></td>
                      <td></td>
                      <td></td>
                    </tr>
                  </tbody>
                </table>

                ${buildThreeColSignatures()}
              </div>
              ${buildStudentPageFooter(3, 3)}
            </div>
          `;
        })
        .join('');
    } else if (docType === 'nilai_rapor') {
      pagesHtml = nilaiRaporStudentBlocks
        .map((blk) => {
          const stu = blk.student;

          const groupedHtml = blk.groupedSections
            .filter((sec) => sec.rows.length > 0)
            .map((sec) => {
              const rowsHtml = sec.rows
                .map((sr, rowIdx) => {
                  return `
                    <tr>
                      <td style="text-align:center;">${rowIdx + 1}</td>
                      <td>${escapeHtml(sr.subject)}</td>
                      <td style="text-align:center;">${escapeHtml(String(sr.score))}</td>
                      <td class="desc-cell">${formatDeskripsiWithArabicHtml(sr.capaian)}</td>
                    </tr>
                  `;
                })
                .join('');

              return `
                <tr class="rapor-group-row">
                  <td colspan="4">${escapeHtml(sec.groupLabel)}</td>
                </tr>
                ${rowsHtml}
              `;
            })
            .join('');

          const tableBodyHtml = groupedHtml
            ? groupedHtml
            : `
              <tr>
                <td colspan="4" style="text-align:center; color:#6b7280; padding:10px;">
                  Belum ada nilai mata pelajaran yang terekam pada filter saat ini.
                </td>
              </tr>
            `;

          return `
            <!-- HALAMAN 1: FOKUS CAPAIAN NILAI AKADEMIK -->
            <div class="sheet-page">
              <div class="sheet-body">
                ${buildStudentMiniHeader(stu)}

                <table class="rapor-main-table">
                  <thead>
                    <tr>
                      <th style="width:30px;">No</th>
                      <th style="width:190px;">Mata Pelajaran</th>
                      <th style="width:45px;">Nilai</th>
                      <th>Capaian Kompetensi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${tableBodyHtml}
                  </tbody>
                </table>
              </div>
              ${buildStudentPageFooter(1, 2)}
            </div>

            <!-- HALAMAN 2: EKSTRAKURIKULER, KETIDAKHADIRAN, CATATAN WALI & TANDA TANGAN -->
            <div class="sheet-page">
              <div class="sheet-body">
                ${buildStudentMiniHeader(stu)}

                <!-- Tabel Ekstrakurikuler -->
                <table class="ekskul-table" style="margin-bottom: 12px;">
                  <thead>
                    <tr>
                      <th style="width:30px;">No</th>
                      <th style="width:235px;">Ekstrakurikuler</th>
                      <th>Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${
                      blk.extracurriculars && blk.extracurriculars.length > 0
                        ? blk.extracurriculars
                            .map((ek, ekIdx) => {
                              const namaEkskul = escapeHtml(ek.name || '-');
                              const predText = ek.predicate ? ` (${escapeHtml(ek.predicate)})` : '';
                              const ketText = ek.note
                                ? escapeHtml(ek.note)
                                : `Peserta didik telah mengikuti kegiatan ${namaEkskul}${predText}.`;
                              return `
                                <tr>
                                  <td style="text-align:center;">${ekIdx + 1}</td>
                                  <td>${namaEkskul}</td>
                                  <td>${ketText}</td>
                                </tr>
                              `;
                            })
                            .join('')
                        : `
                          <tr>
                            <td style="text-align:center;">1</td>
                            <td>-</td>
                            <td>-</td>
                          </tr>
                        `
                    }
                  </tbody>
                </table>

                <!-- Blok Bawah: Ketidakhadiran & Catatan Wali Tinggi Sama Persis + TTD Sejajar -->
                <div class="rapor-bottom-block">
                  <div class="rapor-mid-flex">
                    <div class="rapor-mid-left">
                      <table class="absensi-table">
                        <thead>
                          <tr>
                            <th colspan="2">Ketidakhadiran</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td style="width:64%;">Sakit</td>
                            <td style="text-align:center;">${escapeHtml(String(blk.attendance?.sick ?? 0))} Hari</td>
                          </tr>
                          <tr>
                            <td>Izin</td>
                            <td style="text-align:center;">${escapeHtml(String(blk.attendance?.permit ?? 0))} Hari</td>
                          </tr>
                          <tr>
                            <td>Tanpa Keterangan</td>
                            <td style="text-align:center;">${escapeHtml(String(blk.attendance?.alpha ?? 0))} Hari</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div class="rapor-mid-right">
                      <table class="catatan-table">
                        <thead>
                          <tr>
                            <th>Catatan Wali Kelas</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>${escapeHtml(blk.catatanWali)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <table class="ttd-aligned-table" style="margin-top: 14px;">
                    <tbody>
                      <tr>
                        <td style="width:58%; padding-left:24px;">
                          Mengetahui,<br/>
                          Orang Tua/Wali,
                          <div class="ttd-gap" style="height:52px;"></div>
                          ( ........................................ )
                        </td>
                        <td style="width:42%; padding-left:16px;">
                          ${escapeHtml(formatTitimangsaIndonesia(titimangsa, schoolAddress))}<br/>
                          Wali Kelas,
                          <div class="ttd-gap" style="height:52px;"></div>
                          <span class="ttd-name-plain">${escapeHtml(homeroomName)}</span>${homeroomNip && homeroomNip !== '-' ? `<br/><span>NIP. ${escapeHtml(homeroomNip)}</span>` : ''}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              ${buildStudentPageFooter(2, 2)}
            </div>
          `;
        })
        .join('');
    } else {
      pagesHtml = kokurikulerRows
        .map((kr) => {
          const stu = kr.student;
          const mark = (code) => (kr.level === code ? '✓' : '');
          return `
            <div class="sheet-page">
              <div class="sheet-body">
                ${buildStudentMiniHeader(stu)}

                <div class="section-banner">RAPOR PROJEK / KOKURIKULER</div>
                <div class="projek-intro">
                  ${escapeHtml(kokurikulerDesc)}
                </div>

                <div class="projek-heading">Projek 1 | ${escapeHtml(kokurikulerTitle)}</div>
                <table class="grid-table">
                  <thead>
                    <tr>
                      <th rowspan="2">Dimensi &amp; Elemen (${escapeHtml(kokurikulerDimensi)})</th>
                      <th style="width:62px;">Mulai Berkembang</th>
                      <th style="width:62px;">Sedang Berkembang</th>
                      <th style="width:74px;">Berkembang Sesuai Harapan</th>
                      <th style="width:62px;">Sangat Berkembang</th>
                    </tr>
                    <tr>
                      <th style="font-size:7.5pt;">MB</th>
                      <th style="font-size:7.5pt;">SB</th>
                      <th style="font-size:7.5pt;">BSH</th>
                      <th style="font-size:7.5pt;">SAB</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <strong>Capaian Perkembangan:</strong> ${escapeHtml(kr.levelLabel)}<br/>
                        Menunjukkan kemampuan mengenali masalah, mengolah informasi, bekerja sama dalam kelompok, serta menyampaikan hasil kegiatan secara terstruktur.
                      </td>
                      <td class="check-mark">${mark('MB')}</td>
                      <td class="check-mark">${mark('SB')}</td>
                      <td class="check-mark">${mark('BSH')}</td>
                      <td class="check-mark">${mark('SAB')}</td>
                    </tr>
                  </tbody>
                </table>

                <table class="sub-box-table">
                  <thead>
                    <tr>
                      <th style="text-align:left;">Catatan Proses</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style="height:56px;">
                      <td>${escapeHtml(kr.catatan)}</td>
                    </tr>
                  </tbody>
                </table>

                <p style="font-size:7.6pt; color:#4b5563; margin:4px 0 8px 0;">
                  <strong>Keterangan:</strong> MB = Mulai Berkembang &bull; SB = Sedang Berkembang &bull; BSH = Berkembang Sesuai Harapan &bull; SAB = Sangat Berkembang.
                </p>

                ${buildThreeColSignatures()}
              </div>
            </div>
          `;
        })
        .join('');
    }

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Cetak Rapor ${escapeHtml(activeDocMeta.label)} - ${escapeHtml(selectedClass)}</title>
        <style>${buildPrintCss()}</style>
      </head>
      <body>
        ${pagesHtml}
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

  const handleExportExcel = () => {
    if (!selectedClass) {
      showToast('Pilih kelas terlebih dahulu sebelum mengunduh Excel.', 'error');
      return;
    }
    if (targetStudents.length === 0) {
      showToast('Tidak ada data siswa untuk diekspor.', 'error');
      return;
    }

    let rows = [];
    let sheetName = 'Rapor_Siswa';

    if (docType === 'nilai_rapor') {
      sheetName = 'Laporan_Hasil_Belajar';
      nilaiRaporStudentBlocks.forEach((blk) => {
        if (blk.subjectRows.length === 0) {
          rows.push({
            No: blk.no,
            Nama_Peserta_Didik: blk.student.name || '-',
            NIS_NISN: blk.student.username || '-',
            Kelas: blk.student.class_name || '-',
            Fase: faseLabel,
            Kelompok_Mapel: '-',
            Mata_Pelajaran: '-',
            Nilai: '-',
            Capaian_Kompetensi: 'Belum ada nilai masuk',
          });
        } else {
          blk.groupedSections
            .filter((sec) => sec.rows.length > 0)
            .forEach((sec) => {
              sec.rows.forEach((sr, idx) => {
                rows.push({
                  No: idx + 1,
                  Nama_Peserta_Didik: blk.student.name || '-',
                  NIS_NISN: blk.student.username || '-',
                  Kelas: blk.student.class_name || '-',
                  Fase: faseLabel,
                  Kelompok_Mapel: sec.groupLabel,
                  Mata_Pelajaran: sr.subject,
                  Nilai: sr.score,
                  Capaian_Kompetensi: sr.capaian,
                });
              });
            });
        }
      });
    } else if (docType === 'kokurikuler') {
      sheetName = 'Kokurikuler';
      rows = kokurikulerRows.map((kr) => ({
        No: kr.no,
        Nama_Peserta_Didik: kr.name,
        NIS_NISN: kr.nisn,
        Kelas: kr.className,
        Fase: faseLabel,
        Projek: kokurikulerTitle,
        Capaian: kr.levelLabel,
        Catatan_Proses: kr.catatan,
      }));
    } else {
      sheetName = 'Dokumen_Pelengkap';
      rows = docPelengkapRows.map((r) => ({
        No: r.no,
        No_Peserta: r.examNumber,
        NIS_NISN: r.nisn,
        Nama_Peserta_Didik: r.name,
        Kelas: r.className,
        Kelengkapan_Data: r.itemsText,
        Status: r.statusLabel,
      }));
    }

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, `Cetak_Rapor_${docType}_${selectedClass}.xlsx`);
    showToast(`File Excel ${activeDocMeta.label} berhasil diunduh.`);
  };

  const ActiveIcon = activeDocMeta.icon;
  const activeEditorBlock =
    nilaiRaporStudentBlocks.find(
      (b) => String(b.student.id) === String(activeEditorStudentId)
    ) ||
    nilaiRaporStudentBlocks[0] ||
    null;

  return (
    <div className="space-y-4">
      {viewMode === 'leger_rapor' ? (
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-extrabold text-slate-800 text-base">
                Leger Rapor Peserta Didik
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rekap nilai akhir hasil input guru seluruh mata pelajaran dan rata-rata per peserta didik.
              </p>
            </div>
            <div className="w-full sm:w-60">
              <select
                value={selectedClass}
                onChange={(e) => {
                  setSelectedClass(e.target.value);
                  setSelectedStudentId('ALL');
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white text-slate-800 focus:border-indigo-500 outline-none"
              >
                <option value="">-- Pilih Kelas --</option>
                {availableClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    Kelas {cls}
                  </option>
                ))}
                <option value="ALL">Semua Kelas ({students.length} Siswa)</option>
              </select>
            </div>
          </div>

          {!selectedClass ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              Pilih kelas terlebih dahulu untuk menampilkan Leger Rapor.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-12">No</th>
                    <th className="px-3 py-2.5">Nama Peserta Didik</th>
                    <th className="px-3 py-2.5">Kelas</th>
                    {availableSubjects.map((subj) => (
                      <th key={subj} className="px-3 py-2.5 text-center">
                        {subj}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-center">Rata-Rata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {legerRows.map((row) => (
                    <tr key={`${row.no}_${row.name}`} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2.5 text-center text-slate-500">{row.no}</td>
                      <td className="px-3 py-2.5 font-bold text-slate-800">{row.name}</td>
                      <td className="px-3 py-2.5 font-bold">{row.className}</td>
                      {availableSubjects.map((subj) => (
                        <td key={subj} className="px-3 py-2.5 text-center font-semibold">
                          {row.scoreMap[canonicalSubjectKey(subj)] ?? '-'}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-center font-extrabold text-indigo-700">
                        {row.avgScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-extrabold text-slate-800 text-base">
                  Cetak Rapor — {schoolName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih jenis dokumen, kelas, dan siswa lalu cetak PDF atau ekspor Excel.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {docType === 'nilai_rapor' && availableSubjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSubjectGrouping((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                      showSubjectGrouping
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                        : 'border-slate-300 hover:bg-slate-50 text-slate-700 bg-white'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Pengelompokan Mapel</span>
                    {showSubjectGrouping ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}

                {docType === 'nilai_rapor' && nilaiRaporStudentBlocks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowGradeAdjustment((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                      showGradeAdjustment
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                        : 'border-slate-300 hover:bg-slate-50 text-slate-700 bg-white'
                    }`}
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    <span>Penyesuaian Nilai</span>
                    {showGradeAdjustment ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowAdvancedConfig((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    showAdvancedConfig
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-300 hover:bg-slate-50 text-slate-700 bg-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>
                    {showAdvancedConfig ? 'Sembunyikan Pengaturan' : 'Pengaturan Sekolah & TTD'}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {DOC_TYPES.map((item) => {
                const IconComp = item.icon;
                const active = docType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDocType(item.id)}
                    className={`text-left p-3.5 rounded-2xl border transition ${
                      active
                        ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-200'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <IconComp
                        className={`w-4 h-4 ${
                          active ? 'text-indigo-700' : 'text-slate-500'
                        }`}
                      />
                      <span
                        className={`text-xs font-extrabold ${
                          active ? 'text-indigo-900' : 'text-slate-800'
                        }`}
                      >
                        {item.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      {item.shortDesc}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  1. Pilih Kelas
                </label>
                <select
                  value={selectedClass}
                  onChange={(e) => {
                    setSelectedClass(e.target.value);
                    setSelectedStudentId('ALL');
                    setActiveEditorStudentId('');
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold outline-none ${
                    !selectedClass
                      ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                      : 'border-slate-300 bg-white text-slate-800 focus:border-indigo-500'
                  }`}
                >
                  <option value="">-- Pilih Kelas --</option>
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      Kelas {cls}
                    </option>
                  ))}
                  <option value="ALL">Semua Kelas ({students.length} Siswa)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  2. Pilih Siswa
                </label>
                <select
                  disabled={!selectedClass}
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold bg-white text-slate-700 disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 outline-none"
                >
                  <option value="ALL">Semua Siswa ({classStudents.length})</option>
                  {classStudents.map((stu) => (
                    <option key={stu.id} value={stu.id}>
                      {stu.name} ({stu.class_name || '-'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Export Excel</span>
              </button>
              <button
                type="button"
                onClick={handlePrintPdf}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
              >
                <Printer className="w-4 h-4" />
                <span>Print PDF ({activeDocMeta.label})</span>
              </button>
            </div>

            {showAdvancedConfig && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Satuan Pendidikan &amp; NPSN
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={npsn}
                      onChange={(e) => setNpsn(e.target.value)}
                      placeholder="NPSN"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Semester, Fase &amp; Tahun Pelajaran
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="text"
                      value={semesterLabel}
                      onChange={(e) => setSemesterLabel(e.target.value)}
                      placeholder="1 (Ganjil)"
                      className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={faseLabel}
                      onChange={(e) => setFaseLabel(e.target.value)}
                      placeholder="E"
                      className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={schoolYear}
                      onChange={(e) => setSchoolYear(e.target.value)}
                      placeholder="2026/2027"
                      className="w-full px-2 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Wali Kelas &amp; NIP
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={homeroomName}
                      onChange={(e) => setHomeroomName(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={homeroomNip}
                      onChange={(e) => setHomeroomNip(e.target.value)}
                      placeholder="NIP"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Kepala Sekolah &amp; NIP
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={principalName}
                      onChange={(e) => setPrincipalName(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                    <input
                      type="text"
                      value={principalNip}
                      onChange={(e) => setPrincipalNip(e.target.value)}
                      placeholder="NIP"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Alamat Sekolah
                  </label>
                  <input
                    type="text"
                    value={schoolAddress}
                    onChange={(e) => setSchoolAddress(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tempat &amp; Tanggal TTD
                  </label>
                  <input
                    type="text"
                    value={titimangsa}
                    onChange={(e) => setTitimangsa(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    KKTP / Batas Ketuntasan
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={kktpValue}
                    onChange={(e) => setKktpValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Dimensi Projek
                  </label>
                  <input
                    type="text"
                    value={kokurikulerDimensi}
                    onChange={(e) => setKokurikulerDimensi(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                  />
                </div>

                {docType === 'kokurikuler' && (
                  <>
                    <div className="sm:col-span-2 lg:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Judul Projek Kokurikuler
                      </label>
                      <input
                        type="text"
                        value={kokurikulerTitle}
                        onChange={(e) => setKokurikulerTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Deskripsi Projek
                      </label>
                      <input
                        type="text"
                        value={kokurikulerDesc}
                        onChange={(e) => setKokurikulerDesc(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                      />
                    </div>
                  </>
                )}

                {docType === 'dokumen_pelengkap' && (
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Keterangan Kenaikan Kelas
                    </label>
                    <input
                      type="text"
                      value={ketKenaikan}
                      onChange={(e) => setKetKenaikan(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white text-slate-800"
                    />
                  </div>
                )}

                <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500">
                    Perubahan otomatis tersimpan lokal dan dapat disinkronkan permanen ke database.
                  </span>
                  <button
                    type="button"
                    disabled={isSavingSettings}
                    onClick={handleSavePermanentSettings}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSavingSettings ? 'Menyimpan...' : 'Simpan Permanen'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {!selectedClass ? (
            <div className="bg-white p-12 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <ActiveIcon className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                Pilih Kelas Terlebih Dahulu untuk Memuat {activeDocMeta.label}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Pilih kelas dan siswa untuk melihat pratinjau lalu cetak PDF atau ekspor Excel.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {docType === 'nilai_rapor' && (
                <>
                  {showSubjectGrouping && availableSubjects.length > 0 && (
                    <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Layers className="w-4 h-4 text-indigo-600" />
                          <h3 className="text-xs sm:text-sm font-extrabold text-slate-800">
                            Pengelompokan Mata Pelajaran (Kelompok A / B / C)
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowSubjectGrouping(false)}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Sembunyikan
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {availableSubjects.map((subj) => {
                          const grpVal = getSubjectGroupId(subj);
                          return (
                            <div
                              key={subj}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70"
                            >
                              <span className="text-xs font-bold text-slate-800 truncate">
                                {subj}
                              </span>
                              <select
                                value={grpVal}
                                onChange={(e) =>
                                  handleChangeSubjectGroup(subj, e.target.value)
                                }
                                className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-indigo-800"
                              >
                                <option value="kelompok_a">Kelompok A (Umum)</option>
                                <option value="kelompok_b">Kelompok B (Umum)</option>
                                <option value="kelompok_c">Kelompok C (Peminatan)</option>
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {showGradeAdjustment && nilaiRaporStudentBlocks.length > 0 && (
                    <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PenLine className="w-4 h-4 text-indigo-600" />
                          <div>
                            <h3 className="text-xs sm:text-sm font-extrabold text-slate-800">
                              Input Nilai Non-Akhir &amp; Penyesuaian Nilai Akhir
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              Nilai rapor diambil dari hasil akhir input guru. Kolom Nilai Ujian hanya ditampilkan sebagai referensi pembanding.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <select
                            value={activeEditorBlock?.student?.id || ''}
                            onChange={(e) => setActiveEditorStudentId(e.target.value)}
                            className="w-full sm:w-64 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
                          >
                            {nilaiRaporStudentBlocks.map((b) => (
                              <option key={b.student.id} value={b.student.id}>
                                {b.no}. {b.student.name} ({b.student.class_name || '-'})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setShowGradeAdjustment(false)}
                            className="text-xs font-semibold text-slate-500 hover:text-slate-800 shrink-0"
                          >
                            Sembunyikan
                          </button>
                        </div>
                      </div>

                      {activeEditorBlock && (
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                              <tr>
                                <th className="px-3 py-2">Mata Pelajaran</th>
                                <th className="px-3 py-2 text-center">Nilai Rapor Guru</th>
                                <th className="px-3 py-2 text-center">Ref. Ujian</th>
                                <th className="px-3 py-2 text-center">Nilai Non-Akhir</th>
                                <th className="px-3 py-2 text-center">Koreksi (+/-)</th>
                                <th className="px-3 py-2 text-center">Nilai Akhir Manual</th>
                                <th className="px-3 py-2 text-center">Hasil Akhir</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {activeEditorBlock.subjectRows.map((sr) => {
                                const entry = getAdjustmentEntry(
                                  activeEditorBlock.student.id,
                                  sr.subject
                                );
                                return (
                                  <tr key={sr.canonKey || sr.subject} className="hover:bg-slate-50/80">
                                    <td className="px-3 py-2 font-bold text-slate-800">
                                      {sr.subject}
                                    </td>
                                    <td className="px-3 py-2 text-center font-bold text-emerald-700">
                                      {sr.teacherFinalScore}
                                    </td>
                                    <td className="px-3 py-2 text-center font-semibold text-slate-500">
                                      {sr.examScore}
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.5"
                                        placeholder="0-100"
                                        value={entry.nonFinalScore}
                                        onChange={(e) =>
                                          updateAdjustmentEntry(
                                            activeEditorBlock.student.id,
                                            sr.subject,
                                            { nonFinalScore: e.target.value }
                                          )
                                        }
                                        className="w-20 px-2 py-1 rounded-lg border border-slate-300 text-center text-xs font-bold"
                                      />
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                      <input
                                        type="number"
                                        min="-50"
                                        max="50"
                                        step="0.5"
                                        placeholder="+/-"
                                        value={entry.adjustment}
                                        onChange={(e) =>
                                          updateAdjustmentEntry(
                                            activeEditorBlock.student.id,
                                            sr.subject,
                                            { adjustment: e.target.value }
                                          )
                                        }
                                        className="w-20 px-2 py-1 rounded-lg border border-slate-300 text-center text-xs font-bold"
                                      />
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.5"
                                        placeholder="Opsional"
                                        value={entry.finalOverride}
                                        onChange={(e) =>
                                          updateAdjustmentEntry(
                                            activeEditorBlock.student.id,
                                            sr.subject,
                                            { finalOverride: e.target.value }
                                          )
                                        }
                                        className="w-24 px-2 py-1 rounded-lg border border-indigo-300 text-center text-xs font-bold text-indigo-900"
                                      />
                                    </td>
                                    <td className="px-3 py-2 text-center font-extrabold text-indigo-700">
                                      {sr.score}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {nilaiRaporStudentBlocks.map((blk) => (
                    <div
                      key={blk.student.id}
                      className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden"
                    >
                      <div className="px-5 py-3 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-extrabold text-slate-800">
                            {blk.no}. {blk.student.name || '-'}
                          </span>
                          <span className="text-xs text-slate-500 ml-2">
                            &bull; Kelas {blk.student.class_name || '-'} &bull; Fase {faseLabel} &bull; NIS/NISN: {blk.student.username || '-'}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-indigo-700">
                          Rata-Rata: {blk.avgScore} ({blk.avgPredicate})
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-sky-100 text-slate-900 text-xs border-b-2 border-slate-800">
                            <tr>
                              <th className="px-3 py-2.5 w-12 text-center">No</th>
                              <th className="px-3 py-2.5">Mata Pelajaran</th>
                              <th className="px-3 py-2.5 text-center w-20">Nilai</th>
                              <th className="px-3 py-2.5">Capaian Kompetensi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {blk.groupedSections.some((s) => s.rows.length > 0) ? (
                              blk.groupedSections
                                .filter((sec) => sec.rows.length > 0)
                                .map((sec) => (
                                  <React.Fragment key={sec.groupId}>
                                    <tr className="bg-white">
                                      <td
                                        colSpan="4"
                                        className="px-3 py-1.5 text-xs font-extrabold text-slate-900"
                                      >
                                        {sec.groupLabel}
                                      </td>
                                    </tr>
                                    {sec.rows.map((sr, i) => (
                                      <tr key={sr.canonKey || sr.subject} className="hover:bg-slate-50/80">
                                        <td className="px-3 py-2 text-center text-slate-700">
                                          {i + 1}
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-800">
                                          {sr.subject}
                                        </td>
                                        <td className="px-3 py-2 text-center font-extrabold text-slate-900">
                                          {sr.score}
                                        </td>
                                        <td className="px-3 py-2 text-xs text-slate-700">
                                          {sr.capaian}
                                        </td>
                                      </tr>
                                    ))}
                                  </React.Fragment>
                                ))
                            ) : (
                              <tr>
                                <td colSpan="4" className="px-4 py-6 text-center text-xs text-slate-400">
                                  Belum ada nilai mata pelajaran yang masuk.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-4 rounded-xl border border-slate-200 bg-white p-3">
                          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-2">
                            Ketidakhadiran (Wali Kelas)
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="rounded-lg bg-slate-50 border border-slate-200/80 py-1.5 px-2">
                              <div className="text-[11px] text-slate-500">Sakit</div>
                              <div className="text-xs font-extrabold text-slate-800 mt-0.5">
                                {blk.attendance?.sick ?? 0} Hari
                              </div>
                            </div>
                            <div className="rounded-lg bg-slate-50 border border-slate-200/80 py-1.5 px-2">
                              <div className="text-[11px] text-slate-500">Izin</div>
                              <div className="text-xs font-extrabold text-slate-800 mt-0.5">
                                {blk.attendance?.permit ?? 0} Hari
                              </div>
                            </div>
                            <div className="rounded-lg bg-slate-50 border border-slate-200/80 py-1.5 px-2">
                              <div className="text-[11px] text-slate-500">Tanpa Ket.</div>
                              <div className="text-xs font-extrabold text-rose-700 mt-0.5">
                                {blk.attendance?.alpha ?? 0} Hari
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="md:col-span-8 rounded-xl border border-slate-200 bg-white p-3">
                          <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                            Catatan Wali Kelas
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">
                            {blk.catatanWali}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              )}

              {docType === 'kokurikuler' && (
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                  <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-800 uppercase">
                      Pratinjau Kokurikuler / Projek ({targetStudents.length} Siswa)
                    </span>
                    <span className="text-xs text-slate-500">Fase: {faseLabel}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3 w-12 text-center">No</th>
                          <th className="px-4 py-3">Nama Peserta Didik</th>
                          <th className="px-4 py-3">Kelas</th>
                          <th className="px-4 py-3 text-center">Capaian (MB/SB/BSH/SAB)</th>
                          <th className="px-4 py-3">Catatan Proses (Dapat Diedit)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {kokurikulerRows.map((r) => (
                          <tr key={r.student.id} className="hover:bg-slate-50/80">
                            <td className="px-4 py-3 text-center text-slate-500">{r.no}</td>
                            <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                            <td className="px-4 py-3 font-bold">{r.className}</td>
                            <td className="px-4 py-3 text-center">
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                                {r.levelLabel}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="text"
                                value={r.catatan}
                                onChange={(e) =>
                                  setKokurikulerNotesMap((prev) => ({
                                    ...prev,
                                    [r.student.id]: e.target.value,
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 bg-white"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {docType === 'dokumen_pelengkap' && (
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                  <div className="px-5 py-3.5 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-800 uppercase">
                      Pratinjau Dokumen Pelengkap ({targetStudents.length} Siswa)
                    </span>
                    <UserCheck className="w-4 h-4 text-indigo-700" />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3 w-12 text-center">No</th>
                          <th className="px-4 py-3">No. Peserta</th>
                          <th className="px-4 py-3">NIS / NISN</th>
                          <th className="px-4 py-3">Nama Peserta Didik</th>
                          <th className="px-4 py-3">Kelas</th>
                          <th className="px-4 py-3">Kelengkapan Berkas / Data</th>
                          <th className="px-4 py-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {docPelengkapRows.map((r) => (
                          <tr key={r.student.id} className="hover:bg-slate-50/80">
                            <td className="px-4 py-3 text-center text-slate-500">{r.no}</td>
                            <td className="px-4 py-3 font-mono text-xs">{r.examNumber}</td>
                            <td className="px-4 py-3 font-mono text-xs">{r.nisn}</td>
                            <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                            <td className="px-4 py-3 font-bold">{r.className}</td>
                            <td className="px-4 py-3 text-xs text-slate-700">{r.itemsText}</td>
                            <td className="px-4 py-3 text-center">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                  r.isComplete
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {r.statusLabel}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
