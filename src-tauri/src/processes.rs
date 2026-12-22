use std::collections::HashSet;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use netstat2::*;
use sysinfo::{Pid, System};

use crate::classifier::{
    extract_process_details, is_process_orphan, resolve_display_name, sanitize_path,
    CREATE_NO_WINDOW, PORT_THRESHOLD,
};
use crate::models::{KillResult, PortBinding, PortInfo, ProcessInfo, ReleaseResult};

static SHARED_SYS: OnceLock<Mutex<System>> = OnceLock::new();

pub fn with_refreshed_system<F, R>(f: F) -> R
where
    F: FnOnce(&System, f32) -> R,
{
    let mutex = SHARED_SYS.get_or_init(|| {
        let mut sys = System::new();
        sys.refresh_cpu_list(sysinfo::CpuRefreshKind::nothing());
        Mutex::new(sys)
    });

    let mut sys = mutex.lock().unwrap_or_else(|e| e.into_inner());
    sys.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::All,
        true,
        sysinfo::ProcessRefreshKind::everything(),
    );
    let cpu_count = sys.cpus().len().max(1) as f32;
    f(&sys, cpu_count)
}

pub fn warm_up_system() {
    with_refreshed_system(|_, _| {});
}

#[tauri::command]
pub fn get_processes() -> Result<Vec<ProcessInfo>, String> {
    #[cfg(target_os = "windows")]
    crate::win32::privilege::enable_debug_privilege();

    let af_flags = AddressFamilyFlags::IPV4 | AddressFamilyFlags::IPV6;
    let proto_flags = ProtocolFlags::TCP | ProtocolFlags::UDP;
    let mut ports_by_pid: std::collections::HashMap<u32, Vec<PortBinding>> =
        std::collections::HashMap::new();

    if let Ok(sockets) = get_sockets_info(af_flags, proto_flags) {
        let mut seen: HashSet<(u32, u16, String)> = HashSet::new();
        for socket in sockets {
            let (local_port, protocol) = match socket.protocol_socket_info {
                ProtocolSocketInfo::Tcp(tcp_info) => {
                    if tcp_info.state == TcpState::Listen && tcp_info.local_port > PORT_THRESHOLD {
                        (tcp_info.local_port, "TCP".to_string())
                    } else {
                        continue;
                    }
                }
                ProtocolSocketInfo::Udp(udp_info) => {
                    if udp_info.local_port > PORT_THRESHOLD {
                        (udp_info.local_port, "UDP".to_string())
                    } else {
                        continue;
                    }
                }
            };

            let pid = socket.associated_pids.first().copied().unwrap_or(0);
            if pid > 0 && seen.insert((pid, local_port, protocol.clone())) {
                ports_by_pid
                    .entry(pid)
                    .or_default()
                    .push(PortBinding { local_port, protocol });
            }
        }
    }

    for bindings in ports_by_pid.values_mut() {
        bindings.sort_by_key(|b| b.local_port);
    }

    let mut results = with_refreshed_system(|sys, cpu_count| {
        let mut list = Vec::new();
        for (pid_obj, proc) in sys.processes() {
            let pid = pid_obj.as_u32();
            if pid == 0 {
                continue;
            }

            let raw_name = proc.name().to_string_lossy().to_string();
            if raw_name.eq_ignore_ascii_case("System Idle Process") {
                continue;
            }

            let (project_name, details, command_line, category) =
                extract_process_details(proc, &raw_name);
            let cwd = proc.cwd().map(|p| sanitize_path(&p.to_string_lossy()));
            let exe_path = proc.exe().map(|e| sanitize_path(&e.to_string_lossy()));
            let display_name = resolve_display_name(
                &raw_name,
                exe_path.as_deref(),
                project_name.as_deref(),
                &category,
            );

            let memory_mb = proc.memory() / (1024 * 1024);
            let cpu_usage = proc.cpu_usage() / cpu_count;
            let du = proc.disk_usage();
            let disk_read_kb = du.read_bytes / 1024;
            let disk_written_kb = du.written_bytes / 1024;
            let is_orphan = is_process_orphan(proc, sys, &category);

            let ports = ports_by_pid.remove(&pid).unwrap_or_default();
            let has_port = !ports.is_empty();
            let local_port = ports.first().map(|p| p.local_port);
            let protocol = ports.first().map(|p| p.protocol.clone());

            #[cfg(target_os = "windows")]
            let icon_base64 = exe_path
                .as_deref()
                .and_then(crate::win32::icon::get_exe_icon_base64);
            #[cfg(not(target_os = "windows"))]
            let icon_base64 = None;

            list.push(ProcessInfo {
                pid,
                process_name: raw_name,
                display_name,
                project_name,
                details,
                command_line,
                category,
                cwd,
                exe_path,
                memory_mb,
                cpu_usage,
                is_orphan,
                disk_read_kb,
                disk_written_kb,
                icon_base64,
                ports,
                has_port,
                local_port,
                protocol,
            });
        }
        list
    });

    results.sort_by(|a, b| {
        b.has_port
            .cmp(&a.has_port)
            .then_with(|| b.memory_mb.cmp(&a.memory_mb))
            .then_with(|| a.display_name.to_lowercase().cmp(&b.display_name.to_lowercase()))
    });

    Ok(results)
}

#[tauri::command]
pub fn get_ports() -> Result<Vec<PortInfo>, String> {
    #[cfg(target_os = "windows")]
    crate::win32::privilege::enable_debug_privilege();

    let mut sys = System::new();
    sys.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::All,
        true,
        sysinfo::ProcessRefreshKind::everything(),
    );

    let af_flags = AddressFamilyFlags::IPV4 | AddressFamilyFlags::IPV6;
    let proto_flags = ProtocolFlags::TCP | ProtocolFlags::UDP;
    let sockets = get_sockets_info(af_flags, proto_flags).map_err(|e| e.to_string())?;

    let mut results = Vec::new();
    let mut seen_ports = HashSet::new();

    for socket in sockets {
        let (local_port, protocol) = match socket.protocol_socket_info {
            ProtocolSocketInfo::Tcp(tcp_info) => {
                if tcp_info.state == TcpState::Listen && tcp_info.local_port > PORT_THRESHOLD {
                    (tcp_info.local_port, "TCP".to_string())
                } else {
                    continue;
                }
            }
            ProtocolSocketInfo::Udp(udp_info) => {
                if udp_info.local_port > PORT_THRESHOLD {
                    (udp_info.local_port, "UDP".to_string())
                } else {
                    continue;
                }
            }
        };

        if !seen_ports.insert((local_port, protocol.clone())) {
            continue;
        }

        let pid = socket.associated_pids.first().copied().unwrap_or(0);
        let mut process_name = "Desconhecido".to_string();
        let mut project_name = None;
        let mut details = None;
        let mut command_line = None;
        let mut category = "app".to_string();
        let mut cwd = None;
        let mut memory_mb = 0;
        let mut cpu_usage = 0.0;
        let mut is_orphan = false;
        let mut disk_read_kb = 0;
        let mut disk_written_kb = 0;
        let mut icon_base64 = None;

        if pid > 0 {
            if let Some(proc) = sys.process(Pid::from_u32(pid)) {
                let raw_name = proc.name().to_string_lossy().to_string();
                process_name = raw_name.clone();

                let (proj, det, cmd, cat) = extract_process_details(proc, &raw_name);
                project_name = proj;
                details = det;
                command_line = cmd;
                category = cat;
                cwd = proc.cwd().map(|p| sanitize_path(&p.to_string_lossy()));
                memory_mb = proc.memory() / (1024 * 1024);
                cpu_usage = proc.cpu_usage();

                let du = proc.disk_usage();
                disk_read_kb = du.read_bytes / 1024;
                disk_written_kb = du.written_bytes / 1024;
                is_orphan = is_process_orphan(proc, &sys, &category);

                #[cfg(target_os = "windows")]
                if let Some(exe) = proc.exe() {
                    icon_base64 = crate::win32::icon::get_exe_icon_base64(&exe.to_string_lossy());
                }
            }
        }

        results.push(PortInfo {
            local_port,
            protocol,
            pid,
            process_name,
            project_name,
            details,
            command_line,
            category,
            cwd,
            memory_mb,
            cpu_usage,
            is_orphan,
            disk_read_kb,
            disk_written_kb,
            icon_base64,
        });
    }

    results.sort_by_key(|p| p.local_port);
    Ok(results)
}

pub fn kill_process_graceful_sync(pid: u32) -> KillResult {
    if pid == 0 {
        return KillResult {
            success: false,
            error: Some("PID inválido".into()),
        };
    }

    #[cfg(target_os = "windows")]
    {
        if crate::win32::process::terminate_pid_graceful(pid).is_ok() {
            return KillResult {
                success: true,
                error: None,
            };
        }
    }

    kill_process(pid)
}

#[tauri::command]
pub async fn kill_process_graceful(pid: u32) -> KillResult {
    tauri::async_runtime::spawn_blocking(move || kill_process_graceful_sync(pid))
        .await
        .unwrap_or_else(|e| KillResult {
            success: false,
            error: Some(e.to_string()),
        })
}

#[tauri::command]
pub async fn kill_process_group(pids: Vec<u32>, graceful: bool) -> ReleaseResult {
    tauri::async_runtime::spawn_blocking(move || {
        let mut killed_count = 0;
        let mut errors = Vec::new();
        let mut seen = HashSet::new();

        for pid in pids {
            if pid == 0 || !seen.insert(pid) {
                continue;
            }
            let res = if graceful {
                kill_process_graceful_sync(pid)
            } else {
                kill_process(pid)
            };
            if res.success {
                killed_count += 1;
            } else if let Some(err) = res.error {
                errors.push(format!("PID {pid}: {err}"));
            }
        }

        ReleaseResult {
            success: errors.is_empty(),
            killed_count,
            errors,
        }
    })
    .await
    .unwrap_or_else(|e| ReleaseResult {
        success: false,
        killed_count: 0,
        errors: vec![e.to_string()],
    })
}

#[tauri::command]
pub fn kill_process(pid: u32) -> KillResult {
    if pid == 0 {
        return KillResult {
            success: false,
            error: Some("PID inválido".into()),
        };
    }

    #[cfg(target_os = "windows")]
    {
        // 1. Tenta encerramento nativo ultrarrápido via Win32 TerminateProcess
        if crate::win32::process::terminate_pid_native(pid).is_ok() {
            return KillResult {
                success: true,
                error: None,
            };
        }

        // 2. Fallback via taskkill caso necessite de elevação UAC ou direitos restritos
        let output = Command::new("taskkill")
            .args(["/F", "/PID", &pid.to_string()])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        match output {
            Ok(out) => {
                if out.status.success() {
                    KillResult {
                        success: true,
                        error: None,
                    }
                } else {
                    let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    KillResult {
                        success: false,
                        error: Some(if err.is_empty() { "Falha ao finalizar processo".into() } else { err }),
                    }
                }
            }
            Err(e) => KillResult {
                success: false,
                error: Some(e.to_string()),
            },
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let output = Command::new("kill")
            .args(["-9", &pid.to_string()])
            .output();
        match output {
            Ok(out) => KillResult {
                success: out.status.success(),
                error: if out.status.success() { None } else { Some("Falha ao finalizar processo".into()) },
            },
            Err(e) => KillResult {
                success: false,
                error: Some(e.to_string()),
            },
        }
    }
}

#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    open::that(&url).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_folder(path: String) -> Result<(), String> {
    let clean = sanitize_path(&path);
    let p = Path::new(&clean);
    let target = if p.is_file() {
        p.parent().unwrap_or(p)
    } else {
        p
    };
    open::that(target).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn kill_process_tree(pid: u32) -> KillResult {
    if pid == 0 {
        return KillResult {
            success: false,
            error: Some("PID inválido".into()),
        };
    }

    #[cfg(target_os = "windows")]
    {
        // 1. Tenta encerramento nativo da árvore via Toolhelp32Snapshot + TerminateProcess
        if crate::win32::process::terminate_process_tree_native(pid).is_ok() {
            return KillResult {
                success: true,
                error: None,
            };
        }

        // 2. Fallback via taskkill /F /T
        let output = Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid.to_string()])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        match output {
            Ok(out) => {
                if out.status.success() {
                    KillResult {
                        success: true,
                        error: None,
                    }
                } else {
                    let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    KillResult {
                        success: false,
                        error: Some(if err.is_empty() {
                            "Falha ao finalizar árvore de processos".into()
                        } else {
                            err
                        }),
                    }
                }
            }
            Err(e) => KillResult {
                success: false,
                error: Some(e.to_string()),
            },
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        kill_process(pid)
    }
}

#[tauri::command]
pub fn kill_process_elevated(pid: u32) -> KillResult {
    if pid == 0 {
        return KillResult {
            success: false,
            error: Some("PID inválido".into()),
        };
    }

    #[cfg(target_os = "windows")]
    {
        let ps_cmd = format!(
            "Start-Process taskkill -ArgumentList '/F','/PID','{}' -Verb RunAs -WindowStyle Hidden -Wait",
            pid
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_cmd])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        match output {
            Ok(out) => {
                if out.status.success() {
                    KillResult {
                        success: true,
                        error: None,
                    }
                } else {
                    let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    KillResult {
                        success: false,
                        error: Some(if err.is_empty() { "UAC cancelado ou falha na elevação".into() } else { err }),
                    }
                }
            }
            Err(e) => KillResult {
                success: false,
                error: Some(e.to_string()),
            },
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        kill_process(pid)
    }
}

#[tauri::command]
pub fn open_in_vscode(path: String) -> Result<(), String> {
    let clean = sanitize_path(&path);
    let p = Path::new(&clean);
    let target = if p.is_file() {
        p.parent().unwrap_or(p)
    } else {
        p
    };

    if !target.exists() {
        return Err("Caminho não existe".into());
    }

    #[cfg(target_os = "windows")]
    {
        let target_str = target.to_string_lossy().to_string();
        let res = Command::new("cmd")
            .args(["/c", "code", &target_str])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();

        res.map(|_| ()).map_err(|e| format!("Erro ao abrir VS Code: {e}"))
    }

    #[cfg(not(target_os = "windows"))]
    {
        Command::new("code")
            .arg(&target.to_string_lossy())
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Erro ao abrir VS Code: {e}"))
    }
}

#[tauri::command]
pub fn open_in_terminal(path: String) -> Result<(), String> {
    let clean = sanitize_path(&path);
    let p = Path::new(&clean);
    let target = if p.is_file() {
        p.parent().unwrap_or(p)
    } else {
        p
    };

    if !target.exists() {
        return Err("Caminho não existe".into());
    }

    #[cfg(target_os = "windows")]
    {
        let target_str = target.to_string_lossy();
        let wt_res = Command::new("wt.exe")
            .args(["-d", &target_str])
            .spawn();

        if wt_res.is_err() {
            let escaped_path = target_str.replace('\'', "''");
            Command::new("powershell.exe")
                .args(["-NoExit", "-Command", &format!("Set-Location -LiteralPath '{}'", escaped_path)])
                .spawn()
                .map(|_| ())
                .map_err(|e| format!("Erro ao abrir Terminal: {e}"))
        } else {
            Ok(())
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        Command::new("x-terminal-emulator")
            .arg(&target.to_string_lossy())
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Erro ao abrir Terminal: {e}"))
    }
}

#[tauri::command]
pub fn kill_all_dev() -> Result<u32, String> {
    let ports = get_ports()?;
    let mut killed_pids = HashSet::new();
    let mut count = 0;

    for port in ports {
        if port.category == "dev" && port.pid > 0 && killed_pids.insert(port.pid) {
            let res = kill_process(port.pid);
            if res.success {
                count += 1;
            }
        }
    }

    Ok(count)
}

#[tauri::command]
pub fn kill_all_orphans() -> KillResult {
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::All,
        true,
        sysinfo::ProcessRefreshKind::everything(),
    );

    let af_flags = AddressFamilyFlags::IPV4 | AddressFamilyFlags::IPV6;
    let proto_flags = ProtocolFlags::TCP;
    let sockets = match get_sockets_info(af_flags, proto_flags) {
        Ok(s) => s,
        Err(e) => return KillResult { success: false, error: Some(e.to_string()) },
    };

    let mut killed = 0;
    let mut errors = Vec::new();
    let mut seen_pids = HashSet::new();

    for socket in sockets {
        if let ProtocolSocketInfo::Tcp(tcp_info) = socket.protocol_socket_info {
            if tcp_info.state == TcpState::Listen && tcp_info.local_port > PORT_THRESHOLD {
                let pid = socket.associated_pids.first().copied().unwrap_or(0);
                if pid > 0 && seen_pids.insert(pid) {
                    if let Some(proc) = sys.process(Pid::from_u32(pid)) {
                        let raw_name = proc.name().to_string_lossy().to_string();
                        let (_, _, _, category) = extract_process_details(proc, &raw_name);
                        if is_process_orphan(proc, &sys, &category) {
                            let res = kill_process_tree(pid);
                            if res.success {
                                killed += 1;
                            } else if let Some(err) = res.error {
                                errors.push(err);
                            }
                        }
                    }
                }
            }
        }
    }

    if errors.is_empty() {
        KillResult { success: true, error: None }
    } else {
        KillResult {
            success: killed > 0,
            error: Some(format!("Encerrados: {killed}. Falhas: {}", errors.join("; "))),
        }
    }
}

pub fn detect_local_ip_from_targets(targets: &[&str]) -> Option<String> {
    use std::net::{IpAddr, UdpSocket};
    for target in targets {
        if let Ok(socket) = UdpSocket::bind("0.0.0.0:0") {
            if socket.connect(target).is_ok() {
                if let Ok(local_addr) = socket.local_addr() {
                    let ip = local_addr.ip();
                    if let IpAddr::V4(v4) = ip {
                        if !v4.is_loopback() && !v4.is_unspecified() && !v4.is_link_local() {
                            return Some(v4.to_string());
                        }
                    }
                }
            }
        }
    }
    None
}

#[tauri::command]
pub fn get_local_ip() -> Result<String, String> {
    // Tenta rota padrão e fallback RFC1918 para funcionar mesmo em LAN/Wi-Fi sem internet
    const PROBE_TARGETS: &[&str] = &[
        "8.8.8.8:80",
        "192.168.1.1:80",
        "10.0.0.1:80",
        "172.16.0.1:80",
        "10.255.255.255:80",
    ];
    detect_local_ip_from_targets(PROBE_TARGETS)
        .ok_or_else(|| "Não foi possível detectar um IP IPv4 na rede local".to_string())
}
