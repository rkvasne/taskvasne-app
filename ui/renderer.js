/* global AbortController, CSS, fetch, clearTimeout, navigator, performance, localStorage */

// Configuration Constants
const AUTO_REFRESH_INTERVAL = 5000;
const ANIMATION_DURATION = 260;
const PINNED_STORAGE_KEY = 'taskvasne_pinned_apps';

// Uniform Monochrome SVG Icons (1.75 stroke)
const ICONS = {
    chevronRight:
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>',
    starFilled:
        '<svg class="pin-indicator-svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>',
    ghost: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a5 5 0 0 0-5 5v14l3-2 2 2 2-2 3 2V7a5 5 0 0 0-5-5z"></path><circle cx="9" cy="9" r="1"></circle><circle cx="15" cy="9" r="1"></circle></svg>',
    stop: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"></rect></svg>',
    more: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="1.5"></circle><circle cx="12" cy="5" r="1.5"></circle><circle cx="12" cy="19" r="1.5"></circle></svg>',
    alertTriangle:
        '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    searchEmpty:
        '<svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>',
    folderHint:
        '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-bottom: 8px"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path><line x1="9" y1="14" x2="15" y2="14"></line></svg>'
};

const listElement = document.getElementById('port-list');
const refreshBtn = document.getElementById('refresh');
const aboutBtn = document.getElementById('about');
const quitBtn = document.getElementById('quit');
const aboutModal = document.getElementById('about-modal');
const closeAboutBtn = document.getElementById('close-about');
const closeAboutXBtn = document.getElementById('close-about-x');
const confirmModal = document.getElementById('confirm-modal');
const confirmTitleEl = document.getElementById('confirm-modal-title');
const confirmMsgEl = document.getElementById('confirm-modal-msg');
const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
const confirmOkBtn = document.getElementById('confirm-ok-btn');
const toastContainer = document.getElementById('toast-container');
const exportWrapper = document.getElementById('export-wrapper');
const portStateFilters = document.getElementById('port-state-filters');
const categoryFilters = document.getElementById('category-filters');
const tableHeader = document.getElementById('table-header');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');
const btnKillDev = document.getElementById('btn-kill-dev');
const devCountLabel = document.getElementById('dev-count-label');
const btnKillOrphans = document.getElementById('btn-kill-orphans');
const orphanCountLabel = document.getElementById('orphan-count-label');
const mainTabs = document.getElementById('main-tabs');
const tabPortsCount = document.getElementById('tab-ports-count');
const portsView = document.getElementById('ports-view');
const unlockerView = document.getElementById('unlocker-view');
const unlockerPathInput = document.getElementById('unlocker-path-input');
const btnInspectPath = document.getElementById('btn-inspect-path');
const btnPastePath = document.getElementById('btn-paste-path');
const clearUnlockerPath = document.getElementById('clear-unlocker-path');
const unlockerActionBar = document.getElementById('unlocker-action-bar');
const unlockerStatusMsg = document.getElementById('unlocker-status-msg');
const btnReleaseAll = document.getElementById('btn-release-all');
const lockedListElement = document.getElementById('locked-list');
const btnToggleExplorerMenu = document.getElementById('btn-toggle-explorer-menu');
const explorerMenuLabel = document.getElementById('explorer-menu-label');
const statusBar = document.getElementById('status-bar');
const statusBarSummary = document.getElementById('status-bar-summary');
const statusTcpCount = document.getElementById('status-tcp-count');
const statusUdpCount = document.getElementById('status-udp-count');

let allProcesses = [];
let cachedAllGroups = [];
let activeTab = 'ports-view';
let activePortFilter = 'all';
let activeCategory = 'all';
let searchQuery = '';
let sortBy = 'smart';
let sortDir = 'desc';
let currentLockedPath = '';
let currentLockedProcesses = [];
let explorerMenuRegistered = false;
let isLoadingProcesses = false;
let portsChangedTimer = null;
let lastFocusRefreshAt = 0;

// Accessible Modal State
let activeModal = null;
let lastFocusedBeforeModal = null;
let pendingConfirmResolve = null;

const expandedGroups = new Set();
const healthStatusCache = new Map();
const inFlightProbes = new Set();
const PROBE_TTL_MS = 4500;

// ==========================================================================
// Helpers: Storage, Sanitização, Toasts & Modais Acessíveis
// ==========================================================================

function loadPinnedApps() {
    try {
        const raw = localStorage.getItem(PINNED_STORAGE_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(arr) ? arr : []);
    } catch {
        return new Set();
    }
}

function savePinnedApps(set) {
    try {
        localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify([...set]));
    } catch {
        // Ignore storage quota errors
    }
}

const pinnedApps = loadPinnedApps();

function togglePinApp(groupKey) {
    if (!groupKey) return;
    const wasPinned = pinnedApps.has(groupKey);
    if (wasPinned) {
        pinnedApps.delete(groupKey);
    } else {
        pinnedApps.add(groupKey);
    }
    savePinnedApps(pinnedApps);
    syncGroupsCache();
    renderFilteredProcesses();
    showToast(wasPinned ? 'App desafixado' : 'App fixado no topo', 'info');
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isSafeDataImage(src) {
    return typeof src === 'string' && /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(src);
}

/**
 * Displays a non-blocking accessible inline toast notification
 * @param {string} message
 * @param {'info'|'success'|'warn'|'error'} [type='info']
 */
function showToast(message, type = 'info') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);

    while (toastContainer.children.length > 3) {
        toastContainer.firstChild.remove();
    }

    setTimeout(() => {
        toast.remove();
    }, 3000);
}

function getFocusableElements(container) {
    if (!container) return [];
    return [
        ...container.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
    ].filter(el => el.offsetParent !== null);
}

function openModal(modal, triggerEl = null) {
    if (!modal) return;
    if (activeModal && activeModal !== modal) {
        closeModal(activeModal);
    }
    lastFocusedBeforeModal = triggerEl || document.activeElement;
    activeModal = modal;
    modal.classList.remove('hidden');
    const focusables = getFocusableElements(modal);
    if (focusables.length > 0) {
        focusables[0].focus();
    }
}

function closeModal(modal) {
    if (!modal) return;
    modal.classList.add('hidden');
    if (activeModal === modal) {
        activeModal = null;
    }
    if (modal === confirmModal && pendingConfirmResolve) {
        const resolve = pendingConfirmResolve;
        pendingConfirmResolve = null;
        resolve(false);
    }
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
        lastFocusedBeforeModal.focus();
    }
    lastFocusedBeforeModal = null;
}

/**
 * Accessible inline dark confirmation dialog (replaces window.confirm)
 * @param {{ title?: string, message: string, confirmLabel?: string }} opts
 * @returns {Promise<boolean>}
 */
function showConfirm({ title = 'Confirmar ação', message, confirmLabel = 'Confirmar' }) {
    if (!confirmModal || !confirmTitleEl || !confirmMsgEl || !confirmOkBtn) {
        return Promise.resolve(true);
    }
    if (pendingConfirmResolve) {
        const prev = pendingConfirmResolve;
        pendingConfirmResolve = null;
        prev(false);
    }
    confirmTitleEl.textContent = title;
    confirmMsgEl.textContent = message;
    confirmOkBtn.textContent = confirmLabel;

    return new Promise(resolve => {
        pendingConfirmResolve = resolve;
        openModal(confirmModal, document.activeElement);
    });
}

if (confirmCancelBtn) {
    confirmCancelBtn.addEventListener('click', () => closeModal(confirmModal));
}
if (confirmOkBtn) {
    confirmOkBtn.addEventListener('click', () => {
        const resolve = pendingConfirmResolve;
        pendingConfirmResolve = null;
        closeModal(confirmModal);
        if (resolve) resolve(true);
    });
}
if (confirmModal) {
    confirmModal.addEventListener('click', e => {
        if (e.target === confirmModal) closeModal(confirmModal);
    });
}

// ==========================================================================
// Navegação por Abas (ARIA Tablist + Ctrl+1/2 + Setas)
// ==========================================================================

function switchTab(target) {
    if (!mainTabs) return;
    activeTab = target;

    mainTabs.querySelectorAll('.tab-btn').forEach(b => {
        const isActive = b.dataset.tab === target;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-selected', String(isActive));
        b.setAttribute('tabindex', isActive ? '0' : '-1');
    });

    const isPorts = target === 'ports-view';
    portsView.classList.toggle('hidden', !isPorts);
    unlockerView.classList.toggle('hidden', isPorts);

    if (exportWrapper) exportWrapper.classList.toggle('hidden', !isPorts);
    if (statusBar) statusBar.classList.toggle('hidden', !isPorts);

    if (!isPorts && unlockerPathInput) {
        unlockerPathInput.focus();
    }
}

if (mainTabs) {
    const tabBtns = [...mainTabs.querySelectorAll('.tab-btn')];
    tabBtns.forEach((btn, idx) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
        btn.addEventListener('keydown', e => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const nextIdx =
                    e.key === 'ArrowRight'
                        ? (idx + 1) % tabBtns.length
                        : (idx - 1 + tabBtns.length) % tabBtns.length;
                tabBtns[nextIdx].focus();
                switchTab(tabBtns[nextIdx].dataset.tab);
            }
        });
    });
}

// ==========================================================================
// Filtros (Portas + Categorias + Busca + Ordenação)
// ==========================================================================

if (portStateFilters) {
    portStateFilters.querySelectorAll('.port-seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            portStateFilters.querySelectorAll('.port-seg-btn').forEach(b => {
                b.classList.remove('active');
                b.setAttribute('aria-pressed', 'false');
            });
            btn.classList.add('active');
            btn.setAttribute('aria-pressed', 'true');
            activePortFilter = btn.dataset.portFilter || 'all';
            updateFilterCounts();
            renderFilteredProcesses();
        });
    });
}

if (categoryFilters) {
    categoryFilters.querySelectorAll('.filter-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            categoryFilters.querySelectorAll('.filter-pill').forEach(p => {
                p.classList.remove('active');
                p.setAttribute('aria-pressed', 'false');
            });
            pill.classList.add('active');
            pill.setAttribute('aria-pressed', 'true');
            activeCategory = pill.dataset.category || 'all';
            renderFilteredProcesses();
        });
    });

    categoryFilters.addEventListener(
        'wheel',
        e => {
            if (e.deltaY !== 0) {
                e.preventDefault();
                categoryFilters.scrollLeft += e.deltaY;
            }
        },
        { passive: false }
    );
}

function resetAllFilters() {
    activePortFilter = 'all';
    activeCategory = 'all';
    searchQuery = '';
    if (searchInput) searchInput.value = '';
    if (clearSearchBtn) clearSearchBtn.classList.add('hidden');

    if (portStateFilters) {
        portStateFilters.querySelectorAll('.port-seg-btn').forEach(b => {
            const isAll = b.dataset.portFilter === 'all';
            b.classList.toggle('active', isAll);
            b.setAttribute('aria-pressed', String(isAll));
        });
    }
    if (categoryFilters) {
        categoryFilters.querySelectorAll('.filter-pill').forEach(p => {
            const isAll = p.dataset.category === 'all';
            p.classList.toggle('active', isAll);
            p.setAttribute('aria-pressed', String(isAll));
        });
    }
    updateFilterCounts();
    renderFilteredProcesses();
}

function updateSortIndicators() {
    if (!tableHeader) return;
    tableHeader.querySelectorAll('.th-col.sortable').forEach(col => {
        const key = col.dataset.sort;
        const arrow = col.querySelector('.sort-arrow');
        if (key === sortBy) {
            col.classList.add('sorted');
            col.setAttribute('aria-sort', sortDir === 'asc' ? 'ascending' : 'descending');
            if (arrow) arrow.textContent = sortDir === 'asc' ? '▲' : '▼';
        } else {
            col.classList.remove('sorted');
            col.setAttribute('aria-sort', 'none');
            if (arrow) arrow.textContent = '';
        }
    });
}

if (tableHeader) {
    tableHeader.querySelectorAll('.th-col.sortable').forEach(col => {
        col.addEventListener('click', () => {
            const key = col.dataset.sort;
            if (!key) return;
            if (sortBy === key) {
                sortDir = sortDir === 'asc' ? 'desc' : 'asc';
            } else {
                sortBy = key;
                sortDir = key === 'name' || key === 'port' ? 'asc' : 'desc';
            }
            updateSortIndicators();
            renderFilteredProcesses();
        });
    });
}

if (searchInput) {
    searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value.trim();
        if (clearSearchBtn) {
            clearSearchBtn.classList.toggle('hidden', searchQuery.length === 0);
        }
        renderFilteredProcesses();
    });

    searchInput.addEventListener('keydown', e => {
        if (e.key === 'Escape' && searchQuery) {
            e.stopPropagation();
            searchInput.value = '';
            searchQuery = '';
            if (clearSearchBtn) clearSearchBtn.classList.add('hidden');
            renderFilteredProcesses();
        } else if (e.key === 'ArrowDown' && listElement) {
            const firstRow = listElement.querySelector('.port-item');
            if (firstRow) {
                e.preventDefault();
                focusRowPrimaryControl(firstRow);
            }
        }
    });
}

function focusRowPrimaryControl(row) {
    if (!row) return;
    const target =
        row.querySelector('.process-name-btn') ||
        row.querySelector('.group-chevron') ||
        row.querySelector('.port-copy-btn') ||
        row.querySelector('.kill-btn') ||
        row.querySelector('button');
    if (target) {
        target.focus();
        row.scrollIntoView({ block: 'nearest' });
    }
}

if (listElement) {
    listElement.addEventListener('keydown', e => {
        const currentRow = e.target.closest('.port-item');
        if (!currentRow) return;

        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const rows = [...listElement.querySelectorAll('.port-item')];
            const idx = rows.indexOf(currentRow);
            if (e.key === 'ArrowDown' && idx < rows.length - 1) {
                focusRowPrimaryControl(rows[idx + 1]);
            } else if (e.key === 'ArrowUp') {
                if (idx > 0) {
                    focusRowPrimaryControl(rows[idx - 1]);
                } else if (searchInput) {
                    searchInput.focus();
                }
            }
        } else if (e.key === 'ArrowRight') {
            const chevron = currentRow.querySelector('.group-chevron');
            if (chevron && chevron.getAttribute('aria-expanded') === 'false') {
                e.preventDefault();
                chevron.click();
            }
        } else if (e.key === 'ArrowLeft') {
            const chevron = currentRow.querySelector('.group-chevron');
            if (chevron && chevron.getAttribute('aria-expanded') === 'true') {
                e.preventDefault();
                chevron.click();
            } else if (currentRow.classList.contains('child-item')) {
                const groupWrap = currentRow.closest('.group-children');
                const parentRow = groupWrap ? groupWrap.previousElementSibling : null;
                if (parentRow && parentRow.classList.contains('port-item')) {
                    e.preventDefault();
                    focusRowPrimaryControl(parentRow);
                }
            }
        } else if (e.key === 'Delete') {
            const killBtn = currentRow.querySelector('.kill-btn');
            if (killBtn) {
                e.preventDefault();
                killBtn.click();
            }
        }
    });
}

if (clearSearchBtn) {
    clearSearchBtn.addEventListener('click', () => {
        if (searchInput) {
            searchInput.value = '';
            searchInput.focus();
        }
        searchQuery = '';
        clearSearchBtn.classList.add('hidden');
        renderFilteredProcesses();
    });
}

// ==========================================================================
// Ações em Lote (Parar Dev / Limpar Zumbis)
// ==========================================================================

if (btnKillDev) {
    btnKillDev.addEventListener('click', async () => {
        const devProcs = allProcesses.filter(
            p => p.HasPort && (p.Category || '').toLowerCase() === 'dev'
        );
        const count = new Set(devProcs.map(p => p.PID)).size;
        if (count === 0) return;

        const confirmed = await showConfirm({
            title: 'Parar servidores Dev',
            message: window.i18n.t('killAllDevConfirm', { count }),
            confirmLabel: `Encerrar (${count})`
        });
        if (!confirmed) return;

        btnKillDev.disabled = true;
        try {
            const killed = await tauriInvoke('kill_all_dev');
            const killedCount = typeof killed === 'number' ? killed : count;
            if (killedCount === count) {
                showToast(`${killedCount} processo(s) Dev encerrado(s)`, 'success');
            } else {
                showToast(`${killedCount} de ${count} processo(s) Dev encerrado(s)`, 'warn');
            }
            await loadProcesses();
        } catch (e) {
            showToast(`Erro ao parar processos Dev: ${e}`, 'error');
        } finally {
            btnKillDev.disabled = false;
        }
    });
}

if (btnKillOrphans) {
    btnKillOrphans.addEventListener('click', async () => {
        const orphanProcs = allProcesses.filter(
            p => p.HasPort && p.IsOrphan && (p.Category || '').toLowerCase() === 'dev'
        );
        const count = new Set(orphanProcs.map(p => p.PID)).size;
        if (count === 0) return;

        const confirmed = await showConfirm({
            title: 'Limpar processos zumbis',
            message: window.i18n.t('killOrphansConfirm', { count }),
            confirmLabel: `Limpar (${count})`
        });
        if (!confirmed) return;

        btnKillOrphans.disabled = true;
        try {
            const res = await tauriInvoke('kill_all_orphans');
            if (res && res.success) {
                showToast('Processos zumbis encerrados', 'success');
            } else {
                showToast(`Aviso: ${res?.error || 'Erro ao limpar zumbis'}`, 'warn');
            }
            await loadProcesses();
        } catch (e) {
            showToast(`Erro ao limpar zumbis: ${e}`, 'error');
        } finally {
            btnKillOrphans.disabled = false;
        }
    });
}

// ==========================================================================
// Tauri IPC & HTTP Health Probe
// ==========================================================================

async function tauriInvoke(cmd, args = {}) {
    if (window.__TAURI__ && window.__TAURI__.core) {
        return await window.__TAURI__.core.invoke(cmd, args);
    }
    if (window.__TAURI_INTERNALS__) {
        return await window.__TAURI_INTERNALS__.invoke(cmd, args);
    }
    throw new Error('Tauri API indisponível');
}

async function probePort(portNum) {
    const t0 = performance.now();
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 950);
        const res = await fetch(`http://localhost:${portNum}/`, {
            method: 'GET',
            mode: 'no-cors',
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        const rtt = Math.max(1, Math.round(performance.now() - t0));
        const statusText = res.status > 0 ? `${res.status} OK` : '200 OK';

        const info = { status: 'online', rtt, statusText, checkedAt: Date.now() };
        healthStatusCache.set(portNum, info);
        return info;
    } catch {
        const info = { status: 'offline', rtt: null, statusText: null, checkedAt: Date.now() };
        healthStatusCache.set(portNum, info);
        return info;
    }
}

// ==========================================================================
// Estado & Renderização (1 passagem de agrupamento + Grid estrito 1 linha)
// ==========================================================================

function syncGroupsCache() {
    cachedAllGroups = window.ProcessUtils.groupProcesses(allProcesses, pinnedApps);
}

function updateFilterCounts() {
    const counts = { all: 0, dev: 0, database: 0, app: 0, system: 0 };

    for (const g of cachedAllGroups) {
        if (activePortFilter === 'with-port' && !g.hasPort) continue;
        if (activePortFilter === 'without-port' && g.hasPort) continue;
        counts.all++;
        if (counts[g.category] !== undefined) {
            counts[g.category]++;
        }
    }

    Object.keys(counts).forEach(key => {
        const el = document.getElementById(`count-${key}`);
        if (el) el.textContent = counts[key];
    });
}

function syncProcessesState(newProcesses) {
    allProcesses = newProcesses || [];
    const currentPortSet = new Set();
    for (const proc of allProcesses) {
        for (const b of window.ProcessUtils.getProcessPorts(proc)) {
            currentPortSet.add(b.LocalPort);
        }
    }
    for (const key of healthStatusCache.keys()) {
        if (!currentPortSet.has(key)) healthStatusCache.delete(key);
    }
    syncGroupsCache();
    updateFilterCounts();
    renderFilteredProcesses();
}

async function loadProcesses() {
    if (isLoadingProcesses) return;
    isLoadingProcesses = true;
    if (listElement) listElement.setAttribute('aria-busy', 'true');
    if (refreshBtn) refreshBtn.disabled = true;

    if (listElement && listElement.children.length === 0) {
        listElement.innerHTML = `
            <div class="skeleton-card"><div class="skeleton-badge"></div><div class="skeleton-lines"><div class="skeleton-line" style="width: 60%;"></div><div class="skeleton-line" style="width: 40%;"></div></div></div>
            <div class="skeleton-card"><div class="skeleton-badge"></div><div class="skeleton-lines"><div class="skeleton-line" style="width: 70%;"></div><div class="skeleton-line" style="width: 50%;"></div></div></div>
            <div class="skeleton-card"><div class="skeleton-badge"></div><div class="skeleton-lines"><div class="skeleton-line" style="width: 55%;"></div><div class="skeleton-line" style="width: 35%;"></div></div></div>
        `;
    }

    try {
        const processes = await tauriInvoke('get_processes');
        syncProcessesState(processes);
    } catch (error) {
        if (listElement) {
            listElement.innerHTML = `
                <div class="error-state" role="alert">
                    ${ICONS.alertTriangle}
                    <div>${escapeHtml(window.i18n.t('loadingError'))}: ${escapeHtml(error)}</div>
                    <button type="button" class="empty-cta-btn" id="btn-retry-processes">Tentar novamente</button>
                </div>
            `;
            const retryBtn = document.getElementById('btn-retry-processes');
            if (retryBtn) retryBtn.addEventListener('click', () => loadProcesses());
        }
    } finally {
        isLoadingProcesses = false;
        if (listElement) listElement.setAttribute('aria-busy', 'false');
        if (refreshBtn) refreshBtn.disabled = false;
    }
}

function renderFilteredProcesses() {
    const utils = window.ProcessUtils;
    const filtered = utils.filterProcesses(allProcesses, {
        portFilter: activePortFilter,
        category: activeCategory,
        query: searchQuery
    });
    const groups =
        !searchQuery && activeCategory === 'all' && activePortFilter === 'all'
            ? cachedAllGroups
            : utils.groupProcesses(filtered, pinnedApps);
    const sorted = utils.sortProcessGroups(groups, sortBy, sortDir);
    renderProcessGroups(sorted);
}

function formatMetrics(memoryMb, cpuUsage) {
    const memFormatted =
        memoryMb && memoryMb >= 1024
            ? `${(memoryMb / 1024).toFixed(1)} GB`
            : memoryMb && memoryMb > 0
              ? `${memoryMb} MB`
              : null;
    const cpuText = cpuUsage && cpuUsage > 0.5 ? `${cpuUsage.toFixed(1)}%` : null;
    return [memFormatted, cpuText].filter(Boolean).join(' • ');
}

function attachPortProbe(item, portNum) {
    const cached = healthStatusCache.get(portNum);
    if (cached && Date.now() - cached.checkedAt < PROBE_TTL_MS) {
        return;
    }
    if (inFlightProbes.has(portNum)) {
        return;
    }
    inFlightProbes.add(portNum);
    probePort(portNum)
        .then(health => {
            const dot = item.querySelector(`[data-health-port="${portNum}"]`);
            if (dot) {
                dot.className = `health-dot ${health.status}`;
                dot.title =
                    health.status === 'online'
                        ? `HTTP ativo (${health.statusText}, ${health.rtt}ms)`
                        : 'Porta aberta (sem resposta HTTP direta)';
            }
        })
        .finally(() => {
            inFlightProbes.delete(portNum);
        });
}

function renderProcessGroups(groups) {
    const utils = window.ProcessUtils;
    const totalGroups = cachedAllGroups.length;

    // Preserva foco se o usuário estava navegando por teclado dentro da lista
    const activeEl = document.activeElement;
    const focusedGroupKey =
        activeEl && listElement && listElement.contains(activeEl)
            ? activeEl.closest('[data-group-key]')?.dataset.groupKey
            : null;
    const focusedRole = focusedGroupKey ? activeEl.dataset.focusRole || null : null;

    // Contagem única de portas TCP e UDP
    const tcpSet = new Set();
    const udpSet = new Set();
    for (const p of allProcesses) {
        for (const b of utils.getProcessPorts(p)) {
            if ((b.Protocol || 'TCP').toUpperCase() === 'UDP') {
                udpSet.add(b.LocalPort);
            } else {
                tcpSet.add(b.LocalPort);
            }
        }
    }
    const totalPortsCount = tcpSet.size + udpSet.size;

    const totalMemoryMb = cachedAllGroups.reduce((sum, g) => sum + (g.totalMemoryMb || 0), 0);
    const totalRamText =
        totalMemoryMb >= 1024 ? `${(totalMemoryMb / 1024).toFixed(1)} GB` : `${totalMemoryMb} MB`;

    if (tabPortsCount) {
        tabPortsCount.textContent = totalGroups;
    }
    if (statusBarSummary) {
        const baseSummary = window.i18n.t('monitoringSummary', {
            apps: totalGroups,
            ports: totalPortsCount
        });
        statusBarSummary.textContent =
            totalMemoryMb > 0 ? `${baseSummary} • ${totalRamText}` : baseSummary;
    }
    if (statusTcpCount) statusTcpCount.textContent = `TCP: ${tcpSet.size}`;
    if (statusUdpCount) statusUdpCount.textContent = `UDP: ${udpSet.size}`;

    // Botões em lote Dev & Zumbis
    const devUniquePids = new Set(
        allProcesses
            .filter(p => p.HasPort && (p.Category || '').toLowerCase() === 'dev')
            .map(p => p.PID)
    );
    if (btnKillDev && devCountLabel) {
        devCountLabel.textContent = devUniquePids.size;
        btnKillDev.classList.toggle('hidden', devUniquePids.size === 0);
    }

    const orphanUniquePids = new Set(
        allProcesses
            .filter(p => p.HasPort && p.IsOrphan && (p.Category || '').toLowerCase() === 'dev')
            .map(p => p.PID)
    );
    if (btnKillOrphans && orphanCountLabel) {
        orphanCountLabel.textContent = orphanUniquePids.size;
        btnKillOrphans.classList.toggle('hidden', orphanUniquePids.size === 0);
    }

    if (!groups || groups.length === 0) {
        const isFiltered = Boolean(
            searchQuery || activePortFilter !== 'all' || activeCategory !== 'all'
        );
        const emptyMsg = searchQuery
            ? `Nenhum processo encontrado para "${escapeHtml(searchQuery)}".`
            : isFiltered
              ? 'Nenhum processo corresponde aos filtros selecionados.'
              : window.i18n.t('noPortsFound');

        listElement.innerHTML = `
            <div class="empty-state">
                ${ICONS.searchEmpty}
                <span>${emptyMsg}</span>
                ${isFiltered ? '<button type="button" class="empty-cta-btn" id="btn-clear-all-filters">Limpar filtros</button>' : ''}
            </div>
        `;
        const clearAllBtn = document.getElementById('btn-clear-all-filters');
        if (clearAllBtn) clearAllBtn.addEventListener('click', resetAllFilters);
        return;
    }

    const fragment = document.createDocumentFragment();
    const categoryLabels = {
        dev: { label: 'Dev', class: 'cat-dev', desc: 'Ambiente de desenvolvimento' },
        database: { label: 'Banco', class: 'cat-database', desc: 'Banco de dados' },
        app: { label: 'App', class: 'cat-app', desc: 'Aplicativo do usuário' },
        system: { label: 'Sistema', class: 'cat-system', desc: 'Sistema Windows' }
    };

    groups.forEach(group => {
        const isMulti = group.children.length > 1;
        const isExpanded = isMulti && expandedGroups.has(group.key);
        const catInfo = categoryLabels[group.category] || categoryLabels.app;
        const heatLevel = utils.getResourceHeatLevel(group.totalMemoryMb, group.totalCpuUsage);
        const heatClass =
            heatLevel === 'high' ? 'heat-high' : heatLevel === 'med' ? 'heat-med' : '';
        const metricSummary = formatMetrics(group.totalMemoryMb, group.totalCpuUsage);
        const primaryProc = group.children[0];

        const item = document.createElement('div');
        item.className = `port-item${group.isPinned ? ' is-pinned' : ''}`;
        item.dataset.groupKey = group.key;

        const orphanTag = group.isOrphan
            ? `<span class="orphan-badge" title="Processo órfão (processo pai fechado)">${ICONS.ghost} ${window.i18n.t('orphanBadge')}</span>`
            : '';

        const portsSummary = group.hasPort
            ? group.ports.map(b => `:${b.LocalPort} (${b.Protocol})`).join(', ')
            : window.i18n.t('noPortLabel');

        item.title = [
            `${group.displayName}${isMulti ? ` (${group.children.length} processos)` : ` | PID: ${primaryProc.PID}`}`,
            `Portas: ${portsSummary}`,
            `Categoria: ${catInfo.label}`,
            `Executável: ${group.processName}`,
            metricSummary ? `Consumo: ${metricSummary}` : '',
            group.cwd ? `Pasta: ${group.cwd}` : ''
        ]
            .filter(Boolean)
            .join('\n');

        const cachedHealth = group.hasPort ? healthStatusCache.get(group.primaryPort) : null;
        const dotClass = cachedHealth ? `health-dot ${cachedHealth.status}` : 'health-dot unknown';

        const portCellHtml = group.hasPort
            ? `
                <button type="button" class="port-copy-btn" data-focus-role="port" title="Copiar http://localhost:${group.primaryPort}${group.ports.length > 1 ? ` (${portsSummary})` : ''}" aria-label="Copiar URL da porta ${group.primaryPort}">
                    <span class="${dotClass}" data-health-port="${group.primaryPort}"></span>
                    <span class="port-number">:${group.primaryPort}</span>
                    <span class="protocol-badge ${(group.primaryProtocol || 'TCP').toLowerCase()}">${group.primaryProtocol || 'TCP'}</span>
                    ${group.ports.length > 1 ? `<span class="extra-ports-badge">+${group.ports.length - 1}</span>` : ''}
                </button>
            `
            : `<span class="no-port-badge" title="Sem porta de rede aberta">—</span>`;

        const chevronHtml = isMulti
            ? `<button type="button" class="group-chevron${isExpanded ? ' expanded' : ''}" data-focus-role="expand" aria-expanded="${isExpanded}" aria-label="Expandir ${escapeHtml(group.displayName)}">${ICONS.chevronRight}</button>`
            : `<span class="group-chevron-spacer" aria-hidden="true"></span>`;

        const countBadgeHtml = isMulti
            ? `<span class="group-count-badge" title="${group.children.length} processos agrupados">${group.children.length}</span>`
            : '';

        const pinHtml = group.isPinned ? ICONS.starFilled : '';

        const nameHtml = isMulti
            ? `<button type="button" class="process-name-btn" data-focus-role="name" aria-expanded="${isExpanded}">${escapeHtml(group.displayName)}</button>`
            : group.hasPort
              ? `<button type="button" class="process-name-btn" data-focus-role="name" title="Abrir http://localhost:${group.primaryPort}">${escapeHtml(group.displayName)}</button>`
              : `<span class="process-name-static">${escapeHtml(group.displayName)}</span>`;

        item.innerHTML = `
          <div class="col-process">
            ${chevronHtml}
            ${pinHtml}
            ${isSafeDataImage(group.iconBase64) ? `<img class="process-icon" src="${group.iconBase64}" alt="" onerror="this.style.display='none'" />` : ''}
            ${nameHtml}
            ${countBadgeHtml}
            ${orphanTag}
          </div>
          <div class="col-port">
            ${portCellHtml}
          </div>
          <div class="col-metrics" title="${isMulti ? `${group.children.length} PIDs` : `PID: ${primaryProc.PID}`}">
            <span class="metrics-val ${heatClass}">${metricSummary || `PID ${primaryProc.PID}`}</span>
          </div>
          <div class="col-category">
            <span class="category-pill ${catInfo.class}" title="${catInfo.desc}">${catInfo.label}</span>
          </div>
          <div class="col-actions actions"></div>
        `;

        const ctxTarget = buildContextTargetFromGroup(group);

        item.addEventListener('contextmenu', e => {
            e.preventDefault();
            e.stopPropagation();
            openContextMenu(ctxTarget, e.clientX, e.clientY, item);
        });

        const portBtn = item.querySelector('.port-copy-btn');
        if (group.hasPort && portBtn) {
            portBtn.onclick = e => {
                e.stopPropagation();
                navigator.clipboard
                    .writeText(`http://localhost:${group.primaryPort}`)
                    .then(() => {
                        showToast(`Copiado: http://localhost:${group.primaryPort}`, 'success');
                    })
                    .catch(() => showToast('Falha ao copiar URL', 'error'));
            };
            attachPortProbe(item, group.primaryPort);
        }

        const toggleGroupExpand = e => {
            e.stopPropagation();
            if (expandedGroups.has(group.key)) {
                expandedGroups.delete(group.key);
            } else {
                expandedGroups.add(group.key);
            }
            renderFilteredProcesses();
        };

        const chevronBtn = item.querySelector('.group-chevron');
        if (chevronBtn) chevronBtn.onclick = toggleGroupExpand;

        const nameBtn = item.querySelector('.process-name-btn');
        if (nameBtn) {
            if (isMulti) {
                nameBtn.onclick = toggleGroupExpand;
            } else if (group.hasPort) {
                nameBtn.onclick = e => {
                    e.stopPropagation();
                    tauriInvoke('open_external', {
                        url: `http://localhost:${group.primaryPort}`
                    }).catch(err => showToast(`Erro ao abrir navegador: ${err}`, 'error'));
                };
            }
        }

        const actionsContainer = item.querySelector('.actions');
        const isSystem = group.category === 'system';

        const killBtn = document.createElement('button');
        killBtn.type = 'button';
        killBtn.dataset.focusRole = 'kill';
        killBtn.className = isSystem ? 'kill-btn icon-only system-warning' : 'kill-btn icon-only';
        const killLabel = isSystem
            ? `${window.i18n.t('systemProcessWarning')}: ${group.displayName}`
            : isMulti
              ? window.i18n.t('killAllGroup', { count: group.pids.length })
              : `${window.i18n.t('stopProcess')} (${group.displayName})`;
        killBtn.title = killLabel;
        killBtn.setAttribute('aria-label', killLabel);
        killBtn.innerHTML = ICONS.stop;
        killBtn.onclick = async e => {
            e.stopPropagation();
            if (isSystem) {
                const confirmed = await showConfirm({
                    title: 'Processo do Sistema Windows',
                    message: `${group.displayName} é um processo do sistema.\nFinalizá-lo pode causar instabilidade.\n\nDeseja realmente encerrar?`,
                    confirmLabel: 'Encerrar mesmo assim'
                });
                if (!confirmed) return;
            }
            if (isMulti) {
                killProcessGroup(group.pids, !isSystem, item);
            } else {
                killProcess(primaryProc.PID, item, !isSystem);
            }
        };
        actionsContainer.appendChild(killBtn);

        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.dataset.focusRole = 'more';
        moreBtn.className = 'action-icon-btn';
        moreBtn.title = window.i18n.t('moreActions');
        moreBtn.setAttribute('aria-label', `Mais ações para ${group.displayName}`);
        moreBtn.setAttribute('aria-haspopup', 'menu');
        moreBtn.innerHTML = ICONS.more;
        moreBtn.onclick = e => {
            e.stopPropagation();
            const rect = moreBtn.getBoundingClientRect();
            openContextMenu(ctxTarget, rect.left - 190, rect.bottom + 4, moreBtn);
        };
        actionsContainer.appendChild(moreBtn);

        fragment.appendChild(item);

        // Linhas filhas expandidas (mesma ordem de colunas do pai!)
        if (isMulti && isExpanded) {
            const childrenWrap = document.createElement('div');
            childrenWrap.className = 'group-children';

            group.children.forEach(child => {
                const childRow = document.createElement('div');
                childRow.className = 'port-item child-item';

                const childPorts = utils.getProcessPorts(child);
                const childPrimary = childPorts[0] || null;
                const childMetric = formatMetrics(child.MemoryMb, child.CpuUsage);
                const childHeat = utils.getResourceHeatLevel(child.MemoryMb, child.CpuUsage);
                const childHeatClass =
                    childHeat === 'high' ? 'heat-high' : childHeat === 'med' ? 'heat-med' : '';

                const childPortHtml = childPrimary
                    ? `<span class="port-number">:${childPrimary.LocalPort}</span><span class="protocol-badge ${(childPrimary.Protocol || 'TCP').toLowerCase()}">${childPrimary.Protocol || 'TCP'}</span>`
                    : `<span class="no-port-badge">—</span>`;

                childRow.innerHTML = `
                  <div class="col-process" title="${escapeHtml(child.CommandLine || child.ProcessName)}">
                    <span class="process-name-static">${escapeHtml(child.ProcessName)}</span>
                    <span class="child-pid-tag">#${child.PID}</span>
                  </div>
                  <div class="col-port">${childPortHtml}</div>
                  <div class="col-metrics">
                    <span class="metrics-val ${childHeatClass}">${childMetric || `PID ${child.PID}`}</span>
                  </div>
                  <div class="col-category"></div>
                  <div class="col-actions actions"></div>
                `;

                const childCtx = buildContextTargetFromProcess(child, group.key);
                childRow.addEventListener('contextmenu', e => {
                    e.preventDefault();
                    e.stopPropagation();
                    openContextMenu(childCtx, e.clientX, e.clientY, childRow);
                });

                const childActions = childRow.querySelector('.actions');
                const childKill = document.createElement('button');
                childKill.type = 'button';
                childKill.className = isSystem
                    ? 'kill-btn icon-only system-warning'
                    : 'kill-btn icon-only';
                childKill.title = `${window.i18n.t('stopProcess')} (PID ${child.PID})`;
                childKill.setAttribute('aria-label', `Encerrar PID ${child.PID}`);
                childKill.innerHTML = ICONS.stop;
                childKill.onclick = async e => {
                    e.stopPropagation();
                    if (isSystem) {
                        const confirmed = await showConfirm({
                            title: 'Processo do Sistema',
                            message: `Encerrar ${child.ProcessName} (PID ${child.PID})?`,
                            confirmLabel: 'Encerrar'
                        });
                        if (!confirmed) return;
                    }
                    killProcess(child.PID, childRow, !isSystem);
                };
                childActions.appendChild(childKill);

                const childMore = document.createElement('button');
                childMore.type = 'button';
                childMore.className = 'action-icon-btn';
                childMore.title = window.i18n.t('moreActions');
                childMore.setAttribute('aria-label', `Mais ações para PID ${child.PID}`);
                childMore.setAttribute('aria-haspopup', 'menu');
                childMore.innerHTML = ICONS.more;
                childMore.onclick = e => {
                    e.stopPropagation();
                    const rect = childMore.getBoundingClientRect();
                    openContextMenu(childCtx, rect.left - 190, rect.bottom + 4, childMore);
                };
                childActions.appendChild(childMore);

                childrenWrap.appendChild(childRow);
            });

            fragment.appendChild(childrenWrap);
        }
    });

    listElement.innerHTML = '';
    listElement.appendChild(fragment);

    // Restaura foco de teclado caso o usuário estivesse navegando na lista
    if (focusedGroupKey) {
        const selector = focusedRole
            ? `[data-group-key="${CSS.escape(focusedGroupKey)}"] [data-focus-role="${focusedRole}"]`
            : `[data-group-key="${CSS.escape(focusedGroupKey)}"] button`;
        const targetToFocus = listElement.querySelector(selector);
        if (targetToFocus) targetToFocus.focus();
    }
}

function buildContextTargetFromGroup(group) {
    const primary = group.children[0];
    return {
        groupKey: group.key,
        displayName: group.displayName,
        ProcessName: group.processName,
        ProjectName: group.projectName,
        PID: primary ? primary.PID : 0,
        pids: group.pids,
        LocalPort: group.primaryPort,
        Cwd: group.cwd || group.exePath || null,
        Category: group.category
    };
}

function buildContextTargetFromProcess(proc, groupKey) {
    const ports = window.ProcessUtils.getProcessPorts(proc);
    return {
        groupKey,
        displayName: proc.DisplayName || proc.ProcessName,
        ProcessName: proc.ProcessName,
        ProjectName: proc.ProjectName,
        PID: proc.PID,
        pids: [proc.PID],
        LocalPort: ports[0]?.LocalPort ?? null,
        Cwd: proc.Cwd || proc.ExePath || null,
        Category: proc.Category
    };
}

async function killProcess(pid, btnElement = null, graceful = false) {
    const row = btnElement ? btnElement.closest('.port-item') : null;
    if (row) row.classList.add('removing');

    try {
        const cmd = graceful ? 'kill_process_graceful' : 'kill_process';
        const result = await tauriInvoke(cmd, { pid: parseInt(pid, 10) });

        if (result && result.success) {
            setTimeout(() => loadProcesses(), ANIMATION_DURATION);
        } else {
            if (row) row.classList.remove('removing');
            const errMsg = result && result.error ? result.error : 'Erro desconhecido';
            const tryAdmin = await showConfirm({
                title: 'Permissão necessária (UAC)',
                message: `${window.i18n.t('errorKillingProcess')}: ${errMsg}\n\n${window.i18n.t('killAdminConfirm', { pid })}`,
                confirmLabel: 'Encerrar como Admin'
            });
            if (tryAdmin) {
                if (row) row.classList.add('removing');
                const adminRes = await tauriInvoke('kill_process_elevated', {
                    pid: parseInt(pid, 10)
                });
                if (adminRes && adminRes.success) {
                    showToast(`PID ${pid} encerrado como Admin`, 'success');
                    setTimeout(() => loadProcesses(), ANIMATION_DURATION);
                } else {
                    if (row) row.classList.remove('removing');
                    showToast(
                        `${window.i18n.t('errorKillingProcess')}: ${adminRes?.error || 'Falha na elevação'}`,
                        'error'
                    );
                }
            }
        }
    } catch (err) {
        if (row) row.classList.remove('removing');
        showToast(`${window.i18n.t('errorKillingProcess')}: ${err}`, 'error');
    }
}

async function killProcessGroup(pids, graceful = true, btnElement = null) {
    const row = btnElement ? btnElement.closest('.port-item') : null;
    if (row) row.classList.add('removing');

    try {
        const res = await tauriInvoke('kill_process_group', { pids, graceful });
        if (res && res.killed_count > 0) {
            showToast(`${res.killed_count} processo(s) encerrado(s)`, 'success');
            setTimeout(() => loadProcesses(), ANIMATION_DURATION);
        } else {
            if (row) row.classList.remove('removing');
            const errMsg = res?.errors?.join(' | ') || 'Erro desconhecido';
            showToast(`${window.i18n.t('errorKillingProcess')}: ${errMsg}`, 'error');
        }
    } catch (err) {
        if (row) row.classList.remove('removing');
        showToast(`${window.i18n.t('errorKillingProcess')}: ${err}`, 'error');
    }
}

// ==========================================================================
// Desbloqueador de Pastas (Unlocker Logic) + Explorer Context Menu
// ==========================================================================

function renderUnlockerInitialHint() {
    if (!lockedListElement) return;
    lockedListElement.innerHTML = `
        <div class="empty-state initial-hint">
            ${ICONS.folderHint}
            <div>Arraste uma pasta para esta janela ou cole o caminho acima e clique em <b>Inspecionar</b>.</div>
        </div>
    `;
}

async function syncExplorerMenuButton() {
    if (!btnToggleExplorerMenu || !explorerMenuLabel) return;
    try {
        explorerMenuRegistered = await tauriInvoke('is_context_menu_registered');
        btnToggleExplorerMenu.classList.toggle('active', explorerMenuRegistered);
        btnToggleExplorerMenu.setAttribute('aria-pressed', String(explorerMenuRegistered));
        explorerMenuLabel.textContent = explorerMenuRegistered
            ? window.i18n.t('explorerMenuActive')
            : window.i18n.t('explorerMenuInactive');
        btnToggleExplorerMenu.title = explorerMenuRegistered
            ? window.i18n.t('explorerMenuDisable')
            : window.i18n.t('explorerMenuEnable');
    } catch {
        // Ignore outside Tauri
    }
}

if (btnToggleExplorerMenu) {
    btnToggleExplorerMenu.addEventListener('click', async () => {
        btnToggleExplorerMenu.disabled = true;
        try {
            if (explorerMenuRegistered) {
                await tauriInvoke('unregister_context_menu');
                showToast('Menu do Explorer removido', 'info');
            } else {
                await tauriInvoke('register_context_menu');
                showToast('Menu "Desbloquear com Taskvasne" ativado no Explorer', 'success');
            }
            await syncExplorerMenuButton();
        } catch (err) {
            showToast(`Erro ao atualizar menu do Explorer: ${err}`, 'error');
        } finally {
            btnToggleExplorerMenu.disabled = false;
        }
    });
}

function openUnlockerForPath(pathStr) {
    if (!pathStr) return;
    switchTab('unlocker-view');
    if (unlockerPathInput) {
        unlockerPathInput.value = pathStr.trim();
        if (clearUnlockerPath) clearUnlockerPath.classList.remove('hidden');
    }
    inspectPath(pathStr);
}

async function inspectPath(pathStr) {
    if (!pathStr || !pathStr.trim()) return;
    currentLockedPath = pathStr.trim();

    if (btnInspectPath) btnInspectPath.disabled = true;
    if (lockedListElement) {
        lockedListElement.setAttribute('aria-busy', 'true');
        lockedListElement.innerHTML = `
            <div class="skeleton-card"><div class="skeleton-badge"></div><div class="skeleton-lines"><div class="skeleton-line" style="width: 60%;"></div><div class="skeleton-line" style="width: 40%;"></div></div></div>
            <div class="skeleton-card"><div class="skeleton-badge"></div><div class="skeleton-lines"><div class="skeleton-line" style="width: 70%;"></div><div class="skeleton-line" style="width: 50%;"></div></div></div>
        `;
    }
    if (unlockerActionBar) unlockerActionBar.classList.add('hidden');

    try {
        const result = await tauriInvoke('inspect_locked_path', { pathStr: currentLockedPath });
        currentLockedProcesses = result || [];
        renderLockedProcesses(currentLockedProcesses);
    } catch (err) {
        if (lockedListElement) {
            lockedListElement.innerHTML = `
                <div class="error-state" role="alert">
                    ${ICONS.alertTriangle}
                    <div>${escapeHtml(window.i18n.t('loadingError'))}: ${escapeHtml(err)}</div>
                    <button type="button" class="empty-cta-btn" id="btn-retry-unlocker">Tentar novamente</button>
                </div>
            `;
            const retryBtn = document.getElementById('btn-retry-unlocker');
            if (retryBtn) retryBtn.addEventListener('click', () => inspectPath(currentLockedPath));
        }
    } finally {
        if (btnInspectPath) btnInspectPath.disabled = false;
        if (lockedListElement) lockedListElement.setAttribute('aria-busy', 'false');
    }
}

function renderLockedProcesses(procs) {
    if (!procs || procs.length === 0) {
        if (unlockerActionBar) unlockerActionBar.classList.add('hidden');
        lockedListElement.innerHTML = `
            <div class="success-state">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                    <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
                <div><b>${window.i18n.t('noLocksFound')}</b></div>
            </div>
        `;
        return;
    }

    if (unlockerActionBar) {
        unlockerActionBar.classList.remove('hidden');
        if (unlockerStatusMsg) {
            unlockerStatusMsg.textContent = window.i18n.t('locksFoundCount', {
                count: procs.length
            });
        }
    }

    lockedListElement.innerHTML = '';
    procs.forEach(p => {
        const item = document.createElement('div');
        item.className = 'locked-item';

        const isCwd = p.LockType === 'cwd';
        const lockBadgeClass = isCwd ? 'cwd' : 'handle';
        const lockBadgeText = isCwd
            ? window.i18n.t('lockTypeCwd')
            : window.i18n.t('lockTypeHandle');
        const mem = p.MemoryMb && p.MemoryMb > 0 ? `${p.MemoryMb} MB` : null;
        const cpu = p.CpuUsage && p.CpuUsage > 0.1 ? `${p.CpuUsage.toFixed(1)}%` : null;
        const metricSummary = [mem, cpu].filter(Boolean).join(' • ');

        item.innerHTML = `
            <div class="locked-item-info">
                <div class="locked-item-header">
                    <span style="font-weight: 600; font-size: 12px;">${escapeHtml(p.ProcessName)}</span>
                    <span class="lock-type-badge ${lockBadgeClass}">${lockBadgeText}</span>
                    <span class="pid">PID: ${p.PID}</span>
                    ${metricSummary ? `<span class="metric-badge">${metricSummary}</span>` : ''}
                </div>
                ${p.Details ? `<div class="locked-item-sub" title="${escapeHtml(p.Details)}">${escapeHtml(p.Details)}</div>` : ''}
                ${p.CommandLine ? `<div class="locked-item-sub locked-item-cmd" title="${escapeHtml(p.CommandLine)}">${escapeHtml(p.CommandLine)}</div>` : ''}
            </div>
            <div class="actions">
                <button type="button" class="kill-btn ${p.IsSystem ? 'system-warning' : ''}" title="${p.IsSystem ? window.i18n.t('systemProcessWarning') : window.i18n.t('stopProcess')}">
                    ${ICONS.stop}
                    <span>${window.i18n.t('stop')}</span>
                </button>
            </div>
        `;

        const killBtn = item.querySelector('.kill-btn');
        killBtn.onclick = async () => {
            if (p.IsSystem) {
                const confirmed = await showConfirm({
                    title: 'Processo Crítico do Sistema',
                    message: `${p.ProcessName} é um processo do sistema. Deseja realmente encerrar?`,
                    confirmLabel: 'Encerrar'
                });
                if (!confirmed) return;
            }
            try {
                const res = await tauriInvoke('kill_process', { pid: p.PID });
                if (res && res.success) {
                    showToast(`${p.ProcessName} encerrado`, 'success');
                    inspectPath(currentLockedPath);
                } else {
                    showToast(
                        `${window.i18n.t('errorKillingProcess')}: ${res?.error || 'Acesso negado'}`,
                        'error'
                    );
                }
            } catch (err) {
                showToast(`Erro ao encerrar processo: ${err}`, 'error');
            }
        };

        lockedListElement.appendChild(item);
    });
}

if (btnInspectPath) {
    btnInspectPath.addEventListener('click', () => {
        if (unlockerPathInput) inspectPath(unlockerPathInput.value);
    });
}

if (unlockerPathInput) {
    unlockerPathInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') inspectPath(unlockerPathInput.value);
    });
    unlockerPathInput.addEventListener('input', () => {
        if (clearUnlockerPath) {
            clearUnlockerPath.classList.toggle('hidden', unlockerPathInput.value.length === 0);
        }
    });
}

if (clearUnlockerPath) {
    clearUnlockerPath.addEventListener('click', () => {
        if (unlockerPathInput) {
            unlockerPathInput.value = '';
            unlockerPathInput.focus();
        }
        clearUnlockerPath.classList.add('hidden');
        if (unlockerActionBar) unlockerActionBar.classList.add('hidden');
        renderUnlockerInitialHint();
    });
}

if (btnPastePath) {
    btnPastePath.addEventListener('click', async () => {
        try {
            const text = await navigator.clipboard.readText();
            const trimmed = (text || '').trim();
            if (trimmed && unlockerPathInput) {
                unlockerPathInput.value = trimmed;
                if (clearUnlockerPath) clearUnlockerPath.classList.remove('hidden');
                inspectPath(trimmed);
            } else {
                showToast('Área de transferência vazia', 'info');
            }
        } catch {
            if (unlockerPathInput) unlockerPathInput.focus();
        }
    });
}

if (btnReleaseAll) {
    btnReleaseAll.addEventListener('click', async () => {
        if (!currentLockedPath) return;
        const count = currentLockedProcesses.length;
        const hasSystem = currentLockedProcesses.some(p => p.IsSystem);
        const confirmed = await showConfirm({
            title: 'Liberar pasta',
            message: hasSystem
                ? `Encerrar ${count} processo(s) (incluindo processo do sistema Windows) para liberar esta pasta?`
                : `Encerrar todos os ${count} processo(s) que estão bloqueando esta pasta?`,
            confirmLabel: `Encerrar (${count})`
        });
        if (!confirmed) return;

        btnReleaseAll.disabled = true;
        try {
            const res = await tauriInvoke('release_locked_path', { pathStr: currentLockedPath });
            if (res && res.success) {
                showToast(window.i18n.t('releaseSuccess'), 'success');
            } else {
                const errors = res?.errors?.join(' | ') || 'Erro ao liberar pasta';
                showToast(`Aviso: ${errors}`, 'warn');
            }
            inspectPath(currentLockedPath);
        } catch (err) {
            showToast(`Erro ao liberar: ${err}`, 'error');
        } finally {
            btnReleaseAll.disabled = false;
        }
    });
}

// ==========================================================================
// Atalhos de Teclado Globais, Focus Trap & Botões do Header
// ==========================================================================

window.addEventListener('keydown', e => {
    // Focus trap dentro de modais abertos
    if (activeModal && e.key === 'Tab') {
        const focusables = getFocusableElements(activeModal);
        if (focusables.length > 0) {
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }
        return;
    }

    if (e.key === 'Escape') {
        if (activeModal) {
            closeModal(activeModal);
            return;
        }
        closeContextMenu();
        closeExportDropdown();
        return;
    }

    // Não dispara atalhos globais de fundo enquanto um modal estiver aberto
    if (activeModal) {
        return;
    }

    if (e.ctrlKey && e.key === '1') {
        e.preventDefault();
        switchTab('ports-view');
    } else if (e.ctrlKey && e.key === '2') {
        e.preventDefault();
        switchTab('unlocker-view');
    } else if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        switchTab('ports-view');
        if (searchInput) {
            searchInput.focus();
            searchInput.select();
        }
    } else if (e.key === 'F5' || (e.ctrlKey && e.key.toLowerCase() === 'r')) {
        e.preventDefault();
        triggerActiveRefresh();
    } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (btnKillDev && !btnKillDev.classList.contains('hidden')) {
            btnKillDev.click();
        }
    }
});

function triggerActiveRefresh() {
    const icon = refreshBtn ? refreshBtn.querySelector('svg') : null;
    if (icon) icon.classList.add('spinning');

    const job =
        activeTab === 'unlocker-view'
            ? unlockerPathInput && unlockerPathInput.value.trim()
                ? inspectPath(unlockerPathInput.value)
                : Promise.resolve()
            : loadProcesses();

    job.finally(() => {
        if (icon) icon.classList.remove('spinning');
    });
}

if (refreshBtn) refreshBtn.addEventListener('click', triggerActiveRefresh);

if (aboutBtn) aboutBtn.addEventListener('click', () => openModal(aboutModal, aboutBtn));
if (closeAboutBtn) closeAboutBtn.addEventListener('click', () => closeModal(aboutModal));
if (closeAboutXBtn) closeAboutXBtn.addEventListener('click', () => closeModal(aboutModal));
if (aboutModal) {
    aboutModal.addEventListener('click', e => {
        if (e.target === aboutModal) closeModal(aboutModal);
    });
}

document.querySelectorAll('.modal-content .link-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const url = btn.dataset.url;
        if (url) {
            tauriInvoke('open_external', { url }).catch(err =>
                showToast(`Erro ao abrir link: ${err}`, 'error')
            );
        }
    });
});

if (quitBtn) {
    quitBtn.addEventListener('click', () => {
        tauriInvoke('quit_app').catch(() => {});
    });
}

function syncLanguageButtons() {
    if (!window.i18n) return;
    const current = window.i18n.getLanguage();
    document.querySelectorAll('#lang-switcher .lang-btn').forEach(btn => {
        const isActive = btn.dataset.lang === current;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
    });
}

document.querySelectorAll('#lang-switcher .lang-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const lang = btn.dataset.lang;
        if (!lang || !window.i18n || lang === window.i18n.getLanguage()) return;
        window.i18n.setLanguage(lang);
        showToast(
            lang === 'en' ? 'Language set to English' : 'Idioma alterado para Português',
            'info'
        );
    });
});

function applyTranslations() {
    if (!window.i18n) return;
    document.documentElement.lang = window.i18n.getLanguage();
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.dataset.i18n;
        if (key) el.textContent = window.i18n.t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.dataset.i18nPlaceholder;
        if (key) el.placeholder = window.i18n.t(key);
    });
    syncLanguageButtons();
}

function triggerTrayFocusRefresh(forceVisible = false) {
    if ((!forceVisible && document.hidden) || activeTab !== 'ports-view') return;
    const now = Date.now();
    if (now - lastFocusRefreshAt < 1200) return;
    lastFocusRefreshAt = now;
    loadProcesses();
}

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) triggerTrayFocusRefresh();
});
window.addEventListener('focus', () => triggerTrayFocusRefresh());

window.addEventListener('languageChanged', () => {
    applyTranslations();
    syncExplorerMenuButton();
    renderFilteredProcesses();
});

applyTranslations();
renderUnlockerInitialHint();
loadProcesses();
syncExplorerMenuButton();
tauriInvoke('take_initial_unlock_path')
    .then(path => {
        if (path) openUnlockerForPath(path);
    })
    .catch(() => {});

// Auto refresh pausado quando janela oculta ou na aba Unlocker
setInterval(() => {
    if (!document.hidden && activeTab === 'ports-view') {
        loadProcesses();
    }
}, AUTO_REFRESH_INTERVAL);

// ==========================================================================
// Menu de Contexto Flutuante (ARIA Menu + Setas)
// ==========================================================================
let activeContextTarget = null;
let lastContextTrigger = null;
const contextMenu = document.getElementById('context-menu');

function openContextMenu(target, x, y, triggerEl = null) {
    if (!contextMenu) return;
    activeContextTarget = target;
    lastContextTrigger = triggerEl;

    const label = document.getElementById('ctx-port-label');
    if (label) {
        const title = target.displayName || target.ProcessName || window.i18n.t('unknown');
        label.textContent = target.LocalPort ? `:${target.LocalPort} (${title})` : title;
    }

    const pinLabel = document.getElementById('ctx-pin-label');
    if (pinLabel) {
        const isPinned = pinnedApps.has(target.groupKey);
        pinLabel.textContent = isPinned ? window.i18n.t('unpinApp') : window.i18n.t('pinApp');
    }

    const killPidLabel = document.getElementById('ctx-kill-pid-label');
    if (killPidLabel) {
        const count = target.pids ? target.pids.length : 1;
        killPidLabel.textContent =
            count > 1 ? `Forçar encerramento (${count})` : 'Forçar encerramento';
    }

    const rttBadge = document.getElementById('ctx-rtt-badge');
    const cachedHealth = target.LocalPort ? healthStatusCache.get(target.LocalPort) : null;
    if (rttBadge) {
        if (cachedHealth && cachedHealth.status === 'online' && cachedHealth.rtt !== null) {
            rttBadge.textContent = `${cachedHealth.statusText} (${cachedHealth.rtt}ms)`;
            const speed = cachedHealth.rtt < 50 ? 'fast' : cachedHealth.rtt < 150 ? 'med' : 'slow';
            rttBadge.className = `ctx-badge ${speed}`;
        } else {
            rttBadge.className = 'ctx-badge hidden';
        }
    }

    const hasPort = Boolean(target.LocalPort);
    const copyUrlBtn = document.getElementById('ctx-copy-url');
    const copyCurlBtn = document.getElementById('ctx-copy-curl');
    const shareBtn = document.getElementById('ctx-share-network');
    if (copyUrlBtn) copyUrlBtn.style.display = hasPort ? 'flex' : 'none';
    if (copyCurlBtn) copyCurlBtn.style.display = hasPort ? 'flex' : 'none';
    if (shareBtn) shareBtn.style.display = hasPort ? 'flex' : 'none';

    const hasPath = Boolean(target.Cwd);
    const vscodeBtn = document.getElementById('ctx-open-vscode');
    const termBtn = document.getElementById('ctx-open-terminal');
    const folderBtn = document.getElementById('ctx-open-folder');
    const divPath = document.getElementById('ctx-div-path');
    const divShare = document.getElementById('ctx-div-share');
    if (vscodeBtn) vscodeBtn.style.display = hasPath ? 'flex' : 'none';
    if (termBtn) termBtn.style.display = hasPath ? 'flex' : 'none';
    if (folderBtn) folderBtn.style.display = hasPath ? 'flex' : 'none';
    if (divPath) divPath.style.display = hasPath ? 'block' : 'none';
    if (divShare) divShare.style.display = hasPort ? 'block' : 'none';

    contextMenu.classList.remove('hidden');

    const rect = contextMenu.getBoundingClientRect();
    let posX = x;
    let posY = y;
    if (posX + rect.width > window.innerWidth - 8) posX = window.innerWidth - rect.width - 8;
    if (posY + rect.height > window.innerHeight - 8) posY = window.innerHeight - rect.height - 8;

    contextMenu.style.left = `${Math.max(8, posX)}px`;
    contextMenu.style.top = `${Math.max(8, posY)}px`;

    const visibleItems = getFocusableElements(contextMenu);
    if (visibleItems.length > 0) visibleItems[0].focus();
}

function closeContextMenu() {
    if (contextMenu && !contextMenu.classList.contains('hidden')) {
        contextMenu.classList.add('hidden');
        if (lastContextTrigger && typeof lastContextTrigger.focus === 'function') {
            lastContextTrigger.focus();
        }
    }
    activeContextTarget = null;
    lastContextTrigger = null;
}

if (contextMenu) {
    contextMenu.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const items = getFocusableElements(contextMenu);
            if (items.length === 0) return;
            const cur = items.indexOf(document.activeElement);
            const next =
                e.key === 'ArrowDown'
                    ? (cur + 1) % items.length
                    : (cur - 1 + items.length) % items.length;
            items[next].focus();
        }
    });
}

const btnExport = document.getElementById('btn-export');
const exportDropdown = document.getElementById('export-dropdown');

function closeExportDropdown() {
    if (exportDropdown) exportDropdown.classList.add('hidden');
    if (btnExport) btnExport.setAttribute('aria-expanded', 'false');
}

if (btnExport && exportDropdown) {
    btnExport.addEventListener('click', e => {
        e.stopPropagation();
        const willOpen = exportDropdown.classList.contains('hidden');
        exportDropdown.classList.toggle('hidden', !willOpen);
        btnExport.setAttribute('aria-expanded', String(willOpen));
        if (willOpen) {
            const items = getFocusableElements(exportDropdown);
            if (items.length > 0) items[0].focus();
        }
    });
}

document.addEventListener('click', e => {
    if (contextMenu && !contextMenu.contains(e.target)) closeContextMenu();
    if (
        exportDropdown &&
        btnExport &&
        !exportDropdown.contains(e.target) &&
        !btnExport.contains(e.target)
    ) {
        closeExportDropdown();
    }
});

window.addEventListener(
    'scroll',
    e => {
        if (contextMenu && contextMenu.contains(e.target)) return;
        closeContextMenu();
    },
    true
);

// Context menu actions
const ctxPinApp = document.getElementById('ctx-pin-app');
if (ctxPinApp) {
    ctxPinApp.addEventListener('click', () => {
        if (activeContextTarget?.groupKey) togglePinApp(activeContextTarget.groupKey);
        closeContextMenu();
    });
}

const ctxCopyUrl = document.getElementById('ctx-copy-url');
if (ctxCopyUrl) {
    ctxCopyUrl.addEventListener('click', () => {
        if (activeContextTarget?.LocalPort) {
            const url = `http://localhost:${activeContextTarget.LocalPort}`;
            navigator.clipboard
                .writeText(url)
                .then(() => showToast(`Copiado: ${url}`, 'success'))
                .catch(() => showToast('Falha ao copiar URL', 'error'));
        }
        closeContextMenu();
    });
}

const ctxCopyCurl = document.getElementById('ctx-copy-curl');
if (ctxCopyCurl) {
    ctxCopyCurl.addEventListener('click', () => {
        if (activeContextTarget?.LocalPort) {
            const cmd = `curl -i http://localhost:${activeContextTarget.LocalPort}`;
            navigator.clipboard
                .writeText(cmd)
                .then(() => showToast('Comando cURL copiado', 'success'))
                .catch(() => showToast('Falha ao copiar cURL', 'error'));
        }
        closeContextMenu();
    });
}

const ctxOpenVsCode = document.getElementById('ctx-open-vscode');
if (ctxOpenVsCode) {
    ctxOpenVsCode.addEventListener('click', () => {
        if (activeContextTarget?.Cwd) {
            tauriInvoke('open_in_vscode', { path: activeContextTarget.Cwd }).catch(err =>
                showToast(`Erro ao abrir VS Code: ${err}`, 'error')
            );
        }
        closeContextMenu();
    });
}

const ctxOpenTerminal = document.getElementById('ctx-open-terminal');
if (ctxOpenTerminal) {
    ctxOpenTerminal.addEventListener('click', () => {
        if (activeContextTarget?.Cwd) {
            tauriInvoke('open_in_terminal', { path: activeContextTarget.Cwd }).catch(err =>
                showToast(`Erro ao abrir Terminal: ${err}`, 'error')
            );
        }
        closeContextMenu();
    });
}

const ctxOpenFolder = document.getElementById('ctx-open-folder');
if (ctxOpenFolder) {
    ctxOpenFolder.addEventListener('click', () => {
        if (activeContextTarget?.Cwd) {
            tauriInvoke('open_folder', { path: activeContextTarget.Cwd }).catch(err =>
                showToast(`Erro ao abrir pasta: ${err}`, 'error')
            );
        }
        closeContextMenu();
    });
}

const ctxKillGraceful = document.getElementById('ctx-kill-graceful');
if (ctxKillGraceful) {
    ctxKillGraceful.addEventListener('click', async () => {
        if (!activeContextTarget) return;
        const target = activeContextTarget;
        const pids = target.pids || [target.PID];
        closeContextMenu();
        if ((target.Category || '').toLowerCase() === 'system') {
            const confirmed = await showConfirm({
                title: 'Processo do Sistema Windows',
                message: `${target.displayName || target.ProcessName} é um processo do sistema.\nDeseja realmente encerrar?`,
                confirmLabel: 'Encerrar mesmo assim'
            });
            if (!confirmed) return;
        }
        if (pids.length > 1) {
            killProcessGroup(pids, true);
        } else {
            killProcess(pids[0], null, true);
        }
    });
}

const ctxKillPid = document.getElementById('ctx-kill-pid');
if (ctxKillPid) {
    ctxKillPid.addEventListener('click', async () => {
        if (!activeContextTarget) return;
        const target = activeContextTarget;
        const pids = target.pids || [target.PID];
        closeContextMenu();
        if ((target.Category || '').toLowerCase() === 'system') {
            const confirmed = await showConfirm({
                title: 'Processo do Sistema Windows',
                message: `${target.displayName || target.ProcessName} é um processo do sistema.\nFinalizá-lo pode causar instabilidade.\n\nDeseja realmente forçar o encerramento?`,
                confirmLabel: 'Forçar encerramento'
            });
            if (!confirmed) return;
        }
        if (pids.length > 1) {
            killProcessGroup(pids, false);
        } else {
            killProcess(pids[0], null, false);
        }
    });
}

const ctxKillTree = document.getElementById('ctx-kill-tree');
if (ctxKillTree) {
    ctxKillTree.addEventListener('click', async () => {
        if (!activeContextTarget) return;
        const pid = activeContextTarget.PID;
        closeContextMenu();
        const confirmed = await showConfirm({
            title: 'Encerrar árvore de processos',
            message: window.i18n.t('killTreeConfirm', { pid }),
            confirmLabel: 'Encerrar árvore'
        });
        if (confirmed) {
            try {
                const res = await tauriInvoke('kill_process_tree', { pid });
                if (res && res.success) {
                    showToast(`Árvore do PID ${pid} encerrada`, 'success');
                    loadProcesses();
                } else {
                    showToast(
                        `${window.i18n.t('errorKillingProcess')}: ${res?.error || 'Erro desconhecido'}`,
                        'error'
                    );
                }
            } catch (err) {
                showToast(`${window.i18n.t('errorKillingProcess')}: ${err}`, 'error');
            }
        }
    });
}

const ctxKillAdmin = document.getElementById('ctx-kill-admin');
if (ctxKillAdmin) {
    ctxKillAdmin.addEventListener('click', async () => {
        if (!activeContextTarget) return;
        const pid = activeContextTarget.PID;
        closeContextMenu();
        const confirmed = await showConfirm({
            title: 'Encerrar como Administrador (UAC)',
            message: window.i18n.t('killAdminConfirm', { pid }),
            confirmLabel: 'Solicitar UAC'
        });
        if (confirmed) {
            try {
                const res = await tauriInvoke('kill_process_elevated', { pid });
                if (res && res.success) {
                    showToast(`PID ${pid} encerrado como Admin`, 'success');
                    loadProcesses();
                } else {
                    showToast(
                        `${window.i18n.t('errorKillingProcess')}: ${res?.error || 'Falha na elevação'}`,
                        'error'
                    );
                }
            } catch (err) {
                showToast(`${window.i18n.t('errorKillingProcess')}: ${err}`, 'error');
            }
        }
    });
}

// ==========================================================================
// Exportadores (Markdown & .env.local) com Toast
// ==========================================================================
const btnExportMd = document.getElementById('btn-export-markdown');
if (btnExportMd) {
    btnExportMd.addEventListener('click', () => {
        closeExportDropdown();
        const withPorts = allProcesses.filter(p => p.HasPort);
        if (withPorts.length === 0) {
            showToast('Nenhuma porta ativa para exportar', 'info');
            return;
        }

        const header =
            '| Porta | Processo | Tipo | PID | Memória | Pasta / Detalhes |\n|---|---|---|---|---|---|';
        const rows = withPorts.map(p => {
            const mem = p.MemoryMb && p.MemoryMb > 0 ? `${p.MemoryMb} MB` : '-';
            const desc = p.Cwd || p.Details || '-';
            const ports = window.ProcessUtils.getProcessPorts(p)
                .map(b => `:${b.LocalPort}`)
                .join(', ');
            return `| ${ports} | ${p.DisplayName || p.ProcessName} | ${p.Category} | ${p.PID} | ${mem} | ${desc} |`;
        });
        const markdown = `# Taskvasne - Portas Ativas (${new Date().toLocaleTimeString()})\n\n${header}\n${rows.join('\n')}\n`;
        navigator.clipboard
            .writeText(markdown)
            .then(() => showToast(window.i18n.t('exportSuccess'), 'success'))
            .catch(() => showToast('Falha ao copiar para a área de transferência', 'error'));
    });
}

const btnExportEnv = document.getElementById('btn-export-env');
if (btnExportEnv) {
    btnExportEnv.addEventListener('click', () => {
        closeExportDropdown();
        const withPorts = allProcesses.filter(p => p.HasPort);
        if (withPorts.length === 0) {
            showToast('Nenhuma porta ativa para exportar', 'info');
            return;
        }

        const lines = [
            `# Gerado por Taskvasne em ${new Date().toLocaleString()}`,
            '# Sincronização de portas locais'
        ];
        withPorts.forEach(p => {
            const name = (p.ProjectName || p.DisplayName || p.ProcessName)
                .replace(/[^a-zA-Z0-9_]/g, '_')
                .toUpperCase();
            const firstPort = window.ProcessUtils.getProcessPorts(p)[0]?.LocalPort;
            if (firstPort) {
                lines.push(`${name}_PORT=${firstPort}`);
                lines.push(`${name}_URL=http://localhost:${firstPort}`);
            }
        });
        navigator.clipboard
            .writeText(lines.join('\n') + '\n')
            .then(() => showToast(window.i18n.t('exportSuccess'), 'success'))
            .catch(() => showToast('Falha ao copiar para a área de transferência', 'error'));
    });
}

// ==========================================================================
// Tauri Event Listeners (com debounce de 250ms em ports-changed)
// ==========================================================================
if (window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen) {
    window.__TAURI__.event.listen('ports-changed', () => {
        if (document.hidden || activeTab !== 'ports-view') return;
        clearTimeout(portsChangedTimer);
        portsChangedTimer = setTimeout(() => loadProcesses(), 250);
    });
    window.__TAURI__.event.listen('window-shown', () => {
        triggerTrayFocusRefresh(true);
    });
    window.__TAURI__.event.listen('open-unlocker', event => {
        if (typeof event.payload === 'string' && event.payload.trim()) {
            openUnlockerForPath(event.payload);
        }
    });

    const containerEl = document.querySelector('.container');
    const setDropHighlight = active => {
        if (containerEl) containerEl.classList.toggle('drop-active', active);
        if (unlockerView) unlockerView.classList.toggle('drop-active', active);
    };

    window.__TAURI__.event.listen('tauri://drag-enter', () => setDropHighlight(true));
    window.__TAURI__.event.listen('tauri://drag-leave', () => setDropHighlight(false));
    window.__TAURI__.event.listen('tauri://drag-drop', event => {
        setDropHighlight(false);
        const paths =
            event.payload && Array.isArray(event.payload.paths) ? event.payload.paths : [];
        if (paths.length > 0 && typeof paths[0] === 'string' && paths[0].trim()) {
            openUnlockerForPath(paths[0]);
            showToast('Pasta recebida — inspecionando bloqueios...', 'info');
        }
    });
}

// ==========================================================================
// Compartilhamento na Rede Local (Wi-Fi / QR Code)
// ==========================================================================
const ctxShareNetwork = document.getElementById('ctx-share-network');
const shareModal = document.getElementById('share-modal');
const closeShareBtn = document.getElementById('close-share');
const shareUrlInput = document.getElementById('share-url-input');
const btnCopyShareUrl = document.getElementById('btn-copy-share-url');
const shareQrContainer = document.getElementById('share-qr-container');

if (ctxShareNetwork) {
    ctxShareNetwork.addEventListener('click', async () => {
        if (!activeContextTarget?.LocalPort) return;
        const portNum = activeContextTarget.LocalPort;
        closeContextMenu();

        try {
            const localIp = await tauriInvoke('get_local_ip');
            const shareUrl = `http://${localIp}:${portNum}`;

            if (shareUrlInput) shareUrlInput.value = shareUrl;
            if (shareQrContainer && window.createQrSvg) {
                shareQrContainer.innerHTML = window.createQrSvg(shareUrl, 160);
            }
            openModal(shareModal);
        } catch {
            showToast(window.i18n.t('networkIpError'), 'error');
        }
    });
}

if (closeShareBtn) closeShareBtn.addEventListener('click', () => closeModal(shareModal));
if (shareModal) {
    shareModal.addEventListener('click', e => {
        if (e.target === shareModal) closeModal(shareModal);
    });
}

if (btnCopyShareUrl && shareUrlInput) {
    btnCopyShareUrl.addEventListener('click', () => {
        navigator.clipboard
            .writeText(shareUrlInput.value)
            .then(() => showToast('URL copiada', 'success'))
            .catch(() => showToast('Falha ao copiar URL', 'error'));
    });
}
