#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::Path;
#[cfg(target_os = "windows")]
use std::process::Command;
use std::sync::Mutex;
use sysinfo::{Pid, System};

use crate::classifier::{extract_process_details, sanitize_path, CREATE_NO_WINDOW};
use crate::models::{LockedProcessInfo, ReleaseResult};
use crate::processes::kill_process;

static INITIAL_UNLOCK_PATH: Mutex<Option<String>> = Mutex::new(None);

pub fn set_initial_unlock_path(path: String) {
    if let Ok(mut guard) = INITIAL_UNLOCK_PATH.lock() {
        *guard = Some(path);
    }
}

#[tauri::command]
pub fn inspect_locked_path(path_str: String) -> Result<Vec<LockedProcessInfo>, String> {
    let clean = sanitize_path(&path_str);
    if clean.trim().is_empty() {
        return Err("Caminho não fornecido".to_string());
    }

    let target_path = Path::new(&clean);
    let target_lower = clean.to_lowercase().trim_end_matches('\\').to_string();

    let mut sys = System::new();
    sys.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::All,
        true,
        sysinfo::ProcessRefreshKind::everything(),
    );

    let mut found_pids: std::collections::HashMap<u32, String> = std::collections::HashMap::new();

    // 1. Usar Restart Manager API para handles de arquivos e diretórios
    let rm_pids = crate::win32::restart_manager::get_locking_pids(target_path);
    for pid in rm_pids {
        found_pids.insert(pid, "handle".to_string());
    }

    // 2. Verificar processos cujo CWD ou executável esteja dentro da pasta
    for (pid, proc) in sys.processes() {
        let u_pid = pid.as_u32();
        if found_pids.contains_key(&u_pid) {
            continue;
        }

        let mut matches = false;
        if let Some(cwd) = proc.cwd() {
            let cwd_lower = sanitize_path(&cwd.to_string_lossy()).to_lowercase();
            let cwd_clean = cwd_lower.trim_end_matches('\\').to_string();
            if cwd_clean == target_lower || cwd_clean.starts_with(&format!("{}\\", target_lower)) {
                matches = true;
            }
        }

        if !matches {
            if let Some(exe) = proc.exe() {
                let exe_lower = sanitize_path(&exe.to_string_lossy()).to_lowercase();
                if exe_lower.starts_with(&format!("{}\\", target_lower)) {
                    matches = true;
                }
            }
        }

        if matches {
            found_pids.insert(u_pid, "cwd".to_string());
        }
    }

    let mut results = Vec::new();
    for (pid, lock_type) in found_pids {
        if pid == 0 {
            continue;
        }

        if let Some(proc) = sys.process(Pid::from_u32(pid)) {
            let raw_name = proc.name().to_string_lossy().to_string();
            let (proj, det, cmd, cat) = extract_process_details(proc, &raw_name);
            let memory_mb = proc.memory() / (1024 * 1024);
            let cpu_usage = proc.cpu_usage();
            let is_system = cat == "system";
            let cwd = proc.cwd().map(|p| sanitize_path(&p.to_string_lossy()));

            let details = det.or(proj);

            results.push(LockedProcessInfo {
                pid,
                process_name: raw_name,
                lock_type,
                details,
                command_line: cmd,
                memory_mb,
                cpu_usage,
                is_system,
                cwd,
            });
        } else {
            results.push(LockedProcessInfo {
                pid,
                process_name: "Processo Finalizado ou Desconhecido".to_string(),
                lock_type,
                details: None,
                command_line: None,
                memory_mb: 0,
                cpu_usage: 0.0,
                is_system: false,
                cwd: None,
            });
        }
    }

    results.sort_by_key(|p| p.pid);
    Ok(results)
}

#[tauri::command]
pub fn release_locked_path(path_str: String) -> Result<ReleaseResult, String> {
    let locked = inspect_locked_path(path_str)?;
    let mut killed_count = 0;
    let mut errors = Vec::new();

    for proc in locked {
        let res = kill_process(proc.pid);
        if res.success {
            killed_count += 1;
        } else if let Some(e) = res.error {
            errors.push(format!("PID {}: {}", proc.pid, e));
        }
    }

    Ok(ReleaseResult {
        success: errors.is_empty(),
        killed_count,
        errors,
    })
}

pub fn normalize_unlock_path(raw: &str) -> Option<String> {
    let mut clean = sanitize_path(raw).trim().to_string();
    if clean.is_empty() {
        return None;
    }
    // Raiz de unidade vinda do Explorer ("%V" -> "D:\" escapado como "D:" após trim_matches)
    let bytes = clean.as_bytes();
    if bytes.len() == 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        clean.push('\\');
    }
    Some(clean)
}

pub fn parse_unlock_arg(args: &[String]) -> Option<String> {
    let mut iter = args.iter().skip(1);
    while let Some(arg) = iter.next() {
        if arg == "--unlock" {
            if let Some(path) = iter.next() {
                if let Some(clean) = normalize_unlock_path(path) {
                    return Some(clean);
                }
            }
        } else if let Some(rest) = arg.strip_prefix("--unlock=") {
            if let Some(clean) = normalize_unlock_path(rest) {
                return Some(clean);
            }
        }
    }
    None
}

#[tauri::command]
pub fn take_initial_unlock_path() -> Option<String> {
    INITIAL_UNLOCK_PATH.lock().ok().and_then(|mut g| g.take())
}

#[tauri::command]
pub fn is_context_menu_registered() -> bool {
    #[cfg(target_os = "windows")]
    {
        Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Classes\Directory\shell\TaskvasneUnlock",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false)
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

#[tauri::command]
pub fn register_context_menu() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let exe_path = std::env::current_exe()
            .map_err(|e| format!("Não foi possível obter caminho do executável: {e}"))?;
        let exe_str = exe_path.to_string_lossy().to_string();
        let icon_val = format!("{exe_str},0");

        let targets = [
            (
                r"HKCU\Software\Classes\Directory\shell\TaskvasneUnlock",
                format!("\"{exe_str}\" --unlock \"%1\""),
            ),
            (
                r"HKCU\Software\Classes\Directory\Background\shell\TaskvasneUnlock",
                format!("\"{exe_str}\" --unlock \"%V\""),
            ),
        ];

        for (base_key, cmd_val) in targets {
            let cmd_key = format!(r"{base_key}\command");
            let r1 = Command::new("reg")
                .args(["add", base_key, "/ve", "/d", "Desbloquear com Taskvasne", "/f"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| e.to_string())?;
            if !r1.status.success() {
                return Err(String::from_utf8_lossy(&r1.stderr).trim().to_string());
            }

            let _ = Command::new("reg")
                .args(["add", base_key, "/v", "Icon", "/d", &icon_val, "/f"])
                .creation_flags(CREATE_NO_WINDOW)
                .output();

            let r2 = Command::new("reg")
                .args(["add", &cmd_key, "/ve", "/d", &cmd_val, "/f"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| e.to_string())?;
            if !r2.status.success() {
                return Err(String::from_utf8_lossy(&r2.stderr).trim().to_string());
            }
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Recurso disponível apenas no Windows".into())
    }
}

#[tauri::command]
pub fn unregister_context_menu() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let keys = [
            r"HKCU\Software\Classes\Directory\shell\TaskvasneUnlock",
            r"HKCU\Software\Classes\Directory\Background\shell\TaskvasneUnlock",
        ];
        for key in keys {
            let out = Command::new("reg")
                .args(["delete", key, "/f"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Falha ao executar reg.exe: {e}"))?;
            if !out.status.success() {
                let stderr = String::from_utf8_lossy(&out.stderr).to_lowercase();
                // Ignora apenas quando a chave já não existe
                if !stderr.contains("unable to find") && !stderr.contains("não foi possível localizar")
                {
                    return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
                }
            }
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(())
    }
}
