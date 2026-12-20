// DWG を DXF に直す WebAssembly（版5.9 の DWG 試作版の読み込み部品）。acadrust（MPL-2.0）を使う
//   cargo build --release --target wasm32-unknown-unknown --manifest-path tools/dwg-wasm-rs/Cargo.toml
// 使い方（JS）：p = alloc(n) に DWG を書き込み → convert(p, n)（0＝できた）→ out_ptr()・out_len() で DXF を読む → clear()
use std::io::Cursor;
static mut OUT: Vec<u8> = Vec::new();
#[no_mangle] pub extern "C" fn alloc(n: usize) -> *mut u8 { let mut v = Vec::<u8>::with_capacity(n); let p = v.as_mut_ptr(); std::mem::forget(v); p }
#[no_mangle] pub extern "C" fn convert(p: *mut u8, n: usize) -> i32 {
    let data = unsafe { Vec::from_raw_parts(p, n, n) };
    let mut r = acadrust::io::dwg::DwgReader::from_stream(Cursor::new(data));
    match r.read() {
        Ok(doc) => match acadrust::DxfWriter::new(&doc).write_to_vec() { Ok(v) => { unsafe { OUT = v; } 0 } Err(_) => -2 },
        Err(_) => -1,
    }
}
#[no_mangle] pub extern "C" fn out_ptr() -> *const u8 { unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() } }
#[no_mangle] pub extern "C" fn out_len() -> usize { unsafe { (*std::ptr::addr_of!(OUT)).len() } }
#[no_mangle] pub extern "C" fn clear() { unsafe { OUT = Vec::new(); } }
