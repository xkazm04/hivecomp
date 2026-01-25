use image::{ImageBuffer, Rgb};
use std::io::Cursor;
use std::path::PathBuf;

/// Seed-based pseudo-random number generator (deterministic per job)
struct Rng {
    state: u64,
}

impl Rng {
    fn from_seed(seed: u64) -> Self {
        Self { state: seed.wrapping_add(0x9E3779B97F4A7C15) }
    }

    fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        z ^ (z >> 31)
    }

    fn next_f32(&mut self) -> f32 {
        (self.next_u64() & 0xFFFFFF) as f32 / 16777216.0
    }
}

/// Generate a 2D noise value using value noise with smooth interpolation
fn value_noise(x: f32, y: f32, seed: u64) -> f32 {
    let ix = x.floor() as i32;
    let iy = y.floor() as i32;
    let fx = x - x.floor();
    let fy = y - y.floor();

    // Smooth interpolation (quintic curve)
    let sx = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
    let sy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);

    // Corner values from hash
    let hash = |px: i32, py: i32| -> f32 {
        let h = (px as u64).wrapping_mul(374761393)
            .wrapping_add((py as u64).wrapping_mul(668265263))
            .wrapping_add(seed.wrapping_mul(1274126177));
        let h = h ^ (h >> 13);
        let h = h.wrapping_mul(1274126177);
        (h & 0xFFFF) as f32 / 65536.0
    };

    let v00 = hash(ix, iy);
    let v10 = hash(ix + 1, iy);
    let v01 = hash(ix, iy + 1);
    let v11 = hash(ix + 1, iy + 1);

    let a = v00 + sx * (v10 - v00);
    let b = v01 + sx * (v11 - v01);
    a + sy * (b - a)
}

/// Fractal Brownian Motion - layered noise for organic patterns
fn fbm(x: f32, y: f32, octaves: u32, seed: u64) -> f32 {
    let mut value = 0.0f32;
    let mut amplitude = 0.5f32;
    let mut frequency = 1.0f32;
    let mut max_value = 0.0f32;

    for i in 0..octaves {
        value += amplitude * value_noise(x * frequency, y * frequency, seed.wrapping_add(i as u64 * 7919));
        max_value += amplitude;
        amplitude *= 0.5;
        frequency *= 2.0;
    }

    value / max_value
}

/// Color palette for artistic images
struct Palette {
    colors: [(f32, f32, f32); 5],
}

impl Palette {
    /// Interpolate through the palette based on t (0.0 - 1.0)
    fn sample(&self, t: f32) -> (f32, f32, f32) {
        let t = t.clamp(0.0, 0.999);
        let scaled = t * 4.0;
        let idx = scaled as usize;
        let frac = scaled - idx as f32;

        let c0 = self.colors[idx];
        let c1 = self.colors[(idx + 1).min(4)];

        // Smooth interpolation
        let f = frac * frac * (3.0 - 2.0 * frac);
        (
            c0.0 + f * (c1.0 - c0.0),
            c0.1 + f * (c1.1 - c0.1),
            c0.2 + f * (c1.2 - c0.2),
        )
    }
}

/// Get a color palette based on model type and seed
fn get_palette(model: &str, rng: &mut Rng) -> Palette {
    let variation = rng.next_f32() * 0.15;

    match model {
        m if m.contains("flux-schnell") => Palette {
            // Ethereal aurora: deep purples, electric blues, bright cyans
            colors: [
                (0.08 + variation, 0.02, 0.18),
                (0.25, 0.05 + variation, 0.55),
                (0.15, 0.35 + variation, 0.75),
                (0.05, 0.65, 0.85 + variation * 0.5),
                (0.75 + variation, 0.90, 0.95),
            ],
        },
        m if m.contains("flux-dev") => Palette {
            // Sunset nebula: warm oranges through cool violets
            colors: [
                (0.12, 0.02 + variation, 0.08),
                (0.65 + variation, 0.12, 0.30),
                (0.90, 0.45 + variation, 0.15),
                (0.95, 0.75, 0.35 + variation),
                (0.98, 0.92 + variation * 0.3, 0.85),
            ],
        },
        m if m.contains("sdxl") => Palette {
            // Ocean depths: teals, deep blues, emerald greens
            colors: [
                (0.02, 0.05 + variation, 0.12),
                (0.05, 0.20 + variation, 0.35),
                (0.08 + variation, 0.45, 0.50),
                (0.20, 0.70 + variation, 0.60),
                (0.65 + variation, 0.92, 0.80),
            ],
        },
        m if m.contains("sd-1") => Palette {
            // Golden forest: earth tones, amber, deep greens
            colors: [
                (0.08 + variation, 0.05, 0.02),
                (0.35, 0.18 + variation, 0.05),
                (0.70 + variation, 0.45, 0.10),
                (0.85, 0.72 + variation, 0.25),
                (0.45 + variation, 0.80, 0.35),
            ],
        },
        _ => Palette {
            // Default cosmic: varied spectrum
            colors: [
                (0.05 + variation, 0.02, 0.15),
                (0.30, 0.10 + variation, 0.50),
                (0.60 + variation, 0.30, 0.45),
                (0.85, 0.55 + variation, 0.30),
                (0.95, 0.85 + variation * 0.5, 0.70),
            ],
        },
    }
}

/// Generate a high-quality procedural test PNG image.
///
/// Creates visually rich abstract art using layered fractal noise,
/// warped coordinates, and model-specific color palettes.
/// Each job produces a unique, deterministic image.
pub fn generate_test_image(
    width: u32,
    height: u32,
    model: &str,
    steps: u32,
    job_id: &str,
) -> Vec<u8> {
    // Derive seed from job_id
    let seed: u64 = job_id.bytes().enumerate().fold(0u64, |acc, (i, b)| {
        acc.wrapping_mul(31).wrapping_add(b as u64).wrapping_add(i as u64 * 257)
    });
    let mut rng = Rng::from_seed(seed);

    // Get model-specific palette
    let palette = get_palette(model, &mut rng);

    // Random parameters for this specific generation
    let warp_strength = 1.5 + rng.next_f32() * 2.5;
    let base_scale = 2.0 + rng.next_f32() * 3.0;
    let detail_scale = base_scale * (2.0 + rng.next_f32() * 2.0);
    let rotation = rng.next_f32() * std::f32::consts::TAU;
    let offset_x = rng.next_f32() * 100.0;
    let offset_y = rng.next_f32() * 100.0;

    // More octaves = more detail (influenced by steps count)
    let octaves = 3 + (steps.min(30) / 8);

    // Secondary pattern seeds
    let seed2 = rng.next_u64();
    let seed3 = rng.next_u64();

    let cos_rot = rotation.cos();
    let sin_rot = rotation.sin();

    let img = ImageBuffer::from_fn(width, height, |x, y| {
        let fx = x as f32 / width as f32;
        let fy = y as f32 / height as f32;

        // Apply rotation to coordinates
        let cx = fx - 0.5;
        let cy = fy - 0.5;
        let rx = cx * cos_rot - cy * sin_rot + 0.5;
        let ry = cx * sin_rot + cy * cos_rot + 0.5;

        // Domain warping: use noise to distort the coordinate space
        let warp_x = fbm(
            rx * base_scale + offset_x,
            ry * base_scale + offset_y,
            octaves.min(6),
            seed,
        );
        let warp_y = fbm(
            rx * base_scale + offset_x + 5.2,
            ry * base_scale + offset_y + 1.3,
            octaves.min(6),
            seed2,
        );

        let warped_x = rx + warp_x * warp_strength * 0.3;
        let warped_y = ry + warp_y * warp_strength * 0.3;

        // Second level of warping for more organic shapes
        let warp2_x = fbm(
            warped_x * detail_scale + 1.7,
            warped_y * detail_scale + 9.2,
            octaves.min(5),
            seed3,
        );
        let warp2_y = fbm(
            warped_x * detail_scale + 8.3,
            warped_y * detail_scale + 2.8,
            octaves.min(5),
            seed,
        );

        let final_x = warped_x + warp2_x * warp_strength * 0.15;
        let final_y = warped_y + warp2_y * warp_strength * 0.15;

        // Main pattern value
        let main_noise = fbm(
            final_x * base_scale * 1.5,
            final_y * base_scale * 1.5,
            octaves,
            seed2,
        );

        // Detail overlay
        let detail = fbm(
            final_x * detail_scale * 2.0 + 3.1,
            final_y * detail_scale * 2.0 + 7.4,
            octaves.min(4),
            seed3,
        );

        // Combine patterns with smooth blending
        let t = (main_noise * 0.7 + detail * 0.3).clamp(0.0, 1.0);

        // Add subtle vignette
        let dist_from_center = ((fx - 0.5).powi(2) + (fy - 0.5).powi(2)).sqrt() * 1.4;
        let vignette = 1.0 - (dist_from_center * 0.5).clamp(0.0, 0.4);

        // Sample palette and apply vignette
        let (r, g, b) = palette.sample(t);
        let r = (r * vignette * 255.0).clamp(0.0, 255.0) as u8;
        let g = (g * vignette * 255.0).clamp(0.0, 255.0) as u8;
        let b = (b * vignette * 255.0).clamp(0.0, 255.0) as u8;

        Rgb([r, g, b])
    });

    // Encode as PNG
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png)
        .expect("PNG encoding should not fail");
    buf.into_inner()
}

/// Get the output directory for generated images.
pub fn get_output_dir() -> PathBuf {
    if let Some(proj_dirs) = directories::ProjectDirs::from("com", "gpuhive", "hive") {
        let dir = proj_dirs.data_local_dir().join("generated");
        std::fs::create_dir_all(&dir).ok();
        dir
    } else {
        let dir = PathBuf::from("./generated");
        std::fs::create_dir_all(&dir).ok();
        dir
    }
}

/// Generate a test image and save it to disk.
/// Returns (png_bytes, file_path).
pub fn generate_and_save(
    width: u32,
    height: u32,
    model: &str,
    steps: u32,
    job_id: &str,
) -> (Vec<u8>, PathBuf) {
    let png_bytes = generate_test_image(width, height, model, steps, job_id);

    let output_dir = get_output_dir();
    let filename = format!("{}_{}.png", &job_id[..8.min(job_id.len())], model);
    let file_path = output_dir.join(&filename);

    std::fs::write(&file_path, &png_bytes).ok();

    (png_bytes, file_path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_test_image() {
        let bytes = generate_test_image(256, 256, "sdxl-turbo", 4, "test-job-1234");
        // Check PNG signature
        assert_eq!(&bytes[..4], &[0x89, 0x50, 0x4E, 0x47]);
        assert!(bytes.len() > 1000); // Should be a reasonable size for 256x256
    }

    #[test]
    fn test_different_jobs_different_output() {
        let bytes1 = generate_test_image(64, 64, "sdxl-turbo", 4, "job-aaaa-1111");
        let bytes2 = generate_test_image(64, 64, "sdxl-turbo", 4, "job-bbbb-2222");
        assert_ne!(bytes1, bytes2);
    }

    #[test]
    fn test_different_models_different_palette() {
        let bytes_flux = generate_test_image(64, 64, "flux-schnell", 4, "same-job-id");
        let bytes_sdxl = generate_test_image(64, 64, "sdxl-turbo", 4, "same-job-id");
        assert_ne!(bytes_flux, bytes_sdxl);
    }

    #[test]
    fn test_deterministic_output() {
        let bytes1 = generate_test_image(128, 128, "flux-dev", 20, "deterministic-test");
        let bytes2 = generate_test_image(128, 128, "flux-dev", 20, "deterministic-test");
        assert_eq!(bytes1, bytes2);
    }
}
