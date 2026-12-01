//! Audio : enregistrement WAV 16 kHz mono, import et conversion de fichiers, lecture par tranches.

use std::fs::{self, File, OpenOptions};
use std::io::{BufWriter, Read, Seek, SeekFrom, Write};
use std::path::Path;

use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::errors::Error as SymError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

pub const RATE: u32 = 16_000;
const HEADER: u64 = 44;

pub fn wav_header(data_len: u32) -> [u8; 44] {
    let mut h = [0u8; 44];
    h[0..4].copy_from_slice(b"RIFF");
    h[4..8].copy_from_slice(&(36 + data_len).to_le_bytes());
    h[8..12].copy_from_slice(b"WAVE");
    h[12..16].copy_from_slice(b"fmt ");
    h[16..20].copy_from_slice(&16u32.to_le_bytes());
    h[20..22].copy_from_slice(&1u16.to_le_bytes());
    h[22..24].copy_from_slice(&1u16.to_le_bytes());
    h[24..28].copy_from_slice(&RATE.to_le_bytes());
    h[28..32].copy_from_slice(&(RATE * 2).to_le_bytes());
    h[32..34].copy_from_slice(&2u16.to_le_bytes());
    h[34..36].copy_from_slice(&16u16.to_le_bytes());
    h[36..40].copy_from_slice(b"data");
    h[40..44].copy_from_slice(&data_len.to_le_bytes());
    h
}

/// Ouvre un fichier WAV pour ajout. Retourne le fichier positionné en fin et la durée existante.
pub fn open_for_append(path: &Path, append: bool) -> Result<(File, f64), String> {
    if append && path.exists() {
        let mut f = OpenOptions::new().read(true).write(true).open(path).map_err(|e| e.to_string())?;
        let len = f.metadata().map_err(|e| e.to_string())?.len();
        let data = len.saturating_sub(HEADER);
        f.seek(SeekFrom::End(0)).map_err(|e| e.to_string())?;
        Ok((f, data as f64 / (RATE as f64 * 2.0)))
    } else {
        let mut f = File::create(path).map_err(|e| e.to_string())?;
        f.write_all(&wav_header(0)).map_err(|e| e.to_string())?;
        Ok((f, 0.0))
    }
}

/// Met à jour l'en-tête après l'enregistrement. Retourne la durée totale en secondes.
pub fn finalize(path: &Path) -> Result<f64, String> {
    let mut f = OpenOptions::new().read(true).write(true).open(path).map_err(|e| e.to_string())?;
    let len = f.metadata().map_err(|e| e.to_string())?.len();
    let mut data = len.saturating_sub(HEADER);
    if data % 2 == 1 {
        data -= 1;
        f.set_len(HEADER + data).map_err(|e| e.to_string())?;
    }
    let data32 = u32::try_from(data).unwrap_or(u32::MAX - 36);
    f.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;
    f.write_all(&wav_header(data32)).map_err(|e| e.to_string())?;
    Ok(data as f64 / (RATE as f64 * 2.0))
}

pub fn duration(path: &Path) -> f64 {
    fs::metadata(path)
        .map(|m| m.len().saturating_sub(HEADER) as f64 / (RATE as f64 * 2.0))
        .unwrap_or(0.0)
}

/// Lit une tranche PCM 16 bits (octets bruts petit-boutistes).
pub fn chunk(path: &Path, start: f64, dur: f64) -> Result<Vec<u8>, String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    let total = f.metadata().map_err(|e| e.to_string())?.len().saturating_sub(HEADER);
    let s = ((start.max(0.0) * RATE as f64) as u64) * 2;
    if s >= total {
        return Ok(Vec::new());
    }
    let n = (((dur.max(0.0) * RATE as f64) as u64) * 2).min(total - s);
    f.seek(SeekFrom::Start(HEADER + s)).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; n as usize];
    f.read_exact(&mut buf).map_err(|e| e.to_string())?;
    Ok(buf)
}

/// Rééchantillonneur en flux : filtre passe-bas puis interpolation linéaire vers 16 kHz.
struct Resampler {
    step: f64,
    next: f64,
    pos: f64,
    prev: f32,
    lp1: f32,
    lp2: f32,
    alpha: f32,
    out: Vec<i16>,
}

impl Resampler {
    fn new(in_rate: u32) -> Self {
        let step = in_rate as f64 / RATE as f64;
        let cutoff = 7200.0_f64.min(in_rate as f64 * 0.45);
        let dt = 1.0 / in_rate as f64;
        let rc = 1.0 / (2.0 * std::f64::consts::PI * cutoff);
        let alpha = (dt / (rc + dt)) as f32;
        Resampler { step, next: 0.0, pos: -1.0, prev: 0.0, lp1: 0.0, lp2: 0.0, alpha, out: Vec::with_capacity(RATE as usize) }
    }

    fn push(&mut self, x: f32) {
        let x = if self.step > 1.05 {
            self.lp1 += self.alpha * (x - self.lp1);
            self.lp2 += self.alpha * (self.lp1 - self.lp2);
            self.lp2
        } else {
            x
        };
        self.pos += 1.0;
        while self.next <= self.pos {
            let frac = (self.next - (self.pos - 1.0)) as f32;
            let y = self.prev + (x - self.prev) * frac.clamp(0.0, 1.0);
            self.out.push((y.clamp(-1.0, 1.0) * 32767.0) as i16);
            self.next += self.step;
        }
        self.prev = x;
    }
}

/// Convertit un fichier audio (mp3, m4a, aac, wav, ogg vorbis, flac) en WAV 16 kHz mono.
pub fn convert(src: &Path, dst: &Path) -> Result<f64, String> {
    let file = File::open(src).map_err(|e| e.to_string())?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = src.extension().and_then(|e| e.to_str()) {
        hint.with_extension(&ext.to_lowercase());
    }
    let probed = symphonia::default::get_probe()
        .format(&hint, mss, &FormatOptions::default(), &MetadataOptions::default())
        .map_err(|_| "UNSUPPORTED".to_string())?;
    let mut format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != symphonia::core::codecs::CODEC_TYPE_NULL)
        .ok_or("UNSUPPORTED")?
        .clone();
    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|_| "UNSUPPORTED".to_string())?;
    let in_rate = track.codec_params.sample_rate.unwrap_or(44_100);
    let mut rs = Resampler::new(in_rate);

    let tmp = dst.with_extension("part");
    let mut w = BufWriter::new(File::create(&tmp).map_err(|e| e.to_string())?);
    w.write_all(&wav_header(0)).map_err(|e| e.to_string())?;
    let mut written: u64 = 0;
    let mut sbuf: Option<SampleBuffer<f32>> = None;
    let mut decoded_any = false;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymError::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(SymError::ResetRequired) => break,
            Err(_) => break,
        };
        if packet.track_id() != track.id {
            continue;
        }
        let decoded = match decoder.decode(&packet) {
            Ok(d) => d,
            Err(SymError::DecodeError(_)) => continue,
            Err(_) => break,
        };
        decoded_any = true;
        let spec = *decoded.spec();
        let ch = spec.channels.count().max(1);
        if sbuf.as_ref().map(|b| b.capacity() < decoded.capacity() * ch).unwrap_or(true) {
            sbuf = Some(SampleBuffer::<f32>::new(decoded.capacity() as u64, spec));
        }
        let b = sbuf.as_mut().unwrap();
        b.copy_interleaved_ref(decoded);
        for frame in b.samples().chunks(ch) {
            let m = frame.iter().sum::<f32>() / ch as f32;
            rs.push(m);
        }
        if rs.out.len() >= RATE as usize {
            for s in rs.out.drain(..) {
                w.write_all(&s.to_le_bytes()).map_err(|e| e.to_string())?;
                written += 2;
            }
        }
    }
    for s in rs.out.drain(..) {
        w.write_all(&s.to_le_bytes()).map_err(|e| e.to_string())?;
        written += 2;
    }
    w.flush().map_err(|e| e.to_string())?;
    drop(w);
    if !decoded_any || written == 0 {
        let _ = fs::remove_file(&tmp);
        return Err("UNSUPPORTED".into());
    }
    {
        let mut f = OpenOptions::new().write(true).open(&tmp).map_err(|e| e.to_string())?;
        f.write_all(&wav_header(u32::try_from(written).unwrap_or(u32::MAX - 36))).map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, dst).map_err(|e| e.to_string())?;
    Ok(written as f64 / (RATE as f64 * 2.0))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn record_append_and_chunk() {
        let dir = std::env::temp_dir().join(format!("greffier-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("a.wav");
        let (mut f, d0) = open_for_append(&p, false).unwrap();
        assert_eq!(d0, 0.0);
        let one_sec: Vec<u8> = (0..RATE).flat_map(|i| ((i as i16) % 1000).to_le_bytes()).collect();
        f.write_all(&one_sec).unwrap();
        drop(f);
        assert!((finalize(&p).unwrap() - 1.0).abs() < 1e-9);
        let (mut f, d1) = open_for_append(&p, true).unwrap();
        assert!((d1 - 1.0).abs() < 1e-9);
        f.write_all(&one_sec).unwrap();
        drop(f);
        assert!((finalize(&p).unwrap() - 2.0).abs() < 1e-9);
        let c = chunk(&p, 1.5, 10.0).unwrap();
        assert_eq!(c.len(), (RATE as usize / 2) * 2);
        // le fichier produit se relit par symphonia et se reconvertit
        let q = dir.join("b.wav");
        let d = convert(&p, &q).unwrap();
        assert!((d - 2.0).abs() < 0.01, "durée {d}");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn resample_44k() {
        let mut r = Resampler::new(44_100);
        for i in 0..44_100 {
            r.push(((i as f32) * 0.01).sin() * 0.5);
        }
        let n = r.out.len() as i64;
        assert!((n - 16_000).abs() <= 2, "{n}");
    }
}

#[cfg(test)]
mod essais_fichiers {
    /// Conversion de fichiers réels : GREFFIER_AUDIO="a.m4a b.m4a" cargo test --release -- --ignored
    #[test]
    #[ignore]
    fn convertir_fichiers() {
        let liste = std::env::var("GREFFIER_AUDIO").unwrap_or_default();
        for f in liste.split_whitespace() {
            let src = std::path::Path::new(f);
            let dst = src.with_extension("converti.wav");
            let t = std::time::Instant::now();
            let r = super::convert(src, &dst);
            let taille = std::fs::metadata(&dst).map(|m| m.len()).unwrap_or(0);
            println!("{f} -> {:?} en {:.1} s, {} Mo", r, t.elapsed().as_secs_f64(), taille / 1_048_576);
        }
    }
}
