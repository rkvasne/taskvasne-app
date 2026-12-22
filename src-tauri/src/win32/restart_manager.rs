#[cfg(target_os = "windows")]
mod imp {
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;

    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(non_snake_case, clippy::upper_case_acronyms)]
    struct FILETIME {
        dwLowDateTime: u32,
        dwHighDateTime: u32,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(non_snake_case, clippy::upper_case_acronyms)]
    struct RM_UNIQUE_PROCESS {
        dwProcessId: u32,
        ProcessStartTime: FILETIME,
    }

    const CCH_RM_MAX_APP_NAME: usize = 255;
    const CCH_RM_MAX_SVC_NAME: usize = 63;
    const CCH_RM_SESSION_KEY: usize = 32;

    #[repr(C)]
    #[allow(non_snake_case, clippy::upper_case_acronyms)]
    struct RM_PROCESS_INFO {
        Process: RM_UNIQUE_PROCESS,
        strAppName: [u16; CCH_RM_MAX_APP_NAME + 1],
        strServiceShortName: [u16; CCH_RM_MAX_SVC_NAME + 1],
        ApplicationType: u32,
        AppStatus: u32,
        TSSessionId: u32,
        bRestartable: i32,
    }

    #[link(name = "rstrtmgr")]
    extern "system" {
        fn RmStartSession(
            pSessionHandle: *mut u32,
            dwSessionFlags: u32,
            strSessionKey: *mut u16,
        ) -> u32;

        fn RmRegisterResources(
            dwSessionHandle: u32,
            nFiles: u32,
            rgsFilenames: *const *const u16,
            nApplications: u32,
            rgApplications: *const std::ffi::c_void,
            nServices: u32,
            rgsServiceNames: *const *const u16,
        ) -> u32;

        fn RmGetList(
            dwSessionHandle: u32,
            pnProcInfoNeeded: *mut u32,
            pnProcInfo: *mut u32,
            rgAffectedApps: *mut RM_PROCESS_INFO,
            lpdwRebootReasons: *mut u32,
        ) -> u32;

        fn RmEndSession(dwSessionHandle: u32) -> u32;
    }

    pub fn get_locking_pids(path: &Path) -> Vec<u32> {
        let mut pids = Vec::new();
        let wide_path: Vec<u16> = path.as_os_str().encode_wide().chain(std::iter::once(0)).collect();

        unsafe {
            let mut session_handle: u32 = 0;
            let mut session_key = [0u16; CCH_RM_SESSION_KEY + 1];

            if RmStartSession(&mut session_handle, 0, session_key.as_mut_ptr()) != 0 {
                return pids;
            }

            let path_ptr = wide_path.as_ptr();
            let reg_res = RmRegisterResources(
                session_handle,
                1,
                &path_ptr,
                0,
                std::ptr::null(),
                0,
                std::ptr::null(),
            );

            if reg_res == 0 {
                let mut n_needed: u32 = 0;
                let mut n_proc_info: u32 = 0;
                let mut reboot_reasons: u32 = 0;

                let _ = RmGetList(
                    session_handle,
                    &mut n_needed,
                    &mut n_proc_info,
                    std::ptr::null_mut(),
                    &mut reboot_reasons,
                );

                if n_needed > 0 {
                    let mut proc_infos: Vec<RM_PROCESS_INFO> = Vec::with_capacity(n_needed as usize);
                    n_proc_info = n_needed;
                    let list_res = RmGetList(
                        session_handle,
                        &mut n_needed,
                        &mut n_proc_info,
                        proc_infos.as_mut_ptr(),
                        &mut reboot_reasons,
                    );

                    if list_res == 0 {
                        proc_infos.set_len(n_proc_info as usize);
                        for info in proc_infos {
                            if info.Process.dwProcessId > 0 {
                                pids.push(info.Process.dwProcessId);
                            }
                        }
                    }
                }
            }

            let _ = RmEndSession(session_handle);
        }

        pids
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use std::path::Path;
    pub fn get_locking_pids(_path: &Path) -> Vec<u32> {
        Vec::new()
    }
}

pub use imp::get_locking_pids;
