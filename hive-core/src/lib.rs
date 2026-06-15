//! Shared core library for GPU Hive workers.
//!
//! This crate contains platform-independent logic shared between the Tauri desktop
//! app (`hive/src-tauri`) and headless worker binaries (`hive-headless`).
//!
//! # Modules
//!
//! - **crypto**: E2E encryption (X25519 key exchange + XChaCha20-Poly1305) and
//!   Ed25519 signature verification.
//! - **events**: The `WorkerEventEmitter` trait and event payload types. Desktop
//!   apps implement this via Tauri's `AppHandle::emit`, headless workers log events.
//! - **jobs**: Model configuration and generation parameters.

pub mod crypto;
pub mod events;
pub mod jobs;
