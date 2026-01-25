//! Test utilities for GPU Hive backend tests
//!
//! This module provides mocking utilities and helpers for testing:
//! - Mock GPU detection and capabilities
//! - Mock file system operations
//! - Mock network client responses
//! - Test fixtures for common data structures

use std::path::PathBuf;
use tempfile::TempDir;

use crate::models::{GpuCapabilities, GpuInfo, GpuStats, GpuVendor, Resolution};

/// Create a mock GPU with specified VRAM
pub fn create_mock_gpu(id: &str, name: &str, vram_mb: u32) -> GpuInfo {
    create_mock_gpu_with_vendor(id, name, vram_mb, GpuVendor::Nvidia)
}

/// Create a mock GPU with specified VRAM and vendor
pub fn create_mock_gpu_with_vendor(
    id: &str,
    name: &str,
    vram_mb: u32,
    vendor: GpuVendor,
) -> GpuInfo {
    let is_compatible = vram_mb >= 4096;
    let mut compatibility_issues = Vec::new();
    if vram_mb < 4096 {
        compatibility_issues.push("Minimum 4GB VRAM required".to_string());
    }

    GpuInfo {
        id: id.to_string(),
        name: name.to_string(),
        vendor,
        vram_mb,
        driver_version: "Test Driver 1.0".to_string(),
        cuda_cores: if vendor == GpuVendor::Nvidia {
            Some(5888)
        } else {
            None
        },
        compute_units: if vendor == GpuVendor::Amd {
            Some(60)
        } else {
            None
        },
        is_compatible,
        compatibility_issues,
    }
}

/// Create mock GPU stats
pub fn create_mock_gpu_stats(
    temperature: u32,
    utilization: u32,
    memory_used_mb: u32,
    memory_total_mb: u32,
) -> GpuStats {
    GpuStats {
        temperature,
        utilization_gpu: utilization,
        utilization_memory: (memory_used_mb * 100 / memory_total_mb.max(1)),
        memory_used_mb,
        memory_total_mb,
        power_draw_watts: 120,
        power_limit_watts: 220,
        fan_speed: 55,
        clock_core_mhz: 1800,
        clock_memory_mhz: 7000,
    }
}

/// Test fixture for GPU capability assessment
pub struct GpuCapabilityTestCase {
    pub name: &'static str,
    pub vram_mb: u32,
    pub expected_supports_sdxl: bool,
    pub expected_max_resolution: Resolution,
    pub expected_batch_size: u32,
}

/// Get standard test cases for GPU capability assessment
pub fn get_gpu_capability_test_cases() -> Vec<GpuCapabilityTestCase> {
    vec![
        GpuCapabilityTestCase {
            name: "high_end_12gb",
            vram_mb: 12288,
            expected_supports_sdxl: true,
            expected_max_resolution: Resolution::new(1024, 1024),
            expected_batch_size: 4,
        },
        GpuCapabilityTestCase {
            name: "mid_range_8gb",
            vram_mb: 8192,
            expected_supports_sdxl: true,
            expected_max_resolution: Resolution::new(1024, 1024),
            expected_batch_size: 1,
        },
        GpuCapabilityTestCase {
            name: "budget_6gb",
            vram_mb: 6144,
            expected_supports_sdxl: false,
            expected_max_resolution: Resolution::new(768, 768),
            expected_batch_size: 1,
        },
        GpuCapabilityTestCase {
            name: "low_end_4gb",
            vram_mb: 4096,
            expected_supports_sdxl: false,
            expected_max_resolution: Resolution::new(512, 512),
            expected_batch_size: 1,
        },
    ]
}

/// Calculate expected capabilities based on GPU VRAM
/// This mirrors the logic in commands/gpu.rs but is independent for testing
pub fn calculate_expected_capabilities(gpu: &GpuInfo) -> GpuCapabilities {
    let vram = gpu.vram_mb;

    let (min_res, max_res, supports_sdxl) = if vram >= 12000 {
        (Resolution::new(512, 512), Resolution::new(1024, 1024), true)
    } else if vram >= 8000 {
        (Resolution::new(512, 512), Resolution::new(1024, 1024), true)
    } else if vram >= 6000 {
        (Resolution::new(512, 512), Resolution::new(768, 768), false)
    } else {
        (Resolution::new(512, 512), Resolution::new(512, 512), false)
    };

    let images_per_hour = estimate_images_per_hour(gpu);
    let monthly_earnings = (images_per_hour * 24 * 30) / 100;

    GpuCapabilities {
        gpu_id: gpu.id.clone(),
        min_resolution: min_res,
        max_resolution: max_res,
        supports_sdxl,
        recommended_batch_size: if vram >= 12000 { 4 } else { 1 },
        estimated_images_per_hour: images_per_hour,
        estimated_monthly_earnings_cents: monthly_earnings,
    }
}

/// Estimate images per hour based on GPU specs (mirrors gpu.rs logic)
fn estimate_images_per_hour(gpu: &GpuInfo) -> u32 {
    let base_rate = match gpu.vendor {
        GpuVendor::Nvidia => 120,
        GpuVendor::Amd => 80,
        _ => 60,
    };

    let vram_factor = (gpu.vram_mb as f32 / 8192.0).min(2.0);
    (base_rate as f32 * vram_factor) as u32
}

/// Test environment with temporary directories
pub struct TestEnvironment {
    pub temp_dir: TempDir,
    pub models_dir: PathBuf,
    pub outputs_dir: PathBuf,
    pub bin_dir: PathBuf,
    pub config_dir: PathBuf,
}

impl TestEnvironment {
    /// Create a new test environment with temporary directories
    pub fn new() -> std::io::Result<Self> {
        let temp_dir = TempDir::new()?;
        let base_path = temp_dir.path();

        let models_dir = base_path.join("models");
        let outputs_dir = base_path.join("outputs");
        let bin_dir = base_path.join("bin");
        let config_dir = base_path.join("config");

        std::fs::create_dir_all(&models_dir)?;
        std::fs::create_dir_all(&outputs_dir)?;
        std::fs::create_dir_all(&bin_dir)?;
        std::fs::create_dir_all(&config_dir)?;

        Ok(Self {
            temp_dir,
            models_dir,
            outputs_dir,
            bin_dir,
            config_dir,
        })
    }

    /// Create a mock model file
    pub fn create_mock_model(&self, filename: &str, size_bytes: usize) -> std::io::Result<PathBuf> {
        let model_path = self.models_dir.join(filename);
        // Create file with specified size (filled with zeros for testing)
        let content = vec![0u8; size_bytes];
        std::fs::write(&model_path, &content)?;
        Ok(model_path)
    }

    /// Create an empty model file (for corruption testing)
    pub fn create_empty_model(&self, filename: &str) -> std::io::Result<PathBuf> {
        let model_path = self.models_dir.join(filename);
        std::fs::write(&model_path, "")?;
        Ok(model_path)
    }
}

impl Default for TestEnvironment {
    fn default() -> Self {
        Self::new().expect("Failed to create test environment")
    }
}

/// Earnings calculation test utilities
pub mod earnings {
    /// Calculate available credits from total and pending
    pub fn calculate_available(total: u64, pending: u64) -> u64 {
        total.saturating_sub(pending)
    }

    /// Verify earnings summary values are consistent
    pub fn verify_earnings_consistency(
        total_credits: u64,
        pending_credits: u64,
        available_credits: u64,
    ) -> bool {
        available_credits == total_credits.saturating_sub(pending_credits)
    }

    /// Test fixture for earnings calculations
    pub struct EarningsTestCase {
        pub name: &'static str,
        pub total_earned: u64,
        pub pending_payout: u64,
        pub expected_available: u64,
    }

    /// Get standard test cases for earnings calculations
    pub fn get_earnings_test_cases() -> Vec<EarningsTestCase> {
        vec![
            EarningsTestCase {
                name: "normal_case",
                total_earned: 10000,
                pending_payout: 2500,
                expected_available: 7500,
            },
            EarningsTestCase {
                name: "zero_pending",
                total_earned: 5000,
                pending_payout: 0,
                expected_available: 5000,
            },
            EarningsTestCase {
                name: "all_pending",
                total_earned: 3000,
                pending_payout: 3000,
                expected_available: 0,
            },
            EarningsTestCase {
                name: "zero_earnings",
                total_earned: 0,
                pending_payout: 0,
                expected_available: 0,
            },
            EarningsTestCase {
                name: "overflow_protection",
                total_earned: 100,
                pending_payout: 200, // More pending than total (edge case)
                expected_available: 0, // saturating_sub should handle this
            },
        ]
    }
}

/// Model compatibility test utilities
pub mod model_compat {
    use crate::models::{GpuVendor, ModelType};

    /// Check if a GPU has enough VRAM for a model type
    pub fn is_vram_sufficient(vram_mb: u32, model_type: ModelType) -> bool {
        let required_vram = get_min_vram_for_model(model_type);
        vram_mb >= required_vram
    }

    /// Get minimum VRAM required for a model type
    pub fn get_min_vram_for_model(model_type: ModelType) -> u32 {
        match model_type {
            ModelType::Sd15 => 4096,  // 4GB for SD 1.5
            ModelType::Sdxl => 8192,  // 8GB for SDXL
            ModelType::Flux => 12288, // 12GB for Flux
        }
    }

    /// Check if GPU vendor is compatible with inference engine
    pub fn is_vendor_compatible(vendor: GpuVendor) -> bool {
        matches!(vendor, GpuVendor::Nvidia | GpuVendor::Amd)
    }

    /// Model compatibility test case
    pub struct ModelCompatTestCase {
        pub name: &'static str,
        pub vram_mb: u32,
        pub model_type: ModelType,
        pub expected_compatible: bool,
    }

    /// Get standard test cases for model compatibility
    pub fn get_model_compat_test_cases() -> Vec<ModelCompatTestCase> {
        vec![
            ModelCompatTestCase {
                name: "sd15_on_4gb",
                vram_mb: 4096,
                model_type: ModelType::Sd15,
                expected_compatible: true,
            },
            ModelCompatTestCase {
                name: "sd15_on_2gb",
                vram_mb: 2048,
                model_type: ModelType::Sd15,
                expected_compatible: false,
            },
            ModelCompatTestCase {
                name: "sdxl_on_8gb",
                vram_mb: 8192,
                model_type: ModelType::Sdxl,
                expected_compatible: true,
            },
            ModelCompatTestCase {
                name: "sdxl_on_6gb",
                vram_mb: 6144,
                model_type: ModelType::Sdxl,
                expected_compatible: false,
            },
            ModelCompatTestCase {
                name: "flux_on_12gb",
                vram_mb: 12288,
                model_type: ModelType::Flux,
                expected_compatible: true,
            },
            ModelCompatTestCase {
                name: "flux_on_8gb",
                vram_mb: 8192,
                model_type: ModelType::Flux,
                expected_compatible: false,
            },
        ]
    }
}

/// Error handling test utilities
pub mod error_helpers {
    use crate::errors::{AppError, ErrorCode};

    /// Create a test error with given code
    pub fn create_test_error(code: ErrorCode, message: &str) -> AppError {
        AppError::new(code, message, "test_operation")
    }

    /// Verify error has expected code
    pub fn verify_error_code(error: &AppError, expected_code: ErrorCode) -> bool {
        error.code == expected_code
    }

    /// Verify error serialization includes all required fields
    pub fn verify_error_serialization(error: &AppError) -> bool {
        let json = serde_json::to_string(error);
        match json {
            Ok(s) => {
                s.contains("code")
                    && s.contains("message")
                    && s.contains("context")
                    && s.contains("recoverySuggestions")
            }
            Err(_) => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_create_mock_gpu() {
        let gpu = create_mock_gpu("test-gpu-1", "Test GPU", 8192);
        assert_eq!(gpu.id, "test-gpu-1");
        assert_eq!(gpu.vram_mb, 8192);
        assert!(gpu.is_compatible);
        assert!(gpu.compatibility_issues.is_empty());
    }

    #[test]
    fn test_create_mock_gpu_incompatible() {
        let gpu = create_mock_gpu("test-gpu-2", "Low VRAM GPU", 2048);
        assert!(!gpu.is_compatible);
        assert!(!gpu.compatibility_issues.is_empty());
    }

    #[test]
    fn test_mock_gpu_with_vendor() {
        let nvidia_gpu = create_mock_gpu_with_vendor("nvidia-1", "RTX 3080", 10240, GpuVendor::Nvidia);
        assert_eq!(nvidia_gpu.vendor, GpuVendor::Nvidia);
        assert!(nvidia_gpu.cuda_cores.is_some());
        assert!(nvidia_gpu.compute_units.is_none());

        let amd_gpu = create_mock_gpu_with_vendor("amd-1", "RX 6800", 16384, GpuVendor::Amd);
        assert_eq!(amd_gpu.vendor, GpuVendor::Amd);
        assert!(amd_gpu.cuda_cores.is_none());
        assert!(amd_gpu.compute_units.is_some());
    }

    #[test]
    fn test_calculate_expected_capabilities() {
        let gpu = create_mock_gpu("test-12gb", "12GB GPU", 12288);
        let caps = calculate_expected_capabilities(&gpu);
        assert!(caps.supports_sdxl);
        assert_eq!(caps.recommended_batch_size, 4);
        assert_eq!(caps.max_resolution, Resolution::new(1024, 1024));
    }

    #[test]
    fn test_earnings_calculation() {
        for case in earnings::get_earnings_test_cases() {
            let available = earnings::calculate_available(case.total_earned, case.pending_payout);
            assert_eq!(
                available, case.expected_available,
                "Failed for case: {}",
                case.name
            );
        }
    }

    #[test]
    fn test_model_compatibility() {
        for case in model_compat::get_model_compat_test_cases() {
            let compatible = model_compat::is_vram_sufficient(case.vram_mb, case.model_type);
            assert_eq!(
                compatible, case.expected_compatible,
                "Failed for case: {}",
                case.name
            );
        }
    }

    #[test]
    fn test_vendor_compatibility() {
        assert!(model_compat::is_vendor_compatible(GpuVendor::Nvidia));
        assert!(model_compat::is_vendor_compatible(GpuVendor::Amd));
        assert!(!model_compat::is_vendor_compatible(GpuVendor::Intel));
        assert!(!model_compat::is_vendor_compatible(GpuVendor::Unknown));
    }

    #[test]
    fn test_test_environment_creation() {
        let env = TestEnvironment::new().expect("Should create test environment");
        assert!(env.models_dir.exists());
        assert!(env.outputs_dir.exists());
        assert!(env.bin_dir.exists());
        assert!(env.config_dir.exists());
    }

    #[test]
    fn test_mock_model_creation() {
        let env = TestEnvironment::new().expect("Should create test environment");
        let model_path = env
            .create_mock_model("test_model.safetensors", 1024)
            .expect("Should create mock model");
        assert!(model_path.exists());
        assert_eq!(std::fs::metadata(&model_path).unwrap().len(), 1024);
    }
}
