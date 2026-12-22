mod classifier;
pub mod models;
mod processes;
mod unlocker;
mod win32;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::process::Command;
use netstat2::*;
use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, PhysicalPosition, PhysicalSize, Position, WebviewWindow, WindowEvent,
};

use classifier::{CREATE_NO_WINDOW, PORT_THRESHOLD};

fn notify_startup() {
    let script = r#"
        [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
        [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
        $xml = @"
        <toast>
            <visual>
                <binding template="ToastGeneric">
                    <text>Taskvasne Ativo</text>
                    <text>Gerenciador de portas em execução na bandeja do sistema.</text>
                </binding>
            </visual>
        </toast>
"@
        $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
        $doc.LoadXml($xml)
        $toast = New-Object Windows.UI.Notifications.ToastNotification $doc
        [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("Taskvasne").Show($toast)
    "#;
    let _ = Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

#[cfg(target_os = "windows")]
fn notify_new_dev_port(port: u16, title: &str) {
    let clean_title = title
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', " ")
        .replace(['$', '`'], "_");
    let script = format!(
        r#"
        [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
        [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
        $xml = @"
        <toast>
            <visual>
                <binding template="ToastGeneric">
                    <text>Taskvasne: Porta :{port} Ativa</text>
                    <text>{clean_title} em execucao na porta {port}.</text>
                </binding>
            </visual>
        </toast>
"@
        $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
        $doc.LoadXml($xml)
        $toast = New-Object Windows.UI.Notifications.ToastNotification $doc
        [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("Taskvasne").Show($toast)
        "#
    );
    let _ = Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

#[cfg(not(target_os = "windows"))]
fn notify_new_dev_port(_port: u16, _title: &str) {}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

fn show_window(window: &WebviewWindow) {
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let win_size = window.outer_size().unwrap_or(PhysicalSize::new(
            (640.0 * scale) as u32,
            (640.0 * scale) as u32,
        ));

        let margin_x = (14.0 * scale) as i32;
        let margin_y = (3.0 * scale) as i32; // Colado na barra de tarefas

        #[cfg(target_os = "windows")]
        let (pos_x, pos_y) = if let Some((_, _, right, bottom)) = win32::get_windows_work_area() {
            // SPI_GETWORKAREA desconta pixel-perfect a barra de tarefas do Windows
            let x = right - win_size.width as i32 - margin_x;
            let y = bottom - win_size.height as i32 - margin_y;
            (x, y)
        } else {
            let screen_size = monitor.size();
            let bottom_offset = ((48.0 + 3.0) * scale) as i32;
            let x = screen_size.width as i32 - win_size.width as i32 - margin_x;
            let y = screen_size.height as i32 - win_size.height as i32 - bottom_offset;
            (x, y)
        };

        #[cfg(not(target_os = "windows"))]
        let (pos_x, pos_y) = {
            let screen_size = monitor.size();
            let bottom_offset = ((48.0 + 3.0) * scale) as i32;
            let x = screen_size.width as i32 - win_size.width as i32 - margin_x;
            let y = screen_size.height as i32 - win_size.height as i32 - bottom_offset;
            (x, y)
        };

        let final_x = pos_x.max(0);
        let final_y = pos_y.max(0);

        let _ = window.set_position(Position::Physical(PhysicalPosition::new(final_x, final_y)));
    }
    let _ = window.set_always_on_top(true);
    let _ = window.show();
    let _ = window.set_focus();
    let _ = window.emit("window-shown", ());

    // Remove always_on_top após breve período para manter comportamento suave
    let win_clone = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(800));
        let _ = win_clone.set_always_on_top(false);
    });
}

fn toggle_window(window: &WebviewWindow) {
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
    } else {
        show_window(window);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_instant = std::time::Instant::now();

    let startup_args: Vec<String> = std::env::args().collect();
    if let Some(unlock_path) = unlocker::parse_unlock_arg(&startup_args) {
        unlocker::set_initial_unlock_path(unlock_path);
    }

    #[cfg(target_os = "windows")]
    win32::privilege::enable_debug_privilege();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                show_window(&window);
            }
            if let Some(unlock_path) = unlocker::parse_unlock_arg(&args) {
                let _ = app.emit("open-unlocker", unlock_path);
            }
        }))
        .setup(move |app| {
            // Aquece a instância compartilhada do sysinfo para leitura real de CPU
            processes::warm_up_system();

            // Dispara notificação de inicialização para avisar que o app está ativo na bandeja
            notify_startup();

            // Setup tray icon
            let icon = app.default_window_icon().cloned().expect("default window icon missing");
            let _tray = TrayIconBuilder::new()
                .icon(icon)
                .tooltip("Taskvasne - Processos e Portas")
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button, button_state, .. } = event {
                        if button_state == MouseButtonState::Up && (button == MouseButton::Left || button == MouseButton::Right) {
                            if let Some(window) = tray.app_handle().get_webview_window("main") {
                                toggle_window(&window);
                            }
                        }
                    }
                })
                .build(app)?;

            // Setup blur event to hide window when focus is lost,
            // mas protegendo os primeiros 6 segundos de inicialização para não esconder imediatamente
            if let Some(window) = app.get_webview_window("main") {
                let win_clone = window.clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::Focused(false) = event {
                        if start_instant.elapsed().as_secs() >= 6 {
                            let _ = win_clone.hide();
                        }
                    }
                });

                // Mostra a janela posicionada ao lado da bandeja na inicialização
                show_window(&window);
            }

            // Background delta socket watcher para atualização instantânea em tempo real com zero CPU idle
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut last_sig: Vec<(u16, u32)> = Vec::new();
                loop {
                    std::thread::sleep(std::time::Duration::from_millis(1500));

                    let af_flags = AddressFamilyFlags::IPV4 | AddressFamilyFlags::IPV6;
                    let proto_flags = ProtocolFlags::TCP | ProtocolFlags::UDP;
                    if let Ok(sockets) = get_sockets_info(af_flags, proto_flags) {
                        let mut current_sig: Vec<(u16, u32)> = sockets
                            .into_iter()
                            .filter_map(|s| {
                                match s.protocol_socket_info {
                                    ProtocolSocketInfo::Tcp(tcp_info) => {
                                        if tcp_info.state == TcpState::Listen && tcp_info.local_port > PORT_THRESHOLD {
                                            let pid = s.associated_pids.first().copied().unwrap_or(0);
                                            Some((tcp_info.local_port, pid))
                                        } else {
                                            None
                                        }
                                    }
                                    ProtocolSocketInfo::Udp(udp_info) => {
                                        if udp_info.local_port > PORT_THRESHOLD {
                                            let pid = s.associated_pids.first().copied().unwrap_or(0);
                                            Some((udp_info.local_port, pid))
                                        } else {
                                            None
                                        }
                                    }
                                }
                            })
                            .collect();
                        current_sig.sort_unstable();
                        current_sig.dedup();

                        if current_sig != last_sig {
                            if let Ok(ports) = processes::get_ports() {
                                if !last_sig.is_empty() {
                                    for p in &ports {
                                        if p.category == "dev" && !last_sig.iter().any(|(port, _)| *port == p.local_port) {
                                            let title = p.project_name.as_deref().unwrap_or(&p.process_name);
                                            notify_new_dev_port(p.local_port, title);
                                        }
                                    }
                                }
                                last_sig = current_sig;
                                let _ = app_handle.emit("ports-changed", ports);
                            }
                        }
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            processes::get_processes,
            processes::get_ports,
            processes::kill_process,
            processes::kill_process_graceful,
            processes::kill_process_group,
            processes::kill_process_tree,
            processes::kill_process_elevated,
            processes::kill_all_dev,
            processes::kill_all_orphans,
            processes::get_local_ip,
            processes::open_external,
            processes::open_folder,
            processes::open_in_vscode,
            processes::open_in_terminal,
            unlocker::inspect_locked_path,
            unlocker::release_locked_path,
            unlocker::is_context_menu_registered,
            unlocker::register_context_menu,
            unlocker::unregister_context_menu,
            unlocker::take_initial_unlock_path,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running taskvasne application");
}

#[cfg(test)]
mod tests {
    use super::classifier::*;
    use super::processes::*;
    use super::unlocker::*;
    use super::win32::privilege as win_privilege;
    use sysinfo::System;
    use std::ffi::OsString;

    #[test]
    fn test_extract_folder_name() {
        assert_eq!(extract_folder_name("D:\\Agents\\"), Some("Agents".to_string()));
        assert_eq!(extract_folder_name("D:\\LinkFlix\\linkflix-lovable\\"), Some("linkflix-lovable".to_string()));
        assert_eq!(extract_folder_name("C:\\Users\\Raphael\\Projects\\awesome-app\\dist\\server.js"), Some("awesome-app".to_string()));
        assert_eq!(extract_folder_name("C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Kvaslator\\Kvaslator.exe"), Some("Kvaslator".to_string()));
        // Nunca deve retornar o nome da pasta de perfil do usuário (ex: rkvasne)
        assert_eq!(extract_folder_name("C:\\Users\\rkvasne\\rustyfiles.exe"), None);
        assert_eq!(extract_folder_name("C:\\Users\\rkvasne\\AppData\\Local\\app.exe"), None);
    }

    #[test]
    fn test_extract_script_name() {
        let cmd = vec![
            OsString::from("node.exe"),
            OsString::from("D:/Agents/system/monitoring/telemetry-server.js"),
            OsString::from("--port"),
            OsString::from("4959"),
        ];
        let script = extract_script_name(&cmd, "node.exe");
        assert_eq!(script, Some("telemetry-server.js".to_string()));
    }

    #[test]
    fn test_classify_process() {
        assert_eq!(classify_process("postgres.exe", Some("C:\\Program Files\\PostgreSQL\\16\\bin\\postgres.exe"), None), "database");
        assert_eq!(classify_process("svchost.exe", Some("C:\\Windows\\System32\\svchost.exe"), None), "system");
        assert_eq!(classify_process("vmms.exe", None, None), "system");
        assert_eq!(classify_process("node.exe", None, Some("D:\\Agents\\")), "dev");
        assert_eq!(classify_process("NitroSense.exe", Some("C:\\Program Files\\Acer\\NitroSense\\NitroSense.exe"), None), "app");
        assert_eq!(classify_process("AgentService.exe", None, None), "app");
    }

    #[test]
    fn test_kill_process_invalid_pid() {
        let res = kill_process(0);
        assert!(!res.success);
        assert_eq!(res.error, Some("PID inválido".to_string()));
    }

    #[test]
    fn test_get_ports_threshold() {
        let ports = get_ports();
        assert!(ports.is_ok());
        let list = ports.unwrap();
        for p in list {
            assert!(p.local_port > PORT_THRESHOLD);
        }
    }

    #[test]
    fn test_inspect_locked_path_empty() {
        let res = inspect_locked_path("".to_string());
        assert!(res.is_err());
        assert_eq!(res.unwrap_err(), "Caminho não fornecido".to_string());
    }

    #[test]
    fn test_inspect_locked_path_valid() {
        let cwd = std::env::current_dir().unwrap();
        let res = inspect_locked_path(cwd.to_string_lossy().to_string());
        assert!(res.is_ok());
    }

    #[test]
    fn test_get_local_ip() {
        // Se a máquina estiver online, deve retornar um IP válido; se offline, mapeia o erro
        let ip_res = get_local_ip();
        if let Ok(ip) = ip_res {
            assert!(!ip.is_empty());
        }
    }

    #[test]
    fn test_is_process_orphan_non_dev() {
        let mut sys = System::new();
        sys.refresh_processes_specifics(
            sysinfo::ProcessesToUpdate::All,
            true,
            sysinfo::ProcessRefreshKind::nothing(),
        );
        if let Some((_, proc)) = sys.processes().iter().next() {
            assert!(!is_process_orphan(proc, &sys, "system"));
            assert!(!is_process_orphan(proc, &sys, "database"));
            assert!(!is_process_orphan(proc, &sys, "app"));
        }
    }

    #[test]
    #[cfg(target_os = "windows")]
    fn test_enable_debug_privilege() {
        let _ = win_privilege::enable_debug_privilege();
    }

    #[test]
    fn test_kill_process_elevated_invalid_pid() {
        let res = kill_process_elevated(0);
        assert!(!res.success);
        assert_eq!(res.error, Some("PID inválido".to_string()));
    }

    #[test]
    fn test_kill_process_graceful_invalid_pid() {
        let res = kill_process_graceful_sync(0);
        assert!(!res.success);
        assert_eq!(res.error, Some("PID inválido".to_string()));
    }

    #[test]
    fn test_classify_user_and_system_apps() {
        assert_eq!(
            classify_process("Kvaslator.exe", Some("C:\\Users\\rkvasne\\AppData\\Local\\Programs\\Kvaslator\\Kvaslator.exe"), None),
            "app"
        );
        assert_eq!(
            classify_process("rustyfiles.exe", Some("D:\\Tools\\rustyfiles\\rustyfiles.exe"), None),
            "app"
        );
        // App de usuário lançado com CWD System32 não deve ser classificado como sistema quando exe_path existe
        assert_eq!(
            classify_process("Kvaslator.exe", Some("D:\\Tools\\Kvaslator.exe"), Some("C:\\Windows\\System32")),
            "app"
        );
        assert_eq!(classify_process("RuntimeBroker.exe", None, None), "system");
        assert_eq!(classify_process("dwm.exe", None, None), "system");
    }

    #[test]
    fn test_get_processes_includes_non_port_processes() {
        let procs = get_processes();
        assert!(procs.is_ok());
        let list = procs.unwrap();
        assert!(!list.is_empty(), "Deve listar processos ativos no sistema");
        assert!(
            list.iter().any(|p| !p.has_port),
            "Deve incluir processos sem porta aberta"
        );
    }

    #[test]
    fn test_parse_unlock_arg() {
        let args1 = vec![
            "taskvasne.exe".to_string(),
            "--unlock".to_string(),
            "D:\\Projetos\\pasta presa".to_string(),
        ];
        assert_eq!(parse_unlock_arg(&args1), Some("D:\\Projetos\\pasta presa".to_string()));

        let args2 = vec![
            "taskvasne.exe".to_string(),
            "--unlock=C:/Temp/locked".to_string(),
        ];
        assert_eq!(parse_unlock_arg(&args2), Some("C:\\Temp\\locked".to_string()));

        let args3 = vec!["taskvasne.exe".to_string()];
        assert_eq!(parse_unlock_arg(&args3), None);

        // Raiz de unidade escapada pelo Explorer ("D:\"" -> "D:\" após normalização)
        let args4 = vec![
            "taskvasne.exe".to_string(),
            "--unlock".to_string(),
            "D:\"".to_string(),
        ];
        assert_eq!(parse_unlock_arg(&args4), Some("D:\\".to_string()));
    }

    #[test]
    fn test_resolve_display_name_fallback() {
        assert_eq!(
            resolve_display_name("Kvaslator.exe", None, None, "app"),
            "Kvaslator"
        );
        assert_eq!(
            resolve_display_name("rustyfiles.exe", None, None, "app"),
            "rustyfiles"
        );
        assert_eq!(
            resolve_display_name("node.exe", None, Some("taskvasne-app"), "dev"),
            "taskvasne-app"
        );
    }

    #[test]
    fn test_detect_local_ip_from_targets_empty_returns_none() {
        assert_eq!(detect_local_ip_from_targets(&[]), None);
    }

    #[test]
    fn test_shared_system_warm_up_and_get_processes() {
        warm_up_system();
        let procs = get_processes();
        assert!(procs.is_ok());
        assert!(!procs.unwrap().is_empty());
    }
}


