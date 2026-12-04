import React, { useEffect, useState } from 'react';
import { Printer, RefreshCw, Lock } from 'lucide-react';
import { supabase } from '../../lib/supabase';

export default function StudentReportModule({ currentUser, showToast }) {
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState(null);
  const [profile, setProfile] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [grades, setGrades] = useState([]);
  const [homeroomRecord, setHomeroomRecord] = useState(null);
  const [cocurriculars, setCocurriculars] = useState([]);

  const notify = (msg, type = 'success') => {
    if (typeof showToast === 'function') showToast(msg, type);
  };

  const loadStudentReport = async () => {
    if (!currentUser?.id) return;
    setLoading(true);
    try {
      const { data: setRow, error: sErr } = await supabase
        .from('report_settings')
        .select(
          'school_name, npsn, school_address, city_name, principal_name, principal_nip, academic_year, semester, report_date, allow_student_download'
        )
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (sErr) throw sErr;

      const activeSet = setRow || {
        school_name: 'Sekolah',
        academic_year: '2026/2027',
        semester: 'Ganjil',
        allow_student_download: false,
      };
      setSettings(activeSet);

      if (!activeSet.allow_student_download) {
        setGrades([]);
        return;
      }

      const studentIdStr = String(currentUser.id);
      const className = String(currentUser.class_name || '').trim();

      const [
        { data: profRow },
        { data: subjRows },
        { data: gradeRows },
        { data: hrRow },
        { data: cuRows },
      ] = await Promise.all([
        supabase
          .from('report_student_profiles')
          .select('nis, nisn, birth_place, birth_date, father_name, mother_name')
          .eq('student_id', studentIdStr)
          .maybeSingle(),
        supabase
          .from('report_subjects')
          .select('id, code, name, report_label, report_group, report_sort_order, kktp, is_active')
          .eq('is_active', true)
          .order('report_sort_order', { ascending: true, nullsFirst: false })
          .order('name', { ascending: true }),
        supabase
          .from('report_grades')
          .select(
            'id, subject_id, slm_avg, sts_score, sas_score, final_score, competency_desc, is_published'
          )
          .eq('academic_year', activeSet.academic_year)
          .eq('semester', activeSet.semester)
          .eq('student_id', studentIdStr)
          .eq('is_published', true),
        supabase
          .from('report_homeroom_records')
          .select('sick_days, permit_days, alpha_days, extracurriculars, homeroom_note, promotion_status')
          .eq('academic_year', activeSet.academic_year)
          .eq('semester', activeSet.semester)
          .eq('student_id', studentIdStr)
          .maybeSingle(),
        className
          ? supabase
              .from('report_p5_records')
              .select('id, record_type, project_theme, project_title, predicate_code, process_note')
              .eq('academic_year', activeSet.academic_year)
              .eq('semester', activeSet.semester)
              .eq('class_name', className)
              .eq('student_id', studentIdStr)
          : Promise.resolve({ data: [] }),
      ]);

      setProfile(profRow || null);
      setSubjects(subjRows || []);
      setGrades(gradeRows || []);
      setHomeroomRecord(hrRow || null);
      setCocurriculars(cuRows || []);
    } catch (err) {
      notify(`Gagal memuat rapor: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudentReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]);

  const handlePrintStudentReport = () => {
    if (!settings?.allow_student_download) {
      notify('Akses cetak rapor belum dibuka oleh Admin.', 'error');
      return;
    }

    const win = window.open('', '_blank', 'width=920,height=720');
    if (!win) {
      notify('Pop-up diblokir browser. Izinkan pop-up untuk mencetak rapor.', 'error');
      return;
    }

    const gradeBySubject = new Map(grades.map((g) => [String(g.subject_id), g]));
    const subjectRowsHtml = subjects
      .map((subj, idx) => {
        const g = gradeBySubject.get(String(subj.id));
        const label = subj.report_label || subj.name;
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td><strong>${label}</strong></td>
            <td style="text-align:center;">${g?.final_score ?? '-'}</td>
            <td style="font-size:11px;">${g?.competency_desc || '-'}</td>
          </tr>
        `;
      })
      .join('');

    const ekskulList = Array.isArray(homeroomRecord?.extracurriculars)
      ? homeroomRecord.extracurriculars
      : [];
    const ekskulHtml =
      ekskulList.length > 0
        ? ekskulList
            .map(
              (ex, i) => `
              <tr>
                <td style="text-align:center;">${i + 1}</td>
                <td>${ex.name || '-'}</td>
                <td style="text-align:center;">${ex.predicate || '-'}</td>
                <td>${ex.note || '-'}</td>
              </tr>
            `
            )
            .join('')
        : `<tr><td colspan="4" style="text-align:center;color:#64748b;">Tidak ada data ekstrakurikuler</td></tr>`;

    const cucoHtml =
      cocurriculars.length > 0
        ? cocurriculars
            .map(
              (c) => `
              <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;margin-bottom:8px;font-size:11.5px;">
                <div><strong>${c.project_title}</strong> (${(c.record_type || 'p5').toUpperCase()}) — Predikat: <strong>${c.predicate_code || '-'}</strong></div>
                <div style="color:#475569;margin-top:2px;">Tema: ${c.project_theme || '-'}</div>
                <div style="margin-top:4px;">${c.process_note || '-'}</div>
              </div>
            `
            )
            .join('')
        : `<p style="font-size:11.5px;color:#64748b;">Belum ada catatan kokurikuler / P5.</p>`;

    const dateFormatted = settings.report_date
      ? new Date(`${settings.report_date}T00:00:00`).toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Rapor - ${currentUser?.name || 'Siswa'}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #0f172a; }
          h2 { text-align: center; text-transform: uppercase; margin: 0 0 4px 0; font-size: 16px; }
          p.sub { text-align: center; margin: 0 0 16px 0; font-size: 12px; color: #475569; }
          .meta { width: 100%; font-size: 12px; margin-bottom: 14px; }
          .meta td { padding: 3px 6px; vertical-align: top; }
          table.data { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 14px; }
          table.data th, table.data td { border: 1px solid #94a3b8; padding: 6px 8px; vertical-align: top; }
          table.data th { background: #f1f5f9; text-align: center; }
          h3 { font-size: 12.5px; margin: 14px 0 6px 0; text-transform: uppercase; }
          .ttd { width: 100%; margin-top: 24px; font-size: 12px; text-align: center; }
          @media print { @page { margin: 12mm; } }
        </style>
      </head>
      <body>
        <h2>Laporan Hasil Belajar Peserta Didik</h2>
        <p class="sub">${settings.school_name || 'Sekolah'} • Tahun Ajaran ${settings.academic_year} (${settings.semester})</p>
        <table class="meta">
          <tr>
            <td width="18%">Nama Siswa</td><td width="32%">: <strong>${currentUser?.name || '-'}</strong></td>
            <td width="18%">Kelas</td><td width="32%">: <strong>${currentUser?.class_name || '-'}</strong></td>
          </tr>
          <tr>
            <td>NIS / NISN</td><td>: ${profile?.nis || '-'} / ${profile?.nisn || '-'}</td>
            <td>Fase</td><td>: ${currentUser?.class_name?.startsWith('X-') && !currentUser?.class_name?.startsWith('XI') ? 'Fase E' : 'Fase F'}</td>
          </tr>
        </table>

        <h3>A. Nilai Akademik</h3>
        <table class="data">
          <thead>
            <tr>
              <th width="40">No</th>
              <th width="210">Mata Pelajaran</th>
              <th width="70">Nilai Akhir</th>
              <th>Capaian Kompetensi</th>
            </tr>
          </thead>
          <tbody>${subjectRowsHtml}</tbody>
        </table>

        <h3>B. Kokurikuler / Projek Penguatan Profil Pelajar Pancasila</h3>
        ${cucoHtml}

        <h3>C. Ekstrakurikuler</h3>
        <table class="data">
          <thead>
            <tr>
              <th width="40">No</th>
              <th width="200">Kegiatan Ekstrakurikuler</th>
              <th width="110">Predikat</th>
              <th>Keterangan</th>
            </tr>
          </thead>
          <tbody>${ekskulHtml}</tbody>
        </table>

        <h3>D. Ketidakhadiran & Catatan Wali Kelas</h3>
        <table class="data">
          <tr>
            <td width="33%">Sakit: <strong>${homeroomRecord?.sick_days ?? 0}</strong> hari</td>
            <td width="33%">Izin: <strong>${homeroomRecord?.permit_days ?? 0}</strong> hari</td>
            <td width="34%">Tanpa Keterangan: <strong>${homeroomRecord?.alpha_days ?? 0}</strong> hari</td>
          </tr>
          <tr>
            <td colspan="3"><strong>Catatan Wali Kelas:</strong> ${homeroomRecord?.homeroom_note || '-'}</td>
          </tr>
          <tr>
            <td colspan="3"><strong>Keputusan / Status:</strong> ${homeroomRecord?.promotion_status || '-'}</td>
          </tr>
        </table>

        <table class="ttd">
          <tr>
            <td width="50%">Mengetahui,<br/>Kepala Sekolah<br/><br/><br/><br/><strong><u>${settings.principal_name || '-'}</u></strong><br/>NIP/NIY: ${settings.principal_nip || '-'}</td>
            <td width="50%">${settings.city_name || 'Tempat'}, ${dateFormatted}<br/>Wali Kelas<br/><br/><br/><br/><strong><u>.................................</u></strong></td>
          </tr>
        </table>

        <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
      </body>
      </html>
    `);
    win.document.close();
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-indigo-600" />
        Memuat data rapor...
      </div>
    );
  }

  if (settings && !settings.allow_student_download) {
    return (
      <div className="m-4 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center space-y-2">
        <Lock className="mx-auto h-6 w-6 text-amber-700" />
        <h3 className="text-sm font-bold text-amber-950">Akses Rapor Belum Dibuka</h3>
        <p className="text-xs text-amber-800">
          Pengunduhan dan pencetakan rapor untuk siswa saat ini masih ditutup oleh Admin.
        </p>
      </div>
    );
  }

  const gradeMap = new Map(grades.map((g) => [String(g.subject_id), g]));

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-800">Rapor Hasil Belajar Saya</h2>
          <p className="text-xs text-slate-500">
            Periode: <b>{settings?.academic_year || '-'}</b> ({settings?.semester || '-'}) • Kelas:{' '}
            <b>{currentUser?.class_name || '-'}</b>
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={loadStudentReport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={handlePrintStudentReport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak / Simpan PDF Rapor
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 uppercase">
            <tr>
              <th className="p-2.5">Mata Pelajaran</th>
              <th className="p-2.5 w-20 text-center">Nilai Akhir</th>
              <th className="p-2.5">Capaian Kompetensi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subjects.map((subj) => {
              const g = gradeMap.get(String(subj.id));
              return (
                <tr key={subj.id}>
                  <td className="p-2.5 font-bold text-slate-800">
                    {subj.report_label || subj.name}
                  </td>
                  <td className="p-2.5 text-center font-extrabold text-indigo-700 text-sm">
                    {g?.final_score ?? '-'}
                  </td>
                  <td className="p-2.5 text-slate-600">{g?.competency_desc || '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
