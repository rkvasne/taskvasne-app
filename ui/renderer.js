/* global AbortController, fetch, clearTimeout, navigator, performance, localStorage */

// Configuration Constants
const AUTO_REFRESH_INTERVAL = 5000; // 5 seconds - sync with README documentation
const ANIMATION_DURATION = 300; // 300ms - sync with CSS transition duration
const PINNED_STORAGE_KEY = 'taskvasne_pinned_apps';

const listElement = document.getElementById('port-list');
const refreshBtn = document.getElementById('refresh');
const aboutBtn = document.getElementById('about');
const quitBtn = document.getElementById('quit');
const aboutModal = document.getElementById('about-modal');
const closeAboutBtn = document.getElementById('close-about');
const statusBanner = document.getElementById('status-banner');
const closeStatusBtn = document.getElementById('close-status');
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
const statusBarSummary = document.getElementById('status-bar-summary');
const statusTcpCount = document.getElementById('status-tcp-count');
const statusUdpCount = document.getElementById('status-udp-count');

let allProcesses = [];
let activePortFilter = 'all';
let activeCategory = 'all';
let searchQuery = '';
let sortBy = 'smart';
let sortDir = 'desc';
let currentLockedPath = '';
let currentLockedProcesses = [];
let explorerMenuRegistered = false;

const expandedGroups = new Set();
const healthStatusCache = new Map();
const latencyHistoryMap = new Map();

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
    if (pinnedApps.has(groupKey)) {
        pinnedApps.delete(groupKey);
    } else {
        pinnedApps.add(groupKey);
    }
    savePinnedApps(pinnedApps);
    renderFilteredProcesses();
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

// Auto-hide status banner after 6 seconds
if (statusBanner) {
    setTimeout(() => {
        statusBanner.classList.add('fade-out');
        setTimeout(() => {
            statusBanner.style.display = 'none';
        }, 500);
    }, 6000);

    if (closeStatusBtn) {
        closeStatusBtn.addEventListener('click', () => {
            statusBanner.style.display = 'none';
        });
    }
}

function switchTab(target) {
    if (!mainTabs) return;
    mainTabs.querySelectorAll('.tab-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.tab === target);
    });

    if (target === 'ports-view') {
        portsView.classList.remove('hidden');
        unlockerView.classList.add('hidden');
    } else if (target === 'unlocker-view') {
        portsView.classList.add('hidden');
        unlockerView.classList.remove('hidden');
        if (unlockerPathInput) unlockerPathInput.focus();
    }
}

// Tab navigation
if (mainTabs) {
    mainTabs.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            switchTab(btn.dataset.tab);
        });
    });
}

// Port state filter pills (Todos | Com porta | Sem porta)
if (portStateFilters) {
    portStateFilters.querySelectorAll('.port-filter-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            portStateFilters
                .querySelectorAll('.port-filter-pill')
                .forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            activePortFilter = pill.dataset.portFilter || 'all';
            updateFilterCounts(allProcesses);
            renderFilteredProcesses();
        });
    });
}

// Category filter buttons
if (categoryFilters) {
    categoryFilters.querySelectorAll('.filter-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            categoryFilters
                .querySelectorAll('.filter-pill')
                .forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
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

// Sortable table headers
function updateSortIndicators() {
    if (!tableHeader) return;
    tableHeader.querySelectorAll('.th-col.sortable').forEach(col => {
        const key = col.dataset.sort;
        const arrow = col.querySelector('.sort-arrow');
        if (key === sortBy) {
            col.classList.add('sorted');
            if (arrow) arrow.textContent = sortDir === 'asc' ? '▲' : '▼';
        } else {
            col.classList.remove('sorted');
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

// Search input handling
if (searchInput) {
    searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value.trim();
        if (clearSearchBtn) {
            clearSearchBtn.classList.toggle('hidden', searchQuery.length === 0);
        }
        renderFilteredProcesses();
    });

    searchInput.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            searchInput.value = '';
            searchQuery = '';
            if (clearSearchBtn) clearSearchBtn.classList.add('hidden');
            renderFilteredProcesses();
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

// Kill All Dev button
if (btnKillDev) {
    btnKillDev.addEventListener('click', async () => {
        const devProcs = allProcesses.filter(
            p => p.HasPort && (p.Category || '').toLowerCase() === 'dev'
        );
        const count = new Set(devProcs.map(p => p.PID)).size;
        if (count === 0) return;

        const confirmed = window.confirm(window.i18n.t('killAllDevConfirm', { count }));
        if (!confirmed) return;

        btnKillDev.disabled = true;
        try {
            await tauriInvoke('kill_all_dev');
            await loadProcesses();
        } catch (e) {
            alert(`Erro ao parar processos dev: ${e}`);
        } finally {
            btnKillDev.disabled = false;
        }
    });
}

// Kill Orphans (Zombies) button
if (btnKillOrphans) {
    btnKillOrphans.addEventListener('click', async () => {
        const orphanProcs = allProcesses.filter(
            p => p.HasPort && p.IsOrphan && (p.Category || '').toLowerCase() === 'dev'
        );
        const count = new Set(orphanProcs.map(p => p.PID)).size;
        if (count === 0) return;

        const confirmed = window.confirm(window.i18n.t('killOrphansConfirm', { count }));
        if (!confirmed) return;

        btnKillOrphans.disabled = true;
        try {
            const res = await tauriInvoke('kill_all_orphans');
            if (res && res.success) {
                await loadProcesses();
            } else {
                alert(`Aviso ao limpar zumbis: ${res?.error || 'Erro desconhecido'}`);
                await loadProcesses();
            }
        } catch (e) {
            alert(`Erro ao limpar zumbis: ${e}`);
        } finally {
            btnKillOrphans.disabled = false;
        }
    });
}

/**
 * Generates inline sparkline SVG for latency history
 * @param {Array<number|null>} history
 * @returns {string} SVG HTML
 */
function generateSparklineSvg(history) {
    if (!history || history.length < 2) return '';
    const valid = history.filter(v => typeof v === 'number');
    if (valid.length < 2) return '';

    const width = 36;
    const height = 12;
    const maxVal = Math.max(80, ...valid);
    const minVal = 0;
    const range = Math.max(1, maxVal - minVal);

    const stepX = width / (history.length - 1);
    const points = history.map((val, idx) => {
        const x = (idx * stepX).toFixed(1);
        if (val === null) {
            return `${x},${height}`;
        }
        const clamped = Math.min(val, maxVal);
        const y = (height - ((clamped - minVal) / range) * (height - 2) - 1).toFixed(1);
        return `${x},${y}`;
    });

    const lastVal = valid[valid.length - 1];
    const speedClass = lastVal < 50 ? 'fast' : lastVal < 150 ? 'med' : 'slow';

    return `
      <svg class="sparkline-svg" viewBox="0 0 ${width} ${height}">
        <polyline class="sparkline-line ${speedClass}" points="${points.join(' ')}" />
      </svg>
    `;
}

/**
 * Helper to invoke Tauri IPC safely
 * @param {string} cmd
 * @param {Object} args
 * @returns {Promise<any>}
 */
async function tauriInvoke(cmd, args = {}) {
    if (window.__TAURI__ && window.__TAURI__.core) {
        return await window.__TAURI__.core.invoke(cmd, args);
    }
    if (window.__TAURI_INTERNALS__) {
        return await window.__TAURI_INTERNALS__.invoke(cmd, args);
    }
    throw new Error('Tauri API indisponível');
}

/**
 * HTTP health probe for local ports with latency (RTT) measurement and history
 * @param {number} portNum
 * @returns {Promise<{status: string, rtt: number|null, statusText: string|null, history: Array<number|null>}>}
 */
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

        const history = latencyHistoryMap.get(portNum) || [];
        history.push(rtt);
        if (history.length > 8) history.shift();
        latencyHistoryMap.set(portNum, history);

        const info = { status: 'online', rtt, statusText, history };
        healthStatusCache.set(portNum, info);
        return info;
    } catch {
        const history = latencyHistoryMap.get(portNum) || [];
        history.push(null);
        if (history.length > 8) history.shift();
        latencyHistoryMap.set(portNum, history);

        const info = { status: 'offline', rtt: null, statusText: null, history };
        healthStatusCache.set(portNum, info);
        return info;
    }
}

/**
 * Updates count indicators on port-state and category filter pills
 * @param {Array<Object>} procs
 */
function updateFilterCounts(procs) {
    const utils = window.ProcessUtils;
    const allGroups = utils.groupProcesses(procs, pinnedApps);
    const withPortGroups = utils.groupProcesses(
        procs.filter(p => p.HasPort),
        pinnedApps
    );
    const withoutPortGroups = utils.groupProcesses(
        procs.filter(p => !p.HasPort),
        pinnedApps
    );

    const setEl = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setEl('count-port-all', allGroups.length);
    setEl('count-port-with', withPortGroups.length);
    setEl('count-port-without', withoutPortGroups.length);

    const scopedByPort = utils.filterProcesses(procs, {
        portFilter: activePortFilter,
        category: 'all',
        query: ''
    });
    const scopedGroups = utils.groupProcesses(scopedByPort, pinnedApps);

    const counts = {
        all: scopedGroups.length,
        dev: 0,
        database: 0,
        app: 0,
        system: 0
    };

    scopedGroups.forEach(g => {
        if (counts[g.category] !== undefined) {
            counts[g.category]++;
        }
    });

    Object.keys(counts).forEach(key => {
        setEl(`count-${key}`, counts[key]);
    });
}

/**
 * Synchronizes process state and purges dead ports from health/latency caches
 * @param {Array<Object>} newProcesses
 */
function syncProcessesState(newProcesses) {
    allProcesses = newProcesses || [];
    const currentPortSet = new Set();
    for (const proc of allProcesses) {
        for (const b of window.ProcessUtils.getProcessPorts(proc)) {
            currentPortSet.add(b.LocalPort);
        }
    }
    for (const key of healthStatusCache.keys()) {
        if (!currentPortSet.has(key)) {
            healthStatusCache.delete(key);
        }
    }
    for (const key of latencyHistoryMap.keys()) {
        if (!currentPortSet.has(key)) {
            latencyHistoryMap.delete(key);
        }
    }
    updateFilterCounts(allProcesses);
    renderFilteredProcesses();
}

/**
 * Loads and displays all active processes (with and without open ports)
 * @async
 * @returns {Promise<void>}
 */
async function loadProcesses() {
    if (listElement.children.length === 0) {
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
        listElement.innerHTML = `<div class="empty-state">${escapeHtml(window.i18n.t('loadingError'))}: ${escapeHtml(error)}</div>`;
    }
}

/**
 * Filters, groups, and sorts allProcesses, then renders
 */
function renderFilteredProcesses() {
    const utils = window.ProcessUtils;
    const filtered = utils.filterProcesses(allProcesses, {
        portFilter: activePortFilter,
        category: activeCategory,
        query: searchQuery
    });
    const groups = utils.groupProcesses(filtered, pinnedApps);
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
    probePort(portNum).then(health => {
        const dot = item.querySelector(`[data-health-port="${portNum}"]`);
        const latencyBadge = item.querySelector(`[data-latency-port="${portNum}"]`);
        const sparklineSpan = item.querySelector(`[data-sparkline-port="${portNum}"]`);
        if (dot) {
            dot.className = `health-dot ${health.status}`;
            dot.title =
                health.status === 'online'
                    ? `Servidor HTTP respondendo (${health.statusText}, ${health.rtt}ms)`
                    : 'Porta aberta (sem resposta HTTP direta)';
        }
        if (latencyBadge && health.status === 'online' && health.rtt !== null) {
            latencyBadge.textContent = `${health.rtt}ms`;
            const speedClass = health.rtt < 50 ? 'fast' : health.rtt < 150 ? 'med' : 'slow';
            latencyBadge.className = `latency-badge ${speedClass}`;
            latencyBadge.title = `Tempo de resposta RTT: ${health.rtt}ms (${health.statusText})`;
        }
        if (sparklineSpan && health.history) {
            sparklineSpan.innerHTML = generateSparklineSvg(health.history);
        }
    });
}

/**
 * Renders grouped processes in the UI
 * @param {Array<Object>} groups
 */
function renderProcessGroups(groups) {
    const utils = window.ProcessUtils;
    const totalGroups = utils.groupProcesses(allProcesses, pinnedApps).length;

    // Count unique TCP and UDP ports across allProcesses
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

    const headerTitle = document.querySelector('.header .title');
    if (headerTitle) {
        const isFiltered = searchQuery || activeCategory !== 'all' || activePortFilter !== 'all';
        const badgeCount = isFiltered ? `${groups.length}/${totalGroups}` : `${totalGroups}`;
        headerTitle.innerHTML = `Taskvasne <span class="active-count-badge" title="Apps monitorados">${badgeCount}</span>`;
    }

    if (tabPortsCount) {
        tabPortsCount.textContent = totalGroups;
    }

    if (statusBarSummary) {
        statusBarSummary.textContent = window.i18n.t('monitoringSummary', {
            apps: totalGroups,
            ports: totalPortsCount
        });
    }
    if (statusTcpCount) {
        statusTcpCount.textContent = `TCP: ${tcpSet.size}`;
    }
    if (statusUdpCount) {
        statusUdpCount.textContent = `UDP: ${udpSet.size}`;
    }

    // Atualiza botão Kill All Dev
    const devProcesses = allProcesses.filter(
        p => p.HasPort && (p.Category || '').toLowerCase() === 'dev'
    );
    const devUniquePids = new Set(devProcesses.map(p => p.PID));
    if (btnKillDev && devCountLabel) {
        devCountLabel.textContent = devUniquePids.size;
        btnKillDev.classList.toggle('hidden', devUniquePids.size === 0);
    }

    // Atualiza botão Kill Orphans (Zumbis)
    const orphanProcesses = allProcesses.filter(
        p => p.HasPort && p.IsOrphan && (p.Category || '').toLowerCase() === 'dev'
    );
    const orphanUniquePids = new Set(orphanProcesses.map(p => p.PID));
    if (btnKillOrphans && orphanCountLabel) {
        orphanCountLabel.textContent = orphanUniquePids.size;
        btnKillOrphans.classList.toggle('hidden', orphanUniquePids.size === 0);
    }

    if (!groups || groups.length === 0) {
        let emptyMsg = window.i18n.t('noPortsFound');
        if (searchQuery) {
            emptyMsg = `Nenhum processo encontrado para "${escapeHtml(searchQuery)}".`;
        } else if (activePortFilter !== 'all' || activeCategory !== 'all') {
            emptyMsg = 'Nenhum processo corresponde aos filtros selecionados.';
        }
        listElement.innerHTML = `
            <div class="empty-state">
                <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
                </svg>
                <span>${emptyMsg}</span>
            </div>
        `;
        return;
    }

    listElement.innerHTML = '';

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

        const orphanTag = group.isOrphan
            ? `<span class="orphan-badge" title="Processo abandonado (processo pai fechado)">👻 ${window.i18n.t('orphanBadge')}</span>`
            : '';

        let ioTooltip = '';
        if (group.totalDiskReadKb > 0 || group.totalDiskWrittenKb > 0) {
            ioTooltip = `I/O: ${group.totalDiskReadKb} KB Lidos / ${group.totalDiskWrittenKb} KB Escritos`;
        }

        const portsSummary = group.hasPort
            ? group.ports.map(b => `:${b.LocalPort} (${b.Protocol})`).join(', ')
            : window.i18n.t('noPortLabel');

        const tooltipLines = [
            `${group.displayName}${isMulti ? ` (${group.children.length} processos)` : ` | PID: ${primaryProc.PID}`}`,
            `Portas: ${portsSummary}`,
            group.isOrphan ? '⚠️ Processo Órfão / Zumbi de Desenvolvimento' : '',
            `Categoria: ${catInfo.label} (${catInfo.desc})`,
            `Executável: ${group.processName}`,
            metricSummary ? `Consumo: ${metricSummary}` : '',
            ioTooltip,
            group.cwd ? `Pasta: ${group.cwd}` : '',
            group.exePath ? `Binário: ${group.exePath}` : ''
        ]
            .filter(Boolean)
            .join('\n');

        item.title = tooltipLines;

        const cachedHealth = group.hasPort ? healthStatusCache.get(group.primaryPort) : null;
        const dotClass = cachedHealth ? `health-dot ${cachedHealth.status}` : 'health-dot unknown';
        const hasRtt =
            cachedHealth && cachedHealth.status === 'online' && cachedHealth.rtt !== null;
        const speedClass = hasRtt
            ? cachedHealth.rtt < 50
                ? 'fast'
                : cachedHealth.rtt < 150
                  ? 'med'
                  : 'slow'
            : '';
        const latencyHtml = hasRtt
            ? `<span class="latency-badge ${speedClass}" data-latency-port="${group.primaryPort}">${cachedHealth.rtt}ms</span>`
            : `<span class="latency-badge hidden" data-latency-port="${group.primaryPort}"></span>`;
        const sparkHtml =
            cachedHealth && cachedHealth.history ? generateSparklineSvg(cachedHealth.history) : '';

        const portCellHtml = group.hasPort
            ? `
                <span class="${dotClass}" data-health-port="${group.primaryPort}"></span>
                <span class="port-number">:${group.primaryPort}</span>
                <span class="protocol-badge ${(group.primaryProtocol || 'TCP').toLowerCase()}">${group.primaryProtocol || 'TCP'}</span>
                ${group.ports.length > 1 ? `<span class="extra-ports-badge" title="${escapeHtml(portsSummary)}">+${group.ports.length - 1}</span>` : ''}
                ${latencyHtml}
                <span class="sparkline-container" data-sparkline-port="${group.primaryPort}">${sparkHtml}</span>
            `
            : `<span class="no-port-badge">${window.i18n.t('noPortLabel')}</span>`;

        const chevronHtml = isMulti
            ? `<button class="group-chevron${isExpanded ? ' expanded' : ''}" title="Expandir/recolher subprocessos">▶</button>`
            : '';

        const countBadgeHtml = isMulti
            ? `<span class="group-count-badge" title="${group.children.length} processos agrupados">${group.children.length}</span>`
            : '';

        const pinHtml = group.isPinned ? `<span class="pin-indicator" title="Fixado">★</span>` : '';

        item.innerHTML = `
          <div class="col-port" title="${group.hasPort ? `Clique para copiar URL (http://localhost:${group.primaryPort})` : 'Sem porta de rede aberta'}">
            ${portCellHtml}
          </div>
          <div class="col-process" title="${escapeHtml(group.displayName)}">
            ${chevronHtml}
            ${pinHtml}
            ${isSafeDataImage(group.iconBase64) ? `<img class="process-icon" src="${group.iconBase64}" alt="" onerror="this.style.display='none'" />` : ''}
            <span class="process-name">${escapeHtml(group.displayName)}</span>
            ${countBadgeHtml}
            ${orphanTag}
          </div>
          <div class="col-metrics" title="${isMulti ? `${group.children.length} PIDs` : `PID: ${primaryProc.PID}`}${metricSummary ? `\nConsumo: ${metricSummary}` : ''}">
            <span class="metrics-val ${heatClass}">${metricSummary || `PID ${primaryProc.PID}`}</span>
          </div>
          <div class="col-category">
            <span class="category-pill ${catInfo.class}" title="${catInfo.desc}">${catInfo.label}</span>
          </div>
          <div class="col-actions actions"></div>
        `;

        const ctxTarget = buildContextTargetFromGroup(group);

        // Right-click context menu
        item.addEventListener('contextmenu', e => {
            e.preventDefault();
            e.stopPropagation();
            openContextMenu(ctxTarget, e.clientX, e.clientY);
        });

        // Port copy click
        const portCol = item.querySelector('.col-port');
        if (group.hasPort && portCol) {
            portCol.style.cursor = 'pointer';
            portCol.onclick = e => {
                e.stopPropagation();
                navigator.clipboard
                    .writeText(`http://localhost:${group.primaryPort}`)
                    .then(() => {
                        const spanPort = portCol.querySelector('.port-number');
                        if (spanPort) {
                            const orig = spanPort.textContent;
                            spanPort.textContent = window.i18n.t('copied');
                            setTimeout(() => {
                                spanPort.textContent = orig;
                            }, 1000);
                        }
                    })
                    .catch(() => {});
            };
            attachPortProbe(item, group.primaryPort);
        }

        // Expand/collapse group or open localhost URL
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
        if (chevronBtn) {
            chevronBtn.onclick = toggleGroupExpand;
        }

        const processNameEl = item.querySelector('.process-name');
        if (processNameEl) {
            if (isMulti) {
                processNameEl.style.cursor = 'pointer';
                processNameEl.onclick = toggleGroupExpand;
            } else if (group.hasPort) {
                processNameEl.style.cursor = 'pointer';
                processNameEl.onclick = e => {
                    e.stopPropagation();
                    tauriInvoke('open_external', {
                        url: `http://localhost:${group.primaryPort}`
                    });
                };
            }
        }

        const actionsContainer = item.querySelector('.actions');
        const isSystem = group.category === 'system';

        // Stop / Close button (graceful -> force for apps, confirm for system)
        const killBtn = document.createElement('button');
        killBtn.className = isSystem ? 'kill-btn icon-only system-warning' : 'kill-btn icon-only';
        killBtn.title = isSystem
            ? `⚠️ ${window.i18n.t('systemProcessWarning')}`
            : isMulti
              ? window.i18n.t('killAllGroup', { count: group.pids.length })
              : `${window.i18n.t('stopProcess')} (${group.processName} - PID ${primaryProc.PID})`;
        killBtn.innerHTML = `
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        `;
        killBtn.onclick = e => {
            e.stopPropagation();
            if (isSystem) {
                const confirmed = window.confirm(
                    `⚠️ Atenção: ${group.displayName} é um processo do Sistema Windows.\n\nFinalizá-lo pode causar instabilidade.\n\nDeseja realmente encerrar?`
                );
                if (!confirmed) return;
            }
            if (isMulti) {
                killProcessGroup(group.pids, !isSystem, item);
            } else {
                killProcess(primaryProc.PID, item, !isSystem);
            }
        };
        actionsContainer.appendChild(killBtn);

        // More Actions button
        const moreBtn = document.createElement('button');
        moreBtn.className = 'action-icon-btn';
        moreBtn.title = window.i18n.t('moreActions');
        moreBtn.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="1.5"></circle>
            <circle cx="12" cy="5" r="1.5"></circle>
            <circle cx="12" cy="19" r="1.5"></circle>
          </svg>
        `;
        moreBtn.onclick = e => {
            e.stopPropagation();
            const rect = moreBtn.getBoundingClientRect();
            openContextMenu(ctxTarget, rect.left - 180, rect.bottom + 4);
        };
        actionsContainer.appendChild(moreBtn);

        listElement.appendChild(item);

        // Render child rows when group is expanded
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
                    ? `
                        <span class="port-number">:${childPrimary.LocalPort}</span>
                        <span class="protocol-badge ${(childPrimary.Protocol || 'TCP').toLowerCase()}">${childPrimary.Protocol || 'TCP'}</span>
                    `
                    : `<span class="child-pid-tag">PID ${child.PID}</span>`;

                childRow.innerHTML = `
                  <div class="col-port">${childPortHtml}</div>
                  <div class="col-process" title="${escapeHtml(child.CommandLine || child.ProcessName)}">
                    <span class="process-name">${escapeHtml(child.ProcessName)}</span>
                    <span class="child-pid-tag">#${child.PID}</span>
                  </div>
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
                    openContextMenu(childCtx, e.clientX, e.clientY);
                });

                const childActions = childRow.querySelector('.actions');
                const childKill = document.createElement('button');
                childKill.className = isSystem
                    ? 'kill-btn icon-only system-warning'
                    : 'kill-btn icon-only';
                childKill.title = `${window.i18n.t('stopProcess')} (PID ${child.PID})`;
                childKill.innerHTML = `
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                `;
                childKill.onclick = e => {
                    e.stopPropagation();
                    if (isSystem) {
                        const confirmed = window.confirm(
                            `⚠️ Encerrar processo do sistema ${child.ProcessName} (PID ${child.PID})?`
                        );
                        if (!confirmed) return;
                    }
                    killProcess(child.PID, childRow, !isSystem);
                };
                childActions.appendChild(childKill);

                const childMore = document.createElement('button');
                childMore.className = 'action-icon-btn';
                childMore.title = window.i18n.t('moreActions');
                childMore.innerHTML = `
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="1.5"></circle>
                    <circle cx="12" cy="5" r="1.5"></circle>
                    <circle cx="12" cy="19" r="1.5"></circle>
                  </svg>
                `;
                childMore.onclick = e => {
                    e.stopPropagation();
                    const rect = childMore.getBoundingClientRect();
                    openContextMenu(childCtx, rect.left - 180, rect.bottom + 4);
                };
                childActions.appendChild(childMore);

                childrenWrap.appendChild(childRow);
            });

            listElement.appendChild(childrenWrap);
        }
    });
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

/**
 * Kills a single process by PID (tries graceful first when requested, then force, then UAC offer)
 * @async
 * @param {number|string} pid
 * @param {HTMLElement|null} btnElement
 * @param {boolean} [graceful=false]
 */
async function killProcess(pid, btnElement = null, graceful = false) {
    let row = null;
    if (btnElement) {
        row = btnElement.closest('.port-item');
        if (row) {
            row.classList.add('removing');
        }
    }

    try {
        const cmd = graceful ? 'kill_process_graceful' : 'kill_process';
        const result = await tauriInvoke(cmd, { pid: parseInt(pid, 10) });

        if (result && result.success) {
            setTimeout(() => {
                loadProcesses();
            }, ANIMATION_DURATION);
        } else {
            if (row) row.classList.remove('removing');
            const errMsg = result && result.error ? result.error : 'Erro desconhecido';
            const tryAdmin = window.confirm(
                `${window.i18n.t('errorKillingProcess')}: ${errMsg}\n\n${window.i18n.t('killAdminConfirm', { pid })}`
            );
            if (tryAdmin) {
                if (row) row.classList.add('removing');
                const adminRes = await tauriInvoke('kill_process_elevated', {
                    pid: parseInt(pid, 10)
                });
                if (adminRes && adminRes.success) {
                    setTimeout(() => {
                        loadProcesses();
                    }, ANIMATION_DURATION);
                } else {
                    if (row) row.classList.remove('removing');
                    alert(
                        `${window.i18n.t('errorKillingProcess')}: ${adminRes?.error || 'Falha na elevação'}`
                    );
                }
            }
        }
    } catch (err) {
        if (row) row.classList.remove('removing');
        alert(`${window.i18n.t('errorKillingProcess')}: ${err}`);
    }
}

async function killProcessGroup(pids, graceful = true, btnElement = null) {
    const row = btnElement ? btnElement.closest('.port-item') : null;
    if (row) row.classList.add('removing');

    try {
        const res = await tauriInvoke('kill_process_group', { pids, graceful });
        if (res && res.killed_count > 0) {
            setTimeout(() => {
                loadProcesses();
            }, ANIMATION_DURATION);
        } else {
            if (row) row.classList.remove('removing');
            const errMsg = res?.errors?.join('\n') || 'Erro desconhecido';
            alert(`${window.i18n.t('errorKillingProcess')}:\n${errMsg}`);
        }
    } catch (err) {
        if (row) row.classList.remove('removing');
        alert(`${window.i18n.t('errorKillingProcess')}: ${err}`);
    }
}

window.killProcess = killProcess;

// ==========================================================================
// Desbloqueador de Pastas (Unlocker Logic) + Explorer Context Menu
// ==========================================================================

async function syncExplorerMenuButton() {
    if (!btnToggleExplorerMenu || !explorerMenuLabel) return;
    try {
        explorerMenuRegistered = await tauriInvoke('is_context_menu_registered');
        btnToggleExplorerMenu.classList.toggle('active', explorerMenuRegistered);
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
            } else {
                await tauriInvoke('register_context_menu');
            }
            await syncExplorerMenuButton();
        } catch (err) {
            alert(`Erro ao atualizar menu do Explorer: ${err}`);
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

    lockedListElement.innerHTML = `
        <div class="skeleton-card"><div class="skeleton-badge"></div><div class="skeleton-lines"><div class="skeleton-line" style="width: 60%;"></div><div class="skeleton-line" style="width: 40%;"></div></div></div>
        <div class="skeleton-card"><div class="skeleton-badge"></div><div class="skeleton-lines"><div class="skeleton-line" style="width: 70%;"></div><div class="skeleton-line" style="width: 50%;"></div></div></div>
    `;
    if (unlockerActionBar) unlockerActionBar.classList.add('hidden');

    try {
        const result = await tauriInvoke('inspect_locked_path', { pathStr: currentLockedPath });
        currentLockedProcesses = result || [];
        renderLockedProcesses(currentLockedProcesses);
    } catch (err) {
        lockedListElement.innerHTML = `<div class="empty-state">${escapeHtml(window.i18n.t('loadingError'))}: ${escapeHtml(err)}</div>`;
    }
}

function renderLockedProcesses(procs) {
    if (!procs || procs.length === 0) {
        if (unlockerActionBar) unlockerActionBar.classList.add('hidden');
        lockedListElement.innerHTML = `
            <div class="success-state">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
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
                ${p.CommandLine ? `<div class="locked-item-sub" style="opacity: 0.4;" title="${escapeHtml(p.CommandLine)}">${escapeHtml(p.CommandLine)}</div>` : ''}
            </div>
            <div class="actions">
                <button class="kill-btn ${p.IsSystem ? 'system-warning' : ''}" title="${p.IsSystem ? window.i18n.t('systemProcessWarning') : window.i18n.t('stopProcess')}">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="margin-right: 4px;"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
                    ${window.i18n.t('stop')}
                </button>
            </div>
        `;

        const killBtn = item.querySelector('.kill-btn');
        killBtn.onclick = async () => {
            if (p.IsSystem) {
                const confirmed = window.confirm(
                    `⚠️ ${p.ProcessName} é um processo crítico do sistema. Tem certeza que deseja encerrar?`
                );
                if (!confirmed) return;
            }
            try {
                await tauriInvoke('kill_process', { pid: p.PID });
                inspectPath(currentLockedPath);
            } catch (err) {
                alert(`Erro ao encerrar processo: ${err}`);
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
        if (e.key === 'Enter') {
            inspectPath(unlockerPathInput.value);
        }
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
        lockedListElement.innerHTML = `
            <div class="empty-state initial-hint">
                <div>Cole o caminho de uma pasta bloqueada acima e clique em <b>Verificar</b>.</div>
            </div>
        `;
    });
}

if (btnPastePath) {
    btnPastePath.addEventListener('click', async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (text && unlockerPathInput) {
                unlockerPathInput.value = text.trim();
                if (clearUnlockerPath) clearUnlockerPath.classList.remove('hidden');
                inspectPath(text);
            }
        } catch {
            if (unlockerPathInput) unlockerPathInput.focus();
        }
    });
}

if (btnReleaseAll) {
    btnReleaseAll.addEventListener('click', async () => {
        if (!currentLockedPath) return;
        const hasSystem = currentLockedProcesses.some(p => p.IsSystem);
        if (hasSystem) {
            const conf = window.confirm(
                '⚠️ Alguns dos processos são do sistema Windows. Deseja mesmo forçar a liberação?'
            );
            if (!conf) return;
        }

        btnReleaseAll.disabled = true;
        try {
            const res = await tauriInvoke('release_locked_path', { pathStr: currentLockedPath });
            if (res && res.success) {
                inspectPath(currentLockedPath);
            } else {
                const errors = res && res.errors ? res.errors.join('\n') : 'Erro ao liberar pasta';
                alert(`Avisos:\n${errors}`);
                inspectPath(currentLockedPath);
            }
        } catch (err) {
            alert(`Erro ao liberar: ${err}`);
        } finally {
            btnReleaseAll.disabled = false;
        }
    });
}

// Global Keyboard Shortcuts
window.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        switchTab('ports-view');
        if (searchInput) {
            searchInput.focus();
            searchInput.select();
        }
    }

    if (e.key === 'F5' || (e.ctrlKey && e.key.toLowerCase() === 'r')) {
        e.preventDefault();
        if (unlockerView && !unlockerView.classList.contains('hidden')) {
            if (unlockerPathInput && unlockerPathInput.value) {
                inspectPath(unlockerPathInput.value);
            }
        } else {
            loadProcesses();
        }
    }

    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (btnKillDev && !btnKillDev.classList.contains('hidden')) {
            btnKillDev.click();
        }
    }
});

refreshBtn.addEventListener('click', () => {
    const icon = refreshBtn.querySelector('svg');
    if (icon) icon.classList.add('spinning');

    loadProcesses().finally(() => {
        if (icon) icon.classList.remove('spinning');
    });
});

aboutBtn.addEventListener('click', () => {
    aboutModal.classList.remove('hidden');
});

closeAboutBtn.addEventListener('click', () => {
    aboutModal.classList.add('hidden');
});

aboutModal.addEventListener('click', e => {
    if (e.target === aboutModal) {
        aboutModal.classList.add('hidden');
    }
});

document.querySelectorAll('.modal-content .link-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const url = btn.dataset.url;
        if (url) {
            tauriInvoke('open_external', { url });
        }
    });
});

quitBtn.addEventListener('click', () => {
    tauriInvoke('quit_app');
});

function applyTranslations() {
    if (!window.i18n) return;
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.dataset.i18n;
        if (key) {
            el.textContent = window.i18n.t(key);
        }
    });
}

window.addEventListener('languageChanged', () => {
    applyTranslations();
    syncExplorerMenuButton();
    renderFilteredProcesses();
});
applyTranslations();

// Initial load
loadProcesses();
syncExplorerMenuButton();
tauriInvoke('take_initial_unlock_path')
    .then(path => {
        if (path) openUnlockerForPath(path);
    })
    .catch(() => {});

// Auto refresh every 5s
setInterval(loadProcesses, AUTO_REFRESH_INTERVAL);

// ==========================================================================
// Menu de Contexto Flutuante (Context Menu Logic)
// ==========================================================================
let activeContextTarget = null;
const contextMenu = document.getElementById('context-menu');

function openContextMenu(target, x, y) {
    if (!contextMenu) return;
    activeContextTarget = target;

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
    const winWidth = window.innerWidth;
    const winHeight = window.innerHeight;

    let posX = x;
    let posY = y;

    if (posX + rect.width > winWidth - 8) {
        posX = winWidth - rect.width - 8;
    }
    if (posY + rect.height > winHeight - 8) {
        posY = winHeight - rect.height - 8;
    }

    contextMenu.style.left = `${Math.max(8, posX)}px`;
    contextMenu.style.top = `${Math.max(8, posY)}px`;
}

function closeContextMenu() {
    if (contextMenu) {
        contextMenu.classList.add('hidden');
    }
    activeContextTarget = null;
}

document.addEventListener('click', e => {
    if (contextMenu && !contextMenu.contains(e.target)) {
        closeContextMenu();
    }
    const exportDropdown = document.getElementById('export-dropdown');
    const exportBtn = document.getElementById('btn-export');
    if (
        exportDropdown &&
        exportBtn &&
        !exportDropdown.contains(e.target) &&
        !exportBtn.contains(e.target)
    ) {
        exportDropdown.classList.add('hidden');
    }
});

window.addEventListener(
    'scroll',
    () => {
        closeContextMenu();
    },
    true
);

window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeContextMenu();
        const exportDropdown = document.getElementById('export-dropdown');
        if (exportDropdown) exportDropdown.classList.add('hidden');
    }
});

// Context menu actions
const ctxPinApp = document.getElementById('ctx-pin-app');
if (ctxPinApp) {
    ctxPinApp.addEventListener('click', () => {
        if (activeContextTarget && activeContextTarget.groupKey) {
            togglePinApp(activeContextTarget.groupKey);
        }
        closeContextMenu();
    });
}

const ctxCopyUrl = document.getElementById('ctx-copy-url');
if (ctxCopyUrl) {
    ctxCopyUrl.addEventListener('click', () => {
        if (activeContextTarget && activeContextTarget.LocalPort) {
            navigator.clipboard
                .writeText(`http://localhost:${activeContextTarget.LocalPort}`)
                .catch(() => {});
        }
        closeContextMenu();
    });
}

const ctxCopyCurl = document.getElementById('ctx-copy-curl');
if (ctxCopyCurl) {
    ctxCopyCurl.addEventListener('click', () => {
        if (activeContextTarget && activeContextTarget.LocalPort) {
            navigator.clipboard
                .writeText(`curl -i http://localhost:${activeContextTarget.LocalPort}`)
                .catch(() => {});
        }
        closeContextMenu();
    });
}

const ctxOpenVsCode = document.getElementById('ctx-open-vscode');
if (ctxOpenVsCode) {
    ctxOpenVsCode.addEventListener('click', () => {
        if (activeContextTarget && activeContextTarget.Cwd) {
            tauriInvoke('open_in_vscode', { path: activeContextTarget.Cwd });
        }
        closeContextMenu();
    });
}

const ctxOpenTerminal = document.getElementById('ctx-open-terminal');
if (ctxOpenTerminal) {
    ctxOpenTerminal.addEventListener('click', () => {
        if (activeContextTarget && activeContextTarget.Cwd) {
            tauriInvoke('open_in_terminal', { path: activeContextTarget.Cwd });
        }
        closeContextMenu();
    });
}

const ctxOpenFolder = document.getElementById('ctx-open-folder');
if (ctxOpenFolder) {
    ctxOpenFolder.addEventListener('click', () => {
        if (activeContextTarget && activeContextTarget.Cwd) {
            tauriInvoke('open_folder', { path: activeContextTarget.Cwd });
        }
        closeContextMenu();
    });
}

const ctxKillGraceful = document.getElementById('ctx-kill-graceful');
if (ctxKillGraceful) {
    ctxKillGraceful.addEventListener('click', () => {
        if (!activeContextTarget) return;
        const pids = activeContextTarget.pids || [activeContextTarget.PID];
        closeContextMenu();
        if (pids.length > 1) {
            killProcessGroup(pids, true);
        } else {
            killProcess(pids[0], null, true);
        }
    });
}

const ctxKillTree = document.getElementById('ctx-kill-tree');
if (ctxKillTree) {
    ctxKillTree.addEventListener('click', async () => {
        if (!activeContextTarget) return;
        const pid = activeContextTarget.PID;
        const confirmed = window.confirm(window.i18n.t('killTreeConfirm', { pid }));
        closeContextMenu();
        if (confirmed) {
            try {
                const res = await tauriInvoke('kill_process_tree', { pid });
                if (res && res.success) {
                    loadProcesses();
                } else {
                    alert(
                        `${window.i18n.t('errorKillingProcess')}: ${res?.error || 'Erro desconhecido'}`
                    );
                }
            } catch (err) {
                alert(`${window.i18n.t('errorKillingProcess')}: ${err}`);
            }
        }
    });
}

const ctxKillPid = document.getElementById('ctx-kill-pid');
if (ctxKillPid) {
    ctxKillPid.addEventListener('click', () => {
        if (!activeContextTarget) return;
        const pids = activeContextTarget.pids || [activeContextTarget.PID];
        closeContextMenu();
        if (pids.length > 1) {
            killProcessGroup(pids, false);
        } else {
            killProcess(pids[0], null, false);
        }
    });
}

const ctxKillAdmin = document.getElementById('ctx-kill-admin');
if (ctxKillAdmin) {
    ctxKillAdmin.addEventListener('click', async () => {
        if (!activeContextTarget) return;
        const pid = activeContextTarget.PID;
        const confirmed = window.confirm(window.i18n.t('killAdminConfirm', { pid }));
        closeContextMenu();
        if (confirmed) {
            try {
                const res = await tauriInvoke('kill_process_elevated', { pid });
                if (res && res.success) {
                    loadProcesses();
                } else {
                    alert(
                        `${window.i18n.t('errorKillingProcess')}: ${res?.error || 'Falha na elevação'}`
                    );
                }
            } catch (err) {
                alert(`${window.i18n.t('errorKillingProcess')}: ${err}`);
            }
        }
    });
}

// ==========================================================================
// Exportadores (Markdown & .env.local)
// ==========================================================================
const btnExport = document.getElementById('btn-export');
const exportDropdown = document.getElementById('export-dropdown');
if (btnExport && exportDropdown) {
    btnExport.addEventListener('click', e => {
        e.stopPropagation();
        exportDropdown.classList.toggle('hidden');
    });
}

const btnExportMd = document.getElementById('btn-export-markdown');
if (btnExportMd) {
    btnExportMd.addEventListener('click', () => {
        if (exportDropdown) exportDropdown.classList.add('hidden');
        const withPorts = allProcesses.filter(p => p.HasPort);
        if (withPorts.length === 0) return;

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
            .then(() => {
                alert(window.i18n.t('exportSuccess'));
            })
            .catch(() => {
                alert('Falha ao copiar para a área de transferência');
            });
    });
}

const btnExportEnv = document.getElementById('btn-export-env');
if (btnExportEnv) {
    btnExportEnv.addEventListener('click', () => {
        if (exportDropdown) exportDropdown.classList.add('hidden');
        const withPorts = allProcesses.filter(p => p.HasPort);
        if (withPorts.length === 0) return;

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
            .then(() => {
                alert(window.i18n.t('exportSuccess'));
            })
            .catch(() => {
                alert('Falha ao copiar para a área de transferência');
            });
    });
}

// ==========================================================================
// Tauri Event Listeners (ports-changed & open-unlocker)
// ==========================================================================
if (window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen) {
    window.__TAURI__.event.listen('ports-changed', () => {
        loadProcesses();
    });
    window.__TAURI__.event.listen('open-unlocker', event => {
        if (typeof event.payload === 'string' && event.payload.trim()) {
            openUnlockerForPath(event.payload);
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
        if (!activeContextTarget || !activeContextTarget.LocalPort) return;
        const portNum = activeContextTarget.LocalPort;
        closeContextMenu();

        try {
            const localIp = await tauriInvoke('get_local_ip');
            const shareUrl = `http://${localIp}:${portNum}`;

            if (shareUrlInput) shareUrlInput.value = shareUrl;
            if (shareQrContainer && window.createQrSvg) {
                shareQrContainer.innerHTML = window.createQrSvg(shareUrl, 160);
            }

            if (shareModal) shareModal.classList.remove('hidden');
        } catch {
            alert(window.i18n.t('networkIpError'));
        }
    });
}

if (closeShareBtn) {
    closeShareBtn.addEventListener('click', () => {
        if (shareModal) shareModal.classList.add('hidden');
    });
}

if (shareModal) {
    shareModal.addEventListener('click', e => {
        if (e.target === shareModal) {
            shareModal.classList.add('hidden');
        }
    });
}

if (btnCopyShareUrl && shareUrlInput) {
    btnCopyShareUrl.addEventListener('click', () => {
        navigator.clipboard
            .writeText(shareUrlInput.value)
            .then(() => {
                const orig = btnCopyShareUrl.textContent;
                btnCopyShareUrl.textContent = window.i18n.t('copied');
                setTimeout(() => {
                    btnCopyShareUrl.textContent = orig;
                }, 1000);
            })
            .catch(() => {});
    });
}
