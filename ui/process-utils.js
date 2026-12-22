/**
 * Pure process filtering, searching, grouping, sorting and resource heatmap utilities.
 * Shared between Taskvasne UI (window.ProcessUtils) and Jest unit tests (module.exports).
 */

/**
 * Parses a user search query with optional explicit prefixes:
 * - `:3000` -> port search
 * - `pid:1234` -> PID search
 * - `cmd:vite` -> command line search
 * - `path:projects` -> cwd / exe path / details search
 * - default -> app display name, executable name, project name, port, or numeric PID
 *
 * @param {string} rawQuery
 * @returns {{ mode: 'empty'|'port'|'pid'|'cmd'|'path'|'default', term: string }}
 */
function parseSearchQuery(rawQuery) {
    const trimmed = String(rawQuery || '')
        .trim()
        .toLowerCase();
    if (!trimmed) {
        return { mode: 'empty', term: '' };
    }
    if (trimmed.startsWith('cmd:')) {
        return { mode: 'cmd', term: trimmed.slice(4).trim() };
    }
    if (trimmed.startsWith('path:')) {
        return { mode: 'path', term: trimmed.slice(5).trim() };
    }
    if (trimmed.startsWith('pid:')) {
        return { mode: 'pid', term: trimmed.slice(4).trim() };
    }
    if (trimmed.startsWith(':')) {
        return { mode: 'port', term: trimmed.slice(1).trim() };
    }
    return { mode: 'default', term: trimmed };
}

/**
 * Extracts all bound ports of a process entry (supports both ProcessInfo.Ports and legacy PortInfo.LocalPort).
 * @param {Object} proc
 * @returns {Array<{LocalPort: number, Protocol: string}>}
 */
function getProcessPorts(proc) {
    if (Array.isArray(proc.Ports) && proc.Ports.length > 0) {
        return proc.Ports;
    }
    if (proc.LocalPort !== null && proc.LocalPort !== undefined) {
        return [{ LocalPort: proc.LocalPort, Protocol: proc.Protocol || 'TCP' }];
    }
    return [];
}

/**
 * Checks whether a single process matches the given search query.
 * Avoids false positives from user profile paths (e.g. C:\Users\<username>\...) in default mode.
 *
 * @param {Object} proc
 * @param {string} rawQuery
 * @returns {boolean}
 */
function matchesProcessSearch(proc, rawQuery) {
    const { mode, term } = parseSearchQuery(rawQuery);
    if (mode === 'empty' || !term) {
        return true;
    }

    const ports = getProcessPorts(proc);

    if (mode === 'port') {
        return ports.some(b => String(b.LocalPort).includes(term));
    }

    if (mode === 'pid') {
        return String(proc.PID || '').includes(term);
    }

    if (mode === 'cmd') {
        return (proc.CommandLine || '').toLowerCase().includes(term);
    }

    if (mode === 'path') {
        const cwd = (proc.Cwd || '').toLowerCase();
        const exe = (proc.ExePath || '').toLowerCase();
        const details = (proc.Details || '').toLowerCase();
        return cwd.includes(term) || exe.includes(term) || details.includes(term);
    }

    // Default mode: app name, process name, project name, ports, and numeric PID
    const displayName = (proc.DisplayName || '').toLowerCase();
    const processName = (proc.ProcessName || '').toLowerCase();
    const projectName = (proc.ProjectName || '').toLowerCase();

    if (displayName.includes(term) || processName.includes(term) || projectName.includes(term)) {
        return true;
    }

    if (ports.some(b => String(b.LocalPort).includes(term))) {
        return true;
    }

    if (/^\d+$/.test(term) && String(proc.PID || '').includes(term)) {
        return true;
    }

    return false;
}

/**
 * Filters processes by port state ('all' | 'with-port' | 'without-port'), category, and search query.
 *
 * @param {Array<Object>} processes
 * @param {{ portFilter?: string, category?: string, query?: string }} filters
 * @returns {Array<Object>}
 */
function filterProcesses(processes, filters = {}) {
    const list = Array.isArray(processes) ? processes : [];
    const portFilter = filters.portFilter || 'all';
    const category = filters.category || 'all';
    const query = filters.query || '';

    return list.filter(proc => {
        const hasPort =
            typeof proc.HasPort === 'boolean' ? proc.HasPort : getProcessPorts(proc).length > 0;

        if (portFilter === 'with-port' && !hasPort) {
            return false;
        }
        if (portFilter === 'without-port' && hasPort) {
            return false;
        }

        const procCategory = (proc.Category || 'app').toLowerCase();
        if (category !== 'all' && procCategory !== category) {
            return false;
        }

        return matchesProcessSearch(proc, query);
    });
}

/**
 * Computes a stable grouping key for a process so multi-process apps (e.g. VS Code, Chrome, Antigravity)
 * collapse into a single expandable group while keeping separate dev projects distinct.
 *
 * @param {Object} proc
 * @returns {string}
 */
function getGroupKey(proc) {
    const category = (proc.Category || 'app').toLowerCase();
    const display = (proc.DisplayName || proc.ProjectName || proc.ProcessName || 'unknown')
        .trim()
        .toLowerCase();
    const procName = (proc.ProcessName || '').trim().toLowerCase();

    if (category === 'dev' && proc.ProjectName) {
        return `dev::${proc.ProjectName.trim().toLowerCase()}::${procName}`;
    }

    return `${category}::${display}`;
}

/**
 * Groups filtered processes by application identity, aggregating RAM, CPU, I/O, and bound ports.
 *
 * @param {Array<Object>} processes
 * @param {Set<string>} [pinnedKeys]
 * @returns {Array<Object>}
 */
function groupProcesses(processes, pinnedKeys = new Set()) {
    const map = new Map();

    for (const proc of processes || []) {
        const key = getGroupKey(proc);
        const procPorts = getProcessPorts(proc);

        if (!map.has(key)) {
            map.set(key, {
                key,
                displayName: proc.DisplayName || proc.ProjectName || proc.ProcessName || 'Unknown',
                processName: proc.ProcessName || 'Unknown',
                projectName: proc.ProjectName || null,
                category: (proc.Category || 'app').toLowerCase(),
                iconBase64: proc.IconBase64 || null,
                isPinned: pinnedKeys.has(key),
                isOrphan: false,
                totalMemoryMb: 0,
                totalCpuUsage: 0,
                totalDiskReadKb: 0,
                totalDiskWrittenKb: 0,
                ports: [],
                _portKeys: new Set(),
                hasPort: false,
                primaryPort: null,
                primaryProtocol: null,
                cwd: proc.Cwd || null,
                exePath: proc.ExePath || null,
                details: proc.Details || null,
                commandLine: proc.CommandLine || null,
                children: [],
                pids: []
            });
        }

        const group = map.get(key);
        group.children.push(proc);
        if (proc.PID) {
            group.pids.push(proc.PID);
        }
        group.totalMemoryMb += Number(proc.MemoryMb || 0);
        group.totalCpuUsage += Number(proc.CpuUsage || 0);
        group.totalDiskReadKb += Number(proc.DiskReadKb || 0);
        group.totalDiskWrittenKb += Number(proc.DiskWrittenKb || 0);
        if (proc.IsOrphan && group.category === 'dev') {
            group.isOrphan = true;
        }
        if (!group.iconBase64 && proc.IconBase64) {
            group.iconBase64 = proc.IconBase64;
        }
        if (!group.cwd && proc.Cwd) {
            group.cwd = proc.Cwd;
        }
        if (!group.exePath && proc.ExePath) {
            group.exePath = proc.ExePath;
        }

        for (const binding of procPorts) {
            const pKey = `${binding.LocalPort}:${binding.Protocol}`;
            if (!group._portKeys.has(pKey)) {
                group._portKeys.add(pKey);
                group.ports.push({
                    LocalPort: binding.LocalPort,
                    Protocol: binding.Protocol || 'TCP',
                    PID: proc.PID
                });
            }
        }
    }

    const groups = [];
    for (const group of map.values()) {
        delete group._portKeys;
        group.ports.sort((a, b) => a.LocalPort - b.LocalPort);
        group.hasPort = group.ports.length > 0;
        group.primaryPort = group.hasPort ? group.ports[0].LocalPort : null;
        group.primaryProtocol = group.hasPort ? group.ports[0].Protocol : null;
        group.children.sort((a, b) => {
            const aPort = getProcessPorts(a)[0]?.LocalPort ?? Number.MAX_SAFE_INTEGER;
            const bPort = getProcessPorts(b)[0]?.LocalPort ?? Number.MAX_SAFE_INTEGER;
            if (aPort !== bPort) return aPort - bPort;
            return (b.MemoryMb || 0) - (a.MemoryMb || 0);
        });
        groups.push(group);
    }

    return groups;
}

/**
 * Sorts grouped processes while always keeping pinned/favorite groups at the top.
 *
 * @param {Array<Object>} groups
 * @param {'smart'|'port'|'name'|'memory'|'category'} [sortBy='smart']
 * @param {'asc'|'desc'} [sortDir='desc']
 * @returns {Array<Object>}
 */
function sortProcessGroups(groups, sortBy = 'smart', sortDir = 'desc') {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...(groups || [])].sort((a, b) => {
        if (a.isPinned !== b.isPinned) {
            return a.isPinned ? -1 : 1;
        }

        if (sortBy === 'name') {
            return a.displayName.localeCompare(b.displayName) * dir;
        }

        if (sortBy === 'port') {
            if (a.hasPort !== b.hasPort) {
                return a.hasPort ? -1 : 1;
            }
            const aPort = a.primaryPort ?? Number.MAX_SAFE_INTEGER;
            const bPort = b.primaryPort ?? Number.MAX_SAFE_INTEGER;
            if (aPort !== bPort) {
                return (aPort - bPort) * dir;
            }
            return a.displayName.localeCompare(b.displayName);
        }

        if (sortBy === 'memory') {
            if (a.totalMemoryMb !== b.totalMemoryMb) {
                return (a.totalMemoryMb - b.totalMemoryMb) * dir;
            }
            return a.displayName.localeCompare(b.displayName);
        }

        if (sortBy === 'category') {
            const cmp = a.category.localeCompare(b.category);
            if (cmp !== 0) return cmp * dir;
            return b.totalMemoryMb - a.totalMemoryMb;
        }

        // Default 'smart': processes with ports first, then highest RAM, then alphabetical
        if (a.hasPort !== b.hasPort) {
            return a.hasPort ? -1 : 1;
        }
        if (a.totalMemoryMb !== b.totalMemoryMb) {
            return b.totalMemoryMb - a.totalMemoryMb;
        }
        return a.displayName.localeCompare(b.displayName);
    });
}

/**
 * Classifies resource usage intensity for subtle heatmap styling.
 * @param {number} memoryMb
 * @param {number} cpuUsage
 * @returns {'normal'|'med'|'high'}
 */
function getResourceHeatLevel(memoryMb, cpuUsage) {
    const mem = Number(memoryMb || 0);
    const cpu = Number(cpuUsage || 0);
    if (mem >= 1536 || cpu >= 50) {
        return 'high';
    }
    if (mem >= 512 || cpu >= 15) {
        return 'med';
    }
    return 'normal';
}

const ProcessUtils = {
    parseSearchQuery,
    getProcessPorts,
    matchesProcessSearch,
    filterProcesses,
    getGroupKey,
    groupProcesses,
    sortProcessGroups,
    getResourceHeatLevel
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = ProcessUtils;
}

if (typeof window !== 'undefined') {
    window.ProcessUtils = ProcessUtils;
}
