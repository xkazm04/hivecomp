# CLAUDE.md — Tauri Worker Network Client Implementation

## Project Context

You are implementing the **Network Client** for GPU Hive Desktop App (Tauri). This module connects the worker to the coordinator server, handles job assignments, establishes encrypted direct channels with developers, and reports job completion.

**Prerequisites:** The app already has basic Tauri structure, inference engine (sd.cpp), and local test generation working. Now we're adding network/marketplace functionality.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          TAURI DESKTOP APP                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                        React Frontend                               │   │
│   │                                                                     │   │
│   │  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌───────────┐       │   │
│   │  │ Dashboard │  │  Jobs     │  │ Earnings  │  │ Settings  │       │   │
│   │  │ (Status)  │  │  Feed     │  │ Panel     │  │           │       │   │
│   │  └───────────┘  └───────────┘  └───────────┘  └───────────┘       │   │
│   │                                                                     │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                  │ IPC                                      │
│                                  ▼                                          │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                        Rust Backend                                 │   │
│   │                                                                     │   │
│   │  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐     │   │
│   │  │  Network        │  │  Job            │  │  Crypto         │     │   │
│   │  │  Client         │  │  Executor       │  │  Module         │     │   │
│   │  │                 │  │                 │  │                 │     │   │
│   │  │ • WebSocket     │  │ • Accept job    │  │ • X25519        │     │   │
│   │  │ • HTTP client   │  │ • Run inference │  │ • XChaCha20     │     │   │
│   │  │ • Reconnection  │  │ • Report result │  │ • Key exchange  │     │   │
│   │  └────────┬────────┘  └────────┬────────┘  └────────┬────────┘     │   │
│   │           │                    │                    │              │   │
│   │           └────────────────────┼────────────────────┘              │   │
│   │                                │                                    │   │
│   │                                ▼                                    │   │
│   │                     ┌─────────────────┐                            │   │
│   │                     │   Inference     │                            │   │
│   │                     │   Engine        │                            │   │
│   │                     │   (sd.cpp)      │                            │   │
│   │                     └─────────────────┘                            │   │
│   │                                                                     │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
                    │                                    ▲
                    │ WebSocket (coordinator)            │ Direct HTTP
                    ▼                                    │ (developers)
            ┌───────────────┐                    ┌───────────────┐
            │  Coordinator  │                    │   Developer   │
            │  Server       │                    │   Endpoints   │
            └───────────────┘                    └───────────────┘
```

---

## New Project Structure

Add these files to the existing Tauri project:

```
src-tauri/
├── src/
│   ├── main.rs                      # (update)
│   ├── lib.rs                       # (update)
│   ├── state.rs                     # (update)
│   │
│   ├── network/                     # NEW: Network module
│   │   ├── mod.rs
│   │   ├── client.rs                # Main network client
│   │   ├── websocket.rs             # WebSocket connection
│   │   ├── http.rs                  # HTTP client for direct channel
│   │   └── messages.rs              # Message types
│   │
│   ├── crypto/                      # NEW: Encryption module
│   │   ├── mod.rs
│   │   ├── keys.rs                  # Key generation/management
│   │   └── encryption.rs            # Encrypt/decrypt functions
│   │
│   ├── jobs/                        # NEW: Job management
│   │   ├── mod.rs
│   │   ├── executor.rs              # Job execution logic
│   │   └── queue.rs                 # Local job queue
│   │
│   ├── commands/
│   │   ├── mod.rs
│   │   ├── generation.rs            # (existing)
│   │   ├── models.rs                # (existing)
│   │   ├── network.rs               # NEW: Network commands
│   │   └── earnings.rs              # NEW: Earnings commands
│   │
│   └── services/
│       ├── mod.rs
│       ├── inference_engine.rs      # (existing)
│       ├── model_registry.rs        # (existing)
│       └── worker_state.rs          # NEW: Worker state management
│
└── Cargo.toml                       # (update dependencies)
```

---

## Dependencies to Add

**Update `Cargo.toml`:**
```toml
[dependencies]
# Existing...
tauri = { version = "2.0", features = ["tray-icon", "protocol-asset"] }
tokio = { version = "1", features = ["full"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"

# NEW: Network
tokio-tungstenite = { version = "0.21", features = ["native-tls"] }
reqwest = { version = "0.11", features = ["json", "rustls-tls"] }
url = "2"
futures-util = "0.3"

# NEW: Crypto
x25519-dalek = "2"
chacha20poly1305 = "0.10"
rand = "0.8"
base64 = "0.21"
sha2 = "0.10"

# NEW: Other
uuid = { version = "1", features = ["v4", "serde"] }
chrono = { version = "0.4", features = ["serde"] }
thiserror = "1"
tracing = "0.1"
parking_lot = "0.12"
```

---

## Implementation Tasks

### Phase 1: Data Structures

#### Task 1.1: Network Message Types

**Create `src-tauri/src/network/messages.rs`:**
```rust
use serde::{Deserialize, Serialize};
use uuid::Uuid;

// === Outgoing messages (Worker -> Coordinator) ===

#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum OutgoingMessage {
    Heartbeat {
        is_available: bool,
        current_load: f32,
        supported_models: Vec<String>,
    },
    StatusUpdate {
        is_available: bool,
        supported_models: Vec<String>,
    },
    JobProgress {
        job_id: Uuid,
        progress: u8,  // 0-100
        stage: String, // loading, generating, decoding
    },
}

// === Incoming messages (Coordinator -> Worker) ===

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum IncomingMessage {
    Connected {
        worker_id: Uuid,
    },
    HeartbeatAck {
        timestamp: String,
    },
    JobAssigned {
        job: JobAssignment,
    },
    JobCancelled {
        job_id: Uuid,
        reason: String,
    },
    Error {
        message: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
pub struct JobAssignment {
    pub job_id: Uuid,
    pub model: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub cfg_scale: f32,
    pub sampler: String,
    pub developer_pubkey: String,  // Base64-encoded X25519 public key
    pub payload_url: String,       // Where to fetch encrypted prompt
    pub result_url: String,        // Where to send encrypted result
    pub timeout_seconds: u32,
}

// === Direct channel messages (Worker <-> Developer) ===

#[derive(Debug, Deserialize)]
pub struct EncryptedPayload {
    pub worker_pubkey: String,     // Worker's ephemeral public key
    pub encrypted_prompt: String,  // Base64 XChaCha20-Poly1305
    pub encrypted_negative: Option<String>,
    pub seed: i64,
    pub nonce: String,             // Base64 nonce
}

#[derive(Debug, Serialize)]
pub struct EncryptedResult {
    pub job_id: Uuid,
    pub success: bool,
    pub encrypted_image: Option<String>,  // Base64 encrypted PNG
    pub nonce: String,
    pub generation_time_ms: u64,
    pub error: Option<String>,
}

// === API types ===

#[derive(Debug, Serialize)]
pub struct WorkerRegistration {
    pub gpu_name: String,
    pub gpu_vram_mb: u32,
    pub gpu_vendor: String,
    pub supported_models: Vec<String>,
    pub max_resolution: u32,
    pub region: Option<String>,
    pub accepts_nsfw: bool,
}

#[derive(Debug, Deserialize)]
pub struct RegistrationResponse {
    pub id: Uuid,
    pub node_id: String,
    pub auth_token: String,
}

#[derive(Debug, Serialize)]
pub struct JobCompletionReport {
    pub success: bool,
    pub generation_time_ms: Option<u64>,
    pub result_hash: Option<String>,
    pub error_message: Option<String>,
}
```

---

#### Task 1.2: Worker State

**Create `src-tauri/src/services/worker_state.rs`:**
```rust
use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerCredentials {
    pub worker_id: Uuid,
    pub node_id: String,
    pub auth_token: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum ConnectionStatus {
    Disconnected,
    Connecting,
    Connected,
    Reconnecting,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum WorkerMode {
    Idle,           // Connected but not accepting jobs
    Available,      // Ready for jobs
    Processing,     // Currently processing a job
    Paused,         // User paused (gaming, etc.)
    Offline,        // Not connected
}

#[derive(Debug, Clone, Serialize)]
pub struct WorkerStats {
    pub jobs_completed: u64,
    pub jobs_failed: u64,
    pub total_earnings: u64,  // In credits
    pub pending_earnings: u64,
    pub session_earnings: u64,  // Since app started
    pub session_jobs: u64,
    pub avg_generation_time_ms: u64,
}

#[derive(Debug)]
pub struct WorkerState {
    credentials: RwLock<Option<WorkerCredentials>>,
    connection_status: RwLock<ConnectionStatus>,
    mode: RwLock<WorkerMode>,
    stats: RwLock<WorkerStats>,
    current_job_id: RwLock<Option<Uuid>>,
    config_path: PathBuf,
}

impl WorkerState {
    pub fn new(config_path: PathBuf) -> Self {
        let credentials = Self::load_credentials(&config_path);
        
        Self {
            credentials: RwLock::new(credentials),
            connection_status: RwLock::new(ConnectionStatus::Disconnected),
            mode: RwLock::new(WorkerMode::Offline),
            stats: RwLock::new(WorkerStats::default()),
            current_job_id: RwLock::new(None),
            config_path,
        }
    }
    
    fn load_credentials(path: &PathBuf) -> Option<WorkerCredentials> {
        let creds_path = path.join("worker_credentials.json");
        if creds_path.exists() {
            let content = std::fs::read_to_string(&creds_path).ok()?;
            serde_json::from_str(&content).ok()
        } else {
            None
        }
    }
    
    pub fn save_credentials(&self, creds: WorkerCredentials) -> Result<(), std::io::Error> {
        let creds_path = self.config_path.join("worker_credentials.json");
        let content = serde_json::to_string_pretty(&creds)?;
        std::fs::write(&creds_path, content)?;
        *self.credentials.write() = Some(creds);
        Ok(())
    }
    
    pub fn get_credentials(&self) -> Option<WorkerCredentials> {
        self.credentials.read().clone()
    }
    
    pub fn is_registered(&self) -> bool {
        self.credentials.read().is_some()
    }
    
    pub fn get_auth_token(&self) -> Option<String> {
        self.credentials.read().as_ref().map(|c| c.auth_token.clone())
    }
    
    pub fn set_connection_status(&self, status: ConnectionStatus) {
        *self.connection_status.write() = status;
    }
    
    pub fn get_connection_status(&self) -> ConnectionStatus {
        *self.connection_status.read()
    }
    
    pub fn set_mode(&self, mode: WorkerMode) {
        *self.mode.write() = mode;
    }
    
    pub fn get_mode(&self) -> WorkerMode {
        *self.mode.read()
    }
    
    pub fn set_current_job(&self, job_id: Option<Uuid>) {
        *self.current_job_id.write() = job_id;
    }
    
    pub fn get_current_job(&self) -> Option<Uuid> {
        *self.current_job_id.read()
    }
    
    pub fn add_job_completed(&self, earnings: u64, generation_time_ms: u64) {
        let mut stats = self.stats.write();
        stats.jobs_completed += 1;
        stats.session_jobs += 1;
        stats.total_earnings += earnings;
        stats.session_earnings += earnings;
        
        // Update rolling average
        let total_jobs = stats.jobs_completed;
        stats.avg_generation_time_ms = 
            ((stats.avg_generation_time_ms * (total_jobs - 1)) + generation_time_ms) / total_jobs;
    }
    
    pub fn add_job_failed(&self) {
        self.stats.write().jobs_failed += 1;
    }
    
    pub fn get_stats(&self) -> WorkerStats {
        self.stats.read().clone()
    }
}

impl Default for WorkerStats {
    fn default() -> Self {
        Self {
            jobs_completed: 0,
            jobs_failed: 0,
            total_earnings: 0,
            pending_earnings: 0,
            session_earnings: 0,
            session_jobs: 0,
            avg_generation_time_ms: 0,
        }
    }
}
```

---

### Phase 2: Crypto Module

#### Task 2.1: Key Management

**Create `src-tauri/src/crypto/keys.rs`:**
```rust
use x25519_dalek::{EphemeralSecret, PublicKey, SharedSecret};
use rand::rngs::OsRng;
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use thiserror::Error;

#[derive(Error, Debug)]
pub enum CryptoError {
    #[error("Invalid public key")]
    InvalidPublicKey,
    #[error("Decryption failed")]
    DecryptionFailed,
    #[error("Base64 decode error")]
    Base64Error,
}

/// Ephemeral keypair for a single job
pub struct JobKeyPair {
    secret: EphemeralSecret,
    pub public_key: PublicKey,
}

impl JobKeyPair {
    /// Generate a new ephemeral keypair
    pub fn generate() -> Self {
        let secret = EphemeralSecret::random_from_rng(OsRng);
        let public_key = PublicKey::from(&secret);
        Self { secret, public_key }
    }
    
    /// Get public key as base64 string
    pub fn public_key_base64(&self) -> String {
        BASE64.encode(self.public_key.as_bytes())
    }
    
    /// Derive shared secret from developer's public key
    pub fn derive_shared_secret(&self, developer_pubkey_base64: &str) -> Result<SharedSecret, CryptoError> {
        let pubkey_bytes = BASE64.decode(developer_pubkey_base64)
            .map_err(|_| CryptoError::Base64Error)?;
        
        if pubkey_bytes.len() != 32 {
            return Err(CryptoError::InvalidPublicKey);
        }
        
        let mut pubkey_array = [0u8; 32];
        pubkey_array.copy_from_slice(&pubkey_bytes);
        
        let developer_pubkey = PublicKey::from(pubkey_array);
        
        // Note: This consumes self.secret, so we need to handle this carefully
        // In practice, you might want to store the secret differently
        Ok(self.secret.diffie_hellman(&developer_pubkey))
    }
}

/// Parse a base64-encoded public key
pub fn parse_public_key(base64_key: &str) -> Result<PublicKey, CryptoError> {
    let bytes = BASE64.decode(base64_key)
        .map_err(|_| CryptoError::Base64Error)?;
    
    if bytes.len() != 32 {
        return Err(CryptoError::InvalidPublicKey);
    }
    
    let mut array = [0u8; 32];
    array.copy_from_slice(&bytes);
    
    Ok(PublicKey::from(array))
}
```

---

#### Task 2.2: Encryption/Decryption

**Create `src-tauri/src/crypto/encryption.rs`:**
```rust
use chacha20poly1305::{
    aead::{Aead, AeadCore, KeyInit, OsRng},
    XChaCha20Poly1305, XNonce,
};
use x25519_dalek::SharedSecret;
use sha2::{Sha256, Digest};
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};

use super::keys::CryptoError;

/// Derive an encryption key from shared secret using HKDF-like derivation
fn derive_encryption_key(shared_secret: &SharedSecret) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(shared_secret.as_bytes());
    hasher.update(b"gpu-hive-encryption-v1");  // Domain separation
    let result = hasher.finalize();
    
    let mut key = [0u8; 32];
    key.copy_from_slice(&result);
    key
}

/// Decrypt data using XChaCha20-Poly1305
pub fn decrypt_payload(
    encrypted_base64: &str,
    nonce_base64: &str,
    shared_secret: &SharedSecret,
) -> Result<Vec<u8>, CryptoError> {
    let key = derive_encryption_key(shared_secret);
    let cipher = XChaCha20Poly1305::new_from_slice(&key)
        .map_err(|_| CryptoError::DecryptionFailed)?;
    
    let ciphertext = BASE64.decode(encrypted_base64)
        .map_err(|_| CryptoError::Base64Error)?;
    
    let nonce_bytes = BASE64.decode(nonce_base64)
        .map_err(|_| CryptoError::Base64Error)?;
    
    if nonce_bytes.len() != 24 {
        return Err(CryptoError::DecryptionFailed);
    }
    
    let nonce = XNonce::from_slice(&nonce_bytes);
    
    cipher.decrypt(nonce, ciphertext.as_ref())
        .map_err(|_| CryptoError::DecryptionFailed)
}

/// Encrypt data using XChaCha20-Poly1305
pub fn encrypt_payload(
    plaintext: &[u8],
    shared_secret: &SharedSecret,
) -> Result<(String, String), CryptoError> {
    let key = derive_encryption_key(shared_secret);
    let cipher = XChaCha20Poly1305::new_from_slice(&key)
        .map_err(|_| CryptoError::DecryptionFailed)?;
    
    let nonce = XChaCha20Poly1305::generate_nonce(&mut OsRng);
    
    let ciphertext = cipher.encrypt(&nonce, plaintext)
        .map_err(|_| CryptoError::DecryptionFailed)?;
    
    Ok((
        BASE64.encode(&ciphertext),
        BASE64.encode(&nonce),
    ))
}

/// Decrypt a prompt string
pub fn decrypt_prompt(
    encrypted_base64: &str,
    nonce_base64: &str,
    shared_secret: &SharedSecret,
) -> Result<String, CryptoError> {
    let plaintext = decrypt_payload(encrypted_base64, nonce_base64, shared_secret)?;
    String::from_utf8(plaintext).map_err(|_| CryptoError::DecryptionFailed)
}

/// Encrypt an image (PNG bytes)
pub fn encrypt_image(
    image_bytes: &[u8],
    shared_secret: &SharedSecret,
) -> Result<(String, String), CryptoError> {
    encrypt_payload(image_bytes, shared_secret)
}
```

---

#### Task 2.3: Crypto Module Entry

**Create `src-tauri/src/crypto/mod.rs`:**
```rust
pub mod keys;
pub mod encryption;

pub use keys::{JobKeyPair, CryptoError};
pub use encryption::{decrypt_prompt, encrypt_image};
```

---

### Phase 3: Network Client

#### Task 3.1: HTTP Client

**Create `src-tauri/src/network/http.rs`:**
```rust
use reqwest::Client;
use serde::de::DeserializeOwned;
use std::time::Duration;

use crate::network::messages::*;

pub struct HttpClient {
    client: Client,
    base_url: String,
    auth_token: Option<String>,
}

impl HttpClient {
    pub fn new(base_url: String) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .expect("Failed to create HTTP client");
        
        Self {
            client,
            base_url,
            auth_token: None,
        }
    }
    
    pub fn set_auth_token(&mut self, token: String) {
        self.auth_token = Some(token);
    }
    
    /// Register as a new worker
    pub async fn register(&self, registration: WorkerRegistration) -> Result<RegistrationResponse, reqwest::Error> {
        let url = format!("{}/v1/workers/register", self.base_url);
        
        self.client.post(&url)
            .json(&registration)
            .send()
            .await?
            .json()
            .await
    }
    
    /// Accept an assigned job
    pub async fn accept_job(&self, job_id: &str) -> Result<(), reqwest::Error> {
        let url = format!("{}/v1/workers/jobs/{}/accept", self.base_url, job_id);
        
        self.client.post(&url)
            .header("Authorization", format!("Bearer {}", self.auth_token.as_ref().unwrap()))
            .send()
            .await?
            .error_for_status()?;
        
        Ok(())
    }
    
    /// Report job completion to coordinator
    pub async fn report_completion(&self, job_id: &str, report: JobCompletionReport) -> Result<(), reqwest::Error> {
        let url = format!("{}/v1/workers/jobs/{}/complete", self.base_url, job_id);
        
        self.client.post(&url)
            .header("Authorization", format!("Bearer {}", self.auth_token.as_ref().unwrap()))
            .json(&report)
            .send()
            .await?
            .error_for_status()?;
        
        Ok(())
    }
    
    /// Report job failure to coordinator
    pub async fn report_failure(&self, job_id: &str, error_message: &str) -> Result<(), reqwest::Error> {
        let url = format!("{}/v1/workers/jobs/{}/fail", self.base_url, job_id);
        
        self.client.post(&url)
            .header("Authorization", format!("Bearer {}", self.auth_token.as_ref().unwrap()))
            .query(&[("error_message", error_message)])
            .send()
            .await?
            .error_for_status()?;
        
        Ok(())
    }
    
    /// Fetch encrypted payload from developer
    pub async fn fetch_payload(&self, payload_url: &str) -> Result<EncryptedPayload, reqwest::Error> {
        self.client.get(payload_url)
            .send()
            .await?
            .json()
            .await
    }
    
    /// Send encrypted result to developer
    pub async fn send_result(&self, result_url: &str, result: EncryptedResult) -> Result<(), reqwest::Error> {
        self.client.post(result_url)
            .json(&result)
            .send()
            .await?
            .error_for_status()?;
        
        Ok(())
    }
    
    /// Get worker earnings
    pub async fn get_earnings(&self) -> Result<serde_json::Value, reqwest::Error> {
        let url = format!("{}/v1/workers/me/earnings", self.base_url);
        
        self.client.get(&url)
            .header("Authorization", format!("Bearer {}", self.auth_token.as_ref().unwrap()))
            .send()
            .await?
            .json()
            .await
    }
}
```

---

#### Task 3.2: WebSocket Connection

**Create `src-tauri/src/network/websocket.rs`:**
```rust
use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc;
use tokio_tungstenite::{connect_async, tungstenite::protocol::Message};
use std::time::Duration;
use tracing::{info, warn, error};

use crate::network::messages::{IncomingMessage, OutgoingMessage};

pub struct WebSocketClient {
    coordinator_url: String,
    auth_token: String,
    message_tx: mpsc::Sender<IncomingMessage>,
}

impl WebSocketClient {
    pub fn new(
        coordinator_url: String, 
        auth_token: String,
        message_tx: mpsc::Sender<IncomingMessage>,
    ) -> Self {
        Self {
            coordinator_url,
            auth_token,
            message_tx,
        }
    }
    
    /// Connect and run the WebSocket loop
    pub async fn run(&self, mut outgoing_rx: mpsc::Receiver<OutgoingMessage>) {
        loop {
            match self.connect_and_run(&mut outgoing_rx).await {
                Ok(_) => {
                    info!("WebSocket connection closed normally");
                }
                Err(e) => {
                    error!("WebSocket error: {:?}", e);
                }
            }
            
            // Reconnection delay
            info!("Reconnecting in 5 seconds...");
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
    }
    
    async fn connect_and_run(
        &self, 
        outgoing_rx: &mut mpsc::Receiver<OutgoingMessage>,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let url = format!("{}/v1/ws?token={}", self.coordinator_url, self.auth_token);
        
        info!("Connecting to WebSocket: {}", self.coordinator_url);
        
        let (ws_stream, _) = connect_async(&url).await?;
        let (mut write, mut read) = ws_stream.split();
        
        info!("WebSocket connected");
        
        // Heartbeat interval
        let mut heartbeat_interval = tokio::time::interval(Duration::from_secs(30));
        
        loop {
            tokio::select! {
                // Incoming messages from server
                msg = read.next() => {
                    match msg {
                        Some(Ok(Message::Text(text))) => {
                            match serde_json::from_str::<IncomingMessage>(&text) {
                                Ok(incoming) => {
                                    if self.message_tx.send(incoming).await.is_err() {
                                        warn!("Message channel closed");
                                        break;
                                    }
                                }
                                Err(e) => {
                                    warn!("Failed to parse message: {:?}", e);
                                }
                            }
                        }
                        Some(Ok(Message::Close(_))) => {
                            info!("Server closed connection");
                            break;
                        }
                        Some(Err(e)) => {
                            error!("WebSocket receive error: {:?}", e);
                            break;
                        }
                        None => {
                            info!("WebSocket stream ended");
                            break;
                        }
                        _ => {}  // Ignore ping/pong/binary
                    }
                }
                
                // Outgoing messages to send
                outgoing = outgoing_rx.recv() => {
                    if let Some(msg) = outgoing {
                        let text = serde_json::to_string(&msg)?;
                        write.send(Message::Text(text)).await?;
                    }
                }
                
                // Heartbeat
                _ = heartbeat_interval.tick() => {
                    let heartbeat = OutgoingMessage::Heartbeat {
                        is_available: true,  // TODO: Get from state
                        current_load: 0.0,
                        supported_models: vec!["sdxl-turbo".to_string()],  // TODO: Get from state
                    };
                    let text = serde_json::to_string(&heartbeat)?;
                    write.send(Message::Text(text)).await?;
                }
            }
        }
        
        Ok(())
    }
}
```

---

#### Task 3.3: Main Network Client

**Create `src-tauri/src/network/client.rs`:**
```rust
use std::sync::Arc;
use tokio::sync::mpsc;
use uuid::Uuid;
use tracing::{info, error};

use crate::network::messages::*;
use crate::network::http::HttpClient;
use crate::network::websocket::WebSocketClient;
use crate::services::worker_state::{WorkerState, ConnectionStatus, WorkerMode};
use crate::jobs::executor::JobExecutor;

pub struct NetworkClient {
    http: HttpClient,
    worker_state: Arc<WorkerState>,
    job_executor: Arc<JobExecutor>,
    outgoing_tx: Option<mpsc::Sender<OutgoingMessage>>,
}

impl NetworkClient {
    pub fn new(
        coordinator_url: String,
        worker_state: Arc<WorkerState>,
        job_executor: Arc<JobExecutor>,
    ) -> Self {
        let http = HttpClient::new(coordinator_url);
        
        Self {
            http,
            worker_state,
            job_executor,
            outgoing_tx: None,
        }
    }
    
    /// Register as a new worker
    pub async fn register(&mut self, registration: WorkerRegistration) -> Result<(), String> {
        let response = self.http.register(registration).await
            .map_err(|e| format!("Registration failed: {:?}", e))?;
        
        let credentials = crate::services::worker_state::WorkerCredentials {
            worker_id: response.id,
            node_id: response.node_id,
            auth_token: response.auth_token.clone(),
        };
        
        self.worker_state.save_credentials(credentials)
            .map_err(|e| format!("Failed to save credentials: {:?}", e))?;
        
        self.http.set_auth_token(response.auth_token);
        
        Ok(())
    }
    
    /// Start the network connection
    pub async fn connect(&mut self) -> Result<(), String> {
        let auth_token = self.worker_state.get_auth_token()
            .ok_or("Not registered")?;
        
        self.http.set_auth_token(auth_token.clone());
        
        // Create channels
        let (outgoing_tx, outgoing_rx) = mpsc::channel(32);
        let (incoming_tx, incoming_rx) = mpsc::channel(32);
        
        self.outgoing_tx = Some(outgoing_tx);
        
        // Start WebSocket in background
        let ws_client = WebSocketClient::new(
            "ws://localhost:8000".to_string(),  // TODO: From config
            auth_token,
            incoming_tx,
        );
        
        tokio::spawn(async move {
            ws_client.run(outgoing_rx).await;
        });
        
        // Start message handler
        self.start_message_handler(incoming_rx);
        
        self.worker_state.set_connection_status(ConnectionStatus::Connected);
        self.worker_state.set_mode(WorkerMode::Available);
        
        Ok(())
    }
    
    fn start_message_handler(&self, mut incoming_rx: mpsc::Receiver<IncomingMessage>) {
        let http = self.http.clone();  // Need to make HttpClient cloneable
        let worker_state = self.worker_state.clone();
        let job_executor = self.job_executor.clone();
        
        tokio::spawn(async move {
            while let Some(msg) = incoming_rx.recv().await {
                match msg {
                    IncomingMessage::Connected { worker_id } => {
                        info!("Connected as worker: {:?}", worker_id);
                        worker_state.set_connection_status(ConnectionStatus::Connected);
                    }
                    
                    IncomingMessage::HeartbeatAck { .. } => {
                        // Connection is healthy
                    }
                    
                    IncomingMessage::JobAssigned { job } => {
                        info!("Job assigned: {:?}", job.job_id);
                        Self::handle_job_assignment(
                            job,
                            &http,
                            &worker_state,
                            &job_executor,
                        ).await;
                    }
                    
                    IncomingMessage::JobCancelled { job_id, reason } => {
                        info!("Job cancelled: {:?} - {}", job_id, reason);
                        // TODO: Abort if currently processing
                    }
                    
                    IncomingMessage::Error { message } => {
                        error!("Server error: {}", message);
                    }
                }
            }
        });
    }
    
    async fn handle_job_assignment(
        job: JobAssignment,
        http: &HttpClient,
        worker_state: &WorkerState,
        job_executor: &JobExecutor,
    ) {
        let job_id = job.job_id;
        
        // Update state
        worker_state.set_mode(WorkerMode::Processing);
        worker_state.set_current_job(Some(job_id));
        
        // Accept job
        if let Err(e) = http.accept_job(&job_id.to_string()).await {
            error!("Failed to accept job: {:?}", e);
            worker_state.set_mode(WorkerMode::Available);
            worker_state.set_current_job(None);
            return;
        }
        
        // Execute job
        match job_executor.execute(job, http).await {
            Ok(result) => {
                // Report success to coordinator
                let report = JobCompletionReport {
                    success: true,
                    generation_time_ms: Some(result.generation_time_ms),
                    result_hash: result.result_hash,
                    error_message: None,
                };
                
                if let Err(e) = http.report_completion(&job_id.to_string(), report).await {
                    error!("Failed to report completion: {:?}", e);
                }
                
                worker_state.add_job_completed(10, result.generation_time_ms);  // TODO: Real earnings
            }
            Err(e) => {
                error!("Job execution failed: {:?}", e);
                
                if let Err(e) = http.report_failure(&job_id.to_string(), &e.to_string()).await {
                    error!("Failed to report failure: {:?}", e);
                }
                
                worker_state.add_job_failed();
            }
        }
        
        // Return to available
        worker_state.set_mode(WorkerMode::Available);
        worker_state.set_current_job(None);
    }
    
    /// Send a message to the coordinator
    pub async fn send(&self, msg: OutgoingMessage) -> Result<(), String> {
        if let Some(tx) = &self.outgoing_tx {
            tx.send(msg).await.map_err(|e| format!("Send failed: {:?}", e))
        } else {
            Err("Not connected".to_string())
        }
    }
    
    /// Disconnect from the network
    pub fn disconnect(&mut self) {
        self.outgoing_tx = None;
        self.worker_state.set_connection_status(ConnectionStatus::Disconnected);
        self.worker_state.set_mode(WorkerMode::Offline);
    }
}
```

---

### Phase 4: Job Executor

**Create `src-tauri/src/jobs/executor.rs`:**
```rust
use std::sync::Arc;
use std::time::Instant;
use uuid::Uuid;
use sha2::{Sha256, Digest};
use tracing::{info, error};

use crate::network::messages::*;
use crate::network::http::HttpClient;
use crate::crypto::{JobKeyPair, decrypt_prompt, encrypt_image};
use crate::services::inference_engine::InferenceEngine;

pub struct JobResult {
    pub generation_time_ms: u64,
    pub result_hash: Option<String>,
}

#[derive(Debug)]
pub struct JobError {
    pub message: String,
}

impl std::fmt::Display for JobError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for JobError {}

pub struct JobExecutor {
    inference_engine: Arc<InferenceEngine>,
}

impl JobExecutor {
    pub fn new(inference_engine: Arc<InferenceEngine>) -> Self {
        Self { inference_engine }
    }
    
    pub async fn execute(&self, job: JobAssignment, http: &HttpClient) -> Result<JobResult, JobError> {
        let start_time = Instant::now();
        
        info!("Executing job: {:?}", job.job_id);
        
        // 1. Generate ephemeral keypair for this job
        let keypair = JobKeyPair::generate();
        
        // 2. Derive shared secret from developer's public key
        let shared_secret = keypair.derive_shared_secret(&job.developer_pubkey)
            .map_err(|e| JobError { message: format!("Key exchange failed: {:?}", e) })?;
        
        // 3. Fetch encrypted payload from developer
        info!("Fetching payload from: {}", job.payload_url);
        let payload = http.fetch_payload(&job.payload_url).await
            .map_err(|e| JobError { message: format!("Failed to fetch payload: {:?}", e) })?;
        
        // 4. Decrypt prompt
        let prompt = decrypt_prompt(
            &payload.encrypted_prompt,
            &payload.nonce,
            &shared_secret,
        ).map_err(|e| JobError { message: format!("Decryption failed: {:?}", e) })?;
        
        let negative_prompt = if let Some(enc_neg) = &payload.encrypted_negative {
            Some(decrypt_prompt(enc_neg, &payload.nonce, &shared_secret)
                .map_err(|e| JobError { message: format!("Negative prompt decryption failed: {:?}", e) })?)
        } else {
            None
        };
        
        info!("Prompt decrypted, starting generation");
        
        // 5. Run inference
        let generation_request = crate::services::inference_engine::GenerationRequest {
            model_id: job.model.clone(),
            prompt,
            negative_prompt,
            width: job.width,
            height: job.height,
            steps: job.steps,
            cfg_scale: job.cfg_scale,
            sampler: job.sampler.clone(),
            seed: payload.seed,
            output_path: std::path::PathBuf::from(format!("/tmp/job_{}.png", job.job_id)),
        };
        
        let inference_result = self.inference_engine.generate(generation_request).await
            .map_err(|e| JobError { message: format!("Inference failed: {:?}", e) })?;
        
        // 6. Read generated image
        let image_bytes = tokio::fs::read(&inference_result.output_path).await
            .map_err(|e| JobError { message: format!("Failed to read image: {:?}", e) })?;
        
        // 7. Calculate result hash
        let mut hasher = Sha256::new();
        hasher.update(&image_bytes);
        let result_hash = format!("{:x}", hasher.finalize());
        
        // 8. Encrypt image
        let (encrypted_image, nonce) = encrypt_image(&image_bytes, &shared_secret)
            .map_err(|e| JobError { message: format!("Encryption failed: {:?}", e) })?;
        
        // 9. Send encrypted result to developer
        let result = EncryptedResult {
            job_id: job.job_id,
            success: true,
            encrypted_image: Some(encrypted_image),
            nonce,
            generation_time_ms: start_time.elapsed().as_millis() as u64,
            error: None,
        };
        
        info!("Sending result to: {}", job.result_url);
        http.send_result(&job.result_url, result).await
            .map_err(|e| JobError { message: format!("Failed to send result: {:?}", e) })?;
        
        // 10. Cleanup temp file
        let _ = tokio::fs::remove_file(&inference_result.output_path).await;
        
        let generation_time_ms = start_time.elapsed().as_millis() as u64;
        info!("Job completed in {}ms", generation_time_ms);
        
        Ok(JobResult {
            generation_time_ms,
            result_hash: Some(result_hash),
        })
    }
}
```

---

### Phase 5: Tauri Commands

**Create `src-tauri/src/commands/network.rs`:**
```rust
use tauri::{State, Window};
use std::sync::Arc;

use crate::state::AppState;
use crate::network::messages::WorkerRegistration;
use crate::services::worker_state::{ConnectionStatus, WorkerMode, WorkerStats};

#[tauri::command]
pub async fn register_worker(
    gpu_name: String,
    gpu_vram_mb: u32,
    supported_models: Vec<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let registration = WorkerRegistration {
        gpu_name,
        gpu_vram_mb,
        gpu_vendor: "nvidia".to_string(),  // TODO: Detect
        supported_models,
        max_resolution: 1024,
        region: None,
        accepts_nsfw: false,
    };
    
    state.network_client.lock().await
        .register(registration).await
}

#[tauri::command]
pub async fn connect_to_network(
    state: State<'_, AppState>,
    window: Window,
) -> Result<(), String> {
    state.network_client.lock().await.connect().await?;
    
    // Emit connection status
    window.emit("connection-status", ConnectionStatus::Connected).ok();
    
    Ok(())
}

#[tauri::command]
pub async fn disconnect_from_network(
    state: State<'_, AppState>,
    window: Window,
) -> Result<(), String> {
    state.network_client.lock().await.disconnect();
    
    window.emit("connection-status", ConnectionStatus::Disconnected).ok();
    
    Ok(())
}

#[tauri::command]
pub async fn get_connection_status(
    state: State<'_, AppState>,
) -> Result<ConnectionStatus, String> {
    Ok(state.worker_state.get_connection_status())
}

#[tauri::command]
pub async fn get_worker_mode(
    state: State<'_, AppState>,
) -> Result<WorkerMode, String> {
    Ok(state.worker_state.get_mode())
}

#[tauri::command]
pub async fn set_worker_available(
    available: bool,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mode = if available {
        WorkerMode::Available
    } else {
        WorkerMode::Idle
    };
    
    state.worker_state.set_mode(mode);
    
    // Notify coordinator
    state.network_client.lock().await
        .send(crate::network::messages::OutgoingMessage::StatusUpdate {
            is_available: available,
            supported_models: vec!["sdxl-turbo".to_string()],  // TODO: From state
        }).await
}

#[tauri::command]
pub async fn get_worker_stats(
    state: State<'_, AppState>,
) -> Result<WorkerStats, String> {
    Ok(state.worker_state.get_stats())
}

#[tauri::command]
pub async fn is_registered(
    state: State<'_, AppState>,
) -> Result<bool, String> {
    Ok(state.worker_state.is_registered())
}
```

---

**Create `src-tauri/src/commands/earnings.rs`:**
```rust
use tauri::State;
use serde::{Deserialize, Serialize};

use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct EarningsSummary {
    pub total_credits: u64,
    pub pending_credits: u64,
    pub available_credits: u64,
    pub session_credits: u64,
    pub total_jobs: u64,
    pub session_jobs: u64,
}

#[tauri::command]
pub async fn get_earnings_summary(
    state: State<'_, AppState>,
) -> Result<EarningsSummary, String> {
    let stats = state.worker_state.get_stats();
    
    Ok(EarningsSummary {
        total_credits: stats.total_earnings,
        pending_credits: stats.pending_earnings,
        available_credits: stats.total_earnings - stats.pending_earnings,
        session_credits: stats.session_earnings,
        total_jobs: stats.jobs_completed,
        session_jobs: stats.session_jobs,
    })
}
```

---

### Phase 6: Update App State

**Update `src-tauri/src/state.rs`:**
```rust
use std::sync::Arc;
use tokio::sync::Mutex;
use std::path::PathBuf;

use crate::services::inference_engine::InferenceEngine;
use crate::services::model_registry::ModelRegistry;
use crate::services::worker_state::WorkerState;
use crate::network::client::NetworkClient;
use crate::jobs::executor::JobExecutor;

pub struct AppState {
    pub model_registry: Arc<Mutex<ModelRegistry>>,
    pub inference_engine: Arc<InferenceEngine>,
    pub worker_state: Arc<WorkerState>,
    pub network_client: Arc<Mutex<NetworkClient>>,
    pub job_executor: Arc<JobExecutor>,
}

impl AppState {
    pub async fn new() -> Result<Self, Box<dyn std::error::Error>> {
        let app_dir = get_app_data_dir()?;
        
        // Initialize components
        let model_registry = Arc::new(Mutex::new(
            ModelRegistry::load(app_dir.join("config")).await?
        ));
        
        let inference_engine = Arc::new(
            InferenceEngine::new(app_dir.join("bin"), app_dir.join("models"))
        );
        
        let worker_state = Arc::new(
            WorkerState::new(app_dir.join("config"))
        );
        
        let job_executor = Arc::new(
            JobExecutor::new(inference_engine.clone())
        );
        
        let network_client = Arc::new(Mutex::new(
            NetworkClient::new(
                "http://localhost:8000".to_string(),  // TODO: From config
                worker_state.clone(),
                job_executor.clone(),
            )
        ));
        
        Ok(Self {
            model_registry,
            inference_engine,
            worker_state,
            network_client,
            job_executor,
        })
    }
}

fn get_app_data_dir() -> Result<PathBuf, Box<dyn std::error::Error>> {
    let dir = dirs::data_local_dir()
        .ok_or("Could not find data directory")?
        .join("GPUHive");
    
    std::fs::create_dir_all(&dir)?;
    
    Ok(dir)
}
```

---

### Phase 7: Register Commands

**Update `src-tauri/src/lib.rs`:**
```rust
mod commands;
mod services;
mod network;
mod crypto;
mod jobs;
mod state;

use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let state = tauri::async_runtime::block_on(AppState::new())
                .expect("Failed to initialize app state");
            
            app.manage(state);
            
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Existing commands
            commands::generation::start_test_generation,
            commands::generation::abort_generation,
            commands::models::get_installed_models,
            commands::models::get_active_model,
            
            // New network commands
            commands::network::register_worker,
            commands::network::connect_to_network,
            commands::network::disconnect_from_network,
            commands::network::get_connection_status,
            commands::network::get_worker_mode,
            commands::network::set_worker_available,
            commands::network::get_worker_stats,
            commands::network::is_registered,
            
            // Earnings commands
            commands::earnings::get_earnings_summary,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

---

## Frontend Integration

### TypeScript Types

**Create `src/types/network.ts`:**
```typescript
export type ConnectionStatus = 
  | 'disconnected'
  | 'connecting' 
  | 'connected'
  | 'reconnecting';

export type WorkerMode =
  | 'idle'
  | 'available'
  | 'processing'
  | 'paused'
  | 'offline';

export interface WorkerStats {
  jobsCompleted: number;
  jobsFailed: number;
  totalEarnings: number;
  pendingEarnings: number;
  sessionEarnings: number;
  sessionJobs: number;
  avgGenerationTimeMs: number;
}

export interface EarningsSummary {
  totalCredits: number;
  pendingCredits: number;
  availableCredits: number;
  sessionCredits: number;
  totalJobs: number;
  sessionJobs: number;
}
```

### React Hook

**Create `src/hooks/useNetwork.ts`:**
```typescript
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useState, useEffect, useCallback } from 'react';
import type { ConnectionStatus, WorkerMode, WorkerStats } from '../types/network';

export function useNetwork() {
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [workerMode, setWorkerMode] = useState<WorkerMode>('offline');
  const [stats, setStats] = useState<WorkerStats | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);

  // Check registration status on mount
  useEffect(() => {
    invoke<boolean>('is_registered').then(setIsRegistered);
  }, []);

  // Listen for status changes
  useEffect(() => {
    const unlisten = listen<ConnectionStatus>('connection-status', (event) => {
      setConnectionStatus(event.payload);
    });

    return () => {
      unlisten.then(fn => fn());
    };
  }, []);

  // Poll stats when connected
  useEffect(() => {
    if (connectionStatus !== 'connected') return;

    const interval = setInterval(async () => {
      const [mode, workerStats] = await Promise.all([
        invoke<WorkerMode>('get_worker_mode'),
        invoke<WorkerStats>('get_worker_stats'),
      ]);
      setWorkerMode(mode);
      setStats(workerStats);
    }, 5000);

    return () => clearInterval(interval);
  }, [connectionStatus]);

  const register = useCallback(async (
    gpuName: string,
    gpuVramMb: number,
    supportedModels: string[],
  ) => {
    await invoke('register_worker', {
      gpuName,
      gpuVramMb,
      supportedModels,
    });
    setIsRegistered(true);
  }, []);

  const connect = useCallback(async () => {
    setConnectionStatus('connecting');
    await invoke('connect_to_network');
  }, []);

  const disconnect = useCallback(async () => {
    await invoke('disconnect_from_network');
  }, []);

  const setAvailable = useCallback(async (available: boolean) => {
    await invoke('set_worker_available', { available });
    setWorkerMode(available ? 'available' : 'idle');
  }, []);

  return {
    connectionStatus,
    workerMode,
    stats,
    isRegistered,
    register,
    connect,
    disconnect,
    setAvailable,
  };
}
```

---

## Testing Checklist

### Phase 1: Crypto
- [ ] Key generation works
- [ ] Encryption/decryption roundtrip works
- [ ] Can derive shared secret from known keys

### Phase 2: HTTP Client
- [ ] Registration endpoint works
- [ ] Job accept/complete endpoints work
- [ ] Payload fetch works

### Phase 3: WebSocket
- [ ] Connection establishes
- [ ] Heartbeat sends/receives
- [ ] Reconnection works

### Phase 4: Job Execution
- [ ] Can receive job assignment
- [ ] Can decrypt prompt
- [ ] Can run inference
- [ ] Can encrypt result
- [ ] Can send result to developer

### Phase 5: Integration
- [ ] Full flow: register → connect → receive job → execute → report
- [ ] UI shows correct status
- [ ] Earnings update correctly

---

## Quick Start

```bash
# 1. Make sure coordinator is running
cd coordinator && docker-compose up -d && uvicorn app.main:app --reload

# 2. Build and run Tauri app
cd gpu-hive-app
npm run tauri dev

# 3. In the app:
#    - Register as worker
#    - Connect to network
#    - Set available = true
#    - Wait for jobs!
```
