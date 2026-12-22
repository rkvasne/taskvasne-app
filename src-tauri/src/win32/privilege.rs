#[cfg(target_os = "windows")]
mod imp {
    use std::sync::atomic::{AtomicBool, Ordering};

    static PRIVILEGE_ENABLED: AtomicBool = AtomicBool::new(false);

    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(clippy::upper_case_acronyms)]
    struct LUID {
        low_part: u32,
        high_part: i32,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    #[allow(clippy::upper_case_acronyms)]
    struct LUID_AND_ATTRIBUTES {
        luid: LUID,
        attributes: u32,
    }

    #[repr(C)]
    struct TOKEN_PRIVILEGES {
        privilege_count: u32,
        privileges: [LUID_AND_ATTRIBUTES; 1],
    }

    const TOKEN_ADJUST_PRIVILEGES: u32 = 0x0020;
    const TOKEN_QUERY: u32 = 0x0008;
    const SE_PRIVILEGE_ENABLED: u32 = 0x00000002;

    #[link(name = "advapi32")]
    extern "system" {
        fn OpenProcessToken(process_handle: isize, desired_access: u32, token_handle: *mut isize) -> i32;
        fn LookupPrivilegeValueW(lp_system_name: *const u16, lp_name: *const u16, lp_luid: *mut LUID) -> i32;
        fn AdjustTokenPrivileges(
            token_handle: isize,
            disable_all_privileges: i32,
            new_state: *const TOKEN_PRIVILEGES,
            buffer_length: u32,
            previous_state: *mut TOKEN_PRIVILEGES,
            return_length: *mut u32,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> isize;
        fn CloseHandle(handle: isize) -> i32;
    }

    pub fn enable_debug_privilege() -> bool {
        if PRIVILEGE_ENABLED.load(Ordering::Relaxed) {
            return true;
        }

        unsafe {
            let mut token: isize = 0;
            let current_process = GetCurrentProcess();
            if OpenProcessToken(current_process, TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token) == 0 {
                return false;
            }

            // UTF-16 null-terminated "SeDebugPrivilege"
            let privilege_name: [u16; 17] = [
                'S' as u16, 'e' as u16, 'D' as u16, 'e' as u16, 'b' as u16, 'u' as u16, 'g' as u16,
                'P' as u16, 'r' as u16, 'i' as u16, 'v' as u16, 'i' as u16, 'l' as u16, 'e' as u16,
                'g' as u16, 'e' as u16, 0,
            ];

            let mut luid = LUID { low_part: 0, high_part: 0 };
            if LookupPrivilegeValueW(std::ptr::null(), privilege_name.as_ptr(), &mut luid) == 0 {
                CloseHandle(token);
                return false;
            }

            let tp = TOKEN_PRIVILEGES {
                privilege_count: 1,
                privileges: [LUID_AND_ATTRIBUTES {
                    luid,
                    attributes: SE_PRIVILEGE_ENABLED,
                }],
            };

            let res = AdjustTokenPrivileges(
                token,
                0,
                &tp,
                std::mem::size_of::<TOKEN_PRIVILEGES>() as u32,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            );

            CloseHandle(token);

            let success = res != 0;
            if success {
                PRIVILEGE_ENABLED.store(true, Ordering::Relaxed);
            }
            success
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn enable_debug_privilege() -> bool {
        false
    }
}

pub use imp::enable_debug_privilege;
