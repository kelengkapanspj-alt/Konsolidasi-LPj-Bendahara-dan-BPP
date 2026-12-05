import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  RegisteredUser,
  TreasuryUnit,
  UserApprovalStatus,
  UserSystemRole,
} from '../types/lpj';
import {
  canUserUploadAny,
  formatAssignedUnitLabel,
  getApprovalStatusLabel,
  getRoleLabel,
  isApprovedAdmin,
  normalizeEmail,
} from '../utils/accessControl';
import { GoogleSignInButton } from './GoogleSignInButton';

interface UsersAndRolesViewProps {
  users: RegisteredUser[];
  units: TreasuryUnit[];
  activeEmail: string | null;
  activeUser: RegisteredUser | null;
  authMode: 'google' | 'local' | 'none';
  authBusy: boolean;
  isAdminOverride?: boolean;
  canUploadOverride?: boolean;
  parentSyncedRoleLabel?: string | null;
  onGoogleSignIn: () => void;
  onLocalSignIn: (email: string, adminCode?: string) => Promise<void>;
  onSignOutSession: () => Promise<void>;
  onRegisterUser: (params: {
    email: string;
    nama: string;
    nip?: string;
    role: UserSystemRole;
    assignedUnitId: string;
    approvalStatus: UserApprovalStatus;
    catatan?: string;
  }) => Promise<void>;
  onApproveUser: (userId: string) => Promise<void>;
  onRejectUser: (userId: string) => Promise<void>;
  onUpdateUserRoleAndUnit: (
    userId: string,
    role: UserSystemRole,
    assignedUnitId: string,
  ) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
  onUpdateAdminAccessCode: (newCode: string) => Promise<void>;
}

type StatusFilter = 'ALL' | UserApprovalStatus;

export function UsersAndRolesView({
  users,
  units,
  activeEmail,
  activeUser,
  authMode,
  authBusy,
  isAdminOverride = false,
  canUploadOverride = false,
  parentSyncedRoleLabel = null,
  onGoogleSignIn,
  onLocalSignIn,
  onSignOutSession,
  onRegisterUser,
  onApproveUser,
  onRejectUser,
  onUpdateUserRoleAndUnit,
  onDeleteUser,
  onUpdateAdminAccessCode,
}: UsersAndRolesViewProps) {
  const isAdmin = Boolean(isAdminOverride) || isApprovedAdmin(activeUser);
  const canUpload = Boolean(canUploadOverride) || canUserUploadAny(activeUser);

  // Local sign-in state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginAdminCode, setLoginAdminCode] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  // Self-registration (Non-admin request) state
  const [reqEmail, setReqEmail] = useState('');
  const [reqNama, setReqNama] = useState('');
  const [reqNip, setReqNip] = useState('');
  const [reqRole, setReqRole] = useState<'BENDAHARA' | 'BPP'>('BPP');
  const [reqUnitId, setReqUnitId] = useState(units[1]?.id ?? 'bpp-01');
  const [reqCatatan, setReqCatatan] = useState('');

  // Admin add-user state
  const [addEmail, setAddEmail] = useState('');
  const [addNama, setAddNama] = useState('');
  const [addNip, setAddNip] = useState('');
  const [addRole, setAddRole] = useState<UserSystemRole>('BPP');
  const [addUnitId, setAddUnitId] = useState(units[1]?.id ?? 'bpp-01');
  const [addStatus, setAddStatus] = useState<UserApprovalStatus>('APPROVED');
  const [addCatatan, setAddCatatan] = useState('');

  // Admin passcode update state
  const [newAdminCode, setNewAdminCode] = useState('');

  // Table filter & search
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loginTargetUser = useMemo(() => {
    const target = normalizeEmail(loginEmail);
    if (!target) return null;
    return users.find((u) => normalizeEmail(u.email) === target) ?? null;
  }, [users, loginEmail]);

  const requiresAdminCode =
    loginTargetUser?.role === 'ADMIN' &&
    loginTargetUser?.approvalStatus === 'APPROVED';

  const counts = useMemo(() => {
    return {
      total: users.length,
      approved: users.filter((u) => u.approvalStatus === 'APPROVED').length,
      pending: users.filter((u) => u.approvalStatus === 'PENDING').length,
      rejected: users.filter((u) => u.approvalStatus === 'REJECTED').length,
      uploadAllowed: users.filter((u) => canUserUploadAny(u)).length,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'ALL' && u.approvalStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const unitLabel = formatAssignedUnitLabel(u.assignedUnitId, units).toLowerCase();
      return (
        u.email.toLowerCase().includes(q) ||
        u.nama.toLowerCase().includes(q) ||
        getRoleLabel(u.role).toLowerCase().includes(q) ||
        unitLabel.includes(q)
      );
    });
  }, [users, statusFilter, searchQuery, units]);

  async function handleLocalLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoginBusy(true);
    try {
      await onLocalSignIn(loginEmail, loginAdminCode);
      setSuccessMsg(`Sesi aktif beralih ke ${normalizeEmail(loginEmail)}.`);
      setLoginAdminCode('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal masuk dengan email tersebut.',
      );
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleSelfRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyAction(true);
    try {
      await onRegisterUser({
        email: reqEmail,
        nama: reqNama,
        nip: reqNip,
        role: reqRole,
        assignedUnitId: reqRole === 'BENDAHARA' ? 'ALL' : reqUnitId,
        approvalStatus: 'PENDING',
        catatan: reqCatatan,
      });
      const submittedEmail = normalizeEmail(reqEmail);
      await onLocalSignIn(submittedEmail);
      setReqEmail('');
      setReqNama('');
      setReqNip('');
      setReqCatatan('');
      setSuccessMsg(
        `Pengajuan pendaftaran untuk "${submittedEmail}" telah dicatat (Menunggu Persetujuan Admin). Akses unggah LPJ akan aktif setelah disetujui Admin.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengirim pendaftaran email.',
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function handleAdminAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyAction(true);
    try {
      await onRegisterUser({
        email: addEmail,
        nama: addNama,
        nip: addNip,
        role: addRole,
        assignedUnitId: addUnitId,
        approvalStatus: addStatus,
        catatan: addCatatan,
      });
      setSuccessMsg(
        `Pengguna "${normalizeEmail(addEmail)}" (${getRoleLabel(addRole)}) berhasil didaftarkan.`,
      );
      setAddEmail('');
      setAddNama('');
      setAddNip('');
      setAddCatatan('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mendaftarkan pengguna.',
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function handleAction(fn: () => Promise<void>, okMessage: string) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyAction(true);
    try {
      await fn();
      setSuccessMsg(okMessage);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handlePasscodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    await handleAction(
      async () => {
        await onUpdateAdminAccessCode(newAdminCode);
        setNewAdminCode('');
      },
      'Kode verifikasi Admin lokal berhasil diperbarui.',
    );
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div
          className="px-4 py-3 bg-red-50 border border-red-200 rounded-md flex items-center gap-2 text-xs text-red-700"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-2 text-xs text-emerald-800"
          role="status"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Active Session & Authentication Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Status Sesi Pengguna &amp; Hak Akses Unggah LPJ
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Akses mengunggah dan menautkan dokumen LPJ pada menu <strong>Unggah / Tautkan LPJ</strong> dan{' '}
              <strong>Matriks Kelengkapan</strong> hanya diberikan kepada email{' '}
              <strong>Bendahara Pengeluaran</strong> dan <strong>BPP</strong> yang didaftarkan dan disetujui Admin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {authMode !== 'google' && (
              <GoogleSignInButton onClick={onGoogleSignIn} disabled={authBusy} />
            )}
            {activeEmail && (
              <button
                type="button"
                onClick={() =>
                  void handleAction(
                    onSignOutSession,
                    'Sesi pengguna telah diakhiri.',
                  )
                }
                disabled={busyAction}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Keluar Sesi</span>
              </button>
            )}
          </div>
        </div>

        {/* Active User Details Summary */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-4 border-t border-slate-200 text-xs">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Email / Sesi Aktif</p>
            <p className="mt-1 font-mono text-slate-900 font-medium break-all">
              {activeEmail ?? (isAdminOverride && parentSyncedRoleLabel ? 'Sinkronisasi SI-PANTAU' : 'Belum Masuk')}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {authMode === 'google'
                ? 'Terverifikasi Google Sign-In'
                : authMode === 'local'
                  ? 'Sesi Email Lokal'
                  : isAdminOverride && parentSyncedRoleLabel
                    ? `Mode Admin Aktif (${parentSyncedRoleLabel})`
                    : 'Mode Lihat Saja'}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-slate-500">Nama &amp; Peran</p>
            <p className="mt-1 font-medium text-slate-900">
              {activeUser
                ? activeUser.nama
                : isAdminOverride && parentSyncedRoleLabel
                  ? parentSyncedRoleLabel
                  : 'Belum Terdaftar'}
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              {activeUser
                ? `${getRoleLabel(activeUser.role)} · ${formatAssignedUnitLabel(activeUser.assignedUnitId, units)}`
                : isAdminOverride
                  ? 'Admin · Semua Unit (BP + 10 BPP)'
                  : 'Ajukan pendaftaran atau hubungi Admin'}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-slate-500">Status Persetujuan</p>
            <div className="mt-1 flex items-center gap-1.5 font-medium">
              {!activeUser ? (
                isAdminOverride ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mode Admin Aktif</span>
                  </span>
                ) : (
                  <span className="text-slate-600">Belum Terdaftar</span>
                )
              ) : activeUser.approvalStatus === 'APPROVED' ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Disetujui Admin</span>
                </span>
              ) : activeUser.approvalStatus === 'PENDING' ? (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Menunggu Persetujuan</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-red-700">
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ditolak Admin</span>
                </span>
              )}
            </div>
            {activeUser?.approvedBy && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                Oleh {activeUser.approvedBy}
              </p>
            )}
          </div>

          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Hak Unggah &amp; Tautkan LPJ
            </p>
            <div className="mt-1 flex items-center gap-1.5 font-semibold">
              {canUpload ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Diizinkan</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-700">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Terkunci</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {canUpload
                ? 'Akses menu Unggah LPJ & Matriks aktif'
                : isAdmin
                  ? 'Peran Admin khusus kelola pengguna & persetujuan'
                  : 'Hanya Bendahara / BPP yang disetujui'}
            </p>
          </div>
        </div>

        {/* Local Email Login Form */}
        <form
          onSubmit={handleLocalLoginSubmit}
          className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className={requiresAdminCode ? 'md:col-span-5' : 'md:col-span-9'}>
            <label
              htmlFor="session-login-email"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Masuk / Ganti Sesi dengan Email Terdaftar (Mode Lokal)
            </label>
            <input
              id="session-login-email"
              type="email"
              required
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              placeholder="Contoh: kelengkapanspj@gmail.com atau bpp01@instansi.go.id"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {requiresAdminCode && (
            <div className="md:col-span-4">
              <label
                htmlFor="session-admin-code"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Kode Verifikasi Admin
              </label>
              <input
                id="session-admin-code"
                type="password"
                required
                value={loginAdminCode}
                onChange={(e) => setLoginAdminCode(e.target.value)}
                placeholder="Masukkan Kode Satker / Admin"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={loginBusy}
              className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{loginBusy ? 'Memverifikasi...' : 'Masuk dengan Email'}</span>
            </button>
          </div>
          <p className="md:col-span-12 text-[11px] text-slate-500">
            Admin (<span className="font-mono">kelengkapanspj@gmail.com</span>) dapat masuk otomatis melalui tombol{' '}
            <strong>Sign in with Google</strong> atau memakai Kode Satker di Pengaturan Satker sebagai verifikasi sesi lokal.
          </p>
        </form>
      </section>

      {/* Non-Admin Access Request Form */}
      {!isAdmin && (
        <form
          onSubmit={handleSelfRegisterSubmit}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Ajukan Pendaftaran Email Bendahara / BPP
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Daftarkan alamat email Anda untuk diperiksa dan disetujui oleh Admin sebelum dapat mengunggah atau menautkan dokumen LPJ.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="req-email" className="block text-xs font-medium text-slate-700 mb-1">
                Alamat Email
              </label>
              <input
                id="req-email"
                type="email"
                required
                value={reqEmail}
                onChange={(e) => setReqEmail(e.target.value)}
                placeholder="nama@instansi.go.id"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="req-nama" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Lengkap Petugas
              </label>
              <input
                id="req-nama"
                type="text"
                required
                value={reqNama}
                onChange={(e) => setReqNama(e.target.value)}
                placeholder="Nama sesuai SK Bendahara / BPP"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="req-nip" className="block text-xs font-medium text-slate-700 mb-1">
                NIP (Opsional)
              </label>
              <input
                id="req-nip"
                type="text"
                value={reqNip}
                onChange={(e) => setReqNip(e.target.value)}
                placeholder="19xxxxxxxxxxxxxx"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="req-role" className="block text-xs font-medium text-slate-700 mb-1">
                Peran yang Diajukan
              </label>
              <select
                id="req-role"
                value={reqRole}
                onChange={(e) => {
                  const nextRole = e.target.value as 'BENDAHARA' | 'BPP';
                  setReqRole(nextRole);
                  if (nextRole === 'BENDAHARA') {
                    setReqUnitId('ALL');
                  } else if (reqUnitId === 'ALL') {
                    setReqUnitId(units[1]?.id ?? 'bpp-01');
                  }
                }}
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="BPP">BPP (Bendahara Pengeluaran Pembantu)</option>
                <option value="BENDAHARA">Bendahara Pengeluaran</option>
              </select>
            </div>

            <div>
              <label htmlFor="req-unit" className="block text-xs font-medium text-slate-700 mb-1">
                Unit Kerja
              </label>
              <select
                id="req-unit"
                value={reqRole === 'BENDAHARA' ? 'ALL' : reqUnitId}
                disabled={reqRole === 'BENDAHARA'}
                onChange={(e) => setReqUnitId(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="ALL">Semua Unit (BP + 10 BPP)</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.kode} — {u.namaUnit}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="req-catatan" className="block text-xs font-medium text-slate-700 mb-1">
                Keterangan Pengajuan (Opsional)
              </label>
              <input
                id="req-catatan"
                type="text"
                value={reqCatatan}
                onChange={(e) => setReqCatatan(e.target.value)}
                placeholder="Mis. SK BPP Nomor ..."
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busyAction}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busyAction ? 'Mengirim...' : 'Ajukan Pendaftaran Email'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Admin Controls: KPIs, Add User, User Directory & Approval Table */}
      {isAdmin ? (
        <>
          <section
            aria-label="Ringkasan Pengguna dan Peran"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Total Email Terdaftar</p>
              <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
                {counts.total}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                <span className="font-mono tabular-nums">{counts.uploadAllowed}</span> memiliki akses unggah
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Disetujui Admin</p>
              <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-emerald-700">
                {counts.approved}
              </p>
              <p className="mt-1 text-xs text-slate-500">Akun aktif terverifikasi</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Menunggu Persetujuan</p>
              <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-amber-700">
                {counts.pending}
              </p>
              <p className="mt-1 text-xs text-slate-500">Perlu tinjauan Admin</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">Ditolak</p>
              <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-red-700">
                {counts.rejected}
              </p>
              <p className="mt-1 text-xs text-slate-500">Akses unggah dinonaktifkan</p>
            </div>
          </section>

          {/* Admin Register User Form */}
          <form
            onSubmit={handleAdminAddSubmit}
            className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Daftarkan Email Bendahara / BPP Baru
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daftarkan email Bendahara Pengeluaran atau BPP dan tentukan unit kerja serta status persetujuannya.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="admin-add-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Alamat Email
                </label>
                <input
                  id="admin-add-email"
                  type="email"
                  required
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="bendahara@instansi.go.id"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="admin-add-nama" className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  id="admin-add-nama"
                  type="text"
                  required
                  value={addNama}
                  onChange={(e) => setAddNama(e.target.value)}
                  placeholder="Nama petugas"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="admin-add-nip" className="block text-xs font-medium text-slate-700 mb-1">
                  NIP (Opsional)
                </label>
                <input
                  id="admin-add-nip"
                  type="text"
                  value={addNip}
                  onChange={(e) => setAddNip(e.target.value)}
                  placeholder="19xxxxxxxxxxxxxx"
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="admin-add-role" className="block text-xs font-medium text-slate-700 mb-1">
                  Peran
                </label>
                <select
                  id="admin-add-role"
                  value={addRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserSystemRole;
                    setAddRole(nextRole);
                    if (nextRole === 'ADMIN' || nextRole === 'BENDAHARA' || nextRole === 'VIEWER') {
                      setAddUnitId('ALL');
                    } else if (addUnitId === 'ALL') {
                      setAddUnitId(units[1]?.id ?? 'bpp-01');
                    }
                  }}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="BENDAHARA">Bendahara Pengeluaran (Unggah &amp; Verifikasi)</option>
                  <option value="BPP">BPP (Unggah Dokumen Unit)</option>
                  <option value="ADMIN">Admin (Kelola Pengguna &amp; Persetujuan)</option>
                  <option value="VIEWER">Pemantau (Lihat Saja)</option>
                </select>
              </div>

              <div>
                <label htmlFor="admin-add-unit" className="block text-xs font-medium text-slate-700 mb-1">
                  Hak Akses Unit Kerja
                </label>
                <select
                  id="admin-add-unit"
                  value={addUnitId}
                  onChange={(e) => setAddUnitId(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="ALL">Semua Unit (BP + 10 BPP)</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.kode} — {u.namaUnit}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="admin-add-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Status Persetujuan Awal
                </label>
                <select
                  id="admin-add-status"
                  value={addStatus}
                  onChange={(e) => setAddStatus(e.target.value as UserApprovalStatus)}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="APPROVED">Disetujui Admin (Langsung Aktif)</option>
                  <option value="PENDING">Menunggu Persetujuan</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex-1">
                <label htmlFor="admin-add-catatan" className="sr-only">
                  Catatan Pengguna
                </label>
                <input
                  id="admin-add-catatan"
                  type="text"
                  value={addCatatan}
                  onChange={(e) => setAddCatatan(e.target.value)}
                  placeholder="Catatan opsional (mis. SK Penunjukan BPP)"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={busyAction}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{busyAction ? 'Menyimpan...' : 'Daftarkan Pengguna'}</span>
              </button>
            </div>
          </form>

          {/* Users & Roles Directory Table */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
                role="tablist"
                aria-label="Filter status persetujuan pengguna"
              >
                {(
                  [
                    { key: 'ALL', label: 'Semua', count: counts.total },
                    { key: 'PENDING', label: 'Menunggu', count: counts.pending },
                    { key: 'APPROVED', label: 'Disetujui', count: counts.approved },
                    { key: 'REJECTED', label: 'Ditolak', count: counts.rejected },
                  ] as const
                ).map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full lg:w-64 shrink-0">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari email, nama, peran..."
                  aria-label="Cari email, nama, atau peran pengguna"
                  className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 pl-4 pr-2 whitespace-nowrap">Email &amp; Nama</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Peran</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Unit Akses</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Status Persetujuan</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Akses Unggah LPJ</th>
                    <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Aksi Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                        Belum ada pengguna yang sesuai dengan filter saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => {
                      const hasUploadPermission = canUserUploadAny(user);
                      return (
                        <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 pl-4 pr-2 align-middle">
                            <p className="font-mono text-xs font-medium text-slate-900">
                              {user.email}
                            </p>
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              {user.nama}
                              {user.nip ? ` · NIP ${user.nip}` : ''}
                            </p>
                          </td>

                          <td className="py-2.5 px-2 align-middle whitespace-nowrap">
                            <select
                              aria-label={`Ubah peran ${user.email}`}
                              disabled={busyAction}
                              value={user.role}
                              onChange={(e) =>
                                void handleAction(
                                  () =>
                                    onUpdateUserRoleAndUnit(
                                      user.id,
                                      e.target.value as UserSystemRole,
                                      user.assignedUnitId,
                                    ),
                                  `Peran untuk ${user.email} berhasil diperbarui.`,
                                )
                              }
                              className="h-8 px-2 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              <option value="BENDAHARA">Bendahara Pengeluaran</option>
                              <option value="BPP">BPP</option>
                              <option value="ADMIN">Admin</option>
                              <option value="VIEWER">Pemantau</option>
                            </select>
                          </td>

                          <td className="py-2.5 px-2 align-middle whitespace-nowrap">
                            <select
                              aria-label={`Ubah unit akses ${user.email}`}
                              disabled={busyAction}
                              value={user.assignedUnitId || 'ALL'}
                              onChange={(e) =>
                                void handleAction(
                                  () =>
                                    onUpdateUserRoleAndUnit(
                                      user.id,
                                      user.role,
                                      e.target.value,
                                    ),
                                  `Unit akses untuk ${user.email} berhasil diperbarui.`,
                                )
                              }
                              className="h-8 px-2 text-xs bg-white border border-slate-300 rounded max-w-[200px] focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              <option value="ALL">Semua Unit (BP + 10 BPP)</option>
                              {units.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.kode} — {u.namaUnit}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="py-2.5 px-2 align-middle whitespace-nowrap">
                            <div className="flex items-center gap-1.5 font-medium">
                              {user.approvalStatus === 'APPROVED' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{getApprovalStatusLabel(user.approvalStatus)}</span>
                                </span>
                              ) : user.approvalStatus === 'PENDING' ? (
                                <span className="inline-flex items-center gap-1 text-amber-700">
                                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{getApprovalStatusLabel(user.approvalStatus)}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-red-700">
                                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{getApprovalStatusLabel(user.approvalStatus)}</span>
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-2 align-middle whitespace-nowrap">
                            {hasUploadPermission ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Diizinkan</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Tidak</span>
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 pl-2 pr-4 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {user.approvalStatus !== 'APPROVED' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() =>
                                    void handleAction(
                                      () => onApproveUser(user.id),
                                      `Email ${user.email} disetujui.`,
                                    )
                                  }
                                  aria-label={`Setujui ${user.email}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded whitespace-nowrap"
                                >
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                  <span>Setujui</span>
                                </button>
                              )}
                              {user.approvalStatus !== 'REJECTED' && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() =>
                                    void handleAction(
                                      () => onRejectUser(user.id),
                                      `Akses ${user.email} ditolak.`,
                                    )
                                  }
                                  aria-label={`Tolak ${user.email}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded whitespace-nowrap"
                                >
                                  <XCircle className="w-3 h-3" aria-hidden="true" />
                                  <span>Tolak</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  void handleAction(
                                    () => onDeleteUser(user.id),
                                    `Pengguna ${user.email} dihapus.`,
                                  )
                                }
                                aria-label={`Hapus ${user.email}`}
                                className="p-1.5 text-slate-500 hover:text-red-700 border border-slate-200 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Admin Local Verification Code Config */}
          <form
            onSubmit={handlePasscodeSubmit}
            className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
          >
            <div className="flex-1 max-w-md">
              <label
                htmlFor="admin-access-code-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Ubah Kode Verifikasi Admin (untuk Masuk Lokal Tanpa Google)
              </label>
              <input
                id="admin-access-code-input"
                type="password"
                minLength={4}
                required
                value={newAdminCode}
                onChange={(e) => setNewAdminCode(e.target.value)}
                placeholder="Minimal 4 karakter"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={busyAction}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Simpan Kode Admin</span>
            </button>
          </form>
        </>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-900">
                Panel Persetujuan &amp; Pengaturan Peran Khusus Admin
              </p>
              <p>
                Masuk sebagai Admin terdaftar (<span className="font-mono">kelengkapanspj@gmail.com</span>) melalui{' '}
                <strong>Sign in with Google</strong> atau form login email di atas untuk menyetujui pendaftar Bendahara &amp; BPP serta mengatur peran pengguna.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
