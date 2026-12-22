const ProcessUtils = require('../ui/process-utils.js');

const SAMPLE_PROCESSES = [
    {
        PID: 1001,
        ProcessName: 'Code.exe',
        DisplayName: 'Visual Studio Code',
        ProjectName: 'Microsoft VS Code',
        Category: 'app',
        Cwd: 'C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Microsoft VS Code',
        ExePath: 'C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe',
        CommandLine: '"C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe"',
        MemoryMb: 473,
        CpuUsage: 2.1,
        HasPort: true,
        Ports: [{ LocalPort: 24010, Protocol: 'TCP' }]
    },
    {
        PID: 1002,
        ProcessName: 'Code.exe',
        DisplayName: 'Visual Studio Code',
        ProjectName: 'Microsoft VS Code',
        Category: 'app',
        Cwd: 'C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Microsoft VS Code',
        ExePath: 'C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe',
        CommandLine:
            '"C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe" --type=renderer',
        MemoryMb: 202,
        CpuUsage: 1.4,
        HasPort: true,
        Ports: [{ LocalPort: 63560, Protocol: 'TCP' }]
    },
    {
        PID: 2001,
        ProcessName: 'Kvaslator.exe',
        DisplayName: 'Kvaslator',
        ProjectName: 'Kvaslator',
        Category: 'app',
        Cwd: 'C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Kvaslator',
        ExePath: 'C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Kvaslator\\Kvaslator.exe',
        CommandLine: '"C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Kvaslator\\Kvaslator.exe"',
        MemoryMb: 38,
        CpuUsage: 0.2,
        HasPort: false,
        Ports: []
    },
    {
        PID: 2002,
        ProcessName: 'rustyfiles.exe',
        DisplayName: 'rustyfiles',
        ProjectName: null,
        Category: 'app',
        Cwd: 'D:\\Tools\\rustyfiles',
        ExePath: 'D:\\Tools\\rustyfiles\\rustyfiles.exe',
        CommandLine: '"D:\\Tools\\rustyfiles\\rustyfiles.exe"',
        MemoryMb: 24,
        CpuUsage: 0.1,
        HasPort: false,
        Ports: []
    },
    {
        PID: 3001,
        ProcessName: 'node.exe',
        DisplayName: 'taskvasne-app',
        ProjectName: 'taskvasne-app',
        Category: 'dev',
        Cwd: 'D:\\Taskvasne\\taskvasne-app',
        CommandLine: 'node.exe --inspect vite.js',
        MemoryMb: 180,
        CpuUsage: 4.5,
        HasPort: true,
        Ports: [{ LocalPort: 5173, Protocol: 'TCP' }]
    },
    {
        PID: 4001,
        ProcessName: 'svchost.exe',
        DisplayName: 'svchost',
        ProjectName: 'Sistema Windows',
        Category: 'system',
        ExePath: 'C:\\Windows\\System32\\svchost.exe',
        MemoryMb: 49,
        CpuUsage: 0.3,
        HasPort: true,
        Ports: [{ LocalPort: 57848, Protocol: 'UDP' }]
    }
];

describe('ProcessUtils - Smart Search', () => {
    test('searching "kvas" matches Kvaslator and taskvasne-app without false-positiving on C:\\Users\\rkvasne paths', () => {
        const result = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, { query: 'kvas' });
        const names = result.map(p => p.DisplayName);
        expect(names).toEqual(['Kvaslator', 'taskvasne-app']);
        expect(names).not.toContain('Visual Studio Code');
    });

    test('searching "rusty" finds tray app without open ports', () => {
        const result = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, { query: 'rusty' });
        expect(result).toHaveLength(1);
        expect(result[0].ProcessName).toBe('rustyfiles.exe');
    });

    test('supports explicit prefixes :port, pid:, path:, cmd:', () => {
        expect(
            ProcessUtils.filterProcesses(SAMPLE_PROCESSES, { query: ':5173' }).map(p => p.PID)
        ).toEqual([3001]);

        expect(
            ProcessUtils.filterProcesses(SAMPLE_PROCESSES, { query: 'pid:2002' }).map(p => p.PID)
        ).toEqual([2002]);

        expect(
            ProcessUtils.filterProcesses(SAMPLE_PROCESSES, { query: 'cmd:--inspect' }).map(
                p => p.PID
            )
        ).toEqual([3001]);

        // path: prefix intentionally searches paths (including rkvasne)
        const byPath = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, { query: 'path:rkvasne' });
        expect(byPath.length).toBe(3);
    });
});

describe('ProcessUtils - Port & Category Filters', () => {
    test('filters by with-port and without-port', () => {
        const withPort = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, {
            portFilter: 'with-port'
        });
        expect(withPort.every(p => p.HasPort)).toBe(true);
        expect(withPort).toHaveLength(4);

        const withoutPort = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, {
            portFilter: 'without-port'
        });
        expect(withoutPort.every(p => !p.HasPort)).toBe(true);
        expect(withoutPort.map(p => p.DisplayName)).toEqual(['Kvaslator', 'rustyfiles']);
    });

    test('combines portFilter and category simultaneously and handles empty input', () => {
        const userWithoutPort = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, {
            portFilter: 'without-port',
            category: 'app'
        });
        expect(userWithoutPort.map(p => p.DisplayName)).toEqual(['Kvaslator', 'rustyfiles']);

        const sysWithoutPort = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, {
            portFilter: 'without-port',
            category: 'system'
        });
        expect(sysWithoutPort).toEqual([]);
        expect(ProcessUtils.filterProcesses(null, {})).toEqual([]);
    });

    test('separates user apps from system processes', () => {
        const apps = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, { category: 'app' });
        expect(apps.some(p => p.Category === 'system')).toBe(false);
        expect(apps).toHaveLength(4);

        const sys = ProcessUtils.filterProcesses(SAMPLE_PROCESSES, { category: 'system' });
        expect(sys).toHaveLength(1);
        expect(sys[0].ProcessName).toBe('svchost.exe');
    });
});

describe('ProcessUtils - Grouping, Pinning, Sorting & Heatmap', () => {
    test('groups multi-process apps and aggregates RAM, CPU, and ports', () => {
        const groups = ProcessUtils.groupProcesses(SAMPLE_PROCESSES);
        const vscode = groups.find(g => g.displayName === 'Visual Studio Code');
        expect(vscode).toBeDefined();
        expect(vscode.children).toHaveLength(2);
        expect(vscode.totalMemoryMb).toBe(675);
        expect(vscode.totalCpuUsage).toBeCloseTo(3.5, 5);
        expect(vscode.ports.map(b => b.LocalPort)).toEqual([24010, 63560]);
    });

    test('keeps distinct dev projects separate with getGroupKey and supports legacy LocalPort', () => {
        const devA = {
            PID: 5001,
            ProcessName: 'node.exe',
            DisplayName: 'api-a',
            ProjectName: 'api-a',
            Category: 'dev',
            LocalPort: 3000,
            Protocol: 'TCP',
            IsOrphan: true,
            MemoryMb: 100
        };
        const devB = {
            PID: 5002,
            ProcessName: 'node.exe',
            DisplayName: 'api-b',
            ProjectName: 'api-b',
            Category: 'dev',
            LocalPort: 3001,
            Protocol: 'TCP',
            IsOrphan: false,
            MemoryMb: 120
        };
        expect(ProcessUtils.getGroupKey(devA)).not.toBe(ProcessUtils.getGroupKey(devB));
        expect(ProcessUtils.getProcessPorts(devA)).toEqual([{ LocalPort: 3000, Protocol: 'TCP' }]);

        const groups = ProcessUtils.groupProcesses([devA, devB]);
        expect(groups).toHaveLength(2);
        expect(groups.find(g => g.displayName === 'api-a').isOrphan).toBe(true);
    });

    test('sorting by port asc and desc always keeps no-port processes at the bottom', () => {
        const groups = ProcessUtils.groupProcesses(SAMPLE_PROCESSES);
        const asc = ProcessUtils.sortProcessGroups(groups, 'port', 'asc');
        const desc = ProcessUtils.sortProcessGroups(groups, 'port', 'desc');

        expect(asc.slice(0, 3).every(g => g.hasPort)).toBe(true);
        expect(asc.slice(-2).every(g => !g.hasPort)).toBe(true);
        expect(asc[0].primaryPort).toBe(5173);

        // Regression: desc must NOT float no-port apps above active ports
        expect(desc.slice(0, 3).every(g => g.hasPort)).toBe(true);
        expect(desc.slice(-2).every(g => !g.hasPort)).toBe(true);
        expect(desc[0].primaryPort).toBe(57848);
    });

    test('computes exact resource heatmap boundaries', () => {
        expect(ProcessUtils.getResourceHeatLevel(511, 14.9)).toBe('normal');
        expect(ProcessUtils.getResourceHeatLevel(512, 0)).toBe('med');
        expect(ProcessUtils.getResourceHeatLevel(0, 15)).toBe('med');
        expect(ProcessUtils.getResourceHeatLevel(1536, 0)).toBe('high');
        expect(ProcessUtils.getResourceHeatLevel(0, 50)).toBe('high');
    });

    test('keeps pinned apps at top regardless of sort order', () => {
        const pinned = new Set(['app::rustyfiles']);
        const groups = ProcessUtils.groupProcesses(SAMPLE_PROCESSES, pinned);
        const sortedByMem = ProcessUtils.sortProcessGroups(groups, 'memory', 'desc');
        expect(sortedByMem[0].displayName).toBe('rustyfiles');
        expect(sortedByMem[1].displayName).toBe('Visual Studio Code');

        const sortedByName = ProcessUtils.sortProcessGroups(groups, 'name', 'asc');
        expect(sortedByName[0].displayName).toBe('rustyfiles');
    });

    test('computes resource heatmap thresholds', () => {
        expect(ProcessUtils.getResourceHeatLevel(120, 2)).toBe('normal');
        expect(ProcessUtils.getResourceHeatLevel(600, 1)).toBe('med');
        expect(ProcessUtils.getResourceHeatLevel(100, 20)).toBe('med');
        expect(ProcessUtils.getResourceHeatLevel(2048, 5)).toBe('high');
        expect(ProcessUtils.getResourceHeatLevel(100, 65)).toBe('high');
    });
});
