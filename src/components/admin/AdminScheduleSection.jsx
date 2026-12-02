import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Plus,
  Edit3,
  Trash2,
  X,
  Clock,
  BookOpen,
  Users,
  ChevronDown,
  ChevronUp,
  Settings,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';

const MASTER_SCHEDULE_STORAGE_KEY = 'cbt_admin_schedule_master_v1';

const DEFAULT_SESSION_TEMPLATES = [
  { session: 1, start_time: '07:30', end_time: '09:00' },
  { session: 2, start_time: '09:30', end_time: '11:00' },
];

const formatIndoDate = (dateStr) => {
  if (!dateStr) return '-';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

export default function AdminScheduleSection({
  schedules = [],
  users = [],
  exams = [],
  refreshData,
  showToast,
  onScheduleCountChange,
}) {
  const availableClasses = useMemo(
    () => [
      ...new Set(
        (users || [])
          .filter((u) => u.role === 'siswa')
          .map((u) => u.class_name)
          .filter(Boolean)
      ),
    ].sort(),
    [users]
  );

  const proctorUsers = useMemo(
    () =>
      (users || []).filter((u) =>
        ['guru', 'admin', 'kepsek'].includes(String(u.role || '').toLowerCase())
      ),
    [users]
  );

  // ==================== MASTER PENGATURAN JADWAL (KELAS-RUANG & JAM DEFAULT) ====================
  const [showMasterConfig, setShowMasterConfig] = useState(false);
  const [masterClassRooms, setMasterClassRooms] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(MASTER_SCHEDULE_STORAGE_KEY) || 'null');
      if (saved?.classRooms && Array.isArray(saved.classRooms) && saved.classRooms.length > 0) {
        return saved.classRooms;
      }
    } catch (e) {}
    return [];
  });

  const [masterSessionTemplates, setMasterSessionTemplates] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(MASTER_SCHEDULE_STORAGE_KEY) || 'null');
      if (
        saved?.sessionTemplates &&
        Array.isArray(saved.sessionTemplates) &&
        saved.sessionTemplates.length > 0
      ) {
        return saved.sessionTemplates;
      }
    } catch (e) {}
    return DEFAULT_SESSION_TEMPLATES.map((t) => ({ ...t }));
  });

  const [newMasterClass, setNewMasterClass] = useState('');
  const [newMasterRoom, setNewMasterRoom] = useState('');

  useEffect(() => {
    if (masterClassRooms.length === 0 && availableClasses.length > 0) {
      const initial = availableClasses.map((cls, idx) => ({
        class_name: cls,
        room: `Ruang ${String(idx + 1).padStart(2, '0')}`,
      }));
      setMasterClassRooms(initial);
    }
  }, [availableClasses, masterClassRooms.length]);

  const persistMasterConfig = (nextClassRooms, nextTemplates) => {
    try {
      localStorage.setItem(
        MASTER_SCHEDULE_STORAGE_KEY,
        JSON.stringify({
          classRooms: nextClassRooms,
          sessionTemplates: nextTemplates,
        })
      );
    } catch (e) {}
  };

  const buildGroupsFromMaster = React.useCallback(
    (templates = masterSessionTemplates, classRooms = masterClassRooms) => {
      const safeTemplates =
        templates && templates.length > 0 ? templates : DEFAULT_SESSION_TEMPLATES;

      const safeClassItems =
        classRooms && classRooms.length > 0
          ? classRooms.map((cr) => ({
              subject: '',
              class_name: cr.class_name,
              room: cr.room || '',
              proctor_name: '',
            }))
          : [{ subject: '', class_name: '', room: '', proctor_name: '' }];

      return safeTemplates.map((tpl, idx) => ({
        session: idx + 1,
        start_time: tpl.start_time || '07:30',
        end_time: tpl.end_time || '09:00',
        items: safeClassItems.map((it) => ({ ...it })),
      }));
    },
    [masterSessionTemplates, masterClassRooms]
  );

  // ==================== FORM & FILTER JADWAL UJIAN ====================
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [scheduleDate, setScheduleDate] = useState('');
  const [sessionGroups, setSessionGroups] = useState(() =>
    buildGroupsFromMaster(masterSessionTemplates, masterClassRooms)
  );
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [deletingScheduleId, setDeletingScheduleId] = useState(null);
  const [scheduleViewDateFilter, setScheduleViewDateFilter] = useState('');

  useEffect(() => {
    if (!editingScheduleId) {
      setSessionGroups(buildGroupsFromMaster(masterSessionTemplates, masterClassRooms));
    }
  }, [editingScheduleId, masterClassRooms, masterSessionTemplates, buildGroupsFromMaster]);

  const availableScheduleDates = useMemo(
    () => [...new Set((schedules || []).map((s) => s.exam_date).filter(Boolean))].sort(),
    [schedules]
  );

  const isScheduleDateFilterSelected = Boolean(scheduleViewDateFilter);

  const displayedSchedules = useMemo(() => {
    if (!isScheduleDateFilterSelected) return [];
    return (schedules || []).filter((sch) =>
      scheduleViewDateFilter === 'ALL' ? true : sch.exam_date === scheduleViewDateFilter
    );
  }, [schedules, isScheduleDateFilterSelected, scheduleViewDateFilter]);

  useEffect(() => {
    if (typeof onScheduleCountChange === 'function') {
      const nextVal = isScheduleDateFilterSelected
        ? displayedSchedules.reduce(
            (sum, sch) => sum + (Array.isArray(sch.slots) ? sch.slots.length : 0),
            0
          )
        : null;
      onScheduleCountChange(nextVal);
    }
  }, [isScheduleDateFilterSelected, displayedSchedules, onScheduleCountChange]);

  const resetScheduleForm = () => {
    setEditingScheduleId(null);
    setScheduleDate('');
    setSessionGroups(buildGroupsFromMaster(masterSessionTemplates, masterClassRooms));
  };

  const handleToggleMasterTab = () => {
    setShowMasterConfig((prev) => !prev);
  };

  const handleToggleScheduleFormTab = () => {
    if (showScheduleForm) {
      setShowScheduleForm(false);
      resetScheduleForm();
    } else {
      setShowScheduleForm(true);
    }
  };

  // ==================== KELOLA MASTER KELAS-RUANG & JAM SESI DEFAULT ====================
  const handleAddMasterClassRoom = () => {
    const cls = newMasterClass.trim().toUpperCase();
    const rm = newMasterRoom.trim();
    if (!cls) {
      showToast('Isi nama kelas terlebih dahulu.', 'error');
      return;
    }
    const existsIdx = masterClassRooms.findIndex((item) => item.class_name === cls);
    let updated;
    if (existsIdx >= 0) {
      updated = masterClassRooms.map((item, i) =>
        i === existsIdx ? { class_name: cls, room: rm } : item
      );
    } else {
      updated = [...masterClassRooms, { class_name: cls, room: rm }];
    }
    setMasterClassRooms(updated);
    persistMasterConfig(updated, masterSessionTemplates);
    setNewMasterClass('');
    setNewMasterRoom('');
    showToast(`Master kelas ${cls} berhasil disimpan.`);
  };

  const handleUpdateMasterClassRoom = (idx, field, val) => {
    const updated = masterClassRooms.map((item, i) =>
      i === idx ? { ...item, [field]: field === 'class_name' ? val.toUpperCase() : val } : item
    );
    setMasterClassRooms(updated);
    persistMasterConfig(updated, masterSessionTemplates);
  };

  const handleDeleteMasterClassRoom = (idx) => {
    const updated = masterClassRooms.filter((_, i) => i !== idx);
    setMasterClassRooms(updated);
    persistMasterConfig(updated, masterSessionTemplates);
  };

  const handleSyncClassesFromStudents = () => {
    if (availableClasses.length === 0) {
      showToast('Belum ada data kelas di daftar akun siswa.', 'error');
      return;
    }
    const existingMap = new Map(masterClassRooms.map((item) => [item.class_name, item.room]));
    const merged = availableClasses.map((cls, idx) => ({
      class_name: cls,
      room: existingMap.get(cls) || `Ruang ${String(idx + 1).padStart(2, '0')}`,
    }));
    setMasterClassRooms(merged);
    persistMasterConfig(merged, masterSessionTemplates);
    showToast(`Berhasil menyinkronkan ${merged.length} kelas dari akun siswa!`);
  };

  const handleMasterSessionCountChange = (count) => {
    const n = Math.max(1, Math.min(6, Number(count) || 1));
    const next = [...masterSessionTemplates];
    while (next.length < n) {
      next.push({
        session: next.length + 1,
        start_time: '08:00',
        end_time: '09:30',
      });
    }
    const trimmed = next.slice(0, n).map((item, i) => ({ ...item, session: i + 1 }));
    setMasterSessionTemplates(trimmed);
    persistMasterConfig(masterClassRooms, trimmed);
  };

  const handleUpdateMasterSessionTime = (idx, field, val) => {
    const updated = masterSessionTemplates.map((tpl, i) =>
      i === idx ? { ...tpl, [field]: val } : tpl
    );
    setMasterSessionTemplates(updated);
    persistMasterConfig(masterClassRooms, updated);
  };

  // ==================== HANDLER SESI & SUB-SESI JADWAL ====================
  const handleEditScheduleClick = (sch) => {
    const rawSlots = Array.isArray(sch.slots) ? sch.slots : [];
    const groupedMap = new Map();

    rawSlots.forEach((sl, idx) => {
      const sessNum = Number(sl.session) || idx + 1;
      const key = `${sessNum}_${sl.start_time || ''}_${sl.end_time || ''}`;
      if (!groupedMap.has(key)) {
        groupedMap.set(key, {
          session: sessNum,
          start_time: sl.start_time || '07:30',
          end_time: sl.end_time || '09:00',
          items: [],
        });
      }
      groupedMap.get(key).items.push({
        subject: sl.subject || '',
        class_name: sl.class_name || sl.target_class || '',
        room: sl.room || '',
        proctor_name: sl.proctor_name || '',
      });
    });

    const parsedGroups = Array.from(groupedMap.values()).sort((a, b) => a.session - b.session);

    setEditingScheduleId(sch.id);
    setScheduleDate(sch.exam_date || '');
    setSessionGroups(parsedGroups.length > 0 ? parsedGroups : buildGroupsFromMaster());
    setShowScheduleForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSessionsCountChange = (count) => {
    const n = Math.max(1, Math.min(6, Number(count) || 1));
    setSessionGroups((prev) => {
      const next = prev.map((g, i) => ({ ...g, session: i + 1 }));
      while (next.length < n) {
        const nextIdx = next.length;
        const tpl = masterSessionTemplates[nextIdx] || { start_time: '08:00', end_time: '09:30' };
        const defaultItems =
          masterClassRooms.length > 0
            ? masterClassRooms.map((cr) => ({
                subject: '',
                class_name: cr.class_name,
                room: cr.room || '',
                proctor_name: '',
              }))
            : [{ subject: '', class_name: '', room: '', proctor_name: '' }];

        next.push({
          session: nextIdx + 1,
          start_time: tpl.start_time,
          end_time: tpl.end_time,
          items: defaultItems,
        });
      }
      return next.slice(0, n);
    });
  };

  const updateSessionHeader = (sIdx, field, val) => {
    setSessionGroups((prev) =>
      prev.map((grp, i) => (i === sIdx ? { ...grp, [field]: val } : grp))
    );
  };

  const updateSubItem = (sIdx, itemIdx, field, val) => {
    setSessionGroups((prev) =>
      prev.map((grp, i) => {
        if (i !== sIdx) return grp;
        const nextItems = grp.items.map((it, j) => {
          if (j !== itemIdx) return it;
          if (field === 'class_name') {
            const upperCls = String(val || '').toUpperCase();
            const matchedMaster = masterClassRooms.find(
              (cr) => cr.class_name.toUpperCase() === upperCls.trim()
            );
            return {
              ...it,
              class_name: upperCls,
              room: matchedMaster ? matchedMaster.room : it.room,
            };
          }
          return { ...it, [field]: val };
        });
        return { ...grp, items: nextItems };
      })
    );
  };

  const applySubjectToAllInSession = (sIdx) => {
    setSessionGroups((prev) =>
      prev.map((grp, i) => {
        if (i !== sIdx || grp.items.length === 0) return grp;
        const firstSubj = grp.items[0].subject;
        if (!firstSubj.trim()) return grp;
        return {
          ...grp,
          items: grp.items.map((it) => ({ ...it, subject: firstSubj })),
        };
      })
    );
    showToast(`Mata pelajaran baris pertama diterapkan ke seluruh kelas di Sesi ${sIdx + 1}.`);
  };

  const addSubItem = (sIdx, copyPrevSubject = true) => {
    setSessionGroups((prev) =>
      prev.map((grp, i) => {
        if (i !== sIdx) return grp;
        const lastItem = grp.items[grp.items.length - 1];
        return {
          ...grp,
          items: [
            ...grp.items,
            {
              subject: copyPrevSubject && lastItem ? lastItem.subject : '',
              class_name: '',
              room: '',
              proctor_name: '',
            },
          ],
        };
      })
    );
  };

  const removeSubItem = (sIdx, itemIdx) => {
    setSessionGroups((prev) =>
      prev.map((grp, i) => {
        if (i !== sIdx || grp.items.length <= 1) return grp;
        return {
          ...grp,
          items: grp.items.filter((_, j) => j !== itemIdx),
        };
      })
    );
  };

  const handleSaveSchedule = async (e) => {
    e.preventDefault();
    if (!scheduleDate) {
      showToast('Pilih tanggal pelaksanaan ujian terlebih dahulu.', 'error');
      return;
    }
    setSavingSchedule(true);
    try {
      const savedDate = scheduleDate;
      const flattenedSlots = sessionGroups.flatMap((grp, sIdx) =>
        grp.items.map((it) => ({
          session: sIdx + 1,
          start_time: grp.start_time,
          end_time: grp.end_time,
          subject: String(it.subject || '').trim(),
          class_name: String(it.class_name || '').trim().toUpperCase(),
          room: String(it.room || '').trim(),
          proctor_name: it.proctor_name || '',
        }))
      );

      const payload = {
        exam_date: savedDate,
        sessions_per_day: sessionGroups.length,
        slots: flattenedSlots,
      };

      let error = null;
      if (editingScheduleId) {
        const res = await supabase
          .from('exam_schedules')
          .update(payload)
          .eq('id', editingScheduleId);
        error = res.error;
      } else {
        const res = await supabase.from('exam_schedules').insert([payload]);
        error = res.error;
      }

      if (error) {
        showToast(`Gagal menyimpan jadwal: ${error.message}`, 'error');
      } else {
        showToast(
          editingScheduleId ? 'Jadwal ujian berhasil diperbarui!' : 'Jadwal ujian berhasil disimpan!'
        );
        setScheduleViewDateFilter(savedDate);
        resetScheduleForm();
        setShowScheduleForm(false);
        if (refreshData) await refreshData();
      }
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleDeleteSchedule = async (id) => {
    if (!window.confirm('Hapus jadwal ujian pada tanggal ini?')) return;
    setDeletingScheduleId(id);
    try {
      const { error } = await supabase.from('exam_schedules').delete().eq('id', id);
      if (error) {
        showToast(`Gagal menghapus jadwal: ${error.message}`, 'error');
      } else {
        if (editingScheduleId === id) {
          resetScheduleForm();
          setShowScheduleForm(false);
        }
        showToast('Jadwal ujian berhasil dihapus.');
        if (refreshData) await refreshData();
      }
    } finally {
      setDeletingScheduleId(null);
    }
  };

  // ==================== PRINT PDF JADWAL UJIAN (DESAIN TERPISAH PER SESI) ====================
  const handlePrintSchedulesPDF = (targetSchedules = schedules) => {
    if (!targetSchedules || targetSchedules.length === 0) {
      showToast('Belum ada jadwal ujian yang tersedia untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=980,height=740');
    if (!printWindow) {
      showToast('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.', 'error');
      return;
    }

    const logoUrl = `${window.location.origin}/logo.png`;

    const blocksHtml = targetSchedules
      .map((sch) => {
        const sessionMap = new Map();
        (sch.slots || []).forEach((sl, idx) => {
          const sessNum = Number(sl.session) || idx + 1;
          const key = `${sessNum}_${sl.start_time || ''}_${sl.end_time || ''}`;
          if (!sessionMap.has(key)) {
            sessionMap.set(key, {
              session: sessNum,
              start_time: sl.start_time || '-',
              end_time: sl.end_time || '-',
              items: [],
            });
          }
          sessionMap.get(key).items.push(sl);
        });

        const groupedSessions = Array.from(sessionMap.values()).sort((a, b) => a.session - b.session);

        const sessionsHtml = groupedSessions
          .map((grp) => {
            const subRows = grp.items
              .map(
                (sl, rIdx) => `
                <tr>
                  <td style="text-align:center; color:#64748b; font-weight:bold;">${rIdx + 1}</td>
                  <td><strong style="color:#0f172a;">${sl.subject || '-'}</strong></td>
                  <td style="text-align:center;">
                    <span class="class-badge">${sl.class_name || sl.target_class || '-'}</span>
                  </td>
                  <td style="text-align:center; font-weight:600; color:#0369a1;">${sl.room || '-'}</td>
                  <td>${sl.proctor_name || '-'}</td>
                </tr>
              `
              )
              .join('');

            return `
              <div class="session-card">
                <div class="session-banner">
                  <div class="session-left">
                    <span class="session-pill">SESI ${grp.session}</span>
                    <span class="session-time">Pukul ${grp.start_time} – ${grp.end_time} WIB</span>
                  </div>
                  <div class="session-right">${grp.items.length} Ruang / Kelas</div>
                </div>
                <table class="session-table">
                  <thead>
                    <tr>
                      <th style="width:42px;">No</th>
                      <th>Mata Pelajaran</th>
                      <th style="width:105px;">Kelas</th>
                      <th style="width:115px;">Ruang Ujian</th>
                      <th style="width:230px;">Pengawas Ruang</th>
                    </tr>
                  </thead>
                  <tbody>${subRows}</tbody>
                </table>
              </div>
            `;
          })
          .join('');

        return `
          <div class="day-container">
            <div class="day-header">
              <span>📅 ${formatIndoDate(sch.exam_date)}</span>
              <span class="day-meta">${groupedSessions.length} Sesi Pelaksanaan</span>
            </div>
            <div class="sessions-wrapper">
              ${sessionsHtml}
            </div>
          </div>
        `;
      })
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Jadwal Pelaksanaan Ujian & Pengawas</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            padding: 24px;
            color: #1e293b;
            background: #ffffff;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .header-kop {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 14px;
            border-bottom: 3px double #0f172a;
            padding-bottom: 10px;
            margin-bottom: 18px;
          }
          .kop-logo {
            width: 56px;
            height: 56px;
            object-fit: contain;
            flex-shrink: 0;
          }
          .kop-text {
            text-align: center;
          }
          .kop-text h1 {
            margin: 0;
            font-size: 18px;
            text-transform: uppercase;
            letter-spacing: 0.6px;
            color: #0f172a;
          }
          .kop-text p {
            margin: 4px 0 0 0;
            font-size: 12px;
            color: #475569;
          }
          .day-container {
            margin-bottom: 24px;
            border: 1.5px solid #cbd5e1;
            border-radius: 10px;
            overflow: hidden;
            background: #f8fafc;
            page-break-inside: avoid;
          }
          .day-header {
            background: #0f172a;
            color: #ffffff;
            padding: 10px 14px;
            font-weight: bold;
            font-size: 13px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 3px solid #0ea5e9;
          }
          .day-meta {
            font-size: 11px;
            font-weight: normal;
            background: rgba(255, 255, 255, 0.14);
            padding: 3px 10px;
            border-radius: 999px;
          }
          .sessions-wrapper {
            padding: 12px;
          }
          .session-card {
            background: #ffffff;
            border: 1px solid #bae6fd;
            border-left: 4px solid #0284c7;
            border-radius: 8px;
            margin-bottom: 12px;
            overflow: hidden;
            page-break-inside: avoid;
          }
          .session-card:last-child {
            margin-bottom: 0;
          }
          .session-banner {
            background: #e0f2fe;
            padding: 7px 12px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid #bae6fd;
          }
          .session-left {
            display: flex;
            align-items: center;
            gap: 10px;
          }
          .session-pill {
            background: #0284c7;
            color: #ffffff;
            font-weight: bold;
            font-size: 11px;
            padding: 3px 10px;
            border-radius: 5px;
            letter-spacing: 0.5px;
          }
          .session-time {
            font-weight: bold;
            font-size: 12px;
            color: #0c4a6e;
          }
          .session-right {
            font-size: 11px;
            color: #0369a1;
            font-weight: bold;
          }
          table.session-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11.5px;
          }
          table.session-table th,
          table.session-table td {
            border-bottom: 1px solid #e2e8f0;
            border-right: 1px solid #e2e8f0;
            padding: 6px 9px;
          }
          table.session-table th:last-child,
          table.session-table td:last-child {
            border-right: none;
          }
          table.session-table tr:last-child td {
            border-bottom: none;
          }
          table.session-table th {
            background: #f8fafc;
            color: #475569;
            font-size: 10.5px;
            text-transform: uppercase;
            text-align: center;
          }
          table.session-table tbody tr:nth-child(even) {
            background: #fcfdfe;
          }
          .class-badge {
            display: inline-block;
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            color: #0f172a;
            font-weight: bold;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 11px;
          }
          .footer {
            display: flex;
            justify-content: flex-end;
            font-size: 12px;
            margin-top: 22px;
            page-break-inside: avoid;
          }
          .sign {
            text-align: center;
            width: 220px;
          }
          @media print {
            body { padding: 0; }
            @page { margin: 12mm; }
          }
        </style>
      </head>
      <body>
        <div class="header-kop">
          <img src="${logoUrl}" alt="Logo Sekolah" class="kop-logo" onerror="this.style.display='none'" />
          <div class="kop-text">
            <h1>MTs Subanul Yaum</h1>
            <p>Jadwal Pelaksanaan Ujian Online & Daftar Pengawas Ruang</p>
          </div>
        </div>
        ${blocksHtml}
        <div class="footer">
          <div class="sign">
            <p>Panitia Ujian Madrasah,</p>
            <br/><br/><br/>
            <p><strong><u>Administrator Ujian</u></strong></p>
          </div>
        </div>
        <script>
          window.onload = function() {
            var imgs = document.images;
            var loaded = 0;
            if (!imgs || imgs.length === 0) {
              setTimeout(function() { window.print(); }, 250);
              return;
            }
            function checkDone() {
              loaded++;
              if (loaded >= imgs.length) {
                setTimeout(function() { window.print(); }, 250);
              }
            }
            for (var i = 0; i < imgs.length; i++) {
              if (imgs[i].complete) {
                checkDone();
              } else {
                imgs[i].onload = checkDone;
                imgs[i].onerror = checkDone;
              }
            }
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-5">
      {/* BARIS ATAS SEJAJAR: 2 TAB (PENGATURAN MASTER UJIAN & FORM JADWAL UJIAN) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Tab 1: Pengaturan Master Ujian */}
        <button
          type="button"
          onClick={handleToggleMasterTab}
          className={`w-full text-left bg-white p-4 rounded-2xl border shadow-sm flex items-center justify-between gap-3 transition ${
            showMasterConfig
              ? 'border-indigo-500 ring-2 ring-indigo-100'
              : 'border-slate-200 hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-800 text-sm truncate">
                Pengaturan Master Ujian
              </h3>
              <p className="text-xs text-slate-500 truncate">
                <b>{masterClassRooms.length} Kelas</b> &amp; <b>{masterSessionTemplates.length} Sesi Default</b>
              </p>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-bold inline-flex items-center gap-1 shrink-0">
            <span>{showMasterConfig ? 'Tutup' : 'Atur Master'}</span>
            {showMasterConfig ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </span>
        </button>

        {/* Tab 2: Tombol Ringkas Form Jadwal Ujian (Buka/Tutup Form di Bawah) */}
        <button
          type="button"
          onClick={handleToggleScheduleFormTab}
          className={`w-full text-left p-4 rounded-2xl border shadow-sm flex items-center justify-between gap-3 transition ${
            showScheduleForm
              ? 'bg-indigo-600 border-indigo-600 text-white ring-2 ring-indigo-200'
              : 'bg-white border-slate-200 hover:border-indigo-400 text-slate-800'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                showScheduleForm
                  ? 'bg-white/20 text-white'
                  : 'bg-indigo-600 text-white'
              }`}
            >
              {showScheduleForm ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3
                className={`font-bold text-sm truncate ${
                  showScheduleForm ? 'text-white' : 'text-slate-800'
                }`}
              >
                {editingScheduleId ? 'Edit Jadwal Pelaksanaan Ujian' : 'Form Jadwal Pelaksanaan Ujian'}
              </h3>
              <p
                className={`text-xs truncate ${
                  showScheduleForm ? 'text-indigo-100' : 'text-slate-500'
                }`}
              >
                {showScheduleForm
                  ? 'Klik untuk menyembunyikan form jadwal'
                  : 'Klik untuk membuka form tambah jadwal berbasis sesi'}
              </p>
            </div>
          </div>
          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0 ${
              showScheduleForm
                ? 'bg-white text-indigo-700'
                : 'bg-indigo-600 text-white'
            }`}
          >
            <span>{showScheduleForm ? 'Tutup Form' : 'Buka Form'}</span>
            {showScheduleForm ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </span>
        </button>
      </div>

      {/* PANEL PENGATURAN MASTER KELAS, RUANG UJIAN & JAM SESI DEFAULT */}
      {showMasterConfig && (
        <div className="bg-white p-5 rounded-2xl border border-indigo-200 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="font-bold text-slate-800 text-sm sm:text-base">
                Master Kelas, Ruang Ujian &amp; Jam Sesi Default
              </h2>
              <p className="text-xs text-slate-500">
                Pengaturan ini tersimpan otomatis di browser dan menjadi template bawaan saat membuat jadwal baru.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncClassesFromStudents}
              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold inline-flex items-center gap-1.5 border border-emerald-200"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sinkron Kelas dari Akun Siswa ({availableClasses.length})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Master Jam Sesi Default */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700">
                  Jumlah &amp; Jam Sesi Default
                </label>
                <select
                  value={masterSessionTemplates.length}
                  onChange={(e) => handleMasterSessionCountChange(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} Sesi Default
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                {masterSessionTemplates.map((tpl, idx) => (
                  <div
                    key={tpl.session || idx}
                    className="flex flex-wrap items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs"
                  >
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold">
                      Sesi {idx + 1}
                    </span>
                    <input
                      type="time"
                      value={tpl.start_time || '07:30'}
                      onChange={(e) => handleUpdateMasterSessionTime(idx, 'start_time', e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono"
                    />
                    <span className="text-slate-400 font-bold">s/d</span>
                    <input
                      type="time"
                      value={tpl.end_time || '09:00'}
                      onChange={(e) => handleUpdateMasterSessionTime(idx, 'end_time', e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Master Kelas & Ruang Ujian */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                Daftar Kelas &amp; Ruang Ujian Default
              </label>

              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newMasterClass}
                  onChange={(e) => setNewMasterClass(e.target.value)}
                  placeholder="Kelas (cth: 7A)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs uppercase w-28"
                />
                <input
                  type="text"
                  value={newMasterRoom}
                  onChange={(e) => setNewMasterRoom(e.target.value)}
                  placeholder="Ruang (cth: Ruang 01)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs flex-1 min-w-[140px]"
                />
                <button
                  type="button"
                  onClick={handleAddMasterClassRoom}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                >
                  + Simpan
                </button>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {masterClassRooms.map((cr, idx) => (
                  <div
                    key={`${cr.class_name}-${idx}`}
                    className="flex items-center gap-2 bg-slate-50 p-2 rounded-xl border border-slate-200 text-xs"
                  >
                    <input
                      type="text"
                      value={cr.class_name}
                      onChange={(e) =>
                        handleUpdateMasterClassRoom(idx, 'class_name', e.target.value)
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold uppercase w-24"
                    />
                    <input
                      type="text"
                      value={cr.room || ''}
                      onChange={(e) => handleUpdateMasterClassRoom(idx, 'room', e.target.value)}
                      placeholder="Nama Ruang"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteMasterClassRoom(idx)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                      title="Hapus Kelas"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {masterClassRooms.length === 0 && (
                  <p className="text-xs text-slate-400 italic py-4 text-center">
                    Belum ada master kelas-ruang. Tambahkan kelas di atas atau sinkron dari akun siswa.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FORM TAMBAH / EDIT JADWAL PELAKSANAAN UJIAN (COLLAPSIBLE VIA TOMBOL/TAB DI ATAS) */}
      {showScheduleForm && (
        <form
          onSubmit={handleSaveSchedule}
          className="bg-white p-5 rounded-2xl border border-indigo-200 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="font-bold text-slate-800 text-sm sm:text-base">
                {editingScheduleId
                  ? 'Edit Jadwal Pelaksanaan Ujian'
                  : 'Tambah Jadwal Pelaksanaan Ujian'}
              </h2>
              <p className="text-xs text-slate-500">
                Atur tanggal ujian, jumlah sesi utama, serta sub-sesi kelas, ruang, mata pelajaran, dan pengawas.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={resetScheduleForm}
                className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset ke Template Master</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintSchedulesPDF(schedules)}
                className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak PDF Semua Jadwal</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanggal Ujian (Wajib)
              </label>
              <input
                type="date"
                required
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Jumlah Sesi Utama Hari Ini
              </label>
              <select
                value={sessionGroups.length}
                onChange={(e) => handleSessionsCountChange(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm font-bold bg-white outline-none focus:border-indigo-500"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n} Sesi
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Daftar Grup Sesi & Sub-Sesi */}
          <div className="space-y-4">
            {sessionGroups.map((grp, sIdx) => (
              <div
                key={`session-${sIdx}`}
                className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-bold text-xs">
                      Sesi {sIdx + 1}
                    </span>
                    <input
                      type="time"
                      value={grp.start_time}
                      onChange={(e) => updateSessionHeader(sIdx, 'start_time', e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                    />
                    <span className="text-xs text-slate-500 font-semibold">s/d</span>
                    <input
                      type="time"
                      value={grp.end_time}
                      onChange={(e) => updateSessionHeader(sIdx, 'end_time', e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                    />
                    <span className="text-xs text-slate-500">
                      ({grp.items.length} kelas/ruang aktif di sesi ini)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applySubjectToAllInSession(sIdx)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold"
                    >
                      Samakan Mapel Baris 1
                    </button>
                    <button
                      type="button"
                      onClick={() => addSubItem(sIdx, true)}
                      className="px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold"
                    >
                      + Tambah Sub-Sesi
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {grp.items.map((it, itemIdx) => (
                    <div
                      key={`sub-${sIdx}-${itemIdx}`}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2.5 rounded-xl border border-slate-200"
                    >
                      <span className="sm:col-span-1 text-xs font-mono font-bold text-slate-400">
                        #{sIdx + 1}.{itemIdx + 1}
                      </span>

                      <input
                        type="text"
                        value={it.class_name}
                        onChange={(e) => updateSubItem(sIdx, itemIdx, 'class_name', e.target.value)}
                        placeholder="Kelas"
                        list="schedule-exam-classes"
                        className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold uppercase"
                      />

                      <input
                        type="text"
                        value={it.room}
                        onChange={(e) => updateSubItem(sIdx, itemIdx, 'room', e.target.value)}
                        placeholder="Ruang Ujian"
                        className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />

                      <input
                        type="text"
                        value={it.subject}
                        onChange={(e) => updateSubItem(sIdx, itemIdx, 'subject', e.target.value)}
                        placeholder="Mata Pelajaran"
                        list="schedule-exam-subjects"
                        className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />

                      <div className="sm:col-span-4 flex items-center gap-1.5">
                        <select
                          value={it.proctor_name}
                          onChange={(e) =>
                            updateSubItem(sIdx, itemIdx, 'proctor_name', e.target.value)
                          }
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        >
                          <option value="">-- Pilih Pengawas --</option>
                          {proctorUsers.map((p) => (
                            <option key={p.id} value={p.name}>
                              {p.name}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={grp.items.length <= 1}
                          onClick={() => removeSubItem(sIdx, itemIdx)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-30"
                          title="Hapus Sub-Sesi"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <datalist id="schedule-exam-classes">
            {[...new Set([...availableClasses, ...(exams || []).map((e) => e.target_class).filter(Boolean)])].map(
              (cls) => (
                <option key={cls} value={cls} />
              )
            )}
          </datalist>

          <datalist id="schedule-exam-subjects">
            {[...new Set((exams || []).map((e) => e.subject).filter(Boolean))].map((subj) => (
              <option key={subj} value={subj} />
            ))}
          </datalist>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleToggleScheduleFormTab}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingSchedule}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white shadow-xs transition"
            >
              {savingSchedule
                ? 'Menyimpan Jadwal...'
                : editingScheduleId
                ? 'Simpan Perubahan Jadwal'
                : 'Simpan Jadwal Ujian'}
            </button>
          </div>
        </form>
      )}

      {/* FILTER TANGGAL & DAFTAR JADWAL UJIAN */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-800 text-sm">Daftar Jadwal Ujian Tersimpan</h3>
            <p className="text-xs text-slate-500">
              Pilih tanggal pelaksanaan ujian untuk menampilkan rincian sesi, ruang, mata pelajaran, dan pengawas.
            </p>
          </div>
          {schedules.length > 0 && (
            <button
              type="button"
              onClick={() => handlePrintSchedulesPDF(schedules)}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak PDF Semua ({schedules.length})</span>
            </button>
          )}
        </div>

        <div className="max-w-sm">
          <select
            value={scheduleViewDateFilter}
            onChange={(e) => setScheduleViewDateFilter(e.target.value)}
            className={`w-full px-3 py-2.5 rounded-xl border text-xs font-bold outline-none transition ${
              !isScheduleDateFilterSelected
                ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-200 text-slate-800'
                : 'border-slate-300 text-slate-700 bg-white'
            }`}
          >
            <option value="">-- Pilih Tanggal Jadwal Ujian --</option>
            {availableScheduleDates.map((dt) => (
              <option key={dt} value={dt}>
                {formatIndoDate(dt)}
              </option>
            ))}
            <option value="ALL">Semua Tanggal ({schedules.length})</option>
          </select>
        </div>
      </div>

      {!isScheduleDateFilterSelected ? (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <Calendar className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-slate-800 text-sm">
            Pilih Tanggal Jadwal Ujian Terlebih Dahulu
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Klik dropdown <strong>"-- Pilih Tanggal Jadwal Ujian --"</strong> di atas untuk melihat rincian sesi, kelas, ruang, dan pengawas.
          </p>
        </div>
      ) : displayedSchedules.length === 0 ? (
        <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-slate-400 text-xs sm:text-sm">
          Belum ada jadwal ujian pada tanggal yang dipilih.
        </div>
      ) : (
        <div className="space-y-4">
          {displayedSchedules.map((sch) => {
            const slots = Array.isArray(sch.slots) ? sch.slots : [];
            const sessionMap = new Map();
            slots.forEach((sl, idx) => {
              const sessNum = Number(sl.session) || idx + 1;
              const key = `${sessNum}_${sl.start_time || ''}_${sl.end_time || ''}`;
              if (!sessionMap.has(key)) {
                sessionMap.set(key, {
                  session: sessNum,
                  start_time: sl.start_time || '-',
                  end_time: sl.end_time || '-',
                  items: [],
                });
              }
              sessionMap.get(key).items.push(sl);
            });
            const groupedSessions = Array.from(sessionMap.values()).sort(
              (a, b) => a.session - b.session
            );

            return (
              <div
                key={sch.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">
                      {formatIndoDate(sch.exam_date)}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {groupedSessions.length} Sesi • {slots.length} Slot Kelas/Ruang
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePrintSchedulesPDF([sch])}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1"
                      title="Cetak PDF Tanggal Ini"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditScheduleClick(sch)}
                      className="p-1.5 rounded-lg bg-white hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-200"
                      title="Edit Jadwal"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingScheduleId === sch.id}
                      onClick={() => handleDeleteSchedule(sch.id)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white disabled:opacity-50"
                      title="Hapus Jadwal"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  {groupedSessions.map((grp) => (
                    <div
                      key={`view-${sch.id}-${grp.session}`}
                      className="rounded-xl border border-slate-200 overflow-hidden"
                    >
                      <div className="px-3.5 py-2 bg-sky-50 border-b border-sky-100 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-bold text-sky-900">
                          <span className="px-2 py-0.5 rounded bg-sky-600 text-white">
                            Sesi {grp.session}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Clock className="w-3.5 h-3.5" />
                            {grp.start_time} – {grp.end_time}
                          </span>
                        </div>
                        <span className="text-sky-700 font-semibold">
                          {grp.items.length} Ruang / Kelas
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 uppercase">
                            <tr>
                              <th className="px-3 py-2 w-10 text-center">No</th>
                              <th className="px-3 py-2">Mata Pelajaran</th>
                              <th className="px-3 py-2">Kelas</th>
                              <th className="px-3 py-2">Ruang</th>
                              <th className="px-3 py-2">Pengawas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {grp.items.map((sl, rIdx) => (
                              <tr key={rIdx} className="hover:bg-slate-50/70">
                                <td className="px-3 py-2 text-center font-bold text-slate-400">
                                  {rIdx + 1}
                                </td>
                                <td className="px-3 py-2 font-bold text-slate-800">
                                  <span className="inline-flex items-center gap-1">
                                    <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                                    {sl.subject || '-'}
                                  </span>
                                </td>
                                <td className="px-3 py-2">
                                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold inline-flex items-center gap-1">
                                    <Users className="w-3 h-3" />
                                    {sl.class_name || sl.target_class || '-'}
                                  </span>
                                </td>
                                <td className="px-3 py-2 font-semibold text-sky-700">
                                  {sl.room || '-'}
                                </td>
                                <td className="px-3 py-2 text-slate-700">
                                  {sl.proctor_name || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
