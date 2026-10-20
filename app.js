const STORAGE_KEY = "tl-calendar-planner-v1";
const CALENDAR_MODE_KEY = "tl-calendar-planner-calendar-mode";
const LOCAL_RECOVERY_KEY = "tl-calendar-planner-recovery-v2";
const THEME_KEY = "tl-calendar-planner-theme";
const SUPABASE_CONFIG_ENDPOINT = "/api/config";
const SUPABASE_LEGACY_TABLE = "timeline_data";
const SUPABASE_PROJECTS_TABLE = "timeline_projects";
const SUPABASE_SNAPSHOTS_TABLE = "timeline_snapshots";
const SUPABASE_CLIENT_MODULE = "./vendor/supabase-client.js?v=2";
let TODAY_ISO = dateToIso(new Date());

const STAGES = [
  { name: "大纲", icon: "file-text" },
  { name: "脚本", icon: "scroll-text" },
  { name: "拍摄", icon: "camera" },
  { name: "初稿", icon: "pencil" },
  { name: "发布", icon: "send" }
];

const PROJECT_COLORS = ["#d45d45", "#2f8f83", "#7566c9", "#d6902f", "#3478b8", "#9b5a86"];
const PRIORITY_OPTIONS = {
  high: { label: "高优先级", weight: 3, tone: "danger" },
  medium: { label: "普通优先级", weight: 2, tone: "accent" },
  low: { label: "低优先级", weight: 1, tone: "muted" }
};

const localState = createEmptyLocalState([]);
let activeAccountId = null;
let accountEpoch = 0;
let accountHydrated = false;
let accountAbort = new AbortController();
let projects = localState.projects;
let localUpdatedAt = localState.updatedAt;
let projectSyncVersions = localState.sync.versions;
let syncedProjects = localState.sync.projects;
let projectTombstones = localState.sync.tombstones;
let dirtyProjectIds = new Set(localState.sync.dirtyIds);
let currentView = "calendar";
let performanceMonth = TODAY_ISO.slice(0, 7);
let performanceDetail = "commission";
let selected = null;
let editingProjectId = null;
let selectedProjectColor = PROJECT_COLORS[0];
let projectSearchTerm = "";
let projectFilter = "active";
let projectSort = "next";
let bulkProjectMode = false;
let bulkSelectedProjectIds = new Set();
let syncAuthMode = "signin";
let passwordRecoveryActive = false;
let mobilePage = "plan";
let selectedCalendarDate = getInitialCalendarDate();
let calendarMode = getInitialCalendarMode();
let calendarMonthAnchor = startOfMonthIso(selectedCalendarDate);
let toastTimer = null;
let syncRefreshTimer = null;
let smartParseTimer = null;
let calendarProjectFilter = null;
let editorBaseline = "";
let editorProjectFingerprint = null;
let editorReturnFocus = null;
let historyReturnFocus = null;
const viewScrollPositions = new Map();
const projectDrafts = new Map();

const SMART_PASTE_DEFAULT_NOTE = "等待排期内容";

const syncState = {
  client: null,
  user: null,
  configured: false,
  ready: false,
  initializing: true,
  error: null,
  saving: false,
  restoring: false,
  loadingRemote: false,
  pendingSaveTimer: null,
  lastSavedAt: null,
  authError: null,
  authNotice: null,
  connectionError: null,
  conflicts: 0,
  schemaVersion: 2
};

let iconFrame = null;
let syncRetryCount = 0;
let snapshotPending = Boolean(localState.sync.snapshotPending);

const elements = {
  appShell: document.querySelector("#appShell"),
  projectCount: document.querySelector("#projectCount"),
  milestoneCount: document.querySelector("#milestoneCount"),
  conflictCount: document.querySelector("#conflictCount"),
  rangeCount: document.querySelector("#rangeCount"),
  projectList: document.querySelector("#projectList"),
  projectSearch: document.querySelector("#projectSearch"),
  projectFilterButtons: [...document.querySelectorAll("[data-project-filter]")],
  bulkProjectToggle: document.querySelector("#bulkProjectToggle"),
  projectBulkBar: document.querySelector("#projectBulkBar"),
  projectBulkCount: document.querySelector("#projectBulkCount"),
  bulkSelectVisible: document.querySelector("#bulkSelectVisible"),
  bulkCompleteProjects: document.querySelector("#bulkCompleteProjects"),
  bulkExportProjects: document.querySelector("#bulkExportProjects"),
  bulkDeleteProjects: document.querySelector("#bulkDeleteProjects"),
  projectLegend: document.querySelector("#projectLegend"),
  focusRow: document.querySelector("#focusRow"),
  rangeTitle: document.querySelector("#rangeTitle"),
  sideInsights: document.querySelector("#sideInsights"),
  calendarGrid: document.querySelector("#calendarGrid"),
  calendarDayDetails: document.querySelector("#calendarDayDetails"),
  calendarModeButtons: [...document.querySelectorAll("[data-calendar-mode]")],
  calendarPeriodNav: document.querySelector("#calendarPeriodNav"),
  calendarPeriodLabel: document.querySelector("#calendarPeriodLabel"),
  previousMonthButton: document.querySelector("#previousMonthButton"),
  nextMonthButton: document.querySelector("#nextMonthButton"),
  timelineShell: document.querySelector("#timelineShell"),
  conflictList: document.querySelector("#conflictList"),
  capacityForecast: document.querySelector("#capacityForecast"),
  viewButtons: [...document.querySelectorAll("[data-view]")],
  views: {
    calendar: document.querySelector("#calendarView"),
    projects: document.querySelector("#projectsView"),
    timeline: document.querySelector("#timelineView"),
    conflicts: document.querySelector("#conflictsView"),
    performance: document.querySelector("#performanceView")
  },
  inspectorTitle: document.querySelector("#inspectorTitle"),
  emptyInspector: document.querySelector("#emptyInspector"),
  activeInspector: document.querySelector("#activeInspector"),
  inspector: document.querySelector(".inspector"),
  selectedDot: document.querySelector("#selectedDot"),
  selectedProject: document.querySelector("#selectedProject"),
  selectedStage: document.querySelector("#selectedStage"),
  inspectorDate: document.querySelector("#inspectorDate"),
  stageStack: document.querySelector("#stageStack"),
  sequenceAlert: document.querySelector("#sequenceAlert"),
  sequenceAlertText: document.querySelector("#sequenceAlertText"),
  deleteProjectButton: document.querySelector("#deleteProjectButton"),
  editProjectButton: document.querySelector("#editProjectButton"),
  moveEarlierButton: document.querySelector("#moveEarlierButton"),
  moveLaterButton: document.querySelector("#moveLaterButton"),
  addProjectButton: document.querySelector("#addProjectButton"),
  projectDialog: document.querySelector("#projectDialog"),
  projectForm: document.querySelector("#projectForm"),
  projectDialogTitle: document.querySelector("#projectDialogTitle"),
  smartPasteInput: document.querySelector("#smartPasteInput"),
  smartPasteStatus: document.querySelector("#smartPasteStatus"),
  smartPastePreview: document.querySelector("#smartPastePreview"),
  parseScheduleButton: document.querySelector("#parseScheduleButton"),
  projectNameInput: document.querySelector("#projectNameInput"),
  projectColorFields: document.querySelector("#projectColorFields"),
  projectDateFields: document.querySelector("#projectDateFields"),
  projectSort: document.querySelector("#projectSort"),
  dialogSequenceAlert: document.querySelector("#dialogSequenceAlert"),
  dialogSequenceAlertText: document.querySelector("#dialogSequenceAlertText"),
  copyProjectTlButton: document.querySelector("#copyProjectTlButton"),
  deleteProjectFromDialogButton: document.querySelector("#deleteProjectFromDialogButton"),
  closeDialogButton: document.querySelector("#closeDialogButton"),
  cancelDialogButton: document.querySelector("#cancelDialogButton"),
  quickAddButton: document.querySelector("#quickAddButton"),
  weeklyReportButton: document.querySelector("#weeklyReportButton"),
  todayButton: document.querySelector("#todayButton"),
  themeButton: document.querySelector("#themeButton"),
  themeColorLight: document.querySelector("#themeColorLight"),
  themeColorDark: document.querySelector("#themeColorDark"),
  exportButton: document.querySelector("#exportButton"),
  exportCsvButton: document.querySelector("#exportCsvButton"),
  importButton: document.querySelector("#importButton"),
  importFile: document.querySelector("#importFile"),
  dataMenu: document.querySelector("#dataMenu"),
  dataMenuButton: document.querySelector("#dataMenuButton"),
  dataPopover: document.querySelector("#dataPopover"),
  syncStatus: document.querySelector("#syncStatus"),
  syncNote: document.querySelector("#syncNote"),
  syncLoginForm: document.querySelector("#syncLoginForm"),
  syncEmail: document.querySelector("#syncEmail"),
  syncPassword: document.querySelector("#syncPassword"),
  syncLoginButton: document.querySelector("#syncLoginButton"),
  syncAuthModeButtons: [...document.querySelectorAll("[data-sync-mode]")],
  syncResetPasswordButton: document.querySelector("#syncResetPasswordButton"),
  syncUserPanel: document.querySelector("#syncUserPanel"),
  syncUserEmail: document.querySelector("#syncUserEmail"),
  syncLastSaved: document.querySelector("#syncLastSaved"),
  syncNowButton: document.querySelector("#syncNowButton"),
  syncRefreshButton: document.querySelector("#syncRefreshButton"),
  syncHistoryButton: document.querySelector("#syncHistoryButton"),
  syncLogoutButton: document.querySelector("#syncLogoutButton"),
  syncPasswordUpdateForm: document.querySelector("#syncPasswordUpdateForm"),
  syncPasswordUpdateEmail: document.querySelector("#syncPasswordUpdateEmail"),
  syncNewPassword: document.querySelector("#syncNewPassword"),
  syncPasswordUpdateButton: document.querySelector("#syncPasswordUpdateButton"),
  workspaceBar: document.querySelector(".workspace-bar"),
  accountMenu: document.querySelector("#accountMenu"),
  avatarButton: document.querySelector("#avatarButton"),
  avatarInitial: document.querySelector("#avatarInitial"),
  accountBackdrop: document.querySelector("#accountBackdrop"),
  accountPopover: document.querySelector("#accountPopover"),
  closeAccountPopoverButton: document.querySelector("#closeAccountPopoverButton"),
  historyDialog: document.querySelector("#historyDialog"),
  historyList: document.querySelector("#historyList"),
  closeHistoryDialogButton: document.querySelector("#closeHistoryDialogButton"),
  mobilePageButtons: [...document.querySelectorAll("[data-mobile-page]")],
  toast: document.querySelector("#toast")
};

function restoreDialogFocus(target, epoch = accountEpoch) {
  window.requestAnimationFrame(() => {
    if (epoch !== accountEpoch || !target?.isConnected) return;
    if (document.querySelector("dialog[open]") && !target.closest?.("dialog[open]")) return;
    target.focus({ preventScroll: true });
  });
}

const systemThemeQuery = window.matchMedia("(prefers-color-scheme: dark)");

function getActiveTheme() {
  const selectedTheme = document.documentElement.dataset.theme;
  if (selectedTheme === "light" || selectedTheme === "dark") return selectedTheme;
  return systemThemeQuery.matches ? "dark" : "light";
}

function updateThemeControls() {
  const activeTheme = getActiveTheme();
  const nextTheme = activeTheme === "dark" ? "light" : "dark";
  const explicitTheme = document.documentElement.dataset.theme === activeTheme;
  const label = `切换到${nextTheme === "dark" ? "深色" : "浅色"}模式`;

  if (elements.themeButton) {
    elements.themeButton.innerHTML = `<i data-lucide="${activeTheme === "dark" ? "sun" : "moon"}"></i>`;
    elements.themeButton.title = label;
    elements.themeButton.setAttribute("aria-label", label);
    elements.themeButton.setAttribute("aria-pressed", String(activeTheme === "dark"));
  }

  if (elements.themeColorLight && elements.themeColorDark) {
    elements.themeColorLight.media = explicitTheme
      ? (activeTheme === "light" ? "all" : "not all")
      : "(prefers-color-scheme: light)";
    elements.themeColorDark.media = explicitTheme
      ? (activeTheme === "dark" ? "all" : "not all")
      : "(prefers-color-scheme: dark)";
  }
}

function toggleTheme() {
  const nextTheme = getActiveTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = nextTheme;
  try {
    localStorage.setItem(THEME_KEY, nextTheme);
  } catch {
    // The theme still applies for the current session.
  }
  updateThemeControls();
  activateIcons();
}

function loadLocalState(accountId = activeAccountId) {
  if (!accountId) return createEmptyLocalState([]);
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY}:${accountId}`);
    if (!raw) return createEmptyLocalState([]);
    const parsed = JSON.parse(raw);
    const parsedProjects = parsed.projects || parsed;
    if (!validateProjects(parsedProjects)) {
      return createEmptyLocalState([]);
    }
    return {
      projects: normalizeProjects(parsedProjects),
      updatedAt: parsed.updatedAt || null,
      sync: normalizeLocalSyncState(parsed.sync)
    };
  } catch {
    return createEmptyLocalState([]);
  }
}

function changeCloudAccount(user) {
  const nextId = user?.id || null;
  syncState.user = user;
  if (nextId !== activeAccountId) {
    window.TLAdmin?.close();
    TLActualUI.reset();
    document.querySelectorAll(".pricing-dialog, .actual-dialog, .import-preview, .reschedule-dialog, .dense-day-dialog, .recovery-comparison, .template-options-dialog, .weekly-report-dialog").forEach((dialog) => { dialog.close(); dialog.remove(); });
    document.querySelector("#actualPerformance")?.remove();
  }
  if (nextId === activeAccountId) return;
  if (activeAccountId && accountHydrated) createLocalRecoveryPoint("切换账号前");
  accountEpoch += 1;
  accountAbort.abort();
  accountAbort = new AbortController();
  window.clearTimeout(syncState.pendingSaveTimer);
  stopCloudRefresh();
  activeAccountId = nextId;
  calendarProjectFilter=null;viewScrollPositions.clear();projectDrafts.clear();
  projectSearchTerm="";projectFilter="active";projectSort="next";
  bulkProjectMode=false;bulkSelectedProjectIds.clear();
  restoreViewPreferences();
  accountHydrated = false;
  projects = [];
  syncedProjects = {};
  projectSyncVersions = {};
  projectTombstones = {};
  dirtyProjectIds = new Set();
  snapshotPending = false;
  syncRetryCount = 0;
  syncState.saving = false;
  syncState.restoring = false;
  syncState.loadingRemote = false;
  syncState.pendingSaveTimer = null;
  syncState.lastSavedAt = null;
  syncState.conflicts = 0;
  selected = null;
  editingProjectId = null;
  selectedCalendarDate = TODAY_ISO;
  window.CalendarMotion?.close(false);
  calendarMonthAnchor = startOfMonthIso(TODAY_ISO);
  for (const key of ["projectList", "timelineShell", "conflictList", "calendarGrid", "calendarDayDetails", "historyList", "selectedProject", "selectedStage", "stageStack"]) {
    if (elements[key]) elements[key].replaceChildren();
  }
  elements.projectDialog?.close();
  elements.projectForm?.reset();
  elements.historyDialog?.close();
  historyReturnFocus = null;
  if (nextId) {
    const cached = loadLocalState(nextId);
    if (cached.projects.length) createLocalRecoveryPoint("登录前本机备份", cached.projects);
  }
  applyViewSelection(currentView);
  render();
}

function canEditProjects() {
  if (syncState.restoring) { showToast("正在恢复版本，请稍候再编辑"); return false; }
  if (activeAccountId && accountHydrated) return true;
  showToast(activeAccountId ? "请等待云端排期加载完成" : "请先登录账号");
  if (!activeAccountId) setAccountPopoverOpen(true);
  return false;
}

function accountRequest(request) {
  return request.abortSignal(accountAbort.signal);
}

function renderAccountGate() {
  const locked = !activeAccountId || !accountHydrated;
  elements.appShell?.classList.toggle("account-locked", locked);
  const busy=syncState.initializing || syncState.loadingRemote;
  elements.appShell?.classList.toggle('account-loading',locked&&busy);
  const title = document.querySelector("#accountGateTitle");
  const button = document.querySelector("#accountGateButton");
  if (title) title.textContent = busy ? '正在准备你的日历' : activeAccountId ? '云端排期尚未加载' : '你的时间，从这里开始';
  if (button) {
    button.disabled = syncState.initializing || syncState.loadingRemote;
    button.textContent = syncState.initializing ? "正在连接…" : syncState.loadingRemote ? "正在读取…" : activeAccountId ? "重新读取" : "登录";
  }
}

function createEmptyLocalState(initialProjects) {
  return {
    projects: initialProjects,
    updatedAt: null,
    sync: normalizeLocalSyncState()
  };
}

function normalizeLocalSyncState(value = {}) {
  const versions = value && typeof value.versions === "object" ? value.versions : {};
  const baseProjects = value && typeof value.projects === "object" ? value.projects : {};
  const tombstones = value && typeof value.tombstones === "object" ? value.tombstones : {};
  const dirtyIds = Array.isArray(value?.dirtyIds) ? value.dirtyIds.filter(Boolean) : [];
  return {
    versions: { ...versions },
    projects: Object.fromEntries(Object.entries(baseProjects).filter(([, project]) => project && typeof project === "object")),
    tombstones: Object.fromEntries(Object.entries(tombstones).filter(([, item]) => item && typeof item === "object")),
    dirtyIds,
    snapshotPending: Boolean(value?.snapshotPending)
  };
}

function normalizeProjects(value) {
  return value.map((project, index) => ({
    id: project.id || makeId(project.name),
    name: project.name,
    shortName: normalizeText(project.shortName).slice(0,40),
    color: project.color || PROJECT_COLORS[index % PROJECT_COLORS.length],
    owner: normalizeText(project.owner) || "未分配",
    priority: PRIORITY_OPTIONS[project.priority] ? project.priority : inferPriority(project, index),
    notes: normalizeText(project.notes),
    link: normalizeText(project.link),
    publication: TLPerformance.normalize(project.publication),
    publicationAccount: typeof project.publicationAccount === "string" ? project.publicationAccount.slice(0, 80) : "",
    publicationGift: project.publicationGift === true,
    milestones: normalizeMilestones(project.milestones),
    completedMilestones: normalizeCompletedMilestones(project.completedMilestones, project.milestones)
  }));
}

function validateProjects(value) {
  return Array.isArray(value) && value.every((project) => {
    if (!project || typeof project.name !== "string" || !project.milestones) return false;
    const dates = STAGES.map((stage) => project.milestones[stage.name] || "");
    return dates.some(Boolean) && dates.every((date) => !date || /^\d{4}-\d{2}-\d{2}$/.test(date));
  });
}

function normalizeMilestones(value = {}) {
  return STAGES.reduce((milestones, stage) => {
    const date = String(value?.[stage.name] || "");
    milestones[stage.name] = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
    return milestones;
  }, {});
}

function normalizeCompletedMilestones(value = {}, milestones = null) {
  return STAGES.reduce((completed, stage) => {
    completed[stage.name] = Boolean(value[stage.name]) && (!milestones || Boolean(milestones?.[stage.name]));
    return completed;
  }, {});
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function inferPriority(project, index = 0) {
  if (getProjectConflictCountSafe(project) > 1) return "high";
  return index === 0 ? "high" : "medium";
}

function getProjectConflictCountSafe(project) {
  if (!project?.milestones) return 0;
  const dates = Object.values(project.milestones).filter(Boolean);
  return dates.length - new Set(dates).size;
}

function persistLocalProjects(updatedAt = new Date().toISOString()) {
  if (!activeAccountId || !accountHydrated) return;
  localUpdatedAt = updatedAt;
  localStorage.setItem(`${STORAGE_KEY}:${activeAccountId}`, JSON.stringify({
    projects,
    updatedAt: localUpdatedAt,
    sync: {
      versions: projectSyncVersions,
      projects: syncedProjects,
      tombstones: projectTombstones,
      dirtyIds: [...dirtyProjectIds],
      snapshotPending
    }
  }));
}

function saveProjects(options = {}) {
  if (!activeAccountId || !accountHydrated) return;
  markDirtyProjects();
  persistLocalProjects();
  createLocalRecoveryPoint(options.reason || "本机自动保存");
  if (options.sync !== false) queueCloudSave();
}

function projectFingerprint(project) {
  return JSON.stringify(cloneProject(project));
}

function markDirtyProjects() {
  const currentById = new Map(projects.map((project) => [project.id, project]));
  currentById.forEach((project, projectId) => {
    const baseProject = syncedProjects[projectId];
    if (!baseProject || projectTombstones[projectId] || projectFingerprint(project) !== projectFingerprint(baseProject)) {
      dirtyProjectIds.add(projectId);
    } else {
      dirtyProjectIds.delete(projectId);
    }
  });

  Object.keys(syncedProjects).forEach((projectId) => {
    if (!currentById.has(projectId) && !projectTombstones[projectId]) {
      projectTombstones[projectId] = {
        project: cloneProject(syncedProjects[projectId]),
        version: Number(projectSyncVersions[projectId] || 0)
      };
      dirtyProjectIds.add(projectId);
    }
  });
}

function createLocalRecoveryPoint(reason, recoveryProjects = projects) {
  if (!activeAccountId) return null;
  try {
    const normalized = recoveryProjects.map(cloneProject);
    const fingerprint = JSON.stringify(normalized);
    const key = `${LOCAL_RECOVERY_KEY}:${activeAccountId}`;
    const stored = JSON.parse(localStorage.getItem(key) || "[]");
    const points = Array.isArray(stored) ? stored : [];
    if (points[0]?.fingerprint === fingerprint) return points[0];
    const point = {
      id: `local-${Date.now()}`,
      createdAt: new Date().toISOString(),
      reason,
      fingerprint,
      projects: normalized
    };
    localStorage.setItem(key, JSON.stringify([point, ...points].slice(0, 20)));
    return point;
  } catch {
    return null;
  }
}

function getLocalRecoveryPoints() {
  if (!activeAccountId) return [];
  try {
    const points = JSON.parse(localStorage.getItem(`${LOCAL_RECOVERY_KEY}:${activeAccountId}`) || "[]");
    return Array.isArray(points) ? points.filter((point) => validateProjects(point.projects)) : [];
  } catch {
    return [];
  }
}

function cloneProject(project) {
  return {
    id: project.id || makeId(project.name),
    name: project.name,
    shortName: normalizeText(project.shortName).slice(0,40),
    color: project.color || PROJECT_COLORS[projects.length % PROJECT_COLORS.length],
    owner: normalizeText(project.owner) || "未分配",
    priority: PRIORITY_OPTIONS[project.priority] ? project.priority : "medium",
    notes: normalizeText(project.notes),
    link: normalizeText(project.link),
    publication: TLPerformance.normalize(project.publication),
    publicationAccount: typeof project.publicationAccount === "string" ? project.publicationAccount.slice(0, 80) : "",
    publicationGift: project.publicationGift === true,
    milestones: normalizeMilestones(project.milestones),
    completedMilestones: normalizeCompletedMilestones(project.completedMilestones, project.milestones)
  };
}

function getAllMilestones() {
  return projects.flatMap((project) => STAGES
    .filter((stage) => Boolean(project.milestones[stage.name]))
    .map((stage) => ({
      project,
      stage: stage.name,
      date: project.milestones[stage.name],
      completed: Boolean(project.completedMilestones?.[stage.name])
    })));
}

function getActiveProjectMilestones() {
  return getAllMilestones().filter((item) => !isProjectComplete(item.project));
}

function getInitialCalendarMode() {
  try {
    const savedMode = localStorage.getItem(CALENDAR_MODE_KEY);
    if (["month", "week", "agenda"].includes(savedMode)) return savedMode;
  } catch {
    // Use the device-appropriate default when preferences are unavailable.
  }
  return window.matchMedia("(max-width: 860px)").matches ? "agenda" : "month";
}

function getInitialCalendarDate() {
  if (!window.matchMedia("(max-width: 860px)").matches) return TODAY_ISO;
  const pending = projects
    .filter((project) => !isProjectComplete(project))
    .flatMap((project) => STAGES
      .filter((stage) => !project.completedMilestones?.[stage.name])
      .map((stage) => project.milestones[stage.name]))
    .filter(Boolean)
    .sort();
  return pending.find((iso) => iso >= TODAY_ISO) || pending[0] || TODAY_ISO;
}

function startOfMonthIso(iso) {
  const date = isoToDate(iso || TODAY_ISO);
  return dateToIso(new Date(date.getFullYear(), date.getMonth(), 1));
}

function getMonthGridDays(anchorIso) {
  const monthStart = isoToDate(startOfMonthIso(anchorIso));
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
  const start = startOfWeek(monthStart);
  const end = endOfWeek(monthEnd);
  const days = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    days.push(dateToIso(date));
  }
  return days;
}

function getRelevantMonthGridDays(anchorIso, grouped) {
  const first = isoToDate(startOfMonthIso(anchorIso));
  const next = dateToIso(new Date(first.getFullYear(), first.getMonth() + 1, 1));
  return [...new Set([...getMonthGridDays(anchorIso), ...getMonthGridDays(next)])].sort();
}

function changeCalendarMonth(offset) {
  const current = isoToDate(calendarMonthAnchor);
  calendarMonthAnchor = dateToIso(new Date(current.getFullYear(), current.getMonth() + offset, 1));
  const monthKey = calendarMonthAnchor.slice(0, 7);
  const firstScheduledDate = getActiveProjectMilestones()
    .filter((item) => item.date.startsWith(monthKey))
    .sort((a, b) => a.date.localeCompare(b.date))[0]?.date;
  selectedCalendarDate = firstScheduledDate || calendarMonthAnchor;
  render();
}

let calendarNavigationAnimation = null;
function animateCalendarNavigation(direction) {
  calendarNavigationAnimation?.cancel();
  if (!elements.calendarGrid?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  calendarNavigationAnimation = elements.calendarGrid.animate(
    [{ opacity: 0.5, transform: `translateX(${Math.sign(direction) * 18}px)` },
      { opacity: 1, transform: "translateX(0)" }],
    { duration: 240, easing: "cubic-bezier(.22,1,.36,1)" }
  );
}

function getDateBounds(items = getAllMilestones()) {
  const dates = items.map((item) => isoToDate(item.date));
  if (!dates.length) {
    const today = isoToDate(TODAY_ISO);
    return { min: today, max: today };
  }
  return {
    min: new Date(Math.min(...dates.map((date) => date.getTime()))),
    max: new Date(Math.max(...dates.map((date) => date.getTime())))
  };
}

function getCalendarDays(items = getActiveProjectMilestones()) {
  const { min, max } = getDateBounds(items);
  const start = startOfWeek(min);
  const end = endOfWeek(max);
  const days = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    days.push(dateToIso(date));
  }
  return { days, start: dateToIso(start), end: dateToIso(end) };
}

function groupMilestonesByDate(items = getAllMilestones()) {
  return items.reduce((map, item) => {
    if (!map.has(item.date)) map.set(item.date, []);
    map.get(item.date).push(item);
    return map;
  }, new Map());
}

function render() {
  if(window.CalendarMotion?.deferRender?.(render))return;
  const motionState=currentView==="calendar" ? window.CalendarMotion?.snapshot?.() : null;
  window.CalendarMotion?.close(false,true);
  ensureValidSelection();
  const allMilestones = getAllMilestones();
  const visibleMilestones = allMilestones.filter((item) => !isProjectComplete(item.project));
  const pendingMilestones = visibleMilestones.filter((item) => !item.completed);
  const activeProjects = projects.filter((project) => !isProjectComplete(project));
  const grouped = groupMilestonesByDate(visibleMilestones);
  const { min, max } = getDateBounds(visibleMilestones);
  const dateRisks = getDateRisks(grouped);
  const sequenceRisks = getSequenceRisks(activeProjects);
  const riskQueue = buildRiskQueue(dateRisks, sequenceRisks);

  elements.projectCount.textContent = String(activeProjects.length);
  elements.milestoneCount.textContent = String(pendingMilestones.length);
  elements.conflictCount.textContent = String(riskQueue.length);
  elements.rangeCount.textContent = visibleMilestones.length ? String(daysBetween(dateToIso(min), dateToIso(max)) + 1) : "0";
  elements.rangeTitle.textContent = !activeAccountId ? "我的排期" : !accountHydrated ? "读取云端中" : visibleMilestones.length ? `${formatDateShort(dateToIso(min))} 至 ${formatDateShort(dateToIso(max))}` : projects.length ? "所有项目已完成" : "暂无项目";

  if (currentView === "projects") renderProjectList();
  renderSideInsights(allMilestones, riskQueue);
  renderFocusRow(visibleMilestones, riskQueue);
  renderLegend();
  if(calendarProjectFilter&&!projects.some(project=>project.id===calendarProjectFilter))calendarProjectFilter=null;
  if (currentView === "calendar") {
    const calendarMilestones = motionState
      ? allMilestones.filter(item => !isProjectComplete(item.project) || item.project.id === motionState.projectId)
      : visibleMilestones;
    renderCalendar(groupMilestonesByDate(calendarProjectFilter
      ? calendarMilestones.filter(item=>item.project.id===calendarProjectFilter) : calendarMilestones));
  }
  if (currentView === "timeline") renderTimeline();
  if (currentView === "conflicts") {
    renderCapacityForecast(pendingMilestones);
    renderConflicts(riskQueue);
  }
  if (currentView === "performance") renderPerformance();
  renderInspector();
  renderSyncPanel();
  activateIcons();
  if(currentView==="calendar")window.CalendarMotion?.restore?.(motionState);
}

function restoreViewPreferences() {
  calendarMode = window.matchMedia("(max-width: 860px)").matches ? "agenda" : "month";
  currentView = "calendar";
  if (!activeAccountId) return;
  try {
    const saved = JSON.parse(localStorage.getItem(`tl-view:${activeAccountId}`) || "null");
    if (!saved) return;
    if (["month","week","agenda"].includes(saved.calendarMode)) calendarMode=saved.calendarMode;
    if (["all","active","done","conflict"].includes(saved.projectFilter)) projectFilter=saved.projectFilter;
    if (["next","priority","progress","conflict","name"].includes(saved.projectSort)) projectSort=saved.projectSort;
  } catch { /* Preferences must not prevent opening an account. */ }
}

function saveViewPreferences() {
  if (!activeAccountId) return;
  try { localStorage.setItem(`tl-view:${activeAccountId}`,JSON.stringify({calendarMode,projectFilter,projectSort})); }
  catch { /* Continue with session preferences when storage is unavailable. */ }
}

function recycledProjects() {
  if (!activeAccountId) return [];
  try {
    const items = JSON.parse(localStorage.getItem(`tl-recycle:${activeAccountId}`) || "[]");
    return Array.isArray(items) ? items.filter(item => item && Number.isFinite(item.deletedAt) && Date.now()-item.deletedAt>=0 && Date.now()-item.deletedAt<30*86400000 && validateProjects([item.project])) : [];
  } catch { return []; }
}

function recycleProject(project) {
  if (!activeAccountId) return false;
  try {
    const entries = recycledProjects().filter(item=>item.project.id!==project.id);
    localStorage.setItem(`tl-recycle:${activeAccountId}`,JSON.stringify([{project:cloneProject(project),deletedAt:Date.now()},...entries].slice(0,100)));
    return true;
  } catch { return false; }
}

function recycleProjectsBatch(sourceProjects) {
  if (!activeAccountId || !sourceProjects.length || sourceProjects.length>100) return false;
  try {
    const ids = new Set(sourceProjects.map(project=>project.id));
    const retained = recycledProjects().filter(item=>!ids.has(item.project.id));
    const deletedAt = Date.now();
    const added = sourceProjects.map(project=>({project:cloneProject(project),deletedAt}));
    localStorage.setItem(`tl-recycle:${activeAccountId}`,JSON.stringify([...added,...retained].slice(0,100)));
    return true;
  } catch { return false; }
}

function restoreRecycledProject(projectId) {
  if (!canEditProjects()) return;
  const entry = recycledProjects().find(item=>item.project.id===projectId);
  if (!entry) { showToast("回收记录已过期或不存在"); return; }
  if (projects.some(item=>item.id===projectId)) { showToast("项目已存在，未覆盖当前内容"); return; }
  projects.push(cloneProject(entry.project));
  saveProjects();render();
  renderRecoveryHistory();
  showToast(`已恢复「${entry.project.name}」`);
}

function openPerformanceRecord(projectId) {
  openProjectDialog(projectId);
  requestAnimationFrame(() => {
    const form = elements.projectForm;
    const field = form.querySelector(".publication-fields");
    const body = form.querySelector(".project-form-body");
    body.scrollTo({ top: body.scrollTop + field.getBoundingClientRect().top - body.getBoundingClientRect().top - 12, behavior: "auto" });
    form.elements.douyinPublished.focus({ preventScroll: true });
  });
}

function pricingProfiles() {
  return TLPerformance.profiles(syncState.user?.user_metadata?.tl_pricing_profiles);
}

function openPricingSettings() {
  if (!canEditProjects()) return;
  const returnFocus = document.activeElement, focusEpoch = accountEpoch;
  const dialog = document.createElement("dialog");
  dialog.className = "project-dialog pricing-dialog";
  dialog.setAttribute("aria-labelledby", "pricingDialogTitle");
  dialog.innerHTML = `<form><div class="dialog-header"><h2 id="pricingDialogTitle">账号报价</h2><button type="button" class="icon-button" aria-label="关闭"><i data-lucide="x"></i></button></div><div class="project-form-body"><div class="pricing-list"></div><button type="button" class="secondary-button pricing-add">添加账号</button><p class="pricing-status" role="status"></p></div><div class="dialog-actions"><button type="submit" class="primary-button">保存报价</button></div></form>`;
  const list = dialog.querySelector(".pricing-list");
  let pricingDirty=false;
  dialog.querySelector("form").addEventListener("input",()=>pricingDirty=true);
  function add(profile) {
    const row = document.createElement("section");
    row.className = "pricing-account";
    row.dataset.id = profile.id;
    row.innerHTML = `<label>账号名称<input name="accountName" required maxlength="100" value="${escapeHtml(profile.name)}"></label><label>识别关键词<input name="keywords" maxlength="500" value="${escapeHtml(profile.keywords)}" placeholder="多个关键词用逗号分隔"></label><div class="pricing-rates">${TLPerformance.platforms.map((key) => `<label>${key === "douyin" ? "抖音" : "小红书"}报价（元）<input name="${key}" type="number" min="0" max="100000000" step="0.01" placeholder="未设置" value="${profile.rates[key] ?? ""}"></label>`).join("")}</div><button type="button" class="secondary-button">删除账号</button>`;
    const formula = document.createElement("div");
    formula.className = "pricing-rates";
    formula.innerHTML = `<label>收益分成比例（%）<input name="revenueShare" type="number" required min="0" max="100" step="0.01" value="${(profile.revenueShare ?? 0.5) * 100}"></label><label>个人提成比例（%）<input name="commissionRate" type="number" required min="0" max="100" step="0.01" value="${(profile.commissionRate ?? 0.1) * 100}"></label>`;
    row.querySelector("button").before(formula);
    const preview = document.createElement("p"); preview.className = "performance-footnote";
    const updatePreview = () => {
      const share=Number(formula.querySelector('[name="revenueShare"]').value), rate=Number(formula.querySelector('[name="commissionRate"]').value);
      const examples=TLPerformance.platforms.map(platform=>{
        const value=row.querySelector(`[name="${platform}"]`).value;
        return value!==""?`${platform==="douyin"?"抖音":"小红书"} ¥${Number(value).toLocaleString("zh-CN")} → 提成 ¥${(Number(value)*share*rate/10000).toLocaleString("zh-CN",{maximumFractionDigits:2})}`:"";
      }).filter(Boolean).join("；");
      preview.textContent = `报价 × ${share}% × ${rate}%。${examples}。实际收益只乘个人提成比例。`;
    };
    row.addEventListener("input", updatePreview); updatePreview(); formula.after(preview);
    row.querySelector("button").onclick = () => {row.remove();pricingDirty=true;};
    list.append(row);
  }
  pricingProfiles().forEach(add);
  dialog.querySelector(".pricing-add").onclick = () => { if (list.children.length < 50) {add({ id: crypto.randomUUID(), name: "", keywords: "", rates: {} });pricingDirty=true;} };
  const closePricing=()=>{
    if(!pricingDirty){dialog.close();return;}
    let notice=dialog.querySelector('.editor-unsaved');
    if(!notice){notice=document.createElement('section');notice.className='editor-unsaved';notice.innerHTML='<p>账号报价尚未保存</p><div><button type="button" class="ghost-button" data-stay>继续编辑</button><button type="button" class="ghost-button" data-discard>放弃修改</button></div>';dialog.querySelector('form').append(notice);notice.querySelector('[data-stay]').onclick=()=>notice.remove();notice.querySelector('[data-discard]').onclick=()=>dialog.close();}
    notice.querySelector('[data-stay]').focus();
  };
  dialog.querySelector(".dialog-header button").onclick = closePricing;
  dialog.addEventListener('cancel',event=>{event.preventDefault();closePricing();});
  dialog.onclose = () => { dialog.remove(); restoreDialogFocus(returnFocus, focusEpoch); };
  const userId = syncState.user.id;
  let confirmedPricing = null;
  dialog.querySelector("form").addEventListener("input", () => {
    confirmedPricing = null;
    dialog.querySelector('[type="submit"]').textContent = "保存报价";
    dialog.querySelector(".pricing-status").textContent = "";
  });
  dialog.querySelector("form").onsubmit = async (event) => {
    event.preventDefault();
    if (syncState.user?.id !== userId) { dialog.close(); return; }
    const button = dialog.querySelector('[type="submit"]');
    const status = dialog.querySelector(".pricing-status");
    const values = [...list.children].map((row) => ({ id: row.dataset.id, name: row.querySelector('[name="accountName"]').value.trim(), keywords: row.querySelector('[name="keywords"]').value.trim(), rates: Object.fromEntries(TLPerformance.platforms.map((key) => [key, row.querySelector(`[name="${key}"]`).value])) }));
    values.forEach((value,index) => {
      value.revenueShare = Number(list.children[index].querySelector('[name="revenueShare"]').value) / 100;
      value.commissionRate = Number(list.children[index].querySelector('[name="commissionRate"]').value) / 100;
    });
    if (values.some((item) => !item.name)) { status.textContent = "请填写账号名称"; return; }
    const normalized = TLPerformance.profiles(values);
    const signature = JSON.stringify({ profiles: normalized, month: performanceMonth, projects });
    if (confirmedPricing !== signature) {
      const today = dateToIso(new Date());
      const previous = TLPerformance.snapshot(projects, performanceMonth, today, pricingProfiles()).formula;
      const next = TLPerformance.snapshot(projects, performanceMonth, today, normalized).formula;
      const money = value => value.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      status.textContent = `${performanceMonth} 结算月，按当前已完成发布记录回算：¥${money(previous)} → ¥${money(next)}，差额 ${next >= previous ? "+" : "−"}¥${money(Math.abs(next - previous))}。已保存的历史结算快照不变。`;
      confirmedPricing = signature;
      button.textContent = "确认并保存报价";
      return;
    }
    button.disabled = true;
    status.textContent = "正在保存";
    try {
      const { data, error } = await syncState.client.auth.updateUser({ data: { tl_pricing_profiles: normalized } });
      if (error) throw error;
      if (syncState.user?.id !== userId) { dialog.close(); return; }
      syncState.user = data.user;
      renderPerformance();
      dialog.close();
    } catch { status.textContent = "保存失败，请检查网络后重试"; }
    finally { button.disabled = false; }
  };
  document.body.append(dialog);
  dialog.showModal();activateIcons();
}

function renderPerformance() {
  const period = TLPerformance.cycle(performanceMonth);
  const earnedPeriod = TLPerformance.naturalMonth(performanceMonth, -3);
  const today = dateToIso(new Date());
  const current = TLPerformance.summarize(projects, period, today, pricingProfiles());
  const earned = TLPerformance.summarize(projects, earnedPeriod, today, pricingProfiles());
  renderActualPerformance();
  document.querySelector("#pricingSettings").onclick = openPricingSettings;
  const money = (amount) => amount.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  const range = (value) => `${value.start.replaceAll("-", ".")} — ${value.last.replaceAll("-", ".")}`;
  document.querySelector("#performanceMonth").value = performanceMonth;
  document.querySelector("#performanceSummary").innerHTML = `
    <p class="performance-range">本期发布 · ${range(period)}${current.missing.length ? ` · ${current.missing.length} 个项目待补平台，尚未计入总数` : ""}</p>
    <div class="performance-metrics">
      <div class="performance-metric"><span>发布总数</span><strong>${current.total}<small> 条</small></strong></div>
      <div class="performance-metric douyin"><span><b class="platform-dot"></b>抖音</span><strong>${current.counts.douyin}<small> 条</small></strong></div>
      <div class="performance-metric xiaohongshu"><span><b class="platform-dot"></b>小红书</span><strong>${current.counts.xiaohongshu}<small> 条</small></strong></div>
    </div>
    <div class="performance-cycle-forecast">
      <div><span>本期已完成发布预计提成</span><strong>¥${money(current.commission)}</strong></div>
      ${current.unpriced.length ? `<p>${current.unpriced.reduce((sum, row) => sum + row.count, 0)} 条待补报价，未计入金额</p>` : ""}
    </div>`;
  const data = performanceDetail === "commission" ? earned : current;
  const detailPeriod = performanceDetail === "commission" ? earnedPeriod : period;
  document.querySelectorAll("[data-performance-detail]").forEach((button) => {
    const active = button.dataset.performanceDetail === performanceDetail;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  const details = document.querySelector("#performanceDetails");
  details.innerHTML = `<p class="performance-range">${range(detailPeriod)} · ${data.total} 条平台发布</p>`;
  if (data.rows.length) {
    const table = document.createElement("div");
    table.className = "performance-table-wrap";
    table.innerHTML = `<table class="performance-table"><thead><tr><th>项目 / 平台</th><th>发布日期</th><th>条数</th><th>预估提成</th><th><span class="visually-hidden">操作</span></th></tr></thead><tbody></tbody></table>`;
    data.rows.forEach((row) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td><strong>${escapeHtml(row.project.name)}</strong><span class="performance-platform ${row.platform}">${row.platform === "douyin" ? "抖音" : "小红书"}</span></td><td>${row.date}</td><td>${row.count}</td><td>${row.priced ? `¥${money(row.estimated)}` : row.gifted ? "赠送 · 不计提成" : escapeHtml(row.pricingIssue || "暂不计提成")}</td><td><button type="button" class="icon-button mini-button" title="编辑发布记录" aria-label="编辑发布记录"><i data-lucide="pencil"></i></button></td>`;
      tr.querySelector("button").addEventListener("click", () => openPerformanceRecord(row.project.id));
      table.querySelector("tbody").append(tr);
    });
    details.append(table);
  } else {
    const empty = document.createElement("p");
    empty.className = "performance-empty";
    empty.textContent = "这个周期暂无可统计的已发布视频";
    details.append(empty);
  }
  if (data.missing.length) {
    const missing = document.createElement("section");
    missing.className = "performance-missing";
    missing.innerHTML = `<h3>待补平台 · ${data.missing.length} 个项目</h3><p>以下项目已完成发布，选择平台后即可计入。</p>`;
    data.missing.forEach((project) => {
      const button = document.createElement("button");
      button.className = "performance-missing-row";
      button.type = "button";
      button.innerHTML = `<span>${escapeHtml(project.name)}</span><i data-lucide="pencil"></i>`;
      button.addEventListener("click", () => openPerformanceRecord(project.id));
      missing.append(button);
    });
    details.append(missing);
  }
  if (data.unpriced.length) {
    const unpriced = document.createElement("section");
    unpriced.className = "performance-missing performance-unpriced";
    unpriced.innerHTML = `<h3>待完善提成配置 · ${data.unpriced.reduce((sum, row) => sum + row.count, 0)} 条</h3><p>发布数量已经计入；完善账号或平台报价后，预计提成会自动补算。</p>`;
    data.unpriced.forEach((row) => {
      const button = document.createElement("button");
      button.className = "performance-missing-row";
      button.type = "button";
      button.innerHTML = `<span><strong>${escapeHtml(row.project.name)}</strong><small>${row.platform === "douyin" ? "抖音" : "小红书"} · ${escapeHtml(row.pricingIssue)}</small></span><i data-lucide="pencil"></i>`;
      button.addEventListener("click", () => openPerformanceRecord(row.project.id));
      unpriced.append(button);
    });
    details.append(unpriced);
  }
}

function renderActualPerformance() {
  let panel = document.querySelector("#actualPerformance");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "actualPerformance";
    document.querySelector("#performanceSummary").before(panel);
  }
  TLActualUI.mount(panel, {
    userId: syncState.user?.id, client: syncState.client, epoch: accountEpoch,
    ready: accountHydrated && !syncState.loadingRemote,
    month: performanceMonth, projects, profiles: pricingProfiles(), today: dateToIso(new Date()),
    signal: accountAbort.signal, isCurrent: (id, epoch) => syncState.user?.id === id && accountEpoch === epoch,
    onChange: (month) => { if (month) performanceMonth = month; renderPerformance(); }
  });
}

function selectedBulkProjects() {
  return projects.filter(project=>bulkSelectedProjectIds.has(project.id));
}

function setBulkProjectMode(active) {
  bulkProjectMode = Boolean(active);
  if (!bulkProjectMode) bulkSelectedProjectIds.clear();
  renderProjectList();
  activateIcons();
}

function toggleBulkProjectSelection(projectId) {
  if (!bulkProjectMode) return;
  if (bulkSelectedProjectIds.has(projectId)) bulkSelectedProjectIds.delete(projectId);
  else bulkSelectedProjectIds.add(projectId);
  renderProjectList();
  activateIcons();
}

function renderProjectList() {
  elements.projectList.innerHTML = "";
  const visibleProjects = getVisibleProjects();
  renderProjectControls(visibleProjects);
  if (!visibleProjects.length) {
    const empty = document.createElement("div");
    empty.className = "empty-block compact";
    const emptyMessages = {
      active: "当前没有进行中的项目",
      done: "还没有已完成项目",
      conflict: "当前没有撞期项目"
    };
    empty.textContent = projectSearchTerm.trim() ? "没有匹配的项目" : emptyMessages[projectFilter] || "暂无项目";
    const action=document.createElement("button");
    action.type="button";action.className="secondary-button";
    if(projects.length) {
      action.textContent="显示全部项目";
      action.onclick=()=>{projectSearchTerm="";projectFilter="all";renderProjectList();activateIcons();elements.projectSearch?.focus();};
    } else {
      action.textContent="新增项目";action.onclick=()=>openProjectDialog();
    }
    empty.append(action);
    elements.projectList.append(empty);
    return;
  }

  visibleProjects.forEach((project) => {
    const dates = getProjectDates(project);
    const stageCount = getProjectStageCount(project);
    const completedCount = getProjectCompletedCount(project);
    const progress = stageCount ? Math.round((completedCount / stageCount) * 100) : 0;
    const isSelectedProject = selected && selected.projectId === project.id;
    const conflictCount = getProjectConflictCount(project);
    const next = getNextPendingMilestone(project);
    const card = document.createElement("article");
    card.className = "project-card";
    card.style.setProperty("--project-color", project.color);
    if (isSelectedProject) card.classList.add("selected");
    if (isProjectComplete(project)) card.classList.add("completed");
    if (bulkProjectMode) card.classList.add("bulk-selecting");
    if (bulkSelectedProjectIds.has(project.id)) card.classList.add("bulk-selected");
    card.addEventListener("click", () => {
      if (bulkProjectMode) { toggleBulkProjectSelection(project.id); return; }
      selected = { projectId: project.id, stage: next?.stage || getFirstScheduledStage(project)?.name };
      render();
    });

    const head = document.createElement("div");
    head.className = "project-card-head";

    const doneButton = document.createElement("button");
    doneButton.type = "button";
    doneButton.className = bulkProjectMode ? "project-bulk-toggle" : "project-done-toggle";
    doneButton.title = bulkProjectMode
      ? bulkSelectedProjectIds.has(project.id) ? "取消选择" : "选择项目"
      : isProjectComplete(project) ? "标记为未完成" : "标记项目完成";
    doneButton.setAttribute("aria-label", doneButton.title);
    doneButton.setAttribute("aria-pressed", String(bulkProjectMode ? bulkSelectedProjectIds.has(project.id) : isProjectComplete(project)));
    doneButton.innerHTML = '<i data-lucide="check"></i>';
    doneButton.addEventListener("click", (event) => {
      event.stopPropagation();
      if (bulkProjectMode) toggleBulkProjectSelection(project.id);
      else toggleProjectCompleted(project.id);
    });

    const titleWrap = document.createElement("div");
    titleWrap.className = "project-title-wrap";
    const title = document.createElement("h3");
    title.textContent = project.name;

    const meta = document.createElement("p");
    meta.className = "project-meta";
    meta.textContent = `${formatDateShort(dates[0])} 至 ${formatDateShort(dates[dates.length - 1])} · ${completedCount}/${stageCount} 已完成 · ${progress}%`;
    titleWrap.append(title, meta);

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "icon-button project-edit-button";
    editButton.title = "编辑项目";
    editButton.setAttribute("aria-label", `编辑 ${project.name}`);
    editButton.innerHTML = '<i data-lucide="pencil"></i>';
    editButton.addEventListener("click", (event) => {
      event.stopPropagation();
      openProjectDialog(project.id);
    });

    head.append(doneButton, titleWrap, editButton);
    card.append(head);

    if (!isProjectComplete(project)) {
      const tags = document.createElement("div");
      tags.className = "project-tags";
      tags.innerHTML = `<span>${describeRelativeDate(next?.date || getProjectDeadline(project))}</span>`;
      card.append(tags);
    }

    const progressTrack = document.createElement("div");
    progressTrack.className = "project-progress";
    progressTrack.setAttribute("aria-label", `完成进度 ${progress}%`);
    const progressBar = document.createElement("span");
    progressBar.style.width = `${progress}%`;
    progressTrack.append(progressBar);
    card.append(progressTrack);

    const signals = document.createElement("div");
    signals.className = "project-signals";
    const nextButton = document.createElement("button");
    nextButton.type = "button";
    nextButton.className = "project-next-step";
    nextButton.innerHTML = next
      ? `<span>下一步</span><strong>${next.stage}</strong><small>${formatDateWithWeekday(next.date)}</small>`
      : "<span>状态</span><strong>全部完成</strong><small>无需处理</small>";
    nextButton.addEventListener("click", (event) => {
      event.stopPropagation();
      if (next) selectMilestone(project.id, next.stage);
    });
    signals.append(nextButton);

    if (conflictCount) {
      const conflictBadge = document.createElement("button");
      conflictBadge.type = "button";
      conflictBadge.className = "project-signal-pill warning";
      conflictBadge.textContent = `撞期 ${conflictCount}`;
      conflictBadge.addEventListener("click", (event) => {
        event.stopPropagation();
        selected = { projectId: project.id, stage: getFirstConflictedStage(project) || "大纲" };
        switchView("conflicts");
        render();
      });
      signals.append(conflictBadge);
    }

    card.append(signals);

    if (!isSelectedProject) {
      elements.projectList.append(card);
      return;
    }

    const stageList = document.createElement("div");
    stageList.className = "project-stage-list";

    getScheduledStages(project).forEach((stage) => {
      const row = document.createElement("div");
      row.className = "project-stage-row";
      if (project.completedMilestones?.[stage.name]) row.classList.add("completed");

      const statusButton = document.createElement("button");
      statusButton.type = "button";
      statusButton.className = "stage-complete-toggle";
      statusButton.title = project.completedMilestones?.[stage.name] ? "标记为未完成" : "标记为完成";
      statusButton.setAttribute("aria-label", `${project.name} ${stage.name} ${statusButton.title}`);
      statusButton.setAttribute("aria-pressed", String(Boolean(project.completedMilestones?.[stage.name])));
      statusButton.innerHTML = '<i data-lucide="check"></i>';
      statusButton.addEventListener("click", (event) => {
        event.stopPropagation();
        toggleMilestoneCompleted(project.id, stage.name);
      });

      const button = document.createElement("button");
      button.type = "button";
      button.className = "project-stage-main";
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        selectMilestone(project.id, stage.name);
      });

      const label = document.createElement("span");
      label.textContent = stage.name;
      const date = document.createElement("strong");
      date.textContent = formatDateWithWeekday(project.milestones[stage.name]);
      button.append(label, date);

      row.append(statusButton, button);
      stageList.append(row);
    });

    card.append(stageList);
    elements.projectList.append(card);
  });
}

function renderProjectControls(visibleProjects = getVisibleProjects()) {
  if (elements.projectSearch && elements.projectSearch.value !== projectSearchTerm) {
    elements.projectSearch.value = projectSearchTerm;
  }

  const counts = {
    all: projects.length,
    active: projects.filter((project) => !isProjectComplete(project)).length,
    done: projects.filter(isProjectComplete).length,
    conflict: projects.filter((project) => getProjectConflictCount(project) > 0).length
  };
  const labels = { all: "全部", active: "进行中", done: "已完成", conflict: "撞期" };

  elements.projectFilterButtons.forEach((button) => {
    const key = button.dataset.projectFilter;
    const active = button.dataset.projectFilter === projectFilter;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    button.textContent = `${labels[key] || key} ${counts[key] ?? 0}`;
  });

  if (elements.projectSort && elements.projectSort.value !== projectSort) {
    elements.projectSort.value = projectSort;
  }

  bulkSelectedProjectIds.forEach(projectId=>{
    if (!projects.some(project=>project.id===projectId)) bulkSelectedProjectIds.delete(projectId);
  });
  const selectedProjects = selectedBulkProjects();
  const allVisibleSelected = visibleProjects.length > 0 && visibleProjects.every(project=>bulkSelectedProjectIds.has(project.id));
  elements.bulkProjectToggle?.classList.toggle("active",bulkProjectMode);
  elements.bulkProjectToggle?.setAttribute("aria-pressed",String(bulkProjectMode));
  if (elements.bulkProjectToggle) elements.bulkProjectToggle.querySelector("span").textContent = bulkProjectMode ? "完成" : "批量";
  elements.projectBulkBar?.classList.toggle("hidden",!bulkProjectMode);
  if (elements.projectBulkCount) elements.projectBulkCount.textContent=`已选择 ${selectedProjects.length} 项`;
  if (elements.bulkSelectVisible) elements.bulkSelectVisible.textContent=allVisibleSelected ? "取消当前全选" : "全选当前结果";
  [elements.bulkCompleteProjects,elements.bulkExportProjects,elements.bulkDeleteProjects].forEach(button=>{if(button)button.disabled=!selectedProjects.length;});
  if (elements.bulkCompleteProjects) {
    const allComplete=selectedProjects.length>0&&selectedProjects.every(isProjectComplete);
    elements.bulkCompleteProjects.querySelector("span").textContent=allComplete?"恢复进行中":"标记完成";
  }
}

function getVisibleProjects() {
  const queries = projectSearchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const profiles=pricingProfiles();
  return projects.filter((project) => {
    const milestoneText = STAGES
      .map((stage) => `${stage.name} ${project.milestones[stage.name]}`)
      .join(" ");
    const account=profiles.find(profile=>profile.id===TLPerformance.account(project,profiles));
    const publication=TLPerformance.normalize(project.publication);
    const platformText=[publication.douyin.count?"抖音 douyin":"",publication.xiaohongshu.count?"小红书 xiaohongshu":""].join(" ");
    const haystack = `${project.name} ${project.shortName || ""} ${getClientName(project.name)} ${project.owner || ""} ${project.notes || ""} ${account?.name || ""} ${platformText} ${project.publicationGift?"赠送":""} ${getPriorityMeta(project.priority).label} ${milestoneText}`.toLowerCase();
    if (queries.some(query=>!haystack.includes(query))) return false;
    if (projectFilter === "active") return !isProjectComplete(project);
    if (projectFilter === "done") return isProjectComplete(project);
    if (projectFilter === "conflict") return getProjectConflictCount(project) > 0;
    return true;
  }).sort(compareProjectsForView);
}

function compareProjectsForView(a, b) {
  if (projectSort === "priority") {
    return getPriorityMeta(b.priority).weight - getPriorityMeta(a.priority).weight || compareProjectNextDate(a, b);
  }
  if (projectSort === "progress") {
    return getProjectCompletedCount(b) - getProjectCompletedCount(a) || compareProjectNextDate(a, b);
  }
  if (projectSort === "conflict") {
    return getProjectConflictCount(b) - getProjectConflictCount(a) || compareProjectNextDate(a, b);
  }
  if (projectSort === "name") {
    return getClientName(a.name).localeCompare(getClientName(b.name), "zh-Hans-CN");
  }
  return compareProjectNextDate(a, b);
}

function compareProjectNextDate(a, b) {
  return (getNextPendingMilestone(a)?.date || getProjectDeadline(a) || "9999-12-31")
    .localeCompare(getNextPendingMilestone(b)?.date || getProjectDeadline(b) || "9999-12-31");
}

function nextDistinctProjectMilestones(items, limit = 4) {
  const seen = new Set();
  return items.filter(item=>!item.completed)
    .sort((a,b)=>a.date.localeCompare(b.date)||compareMilestones(a,b))
    .filter(item=>!seen.has(item.project.id)&&seen.add(item.project.id)).slice(0,limit);
}

function pendingFocusSummary(pending, today = TODAY_ISO) {
  const overdue=pending.filter(item=>item.date<today);
  const todayItems=pending.filter(item=>item.date===today);
  const first=overdue[0] || todayItems[0] || null;
  const title=overdue.length && todayItems.length ? `逾期 ${overdue.length} 个 · 今日 ${todayItems.length} 个`
    : overdue.length ? `逾期 ${overdue.length} 个节点`
    : todayItems.length ? `今日 ${todayItems.length} 个节点`
    : "今日待办已清空";
  return {overdue,todayItems,first,title};
}

function renderSideInsights(allMilestones, riskQueue) {
  if (!elements.sideInsights) return;
  elements.sideInsights.innerHTML = "";

  const nextItems = nextDistinctProjectMilestones(allMilestones);

  const nextSection = createSideSection("接下来", "最近要处理的节点");
  if (nextItems.length) {
    nextItems.forEach((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "side-event-row";
      if (getOverdueDays(item.date)) button.classList.add("overdue");
      button.style.setProperty("--project-color", item.project.color);
      button.innerHTML = `<span class="side-project-rail"></span><span class="side-event-copy"><strong>${escapeHtml(getClientName(item.project.name))}</strong><em>${item.stage} · ${formatDateWithWeekday(item.date)} · ${describeRelativeDate(item.date)}</em></span>`;
      button.addEventListener("click", () => openMilestoneInCalendar(item.project.id, item.stage));
      nextSection.append(button);
    });
  } else {
    nextSection.append(createSideEmpty(!projects.length ? "暂无项目" : !allMilestones.length ? "暂无已安排节点" : "所有节点都完成了"));
  }
  elements.sideInsights.append(nextSection);

  const conflictSection = createSideSection("风险", "已按处理优先级排序");
  riskQueue.slice(0, 3).forEach((risk)=>{
    const button=document.createElement("button");
    button.type="button";button.className=`side-conflict-row risk-${risk.meta.level}`;
    const title=risk.kind==="date" ? formatDateWithWeekday(risk.date) : getClientName(risk.project.name);
    button.innerHTML=`<strong><em>${escapeHtml(risk.meta.levelLabel)}</em>${escapeHtml(title)} · ${escapeHtml(risk.meta.label)}</strong><span>${escapeHtml(risk.meta.recommendation)}</span>`;
    button.addEventListener("click",()=>{
      if(risk.kind==="date")selectedCalendarDate=risk.date;
      switchView("conflicts");
      render();
    });
    conflictSection.append(button);
  });
  if (!riskQueue.length) conflictSection.append(createSideEmpty("暂无排期风险"));
  elements.sideInsights.append(conflictSection);

  const progressSection = createSideSection("项目进度", "仅显示进行中");
  const activeProjects = projects.filter((project) => !isProjectComplete(project)).sort(compareProjectNextDate);
  activeProjects.forEach((project) => {
    const stageCount = getProjectStageCount(project);
    const completedCount = getProjectCompletedCount(project);
    const progress = stageCount ? Math.round((completedCount / stageCount) * 100) : 0;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "side-progress-row";
    row.style.setProperty("--project-color", project.color);
    row.innerHTML = `<span><strong>${escapeHtml(getClientName(project.name))}</strong><em>${progress}% · ${completedCount}/${stageCount}</em></span><b><i></i></b>`;
    row.querySelector("b i").style.width = `${progress}%`;
    row.addEventListener("click", () => {
      selected = { projectId: project.id, stage: getNextPendingMilestone(project)?.stage || getFirstScheduledStage(project)?.name };
      switchView("projects");
      render();
    });
    progressSection.append(row);
  });
  if (!activeProjects.length) progressSection.append(createSideEmpty(projects.length ? "所有项目都完成了" : "暂无项目"));
  elements.sideInsights.append(progressSection);

}

function createSideSection(title, subtitle) {
  const section = document.createElement("section");
  section.className = "side-section";
  const head = document.createElement("div");
  head.className = "side-section-head";
  head.innerHTML = `<strong>${title}</strong><span>${subtitle}</span>`;
  section.append(head);
  return section;
}

function createSideEmpty(text) {
  const empty = document.createElement("p");
  empty.className = "side-empty";
  empty.textContent = text;
  return empty;
}

function getNextPendingMilestone(project) {
  return STAGES
    .map((stage) => ({
      stage: stage.name,
      date: project.milestones[stage.name],
      completed: Boolean(project.completedMilestones?.[stage.name])
    }))
    .filter((item) => item.date && !item.completed)
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}

function getScheduledStages(project) {
  return STAGES.filter((stage) => Boolean(project.milestones?.[stage.name]));
}

function getFirstScheduledStage(project) {
  return getScheduledStages(project)[0] || null;
}

function getProjectStageCount(project) {
  return getScheduledStages(project).length;
}

function getProjectDates(project) {
  return getScheduledStages(project)
    .map((stage) => project.milestones[stage.name])
    .sort();
}

function getPriorityMeta(priority) {
  return PRIORITY_OPTIONS[priority] || PRIORITY_OPTIONS.medium;
}

function getProjectDeadline(project) {
  return getProjectDates(project).at(-1) || "";
}

function getProjectStart(project) {
  return getProjectDates(project)[0] || "";
}

function getOverdueDays(iso) {
  if (!iso || iso >= TODAY_ISO) return 0;
  return Math.max(0, daysBetween(iso, TODAY_ISO));
}

function describeRelativeDate(iso) {
  if (!iso) return "";
  const diff = daysBetween(TODAY_ISO, iso);
  if (diff < 0) return `逾期 ${Math.abs(diff)} 天`;
  if (diff === 0) return "今天";
  if (diff === 1) return "明天";
  return `${diff} 天后`;
}

function getActiveDateCounts() {
  return getAllMilestones()
    .filter((item) => !item.completed)
    .reduce((map, item) => {
      map.set(item.date, (map.get(item.date) || 0) + 1);
      return map;
    }, new Map());
}

function getProjectConflictCount(project) {
  const dateCounts = getActiveDateCounts();
  return STAGES.filter((stage) => {
    const date = project.milestones[stage.name];
    return date && !project.completedMilestones?.[stage.name] && (dateCounts.get(date) || 0) > 1;
  }).length;
}

function getFirstConflictedStage(project) {
  const dateCounts = getActiveDateCounts();
  const match = STAGES.find((stage) => {
    const date = project.milestones[stage.name];
    return date && !project.completedMilestones?.[stage.name] && (dateCounts.get(date) || 0) > 1;
  });
  return match?.name || null;
}

function getProjectCompletedCount(project) {
  return getScheduledStages(project).filter((stage) => project.completedMilestones?.[stage.name]).length;
}

function isProjectComplete(project) {
  const stageCount = getProjectStageCount(project);
  return stageCount > 0 && getProjectCompletedCount(project) === stageCount;
}

function publicationCompletionMessage(project) {
  const date = project.milestones?.["发布"];
  if (!date) return `${getClientName(project.name)} 已完成，已移入“已完成”`;
  const month = TLPerformance.cycleMonth(date);
  const publication = TLPerformance.normalize(project.publication);
  const hasPlatform = TLPerformance.platforms.some((platform) => publication[platform].count > 0);
  const monthLabel = `${month.slice(0, 4)}年${Number(month.slice(5))}月`;
  return hasPlatform
    ? `${getClientName(project.name)} · 已计入 ${monthLabel}发布绩效`
    : `${getClientName(project.name)} · 发布已完成，选择平台后计入 ${monthLabel}绩效`;
}

function toggleProjectCompleted(projectId) {
  if (!canEditProjects()) return;
  const project = projects.find((item) => item.id === projectId);
  if (!project) return;
  const nextDone = !isProjectComplete(project);
  project.completedMilestones = normalizeCompletedMilestones(project.completedMilestones, project.milestones);
  getScheduledStages(project).forEach((stage) => {
    project.completedMilestones[stage.name] = nextDone;
  });
  if (nextDone && selected?.projectId === projectId) {
    selected = null;
  } else if (!nextDone) {
    if (projectFilter === "done") projectFilter = "active";
    const firstStage = getFirstScheduledStage(project);
    selected = firstStage ? { projectId, stage: firstStage.name } : null;
    selectedCalendarDate = firstStage ? project.milestones[firstStage.name] : selectedCalendarDate;
  }
  saveProjects();
  render();
  showToast(nextDone && project.completedMilestones?.["发布"]
    ? publicationCompletionMessage(project)
    : nextDone ? `${getClientName(project.name)} 已完成，已移入“已完成”` : `${getClientName(project.name)} 已恢复到“进行中”`);
}

function toggleMilestoneCompleted(projectId, stageName, { keepCalendarDate = false } = {}) {
  if (!canEditProjects()) return;
  const project = projects.find((item) => item.id === projectId);
  if (!project || !project.milestones[stageName]) return;
  project.completedMilestones = normalizeCompletedMilestones(project.completedMilestones, project.milestones);
  project.completedMilestones[stageName] = !project.completedMilestones[stageName];
  const projectNowComplete = isProjectComplete(project);
  if (project.completedMilestones[stageName]) {
    const next = getNextPendingMilestone(project);
    if (selected?.projectId === projectId && selected.stage === stageName) {
      selected = next ? { projectId, stage: next.stage } : null;
      if (next && !keepCalendarDate) selectedCalendarDate = next.date;
    }
  } else {
    if (projectFilter === "done") projectFilter = "active";
    selected = { projectId, stage: stageName };
    selectedCalendarDate = project.milestones[stageName];
  }
  saveProjects();
  render();
  showToast(project.completedMilestones[stageName] && stageName === "发布"
    ? publicationCompletionMessage(project)
    : projectNowComplete
    ? `${getClientName(project.name)} 已完成，已移入“已完成”`
    : `${getClientName(project.name)} · ${stageName} ${project.completedMilestones[stageName] ? "已完成" : "已恢复"}`);
}

function renderFocusRow(activeMilestones, riskQueue) {
  elements.focusRow.innerHTML = "";
  const pending = activeMilestones
    .filter((item) => !item.completed)
    .sort((a, b) => a.date.localeCompare(b.date) || compareMilestones(a, b));
  const doneCount = activeMilestones.length - pending.length;
  const focus = pendingFocusSummary(pending);
  const nextItem = pending.find((item) => item.date > TODAY_ISO) || pending[0];
  const highestRisk = riskQueue[0];
  const nextRisk = highestRisk ? {
    title: highestRisk.kind === "date" ? formatDateWithWeekday(highestRisk.date) : getClientName(highestRisk.project.name),
    meta: `${highestRisk.meta.levelLabel} · ${highestRisk.meta.label} · ${highestRisk.meta.recommendation}`,
    onClick: () => switchView("conflicts")
  } : null;
  const progress = activeMilestones.length ? Math.round((doneCount / activeMilestones.length) * 100) : 100;

  elements.focusRow.append(
    createFocusCard({
      icon: "sun-medium",
      label: "当前焦点",
      title: !projects.length ? "暂无项目" : focus.title,
      meta: !projects.length ? "添加第一个项目" : focus.first ? `${describeMilestone(focus.first)} · ${describeRelativeDate(focus.first.date)}` : nextItem ? `下一节点 ${formatDateWithWeekday(nextItem.date)}` : "所有节点已完成",
      tone: focus.overdue.length ? "warning" : "calm",
      onClick: focus.first ? () => openMilestoneInCalendar(focus.first.project.id, focus.first.stage) : () => switchView("timeline")
    }),
    createFocusCard({
      icon: "arrow-right-circle",
      label: "下一步",
      title: nextItem ? `${nextItem.stage} · ${getClientName(nextItem.project.name)}` : projects.length ? "暂无待办" : "暂无项目",
      meta: nextItem ? formatDateWithWeekday(nextItem.date) : "没有待办节点",
      tone: "accent",
      onClick: nextItem ? () => openMilestoneInCalendar(nextItem.project.id, nextItem.stage) : () => switchView("calendar")
    }),
    createFocusCard({
      icon: "triangle-alert",
      label: "风险",
      title: nextRisk?.title || "暂无风险",
      meta: nextRisk?.meta || "当前排期很干净",
      tone: nextRisk ? "danger" : "calm",
      onClick: nextRisk?.onClick || (() => switchView("calendar"))
    }),
    createFocusCard({
      icon: "gauge",
      label: "当前完成率",
      title: activeMilestones.length ? `${progress}%` : "—",
      meta: activeMilestones.length ? `${doneCount}/${activeMilestones.length} 个进行中项目节点已完成` : "暂无进行中的项目",
      tone: "progress",
      onClick: () => switchView("timeline")
    })
  );
}

function createFocusCard({ icon, label, title, meta, tone, onClick }) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = `focus-card ${tone || ""}`;
  card.addEventListener("click", onClick);

  const iconWrap = document.createElement("span");
  iconWrap.className = "focus-icon";
  iconWrap.innerHTML = `<i data-lucide="${icon}"></i>`;

  const copy = document.createElement("span");
  copy.className = "focus-copy";
  const labelNode = document.createElement("span");
  labelNode.className = "focus-label";
  labelNode.textContent = label;
  const titleNode = document.createElement("strong");
  titleNode.textContent = title;
  const metaNode = document.createElement("small");
  metaNode.textContent = meta;
  copy.append(labelNode, titleNode, metaNode);

  card.append(iconWrap, copy);
  return card;
}

function describeMilestone(item) {
  return `${formatDateWithWeekday(item.date)} · ${item.stage} · ${getClientName(item.project.name)}`;
}

function renderLegend() {
  elements.projectLegend.innerHTML = "";
  projects.filter((project) => !isProjectComplete(project)).forEach((project) => {
    const item = document.createElement("button");
    item.className = "legend-item";
    item.type="button";
    item.setAttribute("aria-pressed",String(calendarProjectFilter===project.id));
    item.title=calendarProjectFilter===project.id?"显示全部项目":`只看${getClientName(project.name)}`;
    item.onclick=()=>{calendarProjectFilter=calendarProjectFilter===project.id?null:project.id;render();};
    item.style.setProperty("--project-color", project.color);

    const dot = document.createElement("span");
    dot.className = "color-dot";

    const label = document.createElement("span");
    label.textContent = project.shortName || getClientName(project.name);

    item.append(dot, label);
    elements.projectLegend.append(item);
  });
  if(calendarProjectFilter) {
    const clear=document.createElement("button");clear.type="button";clear.className="legend-clear";clear.textContent="显示全部";
    clear.onclick=()=>{calendarProjectFilter=null;render();};elements.projectLegend.append(clear);
  }
}

function renderCalendar(grouped) {
  const { days: scheduleDays } = getCalendarDays();
  if (calendarMode === "agenda" && !scheduleDays.includes(selectedCalendarDate)) {
    selectedCalendarDate = scheduleDays.find((iso) => grouped.has(iso)) || scheduleDays[0] || TODAY_ISO;
  }
  elements.calendarGrid.innerHTML = "";
  elements.calendarGrid.classList.toggle("agenda-grid", calendarMode === "agenda");
  elements.calendarGrid.classList.toggle("week-grid", calendarMode === "week");
  elements.views.calendar.dataset.calendarMode = calendarMode;
  elements.views.calendar.classList.toggle("calendar-mode-agenda", calendarMode === "agenda");
  renderCalendarModeControls();

  if (calendarMode === "agenda") {
    renderAgendaCalendar(scheduleDays, grouped);
    renderCalendarDayDetails(selectedCalendarDate, grouped.get(selectedCalendarDate) || []);
    return;
  }

  const visibleDays = calendarMode === "week"
    ? getWeekDays(selectedCalendarDate)
    : getRelevantMonthGridDays(calendarMonthAnchor, grouped);
  const monthIsEmpty = calendarMode === "month" && !visibleDays.length;
  elements.views.calendar.classList.toggle("calendar-month-empty", monthIsEmpty);

  if (monthIsEmpty) {
    const empty = document.createElement("div");
    empty.className = "calendar-month-empty-card";
    empty.innerHTML = '<i data-lucide="calendar-off"></i><strong>本月没有进行中的项目</strong>';
    const add=document.createElement("button");add.type="button";add.className="text-button";add.textContent=calendarProjectFilter?"显示全部项目":"新增项目";
    add.onclick=()=>{if(calendarProjectFilter){calendarProjectFilter=null;render();}else openProjectDialog();};empty.append(add);
    elements.calendarGrid.append(empty);
    return;
  }

  const appendWeekdays = () => ["周一", "周二", "周三", "周四", "周五", "周六", "周日"].forEach((weekday) => {
    const cell = document.createElement("div");
    cell.className = "weekday-cell";
    cell.textContent = weekday;
    elements.calendarGrid.append(cell);
  });

  const firstMonth = isoToDate(calendarMonthAnchor);
  const monthAnchors = [0, 1].map(offset => dateToIso(new Date(firstMonth.getFullYear(), firstMonth.getMonth() + offset, 1)));
  const calendarEntries = calendarMode === "month"
    ? monthAnchors.flatMap(month => getMonthGridDays(month).map((iso, index) => ({ iso, month, first: index === 0 })))
    : visibleDays.map(iso => ({ iso }));
  if (calendarMode === "week") appendWeekdays();
  calendarEntries.forEach(({ iso, month: ownerMonth, first }) => {
    if (first) {
        const heading = document.createElement("h3");
        heading.className = "calendar-month-heading";
        const month = isoToDate(ownerMonth);
        heading.textContent = `${month.getFullYear()}年${month.getMonth() + 1}月`;
        elements.calendarGrid.append(heading);
        appendWeekdays();
    }
    if (ownerMonth && !iso.startsWith(ownerMonth.slice(0, 7))) {
      const placeholder = document.createElement("div");
      placeholder.className = "day-cell outside-month calendar-month-placeholder";
      placeholder.setAttribute("aria-hidden", "true");
      placeholder.textContent = String(isoToDate(iso).getDate());
      elements.calendarGrid.append(placeholder);
      return;
    }
    const items = (grouped.get(iso) || []).sort(compareMilestones);
    const activeCount = items.filter((item) => !item.completed).length;
    const cell = document.createElement("section");
    cell.className = "day-cell";
    cell.dataset.date = iso;
    const calendarStart = isoToDate(calendarMonthAnchor);
    const calendarEnd = dateToIso(new Date(calendarStart.getFullYear(), calendarStart.getMonth() + 2, 1));
    if (iso < calendarMonthAnchor || iso >= calendarEnd) cell.classList.add("outside-month");
    if (isWeekend(iso)) cell.classList.add("weekend");
    if (iso === TODAY_ISO) cell.classList.add("today");
    if (iso === selectedCalendarDate) cell.classList.add("selected-day");
    if (activeCount === 2) cell.classList.add("medium-density");
    if (activeCount >= 3) cell.classList.add("high-density");
    addDropTarget(cell);
    cell.addEventListener("click", (event) => {
      if (event.target.closest(".milestone-chip, button")) return;
      selectedCalendarDate = iso;
      elements.calendarGrid.querySelectorAll('.selected-day').forEach(node=>node.classList.remove('selected-day'));
      cell.classList.add('selected-day');
      renderCalendarDayDetails(iso, grouped.get(iso) || []);
    });

    const head = document.createElement("div");
    head.className = "day-head";

    const dateLabel = document.createElement("button");
    dateLabel.type="button";dateLabel.className="day-date-button";
    dateLabel.setAttribute("aria-label",`${formatDateWithWeekday(iso)}，${activeCount} 个待完成节点`);
    if(iso===TODAY_ISO)dateLabel.setAttribute("aria-current","date");
    dateLabel.onclick=()=>{
      selectedCalendarDate=iso;
      elements.calendarGrid.querySelectorAll('.selected-day').forEach(node=>node.classList.remove('selected-day'));
      cell.classList.add('selected-day');renderCalendarDayDetails(iso,grouped.get(iso)||[]);
    };
    const number = document.createElement("span");
    number.className = "date-number";
    number.textContent = String(isoToDate(iso).getDate());
    const month = document.createElement("span");
    month.className = "date-month";
    month.textContent = ` ${isoToDate(iso).getMonth() + 1}月`;
    dateLabel.append(number, month);

    const load = document.createElement("span");
    load.className = "load-pill";
    if (activeCount > 1) load.classList.add("busy");
    if (!activeCount && items.length) load.classList.add("done");
    load.textContent = activeCount ? String(activeCount) : items.length ? "✓" : "0";
    load.title=activeCount?`${activeCount} 个待完成节点`:`${items.length} 个节点全部完成`;
    load.setAttribute("aria-label",load.title);

    head.append(dateLabel);
    if (activeCount || items.length) head.append(load);
    cell.append(head);

    const stack = document.createElement("div");
    stack.className = "chip-stack";
    const compactMonth = calendarMode === "month" && isMobileLayout();
    const visibleItems = compactMonth ? items.slice(0, 2) : items;
    visibleItems.forEach((item) => stack.append(createMilestoneChip(item.project, item.stage, iso, true)));
    if (compactMonth && items.length > visibleItems.length) {
      const more = document.createElement("span");
      more.className = "calendar-more-count";
      more.textContent = `+${items.length - visibleItems.length}`;
      more.setAttribute("aria-label", `还有 ${items.length - visibleItems.length} 个节点，点击日期查看`);
      stack.append(more);
    }
    if (items.length >= 1) {
      const pile = document.createElement("div");
      window.CalendarMotion.mount(items, pile, {
        label: item => item.project.shortName || getClientName(item.project.name),
        edit: item => openProjectDialog(item.project.id),
        toggle: item => toggleMilestoneCompleted(item.project.id, item.stage, { keepCalendarDate: true }),
        collapsed: () => { if (items.some(item=>isProjectComplete(item.project))) render(); },
        move: (item, date, options) => moveMilestone(item.project.id, item.stage, date, options),
        following: item => getShiftableFollowingStages(item.project, item.stage).length,
        icons: activateIcons
      });
      cell.append(pile);
    } else cell.append(stack);

    elements.calendarGrid.append(cell);
  });

  renderCalendarDayDetails(selectedCalendarDate, grouped.get(selectedCalendarDate) || []);
}

function renderCalendarModeControls() {
  elements.calendarModeButtons.forEach((button) => {
    const active = button.dataset.calendarMode === calendarMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  if (elements.calendarPeriodNav) {
    elements.calendarPeriodNav.classList.toggle("hidden", calendarMode !== "month");
  }
  if (elements.calendarPeriodLabel) {
    const month = isoToDate(calendarMonthAnchor);
    const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    elements.calendarPeriodLabel.textContent = `${month.getFullYear()}年${month.getMonth() + 1}月 — ${next.getFullYear() !== month.getFullYear() ? `${next.getFullYear()}年` : ""}${next.getMonth() + 1}月`;
  }
}

function getWeekDays(anchorIso) {
  const start = startOfWeek(isoToDate(anchorIso || TODAY_ISO));
  return Array.from({ length: 7 }, (_, index) => dateToIso(addDays(start, index)));
}

function renderAgendaCalendar(days, grouped) {
  const visibleDays = days.filter((iso) => grouped.has(iso)).slice(0, 30);
  visibleDays.forEach((iso) => {
    const items = (grouped.get(iso) || []).sort(compareMilestones);
    const row = document.createElement("section");
    row.className = "agenda-day";
    row.dataset.date = iso;
    if (iso === selectedCalendarDate) row.classList.add("selected-day");

    const head = document.createElement("button");
    head.type = "button";
    head.className = "agenda-day-head";
    head.innerHTML = `<strong>${formatDateWithWeekday(iso)}</strong><span>${items.length ? `${items.length} 个节点` : "无节点"}</span>`;
    head.addEventListener("click", () => {
      selectedCalendarDate = iso;
      render();
    });
    row.append(head);

    const stack = document.createElement("div");
    stack.className = "agenda-stack";
    if (items.length) {
      items.forEach((item) => stack.append(createMilestoneChip(item.project, item.stage, iso, false)));
    } else {
      const empty = document.createElement("p");
      empty.className = "agenda-empty";
      empty.textContent = "这一天没有项目节点";
      stack.append(empty);
    }
    row.append(stack);
    elements.calendarGrid.append(row);
  });
}

function renderCalendarDayDetails(iso, items) {
  if (!elements.calendarDayDetails) return;
  elements.calendarDayDetails.innerHTML = "";
  const head = document.createElement("div");
  head.className = "calendar-details-head";
  head.innerHTML = `<strong>${formatDateWithWeekday(iso)}</strong><span>${items.length ? `${items.length} 个节点` : "当天无节点"}</span>`;
  elements.calendarDayDetails.append(head);

  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "calendar-details-empty";
    empty.textContent = "这一天没有进行中的项目节点。";
    elements.calendarDayDetails.append(empty);
    return;
  }

  const list = document.createElement("div");
  list.className = "calendar-details-list";
  items.sort(compareMilestones).forEach(({ project, stage, completed }) => {
    const card = document.createElement("article");
    card.className = "calendar-detail-card";
    card.style.setProperty("--project-color", project.color);
    if (completed) card.classList.add("completed");

    const main = document.createElement("button");
    main.type = "button";
    main.className = "calendar-detail-main";
    main.innerHTML = `<span class="detail-dot"></span><strong>${escapeHtml(getClientName(project.name))}</strong><em>${stage}${completed ? " · 已完成" : ""}</em>`;
    const platforms = window.TLPlatformMarks?.create(project);
    if (platforms) main.querySelector('em').append(platforms);
    main.addEventListener("click", () => selectMilestone(project.id, stage));

    const actions = document.createElement("div");
    actions.className = "detail-actions";
    const complete = document.createElement("button");
    complete.type = "button";
    complete.className = "icon-button mini-button";
    complete.title = completed ? "标记为未完成" : "标记完成";
    complete.setAttribute("aria-label", `${getClientName(project.name)} ${stage} ${complete.title}`);
    complete.innerHTML = `<i data-lucide="${completed ? "rotate-ccw" : "check"}"></i>`;
    complete.addEventListener("click", () => toggleMilestoneCompleted(project.id, stage));

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "icon-button mini-button";
    edit.title = "编辑项目";
    edit.setAttribute("aria-label", `编辑 ${getClientName(project.name)}`);
    edit.innerHTML = '<i data-lucide="pencil"></i>';
    edit.addEventListener("click", () => openProjectDialog(project.id));

    actions.append(complete, edit);
    card.append(main, actions);
    list.append(card);
  });
  elements.calendarDayDetails.append(list);
}

function renderTimeline() {
  elements.timelineShell.innerHTML = "";
  const grouped = getAllMilestones()
    .filter((item) => !isProjectComplete(item.project))
    .sort((a, b) => a.date.localeCompare(b.date) || compareMilestones(a, b))
    .reduce((map, item) => {
      if (!map.has(item.date)) map.set(item.date, []);
      map.get(item.date).push(item);
      return map;
    }, new Map());

  if (!grouped.size) {
    const empty = document.createElement("div");
    empty.className = "empty-block";
    empty.textContent = "暂无进行中的项目";
    elements.timelineShell.append(empty);
    return;
  }

  const axis = document.createElement("section");
  axis.className = "timeline-axis";

  const groups = document.createElement("div");
  groups.className = "timeline-date-groups";

  grouped.forEach((items, iso) => {
    const group = document.createElement("section");
    group.className = "timeline-date-group";
    group.dataset.date = iso;

    const marker = document.createElement("div");
    marker.className = "timeline-date-marker";

    const dot = document.createElement("span");
    dot.className = "timeline-date-dot";

    const label = document.createElement("span");
    label.className = "timeline-date-label";
    label.textContent = formatDateWithWeekday(iso);
    marker.append(dot, label);

    const stack = document.createElement("div");
    stack.className = "timeline-event-stack";
    items.forEach((item) => {
      stack.append(createTimelineEvent(item));
    });

    group.append(marker, stack);
    groups.append(group);
  });

  axis.append(groups);
  elements.timelineShell.append(axis);
}

function createTimelineEvent(item) {
  const { project, stage, date, completed } = item;
  const card = document.createElement("div");
  card.className = "timeline-event-card";
  card.role = "group";
  card.dataset.projectId = project.id;
  card.dataset.stage = stage;
  card.style.setProperty("--project-color", project.color);
  card.title = `${project.name} · ${stage} · ${formatDateWithWeekday(date)}`;
  if (completed) card.classList.add("completed");
  if (selected && selected.projectId === project.id && selected.stage === stage) {
    card.classList.add("selected");
  }

  const check = document.createElement("button");
  check.type = "button";
  check.className = "chip-check timeline-event-check";
  check.title = completed ? "标记为未完成" : "标记完成";
  check.setAttribute("aria-label", `${project.name} ${stage} ${check.title}`);
  check.setAttribute("aria-pressed", String(completed));
  check.innerHTML = '<i data-lucide="check"></i>';
  check.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleMilestoneCompleted(project.id, stage);
    const replacement = [...elements.timelineShell.querySelectorAll(".timeline-event-card")].find(node=>node.dataset.projectId===project.id&&node.dataset.stage===stage);
    const nextControl = replacement?.querySelector(".timeline-event-check") || elements.timelineShell.querySelector(".timeline-event-text");
    nextControl?.focus({preventScroll:true});
  });

  const text = document.createElement("button");
  text.type = "button";
  text.className = "timeline-event-text";
  text.setAttribute("aria-label", `查看 ${project.name} · ${stage} · ${formatDateWithWeekday(date)} · ${completed ? "已完成" : "待处理"}`);
  text.addEventListener("click", (event) => {
    event.stopPropagation();
    openMilestoneInCalendar(project.id, stage);
  });

  const stageLabel = document.createElement("strong");
  stageLabel.textContent = stage;

  const projectLabel = document.createElement("span");
  projectLabel.textContent = getClientName(project.name);

  const dateLabel = document.createElement("small");
  dateLabel.textContent = formatTinyDate(date);

  const meta = document.createElement('span');
  meta.className = 'chip-meta';meta.append(stageLabel);
  const platforms = window.TLPlatformMarks?.create(project);
  if (platforms) meta.append(platforms);
  text.append(meta, projectLabel, dateLabel);
  card.append(check, text);

  card.addEventListener("click", () => openMilestoneInCalendar(project.id, stage));

  return card;
}

function scheduleRisk(iso, items, today = TODAY_ISO) {
  const pending = items.filter(item=>!item.completed);
  const shoots = pending.filter(item=>item.stage==="拍摄").length;
  const overdueDays = pending.length && iso < today ? daysBetween(iso,today) : 0;
  if (overdueDays && shoots > 1) return {label:`逾期 ${overdueDays} 天 + 拍摄撞期`,level:"critical",levelLabel:"立即处理",score:500+overdueDays*10+shoots,severe:true,reason:`${pending.length} 个节点尚未完成，其中 ${shoots} 项拍摄需协调人员`,recommendation:"先确认完成状态，再错开拍摄人员与时段"};
  if (overdueDays) return {label:`逾期 ${overdueDays} 天`,level:"critical",levelLabel:"立即处理",score:450+overdueDays*10+pending.length,severe:true,reason:`${pending.length} 个节点尚未完成`,recommendation:"先更新完成状态，未完成节点立即改期"};
  if (shoots > 1) return {label:"拍摄同日",level:"high",levelLabel:"优先协调",score:350+shoots*10+pending.length,severe:true,reason:`${shoots} 项拍摄，需核对时间与人员`,recommendation:"核对人员、场地和时段，必要时拆分日期"};
  if (pending.length >= 3) return {label:"节点密集",level:"medium",levelLabel:"需要确认",score:220+pending.length,severe:false,reason:`${pending.length} 个待办节点`,recommendation:"确认负责人和交付时点，按阶段顺序执行"};
  return {label:"同日待办",level:"low",levelLabel:"留意",score:120+pending.length,severe:false,reason:`${pending.length} 个节点`,recommendation:"确认具体时段，避免执行重叠"};
}

function sequenceRiskMeta(project, warnings, today = TODAY_ISO) {
  const pendingDates = STAGES.map(({name})=>({name,date:project.milestones?.[name]}))
    .filter(({name,date})=>date&&!project.completedMilestones?.[name]);
  const alreadyDue = pendingDates.some(({date})=>date<=today);
  return {
    label:"阶段顺序异常",
    level:alreadyDue ? "critical" : "high",
    levelLabel:alreadyDue ? "立即处理" : "优先调整",
    score:(alreadyDue?410:320)+warnings.length*10,
    severe:true,
    reason:warnings.join("；"),
    recommendation:"按大纲、脚本、拍摄、初稿、发布的先后顺序调整日期"
  };
}

function getDateRisks(grouped, today = TODAY_ISO) {
  return [...grouped.entries()]
    .map(([iso, items]) => [iso, items.filter((item) => !item.completed).sort(compareMilestones)])
    .filter(([iso, items]) => items.length > 1 || (items.length && iso < today))
    .sort((a, b) => scheduleRisk(b[0],b[1],today).score-scheduleRisk(a[0],a[1],today).score || a[0].localeCompare(b[0]));
}

function getSequenceRisks(source = projects) {
  return source.map(project=>({project,warnings:getSequenceWarnings(project)})).filter(item=>item.warnings.length)
    .sort((a,b)=>sequenceRiskMeta(b.project,b.warnings).score-sequenceRiskMeta(a.project,a.warnings).score || getClientName(a.project.name).localeCompare(getClientName(b.project.name),"zh-CN"));
}

function buildRiskQueue(dateRisks, sequenceRisks, today = TODAY_ISO) {
  const queue = [
    ...dateRisks.map(([date,items])=>({kind:"date",date,items,meta:scheduleRisk(date,items,today)})),
    ...sequenceRisks.map(({project,warnings})=>({kind:"sequence",project,warnings,meta:sequenceRiskMeta(project,warnings,today)}))
  ];
  return queue.sort((a,b)=>b.meta.score-a.meta.score || (a.date||"").localeCompare(b.date||"") || (a.project?.name||"").localeCompare(b.project?.name||"","zh-CN"));
}

const CAPACITY_STAGE_WEIGHT = { "大纲":1, "脚本":2, "拍摄":4, "初稿":2, "发布":2 };

function capacityDay(date, items) {
  const pending = items.filter(item=>!item.completed);
  const counts = Object.fromEntries(STAGES.map(({name})=>[name,pending.filter(item=>item.stage===name).length]));
  const score = pending.reduce((sum,item)=>sum+(CAPACITY_STAGE_WEIGHT[item.stage]||1),0);
  const projectsCount = new Set(pending.map(item=>item.project.id)).size;
  const level = counts["拍摄"]>=2 || score>=9 ? "critical" : score>=5 ? "high" : "normal";
  const label = level==="critical" ? "高负载" : level==="high" ? "偏忙" : "可控";
  let recommendation;
  if(counts["拍摄"]>=2) recommendation="优先拆分拍摄日期，或明确不同时间段和负责人";
  else if(counts["拍摄"]&&pending.length>=3) recommendation="先锁定拍摄时段，其余节点围绕它错峰";
  else if(counts["发布"]>=2) recommendation="提前确认素材、文案和发布账号，避免临时等待";
  else if(counts["大纲"]+counts["脚本"]+counts["初稿"]>=3) recommendation="按大纲、脚本、初稿顺序安排连续处理时段";
  else recommendation="当前负载可控，确认负责人和交付时间即可";
  const summary = STAGES.map(({name})=>counts[name] ? `${name} ${counts[name]}` : "").filter(Boolean).join(" · ");
  return {date,items:pending,counts,score,projectsCount,level,label,recommendation,summary};
}

function capacityForecast(items, today = TODAY_ISO, days = 7) {
  const end = dateToIso(addDays(isoToDate(today),days-1));
  const grouped = groupMilestonesByDate(items.filter(item=>!item.completed&&item.date>=today&&item.date<=end));
  return [...grouped.entries()].map(([date,dayItems])=>capacityDay(date,dayItems))
    .sort((a,b)=>b.score-a.score || a.date.localeCompare(b.date)).slice(0,3);
}

function renderCapacityForecast(items) {
  if(!elements.capacityForecast)return;
  const forecast=capacityForecast(items);
  elements.capacityForecast.replaceChildren();
  const heading=document.createElement("div");heading.className="capacity-heading";
  heading.innerHTML='<div><p class="eyebrow">NEXT 7 DAYS</p><h3>未来七天工作量</h3></div><span>按协调强度排序</span>';
  elements.capacityForecast.append(heading);
  if(!forecast.length){
    const empty=document.createElement("p");empty.className="capacity-empty";empty.textContent="未来七天暂无待办节点";
    elements.capacityForecast.append(empty);return;
  }
  const list=document.createElement("div");list.className="capacity-list";
  forecast.forEach(day=>{
    const button=document.createElement("button");button.type="button";button.className=`capacity-day ${day.level}`;
    button.innerHTML=`<span class="capacity-date"><strong>${escapeHtml(formatDateWithWeekday(day.date))}</strong><em>${escapeHtml(day.label)}</em></span><span class="capacity-summary">${escapeHtml(day.projectsCount+" 个项目 · "+day.summary)}</span><span class="capacity-action"><i data-lucide="chevron-right"></i>${escapeHtml(day.recommendation)}</span>`;
    button.onclick=()=>{
      const first=day.items[0];
      if(first)openMilestoneInCalendar(first.project.id,first.stage);
    };
    list.append(button);
  });
  elements.capacityForecast.append(list);
}

function renderConflicts(riskQueue) {
  elements.conflictList.innerHTML = "";

  if (!riskQueue.length) {
    const empty = document.createElement("div");
    empty.className = "empty-block";
    empty.textContent = "暂无逾期或同日多节点";
    elements.conflictList.append(empty);
    return;
  }

  riskQueue.forEach((riskEntry) => {
    const section = document.createElement("section");
    const risk = riskEntry.meta;
    section.className = `conflict-day risk-${risk.level}${riskEntry.kind==="sequence" ? " sequence-risk" : ""}`;
    if (risk.severe) section.classList.add("severe");

    const title = document.createElement("h3");
    const left = document.createElement("strong");
    left.textContent = riskEntry.kind==="date" ? formatDateWithWeekday(riskEntry.date) : "阶段顺序";
    const right = document.createElement("span");
    right.innerHTML = `<b>${escapeHtml(risk.levelLabel)}</b>${escapeHtml(risk.label)}`;
    title.append(left, right);

    const guidance=document.createElement("div");guidance.className="risk-guidance";
    guidance.innerHTML=`<span>${escapeHtml(risk.reason)}</span><strong><i data-lucide="chevron-right"></i>${escapeHtml(risk.recommendation)}</strong>`;
    if(riskEntry.kind==="date"){
      const stack = document.createElement("div");
      stack.className = "chip-stack";
      riskEntry.items.sort(compareMilestones).forEach((item) => {
        stack.append(createMilestoneChip(item.project, item.stage, riskEntry.date, false));
      });
      section.append(title,guidance,stack);
      elements.conflictList.append(section);
      return;
    }
    const copy=document.createElement("div");copy.className="sequence-risk-copy";
    const name=document.createElement("strong");name.textContent=getClientName(riskEntry.project.name);
    const detail=document.createElement("span");detail.textContent=riskEntry.warnings.join("；");
    copy.append(name,detail);
    const actions=document.createElement("div");actions.className="conflict-actions";
    const edit=document.createElement("button");edit.type="button";edit.className="ghost-button";
    edit.innerHTML='<i data-lucide="pencil"></i>调整项目';
    edit.addEventListener("click",()=>openProjectDialog(riskEntry.project.id));
    actions.append(edit);section.append(title,guidance,copy,actions);elements.conflictList.append(section);
  });
}

function renderInspector() {
  if (!selected) {
    elements.inspectorTitle.textContent = "未选择节点";
    elements.emptyInspector.classList.remove("hidden");
    elements.activeInspector.classList.add("hidden");
    return;
  }

  const project = projects.find((item) => item.id === selected.projectId);
  if (!project) {
    selected = null;
    renderInspector();
    return;
  }

  const date = project.milestones[selected.stage];
  elements.inspectorTitle.textContent = selected.stage;
  elements.emptyInspector.classList.add("hidden");
  elements.activeInspector.classList.remove("hidden");
  elements.selectedDot.style.setProperty("--project-color", project.color);
  elements.selectedProject.textContent = project.name;
  elements.selectedStage.textContent = `${selected.stage} · ${formatDateWithWeekday(date)}${project.completedMilestones?.[selected.stage] ? " · 已完成" : ""}`;
  elements.inspectorDate.value = date;

  elements.stageStack.innerHTML = "";
  getScheduledStages(project).forEach((stage) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "stage-button";
    if (stage.name === selected.stage) button.classList.add("active");
    if (project.completedMilestones?.[stage.name]) button.classList.add("completed");
    button.addEventListener("click", () => selectMilestone(project.id, stage.name));

    const label = document.createElement("span");
    label.textContent = stage.name;
    const value = document.createElement("span");
    value.textContent = formatDateWithWeekday(project.milestones[stage.name]);
    button.append(label, value);
    elements.stageStack.append(button);
  });

  const warnings = getSequenceWarnings(project);
  if (warnings.length) {
    elements.sequenceAlert.classList.remove("hidden");
    elements.sequenceAlertText.textContent = warnings.join("；");
  } else {
    elements.sequenceAlert.classList.add("hidden");
    elements.sequenceAlertText.textContent = "";
  }
}

function createMilestoneChip(project, stage, iso, draggable) {
  const chip = document.createElement("div");
  chip.className = "milestone-chip";
  chip.role = "group";
  chip.draggable = draggable;
  chip.dataset.projectId = project.id;
  chip.dataset.stage = stage;
  chip.style.setProperty("--project-color", project.color);
  chip.title = `${project.name} · ${stage} · ${formatDateWithWeekday(iso)}`;
  if (project.completedMilestones?.[stage]) chip.classList.add("completed");
  if (selected && selected.projectId === project.id && selected.stage === stage) {
    chip.classList.add("selected");
  }

  const rail = document.createElement("span");
  rail.className = "chip-rail";

  const check = document.createElement("button");
  check.type = "button";
  check.className = "chip-check";
  check.title = project.completedMilestones?.[stage] ? "标记为未完成" : "标记完成";
  check.setAttribute("aria-label", `${project.name} ${stage} ${check.title}`);
  check.setAttribute("aria-pressed", String(Boolean(project.completedMilestones?.[stage])));
  check.innerHTML = '<i data-lucide="check"></i>';
  check.addEventListener("click", (event) => {
    event.stopPropagation();
    const focused = document.activeElement === check;
    const view = chip.closest(".view");
    const controls = view ? [...view.querySelectorAll(".milestone-chip .chip-check")] : [];
    const index = controls.indexOf(check);
    toggleMilestoneCompleted(project.id, stage);
    if (focused && view) {
      const chips = [...view.querySelectorAll(".milestone-chip")];
      const replacement = chips.find(node => node.dataset.projectId === project.id && node.dataset.stage === stage);
      const next = replacement?.querySelector(".chip-check") || chips[Math.min(Math.max(index, 0), chips.length - 1)]?.querySelector(".chip-check");
      const fallback = elements.viewButtons.find(button => `${button.dataset.view}View` === view.id);
      (next || fallback)?.focus({ preventScroll: true });
    }
  });

  const text = document.createElement("button");
  text.type = "button";
  text.className = "chip-text";
  text.setAttribute("aria-label", `查看 ${project.name} · ${stage} · ${formatDateWithWeekday(iso)}`);
  text.addEventListener("click", (event) => {
    event.stopPropagation();
    selectedCalendarDate = iso;
    selectMilestone(project.id, stage);
  });
  const stageLabel = document.createElement("span");
  stageLabel.className = "chip-stage";
  stageLabel.textContent = stage;
  const projectLabel = document.createElement("span");
  projectLabel.className = "chip-project";
  projectLabel.textContent = getClientName(project.name);
  const meta = document.createElement('span');
  meta.className = 'chip-meta';
  meta.append(stageLabel);
  const platforms = window.TLPlatformMarks?.create(project);
  if (platforms) meta.append(platforms);
  text.append(meta, projectLabel);
  const date = document.createElement("span");
  date.className = "chip-date";
  date.textContent = formatTinyDate(iso);

  chip.append(rail, check, text, date);
  chip.addEventListener("click", () => {
    selectedCalendarDate = iso;
    selectMilestone(project.id, stage);
  });
  chip.addEventListener("dragstart", (event) => {
    selected = { projectId: project.id, stage };
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/json", JSON.stringify({ projectId: project.id, stage }));
    requestAnimationFrame(() => chip.classList.add("is-dragging"));
  });
  chip.addEventListener("dragend", () => {
    chip.classList.remove("is-dragging");
    document.querySelectorAll(".drag-over").forEach((node) => node.classList.remove("drag-over"));
  });

  return chip;
}

function addDropTarget(target) {
  if (target.dataset.date) target.dataset.dropLabel = formatTinyDate(target.dataset.date);
  target.addEventListener("dragover", (event) => {
    event.preventDefault();
    target.classList.add("drag-over");
  });
  target.addEventListener("dragleave", () => target.classList.remove("drag-over"));
  target.addEventListener("drop", (event) => {
    event.preventDefault();
    target.classList.remove("drag-over");
    const payload = readDragPayload(event);
    if (!payload) return;
    moveMilestone(payload.projectId, payload.stage, target.dataset.date);
  });
}

function readDragPayload(event) {
  try {
    return JSON.parse(event.dataTransfer.getData("application/json"));
  } catch {
    return null;
  }
}

function isMobileLayout() {
  return window.matchMedia("(max-width: 860px)").matches;
}

function setMobilePage(page) {
  const nextPage = ["projects", "timeline", "conflicts", "performance"].includes(page) ? page : "plan";
  const changed = mobilePage !== nextPage;
  mobilePage = nextPage;
  if (elements.appShell) {
    ["plan", "projects", "timeline", "conflicts", "performance"].forEach((name) => {
      elements.appShell.classList.toggle(`mobile-page-${name}`, name === mobilePage);
    });
  }

  elements.mobilePageButtons.forEach((button) => {
    const active = button.dataset.mobilePage === mobilePage;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (changed && isMobileLayout()) window.scrollTo({ top: 0, behavior: "auto" });
}

function selectMilestone(projectId, stage) {
  selected = { projectId, stage };
  const project = projects.find((item) => item.id === projectId);
  if (project?.milestones?.[stage]) selectedCalendarDate = project.milestones[stage];
  if (isMobileLayout() && currentView !== "calendar") {
    openMilestoneInCalendar(projectId, stage);
    return;
  }
  render();
  if (isMobileLayout()) {
    setMobilePage("plan");
  }
}

function openMilestoneInCalendar(projectId, stage) {
  const project = projects.find((item) => item.id === projectId);
  if (!project || !project.milestones[stage]) return;
  const targetDate = project.milestones[stage];
  calendarMonthAnchor = startOfMonthIso(targetDate);
  selected = { projectId, stage };
  selectedCalendarDate = targetDate;
  if (isMobileLayout()) setMobilePage("plan");
  switchView("calendar");

  requestAnimationFrame(() => {
    const dayCell = document.querySelector(`.day-cell[data-date="${targetDate}"], .agenda-day[data-date="${targetDate}"]`);
    if (!dayCell) return;
    dayCell.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    dayCell.classList.remove("timeline-focus");
    window.setTimeout(() => dayCell.classList.add("timeline-focus"), 0);
    window.setTimeout(() => dayCell.classList.remove("timeline-focus"), 1100);
  });
}

function getShiftableFollowingStages(project, stage) {
  const index=stageIndex(stage);
  if(!project || index<0)return [];
  return STAGES.slice(index+1).filter(item=>project.milestones?.[item.name]&&!project.completedMilestones?.[item.name]);
}

function milestoneMovePlan(project, stage, iso, shiftFollowing = false) {
  const previousDate=project?.milestones?.[stage];
  if(!previousDate||!iso||previousDate===iso)return [];
  const plan=[{stage,from:previousDate,to:iso}];
  if(!shiftFollowing)return plan;
  const delta=daysBetween(previousDate,iso);
  getShiftableFollowingStages(project,stage).forEach(item=>{
    const from=project.milestones[item.name];
    plan.push({stage:item.name,from,to:dateToIso(addDays(isoToDate(from),delta))});
  });
  return plan;
}

function moveMilestone(projectId, stage, iso, {shiftFollowing=false} = {}) {
  if (!canEditProjects()) return;
  const project = projects.find((item) => item.id === projectId);
  if (!project || !project.milestones[stage] || !iso) return;
  const ownerId=activeAccountId,plan=milestoneMovePlan(project,stage,iso,shiftFollowing);
  if(!plan.length)return;
  plan.forEach(item=>{project.milestones[item.stage]=item.to;});
  selected = { projectId, stage };
  selectedCalendarDate = iso;
  saveProjects();
  render();
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.querySelectorAll(".milestone-chip.selected").forEach((chip) => {
      chip.animate([
        { transform: "translateY(-8px) scale(1.04) rotate(-1deg)" },
        { transform: "translateY(2px) scale(.99)", offset: .7 },
        { transform: "none" }
      ], { duration: 340, easing: "cubic-bezier(.2,.8,.25,1)" });
    });
  }
  const sequenceWarnings = getSequenceWarnings(project);
  const sequenceNote = sequenceWarnings.length ? `；顺序提醒：${sequenceWarnings.join("、")}` : "";
  const shiftedNote=plan.length>1?`，并同步 ${plan.length-1} 个后续节点`:"";
  showToast(`${getClientName(project.name)} · ${stage} 已调整到 ${formatDateWithWeekday(iso)}${shiftedNote}${sequenceNote}`, () => {
    const current=projects.find(item=>item.id===projectId);
    if(activeAccountId!==ownerId||!current||plan.some(item=>current.milestones[item.stage]!==item.to)) {
      showToast("相关节点已发生其他修改，请在项目中调整日期");return;
    }
    plan.forEach(item=>{current.milestones[item.stage]=item.from;});
    selected={projectId,stage};selectedCalendarDate=plan[0].from;
    saveProjects();render();showToast(plan.length>1?"已撤销整组日期调整":"已撤销日期调整");
  });
}

function shiftSelected(days) {
  if (!selected) return;
  const project = projects.find((item) => item.id === selected.projectId);
  if (!project) return;
  const nextIso = dateToIso(addDays(isoToDate(project.milestones[selected.stage]), days));
  moveMilestone(project.id, selected.stage, nextIso);
}

function ensureValidSelection() {
  if (!selected) return;
  const project = projects.find((item) => item.id === selected.projectId);
  if (!project || !project.milestones[selected.stage]) selected = null;
}

function getSequenceWarnings(project) {
  const warnings = [];
  const scheduledStages = getScheduledStages(project);
  for (let index = 1; index < scheduledStages.length; index += 1) {
    const previous = scheduledStages[index - 1].name;
    const current = scheduledStages[index].name;
    if (project.milestones[current] < project.milestones[previous]) {
      warnings.push(`${current} 早于 ${previous}`);
    }
  }
  return warnings;
}

function compareMilestones(a, b) {
  const projectDiff = projects.findIndex((project) => project.id === a.project.id) - projects.findIndex((project) => project.id === b.project.id);
  if (projectDiff !== 0) return projectDiff;
  return stageIndex(a.stage) - stageIndex(b.stage);
}

function stageIndex(stageName) {
  return STAGES.findIndex((stage) => stage.name === stageName);
}

function getClientName(name) {
  return name.includes("&") ? name.split("&").pop().trim() : name;
}

function makeId(name) {
  const base = name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-").replace(/^-|-$/g, "");
  return `${base || "project"}-${Date.now().toString(36)}`;
}

function isoToDate(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function dateToIso(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfWeek(date) {
  const next = new Date(date);
  const day = next.getDay() || 7;
  next.setDate(next.getDate() - day + 1);
  return next;
}

function endOfWeek(date) {
  return addDays(startOfWeek(date), 6);
}

function daysBetween(a, b) {
  const diff = isoToDate(b).getTime() - isoToDate(a).getTime();
  return Math.round(diff / 86400000);
}

function isWeekend(iso) {
  const day = isoToDate(iso).getDay();
  return day === 0 || day === 6;
}

function formatDateShort(iso) {
  const date = isoToDate(iso);
  return `${date.getMonth() + 1}.${date.getDate()}`;
}

function formatTinyDate(iso) {
  const date = isoToDate(iso);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function formatDateWithWeekday(iso) {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const date = isoToDate(iso);
  return `${date.getMonth() + 1}.${date.getDate()} ${weekdays[date.getDay()]}`;
}

function showToast(message, undo = null) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.toggle("over-dialog", Boolean(document.querySelector("dialog[open]")));
  if(undo) {
    const button=document.createElement("button");
    button.type="button";button.textContent="撤销";button.className="toast-undo";
    button.addEventListener("click",undo,{once:true});elements.toast.append(button);
  }
  elements.toast.classList.add("show");
  if (elements.toast.showPopover) {
    elements.toast.hidePopover();
    elements.toast.showPopover();
  }
  toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("show");
    elements.toast.hidePopover?.();
  }, undo ? 6500 : 2600);
}

function setDataMenuOpen(open) {
  if (!elements.dataPopover || !elements.dataMenuButton) return;
  const focusWasInside = elements.dataPopover.contains(document.activeElement);
  elements.dataPopover.classList.toggle("hidden", !open);
  elements.dataMenu?.classList.toggle("open", open);
  elements.dataMenuButton.setAttribute("aria-expanded", String(open));
  if (open) {
    activateIcons();
    window.requestAnimationFrame(() => elements.dataPopover.querySelector("button")?.focus({ preventScroll: true }));
  } else if (focusWasInside) {
    elements.dataMenuButton.focus({ preventScroll: true });
  }
}

function toggleDataMenu() {
  if (!elements.dataPopover) return;
  setDataMenuOpen(elements.dataPopover.classList.contains("hidden"));
}

function renderAccountAvatar() {
  if (!elements.avatarButton || !elements.avatarInitial) return;
  const email = syncState.user?.email || "";
  elements.avatarInitial.textContent = email ? email.trim().charAt(0).toUpperCase() : "云";
  elements.avatarButton.classList.toggle("signed-in", Boolean(syncState.user));
  delete elements.avatarButton.dataset.sync;
  elements.avatarButton.title = syncState.user ? "账户与退出登录" : "登录云同步";
  elements.avatarButton.setAttribute("aria-label", elements.avatarButton.title);
}

function positionAccountPopover() {
  if (!elements.accountPopover || !elements.avatarButton) return;
  if (!isMobileLayout()) {
    elements.accountPopover.style.removeProperty("--account-popover-top");
    return;
  }
  const buttonRect = elements.avatarButton.getBoundingClientRect();
  const top = Math.min(window.innerHeight - 180, Math.max(12, Math.round(buttonRect.bottom + 10)));
  elements.accountPopover.style.setProperty("--account-popover-top", `${top}px`);
}

function setAccountPopoverOpen(open) {
  if (!elements.accountPopover || !elements.avatarButton) return;
  const focusWasInside = elements.accountPopover.contains(document.activeElement);
  elements.accountPopover.classList.toggle("hidden", !open);
  elements.accountBackdrop?.classList.toggle("hidden", !open);
  elements.accountMenu?.classList.toggle("open", open);
  elements.workspaceBar?.classList.toggle("account-open", open);
  elements.avatarButton.setAttribute("aria-expanded", String(open));
  if (open) {
    positionAccountPopover();
    activateIcons();
    window.requestAnimationFrame(() => elements.closeAccountPopoverButton?.focus({ preventScroll: true }));
  } else if (focusWasInside || document.activeElement === elements.accountBackdrop) {
    elements.avatarButton.focus({ preventScroll: true });
  }
}

function toggleAccountPopover() {
  if (!elements.accountPopover) return;
  setAccountPopoverOpen(elements.accountPopover.classList.contains("hidden"));
}

function trapAccountPopoverFocus(event) {
  if (event.key !== "Tab" || elements.accountPopover?.classList.contains("hidden")) return;
  const controls = [...elements.accountPopover.querySelectorAll("button, input, select, textarea, [tabindex]")]
    .filter((node) => !node.disabled && node.tabIndex >= 0 && !node.closest(".hidden") && node.getClientRects().length);
  if (!controls.length) return;
  const first = controls[0];
  const last = controls.at(-1);
  if (!elements.accountPopover.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function getCloudErrorMessage(error, fallback = "云服务操作失败") {
  const message = String(error?.message || "").trim();
  const normalized = message.toLowerCase();
  const code = String(error?.code || "");

  if (code === "over_email_send_rate_limit" || /email.*rate limit/.test(normalized)) return "邮件发送额度已用完，请稍后再试；若持续出现，请联系管理员检查发信服务";
  if (code === "email_address_not_authorized" || /email address not authorized|email address.*not allowed/.test(normalized)) return "邮件服务暂不支持向这个邮箱发信，请联系管理员配置正式发信服务";
  if (/error sending (confirmation|recovery|magic link) email|smtp/.test(normalized)) return "验证邮件发送失败，请联系管理员检查发信服务";

  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed/.test(normalized)) {
    return "无法连接云服务，请检查网络或代理设置后重试";
  }
  if (/invalid login credentials/.test(normalized)) return "邮箱或密码不正确";
  if (/email not confirmed/.test(normalized)) return "请先完成邮箱验证，再重新登录";
  if (/user already registered/.test(normalized)) return "这个邮箱已经注册，请直接登录";
  if (/password.*(?:6|weak)|weak password/.test(normalized)) return "密码至少需要 6 位";
  if (/rate limit|too many requests/.test(normalized)) return "操作太频繁，请稍后再试";
  if (/云服务暂时无法连接/.test(message)) return message;
  return message || fallback;
}

function createSupabaseProxyFetch(proxyUrl) {
  const endpoint = new URL(proxyUrl, window.location.origin);

  return async (input, init) => {
    const request = new Request(input, init);
    const target = new URL(request.url);
    const method = request.method.toUpperCase();
    const headers = new Headers(request.headers);
    headers.set("x-tl-calendar-proxy", "1");
    endpoint.searchParams.set("path", `${target.pathname}${target.search}`);

    return fetch(endpoint.toString(), {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer(),
      signal: request.signal,
      cache: "no-store"
    });
  };
}

function projectSyncSummary() {
  const pending = dirtyProjectIds.size;
  if (syncState.restoring) return {label:"恢复中",tone:"saving",note:"正在恢复云端版本，编辑和自动同步暂时暂停"};
  if (!navigator.onLine) return {label:"离线",tone:"muted",note:pending ? `${pending} 个项目待同步，请保持此页面，联网后自动重试` : "当前离线，云端数据暂时无法更新"};
  if (syncState.saving) return {label:"同步中",tone:"saving",note:"正在上传改动，请稍候"};
  if (pending) return {label:"待同步",tone:"saving",note:`${pending} 个项目尚未确认写入云端`};
  if (syncState.loadingRemote || !accountHydrated) return {label:"读取中",tone:"saving",note:"正在安全合并云端数据"};
  return {label:"已同步",tone:"synced",note:syncState.conflicts ? `已保护 ${syncState.conflicts} 次跨设备冲突，可在恢复记录中查看本机版本` : "当前项目改动已与云端同步"};
}

function renderSyncPanel() {
  renderAccountGate();
  if (!elements.syncStatus) return;

  elements.syncLoginForm.classList.toggle("hidden", !syncState.configured || Boolean(syncState.user));
  elements.syncUserPanel.classList.toggle("hidden", !syncState.user);
  elements.syncPasswordUpdateForm.classList.toggle("hidden", !syncState.user || !passwordRecoveryActive);
  setSyncAuthMode(syncAuthMode);
  renderAccountAvatar();

  if (syncState.initializing) {
    elements.syncStatus.textContent = "连接中";
    elements.syncStatus.className = "sync-status saving";
    elements.syncNote.textContent = "正在连接云端";
    elements.syncLoginButton.disabled = true;
    elements.syncResetPasswordButton.disabled = true;
    elements.syncPasswordUpdateButton.disabled = true;
    activateIcons();
    return;
  }

  if (syncState.error === "connection") {
    elements.syncStatus.textContent = "连接失败";
    elements.syncStatus.className = "sync-status muted";
    elements.syncNote.textContent = syncState.connectionError || "云服务暂时无法连接，请刷新页面重试";
    elements.syncLoginButton.disabled = true;
    elements.syncResetPasswordButton.disabled = true;
    elements.syncPasswordUpdateButton.disabled = true;
    activateIcons();
    return;
  }

  if (!syncState.configured) {
    elements.syncStatus.textContent = "未配置";
    elements.syncStatus.className = "sync-status muted";
    elements.syncNote.textContent = "云同步未连接：需要配置 Supabase URL 和 Anon Key";
    elements.syncLoginButton.disabled = true;
    elements.syncResetPasswordButton.disabled = true;
    elements.syncPasswordUpdateButton.disabled = true;
    activateIcons();
    return;
  }

  elements.syncLoginButton.disabled = !syncState.ready;
  elements.syncResetPasswordButton.disabled = !syncState.ready;
  elements.syncPasswordUpdateButton.disabled = !syncState.ready;

  if (!syncState.user) {
    elements.syncStatus.textContent = syncState.ready ? "未登录" : "连接中";
    elements.syncStatus.className = "sync-status";
    elements.syncNote.textContent = syncState.authError || syncState.authNotice || (syncState.ready ? "邮箱密码登录后自动同步" : "连接云端中");
    activateIcons();
    return;
  }

  elements.syncUserEmail.textContent = syncState.user.email || "已登录";
  elements.syncPasswordUpdateEmail.value = syncState.user.email || "";
  const summary = projectSyncSummary();
  elements.syncStatus.textContent = passwordRecoveryActive ? "重置密码" : summary.label;
  elements.syncStatus.className = `sync-status ${passwordRecoveryActive ? "saving" : summary.tone}`;
  elements.syncNote.textContent = passwordRecoveryActive ? "请输入新密码完成重置" : summary.note;
  elements.avatarButton.title = `账户与云同步 · ${summary.label}`;
  elements.avatarButton.setAttribute("aria-label",elements.avatarButton.title);
  elements.avatarButton.dataset.sync = summary.tone;
  elements.syncLastSaved.textContent = syncState.lastSavedAt ? `上次同步 ${formatClock(syncState.lastSavedAt)}` : "等待同步";
  activateIcons();
}

function setSyncAuthMode(mode) {
  syncAuthMode = mode === "signup" ? "signup" : "signin";
  elements.syncAuthModeButtons.forEach((button) => {
    const active = button.dataset.syncMode === syncAuthMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });

  if (elements.syncPassword) {
    elements.syncPassword.autocomplete = syncAuthMode === "signup" ? "new-password" : "current-password";
  }

  if (elements.syncLoginButton) {
    elements.syncLoginButton.innerHTML = syncAuthMode === "signup"
      ? '<i data-lucide="user-plus"></i> 注册'
      : '<i data-lucide="log-in"></i> 登录';
  }
}

async function initCloudSync() {
  syncState.initializing = true;
  syncState.error = null;
  renderSyncPanel();
  try {
    const response = await fetch(SUPABASE_CONFIG_ENDPOINT, { cache: "no-store", signal: AbortSignal.timeout(12000) });
    const config = response.ok ? await response.json() : {};
    if (!config.supabaseUrl || !config.supabaseAnonKey) {
      syncState.configured = false;
      syncState.initializing = false;
      syncState.error = "config";
      renderSyncPanel();
      return;
    }

    syncState.configured = true;
    const { createClient } = await import(SUPABASE_CLIENT_MODULE);
    const proxyFetch = config.supabaseProxyUrl ? createSupabaseProxyFetch(config.supabaseProxyUrl) : undefined;
    syncState.client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      },
      global: proxyFetch ? { fetch: proxyFetch } : undefined
    });
    syncState.ready = true;
    syncState.initializing = false;

    syncState.client.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user || null;
      const userChanged = (nextUser?.id || null) !== activeAccountId;
      passwordRecoveryActive = event === "PASSWORD_RECOVERY" ? Boolean(nextUser) : passwordRecoveryActive && Boolean(nextUser);
      changeCloudAccount(nextUser);
      renderSyncPanel();
      if (event === "PASSWORD_RECOVERY" && nextUser) {
        window.requestAnimationFrame(() => {
          setAccountPopoverOpen(true);
          elements.syncNewPassword.focus({ preventScroll: true });
        });
      }
      if (nextUser && userChanged) {
        window.setTimeout(() => loadCloudProjects({ preferNewer: true }), 0);
        startCloudRefresh();
      }
      if (!nextUser) stopCloudRefresh();
    });

    const { data } = await syncState.client.auth.getSession();
    changeCloudAccount(data.session?.user || null);

    if (syncState.user) {
      await loadCloudProjects({ preferNewer: true });
      startCloudRefresh();
    } else {
      renderSyncPanel();
    }
  } catch (error) {
    syncState.ready = false;
    syncState.initializing = false;
    syncState.error = "connection";
    syncState.connectionError = getCloudErrorMessage(error, "云服务暂时无法连接，请刷新页面重试");
    renderSyncPanel();
    console.warn("Cloud sync unavailable", error);
  }
}

async function submitPasswordAuth(event) {
  event.preventDefault();
  if (!syncState.client || !syncState.ready) return;
  const email = elements.syncEmail.value.trim();
  const password = elements.syncPassword.value;
  if (!email) {
    showToast("请输入邮箱");
    return;
  }
  if (!password || password.length < 6) {
    showToast("密码至少 6 位");
    return;
  }

  elements.syncLoginButton.disabled = true;
  elements.syncResetPasswordButton.disabled = true;
  syncState.authError = null;
  elements.syncNote.textContent = syncAuthMode === "signup" ? "创建账号中" : "登录中";
  syncState.authNotice = null;
  try {
    const redirectTo = getAuthRedirectUrl();
    const result = syncAuthMode === "signup"
      ? await syncState.client.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: redirectTo }
      })
      : await syncState.client.auth.signInWithPassword({ email, password });
    const { data, error } = result;
    if (error) throw error;
    if (data.session) changeCloudAccount(data.session.user);
    elements.syncPassword.value = "";

    if (syncState.user) {
      syncState.authError = null;
      elements.syncNote.textContent = syncAuthMode === "signup" ? "账号已创建，开始同步" : "登录成功，开始同步";
      showToast(syncAuthMode === "signup" ? "注册成功" : "登录成功");
      await loadCloudProjects({ preferNewer: true });
      startCloudRefresh();
    } else {
      syncState.authNotice = "账号已创建，请直接登录；如果仍无法登录，请联系管理员。";
      elements.syncNote.textContent = syncState.authNotice;
      showToast("账号已创建，请直接登录");
    }
  } catch (error) {
    syncState.authError = getCloudErrorMessage(error, syncAuthMode === "signup" ? "注册失败" : "登录失败");
    elements.syncNote.textContent = syncState.authError;
    showToast(syncState.authError);
  } finally {
    elements.syncLoginButton.disabled = false;
    elements.syncResetPasswordButton.disabled = false;
    renderSyncPanel();
    activateIcons();
  }
}

async function sendPasswordReset() {
  if (!syncState.client || !syncState.ready) return;
  const email = elements.syncEmail.value.trim();
  if (!email) {
    showToast("先输入邮箱");
    return;
  }

  elements.syncResetPasswordButton.disabled = true;
  elements.syncNote.textContent = "发送密码重置邮件中";
  try {
    const { error } = await syncState.client.auth.resetPasswordForEmail(email, {
      redirectTo: getAuthRedirectUrl()
    });
    if (error) throw error;
    syncState.authError = null;
    syncState.authNotice = "密码重置请求已受理，请检查收件箱和垃圾邮件。";
    elements.syncNote.textContent = syncState.authNotice;
    showToast("请检查密码重置邮件");
  } catch (error) {
    elements.syncNote.textContent = "密码重置失败";
    showToast(getCloudErrorMessage(error, "密码重置失败"));
  } finally {
    elements.syncResetPasswordButton.disabled = false;
  }
}

async function updateCloudPassword(event) {
  event.preventDefault();
  if (!syncState.client || !syncState.user) return;
  const password = elements.syncNewPassword.value;
  if (!password || password.length < 6) {
    showToast("新密码至少 6 位");
    return;
  }

  elements.syncPasswordUpdateButton.disabled = true;
  try {
    const { error } = await syncState.client.auth.updateUser({ password });
    if (error) throw error;
    elements.syncNewPassword.value = "";
    passwordRecoveryActive = false;
    renderSyncPanel();
    showToast("密码已更新");
  } catch (error) {
    showToast(getCloudErrorMessage(error, "密码更新失败"));
  } finally {
    elements.syncPasswordUpdateButton.disabled = false;
  }
}

function getAuthRedirectUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

async function signOutCloud() {
  if (!syncState.client) return;
  const client = syncState.client;
  changeCloudAccount(null);
  try {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw error;
    showToast("已退出云同步");
  } catch (error) {
    showToast(getCloudErrorMessage(error, "退出失败，请重试"));
  }
}

function queueCloudSave() {
  if (syncState.restoring) return;
  if (!syncState.client || !activeAccountId || !accountHydrated || syncState.loadingRemote || !navigator.onLine) return;
  window.clearTimeout(syncState.pendingSaveTimer);
  syncState.pendingSaveTimer = window.setTimeout(() => {
    saveCloudProjects();
  }, syncRetryCount ? Math.min(60000, 2000 * 2 ** Math.min(syncRetryCount - 1, 5)) : 700);
}

async function saveCloudProjects(options = {}) {
  if (syncState.restoring) return;
  if (!syncState.client || !activeAccountId || !accountHydrated || syncState.saving || syncState.loadingRemote || !navigator.onLine) return;
  const epoch = accountEpoch;
  window.clearTimeout(syncState.pendingSaveTimer);
  syncState.pendingSaveTimer = null;
  markDirtyProjects();
  if (!dirtyProjectIds.size && !snapshotPending) {
    syncState.lastSavedAt = new Date().toISOString();
    renderSyncPanel();
    return;
  }

  syncState.saving = true;
  renderSyncPanel();

  try {
    createLocalRecoveryPoint("云同步前");
    let pass = 0;
    while (dirtyProjectIds.size && pass < 4) {
      pass += 1;
      const batch = [...dirtyProjectIds];
      for (const projectId of batch) {
        if (epoch !== accountEpoch) return;
        const localProject = projects.find((project) => project.id === projectId) || null;
        const sentFingerprint = localProject ? projectFingerprint(localProject) : null;
        const tombstone = projectTombstones[projectId];
        const payload = localProject || tombstone?.project || syncedProjects[projectId] || { id: projectId };
        const { data, error } = await accountRequest(syncState.client.rpc("sync_timeline_project", {
          p_project_id: projectId,
          p_project: payload,
          p_base_version: Number(projectSyncVersions[projectId] || tombstone?.version || 0),
          p_deleted: !localProject
        }));
        if (epoch !== accountEpoch) return;
        if (error) throw error;
        const result = Array.isArray(data) ? data[0] : data;
        if (!result) throw new Error("云端未返回同步结果");

        if (result.status === "conflict") {
          const latestLocalProject = projects.find((project) => project.id === projectId) || null;
          resolveCloudConflict(projectId, latestLocalProject, result);
          continue;
        }

        applySyncedCloudRow(result, sentFingerprint, !localProject);
        snapshotPending = true;
        persistLocalProjects();
      }
    }

    if (dirtyProjectIds.size) {
      throw new Error("部分项目需要稍后继续同步");
    }

    const { error: snapshotError } = await accountRequest(syncState.client.rpc("create_timeline_snapshot", {
      p_reason: options.reason || "auto"
    }));
    if (epoch !== accountEpoch) return;
    if (snapshotError) throw snapshotError;
    snapshotPending = false;
    syncRetryCount = 0;
    syncState.lastSavedAt = new Date().toISOString();
    persistLocalProjects();
    render();
    renderSyncPanel();
  } catch (error) {
    if (epoch !== accountEpoch) return;
    syncRetryCount += 1;
    showToast(getCloudErrorMessage(error, "云同步失败"));
  } finally {
    if (epoch !== accountEpoch) return;
    syncState.saving = false;
    renderSyncPanel();
    if (dirtyProjectIds.size || snapshotPending) queueCloudSave();
  }
}

async function loadCloudProjects(options = {}) {
  if (syncState.restoring) return;
  if (!syncState.client || !syncState.user || syncState.saving || syncState.loadingRemote || !navigator.onLine) return;
  const epoch = accountEpoch;
  const userId = activeAccountId;
  if (!userId) return;
  syncState.loadingRemote = true;
  renderSyncPanel();

  try {
    const { data, error } = await accountRequest(syncState.client
      .from(SUPABASE_PROJECTS_TABLE)
      .select("project_id, project, version, deleted, updated_at")
      .eq("user_id", userId)
      .order("project_id"));
    if (epoch !== accountEpoch) return;
    if (error) throw error;

    let rows = Array.isArray(data) ? data : [];
    if (!rows.length) {
      rows = await bootstrapVersionedCloudData(userId, epoch);
    }
    if (epoch !== accountEpoch) return;

    const previousProjects = JSON.stringify(projects);
    createLocalRecoveryPoint(options.manual ? "手动刷新前" : "云端合并前");
    if (!accountHydrated || options.authoritative) {
      projects = [];
      syncedProjects = {};
      projectSyncVersions = {};
      projectTombstones = {};
      dirtyProjectIds = new Set();
      snapshotPending = false;
      rows.forEach(applyRemoteCloudRow);
      accountHydrated = true;
      const pending = getActiveProjectMilestones().filter((item) => !item.completed).map((item) => item.date).sort();
      selectedCalendarDate = pending.find((iso) => iso >= TODAY_ISO) || pending[0] || TODAY_ISO;
      calendarMonthAnchor = startOfMonthIso(selectedCalendarDate);
      render();
    } else mergeRemoteProjectRows(rows);
    persistLocalProjects();
    if (JSON.stringify(projects) !== previousProjects) render();
    syncState.lastSavedAt = new Date().toISOString();

    if (dirtyProjectIds.size || snapshotPending) {
      syncState.loadingRemote = false;
      await saveCloudProjects({ reason: "merge" });
    }
  } catch (error) {
    if (epoch !== accountEpoch) return;
    showToast(getCloudErrorMessage(error, "读取云端失败"));
  } finally {
    if (epoch !== accountEpoch) return;
    syncState.loadingRemote = false;
    renderSyncPanel();
  }
}

async function bootstrapVersionedCloudData(userId, epoch) {
  const { data: legacy, error: legacyError } = await accountRequest(syncState.client
    .from(SUPABASE_LEGACY_TABLE)
    .select("projects, updated_at")
    .eq("user_id", userId)
    .maybeSingle());
  if (epoch !== accountEpoch) return [];
  if (legacyError) throw legacyError;
  if (!legacy || !validateProjects(legacy.projects) || !legacy.projects.length) return [];

  const { data, error } = await accountRequest(syncState.client.rpc("bootstrap_timeline_projects", {
    p_projects: legacy.projects.map(cloneProject)
  }));
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

function mergeRemoteProjectRows(rows) {
  markDirtyProjects();
  const seen = new Set();

  rows.forEach((row) => {
    const projectId = row.project_id;
    if (!projectId) return;
    seen.add(projectId);
    const localProject = projects.find((project) => project.id === projectId) || null;
    const localVersion = Number(projectSyncVersions[projectId] || projectTombstones[projectId]?.version || 0);
    const isDirty = dirtyProjectIds.has(projectId);
    const hasKnownBase = Boolean(syncedProjects[projectId] || projectTombstones[projectId]);
    const samePayload = localProject && row.project
      && projectFingerprint(localProject) === projectFingerprint(row.project);

    if (!hasKnownBase && samePayload && !row.deleted) {
      applySyncedCloudRow({ ...row, status: "applied" });
      return;
    }

    if (!isDirty) {
      applyRemoteCloudRow(row);
      return;
    }

    if (localVersion === Number(row.version || 0)) {
      return;
    }

    resolveCloudConflict(projectId, localProject, { ...row, status: "conflict" });
  });

  projects.forEach((project) => {
    if (!seen.has(project.id) && !syncedProjects[project.id]) {
      dirtyProjectIds.add(project.id);
    }
  });
}

function applyRemoteCloudRow(row) {
  const projectId = row.project_id;
  const index = projects.findIndex((project) => project.id === projectId);
  projectSyncVersions[projectId] = Number(row.version || 0);
  dirtyProjectIds.delete(projectId);

  if (row.deleted) {
    if (index >= 0) projects.splice(index, 1);
    delete syncedProjects[projectId];
    projectTombstones[projectId] = {
      project: row.project,
      version: Number(row.version || 0)
    };
    return;
  }

  const remoteProject = cloneProject(row.project);
  if (index >= 0) projects[index] = remoteProject;
  else projects.push(remoteProject);
  syncedProjects[projectId] = cloneProject(remoteProject);
  delete projectTombstones[projectId];
}

function applySyncedCloudRow(row, sentFingerprint = null, sentAsDeleted = false) {
  const projectId = row.project_id;
  const latestLocalProject = projects.find((project) => project.id === projectId) || null;
  const changedWhileSaving = sentFingerprint !== null
    && (!latestLocalProject || projectFingerprint(latestLocalProject) !== sentFingerprint);
  const recreatedWhileDeleting = sentAsDeleted && latestLocalProject;

  if (!changedWhileSaving && !recreatedWhileDeleting) {
    applyRemoteCloudRow(row);
    return;
  }

  projectSyncVersions[projectId] = Number(row.version || 0);
  if (row.deleted) {
    delete syncedProjects[projectId];
    projectTombstones[projectId] = {
      project: row.project,
      version: Number(row.version || 0)
    };
  } else {
    syncedProjects[projectId] = cloneProject(row.project);
    delete projectTombstones[projectId];
  }
  dirtyProjectIds.add(projectId);
}

function resolveCloudConflict(projectId, localProject, remoteRow) {
  if (!createLocalRecoveryPoint("同步冲突保护", projects)) {
    throw new Error("本机冲突备份失败，已暂停覆盖，请检查浏览器存储空间");
  }
  const remoteDeleted = Boolean(remoteRow.deleted);
  const remoteProject = remoteRow.project && typeof remoteRow.project === "object"
    ? cloneProject(remoteRow.project)
    : null;
  const localDiffers = localProject && (!remoteProject || projectFingerprint(localProject) !== projectFingerprint(remoteProject));

  applyRemoteCloudRow({
    ...remoteRow,
    project_id: projectId,
    project: remoteProject || projectTombstones[projectId]?.project || syncedProjects[projectId] || { id: projectId },
    deleted: remoteDeleted
  });
  syncState.conflicts += 1;
  showToast(localDiffers ? "已采用云端版本，本机修改保留在恢复记录中" : "已更新为云端版本");
}

function startCloudRefresh() {
  stopCloudRefresh();
  syncRefreshTimer = window.setInterval(() => {
    if (document.visibilityState === "visible") {
      loadCloudProjects({ preferNewer: true });
    }
  }, 45000);
}

function stopCloudRefresh() {
  window.clearInterval(syncRefreshTimer);
  syncRefreshTimer = null;
}

async function openHistoryDialog() {
  if (!elements.historyDialog || !syncState.user) return;
  historyReturnFocus = document.activeElement;
  setAccountPopoverOpen(false);
  elements.historyList.innerHTML = '<div class="history-empty">正在读取恢复记录...</div>';
  elements.historyDialog.showModal();
  activateIcons();
  await renderRecoveryHistory();
}

async function renderRecoveryHistory() {
  if (!elements.historyList) return;
  const epoch = accountEpoch;
  elements.historyList.innerHTML = "";

  const cloudSection = createHistorySection("云端版本", "每次成功同步自动保存");
  const localSection = createHistorySection("本机恢复点", "当前账号的本机备份");
  const localPoints = getLocalRecoveryPoints();
  if (localPoints.length) {
    localPoints.forEach((point) => {
      localSection.append(createHistoryRow({
        title: formatRecoveryTime(point.createdAt),
        meta: `${point.projects.length} 个项目 · ${point.reason || "自动保存"}`,
        onCompare: () => openRecoveryComparison(point.projects),
        onRestore: () => restoreLocalRecoveryPoint(point.id)
      }));
    });
  } else {
    localSection.append(createHistoryEmpty("还没有本机恢复点"));
  }

  const recycleSection = createHistorySection("本机回收站", "当前账号 · 保留30天，最多100个项目");
  const deleted = recycledProjects().filter(entry=>!projects.some(project=>project.id===entry.project.id));
  if (!deleted.length) recycleSection.append(createHistoryEmpty("没有可恢复的删除项目"));
  for (const entry of deleted) {
    recycleSection.append(createHistoryRow({title:entry.project.name,meta:`删除于 ${formatRecoveryTime(new Date(entry.deletedAt).toISOString())}`,onRestore:()=>{
      if (epoch===accountEpoch) restoreRecycledProject(entry.project.id);
    }}));
  }
  elements.historyList.append(recycleSection, cloudSection, localSection);
  await loadRecoveryCloudSection(cloudSection, epoch);
}

async function loadRecoveryCloudSection(section, epoch) {
  const loading = createHistoryEmpty("正在读取云端版本…");
  section.append(loading);
  const current = () => epoch === accountEpoch && section.isConnected;
  try {
    if (!navigator.onLine || !syncState.client || !syncState.user) throw new Error("cloud unavailable");
    const {data,error} = await accountRequest(syncState.client.from(SUPABASE_SNAPSHOTS_TABLE)
      .select("id, created_at, reason, projects").eq("user_id",syncState.user.id)
      .order("created_at",{ascending:false}).limit(50));
    if (!current()) return;
    if (error) throw error;
    loading.remove();
    if (!data?.length) section.append(createHistoryEmpty("还没有云端版本"));
    for (const snapshot of data || []) {
      section.append(createHistoryRow({title:formatRecoveryTime(snapshot.created_at),
        meta:`${snapshot.projects?.length || 0} 个项目 · ${formatSnapshotReason(snapshot.reason)}`,
        onCompare:()=>{if(current())openRecoveryComparison(snapshot.projects);},
        onRestore:()=>{if(current())restoreCloudSnapshot(snapshot.id);}}));
    }
  } catch {
    if (!current()) return;
    loading.textContent = navigator.onLine ? "云端版本暂时无法读取，本机记录仍可使用" : "当前离线，本机记录仍可使用";
    const retry = document.createElement("button");
    retry.type="button";retry.className="ghost-button";retry.textContent="重试";
    retry.onclick=()=>{if(!current())return;loading.remove();retry.remove();loadRecoveryCloudSection(section,epoch);};
    section.append(retry);
  }
}

function createHistorySection(title, meta) {
  const section = document.createElement("section");
  section.className = "history-section";
  const heading = document.createElement("div");
  heading.className = "history-section-heading";
  const strong = document.createElement("strong");
  strong.textContent = title;
  const small = document.createElement("small");
  small.textContent = meta;
  heading.append(strong, small);
  section.append(heading);
  return section;
}

function createHistoryRow({ title, meta, onRestore, onCompare }) {
  const row = document.createElement("div");
  row.className = "history-row";
  const copy = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = title;
  const small = document.createElement("small");
  small.textContent = meta;
  copy.append(strong, small);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ghost-button history-restore-button";
  button.textContent = "恢复";
  button.addEventListener("click", onRestore);
  row.append(copy, button);
  if (onCompare) {
    const compare = document.createElement("button");
    compare.type = "button";
    compare.className = "ghost-button";
    compare.textContent = "对照";
    compare.onclick = onCompare;
    row.insertBefore(compare, button);
  }
  return row;
}

function recoveryDifferences(saved, current) {
  const fields = {name:"名称",shortName:"简称",owner:"负责人",priority:"优先级",notes:"备注",link:"链接",color:"颜色",publicationAccount:"账号",publicationGift:"赠送",publication:"发布平台",milestones:"阶段日期",completedMilestones:"完成状态"};
  const before = new Map(saved.map(project => [project.id, cloneProject(project)]));
  const after = new Map(current.map(project => [project.id, cloneProject(project)]));
  return [...new Set([...before.keys(), ...after.keys()])].flatMap(id => {
    const old = before.get(id), now = after.get(id);
    if (!old || !now) return [{id,name:(now || old).name,kind:old ? "仅恢复点存在" : "仅当前存在",fields:[]}];
    const changes = Object.entries(fields).filter(([key])=>JSON.stringify(old[key])!==JSON.stringify(now[key])).map(([key,label])=>({label,before:old[key],after:now[key]}));
    return changes.length ? [{id,name:now.name,kind:"内容不同",fields:changes}] : [];
  });
}

function openRecoveryComparison(saved) {
  if (!canEditProjects() || !validateProjects(saved)) return;
  const returnFocus = document.activeElement, focusEpoch = accountEpoch;
  const differences = recoveryDifferences(saved, projects);
  const dialog = document.createElement("dialog");
  dialog.className = "project-dialog recovery-comparison";
  dialog.setAttribute("aria-labelledby", "recoveryComparisonTitle");
  dialog.innerHTML = '<form method="dialog"><header class="dialog-header"><h2 id="recoveryComparisonTitle">恢复点对照</h2><button class="icon-button" aria-label="关闭"><i data-lucide="x"></i></button></header><div class="project-form-body"></div></form>';
  const body = dialog.querySelector(".project-form-body");
  const heading = document.createElement("p");
  heading.textContent = differences.length ? `${differences.length} 个项目不同 · 左侧恢复点，右侧当前数据` : "与当前项目一致";
  body.append(heading);
  const display = value => typeof value === "boolean" ? (value ? "是" : "否") : value && typeof value === "object" ? Object.entries(value).filter(([,item])=>item !== "" && item != null).map(([key,item])=>`${key === 'douyin' ? '抖音' : key === 'xiaohongshu' ? '小红书' : key}: ${typeof item === 'object' ? item.count : item === true ? '已完成' : item === false ? '未完成' : item}`).join("；") || "—" : String(value || "—");
  for (const item of differences) {
    const section = document.createElement("section");
    const title = document.createElement("h3");
    title.textContent = `${item.name} · ${item.kind}`;
    section.append(title);
    for (const field of item.fields) {
      const row = document.createElement("div");row.className="recovery-diff-row";
      for (const value of [field.label,display(field.before),display(field.after)]) {
        const cell=document.createElement("span");cell.textContent=value;row.append(cell);
      }
      section.append(row);
    }
    body.append(section);
  }
  dialog.onclose=()=>{dialog.remove();restoreDialogFocus(returnFocus,focusEpoch);};
  document.body.append(dialog);dialog.showModal();activateIcons();
}

function createHistoryEmpty(message) {
  const empty = document.createElement("div");
  empty.className = "history-empty";
  empty.textContent = message;
  return empty;
}

function formatRecoveryTime(iso) {
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return "未知时间";
  return value.toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatSnapshotReason(reason) {
  const labels = {
    auto: "自动同步",
    merge: "跨设备合并",
    migration: "旧数据迁移",
    restore: "版本恢复"
  };
  return labels[reason] || "自动同步";
}

async function restoreCloudSnapshot(snapshotId) {
  if (!canEditProjects()) return;
  if (syncState.saving || syncState.loadingRemote || dirtyProjectIds.size || snapshotPending) {
    showToast("请等待当前改动同步完成，再恢复云端版本"); return;
  }
  if (!navigator.onLine) { showToast("请联网后恢复云端版本"); return; }
  const epoch = accountEpoch;
  if (!window.confirm("恢复这个云端版本？当前数据会先自动保存一份。")) return;
  if (!createLocalRecoveryPoint("云端版本恢复前")) { showToast("当前数据备份失败，已停止恢复，请检查本机存储空间"); return; }
  syncState.restoring = true;
  renderSyncPanel();
  window.clearTimeout(syncState.pendingSaveTimer);
  syncState.pendingSaveTimer = null;
  try {
    const { data, error } = await accountRequest(syncState.client.rpc("restore_timeline_snapshot", {
      p_snapshot_id: snapshotId
    }));
    if (epoch !== accountEpoch) return;
    if (error) throw error;
    projects = [];
    projectSyncVersions = {};
    syncedProjects = {};
    projectTombstones = {};
    dirtyProjectIds = new Set();
    (data || []).forEach(applyRemoteCloudRow);
    selected = null;
    persistLocalProjects();
    createLocalRecoveryPoint("已恢复云端版本");
    render();
    renderRecoveryHistory().catch(() => {
      if (epoch === accountEpoch) showToast("恢复已完成，历史列表暂未刷新，请重新打开查看");
    });
    showToast("已恢复云端版本，并生成新的保护快照");
  } catch (error) {
    if (epoch !== accountEpoch) return;
    showToast(getCloudErrorMessage(error, "恢复失败"));
  } finally {
    if (epoch === accountEpoch) { syncState.restoring = false; renderSyncPanel(); }
  }
}

function restoreLocalRecoveryPoint(pointId) {
  if (!canEditProjects()) return;
  const point = getLocalRecoveryPoints().find((item) => item.id === pointId);
  if (!point || !window.confirm("恢复这个本机版本？当前数据会先自动保存一份。")) return;
  if (!createLocalRecoveryPoint("本机版本恢复前")) { showToast("当前数据备份失败，已停止恢复，请检查本机存储空间"); return; }
  projects = point.projects.map(cloneProject);
  selected = null;
  saveProjects({ reason: "恢复本机版本" });
  render();
  elements.historyDialog.close();
  showToast("已恢复本机版本，正在安全同步");
}

function formatClock(iso) {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function activateIcons() {
  if (!window.lucide || iconFrame !== null) return;
  iconFrame = requestAnimationFrame(() => {
    iconFrame = null;
    window.lucide.createIcons();
  });
}

function decodeSmartPasteText(value) {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/&#x0*a;|&#10;/gi, "\n")
    .replace(/&nbsp;|&#x20;|&#32;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function normalizeSmartProjectName(value) {
  const cleaned = String(value || "")
    .replace(/^项目(?:名称|名)?\s*[:：]\s*/, "")
    .replace(/[＆﹠]/g, "&")
    .trim();
  const parts = cleaned.split("&").map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts.join(" & ") : cleaned.replace(/\s+/g, " ");
}

function buildSmartDate(year, month, day) {
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return dateToIso(date);
}

function parseSmartDate(value, fallbackYear) {
  const source = String(value || "").trim();
  const fullDate = source.match(/(\d{4})\s*(?:年|[./-])\s*(\d{1,2})\s*(?:月|[./-])\s*(\d{1,2})(?:\s*日)?/);
  const shortDate = source.match(/(\d{1,2})\s*(?:月|[./-])\s*(\d{1,2})(?:\s*日)?/);
  const match = fullDate || shortDate;
  if (!match) return null;

  const yearExplicit = Boolean(fullDate);
  const year = yearExplicit ? Number(match[1]) : fallbackYear;
  const month = Number(match[yearExplicit ? 2 : 1]);
  const day = Number(match[yearExplicit ? 3 : 2]);
  const iso = buildSmartDate(year, month, day);
  return iso ? { iso, year, month, day, yearExplicit } : null;
}

function parseSmartSchedule(rawValue) {
  const text = decodeSmartPasteText(rawValue);
  const baseYear = isoToDate(TODAY_ISO).getFullYear();
  const parsedStages = new Map();
  let projectName = "";

  text.split("\n").map((line) => line.trim()).filter(Boolean).forEach((line) => {
    const cleanedLine = line.replace(/^[\s\-—•·、]+/, "").trim();
    const matchedStages = STAGES.filter((stage) => cleanedLine.includes(stage.name));
    const parsedDate = matchedStages.length ? parseSmartDate(cleanedLine, baseYear) : null;
    if (parsedDate) {
      matchedStages.forEach((stage) => parsedStages.set(stage.name, parsedDate));
      return;
    }
    if (!projectName) projectName = normalizeSmartProjectName(cleanedLine);
  });

  const milestones = {};
  let previousIso = null;
  STAGES.forEach((stage) => {
    const parsedDate = parsedStages.get(stage.name);
    if (!parsedDate) return;

    let resolvedIso = parsedDate.iso;
    if (!parsedDate.yearExplicit && previousIso && resolvedIso < previousIso && daysBetween(resolvedIso, previousIso) > 180) {
      resolvedIso = buildSmartDate(parsedDate.year + 1, parsedDate.month, parsedDate.day) || resolvedIso;
    }
    milestones[stage.name] = resolvedIso;
    previousIso = resolvedIso;
  });

  return {
    projectName,
    milestones,
    matchedStages: STAGES.filter((stage) => milestones[stage.name]).map((stage) => stage.name)
  };
}

function setSmartPasteStatus(message = SMART_PASTE_DEFAULT_NOTE, tone = "") {
  if (!elements.smartPasteStatus) return;
  elements.smartPasteStatus.textContent = message;
  elements.smartPasteStatus.classList.toggle("success", tone === "success");
  elements.smartPasteStatus.classList.toggle("warning", tone === "warning");
}

function renderSmartPastePreview(result = null) {
  if (!elements.smartPastePreview) return;
  elements.smartPastePreview.innerHTML = "";
  if (!result) {
    elements.smartPastePreview.classList.add("hidden");
    return;
  }

  const project = document.createElement("div");
  project.className = "smart-preview-project";
  const projectLabel = document.createElement("span");
  projectLabel.textContent = "项目";
  const projectName = document.createElement("strong");
  projectName.textContent = result.projectName || "未识别项目名";
  project.append(projectLabel, projectName);

  const stages = document.createElement("div");
  stages.className = "smart-preview-stages";
  STAGES.forEach((stage) => {
    const item = document.createElement("span");
    const date = result.milestones[stage.name];
    item.className = date ? "recognized" : "missing";
    item.textContent = `${stage.name} ${date ? formatTinyDate(date) : "未识别，保留原值"}`;
    stages.append(item);
  });

  elements.smartPastePreview.append(project, stages);
  elements.smartPastePreview.classList.remove("hidden");
}

function applySmartSchedule({ showConfirmation = false, previewOnly = false } = {}) {
  const rawValue = elements.smartPasteInput?.value || "";
  if (!rawValue.trim()) {
    setSmartPasteStatus();
    renderSmartPastePreview();
    return null;
  }

  const result = parseSmartSchedule(rawValue);
  renderSmartPastePreview(result);
  if(previewOnly) {
    setSmartPasteStatus(`识别预览 · ${result.matchedStages.length} 个阶段，尚未修改表单`);
    return result;
  }
  if(!result.projectName && !result.matchedStages.length) {
    setSmartPasteStatus("未识别到有效排期，原表单保持不变", "warning");return result;
  }
  if (result.projectName) elements.projectNameInput.value = result.projectName;
  STAGES.forEach((stage) => {
    const stageName = stage.name;
    const input = elements.projectForm.elements[stageName];
    if (input && result.milestones[stageName]) {input.value = result.milestones[stageName];input.parentElement.hidden=false;}
  });
  renderDialogSequenceWarning();

  const missingStages = STAGES.map((stage) => stage.name).filter((stageName) => !result.milestones[stageName]);
  if (!result.projectName && !result.matchedStages.length) {
    setSmartPasteStatus("还没有识别到项目名或阶段日期，请检查输入格式。", "warning");
    return result;
  }

  const recognized = [result.projectName ? "项目名" : "", `${result.matchedStages.length}/${STAGES.length} 个节点`].filter(Boolean).join("、");
  const detail = missingStages.length ? `；保留原值：${missingStages.join("、")}` : "";
  const tone = result.projectName && result.matchedStages.length ? "success" : "warning";
  setSmartPasteStatus(`已识别${recognized}${detail}`, tone);
  elements.projectNameInput.dispatchEvent(new Event("input",{bubbles:true}));
  if (showConfirmation) showToast("已填入识别结果，未识别的阶段保持原值");
  return result;
}

function queueSmartScheduleParse() {
  window.clearTimeout(smartParseTimer);
  smartParseTimer = window.setTimeout(() => applySmartSchedule({previewOnly:true}), 140);
}

function projectEditorState() {
  return {fields:[...elements.projectForm.elements].filter(node=>node.name).map(node=>({name:node.name,value:node.value,checked:node.checked})),color:selectedProjectColor};
}
function projectDraftKey() {return `${activeAccountId}:${editingProjectId||"new"}`;}
function readProjectDraft(key) {
  if(!activeAccountId || !key.startsWith(`${activeAccountId}:`))return null;
  const valid = draft => draft && Array.isArray(draft.fields) && draft.fields.every(field=>field && typeof field.name==="string" && typeof field.value==="string") && Number.isFinite(draft.savedAt) && Date.now()-draft.savedAt>=0 && Date.now()-draft.savedAt<30*86400000;
  try {
    const draft=JSON.parse(localStorage.getItem(`tl-project-draft:${key}`) || "null");
    if(valid(draft))return draft;
  } catch { /* An unavailable or malformed draft must not block editing. */ }
  const cached = projectDrafts.get(key);
  return valid(cached) ? cached : null;
}
function storeProjectDraft(key, value) {
  if(!activeAccountId || !key.startsWith(`${activeAccountId}:`))return false;
  const draft={...value,savedAt:Date.now(),base:editorProjectFingerprint};
  try { localStorage.setItem(`tl-project-draft:${key}`,JSON.stringify(draft));projectDrafts.set(key,draft);return true; }
  catch { return false; }
}
function discardProjectDraft(key) {
  projectDrafts.delete(key);
  try { localStorage.removeItem(`tl-project-draft:${key}`); } catch { /* Local storage may be disabled. */ }
}
function openTemplateOptions() {
  if (!canEditProjects()) return;
  const returnFocus=document.activeElement;
  const source=projectEditorState(), epoch=accountEpoch;
  let continueToEditor=false;
  const dialog=document.createElement("dialog");
  dialog.className="project-dialog template-options-dialog";
  dialog.setAttribute("aria-labelledby","templateOptionsTitle");
  dialog.innerHTML='<form><header class="dialog-header"><h2 id="templateOptionsTitle">复制为模板</h2><button type="button" class="icon-button" aria-label="关闭"><i data-lucide="x"></i></button></header><div class="project-form-body"><label><input type="checkbox" name="platforms" checked>保留账号、平台与赠送设置</label><label><input type="checkbox" name="appearance" checked>保留颜色与简称</label><label><input type="checkbox" name="dates">保留阶段日期</label></div><footer class="dialog-actions"><button type="submit" class="primary-button">创建副本</button></footer></form>';
  dialog.querySelector('[aria-label="关闭"]').onclick=()=>dialog.close();
  dialog.onclose=()=>{dialog.remove();if(!continueToEditor)restoreDialogFocus(returnFocus,epoch);};
  dialog.querySelector("form").onsubmit=event=>{
    event.preventDefault();if(epoch!==accountEpoch || !canEditProjects())return;
    const options=new FormData(event.currentTarget);
    continueToEditor=true;dialog.close();elements.projectDialog.close();openProjectDialog();
    for(const field of source.fields) {
      const stage=STAGES.some(item=>item.name===field.name);
      const platform=["publicationAccount","publicationGift","douyinPublished","xiaohongshuPublished"].includes(field.name);
      if(stage&&!options.has("dates") || platform&&!options.has("platforms") || field.name==="shortName"&&!options.has("appearance"))continue;
      const input=elements.projectForm.elements[field.name];
      if(input){input.value=field.value;if(input.type==="checkbox")input.checked=field.checked;if(stage&&field.value)input.parentElement.hidden=false;}
    }
    elements.projectNameInput.value+=" · 副本";
    if(options.has("appearance"))selectedProjectColor=source.color;
    renderColorSwatches();renderDialogSequenceWarning();
    elements.projectNameInput.dispatchEvent(new Event("input",{bubbles:true}));
    document.querySelector("#smartImportDisclosure").open=false;
    elements.projectNameInput.focus();
  };
  document.body.append(dialog);dialog.showModal();activateIcons();
}

function requestCloseProjectDialog() {
  if(JSON.stringify(projectEditorState())===editorBaseline){elements.projectDialog.close();return;}
  const notice=document.querySelector("#projectUnsaved");notice.hidden=false;
  document.querySelector("#keepEditingProject").focus();
}
function openProjectDialog(projectId = null) {
  if (!canEditProjects()) return;
  editorReturnFocus=document.activeElement;
  editingProjectId = projectId;
  const editingProject = projects.find((project) => project.id === projectId) || null;
  editorProjectFingerprint=editingProject?projectFingerprint(editingProject):null;
  elements.projectForm.reset();
  const publication = TLPerformance.normalize(editingProject?.publication);
  TLPerformance.platforms.forEach((platform) => {
    elements.projectForm.elements[`${platform}Published`].checked = publication[platform].count > 0;
  });
  elements.projectForm.elements.publicationAccount.innerHTML = `<option value="">自动识别账号</option>${pricingProfiles().map((profile) => `<option value="${escapeHtml(profile.id)}">${escapeHtml(profile.name)}</option>`).join("")}<option value="other">其他账号（不计提成）</option>`;
  if (editingProject?.publicationAccount && !["other", ...pricingProfiles().map((profile) => profile.id)].includes(editingProject.publicationAccount)) {
    elements.projectForm.elements.publicationAccount.add(new Option("已移除账号（不计提成）", editingProject.publicationAccount));
  }
  elements.projectForm.elements.publicationAccount.value = editingProject?.publicationAccount || "";
  const accountNameInput = elements.projectForm.elements.name;
  const updateAccountHint = () => {
    const id = TLPerformance.account({ name: accountNameInput.value }, pricingProfiles());
    const match = pricingProfiles().find((profile) => profile.id === id);
    elements.projectForm.elements.publicationAccount.options[0].textContent = match ? `自动识别：${match.name}` : "自动识别：未匹配账号";
    const chosen = elements.projectForm.elements.publicationAccount.value || id;
    const profile = pricingProfiles().find(item => item.id === chosen);
    const hint = document.querySelector("#publicationPricingHint");
    if (elements.projectForm.elements.publicationGift.checked) {
      hint.textContent = "赠送项目：发布条数正常统计，预计提成为 ¥0。";
    } else if (!profile) {
      hint.textContent = "未关联计提账号：发布条数正常统计，暂不计算提成。";
    } else {
      const labels = {douyin:"抖音",xiaohongshu:"小红书"};
      const selectedPlatforms = TLPerformance.platforms.filter(key => elements.projectForm.elements[`${key}Published`].checked);
      hint.textContent = selectedPlatforms.length ? selectedPlatforms.map(key => profile.rates[key] == null ? `${labels[key]}：报价未配置` : `${labels[key]} ¥${profile.rates[key].toLocaleString("zh-CN")} × ${Math.round(profile.revenueShare*10000)/100}% × ${Math.round(profile.commissionRate*10000)/100}% = ¥${(profile.rates[key]*profile.revenueShare*profile.commissionRate).toLocaleString("zh-CN",{maximumFractionDigits:2})}/条`).join("；") : `${profile.name} · 尚未选择发布平台`;
    }
  };
  accountNameInput.oninput = updateAccountHint;
  ["publicationAccount","publicationGift","douyinPublished","xiaohongshuPublished"].forEach(name => { elements.projectForm.elements[name].onchange = updateAccountHint; });
  window.requestAnimationFrame(updateAccountHint);
  elements.projectForm.elements.publicationGift.checked = editingProject?.publicationGift === true;
  elements.projectDateFields.innerHTML = "";
  elements.projectColorFields.innerHTML = "";
  selectedProjectColor = editingProject?.color || PROJECT_COLORS[projects.length % PROJECT_COLORS.length];
  elements.projectDialogTitle.textContent = editingProject ? "编辑项目" : "新增项目";
  elements.copyProjectTlButton.classList.toggle("hidden", !editingProject);
  elements.deleteProjectFromDialogButton.classList.toggle("hidden", !editingProject);

  STAGES.forEach((stage) => {
    const wrapper = document.createElement("div");
    const label = document.createElement("label");
    label.className = "field-label";
    label.setAttribute("for", `new-${stage.name}`);
    label.textContent = stage.name;

    const input = document.createElement("input");
    input.id = `new-${stage.name}`;
    input.name = stage.name;
    input.type = "date";
    input.value = editingProject ? editingProject.milestones[stage.name] || "" : "";
    wrapper.hidden=Boolean(editingProject&&!input.value);
    input.addEventListener("change", renderDialogSequenceWarning);

    wrapper.append(label, input);
    elements.projectDateFields.append(wrapper);
  });

  renderColorSwatches();
  elements.projectNameInput.value = editingProject ? editingProject.name : "";
  elements.projectForm.elements.shortName.value=editingProject?.shortName||"";
  document.querySelector("#showOptionalStages").hidden=!elements.projectDateFields.querySelector('[hidden]');
  if (elements.smartPasteInput) elements.smartPasteInput.value = "";
  renderSmartPastePreview();
  setSmartPasteStatus();
  renderDialogSequenceWarning();
  const smartDisclosure=document.querySelector("#smartImportDisclosure");
  elements.projectForm.querySelector(".optional-stage-note").before(smartDisclosure);
  smartDisclosure.open=false;
  elements.projectForm.querySelector(".project-display-options").open=false;
  document.querySelector("#projectUnsaved").hidden=true;
  document.querySelector("#projectDraftNotice").hidden=!readProjectDraft(projectDraftKey());
  document.querySelector("#duplicateProjectTemplate").hidden=!editingProject;
  editorBaseline=JSON.stringify(projectEditorState());
  elements.projectDialog.showModal();
  if (isMobileLayout()) {
    requestAnimationFrame(() => {
      elements.projectForm.querySelector(".project-form-body").scrollTop = 0;
      elements.closeDialogButton.focus({ preventScroll: true });
    });
  } else {
    elements.projectNameInput.focus();
  }
}

function renderDialogSequenceWarning() {
  const values = STAGES.map((stage) => ({
    name: stage.name,
    value: elements.projectForm.elements[stage.name]?.value || ""
  }));
  const warnings = [];
  const scheduledValues = values.filter((item) => item.value);
  for (let index = 1; index < scheduledValues.length; index += 1) {
    if (scheduledValues[index].value < scheduledValues[index - 1].value) {
      warnings.push(`${scheduledValues[index].name} 早于 ${scheduledValues[index - 1].name}`);
    }
  }
  elements.dialogSequenceAlert.classList.toggle("hidden", !warnings.length);
  elements.dialogSequenceAlertText.textContent = warnings.join("；");
}

function renderColorSwatches() {
  elements.projectColorFields.innerHTML = "";
  PROJECT_COLORS.forEach((color) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "color-swatch";
    button.style.setProperty("--swatch-color", color);
    button.setAttribute("aria-label", `选择颜色 ${color}`);
    button.setAttribute("aria-pressed", String(color === selectedProjectColor));
    if (color === selectedProjectColor) button.classList.add("active");
    button.addEventListener("click", () => {
      selectedProjectColor = color;
      renderColorSwatches();
    });
    elements.projectColorFields.append(button);
  });
}

function saveProjectFromForm() {
  if (!canEditProjects()) return false;
  const formData = new FormData(elements.projectForm);
  const name = String(formData.get("name") || "").trim();
  if (!name) return false;

  const milestones = {};
  STAGES.forEach((stage) => {
    milestones[stage.name] = String(formData.get(stage.name) || "");
  });
  const scheduledStages = STAGES.filter((stage) => milestones[stage.name]);
  if (!scheduledStages.length) {
    showToast("请至少填写一个需要安排的阶段");
    return false;
  }

  const editingProject = projects.find((project) => project.id === editingProjectId) || null;
  const publication = TLPerformance.normalize(Object.fromEntries(TLPerformance.platforms.map((platform) => [platform, {
    count: formData.has(`${platform}Published`) ? 1 : 0, date: ""
  }])));
  const publicationAccount = String(formData.get("publicationAccount") || "").slice(0, 80);
  const publicationGift = formData.has("publicationGift");
  const shortName=String(formData.get("shortName")||"").trim().slice(0,40);
  if (editingProject) {
    editingProject.publication = publication;
    editingProject.publicationAccount = publicationAccount;
    editingProject.publicationGift = publicationGift;
    editingProject.name = name;
    editingProject.shortName=shortName;
    editingProject.color = selectedProjectColor;
    editingProject.milestones = milestones;
    editingProject.completedMilestones = normalizeCompletedMilestones(editingProject.completedMilestones, milestones);
    const selectedStage = milestones[selected?.stage] ? selected.stage : scheduledStages[0].name;
    selected = { projectId: editingProject.id, stage: selectedStage };
    showToast("已更新项目");
  } else {
    const project = cloneProject({
      id: makeId(name),
      name,
      shortName,
      color: selectedProjectColor,
      publication,
      publicationAccount,
      publicationGift,
      milestones
    });

    projects.push(project);
    selected = { projectId: project.id, stage: scheduledStages[0].name };
    showToast("已新增项目");
  }
  editingProjectId = null;
  saveProjects();
  render();
  return true;
}

function exportProjects(sourceProjects = projects, filenameSuffix = "") {
  const payload = JSON.stringify({ exportedAt: new Date().toISOString(), projects: sourceProjects }, null, 2);
  const blob = new Blob([payload], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tl-calendar-planner${filenameSuffix}-${TODAY_ISO}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast(`已导出 ${sourceProjects.length} 个项目`);
}

function exportProjectsCsv() {
  const rows = [["项目", "客户", "负责人", "优先级", "阶段", "日期", "状态", "备注", "链接"]];
  projects.forEach((project) => {
    getScheduledStages(project).forEach((stage) => {
      rows.push([
        project.name,
        getClientName(project.name),
        project.owner || "未分配",
        getPriorityMeta(project.priority).label,
        stage.name,
        project.milestones[stage.name],
        project.completedMilestones?.[stage.name] ? "已完成" : "待处理",
        project.notes || "",
        project.link || ""
      ]);
    });
  });
  const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tl-calendar-planner-${TODAY_ISO}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast("已导出 CSV");
}

const WEEKLY_REPORT_STAGES = ["大纲", "脚本", "拍摄", "发布"];

function weeklyReportAnchor(today = TODAY_ISO) {
  const date = isoToDate(today);
  return date.getDay() === 1 ? dateToIso(addDays(date, -1)) : today;
}

function weeklyReportRange(anchor) {
  const start = dateToIso(startOfWeek(isoToDate(anchor)));
  return { start, end: dateToIso(addDays(isoToDate(start), 6)) };
}

function shiftWeeklyReportAnchor(anchor, weeks) {
  return dateToIso(addDays(isoToDate(weeklyReportRange(anchor).start), weeks * 7));
}

function isCurrentWeeklyReport(anchor, today = TODAY_ISO) {
  return weeklyReportRange(anchor).start === weeklyReportRange(today).start;
}

function isFutureWeeklyReport(anchor, today = TODAY_ISO) {
  return weeklyReportRange(anchor).start > weeklyReportRange(today).start;
}

function weeklyReportAccountName(project, config) {
  const normalized = TLPerformance.profiles(config);
  const matched = normalized.find((profile) => profile.id === TLPerformance.account(project, normalized));
  if (matched?.name) return matched.name;
  const parts = String(project.name || "").split("&").map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? parts[0] : "未匹配账号";
}

function weeklyReportItems(sourceProjects, anchor, config, completedOnly = true) {
  const range = weeklyReportRange(anchor);
  const items = [];
  for (const project of sourceProjects) {
    for (const stage of WEEKLY_REPORT_STAGES) {
      const date = project.milestones?.[stage];
      const completed = project.completedMilestones?.[stage] === true;
      if (!date || date < range.start || date > range.end || (completedOnly && !completed)) continue;
      items.push({ project, stage, date, completed, account: weeklyReportAccountName(project, config), name: getClientName(project.name) });
    }
  }
  return items.sort((a, b) => WEEKLY_REPORT_STAGES.indexOf(a.stage) - WEEKLY_REPORT_STAGES.indexOf(b.stage) || a.date.localeCompare(b.date) || a.account.localeCompare(b.account, "zh-CN") || a.name.localeCompare(b.name, "zh-CN"));
}

function weeklyReportRangeLabel(anchor) {
  const { start, end } = weeklyReportRange(anchor);
  const short = (iso, includeYear) => {
    const [year, month, day] = iso.split("-").map(Number);
    return `${includeYear ? `${year}.` : ""}${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`;
  };
  return `${short(start, true)}—${short(end, start.slice(0, 4) !== end.slice(0, 4))}`;
}

function buildWeeklyReportContent(sourceProjects, anchor, config, completedOnly = true) {
  const items = weeklyReportItems(sourceProjects, anchor, config, completedOnly);
  const lines = [`${weeklyReportRangeLabel(anchor)} 周报${completedOnly ? "（已完成）" : "（全部排期）"}`];
  for (const stage of WEEKLY_REPORT_STAGES) {
    lines.push("", `${stage}：`);
    const stageItems = items.filter((item) => item.stage === stage);
    if (!stageItems.length) lines.push("无");
    else stageItems.forEach((item) => lines.push(`${item.account} & ${item.name}${!completedOnly && !item.completed ? "（待完成）" : ""}`));
  }
  return lines.join("\n");
}

async function copyPlainText(content) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(content);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = content;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("copy failed");
}

function openWeeklyReport() {
  const returnFocus = document.activeElement;
  let anchor = weeklyReportAnchor();
  let completedOnly = true;
  const dialog = document.createElement("dialog");
  dialog.className = "project-dialog weekly-report-dialog";
  dialog.setAttribute("aria-labelledby", "weeklyReportDialogTitle");
  dialog.innerHTML = `<div class="dialog-header"><div><p class="eyebrow">TL / WEEKLY REPORT</p><h2 id="weeklyReportDialogTitle">工作周报</h2></div><button type="button" class="icon-button" data-close aria-label="关闭"><i data-lucide="x"></i></button></div><div class="project-form-body"><div class="weekly-report-period"><button type="button" class="icon-button" data-report-previous aria-label="上一周"><i data-lucide="chevron-left"></i></button><p class="weekly-report-range" aria-live="polite"></p><button type="button" class="icon-button" data-report-next aria-label="下一周"><i data-lucide="chevron-right"></i></button><button type="button" class="text-button" data-report-current>本周</button></div><div class="segmented compact weekly-report-mode" role="tablist" aria-label="周报统计口径"><button type="button" class="segmented-button" role="tab" data-report-mode="completed">已完成</button><button type="button" class="segmented-button" role="tab" data-report-mode="all">全部排期</button></div><div class="weekly-report-sections"></div></div><footer class="dialog-actions"><button type="button" class="ghost-button" data-close>取消</button><button type="button" class="primary-button" data-copy><i data-lucide="copy"></i><span>复制周报</span></button></footer>`;
  const close = () => dialog.close();
  const reportBody = dialog.querySelector(".project-form-body");
  reportBody.before(dialog.querySelector(".weekly-report-period"));
  const renderReport = () => {
    const items = weeklyReportItems(projects, anchor, pricingProfiles(), completedOnly);
    dialog.querySelector(".weekly-report-range").textContent = `${weeklyReportRangeLabel(anchor)} · 周一至周日`;
    const current = isCurrentWeeklyReport(anchor);
    dialog.querySelector("[data-report-next]").disabled = false;
    dialog.querySelector("[data-report-current]").disabled = current;
    dialog.querySelectorAll("[data-report-mode]").forEach((button) => {
      const active = button.dataset.reportMode === (completedOnly ? "completed" : "all");
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
    const sections = dialog.querySelector(".weekly-report-sections");
    sections.replaceChildren();
    for (const stage of WEEKLY_REPORT_STAGES) {
      const section = document.createElement("section");
      const stageItems = items.filter((item) => item.stage === stage);
      section.innerHTML = `<div class="weekly-report-section-head"><h3>${stage}</h3><span>${stageItems.length} 项</span></div>`;
      if (!stageItems.length) {
        const empty = document.createElement("p");
        empty.className = "weekly-report-empty";
        empty.textContent = completedOnly ? "本周没有标记为已完成的事项" : "本周没有排期";
        section.append(empty);
      } else {
        stageItems.forEach((item) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "weekly-report-row";
          button.innerHTML = `<span><strong>${escapeHtml(item.account)}</strong><b>&amp;</b><strong>${escapeHtml(item.name)}</strong></span><small>${escapeHtml(formatDateWithWeekday(item.date))} · ${item.completed ? "已完成" : "待完成"}</small>`;
          button.onclick = () => { dialog.close(); openProjectDialog(item.project.id); };
          section.append(button);
        });
      }
      sections.append(section);
    }
  };
  dialog.querySelectorAll("[data-close]").forEach((button) => button.onclick = close);
  dialog.querySelectorAll("[data-report-mode]").forEach((button) => button.onclick = () => { completedOnly = button.dataset.reportMode === "completed"; renderReport(); });
  const changeReportWeek = (weeks) => {
    anchor = shiftWeeklyReportAnchor(anchor, weeks);
    if (isFutureWeeklyReport(anchor)) completedOnly = false;
    renderReport();
  };
  dialog.querySelector("[data-report-previous]").onclick = () => changeReportWeek(-1);
  dialog.querySelector("[data-report-next]").onclick = () => changeReportWeek(1);
  dialog.querySelector("[data-report-current]").onclick = () => { anchor = TODAY_ISO; renderReport(); };
  dialog.querySelector("[data-copy]").onclick = async () => {
    try { await copyPlainText(buildWeeklyReportContent(projects, anchor, pricingProfiles(), completedOnly)); showToast("周报已复制，可直接粘贴"); }
    catch { showToast("复制失败，请检查浏览器的剪贴板权限"); }
  };
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
  dialog.addEventListener("close", () => { dialog.remove(); returnFocus?.isConnected && returnFocus.focus({ preventScroll: true }); }, { once: true });
  document.body.append(dialog);
  wireTablistKeyboard(dialog.querySelector('[role="tablist"]'));
  renderReport();
  dialog.showModal();
  activateIcons();
}

function buildProjectTlContent(project) {
  const projectName = project.name
    .split("&")
    .map((part) => part.trim())
    .filter(Boolean)
    .join("&");
  const title = /(?:^|\s)TL$/i.test(projectName) ? projectName : `${projectName} TL`;
  const lines = STAGES.filter((stage) => project.milestones[stage.name]).map((stage) => {
    const [, month, day] = String(project.milestones[stage.name] || "").split("-");
    const date = `${Number(month)}.${Number(day)}`;
    return `${stage.name}：${date}`;
  });
  return [title, ...lines].join("\n");
}

async function copyProjectTlFromDialog() {
  const formData = new FormData(elements.projectForm);
  const name = String(formData.get("name") || "").trim();
  if (!name) {
    showToast("请先填写项目名称");
    elements.projectNameInput.focus();
    return;
  }

  const milestones = {};
  STAGES.forEach((stage) => {
    milestones[stage.name] = String(formData.get(stage.name) || "");
  });
  const content = buildProjectTlContent({ name, milestones });
  try {
    await copyPlainText(content);
    showToast(`已复制「${name}」TL，可直接粘贴`);
  } catch {
    showToast("复制失败，请检查浏览器的剪贴板权限");
  }
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function importChanges(incoming, existing) {
  const ids = new Set();
  for (const item of incoming) {
    if (typeof item.id !== "string" || !item.id.trim()) throw new Error("备份中有项目缺少编号。");
    if (ids.has(item.id)) throw new Error("备份含重复项目编号，请检查文件。");
    ids.add(item.id);
  }
  const old = new Map(existing.map(item => [item.id, item]));
  return incoming.map(item => ({ name: item.name, kind: !old.has(item.id) ? "新增" : projectFingerprint(item) === projectFingerprint(old.get(item.id)) ? "不变" : "更新" }))
    .concat(existing.filter(item => !ids.has(item.id)).map(item => ({ name: item.name, kind: "移除" })));
}

function previewProjectImport(incoming) {
  const changes = importChanges(incoming, projects);
  return new Promise(resolve => {
    const returnFocus=document.activeElement, focusEpoch=accountEpoch;
    const dialog = document.createElement("dialog");
    dialog.className = "project-dialog import-preview";
    dialog.setAttribute("aria-labelledby", "importPreviewTitle");
    dialog.innerHTML = `<form method="dialog"><header class="dialog-header"><h2 id="importPreviewTitle">导入备份预览</h2></header><div class="project-form-body"><p>确认后将以备份替换当前项目，并同步到云端。</p><p data-summary></p><ul data-changes></ul></div><footer class="dialog-actions"><button class="secondary-button" value="cancel">取消</button><button class="primary-button" value="apply">确认替换</button></footer></form>`;
    dialog.querySelector("[data-summary]").textContent = ["新增", "更新", "移除", "不变"].map(kind => `${kind} ${changes.filter(item => item.kind === kind).length}`).join(" · ");
    for (const item of changes) {
      const row = document.createElement("li");
      row.textContent = `${item.kind} · ${item.name}`;
      dialog.querySelector("[data-changes]").append(row);
    }
    dialog.addEventListener("close", () => { const accepted = dialog.returnValue === "apply"; dialog.remove(); restoreDialogFocus(returnFocus,focusEpoch); resolve(accepted); }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('[value="cancel"]').focus();
  });
}

async function importProjects(file) {
  if (!canEditProjects()) return;
  const epoch = accountEpoch;
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) { showToast("备份超过 5MB，请拆分后导入。"); return; }
    const payload = JSON.parse(await file.text());
    if (epoch !== accountEpoch) return;
    const imported = payload.projects || payload;
    if (!validateProjects(imported)) throw new Error("Invalid project shape");
    for (const project of imported) {
      for (const stage of STAGES) {
        const date = project.milestones[stage.name];
        if (date && (!Number.isFinite(Date.parse(`${date}T12:00:00Z`)) || new Date(`${date}T12:00:00Z`).toISOString().slice(0,10) !== date)) {
          showToast(`导入失败：「${project.name}」的${stage.name}日期无效`); return;
        }
      }
    }
    const before = JSON.stringify(projects);
    if (!await previewProjectImport(imported)) return;
    if (epoch !== accountEpoch || !canEditProjects()) return;
    if (before !== JSON.stringify(projects)) { showToast("预览期间项目已变化，请重新导入核对。"); return; }
    if (!createLocalRecoveryPoint("导入备份前")) { showToast("无法保存导入前备份，请检查浏览器存储空间后重试。"); return; }
    projects = imported.map(cloneProject);
    selected = null;
    saveProjects();
    render();
    showToast("已导入 JSON");
  } catch {
    showToast("导入失败：JSON 格式不匹配");
  } finally {
    elements.importFile.value = "";
  }
}

function removeProjectWithUndo(project) {
  if (!recycleProject(project)) { showToast("回收站保存失败，项目未删除，请检查本机存储空间"); return; }
  const epoch = accountEpoch;
  const account = activeAccountId;
  const saved = cloneProject(project);
  const index = projects.findIndex(item => item.id === project.id);
  projects = projects.filter(item => item.id !== project.id);
  if (selected?.projectId === project.id) selected = null;
  discardProjectDraft(`${account}:${project.id}`);
  saveProjects();
  render();
  let restored = false;
  showToast(`已删除「${project.name}」`, () => {
    if (restored || epoch !== accountEpoch || account !== activeAccountId || !canEditProjects()) return;
    if (projects.some(item => item.id === saved.id)) {
      showToast("项目已存在，未覆盖当前内容");
      return;
    }
    restored = true;
    projects.splice(Math.min(Math.max(index, 0), projects.length), 0, cloneProject(saved));
    saveProjects();
    render();
    showToast(`已恢复「${saved.name}」`);
  });
}

function toggleAllVisibleBulkProjects() {
  if (!bulkProjectMode) return;
  const visible = getVisibleProjects();
  const allSelected = visible.length > 0 && visible.every(project=>bulkSelectedProjectIds.has(project.id));
  visible.forEach(project=>allSelected ? bulkSelectedProjectIds.delete(project.id) : bulkSelectedProjectIds.add(project.id));
  renderProjectList();
  activateIcons();
}

function completeBulkProjects() {
  if (!canEditProjects()) return;
  const chosen = selectedBulkProjects().filter(project=>getProjectStageCount(project)>0);
  if (!chosen.length) { showToast("所选项目没有可标记的排期节点"); return; }
  if (!createLocalRecoveryPoint("批量完成前",projects)) { showToast("无法保存操作前备份，批量操作已取消"); return; }
  const epoch=accountEpoch,account=activeAccountId;
  const snapshots=chosen.map(project=>({id:project.id,completedMilestones:{...project.completedMilestones}}));
  const nextDone=!chosen.every(isProjectComplete);
  chosen.forEach(project=>{
    project.completedMilestones=normalizeCompletedMilestones(project.completedMilestones,project.milestones);
    getScheduledStages(project).forEach(stage=>{project.completedMilestones[stage.name]=nextDone;});
  });
  if(nextDone&&selected&&bulkSelectedProjectIds.has(selected.projectId))selected=null;
  if(!nextDone&&projectFilter==="done")projectFilter="active";
  bulkProjectMode=false;bulkSelectedProjectIds.clear();
  saveProjects({reason:nextDone?"批量标记完成":"批量恢复进行中"});render();
  showToast(`已${nextDone?"完成":"恢复"} ${chosen.length} 个项目`,()=>{
    if(epoch!==accountEpoch||account!==activeAccountId||!canEditProjects())return;
    const current=snapshots.map(snapshot=>projects.find(project=>project.id===snapshot.id));
    if(current.some(project=>!project)||current.some(project=>getScheduledStages(project).some(stage=>Boolean(project.completedMilestones?.[stage.name])!==nextDone))){showToast("部分项目已再次修改，未覆盖当前内容");return;}
    snapshots.forEach(snapshot=>{const project=projects.find(item=>item.id===snapshot.id);project.completedMilestones={...snapshot.completedMilestones};});
    saveProjects({reason:"撤销批量完成"});render();showToast("已撤销批量状态修改");
  });
}

function exportBulkProjects() {
  const chosen=selectedBulkProjects();
  if(!chosen.length)return;
  if(chosen.length>100){showToast("回收站一次最多保护 100 个项目，请缩小选择范围后再删除");return;}
  exportProjects(chosen,"-selected");
}

function deleteBulkProjects() {
  if (!canEditProjects()) return;
  const chosen=selectedBulkProjects();
  if(!chosen.length)return;
  if(!window.confirm(`删除选中的 ${chosen.length} 个项目？项目会进入本机回收站，并同步到云端。`))return;
  if(!createLocalRecoveryPoint("批量删除前",projects)){showToast("无法保存删除前备份，批量删除已取消");return;}
  if(!recycleProjectsBatch(chosen)){showToast("回收站保存失败，项目未删除，请检查本机存储空间");return;}
  const epoch=accountEpoch,account=activeAccountId;
  const saved=chosen.map(project=>({project:cloneProject(project),index:projects.findIndex(item=>item.id===project.id)})).sort((a,b)=>a.index-b.index);
  const ids=new Set(saved.map(item=>item.project.id));
  projects=projects.filter(project=>!ids.has(project.id));
  if(selected&&ids.has(selected.projectId))selected=null;
  saved.forEach(item=>discardProjectDraft(`${account}:${item.project.id}`));
  bulkProjectMode=false;bulkSelectedProjectIds.clear();
  saveProjects({reason:"批量删除"});render();
  showToast(`已删除 ${saved.length} 个项目`,()=>{
    if(epoch!==accountEpoch||account!==activeAccountId||!canEditProjects())return;
    if(saved.some(item=>projects.some(project=>project.id===item.project.id))){showToast("部分项目已重新出现，未覆盖当前内容");return;}
    saved.forEach(item=>projects.splice(Math.min(Math.max(item.index,0),projects.length),0,cloneProject(item.project)));
    saveProjects({reason:"撤销批量删除"});render();showToast(`已恢复 ${saved.length} 个项目`);
  });
}

function deleteSelectedProject() {
  if (!canEditProjects()) return;
  if (!selected) return;
  const project = projects.find((item) => item.id === selected.projectId);
  if (!project) return;
  if (!window.confirm(`删除「${project.name}」？`)) return;
  removeProjectWithUndo(project);
}

function deleteEditingProject() {
  if (!canEditProjects()) return;
  if (!editingProjectId) return;
  const project = projects.find((item) => item.id === editingProjectId);
  if (!project) return;
  if (!window.confirm(`删除「${project.name}」？这个操作会同步到云端。`)) return;
  editingProjectId = null;
  elements.projectDialog.close();
  removeProjectWithUndo(project);
}

function resetToDefaults() {
  if (!canEditProjects()) return;
  if (!window.confirm("重新读取云端排期？本机内容会先备份，不会上传或覆盖云端。")) return;
  loadCloudProjects({ manual: true, authoritative: true });
}

function applyViewSelection(view) {
  if (!elements.views[view]) view = "calendar";
  currentView = view;
  elements.viewButtons.forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  Object.entries(elements.views).forEach(([key, node]) => {
    node?.classList.toggle("active", key === view);
  });
  setMobilePage(view === "calendar" ? "plan" : view);
  elements.appShell?.classList.toggle("showing-performance", view === "performance");
}

let viewNavigationAnimation = null;
function switchView(view) {
  if (!elements.views[view]) view = "calendar";
  const previousView = currentView;
  const workspace=document.querySelector(".workspace"), changed=currentView!==view;
  if(changed)viewScrollPositions.set(currentView,{page:window.scrollY,workspace:workspace.scrollTop});
  applyViewSelection(view);
  if(changed)saveViewPreferences();
  render();
  if (changed) {
    viewNavigationAnimation?.cancel();
    workspace.classList?.remove("view-navigation-moving");
    const content = elements.views[view];
    if (content?.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const order = ["calendar", "projects", "timeline", "conflicts", "performance"];
      const steps = order.indexOf(view) - order.indexOf(previousView);
      const direction = Math.sign(steps);
      const travel = 260;
      const blur = 5;
      const duration = 460;
      workspace.classList.add("view-navigation-moving");
      // All destinations share the same motion; tab order controls direction only.
      viewNavigationAnimation = content.animate(
        [{ opacity: 0.45, transform: `translateX(${direction * travel}px)`, filter: `blur(${blur}px)` },
          { opacity: 0.92, transform: `translateX(${direction * travel * 0.26}px)`, filter: `blur(${blur * 0.35}px)`, offset: 0.45 },
          { opacity: 1, transform: "translateX(0)", filter: "blur(0px)" }],
        { duration, easing: "cubic-bezier(.22,1,.36,1)" }
      );
      const animation = viewNavigationAnimation;
      animation.finished?.catch(() => {}).finally(() => {
        if (viewNavigationAnimation === animation) workspace.classList.remove("view-navigation-moving");
      });
    }
  }
  if(changed)requestAnimationFrame(()=>{
    const position=viewScrollPositions.get(view)||{page:0,workspace:0};
    workspace.scrollTop=position.workspace;window.scrollTo({top:position.page,behavior:"auto"});
  });
}

function keyboardViewport(viewport, layoutHeight, editing) {
  if (!viewport || !editing || viewport.scale > 1.05 || layoutHeight - viewport.height < 120) return null;
  return { top: Math.max(0,viewport.offsetTop), height: Math.max(180,viewport.height) };
}

function tablistTargetIndex(currentIndex, count, key) {
  if (!count || currentIndex < 0) return -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowRight") return (currentIndex + 1) % count;
  if (key === "ArrowLeft") return (currentIndex - 1 + count) % count;
  return -1;
}

function wireTablistKeyboard(tablist) {
  tablist.addEventListener("keydown", (event) => {
    if (!event.target.matches('[role="tab"]')) return;
    const tabs = [...tablist.querySelectorAll('[role="tab"]')]
      .filter((tab) => !tab.disabled && !tab.hidden);
    const nextIndex = tablistTargetIndex(tabs.indexOf(event.target), tabs.length, event.key);
    if (nextIndex < 0) return;
    event.preventDefault();
    tabs[nextIndex].focus({ preventScroll: true });
    tabs[nextIndex].click();
  });
}

function updateKeyboardViewport() {
  const active=document.activeElement;
  const editing=Boolean(active?.closest?.('dialog[open]') && active.matches('input,textarea,select'));
  const bounds=keyboardViewport(window.visualViewport,window.innerHeight,editing);
  document.documentElement.classList.toggle('keyboard-visible',Boolean(bounds));
  if(bounds) {
    document.documentElement.style.setProperty('--keyboard-top',`${bounds.top}px`);
    document.documentElement.style.setProperty('--keyboard-height',`${bounds.height}px`);
  }
}

function refreshCurrentDate(now = new Date()) {
  const next = dateToIso(now);
  if (next === TODAY_ISO) return false;
  const previousPerformanceMonth = TODAY_ISO.slice(0, 7);
  TODAY_ISO = next;
  if (performanceMonth === previousPerformanceMonth) performanceMonth = TODAY_ISO.slice(0, 7);
  render();
  return true;
}

function selectCalendarMode(mode) {
  calendarMode = ["week", "agenda"].includes(mode) ? mode : "month";
  if (calendarMode === "week") selectedCalendarDate = TODAY_ISO;
  if (calendarMode === "month" || calendarMode === "week") {
    calendarMonthAnchor = startOfMonthIso(selectedCalendarDate);
  }
  saveViewPreferences();
  render();
}

function jumpToToday() {
  refreshCurrentDate();
  selectedCalendarDate = TODAY_ISO;
  calendarMonthAnchor = startOfMonthIso(TODAY_ISO);
  if (isMobileLayout() && calendarMode === "agenda") calendarMode = "month";
  if (isMobileLayout()) setMobilePage("plan");
  switchView("calendar");
  requestAnimationFrame(() => {
    const todayCell = document.querySelector(`[data-date="${TODAY_ISO}"]`);
    if (!todayCell) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    todayCell.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center", inline: "center" });
    if (reduced) return;
    todayCell.animate(
      [{ boxShadow: "inset 0 0 0 4px rgba(40, 124, 142, 0.62)" }, { boxShadow: "inset 0 0 0 2px rgba(40, 124, 142, 1)" }],
      { duration: 680, easing: "ease-out" }
    );
  });
}

function wireEvents() {
  document.querySelectorAll('[role="tablist"]').forEach(wireTablistKeyboard);
  document.querySelector("#accountGateButton")?.addEventListener("click", (event) => {
    event.stopPropagation();
    if (activeAccountId) loadCloudProjects();
    else setAccountPopoverOpen(true);
  });
  elements.viewButtons.forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view));
  });

  elements.mobilePageButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const target = button.dataset.mobilePage;
      switchView(target === "plan" ? "calendar" : target);
    });
  });

  elements.calendarModeButtons.forEach((button) => {
    button.addEventListener("click", (event) => {
      refreshCurrentDate();
      const previousMode = calendarMode;
      selectCalendarMode(button.dataset.calendarMode);
      if (event.detail > 0 && previousMode !== calendarMode) {
        const modes = ["month", "week", "agenda"];
        animateCalendarNavigation(modes.indexOf(calendarMode) - modes.indexOf(previousMode));
      }
    });
  });
  elements.previousMonthButton?.addEventListener("click", (event) => {
    changeCalendarMonth(-1);
    if (event.detail > 0) animateCalendarNavigation(-1);
  });
  elements.nextMonthButton?.addEventListener("click", (event) => {
    changeCalendarMonth(1);
    if (event.detail > 0) animateCalendarNavigation(1);
  });

  elements.projectFilterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      projectFilter = button.dataset.projectFilter || "all";
      if(bulkProjectMode)bulkSelectedProjectIds.clear();
      saveViewPreferences();
      render();
    });
  });

  elements.projectSearch.addEventListener("input", (event) => {
    projectSearchTerm = event.target.value;
    if(bulkProjectMode)bulkSelectedProjectIds.clear();
    renderProjectList();
    activateIcons();
  });
  elements.projectSort.addEventListener("change", (event) => {
    projectSort = event.target.value;
    saveViewPreferences();
    render();
  });

  elements.inspectorDate.addEventListener("change", (event) => {
    if (!selected || !event.target.value) return;
    moveMilestone(selected.projectId, selected.stage, event.target.value);
  });

  elements.moveEarlierButton.addEventListener("click", () => shiftSelected(-1));
  elements.moveLaterButton.addEventListener("click", () => shiftSelected(1));
  elements.editProjectButton.addEventListener("click", () => {
    if (selected) openProjectDialog(selected.projectId);
  });
  elements.bulkProjectToggle?.addEventListener("click",()=>{
    if(!canEditProjects())return;
    setBulkProjectMode(!bulkProjectMode);
  });
  elements.bulkSelectVisible?.addEventListener("click",toggleAllVisibleBulkProjects);
  elements.bulkCompleteProjects?.addEventListener("click",completeBulkProjects);
  elements.bulkExportProjects?.addEventListener("click",exportBulkProjects);
  elements.bulkDeleteProjects?.addEventListener("click",deleteBulkProjects);
  elements.addProjectButton.addEventListener("click", () => openProjectDialog());
  elements.quickAddButton.addEventListener("click", () => openProjectDialog());
  elements.smartPasteInput?.addEventListener("input", queueSmartScheduleParse);
  elements.parseScheduleButton?.addEventListener("click", () => applySmartSchedule({ showConfirmation: true }));
  document.querySelector("#showOptionalStages").onclick=()=>{elements.projectDateFields.querySelectorAll('[hidden]').forEach(node=>node.hidden=false);document.querySelector("#showOptionalStages").hidden=true;};
  elements.closeDialogButton.addEventListener("click", requestCloseProjectDialog);
  elements.cancelDialogButton.addEventListener("click", requestCloseProjectDialog);
  elements.projectDialog.addEventListener("cancel",event=>{event.preventDefault();requestCloseProjectDialog();});
  document.querySelector("#keepEditingProject").onclick=()=>{document.querySelector("#projectUnsaved").hidden=true;elements.projectNameInput.focus();};
  document.querySelector("#discardProjectChanges").onclick=()=>{discardProjectDraft(projectDraftKey());elements.projectDialog.close();};
  document.querySelector("#saveProjectDraft").onclick=()=>{
    if(!storeProjectDraft(projectDraftKey(),projectEditorState())) {showToast("草稿保存失败，请保持窗口并检查浏览器存储空间");return;}
    elements.projectDialog.close();showToast("草稿已保存在本机，30 天内可恢复");
  };
  document.querySelector("#restoreProjectDraft").onclick=()=>{
    const draft=readProjectDraft(projectDraftKey());if(!draft)return;
    const currentProject=projects.find(project=>project.id===editingProjectId);
    const currentFingerprint=currentProject?projectFingerprint(currentProject):null;
    if(draft.base!==currentFingerprint && !window.confirm("项目已在草稿保存后发生变化。恢复草稿只会填入表单，请核对后再保存。继续恢复？"))return;
    draft.fields.forEach(field=>{const input=elements.projectForm.elements[field.name];if(input){input.value=field.value;if(input.type==="checkbox")input.checked=field.checked;if(input.type==="date"&&input.value)input.parentElement.hidden=false;}});
    selectedProjectColor=draft.color;renderColorSwatches();renderDialogSequenceWarning();
    elements.projectNameInput.dispatchEvent(new Event("input",{bubbles:true}));
    document.querySelector("#projectDraftNotice").hidden=true;
  };
  document.querySelector("#duplicateProjectTemplate").onclick=openTemplateOptions;
  const applySidebarState = collapsed => {
    elements.appShell.classList.toggle("sidebar-collapsed",collapsed);
    const button=document.querySelector("#sidebarToggle");button.setAttribute("aria-expanded",String(!collapsed));
    button.setAttribute("aria-label",collapsed?"展开项目概览":"收起项目概览");button.title=button.getAttribute("aria-label");
  };
  try { applySidebarState(localStorage.getItem("tl-overview-collapsed") === "true"); } catch { applySidebarState(false); }
  document.querySelector("#sidebarToggle").onclick=()=>{
    const collapsed=!elements.appShell.classList.contains("sidebar-collapsed");
    applySidebarState(collapsed);
    try { localStorage.setItem("tl-overview-collapsed",String(collapsed)); } catch { /* Storage may be disabled. */ }
    window.dispatchEvent(new Event("resize"));
  };
  elements.projectDialog.addEventListener("close", () => {
    if(elements.projectDialog.open)return;
    window.clearTimeout(smartParseTimer);
    editingProjectId = null;
    if(editorReturnFocus?.isConnected)editorReturnFocus.focus({preventScroll:true});
  });
  elements.projectForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const key=projectDraftKey();
    if (saveProjectFromForm()) {discardProjectDraft(key);elements.projectDialog.close();}
  });
  elements.copyProjectTlButton.addEventListener("click", copyProjectTlFromDialog);
  elements.deleteProjectFromDialogButton.addEventListener("click", deleteEditingProject);
  elements.deleteProjectButton.addEventListener("click", deleteSelectedProject);
  elements.weeklyReportButton.addEventListener("click", openWeeklyReport);
  document.querySelector('#adminConsoleButton')?.addEventListener('click', () => {
    setDataMenuOpen(false);
    if (!syncState.user || !syncState.client) {
      setAccountPopoverOpen(true);
      showToast('请先登录管理员账号');
      return;
    }
    window.TLAdmin.open({client: syncState.client, userId: syncState.user.id,
      isCurrent: id => syncState.user?.id === id, icons: activateIcons});
  });
  elements.todayButton.addEventListener("click", jumpToToday);
  elements.themeButton?.addEventListener("click", toggleTheme);
  elements.dataMenuButton?.addEventListener("click", () => {
    setAccountPopoverOpen(false);
    toggleDataMenu();
  });
  elements.exportButton.addEventListener("click", () => {
    setDataMenuOpen(false);
    exportProjects();
  });
  elements.exportCsvButton.addEventListener("click", () => {
    setDataMenuOpen(false);
    exportProjectsCsv();
  });
  elements.importButton.addEventListener("click", () => {
    setDataMenuOpen(false);
    elements.importFile.click();
  });
  elements.importFile.addEventListener("change", (event) => importProjects(event.target.files[0]));
  elements.avatarButton.addEventListener("click", () => {
    setDataMenuOpen(false);
    toggleAccountPopover();
  });
  elements.accountBackdrop?.addEventListener("click", () => setAccountPopoverOpen(false));
  elements.closeAccountPopoverButton?.addEventListener("click", () => setAccountPopoverOpen(false));
  elements.accountPopover?.addEventListener("keydown", trapAccountPopoverFocus);
  document.addEventListener("click", (event) => {
    const path = event.composedPath();
    if (!path.includes(elements.accountMenu)) setAccountPopoverOpen(false);
    if (!path.includes(elements.dataMenu)) setDataMenuOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      setAccountPopoverOpen(false);
      setDataMenuOpen(false);
    }
  });
  elements.syncAuthModeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setSyncAuthMode(button.dataset.syncMode);
      activateIcons();
    });
  });
  window.addEventListener("beforeunload",event=>{
    const edited=elements.projectDialog.open&&JSON.stringify(projectEditorState())!==editorBaseline;
    const pending=Boolean(activeAccountId && (dirtyProjectIds.size || syncState.saving || syncState.restoring));
    if(edited || pending){event.preventDefault();event.returnValue="";}
  });

  document.querySelector("#performanceMonth").addEventListener("change", (event) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) return;
    performanceMonth = event.target.value;
    renderPerformance();
    activateIcons();
  });
  [["#performancePrevious", -1], ["#performanceNext", 1]].forEach(([selector, offset]) => {
    document.querySelector(selector).addEventListener("click", () => {
      performanceMonth = TLPerformance.cycle(performanceMonth, offset).last.slice(0, 7);
      renderPerformance();
      activateIcons();
    });
  });
  document.querySelectorAll("[data-performance-detail]").forEach((button) => {
    button.addEventListener("click", () => {
      performanceDetail = button.dataset.performanceDetail;
      renderPerformance();
      activateIcons();
    });
  });
  elements.syncLoginForm.addEventListener("submit", submitPasswordAuth);
  elements.syncResetPasswordButton.addEventListener("click", sendPasswordReset);
  elements.syncPasswordUpdateForm.addEventListener("submit", updateCloudPassword);
  elements.syncNowButton.addEventListener("click", () => saveCloudProjects({ reason: "manual" }));
  elements.syncRefreshButton.addEventListener("click", () => loadCloudProjects({ manual: true }));
  elements.syncHistoryButton?.addEventListener("click", openHistoryDialog);
  elements.syncLogoutButton.addEventListener("click", signOutCloud);
  elements.closeHistoryDialogButton?.addEventListener("click", () => elements.historyDialog.close());
  elements.historyDialog?.addEventListener("click", (event) => {
    if (event.target === elements.historyDialog) elements.historyDialog.close();
  });
  elements.historyDialog?.addEventListener("close", () => {
    const target=historyReturnFocus;historyReturnFocus=null;
    restoreDialogFocus(target);
  });
  window.addEventListener("focus", () => { refreshCurrentDate(); loadCloudProjects({ preferNewer: true }); });
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible")refreshCurrentDate(); });
  window.setInterval(() => { if(document.visibilityState === "visible")refreshCurrentDate(); },60000);
  window.addEventListener("online", () => {
    syncRetryCount = 0;
    renderSyncPanel();
    loadCloudProjects({ preferNewer: true });
  });
  window.addEventListener("offline", () => renderSyncPanel());
  let keyboardFrame;
  const scheduleKeyboardLayout=()=>{
    cancelAnimationFrame(keyboardFrame);
    keyboardFrame=requestAnimationFrame(updateKeyboardViewport);
  };
  window.visualViewport?.addEventListener("resize",scheduleKeyboardLayout);
  window.visualViewport?.addEventListener("scroll",scheduleKeyboardLayout);
  document.addEventListener("focusin",scheduleKeyboardLayout);
  document.addEventListener("focusout",scheduleKeyboardLayout);
  window.addEventListener("resize", () => {
    if (!elements.accountPopover.classList.contains("hidden")) positionAccountPopover();
  });
  setMobilePage(mobilePage);
}

function updateRefreshBlocker() {
  if (syncState.restoring) return "正在恢复版本，请完成后再更新";
  if (document.querySelector("dialog[open]")) return "请先保存或关闭当前窗口，再更新";
  if (activeAccountId && (dirtyProjectIds.size || syncState.saving)) return "排期尚未同步完成，请稍后再更新";
  if (!navigator.onLine) return "当前离线，请联网后再更新";
  return "";
}

function showAppUpdate() {
  if (document.querySelector("#appUpdateNotice")) return;
  const notice = document.createElement("section");
  notice.id = "appUpdateNotice";
  notice.className = "app-update-notice";
  notice.setAttribute("aria-label", "网站更新");
  notice.innerHTML = '<p role="status">新版本已准备好</p><button type="button" class="ghost-button" data-later>稍后</button><button type="button" class="primary-button" data-refresh>更新</button>';
  notice.querySelector("[data-later]").onclick = () => notice.remove();
  notice.querySelector("[data-refresh]").onclick = () => {
    const blocker = updateRefreshBlocker();
    if (blocker) { notice.querySelector("p").textContent = blocker; return; }
    window.location.reload();
  };
  document.body.append(notice);
}

updateThemeControls();
systemThemeQuery.addEventListener?.("change", () => {
  if (!document.documentElement.dataset.theme) {
    updateThemeControls();
    activateIcons();
  }
});
wireEvents();
render();
initCloudSync();

if ("serviceWorker" in navigator && window.location.protocol === "https:") {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) showAppUpdate();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("Offline support unavailable", error);
    });
  });
}
