#[cfg(target_os = "windows")]
mod imp {
    use std::collections::{HashSet, VecDeque};

    const PROCESS_TERMINATE: u32 = 0x0001;
    const PROCESS_SYNCHRONIZE: u32 = 0x00100000;
    const WAIT_OBJECT_0: u32 = 0x00000000;
    const WM_CLOSE: u32 = 0x0010;
    const TH32CS_SNAPPROCESS: u32 = 0x00000002;
    const INVALID_HANDLE_VALUE: isize = -1;

    #[repr(C)]
    struct PROCESSENTRY32W {
        dw_size: u32,
        cnt_usage: u32,
        th32_process_id: u32,
        th32_default_heap_id: usize,
        th32_module_id: u32,
        cnt_threads: u32,
        th32_parent_process_id: u32,
        pc_pri_class_base: i32,
        dw_flags: u32,
        sz_exe_file: [u16; 260],
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(desired_access: u32, inherit_handle: i32, process_id: u32) -> isize;
        fn TerminateProcess(process_handle: isize, exit_code: u32) -> i32;
        fn WaitForSingleObject(handle: isize, dw_milliseconds: u32) -> u32;
        fn CloseHandle(handle: isize) -> i32;
        fn CreateToolhelp32Snapshot(flags: u32, process_id: u32) -> isize;
        fn Process32FirstW(snapshot: isize, entry: *mut PROCESSENTRY32W) -> i32;
        fn Process32NextW(snapshot: isize, entry: *mut PROCESSENTRY32W) -> i32;
        fn GetLastError() -> u32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(
            lp_enum_func: extern "system" fn(isize, isize) -> i32,
            l_param: isize,
        ) -> i32;
        fn IsWindowVisible(hwnd: isize) -> i32;
        fn GetWindowThreadProcessId(hwnd: isize, lpdw_process_id: *mut u32) -> u32;
        fn PostMessageW(hwnd: isize, msg: u32, w_param: usize, l_param: isize) -> i32;
    }

    struct CloseWindowCtx {
        target_pid: u32,
        sent_count: u32,
    }

    extern "system" fn enum_windows_close_cb(hwnd: isize, l_param: isize) -> i32 {
        unsafe {
            let ctx = &mut *(l_param as *mut CloseWindowCtx);
            let mut win_pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut win_pid);
            if win_pid == ctx.target_pid
                && IsWindowVisible(hwnd) != 0
                && PostMessageW(hwnd, WM_CLOSE, 0, 0) != 0
            {
                ctx.sent_count += 1;
            }
        }
        1
    }

    pub fn terminate_pid_graceful(pid: u32) -> Result<(), String> {
        // Abre handle SYNCHRONIZE antes de enviar WM_CLOSE para evitar race condition caso o processo feche imediatamente
        let sync_handle = unsafe { OpenProcess(PROCESS_SYNCHRONIZE, 0, pid) };

        let mut ctx = CloseWindowCtx {
            target_pid: pid,
            sent_count: 0,
        };
        unsafe {
            EnumWindows(enum_windows_close_cb, &mut ctx as *mut _ as isize);
        }

        if sync_handle != 0 && sync_handle != INVALID_HANDLE_VALUE {
            if ctx.sent_count > 0 {
                let wait_res = unsafe { WaitForSingleObject(sync_handle, 650) };
                unsafe { CloseHandle(sync_handle) };
                if wait_res == WAIT_OBJECT_0 {
                    return Ok(());
                }
            } else {
                unsafe { CloseHandle(sync_handle) };
            }
        }

        terminate_pid_native(pid)
    }

    pub fn terminate_pid_native(pid: u32) -> Result<(), String> {
        unsafe {
            let handle = OpenProcess(PROCESS_TERMINATE, 0, pid);
            if handle == 0 || handle == INVALID_HANDLE_VALUE {
                let err = GetLastError();
                return Err(format!("Falha ao abrir processo {pid}: código Win32 {err}"));
            }

            let terminated = TerminateProcess(handle, 1);
            let err = if terminated == 0 { GetLastError() } else { 0 };
            CloseHandle(handle);

            if terminated != 0 {
                Ok(())
            } else {
                Err(format!("Falha ao finalizar processo {pid}: código Win32 {err}"))
            }
        }
    }

    pub fn terminate_process_tree_native(root_pid: u32) -> Result<(), String> {
        let descendants = get_process_descendants(root_pid);

        // Mata os processos filhos em ordem reversa (folhas primeiro)
        for &child_pid in descendants.iter().rev() {
            let _ = terminate_pid_native(child_pid);
        }

        // Mata o processo raiz
        terminate_pid_native(root_pid)
    }

    fn get_process_descendants(root_pid: u32) -> Vec<u32> {
        let mut descendants = Vec::new();
        unsafe {
            let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snapshot == 0 || snapshot == INVALID_HANDLE_VALUE {
                return descendants;
            }

            let mut entry = PROCESSENTRY32W {
                dw_size: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                cnt_usage: 0,
                th32_process_id: 0,
                th32_default_heap_id: 0,
                th32_module_id: 0,
                cnt_threads: 0,
                th32_parent_process_id: 0,
                pc_pri_class_base: 0,
                dw_flags: 0,
                sz_exe_file: [0; 260],
            };

            let mut pairs = Vec::new();
            if Process32FirstW(snapshot, &mut entry) != 0 {
                loop {
                    pairs.push((entry.th32_process_id, entry.th32_parent_process_id));
                    if Process32NextW(snapshot, &mut entry) == 0 {
                        break;
                    }
                }
            }
            CloseHandle(snapshot);

            // BFS para coletar todos os descendentes
            let mut queue = VecDeque::new();
            let mut visited = HashSet::new();
            queue.push_back(root_pid);
            visited.insert(root_pid);

            while let Some(parent) = queue.pop_front() {
                for &(child_pid, child_parent) in &pairs {
                    if child_parent == parent && child_pid > 0 && visited.insert(child_pid) {
                        descendants.push(child_pid);
                        queue.push_back(child_pid);
                    }
                }
            }
        }
        descendants
    }
}

#[cfg(target_os = "windows")]
pub use imp::{terminate_pid_graceful, terminate_pid_native, terminate_process_tree_native};
