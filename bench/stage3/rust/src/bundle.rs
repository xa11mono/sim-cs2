// Чтение bundle.bin (BND3) — общий формат для JS-opt, Rust Native и Rust WASM.
use std::collections::HashMap;
use std::fs;

pub struct Sections {
    pub data: Vec<u8>,
    pub map: HashMap<String, (usize, usize)>,
}

impl Sections {
    pub fn open(path: &str) -> Sections {
        let data = fs::read(path).expect("bundle read");
        Sections::from_bytes(data)
    }
    pub fn from_bytes(data: Vec<u8>) -> Sections {
        if &data[0..4] != b"BND3" { panic!("bad bundle magic"); }
        let mut o = 4usize;
        let n = u32::from_le_bytes(data[o..o + 4].try_into().unwrap()) as usize; o += 4;
        let mut names = Vec::new();
        for _ in 0..n {
            let nl = u32::from_le_bytes(data[o..o + 4].try_into().unwrap()) as usize; o += 4;
            let name = String::from_utf8_lossy(&data[o..o + nl]).to_string(); o += nl;
            let len = u64::from_le_bytes(data[o..o + 8].try_into().unwrap()) as usize; o += 8;
            names.push((name, len));
        }
        let mut map = HashMap::new();
        let mut off = o;
        for (name, len) in names { map.insert(name, (off, len)); off += len; }
        Sections { data, map }
    }
    pub fn bytes(&self, name: &str) -> &[u8] {
        let (o, l) = *self.map.get(name).unwrap_or_else(|| panic!("no section {name}"));
        &self.data[o..o + l]
    }
    pub fn f32(&self, name: &str) -> Vec<f32> {
        let b = self.bytes(name);
        let mut v = Vec::with_capacity(b.len() / 4);
        for c in b.chunks_exact(4) { v.push(f32::from_le_bytes(c.try_into().unwrap())); }
        v
    }
    pub fn f64(&self, name: &str) -> Vec<f64> {
        let b = self.bytes(name);
        let mut v = Vec::with_capacity(b.len() / 8);
        for c in b.chunks_exact(8) { v.push(f64::from_le_bytes(c.try_into().unwrap())); }
        v
    }
    pub fn u32(&self, name: &str) -> Vec<u32> {
        let b = self.bytes(name);
        let mut v = Vec::with_capacity(b.len() / 4);
        for c in b.chunks_exact(4) { v.push(u32::from_le_bytes(c.try_into().unwrap())); }
        v
    }
    pub fn i16(&self, name: &str) -> Vec<i16> {
        let b = self.bytes(name);
        let mut v = Vec::with_capacity(b.len() / 2);
        for c in b.chunks_exact(2) { v.push(i16::from_le_bytes(c.try_into().unwrap())); }
        v
    }
    pub fn u8(&self, name: &str) -> Vec<u8> { self.bytes(name).to_vec() }
}
