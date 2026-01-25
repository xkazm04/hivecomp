use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use tracing::{error, info, warn};

use crate::models::UserConfig;

/// Config file version for migration support
const CURRENT_CONFIG_VERSION: u32 = 1;

/// Config file name
const CONFIG_FILE_NAME: &str = "user_config.json";

/// Temporary file suffix for atomic writes
const TEMP_FILE_SUFFIX: &str = ".tmp";

/// Backup file suffix
const BACKUP_FILE_SUFFIX: &str = ".bak";

/// Versioned config wrapper for migration support
#[derive(Debug, Clone, Serialize, Deserialize)]
struct VersionedConfig {
    /// Schema version for migration handling
    version: u32,
    /// The actual user configuration
    config: UserConfig,
}

impl Default for VersionedConfig {
    fn default() -> Self {
        Self {
            version: CURRENT_CONFIG_VERSION,
            config: UserConfig::default(),
        }
    }
}

/// Service for persisting user configuration to disk
pub struct ConfigPersistenceService {
    /// Current configuration
    config: RwLock<UserConfig>,
    /// Path to config directory
    config_dir: PathBuf,
}

impl ConfigPersistenceService {
    /// Create a new config persistence service
    pub fn new(config_dir: PathBuf) -> Self {
        // Ensure config directory exists
        if let Err(e) = fs::create_dir_all(&config_dir) {
            error!("Failed to create config directory: {:?}", e);
        }

        // Load existing config or create default
        let config = Self::load_config_from_path(&config_dir);

        Self {
            config: RwLock::new(config),
            config_dir,
        }
    }

    /// Get the config file path
    fn config_path(&self) -> PathBuf {
        self.config_dir.join(CONFIG_FILE_NAME)
    }

    /// Get the temp file path for atomic writes
    fn temp_path(&self) -> PathBuf {
        self.config_dir.join(format!("{}{}", CONFIG_FILE_NAME, TEMP_FILE_SUFFIX))
    }

    /// Get the backup file path
    fn backup_path(&self) -> PathBuf {
        self.config_dir.join(format!("{}{}", CONFIG_FILE_NAME, BACKUP_FILE_SUFFIX))
    }

    /// Load config from a specific directory path
    fn load_config_from_path(config_dir: &PathBuf) -> UserConfig {
        let config_path = config_dir.join(CONFIG_FILE_NAME);

        if !config_path.exists() {
            info!("No config file found at {:?}, using defaults", config_path);
            return UserConfig::default();
        }

        match fs::read_to_string(&config_path) {
            Ok(content) => {
                // Try to parse as versioned config first
                match serde_json::from_str::<VersionedConfig>(&content) {
                    Ok(versioned) => {
                        info!(
                            "Loaded config version {} from {:?}",
                            versioned.version, config_path
                        );
                        // Run migrations if needed
                        Self::migrate_config(versioned)
                    }
                    Err(_) => {
                        // Try parsing as legacy (non-versioned) UserConfig
                        match serde_json::from_str::<UserConfig>(&content) {
                            Ok(legacy_config) => {
                                info!(
                                    "Loaded legacy config from {:?}, will migrate on save",
                                    config_path
                                );
                                legacy_config
                            }
                            Err(e) => {
                                error!("Failed to parse config file: {:?}", e);
                                // Try to load backup
                                Self::try_load_backup(config_dir)
                            }
                        }
                    }
                }
            }
            Err(e) => {
                error!("Failed to read config file: {:?}", e);
                Self::try_load_backup(config_dir)
            }
        }
    }

    /// Try to load config from backup file
    fn try_load_backup(config_dir: &PathBuf) -> UserConfig {
        let backup_path = config_dir.join(format!("{}{}", CONFIG_FILE_NAME, BACKUP_FILE_SUFFIX));

        if !backup_path.exists() {
            warn!("No backup config found, using defaults");
            return UserConfig::default();
        }

        match fs::read_to_string(&backup_path) {
            Ok(content) => {
                match serde_json::from_str::<VersionedConfig>(&content) {
                    Ok(versioned) => {
                        warn!("Restored config from backup file");
                        Self::migrate_config(versioned)
                    }
                    Err(_) => {
                        // Try legacy format
                        match serde_json::from_str::<UserConfig>(&content) {
                            Ok(config) => {
                                warn!("Restored legacy config from backup file");
                                config
                            }
                            Err(e) => {
                                error!("Failed to parse backup config: {:?}", e);
                                UserConfig::default()
                            }
                        }
                    }
                }
            }
            Err(e) => {
                error!("Failed to read backup config: {:?}", e);
                UserConfig::default()
            }
        }
    }

    /// Migrate config from older versions
    fn migrate_config(versioned: VersionedConfig) -> UserConfig {
        // Migration logic for future schema changes
        // Example:
        // let mut config = versioned.config;
        // if versioned.version < 2 {
        //     // Migrate from v1 to v2
        //     config.new_field = default_value;
        // }
        // return config;

        if versioned.version < CURRENT_CONFIG_VERSION {
            info!(
                "Migrating config from version {} to {}",
                versioned.version, CURRENT_CONFIG_VERSION
            );
            // Apply migrations here as schema evolves
        }

        versioned.config
    }

    /// Get current configuration
    pub fn get_config(&self) -> UserConfig {
        self.config.read().clone()
    }

    /// Update configuration (in memory only, use save_config to persist)
    pub fn set_config(&self, config: UserConfig) {
        *self.config.write() = config;
    }

    /// Save configuration to disk using atomic write pattern
    pub fn save_config(&self, config: UserConfig) -> Result<(), ConfigPersistenceError> {
        // Update in-memory state first
        self.set_config(config.clone());

        // Create versioned config for persistence
        let versioned = VersionedConfig {
            version: CURRENT_CONFIG_VERSION,
            config,
        };

        // Serialize to JSON with pretty printing
        let content = serde_json::to_string_pretty(&versioned)
            .map_err(ConfigPersistenceError::SerializationError)?;

        // Atomic write: write to temp file, then rename
        self.atomic_write(&content)?;

        info!("Config saved successfully to {:?}", self.config_path());
        Ok(())
    }

    /// Perform an atomic write operation
    fn atomic_write(&self, content: &str) -> Result<(), ConfigPersistenceError> {
        let config_path = self.config_path();
        let temp_path = self.temp_path();
        let backup_path = self.backup_path();

        // Ensure config directory exists
        fs::create_dir_all(&self.config_dir)
            .map_err(ConfigPersistenceError::IoError)?;

        // Step 1: Write to temporary file
        {
            let mut temp_file = fs::File::create(&temp_path)
                .map_err(ConfigPersistenceError::IoError)?;
            temp_file
                .write_all(content.as_bytes())
                .map_err(ConfigPersistenceError::IoError)?;
            temp_file.sync_all().map_err(ConfigPersistenceError::IoError)?;
        }

        // Step 2: Create backup of existing config (if it exists)
        if config_path.exists() {
            // Remove old backup first
            if backup_path.exists() {
                let _ = fs::remove_file(&backup_path);
            }
            // Rename current to backup
            if let Err(e) = fs::rename(&config_path, &backup_path) {
                warn!("Failed to create backup: {:?}", e);
                // Continue anyway - the backup is optional
            }
        }

        // Step 3: Rename temp file to config file (atomic on most filesystems)
        fs::rename(&temp_path, &config_path).map_err(|e| {
            // Try to restore backup if rename fails
            if backup_path.exists() {
                let _ = fs::rename(&backup_path, &config_path);
            }
            ConfigPersistenceError::IoError(e)
        })?;

        // Step 4: Clean up temp file if it somehow still exists
        let _ = fs::remove_file(&temp_path);

        Ok(())
    }

    /// Reload configuration from disk
    pub fn reload(&self) -> UserConfig {
        let config = Self::load_config_from_path(&self.config_dir);
        *self.config.write() = config.clone();
        config
    }

    /// Reset configuration to defaults and save
    pub fn reset(&self) -> Result<(), ConfigPersistenceError> {
        let default_config = UserConfig::default();
        self.save_config(default_config)
    }
}

/// Errors that can occur during config persistence
#[derive(Debug)]
pub enum ConfigPersistenceError {
    IoError(std::io::Error),
    SerializationError(serde_json::Error),
}

impl std::fmt::Display for ConfigPersistenceError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ConfigPersistenceError::IoError(e) => write!(f, "IO error: {}", e),
            ConfigPersistenceError::SerializationError(e) => write!(f, "Serialization error: {}", e),
        }
    }
}

impl std::error::Error for ConfigPersistenceError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            ConfigPersistenceError::IoError(e) => Some(e),
            ConfigPersistenceError::SerializationError(e) => Some(e),
        }
    }
}

impl From<ConfigPersistenceError> for String {
    fn from(e: ConfigPersistenceError) -> Self {
        e.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_save_and_load_config() {
        let temp_dir = tempdir().unwrap();
        let service = ConfigPersistenceService::new(temp_dir.path().to_path_buf());

        let mut config = UserConfig::default();
        config.onboarding_complete = true;
        config.selected_gpu_id = Some("gpu-123".to_string());

        service.save_config(config.clone()).unwrap();

        // Create new service to test loading
        let service2 = ConfigPersistenceService::new(temp_dir.path().to_path_buf());
        let loaded = service2.get_config();

        assert!(loaded.onboarding_complete);
        assert_eq!(loaded.selected_gpu_id, Some("gpu-123".to_string()));
    }

    #[test]
    fn test_atomic_write_creates_backup() {
        let temp_dir = tempdir().unwrap();
        let service = ConfigPersistenceService::new(temp_dir.path().to_path_buf());

        // Save initial config
        let config1 = UserConfig::default();
        service.save_config(config1).unwrap();

        // Save second config (should create backup)
        let mut config2 = UserConfig::default();
        config2.onboarding_complete = true;
        service.save_config(config2).unwrap();

        // Backup should exist
        let backup_path = temp_dir.path().join(format!("{}{}", CONFIG_FILE_NAME, BACKUP_FILE_SUFFIX));
        assert!(backup_path.exists());
    }
}
