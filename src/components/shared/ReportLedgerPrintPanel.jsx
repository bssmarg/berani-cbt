import React, { useEffect, useMemo, useState } from 'react';
import { Printer, Table2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';

export default function ReportLedgerPrintPanel({ users = [], showToast }) {
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState({
    school_name: 'Sekolah',
    city_name: '',
    principal_name: '',
    principal_nip: '',
    academic_year: '2026/2027',
    semester: 'Ganjil',
    report_date: '',
  });
  const [selectedClass, setSelectedClass] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [grades, setGrades] = useState([]);
  const [homerooms, setHomerooms] = useState([]);
  const [homeroomRecords, setHomeroomRecords] = useState([]);

  const notify = (msg, type = 'success') => {
    if (typeof showToast === 'function') showToast(msg, type);
  };

  const classOptions = useMemo(() => {
    const list = (users || [])
      .filter((u) => u.role === 'siswa' && u.class_name)
      .map((u) => String(u.class_name).trim().toUpperCase());
    return [...new Set(list)].sort();
  }, [users]);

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
        const [{ data: setRow }, { data: subjRows }] = await Promise.all([
          supabase
            .from('report_settings')
            .select('school_name, city_name, principal_name, principal_nip, academic_year, semester, report_date')
            .order('id', { ascending: true })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('report_subjects')
            .select('id, code, name, report_label, report_sort_order, is_active')
            .eq('is_active', true)
            .order('report_sort_order', { ascending: true, nullsFirst: false })
            .order('name', { ascending: true }),
        ]);
        if (!active) return;
        if (setRow) setSettings((prev) => ({ ...prev, ...setRow }));
        setSubjects(subjRows || []);
      } catch (err) {
        notify(`Gagal memuat pengaturan/mapel: ${err.message}`, 'error');
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadClassLedger = async () => {
    if (!selectedClass) {
      setGrades([]);
      setHomeroomRecords([]);
      return;
    }

    setLoading(true);
    try {
      const [{ data: grRows, error: grErr }, { data: hrRecRows, error: hrRecErr }, { data: hrRows }] =
        await Promise.all([
          supabase
            .from('report_grades')
            .select('student_id, subject_id, final_score, competency_desc')
            .eq('academic_year', settings.academic_year)
            .eq('semester', settings.semester)
            .eq('class_name', selectedClass),
          supabase
            .from('report_homeroom_records')
            .select('student_id, sick_days, permit_days, alpha_days, homeroom_note, promotion_status')
            .eq('academic_year', settings.academic_year)
            .eq('semester', settings.semester)
            .eq('class_name', selectedClass),
          supabase
            .from('report_homerooms')
            .select('class_name, teacher_name, teacher_nip')
            .eq('class_name', selectedClass)
            .maybeSingle(),
        ]);

      if (grErr) throw grErr;
      if (hrRecErr) throw hrRecErr;
      setGrades(grRows || []);
      setHomeroomRecords(hrRecRows || []);
      setHomerooms(hrRows ? [hrRows] : []);
    } catch (err) {
      notify(`Gagal memuat leger kelas: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClassLedger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, settings.academic_year, settings.semester]);

  const gradeLookup = useMemo(() => {
    const map = new Map();
    grades.forEach((g) => {
      map.set(`${String(g.student_id)}::${String(g.subject_id)}`, g);
    });
    return map;
  }, [grades]);

  const hrRecordLookup = useMemo(() => {
    const map = new Map();
    homeroomRecords.forEach((r) => map.set(String(r.student_id), r));
    return map;
  }, [homeroomRecords]);

  const handlePrintLedger = () => {
    if (!selectedClass || studentsInClass.length === 0) {
      notify('Pilih kelas yang memiliki data siswa terlebih dahulu.', 'error');
      return;
    }

    const win = window.open('', '_blank', 'width=1100,height=720');
    if (!win) {
      notify('Pop-up diblokir browser. Izinkan pop-up untuk mencetak leger.', 'error');
      return;
    }

    const headersHtml = subjects
      .map((s) => `<th>${s.code || s.report_label || s.name}</th>`)
      .join('');

    const bodyHtml = studentsInClass
      .map((stu, idx) => {
        const scores = subjects.map((s) => {
          const g = gradeLookup.get(`${String(stu.id)}::${String(s.id)}`);
          return g?.final_score !== null && g?.final_score !== undefined
            ? Number(g.final_score)
            : null;
        });
        const validScores = scores.filter((n) => Number.isFinite(n));
        const avg =
          validScores.length > 0
            ? (validScores.reduce((a, b) => a + b, 0) / validScores.length).toFixed(1)
            : '-';

        const cellsHtml = scores
          .map((sc) => `<td style="text-align:center;">${sc ?? '-'}</td>`)
          .join('');

        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td><strong>${stu.name}</strong></td>
            ${cellsHtml}
            <td style="text-align:center;font-weight:bold;">${avg}</td>
          </tr>
        `;
      })
      .join('');

    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Leger Nilai Kelas ${selectedClass}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; padding: 20px; color: #0f172a; }
          h2 { text-align: center; margin: 0 0 4px 0; font-size: 15px; text-transform: uppercase; }
          p { text-align: center; margin: 0 0 14px 0; font-size: 11.5px; color: #475569; }
          table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
          th, td { border: 1px solid #94a3b8; padding: 5px 6px; }
          th { background: #f1f5f9; }
          @media print { @page { size: landscape; margin: 10mm; } }
        </style>
      </head>
      <body>
        <h2>Leger Nilai Rapor Kelas ${selectedClass}</h2>
        <p>${settings.school_name} • Tahun Ajaran ${settings.academic_year} (${settings.semester})</p>
        <table>
          <thead>
            <tr>
              <th width="35">No</th>
              <th>Nama Siswa</th>
              ${headersHtml}
              <th width="55">Rata2</th>
            </tr>
          </thead>
          <tbody>${bodyHtml}</tbody>
        </table>
        <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
      </body>
      </html>
    `);
    win.document.close();
  };

  const waliInfo = homerooms[0];

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <Table2 className="h-4 w-4 text-indigo-600" />
            <span>Leger Nilai & Cetak Rekap Rapor Kelas</span>
          </h2>
          <p className="text-xs text-slate-500">
            Periode: <b>{settings.academic_year}</b> ({settings.semester})
            {waliInfo?.teacher_name ? ` • Wali Kelas: ${waliInfo.teacher_name}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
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
            onClick={loadClassLedger}
            disabled={!selectedClass || loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={handlePrintLedger}
            disabled={!selectedClass || studentsInClass.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Leger
          </button>
        </div>
      </div>

      {!selectedClass ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
          Pilih <b>Kelas</b> terlebih dahulu untuk menampilkan leger nilai rapor.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 uppercase">
              <tr>
                <th className="p-2.5 w-10 text-center">No</th>
                <th className="p-2.5 min-w-[160px]">Nama Siswa</th>
                {subjects.map((s) => (
                  <th key={s.id} className="p-2 text-center" title={s.report_label || s.name}>
                    {s.code || s.report_label || s.name}
                  </th>
                ))}
                <th className="p-2.5 text-center">Rata-Rata</th>
                <th className="p-2.5 text-center">S/I/A</th>
                <th className="p-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {studentsInClass.map((stu, idx) => {
                const nums = subjects.map((s) => {
                  const g = gradeLookup.get(`${String(stu.id)}::${String(s.id)}`);
                  return g?.final_score !== null && g?.final_score !== undefined
                    ? Number(g.final_score)
                    : null;
                });
                const valid = nums.filter((n) => Number.isFinite(n));
                const avg =
                  valid.length > 0
                    ? (valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1)
                    : '-';
                const hr = hrRecordLookup.get(String(stu.id));

                return (
                  <tr key={stu.id} className="hover:bg-slate-50/60">
                    <td className="p-2.5 text-center">{idx + 1}</td>
                    <td className="p-2.5 font-bold text-slate-800">{stu.name}</td>
                    {nums.map((val, i) => (
                      <td key={i} className="p-2 text-center font-semibold">
                        {val ?? '-'}
                      </td>
                    ))}
                    <td className="p-2.5 text-center font-extrabold text-indigo-700">{avg}</td>
                    <td className="p-2.5 text-center text-[11px]">
                      {hr?.sick_days ?? 0}/{hr?.permit_days ?? 0}/{hr?.alpha_days ?? 0}
                    </td>
                    <td className="p-2.5 text-[11px]">{hr?.promotion_status || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
