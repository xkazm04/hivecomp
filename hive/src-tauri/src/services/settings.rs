use crate::errors::AppError;
use crate::models::UserConfig;

/// Settings service that encapsulates all settings-related business logic
pub struct SettingsService;

impl SettingsService {
    /// Check if this is the first run based on config
    pub fn is_first_run(config: &UserConfig) -> bool {
        !config.onboarding_complete
    }

    /// Get app data directory path
    pub fn get_app_data_dir() -> Result<String, String> {
        if let Some(proj_dirs) = directories::ProjectDirs::from("io", "gpuhive", "GPU Hive") {
            Ok(proj_dirs.data_dir().to_string_lossy().to_string())
        } else {
            Err(AppError::app_data_dir_not_found().to_error_string())
        }
    }

    /// Get models directory path
    pub fn get_models_dir() -> Result<String, String> {
        if let Some(proj_dirs) = directories::ProjectDirs::from("io", "gpuhive", "GPU Hive") {
            let models_dir = proj_dirs.data_dir().join("models");
            Ok(models_dir.to_string_lossy().to_string())
        } else {
            Err(AppError::app_data_dir_not_found().to_error_string())
        }
    }

    /// Update selected GPU in config
    pub fn update_selected_gpu(config: &mut UserConfig, gpu_id: String) {
        config.selected_gpu_id = Some(gpu_id);
    }

    /// Reset configuration to defaults
    pub fn get_default_config() -> UserConfig {
        UserConfig::default()
    }

    /// Validate a configuration before saving
    pub fn validate_config(config: &UserConfig) -> Result<(), String> {
        // Validate schedule constraints
        if config.schedule.enabled {
            // Validate time ranges if present
            for day_schedule in &config.schedule.active_hours {
                if day_schedule.start_hour > 23 {
                    return Err("Invalid time range: start hour must be between 0-23".to_string());
                }
                if day_schedule.end_hour > 23 {
                    return Err("Invalid time range: end hour must be between 0-23".to_string());
                }
            }
        }

        // Validate constraint values
        if config.constraints.max_gpu_percent > 100 {
            return Err("Max GPU percent cannot exceed 100".to_string());
        }

        if config.constraints.max_temperature > 100 {
            return Err("Max temperature is unreasonably high (>100°C)".to_string());
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_first_run_true() {
        let config = UserConfig {
            onboarding_complete: false,
            ..Default::default()
        };
        assert!(SettingsService::is_first_run(&config));
    }

    #[test]
    fn test_is_first_run_false() {
        let config = UserConfig {
            onboarding_complete: true,
            ..Default::default()
        };
        assert!(!SettingsService::is_first_run(&config));
    }

    #[test]
    fn test_update_selected_gpu() {
        let mut config = UserConfig::default();
        assert!(config.selected_gpu_id.is_none());

        SettingsService::update_selected_gpu(&mut config, "gpu-123".to_string());

        assert_eq!(config.selected_gpu_id, Some("gpu-123".to_string()));
    }

    #[test]
    fn test_get_default_config() {
        let config = SettingsService::get_default_config();
        assert!(!config.onboarding_complete);
        assert!(config.selected_gpu_id.is_none());
    }

    #[test]
    fn test_validate_config_valid() {
        let config = UserConfig::default();
        assert!(SettingsService::validate_config(&config).is_ok());
    }

    #[test]
    fn test_validate_config_invalid_gpu_percent() {
        let mut config = UserConfig::default();
        config.constraints.max_gpu_percent = 150;

        let result = SettingsService::validate_config(&config);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("GPU percent"));
    }

    #[test]
    fn test_validate_config_invalid_temp() {
        let mut config = UserConfig::default();
        config.constraints.max_temperature = 150;

        let result = SettingsService::validate_config(&config);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("temperature"));
    }
}
