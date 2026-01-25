use serde::{Deserialize, Serialize};
use specta::Type;

/// Model type/architecture
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "kebab-case")]
pub enum ModelType {
    /// Stable Diffusion 1.5
    Sd15,
    /// Stable Diffusion XL
    Sdxl,
    /// Flux models
    Flux,
}

impl std::fmt::Display for ModelType {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ModelType::Sd15 => write!(f, "SD 1.5"),
            ModelType::Sdxl => write!(f, "SDXL"),
            ModelType::Flux => write!(f, "Flux"),
        }
    }
}

/// Model availability status
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum ModelStatus {
    /// Available for download
    Available,
    /// Currently downloading
    Downloading,
    /// Downloaded and ready
    Installed,
    /// Download paused
    Paused,
    /// Download or install failed
    Failed,
}

/// Available model for download
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AvailableModel {
    /// Unique model ID
    pub id: String,
    /// Display name
    pub name: String,
    /// Model type/architecture
    pub model_type: ModelType,
    /// Model version
    pub version: String,
    /// Description
    pub description: String,
    /// File size in bytes
    pub size_bytes: u64,
    /// Minimum VRAM required in MB
    pub min_vram_mb: u32,
    /// Recommended VRAM in MB
    pub recommended_vram_mb: u32,
    /// Download URL
    pub download_url: String,
    /// SHA256 checksum
    pub checksum: String,
    /// Whether this model is compatible with user's GPU
    pub is_compatible: bool,
}

/// Installed model
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct InstalledModel {
    /// Unique model ID
    pub id: String,
    /// Display name
    pub name: String,
    /// Model type/architecture
    pub model_type: ModelType,
    /// Model version
    pub version: String,
    /// File size in bytes
    pub size_bytes: u64,
    /// Local file path
    pub path: String,
    /// Whether this model is enabled for use
    pub is_enabled: bool,
    /// Installation timestamp (Unix ms)
    pub installed_at: i64,
    /// Last used timestamp (Unix ms)
    pub last_used_at: Option<i64>,
}

/// Model download progress
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ModelDownloadProgress {
    /// Model ID being downloaded
    pub model_id: String,
    /// Bytes downloaded so far
    pub downloaded_bytes: u64,
    /// Total size in bytes
    pub total_bytes: u64,
    /// Download speed in bytes per second
    pub speed_bps: u64,
    /// Estimated time remaining in seconds
    pub eta_seconds: u32,
    /// Current status
    pub status: ModelStatus,
}

impl ModelDownloadProgress {
    /// Get progress as percentage (0-100)
    pub fn percent(&self) -> u32 {
        if self.total_bytes == 0 {
            return 0;
        }
        ((self.downloaded_bytes as f64 / self.total_bytes as f64) * 100.0) as u32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // ModelType Tests

    #[test]
    fn test_model_type_display() {
        assert_eq!(format!("{}", ModelType::Sd15), "SD 1.5");
        assert_eq!(format!("{}", ModelType::Sdxl), "SDXL");
        assert_eq!(format!("{}", ModelType::Flux), "Flux");
    }

    #[test]
    fn test_model_type_serialization() {
        // Uses kebab-case serialization
        assert_eq!(serde_json::to_string(&ModelType::Sd15).unwrap(), "\"sd15\"");
        assert_eq!(serde_json::to_string(&ModelType::Sdxl).unwrap(), "\"sdxl\"");
        assert_eq!(serde_json::to_string(&ModelType::Flux).unwrap(), "\"flux\"");
    }

    #[test]
    fn test_model_type_deserialization() {
        assert_eq!(
            serde_json::from_str::<ModelType>("\"sd15\"").unwrap(),
            ModelType::Sd15
        );
        assert_eq!(
            serde_json::from_str::<ModelType>("\"sdxl\"").unwrap(),
            ModelType::Sdxl
        );
        assert_eq!(
            serde_json::from_str::<ModelType>("\"flux\"").unwrap(),
            ModelType::Flux
        );
    }

    // ModelStatus Tests

    #[test]
    fn test_model_status_serialization() {
        assert_eq!(serde_json::to_string(&ModelStatus::Available).unwrap(), "\"available\"");
        assert_eq!(serde_json::to_string(&ModelStatus::Downloading).unwrap(), "\"downloading\"");
        assert_eq!(serde_json::to_string(&ModelStatus::Installed).unwrap(), "\"installed\"");
        assert_eq!(serde_json::to_string(&ModelStatus::Paused).unwrap(), "\"paused\"");
        assert_eq!(serde_json::to_string(&ModelStatus::Failed).unwrap(), "\"failed\"");
    }

    // ModelDownloadProgress Tests

    #[test]
    fn test_download_progress_percent_zero_total() {
        let progress = ModelDownloadProgress {
            model_id: "test".to_string(),
            downloaded_bytes: 100,
            total_bytes: 0, // Edge case: unknown total
            speed_bps: 1000,
            eta_seconds: 0,
            status: ModelStatus::Downloading,
        };

        assert_eq!(progress.percent(), 0);
    }

    #[test]
    fn test_download_progress_percent_half() {
        let progress = ModelDownloadProgress {
            model_id: "test".to_string(),
            downloaded_bytes: 500,
            total_bytes: 1000,
            speed_bps: 1000,
            eta_seconds: 0,
            status: ModelStatus::Downloading,
        };

        assert_eq!(progress.percent(), 50);
    }

    #[test]
    fn test_download_progress_percent_complete() {
        let progress = ModelDownloadProgress {
            model_id: "test".to_string(),
            downloaded_bytes: 1000,
            total_bytes: 1000,
            speed_bps: 0,
            eta_seconds: 0,
            status: ModelStatus::Installed,
        };

        assert_eq!(progress.percent(), 100);
    }

    #[test]
    fn test_download_progress_percent_overflow_safe() {
        let progress = ModelDownloadProgress {
            model_id: "test".to_string(),
            downloaded_bytes: 1100, // More than total (shouldn't happen but be safe)
            total_bytes: 1000,
            speed_bps: 0,
            eta_seconds: 0,
            status: ModelStatus::Downloading,
        };

        // Result might be > 100 but shouldn't panic
        let percent = progress.percent();
        assert!(percent >= 100);
    }

    #[test]
    fn test_download_progress_percent_large_file() {
        let progress = ModelDownloadProgress {
            model_id: "test".to_string(),
            downloaded_bytes: 2_500_000_000, // 2.5GB
            total_bytes: 5_000_000_000,      // 5GB
            speed_bps: 50_000_000,           // 50 MB/s
            eta_seconds: 50,
            status: ModelStatus::Downloading,
        };

        assert_eq!(progress.percent(), 50);
    }

    // AvailableModel Tests

    #[test]
    fn test_available_model_creation() {
        let model = AvailableModel {
            id: "sdxl-base".to_string(),
            name: "SDXL Base".to_string(),
            model_type: ModelType::Sdxl,
            version: "1.0".to_string(),
            description: "Stable Diffusion XL base model".to_string(),
            size_bytes: 6_442_450_944, // ~6GB
            min_vram_mb: 8192,
            recommended_vram_mb: 12288,
            download_url: "https://example.com/sdxl.safetensors".to_string(),
            checksum: "abc123".to_string(),
            is_compatible: true,
        };

        assert_eq!(model.id, "sdxl-base");
        assert_eq!(model.model_type, ModelType::Sdxl);
        assert_eq!(model.min_vram_mb, 8192);
        assert!(model.is_compatible);
    }

    #[test]
    fn test_available_model_serialization() {
        let model = AvailableModel {
            id: "test-model".to_string(),
            name: "Test Model".to_string(),
            model_type: ModelType::Sd15,
            version: "1.0".to_string(),
            description: "A test model".to_string(),
            size_bytes: 1000,
            min_vram_mb: 4096,
            recommended_vram_mb: 8192,
            download_url: "https://example.com".to_string(),
            checksum: "checksum".to_string(),
            is_compatible: true,
        };

        let json = serde_json::to_string(&model).unwrap();
        assert!(json.contains("\"test-model\""));
        assert!(json.contains("\"sd15\"")); // kebab-case serialization
    }

    // InstalledModel Tests

    #[test]
    fn test_installed_model_creation() {
        let model = InstalledModel {
            id: "sdxl-installed".to_string(),
            name: "SDXL Installed".to_string(),
            model_type: ModelType::Sdxl,
            version: "1.0".to_string(),
            size_bytes: 6_442_450_944,
            path: "/models/sdxl.safetensors".to_string(),
            is_enabled: true,
            installed_at: 1704067200000, // Unix timestamp
            last_used_at: Some(1704153600000),
        };

        assert_eq!(model.id, "sdxl-installed");
        assert!(model.is_enabled);
        assert!(model.last_used_at.is_some());
    }

    #[test]
    fn test_installed_model_never_used() {
        let model = InstalledModel {
            id: "unused-model".to_string(),
            name: "Unused Model".to_string(),
            model_type: ModelType::Sd15,
            version: "1.0".to_string(),
            size_bytes: 1000,
            path: "/models/unused.safetensors".to_string(),
            is_enabled: false,
            installed_at: 1704067200000,
            last_used_at: None,
        };

        assert!(model.last_used_at.is_none());
        assert!(!model.is_enabled);
    }

    // Model Compatibility Logic Tests

    #[test]
    fn test_model_vram_requirements() {
        // SD 1.5 requires 4GB minimum
        let sd15_model = AvailableModel {
            id: "sd15".to_string(),
            name: "SD 1.5".to_string(),
            model_type: ModelType::Sd15,
            version: "1.0".to_string(),
            description: "".to_string(),
            size_bytes: 2_000_000_000,
            min_vram_mb: 4096,
            recommended_vram_mb: 8192,
            download_url: "".to_string(),
            checksum: "".to_string(),
            is_compatible: true,
        };
        assert_eq!(sd15_model.min_vram_mb, 4096);

        // SDXL requires 8GB minimum
        let sdxl_model = AvailableModel {
            id: "sdxl".to_string(),
            name: "SDXL".to_string(),
            model_type: ModelType::Sdxl,
            version: "1.0".to_string(),
            description: "".to_string(),
            size_bytes: 6_000_000_000,
            min_vram_mb: 8192,
            recommended_vram_mb: 12288,
            download_url: "".to_string(),
            checksum: "".to_string(),
            is_compatible: true,
        };
        assert_eq!(sdxl_model.min_vram_mb, 8192);

        // Flux requires 12GB minimum
        let flux_model = AvailableModel {
            id: "flux".to_string(),
            name: "Flux".to_string(),
            model_type: ModelType::Flux,
            version: "1.0".to_string(),
            description: "".to_string(),
            size_bytes: 12_000_000_000,
            min_vram_mb: 12288,
            recommended_vram_mb: 16384,
            download_url: "".to_string(),
            checksum: "".to_string(),
            is_compatible: true,
        };
        assert_eq!(flux_model.min_vram_mb, 12288);
    }
}
