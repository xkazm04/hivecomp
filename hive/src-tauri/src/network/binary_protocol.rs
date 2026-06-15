//! Binary P2P Protocol for WebRTC DataChannel communication.
//!
//! Implements the binary message format from the P2P Image Exchange Design Document.
//! All messages use a binary envelope for efficient transfer.
//!
//! ## Wire Format
//!
//! ```text
//! ┌─────────────────────────────────────────────────────────────┐
//! │                     MESSAGE ENVELOPE                         │
//! ├─────────────────────────────────────────────────────────────┤
//! │  Byte 0     │  Message Type (1 byte)                        │
//! │  Byte 1-4   │  Sequence Number (4 bytes, big-endian)        │
//! │  Byte 5-8   │  Payload Length (4 bytes, big-endian)         │
//! │  Byte 9-N   │  Payload (variable)                           │
//! └─────────────────────────────────────────────────────────────┘
//! ```

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use thiserror::Error;

/// Protocol version.
pub const PROTOCOL_VERSION: &str = "1.0";

/// Header size: type (1) + sequence (4) + payload length (4) = 9 bytes.
pub const HEADER_SIZE: usize = 9;

/// Maximum chunk size for binary data (64KB).
pub const MAX_CHUNK_SIZE: usize = 65536;

/// Maximum number of chunks allowed in a single reassembly stream.
/// Bounds peak reassembler memory to MAX_TOTAL_CHUNKS * MAX_CHUNK_SIZE (= 256 MiB).
pub const MAX_TOTAL_CHUNKS: u32 = 4096;

/// Message type identifiers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum MessageType {
    // Control messages (JSON payload)
    Handshake = 0x01,
    HandshakeAck = 0x02,
    Progress = 0x03,
    Error = 0x04,
    Complete = 0x05,
    Abort = 0x06,

    // Data messages (binary payload)
    PromptChunk = 0x10,
    PromptEnd = 0x11,
    ImageChunk = 0x20,
    ImageEnd = 0x21,
}

impl TryFrom<u8> for MessageType {
    type Error = ProtocolError;

    fn try_from(value: u8) -> Result<Self, ProtocolError> {
        match value {
            0x01 => Ok(MessageType::Handshake),
            0x02 => Ok(MessageType::HandshakeAck),
            0x03 => Ok(MessageType::Progress),
            0x04 => Ok(MessageType::Error),
            0x05 => Ok(MessageType::Complete),
            0x06 => Ok(MessageType::Abort),
            0x10 => Ok(MessageType::PromptChunk),
            0x11 => Ok(MessageType::PromptEnd),
            0x20 => Ok(MessageType::ImageChunk),
            0x21 => Ok(MessageType::ImageEnd),
            _ => Err(ProtocolError::UnknownMessageType(value)),
        }
    }
}

/// Error codes for P2P communication.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u16)]
pub enum ErrorCode {
    // Handshake errors (1000-1099)
    HandshakeFailed = 1001,
    DecryptionFailed = 1002,
    HashMismatch = 1003,
    VersionMismatch = 1004,
    CipherUnsupported = 1005,

    // Inference errors (2000-2099)
    InferenceFailed = 2001,
    ModelNotFound = 2002,
    OutOfMemory = 2003,
    PromptTooLong = 2004,

    // Connection errors (3000-3099)
    Timeout = 3001,
    ConnectionLost = 3002,
    DatachannelFailed = 3003,

    // Transfer errors (4000-4099)
    ChunkMissing = 4001,
    TransferAborted = 4002,
}

/// Protocol errors.
#[derive(Debug, Error)]
pub enum ProtocolError {
    #[error("Message too short: {0} bytes")]
    MessageTooShort(usize),

    #[error("Incomplete message: expected {expected}, got {actual}")]
    IncompleteMessage { expected: usize, actual: usize },

    #[error("Unknown message type: 0x{0:02x}")]
    UnknownMessageType(u8),

    #[error("JSON error: {0}")]
    JsonError(#[from] serde_json::Error),

    #[error("Invalid payload: {0}")]
    InvalidPayload(String),
}

/// Binary message envelope.
#[derive(Debug, Clone)]
pub struct MessageEnvelope {
    pub msg_type: MessageType,
    pub sequence: u32,
    pub payload: Vec<u8>,
}

impl MessageEnvelope {
    /// Create a new message envelope.
    pub fn new(msg_type: MessageType, sequence: u32, payload: Vec<u8>) -> Self {
        Self {
            msg_type,
            sequence,
            payload,
        }
    }

    /// Encode the envelope to binary format.
    pub fn encode(&self) -> Vec<u8> {
        let mut buffer = Vec::with_capacity(HEADER_SIZE + self.payload.len());

        // Type (1 byte)
        buffer.push(self.msg_type as u8);

        // Sequence (4 bytes, big-endian)
        buffer.extend_from_slice(&self.sequence.to_be_bytes());

        // Payload length (4 bytes, big-endian)
        buffer.extend_from_slice(&(self.payload.len() as u32).to_be_bytes());

        // Payload
        buffer.extend_from_slice(&self.payload);

        buffer
    }

    /// Decode a message envelope from binary data.
    pub fn decode(data: &[u8]) -> Result<Self, ProtocolError> {
        if data.len() < HEADER_SIZE {
            return Err(ProtocolError::MessageTooShort(data.len()));
        }

        let msg_type = MessageType::try_from(data[0])?;
        let sequence = u32::from_be_bytes([data[1], data[2], data[3], data[4]]);
        let payload_len = u32::from_be_bytes([data[5], data[6], data[7], data[8]]) as usize;

        let expected_len = HEADER_SIZE + payload_len;
        if data.len() < expected_len {
            return Err(ProtocolError::IncompleteMessage {
                expected: expected_len,
                actual: data.len(),
            });
        }

        let payload = data[HEADER_SIZE..HEADER_SIZE + payload_len].to_vec();

        Ok(Self {
            msg_type,
            sequence,
            payload,
        })
    }
}

/// Handshake payload (JSON).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HandshakePayload {
    pub version: String,
    pub job_id: String,
    pub pubkey: String,
    pub supported_ciphers: Vec<String>,
}

/// Handshake acknowledgment payload (JSON).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HandshakeAckPayload {
    pub version: String,
    pub job_id: String,
    pub pubkey: String,
    pub selected_cipher: String,
    pub ready: bool,
}

/// Progress update payload (JSON).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgressPayload {
    pub stage: String, // "loading", "generating", "decoding"
    #[serde(skip_serializing_if = "Option::is_none")]
    pub current_step: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_steps: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub eta_seconds: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// Error payload (JSON).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ErrorPayload {
    pub code: u16,
    pub message: String,
    pub recoverable: bool,
}

/// Complete payload (JSON).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompletePayload {
    pub status: String, // "received", "verified", "failed"
    pub hash_verified: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Prompt end metadata (JSON).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromptEndPayload {
    pub total_chunks: u32,
    pub nonce: String,
    pub hash: String,
}

/// Image end metadata (JSON).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageEndPayload {
    pub total_size: u64,
    pub total_chunks: u32,
    pub nonce: String,
    pub hash: String,
    pub generation_time_ms: u64,
    pub seed_used: i64,
}

/// Encode a JSON payload into a message envelope.
pub fn encode_json_message<T: Serialize>(
    msg_type: MessageType,
    sequence: u32,
    data: &T,
) -> Result<Vec<u8>, ProtocolError> {
    let json = serde_json::to_vec(data)?;
    let envelope = MessageEnvelope::new(msg_type, sequence, json);
    Ok(envelope.encode())
}

/// Decode a JSON payload from a message envelope.
pub fn decode_json_payload<T: for<'de> Deserialize<'de>>(
    envelope: &MessageEnvelope,
) -> Result<T, ProtocolError> {
    let payload: T = serde_json::from_slice(&envelope.payload)?;
    Ok(payload)
}

/// Chunk iterator for splitting data into transmission chunks.
pub struct ChunkIterator<'a> {
    data: &'a [u8],
    chunk_size: usize,
    position: usize,
    index: u32,
}

impl<'a> ChunkIterator<'a> {
    pub fn new(data: &'a [u8], chunk_size: usize) -> Self {
        Self {
            data,
            chunk_size,
            position: 0,
            index: 0,
        }
    }

    pub fn total_chunks(&self) -> u32 {
        ((self.data.len() + self.chunk_size - 1) / self.chunk_size) as u32
    }
}

/// A single chunk from the iterator.
#[derive(Debug)]
pub struct Chunk<'a> {
    pub data: &'a [u8],
    pub index: u32,
    pub is_last: bool,
}

impl<'a> Iterator for ChunkIterator<'a> {
    type Item = Chunk<'a>;

    fn next(&mut self) -> Option<Self::Item> {
        if self.position >= self.data.len() {
            return None;
        }

        let end = std::cmp::min(self.position + self.chunk_size, self.data.len());
        let chunk = &self.data[self.position..end];
        let is_last = end >= self.data.len();
        let index = self.index;

        self.position = end;
        self.index += 1;

        Some(Chunk {
            data: chunk,
            index,
            is_last,
        })
    }
}

/// Chunk reassembler for receiving chunked data.
#[derive(Debug)]
pub struct ChunkReassembler {
    chunks: std::collections::HashMap<u32, Vec<u8>>,
    expected_total: Option<u32>,
    total_bytes: usize,
}

impl ChunkReassembler {
    pub fn new() -> Self {
        Self {
            chunks: std::collections::HashMap::new(),
            expected_total: None,
            total_bytes: 0,
        }
    }

    /// Add a chunk to the reassembler.
    ///
    /// Rejects chunks until `set_expected_total` has been called, refuses indices
    /// at or beyond the declared total, refuses oversized payloads, and refuses
    /// duplicate indices. Together these guarantee peak memory is bounded by
    /// `expected_total * MAX_CHUNK_SIZE`.
    pub fn add_chunk(&mut self, index: u32, data: Vec<u8>) -> Result<(), ProtocolError> {
        let expected = self.expected_total.ok_or_else(|| {
            ProtocolError::InvalidPayload(
                "Cannot add chunk before expected_total is set".into(),
            )
        })?;

        if index >= expected {
            return Err(ProtocolError::InvalidPayload(format!(
                "Chunk index {} out of bounds (expected_total={})",
                index, expected
            )));
        }

        if data.len() > MAX_CHUNK_SIZE {
            return Err(ProtocolError::InvalidPayload(format!(
                "Chunk size {} exceeds MAX_CHUNK_SIZE {}",
                data.len(),
                MAX_CHUNK_SIZE
            )));
        }

        if self.chunks.contains_key(&index) {
            return Err(ProtocolError::InvalidPayload(format!(
                "Duplicate chunk at index {}",
                index
            )));
        }

        self.total_bytes += data.len();
        self.chunks.insert(index, data);
        Ok(())
    }

    /// Set the expected total number of chunks.
    ///
    /// Rejects values exceeding `MAX_TOTAL_CHUNKS` and refuses to overwrite a
    /// previously-set total with a different value. Must be called before
    /// `add_chunk`.
    pub fn set_expected_total(&mut self, total: u32) -> Result<(), ProtocolError> {
        if total > MAX_TOTAL_CHUNKS {
            return Err(ProtocolError::InvalidPayload(format!(
                "Expected total {} exceeds MAX_TOTAL_CHUNKS {}",
                total, MAX_TOTAL_CHUNKS
            )));
        }

        if let Some(existing) = self.expected_total {
            if existing != total {
                return Err(ProtocolError::InvalidPayload(format!(
                    "Expected total already set to {}, cannot change to {}",
                    existing, total
                )));
            }
            return Ok(());
        }

        self.expected_total = Some(total);
        Ok(())
    }

    /// Get the number of chunks received.
    pub fn received_count(&self) -> u32 {
        self.chunks.len() as u32
    }

    /// Get the total bytes received.
    pub fn total_bytes(&self) -> usize {
        self.total_bytes
    }

    /// Check if all chunks have been received.
    pub fn is_complete(&self) -> bool {
        match self.expected_total {
            Some(total) => self.chunks.len() as u32 == total,
            None => false,
        }
    }

    /// Reassemble all chunks into a single buffer.
    ///
    /// Returns an error if chunks are missing.
    pub fn reassemble(self) -> Result<Vec<u8>, ProtocolError> {
        let total = self
            .expected_total
            .ok_or_else(|| ProtocolError::InvalidPayload("Expected total not set".into()))?;

        if self.chunks.len() as u32 != total {
            return Err(ProtocolError::InvalidPayload(format!(
                "Missing chunks: got {}, expected {}",
                self.chunks.len(),
                total
            )));
        }

        let mut result = Vec::with_capacity(self.total_bytes);

        for i in 0..total {
            let chunk = self
                .chunks
                .get(&i)
                .ok_or_else(|| ProtocolError::InvalidPayload(format!("Missing chunk at index {}", i)))?;
            result.extend_from_slice(chunk);
        }

        Ok(result)
    }

    /// Clear all chunks.
    pub fn clear(&mut self) {
        self.chunks.clear();
        self.expected_total = None;
        self.total_bytes = 0;
    }
}

impl Default for ChunkReassembler {
    fn default() -> Self {
        Self::new()
    }
}

/// Compute SHA-256 hash of data.
pub fn compute_hash(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    let result = hasher.finalize();
    format!("sha256:{:x}", result)
}

/// Verify hash matches data.
pub fn verify_hash(data: &[u8], expected_hash: &str) -> bool {
    let computed = compute_hash(data);
    computed == expected_hash
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encode_decode_envelope() {
        let payload = b"test payload".to_vec();
        let envelope = MessageEnvelope::new(MessageType::Progress, 42, payload.clone());

        let encoded = envelope.encode();
        let decoded = MessageEnvelope::decode(&encoded).unwrap();

        assert_eq!(decoded.msg_type, MessageType::Progress);
        assert_eq!(decoded.sequence, 42);
        assert_eq!(decoded.payload, payload);
    }

    #[test]
    fn test_message_type_round_trip() {
        let types = [
            MessageType::Handshake,
            MessageType::HandshakeAck,
            MessageType::Progress,
            MessageType::Error,
            MessageType::Complete,
            MessageType::Abort,
            MessageType::PromptChunk,
            MessageType::PromptEnd,
            MessageType::ImageChunk,
            MessageType::ImageEnd,
        ];

        for msg_type in types {
            let envelope = MessageEnvelope::new(msg_type, 0, vec![]);
            let encoded = envelope.encode();
            let decoded = MessageEnvelope::decode(&encoded).unwrap();
            assert_eq!(decoded.msg_type, msg_type);
        }
    }

    #[test]
    fn test_json_encoding() {
        let progress = ProgressPayload {
            stage: "generating".into(),
            current_step: Some(10),
            total_steps: Some(20),
            eta_seconds: Some(15),
            message: None,
        };

        let encoded = encode_json_message(MessageType::Progress, 1, &progress).unwrap();
        let decoded = MessageEnvelope::decode(&encoded).unwrap();
        let payload: ProgressPayload = decode_json_payload(&decoded).unwrap();

        assert_eq!(payload.stage, "generating");
        assert_eq!(payload.current_step, Some(10));
    }

    #[test]
    fn test_chunk_iterator() {
        let data: Vec<u8> = (0..100).collect();
        let chunks: Vec<_> = ChunkIterator::new(&data, 30).collect();

        assert_eq!(chunks.len(), 4);
        assert_eq!(chunks[0].index, 0);
        assert_eq!(chunks[0].data.len(), 30);
        assert!(!chunks[0].is_last);
        assert_eq!(chunks[3].index, 3);
        assert_eq!(chunks[3].data.len(), 10);
        assert!(chunks[3].is_last);
    }

    #[test]
    fn test_chunk_reassembler() {
        let original: Vec<u8> = (0..100).collect();
        let chunks: Vec<_> = ChunkIterator::new(&original, 30).collect();

        let mut reassembler = ChunkReassembler::new();
        reassembler.set_expected_total(4).unwrap();

        // Add chunks out of order
        reassembler.add_chunk(2, chunks[2].data.to_vec()).unwrap();
        reassembler.add_chunk(0, chunks[0].data.to_vec()).unwrap();
        reassembler.add_chunk(3, chunks[3].data.to_vec()).unwrap();
        reassembler.add_chunk(1, chunks[1].data.to_vec()).unwrap();

        assert!(reassembler.is_complete());

        let result = reassembler.reassemble().unwrap();
        assert_eq!(result, original);
    }

    #[test]
    fn test_chunk_reassembler_rejects_chunk_before_total() {
        let mut reassembler = ChunkReassembler::new();
        let result = reassembler.add_chunk(0, vec![1, 2, 3]);
        assert!(result.is_err());
        assert_eq!(reassembler.received_count(), 0);
        assert_eq!(reassembler.total_bytes(), 0);
    }

    #[test]
    fn test_chunk_reassembler_rejects_index_out_of_bounds() {
        let mut reassembler = ChunkReassembler::new();
        reassembler.set_expected_total(4).unwrap();

        // index == expected_total is out of bounds
        assert!(reassembler.add_chunk(4, vec![1, 2, 3]).is_err());
        // far-out sparse index would balloon a HashMap without this check
        assert!(reassembler.add_chunk(1_000_000, vec![1, 2, 3]).is_err());
        assert_eq!(reassembler.received_count(), 0);
        assert_eq!(reassembler.total_bytes(), 0);
    }

    #[test]
    fn test_chunk_reassembler_rejects_oversized_chunk() {
        let mut reassembler = ChunkReassembler::new();
        reassembler.set_expected_total(2).unwrap();

        let oversized = vec![0u8; MAX_CHUNK_SIZE + 1];
        assert!(reassembler.add_chunk(0, oversized).is_err());
        assert_eq!(reassembler.total_bytes(), 0);
    }

    #[test]
    fn test_chunk_reassembler_rejects_duplicate_index() {
        let mut reassembler = ChunkReassembler::new();
        reassembler.set_expected_total(2).unwrap();
        reassembler.add_chunk(0, vec![1, 2, 3]).unwrap();

        // duplicate must be rejected and must not double-count total_bytes
        assert!(reassembler.add_chunk(0, vec![4, 5, 6, 7]).is_err());
        assert_eq!(reassembler.received_count(), 1);
        assert_eq!(reassembler.total_bytes(), 3);
    }

    #[test]
    fn test_chunk_reassembler_rejects_huge_expected_total() {
        let mut reassembler = ChunkReassembler::new();
        assert!(reassembler.set_expected_total(MAX_TOTAL_CHUNKS + 1).is_err());
        assert!(reassembler.set_expected_total(u32::MAX).is_err());
    }

    #[test]
    fn test_chunk_reassembler_memory_bound() {
        // Even when an attacker tries to flood with chunks, total memory is bounded
        // by expected_total * MAX_CHUNK_SIZE.
        let mut reassembler = ChunkReassembler::new();
        reassembler.set_expected_total(4).unwrap();
        for i in 0..4 {
            reassembler.add_chunk(i, vec![0u8; 32]).unwrap();
        }
        // attempts beyond the expected window are refused
        assert!(reassembler.add_chunk(4, vec![0u8; 32]).is_err());
        assert!(reassembler.add_chunk(u32::MAX, vec![0u8; 32]).is_err());

        assert!(reassembler.is_complete());
        assert!(reassembler.total_bytes() <= 4 * MAX_CHUNK_SIZE);
    }

    #[test]
    fn test_hash_computation() {
        let data = b"hello world";
        let hash = compute_hash(data);
        assert!(hash.starts_with("sha256:"));
        assert!(verify_hash(data, &hash));
        assert!(!verify_hash(b"different data", &hash));
    }
}
