#[cfg(target_os = "windows")]
mod imp {
    use std::collections::HashMap;
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use std::sync::Mutex;

    static ICON_CACHE: Mutex<Option<HashMap<String, Option<String>>>> = Mutex::new(None);

    #[repr(C)]
    #[allow(clippy::upper_case_acronyms)]
    struct SHFILEINFOW {
        h_icon: isize,
        i_icon: i32,
        dw_attributes: u32,
        sz_display_name: [u16; 260],
        sz_type_name: [u16; 80],
    }

    #[repr(C)]
    #[allow(clippy::upper_case_acronyms)]
    struct ICONINFO {
        f_icon: i32,
        x_hotspot: u32,
        y_hotspot: u32,
        hbm_mask: isize,
        hbm_color: isize,
    }

    #[repr(C)]
    #[allow(clippy::upper_case_acronyms)]
    struct BITMAP {
        bm_type: i32,
        bm_width: i32,
        bm_height: i32,
        bm_width_bytes: i32,
        bm_planes: u16,
        bm_bits_pixel: u16,
        bm_bits: *mut u8,
    }

    #[repr(C)]
    #[allow(clippy::upper_case_acronyms)]
    struct BITMAPINFOHEADER {
        bi_size: u32,
        bi_width: i32,
        bi_height: i32,
        bi_planes: u16,
        bi_bit_count: u16,
        bi_compression: u32,
        bi_size_image: u32,
        bi_x_pels_per_meter: i32,
        bi_y_pels_per_meter: i32,
        bi_clr_used: u32,
        bi_clr_important: u32,
    }

    #[repr(C)]
    #[allow(clippy::upper_case_acronyms)]
    struct BITMAPINFO {
        bmi_header: BITMAPINFOHEADER,
        bmi_colors: [u32; 1],
    }

    const SHGFI_ICON: u32 = 0x000000100;
    const SHGFI_SMALLICON: u32 = 0x000000001;
    const DIB_RGB_COLORS: u32 = 0;

    #[link(name = "shell32")]
    extern "system" {
        fn SHGetFileInfoW(
            psz_path: *const u16,
            dw_file_attributes: u32,
            psfi: *mut SHFILEINFOW,
            cb_file_info: u32,
            u_flags: u32,
        ) -> usize;
    }

    #[link(name = "user32")]
    extern "system" {
        fn DestroyIcon(h_icon: isize) -> i32;
        fn GetIconInfo(h_icon: isize, p_icon_info: *mut ICONINFO) -> i32;
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn DeleteObject(ho: isize) -> i32;
        fn GetObjectW(h: isize, c: i32, pv: *mut std::ffi::c_void) -> i32;
        fn CreateCompatibleDC(hdc: isize) -> isize;
        fn DeleteDC(hdc: isize) -> i32;
        fn GetDIBits(
            hdc: isize,
            hbm: isize,
            start: u32,
            lines: u32,
            lpv_bits: *mut u8,
            lpbmi: *mut BITMAPINFO,
            usage: u32,
        ) -> i32;
    }

    const BASE64_ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    fn to_base64(data: &[u8]) -> String {
        let mut result = String::with_capacity(data.len().div_ceil(3) * 4);
        for chunk in data.chunks(3) {
            let b0 = chunk[0] as u32;
            let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
            let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };

            let triple = (b0 << 16) | (b1 << 8) | b2;

            result.push(BASE64_ALPHABET[((triple >> 18) & 0x3F) as usize] as char);
            result.push(BASE64_ALPHABET[((triple >> 12) & 0x3F) as usize] as char);

            if chunk.len() > 1 {
                result.push(BASE64_ALPHABET[((triple >> 6) & 0x3F) as usize] as char);
            } else {
                result.push('=');
            }

            if chunk.len() > 2 {
                result.push(BASE64_ALPHABET[(triple & 0x3F) as usize] as char);
            } else {
                result.push('=');
            }
        }
        result
    }

    pub fn get_exe_icon_base64(exe_path: &str) -> Option<String> {
        let key = exe_path.to_lowercase();
        {
            let mut cache = ICON_CACHE.lock().unwrap_or_else(|e| e.into_inner());
            let map = cache.get_or_insert_with(HashMap::new);
            if let Some(cached) = map.get(&key) {
                return cached.clone();
            }
        }

        let p = Path::new(exe_path);
        if !p.exists() {
            let mut cache = ICON_CACHE.lock().unwrap_or_else(|e| e.into_inner());
            cache.get_or_insert_with(HashMap::new).insert(key, None);
            return None;
        }

        let wide_path: Vec<u16> = p.as_os_str().encode_wide().chain(std::iter::once(0)).collect();

        unsafe {
            let mut sfi = SHFILEINFOW {
                h_icon: 0,
                i_icon: 0,
                dw_attributes: 0,
                sz_display_name: [0; 260],
                sz_type_name: [0; 80],
            };

            let res = SHGetFileInfoW(
                wide_path.as_ptr(),
                0,
                &mut sfi,
                std::mem::size_of::<SHFILEINFOW>() as u32,
                SHGFI_ICON | SHGFI_SMALLICON,
            );

            if res == 0 || sfi.h_icon == 0 {
                return None;
            }

            let mut icon_info = ICONINFO {
                f_icon: 0,
                x_hotspot: 0,
                y_hotspot: 0,
                hbm_mask: 0,
                hbm_color: 0,
            };

            if GetIconInfo(sfi.h_icon, &mut icon_info) == 0 {
                DestroyIcon(sfi.h_icon);
                return None;
            }

            let mut bmp = BITMAP {
                bm_type: 0,
                bm_width: 0,
                bm_height: 0,
                bm_width_bytes: 0,
                bm_planes: 0,
                bm_bits_pixel: 0,
                bm_bits: std::ptr::null_mut(),
            };

            let color_bm = if icon_info.hbm_color != 0 {
                icon_info.hbm_color
            } else {
                icon_info.hbm_mask
            };

            if GetObjectW(color_bm, std::mem::size_of::<BITMAP>() as i32, &mut bmp as *mut _ as *mut _) == 0 {
                if icon_info.hbm_color != 0 { DeleteObject(icon_info.hbm_color); }
                if icon_info.hbm_mask != 0 { DeleteObject(icon_info.hbm_mask); }
                DestroyIcon(sfi.h_icon);
                return None;
            }

            let width = bmp.bm_width;
            let height = bmp.bm_height;
            if width <= 0 || height <= 0 || width > 64 || height > 64 {
                if icon_info.hbm_color != 0 { DeleteObject(icon_info.hbm_color); }
                if icon_info.hbm_mask != 0 { DeleteObject(icon_info.hbm_mask); }
                DestroyIcon(sfi.h_icon);
                return None;
            }

            let hdc = CreateCompatibleDC(0);
            let mut bmi = BITMAPINFO {
                bmi_header: BITMAPINFOHEADER {
                    bi_size: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    bi_width: width,
                    bi_height: height,
                    bi_planes: 1,
                    bi_bit_count: 32,
                    bi_compression: 0,
                    bi_size_image: (width * height * 4) as u32,
                    bi_x_pels_per_meter: 0,
                    bi_y_pels_per_meter: 0,
                    bi_clr_used: 0,
                    bi_clr_important: 0,
                },
                bmi_colors: [0; 1],
            };

            let mut pixels: Vec<u8> = vec![0; (width * height * 4) as usize];
            let dib_res = GetDIBits(
                hdc,
                color_bm,
                0,
                height as u32,
                pixels.as_mut_ptr(),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            DeleteDC(hdc);

            if icon_info.hbm_color != 0 { DeleteObject(icon_info.hbm_color); }
            if icon_info.hbm_mask != 0 { DeleteObject(icon_info.hbm_mask); }
            DestroyIcon(sfi.h_icon);

            if dib_res == 0 {
                return None;
            }

            // Normalização de canal Alpha: se nenhum pixel tiver alpha != 0 (ícones Win32 legados
            // sem canal alpha explícito), define alpha = 255 para evitar que o WebView trate como invisível
            let has_alpha = pixels.chunks(4).any(|c| c.len() == 4 && c[3] != 0);
            if !has_alpha {
                for c in pixels.chunks_mut(4) {
                    if c.len() == 4 {
                        c[3] = 255;
                    }
                }
            }

            // Monta BITMAPFILEHEADER (14 bytes) + BITMAPINFOHEADER (40 bytes) + pixels
            let file_header_size = 14usize;
            let info_header_size = 40usize;
            let total_size = file_header_size + info_header_size + pixels.len();

            let mut bmp_data = Vec::with_capacity(total_size);
            bmp_data.extend_from_slice(b"BM");
            bmp_data.extend_from_slice(&(total_size as u32).to_le_bytes());
            bmp_data.extend_from_slice(&[0u8; 4]);
            bmp_data.extend_from_slice(&((file_header_size + info_header_size) as u32).to_le_bytes());

            bmp_data.extend_from_slice(&40u32.to_le_bytes());
            bmp_data.extend_from_slice(&(width as i32).to_le_bytes());
            bmp_data.extend_from_slice(&(height as i32).to_le_bytes());
            bmp_data.extend_from_slice(&1u16.to_le_bytes());
            bmp_data.extend_from_slice(&32u16.to_le_bytes());
            bmp_data.extend_from_slice(&0u32.to_le_bytes());
            bmp_data.extend_from_slice(&(pixels.len() as u32).to_le_bytes());
            bmp_data.extend_from_slice(&0u32.to_le_bytes());
            bmp_data.extend_from_slice(&0u32.to_le_bytes());
            bmp_data.extend_from_slice(&0u32.to_le_bytes());
            bmp_data.extend_from_slice(&0u32.to_le_bytes());
            bmp_data.extend_from_slice(&pixels);

            let base64_str = format!("data:image/bmp;base64,{}", to_base64(&bmp_data));

            {
                let mut cache = ICON_CACHE.lock().unwrap_or_else(|e| e.into_inner());
                let map = cache.get_or_insert_with(HashMap::new);
                map.insert(key, Some(base64_str.clone()));
            }

            Some(base64_str)
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn get_exe_icon_base64(_exe_path: &str) -> Option<String> {
        None
    }
}

pub use imp::get_exe_icon_base64;
