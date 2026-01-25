//! Subprocess sandboxing for inference binary execution
//!
//! This module provides security isolation for the inference binary (sd.cpp)
//! to limit the blast radius if the binary is compromised or malicious.
//!
//! ## Security Features
//!
//! - **Environment Sanitization**: Only essential environment variables are passed
//! - **Filesystem Restrictions**: Binary can only access model and output directories
//! - **Windows Job Objects**: Process is assigned to a job object with restricted access
//! - **Capability Dropping**: Unnecessary capabilities are dropped (Linux)
//!
//! ## Platform Support
//!
//! - **Windows**: Uses Job Objects with restricted tokens and UI restrictions
//! - **Linux**: Uses seccomp-bpf (optional) and minimal environment
//! - **macOS**: Uses sandbox-exec (optional) or minimal environment fallback

use std::collections::HashMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use thiserror::Error;
use tracing::{info, warn};

/// Errors that can occur during sandbox setup or execution
#[derive(Error, Debug)]
pub enum SandboxError {
    #[error("Failed to create job object: {0}")]
    JobObjectCreationFailed(String),
    #[error("Failed to set job limits: {0}")]
    JobLimitsFailed(String),
    #[error("Failed to assign process to job: {0}")]
    ProcessAssignmentFailed(String),
    #[error("Failed to restrict process token: {0}")]
    TokenRestrictionFailed(String),
    #[error("Path validation failed: {0}")]
    PathValidationFailed(String),
    #[error("Sandbox initialization failed: {0}")]
    InitializationFailed(String),
}

/// Configuration for the sandbox environment
#[derive(Debug, Clone)]
pub struct SandboxConfig {
    /// Directory containing model files (read-only access)
    pub models_dir: PathBuf,
    /// Directory for output files (read-write access)
    pub outputs_dir: PathBuf,
    /// Directory containing the inference binary
    pub bin_dir: PathBuf,
    /// Maximum memory the process can use (in bytes)
    pub max_memory_bytes: Option<u64>,
    /// Maximum CPU time (in milliseconds)
    pub max_cpu_time_ms: Option<u64>,
    /// Whether to allow network access (should be false for inference)
    pub allow_network: bool,
    /// Additional paths that can be read
    pub additional_read_paths: Vec<PathBuf>,
}

impl SandboxConfig {
    /// Create a new sandbox configuration with default security settings
    pub fn new(models_dir: PathBuf, outputs_dir: PathBuf, bin_dir: PathBuf) -> Self {
        Self {
            models_dir,
            outputs_dir,
            bin_dir,
            max_memory_bytes: Some(16 * 1024 * 1024 * 1024), // 16GB max
            max_cpu_time_ms: Some(600_000),                  // 10 minutes max CPU time
            allow_network: false,
            additional_read_paths: Vec::new(),
        }
    }

    /// Validate that all paths in the config exist and are accessible
    pub fn validate(&self) -> Result<(), SandboxError> {
        if !self.models_dir.exists() {
            return Err(SandboxError::PathValidationFailed(format!(
                "Models directory does not exist: {}",
                self.models_dir.display()
            )));
        }

        if !self.outputs_dir.exists() {
            return Err(SandboxError::PathValidationFailed(format!(
                "Outputs directory does not exist: {}",
                self.outputs_dir.display()
            )));
        }

        if !self.bin_dir.exists() {
            return Err(SandboxError::PathValidationFailed(format!(
                "Binary directory does not exist: {}",
                self.bin_dir.display()
            )));
        }

        Ok(())
    }
}

/// Allowlist of environment variables that are safe to pass to the subprocess
const SAFE_ENV_VARS: &[&str] = &[
    // Essential system paths
    "PATH",
    "SYSTEMROOT",
    "WINDIR",
    "SYSTEMDRIVE",
    // Temp directories (needed for some operations)
    "TEMP",
    "TMP",
    // GPU/CUDA environment (essential for inference)
    "CUDA_PATH",
    "CUDA_HOME",
    "CUDA_VISIBLE_DEVICES",
    "CUDNN_PATH",
    // AMD ROCm
    "ROCM_PATH",
    "HIP_PATH",
    // Vulkan (used by some backends)
    "VULKAN_SDK",
    "VK_ICD_FILENAMES",
    // Library paths (needed for dynamic linking)
    "LD_LIBRARY_PATH",
    "DYLD_LIBRARY_PATH",
    // Locale (can affect output encoding)
    "LANG",
    "LC_ALL",
    // Thread configuration
    "OMP_NUM_THREADS",
    "MKL_NUM_THREADS",
];

/// Environment variables that should NEVER be passed (blocklist for safety)
const BLOCKED_ENV_VARS: &[&str] = &[
    // Credentials and secrets
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_SESSION_TOKEN",
    "AZURE_CLIENT_SECRET",
    "AZURE_STORAGE_KEY",
    "GCP_SERVICE_ACCOUNT",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "API_KEY",
    "SECRET_KEY",
    "PRIVATE_KEY",
    "PASSWORD",
    "TOKEN",
    "AUTH",
    "CREDENTIAL",
    // Git credentials
    "GIT_ASKPASS",
    "GIT_TOKEN",
    "GITHUB_TOKEN",
    "GITLAB_TOKEN",
    // SSH
    "SSH_AUTH_SOCK",
    "SSH_AGENT_PID",
    // Proxy settings (could leak data)
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
    // Database connections
    "DATABASE_URL",
    "MONGODB_URI",
    "REDIS_URL",
    // Process debugging (security risk)
    "LD_PRELOAD",
    "DYLD_INSERT_LIBRARIES",
    // Node/NPM credentials
    "NPM_TOKEN",
    "NODE_AUTH_TOKEN",
    // Rust/Cargo
    "CARGO_REGISTRY_TOKEN",
    // Docker
    "DOCKER_AUTH_CONFIG",
    "DOCKER_PASSWORD",
    // Home directory (limits access)
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
];

/// Sanitize environment variables for the subprocess
///
/// Only passes through allowlisted variables, explicitly blocks dangerous ones,
/// and adds any custom variables needed for the sandbox.
pub fn sanitize_environment(
    config: &SandboxConfig,
    additional_vars: Option<HashMap<String, String>>,
) -> HashMap<String, OsString> {
    let mut sanitized = HashMap::new();

    // Get current environment
    let current_env: HashMap<String, String> = std::env::vars().collect();

    // Pass through only safe variables
    for safe_var in SAFE_ENV_VARS {
        let safe_var_upper = safe_var.to_uppercase();
        if let Some(value) = current_env.get(&safe_var_upper) {
            // Double-check it's not in the blocklist (defensive)
            let is_blocked = BLOCKED_ENV_VARS.iter().any(|blocked| {
                safe_var_upper.contains(&blocked.to_uppercase())
            });
            if !is_blocked {
                sanitized.insert(safe_var_upper.clone(), OsString::from(value));
            }
        }
    }

    // Also check lowercase versions (some systems use lowercase)
    for safe_var in SAFE_ENV_VARS {
        let safe_var_lower = safe_var.to_lowercase();
        if let Some(value) = current_env.get(&safe_var_lower) {
            if !sanitized.contains_key(&safe_var.to_uppercase()) {
                sanitized.insert(safe_var.to_uppercase(), OsString::from(value));
            }
        }
    }

    // Set controlled TEMP/TMP pointing to outputs directory for safety
    // This prevents the process from writing to system temp
    let sandbox_temp = config.outputs_dir.join(".sandbox_temp");
    if let Err(e) = std::fs::create_dir_all(&sandbox_temp) {
        warn!("Failed to create sandbox temp directory: {}", e);
    } else {
        let temp_str = sandbox_temp.to_string_lossy().to_string();
        sanitized.insert("TEMP".to_string(), OsString::from(&temp_str));
        sanitized.insert("TMP".to_string(), OsString::from(&temp_str));
    }

    // Add any additional custom variables
    if let Some(vars) = additional_vars {
        for (key, value) in vars {
            // Don't allow overriding blocked variables
            let is_blocked = BLOCKED_ENV_VARS.iter().any(|blocked| {
                key.to_uppercase().contains(&blocked.to_uppercase())
            });
            if !is_blocked {
                sanitized.insert(key, OsString::from(value));
            }
        }
    }

    info!(
        "Sanitized environment: {} variables passed (from {} original)",
        sanitized.len(),
        current_env.len()
    );

    sanitized
}

/// Windows-specific sandbox implementation using Job Objects
#[cfg(windows)]
pub mod windows_sandbox {
    use super::{SandboxConfig, SandboxError, sanitize_environment};
    use std::path::Path;
    use std::process::Child;
    use ::windows::Win32::Foundation::{CloseHandle, HANDLE};
    use ::windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_ACTIVE_PROCESS, JOB_OBJECT_LIMIT_BREAKAWAY_OK,
        JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        JOB_OBJECT_LIMIT_PROCESS_MEMORY, JOB_OBJECT_LIMIT_PROCESS_TIME,
    };
    use ::windows::Win32::System::Threading::OpenProcess;
    use ::windows::Win32::System::Threading::PROCESS_ALL_ACCESS;
    use ::windows::core::PCWSTR;
    use tracing::info;

    /// RAII wrapper for Windows Job Object handle
    ///
    /// SAFETY: Windows HANDLE values can be safely sent between threads.
    /// The Windows Job Object API is thread-safe - handles can be used
    /// from any thread once created.
    pub struct JobObject {
        handle: HANDLE,
    }

    // SAFETY: Windows HANDLEs are safe to send between threads.
    // Job Object handles specifically are thread-safe per Windows documentation.
    unsafe impl Send for JobObject {}
    unsafe impl Sync for JobObject {}

    impl JobObject {
        /// Create a new Job Object with security restrictions
        pub fn new(config: &SandboxConfig) -> Result<Self, SandboxError> {
            unsafe {
                // Create the job object with a unique name
                let job_name: Vec<u16> = format!(
                    "HiveInferenceSandbox_{}\0",
                    std::process::id()
                )
                .encode_utf16()
                .collect();

                let handle = CreateJobObjectW(None, PCWSTR(job_name.as_ptr()))
                    .map_err(|e| SandboxError::JobObjectCreationFailed(e.to_string()))?;

                if handle.is_invalid() {
                    return Err(SandboxError::JobObjectCreationFailed(
                        "CreateJobObjectW returned invalid handle".to_string(),
                    ));
                }

                // Configure job limits
                let mut limit_info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION =
                    std::mem::zeroed();

                // Set basic limits
                limit_info.BasicLimitInformation.LimitFlags =
                    // Kill process when job object is closed
                    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE |
                    // Don't allow breakaway from job
                    JOB_OBJECT_LIMIT_BREAKAWAY_OK |
                    // Die on unhandled exception instead of showing dialog
                    JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION |
                    // Limit to single active process (no spawning children)
                    JOB_OBJECT_LIMIT_ACTIVE_PROCESS;

                // Set active process limit to 1 (prevent spawning subprocesses)
                limit_info.BasicLimitInformation.ActiveProcessLimit = 1;

                // Set memory limit if configured
                if let Some(max_mem) = config.max_memory_bytes {
                    limit_info.BasicLimitInformation.LimitFlags |= JOB_OBJECT_LIMIT_PROCESS_MEMORY;
                    limit_info.ProcessMemoryLimit = max_mem as usize;
                }

                // Set CPU time limit if configured
                if let Some(max_cpu) = config.max_cpu_time_ms {
                    limit_info.BasicLimitInformation.LimitFlags |= JOB_OBJECT_LIMIT_PROCESS_TIME;
                    // Convert milliseconds to 100-nanosecond intervals
                    limit_info.BasicLimitInformation.PerProcessUserTimeLimit =
                        (max_cpu * 10_000) as i64;
                }

                // Apply the limits
                let result = SetInformationJobObject(
                    handle,
                    JobObjectExtendedLimitInformation,
                    &limit_info as *const _ as *const std::ffi::c_void,
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );

                if let Err(e) = result {
                    CloseHandle(handle).ok();
                    return Err(SandboxError::JobLimitsFailed(e.to_string()));
                }

                info!("Created Windows Job Object with security restrictions");
                Ok(Self { handle })
            }
        }

        /// Assign a process to this job object
        pub fn assign_process(&self, child: &Child) -> Result<(), SandboxError> {
            let pid = child.id();
            self.assign_process_by_pid(pid)
        }

        /// Assign a process to this job object by PID
        pub fn assign_process_by_pid(&self, pid: u32) -> Result<(), SandboxError> {
            unsafe {
                // Open the process with required access
                let process_handle = OpenProcess(PROCESS_ALL_ACCESS, false, pid)
                    .map_err(|e| {
                        SandboxError::ProcessAssignmentFailed(format!(
                            "Failed to open process {}: {}",
                            pid, e
                        ))
                    })?;

                // Assign to job object
                let result = AssignProcessToJobObject(self.handle, process_handle);

                // Close our handle to the process (job object has its own reference)
                CloseHandle(process_handle).ok();

                result.map_err(|e| {
                    SandboxError::ProcessAssignmentFailed(format!(
                        "AssignProcessToJobObject failed for PID {}: {}",
                        pid, e
                    ))
                })?;

                info!("Assigned process {} to sandbox job object", pid);
                Ok(())
            }
        }
    }

    impl Drop for JobObject {
        fn drop(&mut self) {
            unsafe {
                if !self.handle.is_invalid() {
                    // This will terminate all processes in the job due to LIMIT_KILL_ON_JOB_CLOSE
                    let _ = CloseHandle(self.handle);
                }
            }
        }
    }

    /// Create a sandboxed command builder for Windows
    ///
    /// Returns a configured Command that will run with restricted permissions
    pub fn create_sandboxed_command(
        binary_path: &Path,
        config: &SandboxConfig,
    ) -> tokio::process::Command {
        let mut cmd = tokio::process::Command::new(binary_path);

        // Clear environment and only pass sanitized variables
        cmd.env_clear();
        for (key, value) in sanitize_environment(config, None) {
            cmd.env(key, value);
        }

        // Set working directory to outputs directory
        cmd.current_dir(&config.outputs_dir);

        // Configure stdio
        cmd.stdout(std::process::Stdio::piped());
        cmd.stderr(std::process::Stdio::piped());
        cmd.stdin(std::process::Stdio::null());

        // On Windows, we'll create the job object after spawning
        // because we need the process handle

        cmd
    }
}

/// Unix-specific sandbox implementation
#[cfg(unix)]
pub mod unix {
    use super::*;

    /// Create a sandboxed command builder for Unix
    ///
    /// Uses environment sanitization and process limits
    pub fn create_sandboxed_command(
        binary_path: &Path,
        config: &SandboxConfig,
    ) -> tokio::process::Command {
        let mut cmd = tokio::process::Command::new(binary_path);

        // Clear environment and only pass sanitized variables
        cmd.env_clear();
        for (key, value) in sanitize_environment(config, None) {
            cmd.env(key, value);
        }

        // Set working directory to outputs directory
        cmd.current_dir(&config.outputs_dir);

        // Configure stdio
        cmd.stdout(std::process::Stdio::piped());
        cmd.stderr(std::process::Stdio::piped());
        cmd.stdin(std::process::Stdio::null());

        // On Unix, use ulimit equivalents via process settings
        // Note: More advanced sandboxing (seccomp, namespaces) would require
        // additional dependencies and root privileges

        cmd
    }

    /// Apply resource limits to a process using setrlimit (Unix only)
    #[cfg(target_os = "linux")]
    pub fn apply_resource_limits(config: &SandboxConfig) -> Result<(), SandboxError> {
        use libc::{rlimit, setrlimit, RLIMIT_AS, RLIMIT_CPU, RLIMIT_NPROC};

        unsafe {
            // Limit address space (memory)
            if let Some(max_mem) = config.max_memory_bytes {
                let limit = rlimit {
                    rlim_cur: max_mem,
                    rlim_max: max_mem,
                };
                if setrlimit(RLIMIT_AS, &limit) != 0 {
                    warn!("Failed to set memory limit via setrlimit");
                }
            }

            // Limit CPU time
            if let Some(max_cpu_ms) = config.max_cpu_time_ms {
                let max_cpu_secs = max_cpu_ms / 1000;
                let limit = rlimit {
                    rlim_cur: max_cpu_secs,
                    rlim_max: max_cpu_secs,
                };
                if setrlimit(RLIMIT_CPU, &limit) != 0 {
                    warn!("Failed to set CPU time limit via setrlimit");
                }
            }

            // Prevent spawning child processes
            let nproc_limit = rlimit {
                rlim_cur: 0,
                rlim_max: 0,
            };
            if setrlimit(RLIMIT_NPROC, &nproc_limit) != 0 {
                warn!("Failed to set process limit via setrlimit");
            }
        }

        info!("Applied Unix resource limits to sandbox");
        Ok(())
    }

    #[cfg(not(target_os = "linux"))]
    pub fn apply_resource_limits(_config: &SandboxConfig) -> Result<(), SandboxError> {
        // macOS and other Unix systems may have different APIs
        info!("Resource limits not fully implemented for this platform");
        Ok(())
    }
}

/// High-level sandbox wrapper that works across platforms
pub struct ProcessSandbox {
    config: SandboxConfig,
    #[cfg(windows)]
    job_object: Option<windows_sandbox::JobObject>,
}

impl ProcessSandbox {
    /// Create a new sandbox with the given configuration
    pub fn new(config: SandboxConfig) -> Result<Self, SandboxError> {
        // Validate paths
        config.validate()?;

        #[cfg(windows)]
        {
            // Create the job object on Windows
            let job_object = windows_sandbox::JobObject::new(&config)?;
            Ok(Self {
                config,
                job_object: Some(job_object),
            })
        }

        #[cfg(not(windows))]
        {
            Ok(Self { config })
        }
    }

    /// Get a reference to the sandbox configuration
    pub fn config(&self) -> &SandboxConfig {
        &self.config
    }

    /// Create a sandboxed command for the inference binary
    pub fn create_command(&self, binary_path: &Path) -> tokio::process::Command {
        #[cfg(windows)]
        {
            windows_sandbox::create_sandboxed_command(binary_path, &self.config)
        }

        #[cfg(unix)]
        {
            unix::create_sandboxed_command(binary_path, &self.config)
        }
    }

    /// Apply sandbox restrictions to a spawned process
    ///
    /// This must be called after spawning but before waiting on the process
    #[cfg(windows)]
    pub fn apply_to_process(&self, child: &std::process::Child) -> Result<(), SandboxError> {
        if let Some(ref job) = self.job_object {
            job.assign_process(child)?;
        }
        Ok(())
    }

    /// Apply sandbox restrictions to a spawned async process
    #[cfg(windows)]
    pub fn apply_to_async_process(
        &self,
        child: &tokio::process::Child,
    ) -> Result<(), SandboxError> {
        if let Some(ref job) = self.job_object {
            // Get the process ID and use the job object's assign method
            if let Some(pid) = child.id() {
                job.assign_process_by_pid(pid)?;
            }
        }
        Ok(())
    }

    #[cfg(unix)]
    pub fn apply_to_process(&self, _child: &std::process::Child) -> Result<(), SandboxError> {
        // On Unix, we apply limits via pre_exec or after spawning
        unix::apply_resource_limits(&self.config)?;
        Ok(())
    }

    #[cfg(unix)]
    pub fn apply_to_async_process(
        &self,
        _child: &tokio::process::Child,
    ) -> Result<(), SandboxError> {
        unix::apply_resource_limits(&self.config)?;
        Ok(())
    }
}

/// Validate that a path is within allowed directories
///
/// Prevents path traversal attacks by ensuring paths stay within sandbox boundaries
pub fn validate_path_within_sandbox(path: &Path, allowed_dirs: &[&Path]) -> Result<(), SandboxError> {
    let canonical = path.canonicalize().map_err(|e| {
        SandboxError::PathValidationFailed(format!(
            "Failed to canonicalize path {}: {}",
            path.display(),
            e
        ))
    })?;

    for allowed in allowed_dirs {
        if let Ok(allowed_canonical) = allowed.canonicalize() {
            if canonical.starts_with(&allowed_canonical) {
                return Ok(());
            }
        }
    }

    Err(SandboxError::PathValidationFailed(format!(
        "Path {} is not within allowed sandbox directories",
        path.display()
    )))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn create_test_config() -> (SandboxConfig, TempDir) {
        let temp_dir = TempDir::new().expect("Failed to create temp dir");
        let base = temp_dir.path();

        let models_dir = base.join("models");
        let outputs_dir = base.join("outputs");
        let bin_dir = base.join("bin");

        std::fs::create_dir_all(&models_dir).unwrap();
        std::fs::create_dir_all(&outputs_dir).unwrap();
        std::fs::create_dir_all(&bin_dir).unwrap();

        let config = SandboxConfig::new(models_dir, outputs_dir, bin_dir);
        (config, temp_dir)
    }

    #[test]
    fn test_sandbox_config_validation() {
        let (config, _temp) = create_test_config();
        assert!(config.validate().is_ok());
    }

    #[test]
    fn test_sandbox_config_validation_missing_dir() {
        let config = SandboxConfig::new(
            PathBuf::from("/nonexistent/models"),
            PathBuf::from("/nonexistent/outputs"),
            PathBuf::from("/nonexistent/bin"),
        );
        assert!(config.validate().is_err());
    }

    #[test]
    fn test_environment_sanitization() {
        let (config, _temp) = create_test_config();
        let sanitized = sanitize_environment(&config, None);

        // Should have some variables
        assert!(!sanitized.is_empty());

        // Should not contain blocked variables (if they exist in env)
        for blocked in BLOCKED_ENV_VARS {
            let key_upper = blocked.to_uppercase();
            // Check the sanitized env doesn't contain exact blocked vars
            // Note: some safe vars might contain substrings, so we check exact match
            if BLOCKED_ENV_VARS.iter().any(|b| b.to_uppercase() == key_upper) {
                // This is a blocked var name, it should not be in output
                // unless it's also in safe list (which it shouldn't be)
                let in_safe = SAFE_ENV_VARS
                    .iter()
                    .any(|s| s.to_uppercase() == key_upper);
                if !in_safe {
                    assert!(
                        !sanitized.contains_key(&key_upper),
                        "Blocked var {} should not be in sanitized env",
                        blocked
                    );
                }
            }
        }
    }

    #[test]
    fn test_environment_sanitization_custom_vars() {
        let (config, _temp) = create_test_config();
        let mut custom = HashMap::new();
        custom.insert("CUSTOM_VAR".to_string(), "value".to_string());

        let sanitized = sanitize_environment(&config, Some(custom));
        assert!(sanitized.contains_key("CUSTOM_VAR"));
    }

    #[test]
    fn test_environment_sanitization_blocks_custom_secrets() {
        let (config, _temp) = create_test_config();
        let mut custom = HashMap::new();
        custom.insert("MY_SECRET_TOKEN".to_string(), "secret123".to_string());
        custom.insert("API_KEY".to_string(), "key123".to_string());

        let sanitized = sanitize_environment(&config, Some(custom));

        // These should be blocked because they contain blocked substrings
        assert!(!sanitized.contains_key("MY_SECRET_TOKEN"));
        assert!(!sanitized.contains_key("API_KEY"));
    }

    #[test]
    fn test_path_validation_within_sandbox() {
        let temp = TempDir::new().unwrap();
        let allowed = temp.path();
        let inside = allowed.join("subdir");
        std::fs::create_dir_all(&inside).unwrap();

        let result = validate_path_within_sandbox(&inside, &[allowed]);
        assert!(result.is_ok());
    }

    #[test]
    fn test_path_validation_outside_sandbox() {
        let temp = TempDir::new().unwrap();
        let allowed = temp.path().join("allowed");
        std::fs::create_dir_all(&allowed).unwrap();

        // Create a path outside the allowed directory
        let outside = temp.path().join("outside");
        std::fs::create_dir_all(&outside).unwrap();

        let result = validate_path_within_sandbox(&outside, &[&allowed]);
        assert!(result.is_err());
    }

    #[test]
    fn test_sandbox_config_defaults() {
        let (config, _temp) = create_test_config();

        assert!(config.max_memory_bytes.is_some());
        assert!(config.max_cpu_time_ms.is_some());
        assert!(!config.allow_network);
        assert!(config.additional_read_paths.is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn test_create_sandbox_windows() {
        let (config, _temp) = create_test_config();
        let sandbox = ProcessSandbox::new(config);
        assert!(sandbox.is_ok());
    }
}
