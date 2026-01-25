use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tracing::{error, info};

/// Worker credentials stored locally
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerCredentials {
    pub worker_id: String,
    pub auth_token: String,
}

/// Service for managing worker credentials
pub struct WorkerCredentialsService {
    credentials: RwLock<Option<WorkerCredentials>>,
    config_path: PathBuf,
}

impl WorkerCredentialsService {
    pub fn new(config_path: PathBuf) -> Self {
        let credentials = Self::load_credentials(&config_path);

        Self {
            credentials: RwLock::new(credentials),
            config_path,
        }
    }

    fn load_credentials(config_path: &PathBuf) -> Option<WorkerCredentials> {
        let creds_path = config_path.join("worker_credentials.json");
        if creds_path.exists() {
            match std::fs::read_to_string(&creds_path) {
                Ok(content) => match serde_json::from_str(&content) {
                    Ok(creds) => {
                        info!("Loaded worker credentials from {:?}", creds_path);
                        return Some(creds);
                    }
                    Err(e) => {
                        error!("Failed to parse credentials: {:?}", e);
                    }
                },
                Err(e) => {
                    error!("Failed to read credentials file: {:?}", e);
                }
            }
        }
        None
    }

    /// Save credentials to disk
    pub fn save_credentials(&self, creds: WorkerCredentials) -> Result<(), std::io::Error> {
        // Ensure directory exists
        std::fs::create_dir_all(&self.config_path)?;

        let creds_path = self.config_path.join("worker_credentials.json");
        let content = serde_json::to_string_pretty(&creds)?;
        std::fs::write(&creds_path, content)?;

        info!("Saved worker credentials to {:?}", creds_path);

        *self.credentials.write() = Some(creds);
        Ok(())
    }

    /// Get current credentials
    pub fn get_credentials(&self) -> Option<WorkerCredentials> {
        self.credentials.read().clone()
    }

    /// Check if worker is registered
    pub fn is_registered(&self) -> bool {
        self.credentials.read().is_some()
    }

    /// Get auth token
    pub fn get_auth_token(&self) -> Option<String> {
        self.credentials
            .read()
            .as_ref()
            .map(|c| c.auth_token.clone())
    }

    /// Get worker ID
    pub fn get_worker_id(&self) -> Option<String> {
        self.credentials
            .read()
            .as_ref()
            .map(|c| c.worker_id.clone())
    }

    /// Clear credentials (logout)
    pub fn clear_credentials(&self) -> Result<(), std::io::Error> {
        let creds_path = self.config_path.join("worker_credentials.json");
        if creds_path.exists() {
            std::fs::remove_file(&creds_path)?;
        }
        *self.credentials.write() = None;
        info!("Cleared worker credentials");
        Ok(())
    }
}
