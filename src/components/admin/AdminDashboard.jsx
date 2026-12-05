<div className="flex overflow-x-auto gap-2 pb-1">
        <TabButton
          active={tab === 'users'}
          onClick={() => setTab('users')}
          icon={<Users className="w-4 h-4" />}
          label={tabCounts.users === null ? 'Kelola Akun' : `Kelola Akun (${tabCounts.users})`}
        />
        <TabButton
          active={tab === 'schedules'}
          onClick={() => setTab('schedules')}
          icon={<Calendar className="w-4 h-4" />}
          label={tabCounts.schedules === null ? 'Jadwal Ujian' : `Jadwal Ujian (${tabCounts.schedules})`}
        />
        <TabButton
          active={tab === 'tokens'}
          onClick={() => setTab('tokens')}
          icon={<KeyRound className="w-4 h-4" />}
          label={tabCounts.tokens === null ? 'Token & Paket Soal' : `Token & Paket Soal (${tabCounts.tokens})`}
        />
        <TabButton
          active={tab === 'live'}
          onClick={() => setTab('live')}
          icon={<Activity className="w-4 h-4" />}
          label={tabCounts.live === null ? 'Live Monitoring & Izin Ulang' : `Live Monitoring & Izin Ulang (${tabCounts.live})`}
        />
        <TabButton
          active={tab === 'grades'}
          onClick={() => setTab('grades')}
          icon={<Award className="w-4 h-4" />}
          label={tabCounts.grades === null ? 'Lihat Nilai' : `Lihat Nilai (${tabCounts.grades})`}
        />
        <TabButton
          active={tab === 'berita_acara'}
          onClick={() => setTab('berita_acara')}
          icon={<FileText className="w-4 h-4" />}
          label={tabCounts.berita_acara === null ? 'Berita Acara & Absensi' : `Berita Acara & Absensi (${tabCounts.berita_acara})`}
        />
        <TabButton
          active={tab === 'login_history'}
          onClick={() => setTab('login_history')}
          icon={<History className="w-4 h-4" />}
          label={tabCounts.login_history === null ? 'Riwayat Login' : `Riwayat Login (${tabCounts.login_history})`}
        />
        <TabButton
          active={tab === 'report_admin'}
          onClick={() => setTab('report_admin')}
          icon={<BookOpen className="w-4 h-4" />}
          label="Kelola Rapor"
        />
        <TabButton
          active={tab === 'erapor'}
          onClick={() => setTab('erapor')}
          icon={<FileSpreadsheet className="w-4 h-4" />}
          label="e-Rapor Dinas"
        />
        <TabButton
          active={tab === 'report_ledger'}
          onClick={() => setTab('report_ledger')}
          icon={<FileSpreadsheet className="w-4 h-4" />}
          label="Leger Rapor"
        />
      </div>
