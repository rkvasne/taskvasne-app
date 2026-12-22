#[cfg(target_os = "windows")]
mod imp {
    use std::collections::HashMap;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use std::sync::Mutex;

    static DESC_CACHE: Mutex<Option<HashMap<String, Option<String>>>> = Mutex::new(None);

    #[link(name = "version")]
    extern "system" {
        fn GetFileVersionInfoSizeW(lptstr_filename: *const u16, lpdw_handle: *mut u32) -> u32;
        fn GetFileVersionInfoW(
            lptstr_filename: *const u16,
            dw_handle: u32,
            dw_len: u32,
            lp_data: *mut u8,
        ) -> i32;
        fn VerQueryValueW(
            p_block: *const u8,
            lp_sub_block: *const u16,
            lplp_buffer: *mut *const std::ffi::c_void,
            pu_len: *mut u32,
        ) -> i32;
    }

    fn query_string(data: &[u16], sub_block: &str) -> Option<String> {
        let wide_sub: Vec<u16> = sub_block.encode_utf16().chain(std::iter::once(0)).collect();
        let mut ptr: *const std::ffi::c_void = std::ptr::null();
        let mut len: u32 = 0;

        let ok = unsafe {
            VerQueryValueW(
                data.as_ptr() as *const u8,
                wide_sub.as_ptr(),
                &mut ptr,
                &mut len,
            )
        };
        if ok == 0 || ptr.is_null() || len == 0 {
            return None;
        }

        let base = data.as_ptr() as usize;
        let byte_len = std::mem::size_of_val(data);
        let addr = ptr as usize;
        let needed_bytes = (len as usize).saturating_mul(2);
        if addr < base || addr.saturating_add(needed_bytes) > base.saturating_add(byte_len) {
            return None;
        }

        let mut buf = Vec::with_capacity(len as usize);
        for i in 0..(len as usize) {
            let ch = unsafe { std::ptr::read_unaligned((ptr as *const u16).add(i)) };
            if ch == 0 {
                break;
            }
            buf.push(ch);
        }
        let text = String::from_utf16_lossy(&buf).trim().to_string();
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    }

    pub fn get_exe_friendly_name(exe_path: &str) -> Option<String> {
        let key = exe_path.to_lowercase();
        {
            let mut cache = DESC_CACHE.lock().unwrap_or_else(|e| e.into_inner());
            let map = cache.get_or_insert_with(HashMap::new);
            if let Some(cached) = map.get(&key) {
                return cached.clone();
            }
        }

        let p = Path::new(exe_path);
        let result = if !p.exists() {
            None
        } else {
            let wide_path: Vec<u16> = p.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
            let mut handle: u32 = 0;
            let size = unsafe { GetFileVersionInfoSizeW(wide_path.as_ptr(), &mut handle) };
            if size == 0 {
                None
            } else {
                let mut data = vec![0u16; (size as usize).div_ceil(2)];
                let ok = unsafe {
                    GetFileVersionInfoW(
                        wide_path.as_ptr(),
                        0,
                        size,
                        data.as_mut_ptr() as *mut u8,
                    )
                };
                if ok == 0 {
                    None
                } else {
                    let trans_sub: Vec<u16> = "\\VarFileInfo\\Translation"
                        .encode_utf16()
                        .chain(std::iter::once(0))
                        .collect();
                    let mut trans_ptr: *const std::ffi::c_void = std::ptr::null();
                    let mut trans_len: u32 = 0;
                    let mut lang_cp = "040904B0".to_string();
                    let trans_ok = unsafe {
                        VerQueryValueW(
                            data.as_ptr() as *const u8,
                            trans_sub.as_ptr(),
                            &mut trans_ptr,
                            &mut trans_len,
                        )
                    };
                    let base = data.as_ptr() as usize;
                    let byte_len = std::mem::size_of_val(data.as_slice());
                    if trans_ok != 0
                        && !trans_ptr.is_null()
                        && trans_len >= 4
                        && (trans_ptr as usize) >= base
                        && (trans_ptr as usize).saturating_add(4) <= base.saturating_add(byte_len)
                    {
                        let lang = unsafe { std::ptr::read_unaligned(trans_ptr as *const u16) };
                        let cp = unsafe {
                            std::ptr::read_unaligned((trans_ptr as *const u16).add(1))
                        };
                        lang_cp = format!("{:04X}{:04X}", lang, cp);
                    }

                    let candidates = [
                        format!("\\StringFileInfo\\{lang_cp}\\FileDescription"),
                        format!("\\StringFileInfo\\{lang_cp}\\ProductName"),
                        "\\StringFileInfo\\040904B0\\FileDescription".to_string(),
                        "\\StringFileInfo\\040904E4\\FileDescription".to_string(),
                    ];

                    candidates
                        .iter()
                        .find_map(|sub| query_string(&data, sub))
                        .filter(|s| {
                            let low = s.to_lowercase();
                            !low.is_empty()
                                && low != "application"
                                && low != "app"
                                && !low.starts_with("microsoft® windows®")
                        })
                }
            }
        };

        {
            let mut cache = DESC_CACHE.lock().unwrap_or_else(|e| e.into_inner());
            let map = cache.get_or_insert_with(HashMap::new);
            map.insert(key, result.clone());
        }

        result
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn get_exe_friendly_name(_exe_path: &str) -> Option<String> {
        None
    }
}

pub use imp::get_exe_friendly_name;
