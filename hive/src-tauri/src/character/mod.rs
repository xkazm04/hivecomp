//! Character consistency module for IP-Adapter-FaceID integration.
//!
//! This module handles:
//! - Decoding base64 character DNA embeddings
//! - Validating embedding dimensions
//! - Saving embeddings to temporary files for inference
//! - Providing IP-Adapter parameters for consistent character generation

use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::io::Write;
use std::path::PathBuf;
use tempfile::NamedTempFile;
use thiserror::Error;
use tracing::{info, warn};

use crate::network::messages::CharacterDNA;

/// Expected face embedding dimensions (InsightFace antelopev2)
pub const FACE_EMBEDDING_DIM: usize = 512;
/// Expected face embedding bytes (512 * 4 bytes per float32)
pub const FACE_EMBEDDING_BYTES: usize = FACE_EMBEDDING_DIM * 4;

/// Expected style embedding dimensions (CLIP ViT-L/14)
pub const STYLE_EMBEDDING_DIM: usize = 768;
/// Expected style embedding bytes (768 * 4 bytes per float32)
pub const STYLE_EMBEDDING_BYTES: usize = STYLE_EMBEDDING_DIM * 4;

/// Errors that can occur during character DNA processing
#[derive(Error, Debug)]
pub enum CharacterError {
    #[error("Invalid base64 encoding: {0}")]
    Base64Error(String),

    #[error("Invalid face embedding size: expected {expected} bytes, got {actual}")]
    InvalidFaceEmbeddingSize { expected: usize, actual: usize },

    #[error("Invalid style embedding size: expected {expected} bytes, got {actual}")]
    InvalidStyleEmbeddingSize { expected: usize, actual: usize },

    #[error("Failed to create temp file: {0}")]
    TempFileError(String),

    #[error("Failed to write embedding: {0}")]
    WriteError(String),

    #[error("Unsupported DNA version: {0}")]
    UnsupportedVersion(String),
}

/// Decoded and validated character DNA ready for inference
#[derive(Debug, Clone)]
pub struct DecodedCharacterDNA {
    /// Character ID for tracking
    pub character_id: String,
    /// Face embedding as raw float32 bytes
    pub face_embedding: Vec<u8>,
    /// Face embedding as float32 values
    pub face_embedding_floats: Vec<f32>,
    /// Optional style embedding as raw bytes
    pub style_embedding: Option<Vec<u8>>,
    /// Optional style embedding as float32 values
    pub style_embedding_floats: Option<Vec<f32>>,
    /// Character weight (0.0-1.0)
    pub weight: f32,
}

impl DecodedCharacterDNA {
    /// Decode and validate character DNA from the network message
    pub fn from_dna(dna: &CharacterDNA, weight: Option<f32>) -> Result<Self, CharacterError> {
        // Check version compatibility
        if !dna.version.starts_with("1.") {
            return Err(CharacterError::UnsupportedVersion(dna.version.clone()));
        }

        // Decode face embedding
        let face_bytes = STANDARD
            .decode(&dna.face_embedding)
            .map_err(|e| CharacterError::Base64Error(e.to_string()))?;

        // Validate face embedding size
        if face_bytes.len() != FACE_EMBEDDING_BYTES {
            return Err(CharacterError::InvalidFaceEmbeddingSize {
                expected: FACE_EMBEDDING_BYTES,
                actual: face_bytes.len(),
            });
        }

        // Convert to float32 array
        let face_floats = bytes_to_floats(&face_bytes);

        // Decode style embedding if present
        let (style_bytes, style_floats) = if let Some(ref style_b64) = dna.style_embedding {
            let bytes = STANDARD
                .decode(style_b64)
                .map_err(|e| CharacterError::Base64Error(e.to_string()))?;

            if bytes.len() != STYLE_EMBEDDING_BYTES {
                return Err(CharacterError::InvalidStyleEmbeddingSize {
                    expected: STYLE_EMBEDDING_BYTES,
                    actual: bytes.len(),
                });
            }

            let floats = bytes_to_floats(&bytes);
            (Some(bytes), Some(floats))
        } else {
            (None, None)
        };

        // Clamp weight to valid range
        let effective_weight = weight.unwrap_or(0.85).clamp(0.0, 1.0);

        info!(
            "Decoded character DNA: id={}, face_dim={}, style_dim={:?}, weight={:.2}",
            dna.character_id,
            face_floats.len(),
            style_floats.as_ref().map(|s| s.len()),
            effective_weight
        );

        Ok(Self {
            character_id: dna.character_id.clone(),
            face_embedding: face_bytes,
            face_embedding_floats: face_floats,
            style_embedding: style_bytes,
            style_embedding_floats: style_floats,
            weight: effective_weight,
        })
    }

    /// Save face embedding to a temporary file (numpy .npy format)
    ///
    /// The file is created in the system temp directory and will be
    /// automatically cleaned up when the returned handle is dropped.
    pub fn save_face_embedding_to_temp(&self) -> Result<TempEmbeddingFile, CharacterError> {
        let mut temp_file = NamedTempFile::new()
            .map_err(|e| CharacterError::TempFileError(e.to_string()))?;

        // Write as raw float32 binary (not numpy format for simplicity)
        // sd.cpp/IP-Adapter implementations can read raw binary directly
        temp_file
            .write_all(&self.face_embedding)
            .map_err(|e| CharacterError::WriteError(e.to_string()))?;

        temp_file
            .flush()
            .map_err(|e| CharacterError::WriteError(e.to_string()))?;

        info!(
            "Saved face embedding to temp file: {:?}",
            temp_file.path()
        );

        Ok(TempEmbeddingFile {
            file: temp_file,
            embedding_type: EmbeddingType::Face,
        })
    }

    /// Save style embedding to a temporary file
    pub fn save_style_embedding_to_temp(&self) -> Result<Option<TempEmbeddingFile>, CharacterError> {
        if self.style_embedding.is_none() {
            return Ok(None);
        }

        let style_bytes = self.style_embedding.as_ref().unwrap();

        let mut temp_file = NamedTempFile::new()
            .map_err(|e| CharacterError::TempFileError(e.to_string()))?;

        temp_file
            .write_all(style_bytes)
            .map_err(|e| CharacterError::WriteError(e.to_string()))?;

        temp_file
            .flush()
            .map_err(|e| CharacterError::WriteError(e.to_string()))?;

        info!(
            "Saved style embedding to temp file: {:?}",
            temp_file.path()
        );

        Ok(Some(TempEmbeddingFile {
            file: temp_file,
            embedding_type: EmbeddingType::Style,
        }))
    }

    /// Get IP-Adapter command line arguments for sd.cpp
    ///
    /// Returns arguments to pass to sd.cpp for IP-Adapter-FaceID.
    /// Note: Actual argument format depends on sd.cpp version and IP-Adapter support.
    pub fn get_ip_adapter_args(&self, face_embedding_path: &PathBuf) -> Vec<String> {
        vec![
            "--ip-adapter-face".to_string(),
            face_embedding_path.to_string_lossy().to_string(),
            "--ip-adapter-weight".to_string(),
            format!("{:.2}", self.weight),
        ]
    }
}

/// Type of embedding stored in a temp file
#[derive(Debug, Clone, Copy)]
pub enum EmbeddingType {
    Face,
    Style,
}

/// Handle to a temporary embedding file
///
/// The file is automatically cleaned up when this handle is dropped.
pub struct TempEmbeddingFile {
    file: NamedTempFile,
    embedding_type: EmbeddingType,
}

impl TempEmbeddingFile {
    /// Get the path to the temporary file
    pub fn path(&self) -> PathBuf {
        self.file.path().to_path_buf()
    }

    /// Get the embedding type
    pub fn embedding_type(&self) -> EmbeddingType {
        self.embedding_type
    }

    /// Keep the file (don't delete on drop) and return the path
    ///
    /// Use this if you need the file to persist after this handle is dropped.
    /// The caller is responsible for cleaning up the file.
    pub fn persist(self) -> Result<PathBuf, CharacterError> {
        let (_, path) = self
            .file
            .keep()
            .map_err(|e| CharacterError::TempFileError(e.to_string()))?;
        Ok(path)
    }
}

/// Convert raw bytes to float32 array (little-endian)
fn bytes_to_floats(bytes: &[u8]) -> Vec<f32> {
    bytes
        .chunks_exact(4)
        .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
        .collect()
}

/// Convert float32 array to raw bytes (little-endian)
#[allow(dead_code)]
fn floats_to_bytes(floats: &[f32]) -> Vec<u8> {
    floats
        .iter()
        .flat_map(|f| f.to_le_bytes())
        .collect()
}

/// Validate that a face embedding has reasonable values
///
/// Face embeddings from InsightFace are typically L2-normalized vectors.
pub fn validate_face_embedding(floats: &[f32]) -> bool {
    if floats.len() != FACE_EMBEDDING_DIM {
        warn!(
            "Invalid face embedding dimension: expected {}, got {}",
            FACE_EMBEDDING_DIM,
            floats.len()
        );
        return false;
    }

    // Check for NaN or Inf values
    if floats.iter().any(|f| f.is_nan() || f.is_infinite()) {
        warn!("Face embedding contains NaN or Inf values");
        return false;
    }

    // Check L2 norm is approximately 1.0 (normalized)
    let l2_norm: f32 = floats.iter().map(|x| x * x).sum::<f32>().sqrt();
    if (l2_norm - 1.0).abs() > 0.1 {
        warn!(
            "Face embedding L2 norm is {:.4}, expected ~1.0 (may not be normalized)",
            l2_norm
        );
        // This is a warning, not an error - some embeddings may not be normalized
    }

    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn create_test_dna() -> CharacterDNA {
        // Create a mock face embedding (512 floats = 2048 bytes)
        let face_floats: Vec<f32> = (0..512).map(|i| (i as f32) / 512.0).collect();
        let face_bytes: Vec<u8> = floats_to_bytes(&face_floats);
        let face_b64 = STANDARD.encode(&face_bytes);

        CharacterDNA {
            character_id: "test-char-1".to_string(),
            version: "1.0".to_string(),
            face_embedding: face_b64,
            style_embedding: None,
            pose_data: None,
            extra_data: None,
        }
    }

    #[test]
    fn test_decode_character_dna() {
        let dna = create_test_dna();
        let decoded = DecodedCharacterDNA::from_dna(&dna, Some(0.85)).unwrap();

        assert_eq!(decoded.character_id, "test-char-1");
        assert_eq!(decoded.face_embedding_floats.len(), FACE_EMBEDDING_DIM);
        assert!((decoded.weight - 0.85).abs() < 0.001);
        assert!(decoded.style_embedding.is_none());
    }

    #[test]
    fn test_invalid_face_embedding_size() {
        let face_bytes = vec![0u8; 100]; // Too small
        let face_b64 = STANDARD.encode(&face_bytes);

        let dna = CharacterDNA {
            character_id: "test".to_string(),
            version: "1.0".to_string(),
            face_embedding: face_b64,
            style_embedding: None,
            pose_data: None,
            extra_data: None,
        };

        let result = DecodedCharacterDNA::from_dna(&dna, None);
        assert!(matches!(
            result,
            Err(CharacterError::InvalidFaceEmbeddingSize { .. })
        ));
    }

    #[test]
    fn test_unsupported_version() {
        let mut dna = create_test_dna();
        dna.version = "2.0".to_string();

        let result = DecodedCharacterDNA::from_dna(&dna, None);
        assert!(matches!(
            result,
            Err(CharacterError::UnsupportedVersion(_))
        ));
    }

    #[test]
    fn test_bytes_to_floats_roundtrip() {
        let original: Vec<f32> = vec![1.0, 2.5, -3.14, 0.0];
        let bytes = floats_to_bytes(&original);
        let recovered = bytes_to_floats(&bytes);

        assert_eq!(original, recovered);
    }

    #[test]
    fn test_validate_face_embedding() {
        // Valid normalized embedding
        let mut valid: Vec<f32> = vec![0.0; 512];
        valid[0] = 1.0; // L2 norm = 1.0
        assert!(validate_face_embedding(&valid));

        // Wrong size
        let wrong_size: Vec<f32> = vec![0.0; 256];
        assert!(!validate_face_embedding(&wrong_size));

        // Contains NaN
        let mut with_nan: Vec<f32> = vec![0.0; 512];
        with_nan[0] = f32::NAN;
        assert!(!validate_face_embedding(&with_nan));
    }

    #[test]
    fn test_weight_clamping() {
        let dna = create_test_dna();

        // Test high weight clamping
        let decoded = DecodedCharacterDNA::from_dna(&dna, Some(1.5)).unwrap();
        assert!((decoded.weight - 1.0).abs() < 0.001);

        // Test low weight clamping
        let decoded = DecodedCharacterDNA::from_dna(&dna, Some(-0.5)).unwrap();
        assert!(decoded.weight.abs() < 0.001);

        // Test default weight
        let decoded = DecodedCharacterDNA::from_dna(&dna, None).unwrap();
        assert!((decoded.weight - 0.85).abs() < 0.001);
    }

    #[test]
    fn test_save_to_temp_file() {
        let dna = create_test_dna();
        let decoded = DecodedCharacterDNA::from_dna(&dna, None).unwrap();

        let temp_file = decoded.save_face_embedding_to_temp().unwrap();
        assert!(temp_file.path().exists());

        // Read back and verify
        let read_bytes = std::fs::read(temp_file.path()).unwrap();
        assert_eq!(read_bytes.len(), FACE_EMBEDDING_BYTES);
    }
}
