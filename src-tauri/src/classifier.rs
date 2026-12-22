use std::path::Path;
use sysinfo::System;

pub const PORT_THRESHOLD: u16 = 1000;
pub const SCRIPT_RUNNERS: &[&str] = &[
    "node.exe", "node", "python.exe", "pythonw.exe", "python",
    "java.exe", "java", "bun.exe", "bun", "deno.exe", "deno",
    "cargo.exe", "go.exe", "ruby.exe", "php.exe"
];
pub const IGNORED_FOLDERS: &[&str] = &[
    "bin", "dist", "build", "src", "lib", ".output", "target",
    "system32", "syswow64", "windows", "node_modules", "backend",
    "users", "appdata", "local", "roaming", "locallow", "programs",
    "program files", "program files (x86)", "programdata", "common files",
    "temp", "tmp", "resources", "current", "release", "debug",
    "x64", "x86", "win64", "win32", "application", "app",
];
pub const CREATE_NO_WINDOW: u32 = 0x08000000;

pub fn sanitize_path(p: &str) -> String {
    p.replace('/', "\\").trim_matches('"').to_string()
}

pub fn strip_exe_suffix(name: &str) -> String {
    if name.len() > 4 && name.as_bytes()[name.len() - 4..].eq_ignore_ascii_case(b".exe") {
        name[..name.len() - 4].to_string()
    } else {
        name.to_string()
    }
}

fn is_user_profile_component(components: &[String], idx: usize) -> bool {
    if idx > 0 && components[idx - 1].eq_ignore_ascii_case("users") {
        return true;
    }
    if let Ok(user) = std::env::var("USERNAME") {
        if !user.is_empty() && components[idx].eq_ignore_ascii_case(&user) {
            return true;
        }
    }
    false
}

pub fn extract_folder_name(path_str: &str) -> Option<String> {
    let clean = sanitize_path(path_str);
    let path = Path::new(&clean);
    let mut components: Vec<_> = path.iter().map(|c| c.to_string_lossy().to_string()).collect();

    while let Some(last) = components.last() {
        let idx = components.len() - 1;
        let lower = last.to_lowercase();
        if IGNORED_FOLDERS.contains(&lower.as_str())
            || is_user_profile_component(&components, idx)
            || lower.contains('.')
            || lower.contains(':')
            || lower.contains('\\')
            || lower.is_empty()
        {
            components.pop();
        } else {
            return Some(last.clone());
        }
    }
    None
}

pub fn extract_script_name(cmd: &[std::ffi::OsString], process_name: &str) -> Option<String> {
    let extensions = [".js", ".mjs", ".cjs", ".ts", ".py", ".jar", ".json"];
    for arg in cmd {
        let arg_str = arg.to_string_lossy();
        if arg_str.to_lowercase().ends_with(&process_name.to_lowercase()) {
            continue;
        }

        let clean = sanitize_path(&arg_str);
        let path = Path::new(&clean);
        if let Some(file_name) = path.file_name() {
            let name_str = file_name.to_string_lossy().to_string();
            let lower = name_str.to_lowercase();
            if extensions.iter().any(|ext| lower.ends_with(ext)) {
                return Some(name_str);
            }
        }
    }
    None
}

pub fn classify_process(raw_name: &str, exe_path: Option<&str>, cwd_str: Option<&str>) -> String {
    let lower_name = raw_name.to_lowercase();
    let lower_exe = exe_path.map(|e| e.to_lowercase()).unwrap_or_default();
    let lower_cwd = cwd_str.map(|c| c.to_lowercase()).unwrap_or_default();

    // 1. Banco de dados
    const DB_NAMES: &[&str] = &[
        "postgres", "mysqld", "mysql", "mariadb", "redis", "mongod",
        "cockroach", "clickhouse", "memcached", "supabase", "surreal"
    ];
    if DB_NAMES.iter().any(|db| lower_name.contains(db) || lower_exe.contains(db)) {
        return "database".to_string();
    }

    // 2. Sistema Windows (processos críticos e nativos do SO)
    const SYSTEM_EXES: &[&str] = &[
        "svchost.exe", "vmms.exe", "system", "registry", "memory compression",
        "lsass.exe", "services.exe", "spoolsv.exe", "smss.exe", "csrss.exe",
        "wininit.exe", "winlogon.exe", "taskhostw.exe", "explorer.exe",
        "dashost.exe", "runtimebroker.exe", "dwm.exe", "conhost.exe",
        "fontdrvhost.exe", "sihost.exe", "ctfmon.exe", "dllhost.exe",
        "searchhost.exe", "searchindexer.exe", "shellexperiencehost.exe",
        "startmenuexperiencehost.exe", "textinputhost.exe", "securityhealthservice.exe",
        "securityhealthsystray.exe", "msmpeng.exe", "audiodg.exe", "wudfhost.exe",
        "applicationframehost.exe", "backgroundtaskhost.exe", "comppkgsrv.exe",
        "smartscreen.exe", "aggregatorhost.exe", "nissrv.exe",
        "mpdefendercoreservice.exe", "widgetservice.exe", "widgets.exe",
        "phoneexperiencehost.exe", "lockapp.exe", "wmiprvse.exe",
        "trustedinstaller.exe", "tiworker.exe", "system idle process",
        "lsaiso.exe", "vmmem", "vmmemwsl", "wslservice.exe", "sppsvc.exe",
        "wuauclt.exe", "usocoreworker.exe", "mousocoreworker.exe",
    ];
    if SYSTEM_EXES.iter().any(|s| lower_name == *s)
        || lower_exe.contains("windows\\system32")
        || lower_exe.contains("windows\\syswow64")
        || lower_exe.contains("windows\\systemapps")
        || lower_exe.contains("windows\\immersivecontrolpanel")
        || lower_exe.contains("windows\\servicing")
        || lower_exe.contains("programdata\\microsoft\\windows defender")
        || (exe_path.is_none()
            && lower_cwd.contains("windows\\system32")
            && !lower_name.starts_with("node"))
    {
        return "system".to_string();
    }

    // 3. Desenvolvimento (Node, Python, Bun, Deno, Java, etc.)
    let is_runner = SCRIPT_RUNNERS.iter().any(|r| raw_name.eq_ignore_ascii_case(r));
    if is_runner
        || lower_cwd.contains("project")
        || lower_cwd.contains("workspace")
        || lower_cwd.contains("repo")
        || lower_cwd.contains("dev")
    {
        return "dev".to_string();
    }

    // 4. Aplicativo / Terceiros instalado pelo usuário
    "app".to_string()
}

pub fn extract_process_details(proc: &sysinfo::Process, raw_name: &str) -> (Option<String>, Option<String>, Option<String>, String) {
    let cmd_line = proc.cmd().iter().map(|arg| {
        let s = arg.to_string_lossy();
        if s.contains(' ') {
            format!("\"{}\"", s)
        } else {
            s.to_string()
        }
    }).collect::<Vec<_>>().join(" ");

    let command_line = if !cmd_line.is_empty() {
        Some(cmd_line)
    } else {
        proc.exe().map(|e| e.to_string_lossy().to_string())
    };

    let is_runner = SCRIPT_RUNNERS.iter().any(|r| raw_name.eq_ignore_ascii_case(r));
    let cwd_str = proc.cwd().map(|p| sanitize_path(&p.to_string_lossy()));
    let exe_path = proc.exe().map(|e| sanitize_path(&e.to_string_lossy()));
    let category = classify_process(raw_name, exe_path.as_deref(), cwd_str.as_deref());
    let script = extract_script_name(proc.cmd(), raw_name);

    if is_runner {
        let mut project_name = None;
        if let Some(ref cwd) = cwd_str {
            project_name = extract_folder_name(cwd);
        }

        if project_name.is_none() {
            for arg in proc.cmd() {
                let arg_str = arg.to_string_lossy();
                if arg_str.contains(":\\") || arg_str.contains(":/") {
                    if let Some(p) = extract_folder_name(&arg_str) {
                        project_name = Some(p);
                        break;
                    }
                }
            }
        }

        let details = match (&cwd_str, &script) {
            (Some(cwd), Some(s)) => Some(format!("📁 {} • {}", cwd.trim_end_matches('\\'), s)),
            (Some(cwd), None) => Some(format!("📁 {}", cwd.trim_end_matches('\\'))),
            (None, Some(s)) => Some(format!("📄 {}", s)),
            (None, None) => proc.exe().map(|e| format!("📍 {}", e.to_string_lossy())),
        };

        (project_name, details, command_line, category)
    } else {
        let mut project_name = None;

        if let Some(ref exe) = exe_path {
            let lower = exe.to_lowercase();
            if lower.contains("system32") || lower.contains("syswow64") {
                project_name = Some("Sistema Windows".to_string());
            } else {
                project_name = extract_folder_name(exe);
            }
        }

        let details = if let Some(ref cwd) = cwd_str {
            let lower = cwd.to_lowercase();
            if !lower.contains("system32") && !lower.contains("windows") {
                Some(format!("📁 {}", cwd.trim_end_matches('\\')))
            } else {
                exe_path.as_ref().map(|exe| format!("📍 {}", exe))
            }
        } else {
            exe_path.as_ref().map(|exe| format!("📍 {}", exe))
        };

        (project_name, details, command_line, category)
    }
}

pub fn is_process_orphan(proc: &sysinfo::Process, sys: &System, category: &str) -> bool {
    if category != "dev" {
        return false;
    }
    match proc.parent() {
        None => true,
        Some(parent_pid) => {
            if let Some(parent_proc) = sys.process(parent_pid) {
                let parent_name = parent_proc.name().to_string_lossy().to_lowercase();
                parent_name == "services.exe"
                    || parent_name == "explorer.exe"
                    || parent_name == "svchost.exe"
            } else {
                true
            }
        }
    }
}

pub fn resolve_display_name(
    raw_name: &str,
    exe_path: Option<&str>,
    project_name: Option<&str>,
    category: &str,
) -> String {
    let is_runner = SCRIPT_RUNNERS.iter().any(|r| raw_name.eq_ignore_ascii_case(r));
    if is_runner {
        if let Some(proj) = project_name {
            if !proj.is_empty() {
                return proj.to_string();
            }
        }
        return strip_exe_suffix(raw_name);
    }

    if category == "system" {
        return strip_exe_suffix(raw_name);
    }

    if let Some(exe) = exe_path {
        if let Some(friendly) = crate::win32::version::get_exe_friendly_name(exe) {
            if friendly.starts_with("Microsoft Visual Studio Code") {
                return "Visual Studio Code".to_string();
            }
            return friendly;
        }
    }

    let stem = strip_exe_suffix(raw_name);
    if !stem.is_empty() {
        return stem;
    }

    project_name
        .filter(|p| !p.is_empty())
        .map(|p| p.to_string())
        .unwrap_or_else(|| raw_name.to_string())
}
