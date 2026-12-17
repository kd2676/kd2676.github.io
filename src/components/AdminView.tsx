import { useState, useEffect, useRef } from 'react';
import type { Lang } from '../i18n';
import {
  type KingdomConfig,
  type RecruitmentData,
  type AdminUser,
  DEFAULT_KINGDOM_CONFIG,
  DEFAULT_RECRUITMENT,
  getKingdomConfig,
  getRecruitment,
  updateKingdomConfig,
  updateRecruitment,
  uploadMedia,
  authenticateAdmin,
  getAdminUsers,
  createAdminUser,
  deleteAdminUser,
  updateUserPassword,
  updateSiteTheme,
  isSiteTheme,
  type SiteTheme,
} from '../lib/kingdomApi';

interface AdminViewProps {
  lang: Lang;
  onNavigateHome: () => void;
  onLogoUpdated?: (newLogoUrl: string) => void;
  onThemeUpdated?: (theme: SiteTheme) => void;
}

type DashboardTab = 'recruitment' | 'config' | 'theme' | 'users' | 'password';

const TAB_TO_PATH: Record<DashboardTab, string> = {
  recruitment: '/admin/recruitment',
  config: '/admin/config',
  theme: '/admin/theme',
  users: '/admin/users',
  password: '/admin/password',
};

function getDashboardTabFromUrl(): DashboardTab {
  try {
    const raw = decodeURIComponent(window.location.pathname).toLowerCase().trim().replace(/\/+$/, '');
    if (raw.endsWith('/users')) return 'users';
    if (raw.endsWith('/theme')) return 'theme';
    if (raw.endsWith('/config') || raw.endsWith('/info') || raw.endsWith('/logo')) return 'config';
    if (raw.endsWith('/password') || raw.endsWith('/pass')) return 'password';
    if (raw.endsWith('/recruitment') || raw.endsWith('/poster')) return 'recruitment';
  } catch {}
  return 'recruitment';
}

const KINGDOM_ID = '2676';

type ThemeOption = { id: SiteTheme | 'halloween' | 'lunar'; icon: string; vi: [string, string]; en: [string, string]; soon?: boolean };

const THEME_OPTIONS: ThemeOption[] = [
  { id: 'auto', icon: '🗓️', vi: ['Tự động theo mùa', 'Giáng sinh tự bật từ 1/12 đến 6/1, còn lại là mặc định'], en: ['Automatic', 'Christmas from 1 Dec to 6 Jan, default otherwise'] },
  { id: 'default', icon: '✦', vi: ['Mặc định', 'Giao diện thường, không trang trí'], en: ['Default', 'The regular look, no decorations'] },
  { id: 'christmas', icon: '🎄', vi: ['Giáng sinh', 'Làng tuyết 3D, tuyết rơi, đèn nháy, mũ Noel'], en: ['Christmas', '3D snowy village, snowfall, lights, Santa hat'] },
  { id: 'lunar', icon: '🧧', vi: ['Tết Nguyên Đán', 'Sắp có'], en: ['Lunar New Year', 'Coming soon'], soon: true },
  { id: 'halloween', icon: '🎃', vi: ['Halloween', 'Sắp có'], en: ['Halloween', 'Coming soon'], soon: true },
];

export function AdminView({ lang, onNavigateHome, onLogoUpdated, onThemeUpdated }: AdminViewProps) {
  // Authentication State
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('kd_admin_logged_in') === 'true';
    } catch {
      return false;
    }
  });

  const [currentUser, setCurrentUser] = useState<string>(() => {
    try {
      return sessionStorage.getItem('kd_admin_user') || 'admin';
    } catch {
      return 'admin';
    }
  });

  const [currentUserRole, setCurrentUserRole] = useState<string>(() => {
    try {
      return sessionStorage.getItem('kd_admin_role') || (currentUser === 'admin' ? 'Admin' : 'R4 Officer');
    } catch {
      return currentUser === 'admin' ? 'Admin' : 'R4 Officer';
    }
  });

  const [usernameInput, setUsernameInput] = useState<string>('');
  const [pinInput, setPinInput] = useState<string>('');
  const [loginError, setLoginError] = useState<string>('');

  // Dashboard Active Tab: backed by URL (/admin/recruitment, /admin/config, /admin/users, /admin/password)
  const [dashboardTab, setDashboardTabState] = useState<DashboardTab>(getDashboardTabFromUrl);

  const setDashboardTab = (tabKey: DashboardTab, replace = false) => {
    setDashboardTabState(tabKey);
    try {
      const targetPath = TAB_TO_PATH[tabKey];
      if (window.location.pathname !== targetPath) {
        if (replace) {
          window.history.replaceState({ adminTab: tabKey }, '', targetPath);
        } else {
          window.history.pushState({ adminTab: tabKey }, '', targetPath);
        }
      }
    } catch {}
  };

  useEffect(() => {
    const handlePopState = () => {
      setDashboardTabState(getDashboardTabFromUrl());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      const current = window.location.pathname.replace(/\/+$/, '');
      if (current === '/admin') {
        window.history.replaceState({ adminTab: dashboardTab }, '', TAB_TO_PATH[dashboardTab]);
      }
    }
  }, [isAuthenticated, dashboardTab]);

  // User Management State
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [newUserName, setNewUserName] = useState<string>('');
  const [newUserRole, setNewUserRole] = useState<string>('R4 Officer');
  const [userActionMsg, setUserActionMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [userCreating, setUserCreating] = useState<boolean>(false);
  const [roleDropdownOpen, setRoleDropdownOpen] = useState<boolean>(false);
  const roleDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleRoleClickOutside = (e: MouseEvent) => {
      if (roleDropdownRef.current && !roleDropdownRef.current.contains(e.target as Node)) {
        setRoleDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleRoleClickOutside);
    return () => document.removeEventListener('mousedown', handleRoleClickOutside);
  }, []);

  // Change Password State
  const [cpCurrentPass, setCpCurrentPass] = useState<string>('');
  const [cpNewPass, setCpNewPass] = useState<string>('');
  const [cpConfirmPass, setCpConfirmPass] = useState<string>('');
  const [cpError, setCpError] = useState<string>('');
  const [cpSuccess, setCpSuccess] = useState<string>('');
  const [cpLoading, setCpLoading] = useState<boolean>(false);

  // RoKStats Live Sync State
  const [syncLoading, setSyncLoading] = useState<boolean>(false);

  // Form State
  const [config, setConfig] = useState<KingdomConfig>(DEFAULT_KINGDOM_CONFIG);

  // Site theme
  const [siteTheme, setSiteTheme] = useState<SiteTheme>('auto');
  const [themeSaving, setThemeSaving] = useState(false);
  const [themeMsg, setThemeMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const handleThemeChange = async (theme: SiteTheme) => {
    if (theme === siteTheme) return;
    setThemeSaving(true);
    setThemeMsg(null);
    const res = await updateSiteTheme(KINGDOM_ID, theme);
    setThemeSaving(false);
    if (res.success) {
      setSiteTheme(theme);
      onThemeUpdated?.(theme);
      setThemeMsg({ type: 'ok', text: lang === 'vi' ? 'Đã lưu chủ đề giao diện.' : 'Theme saved.' });
    } else if (res.missingColumn) {
      setThemeMsg({
        type: 'error',
        text:
          lang === 'vi'
            ? 'Database chưa có cột site_theme. Mở Supabase → SQL Editor và chạy: ALTER TABLE public.kingdom_config ADD COLUMN IF NOT EXISTS site_theme TEXT DEFAULT \'auto\';'
            : 'The database has no site_theme column yet. In Supabase → SQL Editor run: ALTER TABLE public.kingdom_config ADD COLUMN IF NOT EXISTS site_theme TEXT DEFAULT \'auto\';',
      });
    } else {
      setThemeMsg({ type: 'error', text: res.error || 'Error' });
    }
  };
  const [recruitment, setRecruitment] = useState<RecruitmentData>(DEFAULT_RECRUITMENT);
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Upload state
  const [uploadingLogo, setUploadingLogo] = useState<boolean>(false);
  const [uploadingPoster, setUploadingPoster] = useState<boolean>(false);

  // Fetch data when authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    let isMounted = true;
    setLoading(true);

    Promise.all([
      getKingdomConfig(KINGDOM_ID),
      getRecruitment(KINGDOM_ID),
      getAdminUsers(),
    ])
      .then(([cfg, rec, users]) => {
        if (!isMounted) return;
        setConfig(cfg);
        if (isSiteTheme(cfg.site_theme)) setSiteTheme(cfg.site_theme);
        setRecruitment(rec);
        if (users) setAdminUsers(users);
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoading(true);

    try {
      const res = await authenticateAdmin(usernameInput, pinInput);

      if (res.success && res.user) {
        setIsAuthenticated(true);
        setCurrentUser(res.user.username);
        setCurrentUserRole(res.user.role);
        setPinInput('');
        try {
          sessionStorage.setItem('kd_admin_logged_in', 'true');
          sessionStorage.setItem('kd_admin_user', res.user.username);
          sessionStorage.setItem('kd_admin_role', res.user.role);
        } catch {}
      } else {
        setLoginError(res.error || 'Invalid username or password!');
      }
    } catch {
      setLoginError('Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setUsernameInput('');
    setPinInput('');
    setLoginError('');
    try {
      sessionStorage.removeItem('kd_admin_logged_in');
      sessionStorage.removeItem('kd_admin_user');
      sessionStorage.removeItem('kd_admin_role');
    } catch {}
  };

  const currentAccount = adminUsers.find(
    (u) => u.username.toLowerCase() === currentUser.toLowerCase()
  );
  const effectiveRole = currentAccount?.role || (currentUser.toLowerCase() === 'admin' ? 'Admin' : currentUserRole);
  const isR4 = effectiveRole === 'R4 Officer';

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserActionMsg(null);
    setUserCreating(true);

    const res = await createAdminUser(newUserName, newUserRole, effectiveRole);
    setUserCreating(false);

    if (res.success) {
      setUserActionMsg({
        type: 'ok',
        text: lang === 'vi'
          ? `✓ Đã tạo tài khoản "${newUserName}" thành công với mật khẩu mặc định là "kd2676"!`
          : `✓ User "${newUserName}" created successfully with default password "kd2676"!`,
      });
      setNewUserName('');
      const updated = await getAdminUsers();
      setAdminUsers(updated);
    } else {
      setUserActionMsg({
        type: 'error',
        text: res.error || (lang === 'vi' ? 'Lỗi khi tạo tài khoản' : 'Failed to create user'),
      });
    }
  };

  const handleDeleteUser = async (id: string, uname: string, targetRole?: string) => {
    if (isR4 && (targetRole === 'R5 Leader' || targetRole === 'Admin')) {
      alert(lang === 'vi' ? 'Cán bộ R4 không có quyền xóa tài khoản R5 Leader!' : 'R4 Officers cannot delete R5 Leader accounts!');
      return;
    }

    if (!window.confirm(lang === 'vi' ? `Bạn có chắc muốn xóa tài khoản "${uname}"?` : `Are you sure you want to delete user "${uname}"?`)) {
      return;
    }

    const res = await deleteAdminUser(id, uname, effectiveRole, targetRole);
    if (res.success) {
      setUserActionMsg({
        type: 'ok',
        text: lang === 'vi' ? `✓ Đã xóa tài khoản "${uname}"` : `✓ Deleted user "${uname}"`,
      });
      const updated = await getAdminUsers();
      setAdminUsers(updated);
    } else {
      setUserActionMsg({
        type: 'error',
        text: res.error || 'Failed to delete user',
      });
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setCpError('');
    setCpSuccess('');

    if (cpNewPass !== cpConfirmPass) {
      setCpError(lang === 'vi' ? 'Mật khẩu mới và xác nhận mật khẩu không trùng khớp!' : 'New passwords do not match!');
      return;
    }

    setCpLoading(true);
    const res = await updateUserPassword(currentUser, cpCurrentPass, cpNewPass);
    setCpLoading(false);

    if (res.success) {
      setCpSuccess(
        lang === 'vi'
          ? `✓ Đổi mật khẩu cho tài khoản "${currentUser}" thành công!`
          : `✓ Password for "${currentUser}" updated successfully!`
      );
      setCpCurrentPass('');
      setCpNewPass('');
      setCpConfirmPass('');
    } else {
      setCpError(res.error || (lang === 'vi' ? 'Lỗi khi đổi mật khẩu' : 'Failed to change password'));
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setSaveMessage(null);

    const res = await uploadMedia(file, 'logos');
    setUploadingLogo(false);

    if (res.url) {
      setConfig((prev) => ({ ...prev, logo_url: res.url! }));
      if (onLogoUpdated) onLogoUpdated(res.url);
      setSaveMessage({ type: 'ok', text: lang === 'vi' ? 'Đã tải logo lên thành công!' : 'Logo uploaded successfully!' });
    } else {
      setSaveMessage({ type: 'error', text: res.error || 'Upload error' });
    }
  };

  const handlePosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPoster(true);
    setSaveMessage(null);

    const res = await uploadMedia(file, 'posters');
    setUploadingPoster(false);

    if (res.url) {
      setRecruitment((prev) => ({ ...prev, poster_url: res.url! }));
      setSaveMessage({ type: 'ok', text: lang === 'vi' ? 'Đã tải poster tuyển dụng lên thành công!' : 'Poster uploaded successfully!' });
    } else {
      setSaveMessage({ type: 'error', text: res.error || 'Upload error' });
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setSaveMessage(null);

    try {
      const [resConfig, resRec] = await Promise.all([
        updateKingdomConfig(config),
        updateRecruitment(recruitment),
      ]);

      if (!resConfig.success) throw new Error(resConfig.error);
      if (!resRec.success) throw new Error(resRec.error);

      if (onLogoUpdated && config.logo_url) {
        onLogoUpdated(config.logo_url);
      }

      setSaveMessage({
        type: 'ok',
        text: lang === 'vi'
          ? 'Đã lưu tất cả thay đổi thành công lên cơ sở dữ liệu Supabase!'
          : 'All changes saved successfully to Supabase database!',
      });
    } catch (err: any) {
      setSaveMessage({
        type: 'error',
        text: (err?.message || (lang === 'vi' ? 'Không thể lưu lên Supabase' : 'Failed to save to Supabase')),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncRoKStats = async () => {
    if (syncLoading) return;
    const token = (import.meta.env.VITE_GH_TOKEN as string | undefined)?.trim();

    if (!token) {
      setSaveMessage({
        type: 'error',
        text:
          lang === 'vi'
            ? 'Chưa cấu hình secret VITE_GH_TOKEN trong GitHub Secrets!'
            : 'VITE_GH_TOKEN secret is not configured in GitHub Secrets!',
      });
      return;
    }

    setSyncLoading(true);
    setSaveMessage({
      type: 'ok',
      text:
        lang === 'vi'
          ? '🚀 Đang gửi lệnh kích hoạt đồng bộ lên GitHub Actions...'
          : '🚀 Dispatching sync workflow to GitHub Actions...',
    });

    try {
      const dispatchRes = await fetch(
        'https://api.github.com/repos/kd2676/kd2676.github.io/actions/workflows/deploy.yml/dispatches',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github.v3+json',
            'User-Agent': 'Kingdom-2676-App',
          },
          body: JSON.stringify({ ref: 'main' }),
        }
      );

      if (!dispatchRes.ok) {
        throw new Error(
          lang === 'vi'
            ? `GitHub API Error (${dispatchRes.status}): Không thể kích hoạt đồng bộ.`
            : `GitHub API Error (${dispatchRes.status}): Failed to dispatch workflow.`
        );
      }

      setSaveMessage({
        type: 'ok',
        text:
          lang === 'vi'
            ? '⏳ GitHub Actions đang chạy ngầm lấy dữ liệu từ RoKStats và cập nhật trang web... (ước tính 30-45s)'
            : '⏳ GitHub Actions is running to sync RoKStats data and deploy... (~30-45s)',
      });

      const startTime = Date.now();
      let completed = false;
      let runSuccess = false;

      while (Date.now() - startTime < 120_000) {
        await new Promise((r) => setTimeout(r, 4000));
        try {
          const runsRes = await fetch(
            'https://api.github.com/repos/kd2676/kd2676.github.io/actions/runs?per_page=1',
            {
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: 'application/vnd.github.v3+json',
                'User-Agent': 'Kingdom-2676-App',
              },
            }
          );
          if (runsRes.ok) {
            const runsData = (await runsRes.json()) as {
              workflow_runs?: Array<{
                id: number;
                status: string;
                conclusion: string | null;
                created_at: string;
              }>;
            };
            const latestRun = runsData.workflow_runs?.[0];
            if (latestRun) {
              const runCreatedAt = new Date(latestRun.created_at).getTime();
              if (runCreatedAt >= startTime - 15000) {
                if (latestRun.status === 'completed') {
                  completed = true;
                  runSuccess = latestRun.conclusion === 'success';
                  break;
                }
              }
            }
          }
        } catch {
          // ignore transient poll error
        }
      }

      if (completed && runSuccess) {
        setSaveMessage({
          type: 'ok',
          text:
            lang === 'vi'
              ? '✅ Đồng bộ RoKStats thành công! Dữ liệu mới nhất đã được cập nhật lên trang web.'
              : '✅ RoKStats sync completed successfully! Live data refreshed on website.',
        });
      } else if (completed && !runSuccess) {
        setSaveMessage({
          type: 'error',
          text:
            lang === 'vi'
              ? '❌ Quá trình đồng bộ trên GitHub Actions bị lỗi.'
              : '❌ GitHub Action failed during sync.',
        });
      } else {
        setSaveMessage({
          type: 'ok',
          text:
            lang === 'vi'
              ? '✓ Lệnh đồng bộ đã gửi thành công. GitHub Actions đang hoàn tất quá trình xuất bản...'
              : '✓ Sync dispatched successfully. GitHub is completing the build...',
        });
      }
    } catch (err: any) {
      setSaveMessage({
        type: 'error',
        text: err?.message || (lang === 'vi' ? 'Không thể kích hoạt đồng bộ' : 'Failed to trigger sync'),
      });
    } finally {
      setSyncLoading(false);
    }
  };

  // =========================================================================
  // MÀN HÌNH ĐĂNG NHẬP BIỆT LẬP (USERNAME & PASSWORD)
  // =========================================================================
  if (!isAuthenticated) {
    return (
      <div className="admin-portal-standalone">
        <div className="admin-login-card">
          <div className="portal-brand-top">
            <img src="/logo.png" alt="Kingdom 2676" className="admin-portal-logo" />
            <h2>Kingdom 2676 Portal</h2>
          </div>

          <form onSubmit={handleLogin} className="admin-login-form" autoComplete="off">
            <div className="form-group">
              <label>Username</label>
              <input
                type="text"
                className="admin-input"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Enter username..."
                autoComplete="off"
                required
                autoFocus
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                className="admin-input"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter password..."
                autoComplete="new-password"
                required
              />
            </div>

            {loginError && <div className="admin-form-error">{loginError}</div>}

            <button type="submit" className="admin-submit-btn" disabled={loading}>
              {loading ? 'Verifying...' : 'Sign In'}
            </button>
          </form>

          <button
            type="button"
            className="admin-back-btn"
            onClick={onNavigateHome}
          >
            ← Back to Kingdom 2676 Dashboard
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // BẢNG ĐIỀU KHIỂN QUẢN TRỊ KHI ĐÃ ĐĂNG NHẬP
  // =========================================================================
  return (
    <div className="admin-portal-dashboard">
      {/* HEADER QUẢN TRỊ */}
      <div className="admin-topbar">
        <div className="admin-topbar-left">
          <div className="topbar-brand-row">
            <img src={config.logo_url || '/logo.png'} alt="Logo" className="admin-topbar-logo" />
            <div>
              <span className="admin-badge">KINGDOM 2676 PORTAL</span>
              <h2>{lang === 'vi' ? 'Bảng Quản Trị Kingdom 2676' : 'Kingdom 2676 Admin Dashboard'}</h2>
            </div>
          </div>
        </div>
        <div className="admin-topbar-actions">
          <button
            type="button"
            className={`btn-admin-sync ${syncLoading ? 'syncing' : ''}`}
            onClick={handleSyncRoKStats}
            disabled={syncLoading}
            title={lang === 'vi' ? 'Kích hoạt lấy dữ liệu mới nhất từ RoKStats' : 'Trigger live sync from RoKStats'}
          >
            <span className={`sync-spin-icon ${syncLoading ? 'spinning' : ''}`}>↻</span>
            <span>
              {syncLoading
                ? (lang === 'vi' ? 'Đang đồng bộ...' : 'Syncing...')
                : (lang === 'vi' ? 'Đồng Bộ RoKStats' : 'Sync RoKStats')}
            </span>
          </button>
          <span className="logged-in-user-tag">
            <strong>{currentUser}</strong>
            <span className={`user-role-mini-pill ${effectiveRole === 'R5 Leader' ? 'pill-r5' : effectiveRole === 'R4 Officer' ? 'pill-r4' : 'pill-admin'}`}>
              {effectiveRole === 'R5 Leader' && <img src="/r5.png" alt="R5" className="topbar-rank-icon" />}
              {effectiveRole === 'R4 Officer' && <img src="/r4.png" alt="R4" className="topbar-rank-icon" />}
              <span>{effectiveRole === 'R5 Leader' ? 'Leader' : effectiveRole === 'R4 Officer' ? 'Officer' : 'Admin'}</span>
            </span>
          </span>
          <button type="button" className="btn-danger" onClick={handleLogout}>
            🚪 {lang === 'vi' ? 'Đăng xuất' : 'Sign Out'}
          </button>
        </div>
      </div>

      {saveMessage && (
        <div className={`admin-alert ${saveMessage.type}`}>
          {saveMessage.type === 'ok' ? '✓ ' : '⚠️ '}
          {saveMessage.text}
        </div>
      )}

      {/* TAB ĐIỀU HƯỚNG TRONG BẢNG QUẢN TRỊ */}
      <div className="admin-dashboard-tabs">
        <button
          type="button"
          className={`admin-dash-tab ${dashboardTab === 'recruitment' ? 'active' : ''}`}
          onClick={() => setDashboardTab('recruitment')}
        >
          📢 {lang === 'vi' ? 'Tuyển Dụng & Poster' : 'Recruitment & Poster'}
        </button>
        <button
          type="button"
          className={`admin-dash-tab ${dashboardTab === 'config' ? 'active' : ''}`}
          onClick={() => setDashboardTab('config')}
        >
          🏰 {lang === 'vi' ? 'Thông Tin Vương Quốc & Logo' : 'Kingdom Info & Logo'}
        </button>
        <button
          type="button"
          className={`admin-dash-tab ${dashboardTab === 'theme' ? 'active' : ''}`}
          onClick={() => setDashboardTab('theme')}
        >
          🎨 {lang === 'vi' ? 'Chủ Đề Giao Diện' : 'Site Theme'}
        </button>
        <button
          type="button"
          className={`admin-dash-tab ${dashboardTab === 'users' ? 'active' : ''}`}
          onClick={() => setDashboardTab('users')}
        >
          👥 {lang === 'vi' ? 'Tài Khoản R4/R5' : 'User Management'}
        </button>
        <button
          type="button"
          className={`admin-dash-tab ${dashboardTab === 'password' ? 'active' : ''}`}
          onClick={() => setDashboardTab('password')}
        >
          🔑 {lang === 'vi' ? 'Đổi Mật Khẩu' : 'Change Password'}
        </button>
      </div>

      {/* 1. TAB RECRUITMENT */}
      {dashboardTab === 'recruitment' && (
        <div className="admin-card">
          <div className="admin-card-header">
            <h3>📢 {lang === 'vi' ? 'Cài Đặt Tuyển Dụng, Discord & Poster' : 'Recruitment, Discord & Poster'}</h3>
            <span className="section-pill">Recruitment</span>
          </div>

          <div className="form-group">
            <label>{lang === 'vi' ? 'Trạng Thái Cổng Tuyển Dụng' : 'Recruitment Status'}</label>
            <div className="status-toggle-btns">
              <button
                type="button"
                className={`toggle-btn open ${recruitment.status === 'open' ? 'active' : ''}`}
                onClick={() => setRecruitment({ ...recruitment, status: 'open' })}
              >
                🟢 {lang === 'vi' ? 'Đang mở cổng nhập cư' : 'Open for Immigration'}
              </button>
              <button
                type="button"
                className={`toggle-btn closed ${recruitment.status === 'closed' ? 'active' : ''}`}
                onClick={() => setRecruitment({ ...recruitment, status: 'closed' })}
              >
                🔴 {lang === 'vi' ? 'Tạm đóng cổng' : 'Closed'}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label>{lang === 'vi' ? 'Tiêu Đề Trang Tuyển Dụng' : 'Recruitment Title'}</label>
            <input
              type="text"
              className="admin-input"
              value={recruitment.title}
              onChange={(e) => setRecruitment({ ...recruitment, title: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label>{lang === 'vi' ? 'Đường Dẫn Discord Tuyển Dụng' : 'Discord Invite Link'}</label>
            <input
              type="text"
              className="admin-input"
              value={recruitment.discord_url}
              onChange={(e) => setRecruitment({ ...recruitment, discord_url: e.target.value })}
              placeholder="https://discord.gg/..."
            />
          </div>

          {/* UPLOAD POSTER TUYỂN DỤNG */}
          <div className="form-group">
            <label>{lang === 'vi' ? 'Ảnh Poster Tuyển Dụng (Được tạo bởi AI / Designer)' : 'Recruitment Poster'}</label>
            <div className="poster-upload-wrap">
              {recruitment.poster_url && (
                <div className="poster-preview-box">
                  <img
                    src={recruitment.poster_url}
                    alt="Poster Preview"
                    className="admin-poster-preview"
                  />
                </div>
              )}
              <div className="poster-upload-controls">
                <label className="upload-file-btn">
                  🖼️ {uploadingPoster ? (lang === 'vi' ? 'Đang tải poster...' : 'Uploading...') : (lang === 'vi' ? 'Tải ảnh Poster lên' : 'Upload Poster Image')}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePosterUpload}
                    disabled={uploadingPoster}
                    style={{ display: 'none' }}
                  />
                </label>
                <span className="upload-note">{lang === 'vi' ? 'Hoặc nhập đường dẫn ảnh:' : 'Or poster image URL:'}</span>
                <input
                  type="text"
                  className="admin-input"
                  value={recruitment.poster_url}
                  onChange={(e) => setRecruitment({ ...recruitment, poster_url: e.target.value })}
                  placeholder="https://...poster.png"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. TAB CONFIG */}
      {dashboardTab === 'config' && (
        <div className="admin-card">
          <div className="admin-card-header">
            <h3>🏰 {lang === 'vi' ? 'Thông Tin Vương Quốc & Logo' : 'Kingdom Info & Logo'}</h3>
            <span className="section-pill">Config</span>
          </div>

          <div className="form-group">
            <label>{lang === 'vi' ? 'Tên Vương Quốc' : 'Kingdom Name'}</label>
            <input
              type="text"
              className="admin-input"
              value={config.name}
              onChange={(e) => setConfig({ ...config, name: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label>{lang === 'vi' ? 'Slogan / Tagline vương quốc' : 'Tagline'}</label>
            <input
              type="text"
              className="admin-input"
              value={config.tagline}
              onChange={(e) => setConfig({ ...config, tagline: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label>{lang === 'vi' ? 'Liên kết Discord Vương Quốc' : 'Kingdom Discord URL'}</label>
            <input
              type="text"
              className="admin-input"
              value={config.discord_url}
              onChange={(e) => setConfig({ ...config, discord_url: e.target.value })}
              placeholder="https://discord.gg/..."
            />
          </div>

          {/* CHỈNH SỬA VÀ UPLOAD LOGO */}
          <div className="form-group">
            <label>{lang === 'vi' ? 'Logo Vương Quốc' : 'Kingdom Logo'}</label>
            <div className="logo-upload-wrap">
              <div className="logo-preview-box">
                <img
                  src={config.logo_url || '/logo.png'}
                  alt="Kingdom Logo Preview"
                  className="admin-logo-preview"
                />
              </div>
              <div className="logo-upload-controls">
                <label className="upload-file-btn">
                  📁 {uploadingLogo ? (lang === 'vi' ? 'Đang tải lên...' : 'Uploading...') : (lang === 'vi' ? 'Tải ảnh Logo lên' : 'Upload Logo')}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    disabled={uploadingLogo}
                    style={{ display: 'none' }}
                  />
                </label>
                <span className="upload-note">{lang === 'vi' ? 'Hoặc nhập đường dẫn ảnh (URL):' : 'Or direct image URL:'}</span>
                <input
                  type="text"
                  className="admin-input"
                  value={config.logo_url}
                  onChange={(e) => setConfig({ ...config, logo_url: e.target.value })}
                  placeholder={lang === 'vi' ? '/logo.png hoặc https://...' : '/logo.png or https://...'}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB CHỦ ĐỀ GIAO DIỆN */}
      {dashboardTab === 'theme' && (
        <div className="admin-card">
          <div className="admin-card-header">
            <h3>🎨 {lang === 'vi' ? 'Chủ Đề Giao Diện' : 'Site Theme'}</h3>
            <span className="section-pill">Theme</span>
          </div>
          <p className="admin-hint">
            {lang === 'vi'
              ? 'Chọn giao diện cho toàn bộ trang. Bấm vào một chủ đề là lưu ngay, người xem sẽ thấy khi mở hoặc tải lại trang.'
              : 'Pick the look of the whole site. Clicking a theme saves it right away; visitors see it when they open or reload the page.'}
          </p>

          {themeMsg && (
            <div className={`admin-alert ${themeMsg.type}`}>
              {themeMsg.type === 'ok' ? '✓ ' : '⚠️ '}
              {themeMsg.text}
            </div>
          )}

          <div className="theme-options">
            {THEME_OPTIONS.map((opt) => {
              const [title, desc] = lang === 'vi' ? opt.vi : opt.en;
              const active = !opt.soon && siteTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`theme-option ${active ? 'active' : ''} ${opt.soon ? 'soon' : ''}`}
                  disabled={opt.soon || themeSaving}
                  aria-pressed={active}
                  onClick={() => !opt.soon && handleThemeChange(opt.id as SiteTheme)}
                >
                  <span className="theme-option-icon" aria-hidden="true">{opt.icon}</span>
                  <span className="theme-option-text">
                    <strong>{title}</strong>
                    <small>{desc}</small>
                  </span>
                  {active && <span className="theme-option-check">✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. TAB USER MANAGEMENT (TẠO USER VỚI MẬT KHẨU MẶC ĐỊNH KD2676) */}
      {dashboardTab === 'users' && (
        <div className="admin-card user-management-card">
          <div className="admin-card-header">
            <h3>👥 {lang === 'vi' ? 'Quản Lý Tài Khoản Ban Chỉ Huy (R4 / R5)' : 'R4 / R5 User Management'}</h3>
            <span className="section-pill">Users</span>
          </div>

          {userActionMsg && (
            <div className={`admin-alert ${userActionMsg.type}`}>
              {userActionMsg.type === 'ok' ? '✓ ' : '⚠️ '}
              {userActionMsg.text}
            </div>
          )}

          {/* FORM TẠO USER MỚI (CHỈ R5 LEADER VÀ ADMIN MỚI THẤY) */}
          {!isR4 && (
          <div className="create-user-section">
            <h4 className="sub-title">
              {lang === 'vi' ? '+ Thêm Tài Khoản Admin Mới' : '+ Add New Admin User'}
            </h4>
            <p className="admin-hint">
              {lang === 'vi'
                ? '💡 Mật khẩu mặc định khi tạo mới là "kd2676". Thành viên mới có thể đăng nhập bình thường và tự đổi mật khẩu trong tab Đổi Mật Khẩu.'
                : '💡 Default password is set to "kd2676". The user can log in and change their password anytime.'}
            </p>

            <form onSubmit={handleCreateUser} className="create-user-inline-form">
              <div className="form-group flex-1">
                <label>{lang === 'vi' ? 'Tên Tài Khoản (Username)' : 'Username'}</label>
                <input
                  type="text"
                  className="admin-input"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder={lang === 'vi' ? 'Ví dụ: r4_john, combat_lead...' : 'e.g. r4_john, combat_lead...'}
                  required
                />
              </div>

              <div className="form-group flex-1">
                <label>{lang === 'vi' ? 'Vai Trò / Chức Vụ' : 'Role / Title'}</label>
                <div className="custom-role-select-wrap" ref={roleDropdownRef}>
                  <button
                    type="button"
                    className="custom-role-trigger"
                    onClick={() => setRoleDropdownOpen((prev) => !prev)}
                  >
                    <div className="role-selected-item">
                      <img
                        src={newUserRole === 'R5 Leader' ? '/r5.png' : '/r4.png'}
                        alt={newUserRole}
                        className="selector-role-img"
                      />
                      <span>{newUserRole === 'R5 Leader' ? 'Leader' : 'Officer'}</span>
                    </div>
                    <span className={`dropdown-caret ${roleDropdownOpen ? 'open' : ''}`}>▾</span>
                  </button>

                  {roleDropdownOpen && (
                    <div className="custom-role-dropdown-menu">
                      <button
                        type="button"
                        className={`role-dropdown-opt ${newUserRole === 'R4 Officer' ? 'active' : ''}`}
                        onClick={() => {
                          setNewUserRole('R4 Officer');
                          setRoleDropdownOpen(false);
                        }}
                      >
                        <img src="/r4.png" alt="R4" className="selector-role-img" />
                        <span>Officer</span>
                        {newUserRole === 'R4 Officer' && <span className="opt-check">✓</span>}
                      </button>
                      {!isR4 && (
                        <button
                          type="button"
                          className={`role-dropdown-opt ${newUserRole === 'R5 Leader' ? 'active' : ''}`}
                          onClick={() => {
                            setNewUserRole('R5 Leader');
                            setRoleDropdownOpen(false);
                          }}
                        >
                          <img src="/r5.png" alt="R5" className="selector-role-img" />
                          <span>Leader</span>
                          {newUserRole === 'R5 Leader' && <span className="opt-check">✓</span>}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="form-group form-submit-wrap">
                <label>&nbsp;</label>
                <button type="submit" className="admin-save-btn" disabled={userCreating}>
                  {userCreating ? (lang === 'vi' ? '⏳ Đang tạo...' : '⏳ Creating...') : (lang === 'vi' ? '+ Tạo Tài Khoản' : '+ Create User')}
                </button>
              </div>
            </form>
          </div>
          )}

          {/* DANH SÁCH USER HIỆN CÓ */}
          <div className="existing-users-section">
            <h4 className="sub-title">
              {lang === 'vi' ? 'Danh Sách Tài Khoản Đang Hoạt Động' : 'Active Admin Accounts'}
            </h4>
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>{lang === 'vi' ? 'Vai Trò' : 'Role'}</th>
                    <th>{lang === 'vi' ? 'Thao Tác' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {adminUsers.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="user-name-cell">
                          <span className="user-avatar-dot">👤</span>
                          <strong>{u.username}</strong>
                          {u.username === currentUser && (
                            <span className="you-pill">{lang === 'vi' ? 'Bạn' : 'You'}</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="role-cell-wrap">
                          {u.role === 'R5 Leader' && (
                            <span className="role-tag role-r5">
                              <img src="/r5.png" alt="R5" className="role-tag-img" />
                              <span>Leader</span>
                            </span>
                          )}
                          {u.role === 'R4 Officer' && (
                            <span className="role-tag role-r4">
                              <img src="/r4.png" alt="R4" className="role-tag-img" />
                              <span>Officer</span>
                            </span>
                          )}
                          {u.role === 'Admin' && (
                            <span className="role-tag role-admin">Admin</span>
                          )}
                        </div>
                      </td>
                      <td>
                        {(() => {
                          const isTargetRoot = u.username.toLowerCase() === 'admin';
                          const isSelf = u.username.toLowerCase() === currentUser.toLowerCase();
                          const canDelete =
                            !isTargetRoot &&
                            !isSelf &&
                            !isR4 &&
                            (effectiveRole === 'Admin' || (effectiveRole === 'R5 Leader' && u.role === 'R4 Officer'));

                          if (canDelete) {
                            return (
                              <button
                                type="button"
                                className="btn-del-user"
                                onClick={() => handleDeleteUser(u.id, u.username, u.role)}
                                title={lang === 'vi' ? 'Xóa tài khoản này' : 'Delete'}
                              >
                                🗑️ {lang === 'vi' ? 'Xóa' : 'Delete'}
                              </button>
                            );
                          }
                          return <span className="no-action-dash">—</span>;
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. TAB CHANGE PASSWORD */}
      {dashboardTab === 'password' && (
        <div className="admin-card">
          <div className="admin-card-header">
            <h3>🔑 {lang === 'vi' ? `Đổi Mật Khẩu Tài Khoản (${currentUser})` : `Change Password (${currentUser})`}</h3>
            <span className="section-pill">Security</span>
          </div>

          <form onSubmit={handleChangePassword} className="admin-login-form">
            <div className="form-group">
              <label>{lang === 'vi' ? 'Mật Khẩu Hiện Tại' : 'Current Password'}</label>
              <input
                type="password"
                className="admin-input"
                value={cpCurrentPass}
                onChange={(e) => setCpCurrentPass(e.target.value)}
                placeholder={lang === 'vi' ? 'Nhập mật khẩu hiện tại...' : 'Enter current password...'}
                required
              />
            </div>

            <div className="form-group">
              <label>{lang === 'vi' ? 'Mật Khẩu Mới' : 'New Password'}</label>
              <input
                type="password"
                className="admin-input"
                value={cpNewPass}
                onChange={(e) => setCpNewPass(e.target.value)}
                placeholder={lang === 'vi' ? 'Nhập mật khẩu mới (ít nhất 4 ký tự)...' : 'Enter new password...'}
                required
              />
            </div>

            <div className="form-group">
              <label>{lang === 'vi' ? 'Xác Nhận Mật Khẩu Mới' : 'Confirm New Password'}</label>
              <input
                type="password"
                className="admin-input"
                value={cpConfirmPass}
                onChange={(e) => setCpConfirmPass(e.target.value)}
                placeholder={lang === 'vi' ? 'Nhập lại mật khẩu mới...' : 'Confirm new password...'}
                required
              />
            </div>

            {cpError && <div className="admin-form-error">{cpError}</div>}
            {cpSuccess && <div className="admin-form-success">{cpSuccess}</div>}

            <button type="submit" className="admin-save-btn" disabled={cpLoading} style={{ width: 'fit-content', alignSelf: 'flex-start' }}>
              {cpLoading ? (lang === 'vi' ? '⏳ Đang đổi mật khẩu...' : 'Updating...') : (lang === 'vi' ? '🔑 Cập Nhật Mật Khẩu' : 'Update Password')}
            </button>
          </form>
        </div>
      )}

      {/* THANH LƯU CỐ ĐỊNH PHÍA DƯỚI (KHI Ở TAB RECRUITMENT HOẶC CONFIG) */}
      {(dashboardTab === 'recruitment' || dashboardTab === 'config') && (
        <div className="admin-bottom-actions">
          <button
            type="button"
            className="admin-save-btn"
            onClick={handleSaveAll}
            disabled={saving}
          >
            {saving
              ? (lang === 'vi' ? '⏳ Đang lưu dữ liệu lên Supabase...' : 'Saving to Supabase...')
              : (lang === 'vi' ? '💾 Lưu Tất Cả Thay Đổi Lên Supabase' : 'Save All Changes to Supabase')}
          </button>
        </div>
      )}
    </div>
  );
}
