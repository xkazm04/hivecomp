# P2P Image Exchange Architecture — Design Document

## Executive Summary

This document defines the architecture for **true peer-to-peer image exchange** between Developers and Workers in GPU Hive. The goal is to eliminate the Coordinator server from all data transfer, using it **exclusively for state management and signaling**.

### Current State
- Images theoretically bypass Coordinator via direct HTTPS
- Requires Developer to expose HTTP endpoint (`payload_url`, `result_url`)
- NAT traversal falls back to Coordinator relay
- No real-time streaming capability

### Target State
- **WebRTC DataChannels** for all prompt/image transfer
- **Coordinator provides signaling only** (SDP exchange, ICE candidates)
- **STUN/TURN** for NAT traversal (no Coordinator bandwidth)
- **Real-time progress streaming** to Tauri UI
- **Full E2E encryption** maintained

### Benefits
| Aspect | Current | Proposed |
|--------|---------|----------|
| Developer endpoint requirement | Must expose HTTP | No exposure needed |
| NAT traversal | Coordinator relay fallback | STUN/TURN (dedicated) |
| Coordinator bandwidth | Potential relay traffic | Zero data traffic |
| Real-time updates | Polling/webhook | Streaming via DataChannel |
| Connection latency | New TCP per transfer | Persistent DataChannel |

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         P2P IMAGE EXCHANGE ARCHITECTURE                          │
├─────────────────────────────────────────────────────────────────────────────────┤
│                                                                                  │
│    DEVELOPER                     COORDINATOR                     WORKER          │
│    (SDK/API)                     (FastAPI)                       (Tauri App)     │
│                                                                                  │
│   ┌─────────────┐              ┌─────────────┐              ┌─────────────┐     │
│   │             │   Signaling  │             │   Signaling  │             │     │
│   │  WebRTC     │◄────────────►│  Signaling  │◄────────────►│  WebRTC     │     │
│   │  Client     │   (WS/REST)  │  Server     │  (WebSocket) │  Client     │     │
│   │             │              │             │              │             │     │
│   └──────┬──────┘              └─────────────┘              └──────┬──────┘     │
│          │                                                         │            │
│          │                    ┌─────────────┐                      │            │
│          │                    │ STUN/TURN   │                      │            │
│          └────────────────────│ Servers     │──────────────────────┘            │
│                               │ (ICE)       │                                   │
│                               └─────────────┘                                   │
│                                      │                                          │
│                                      ▼                                          │
│          ┌───────────────────────────────────────────────────────┐              │
│          │              WebRTC DataChannel (E2E Encrypted)       │              │
│          │                                                       │              │
│          │  • Encrypted prompts    ───────────────────────────►  │              │
│          │  • Progress updates     ◄───────────────────────────  │              │
│          │  • Encrypted images     ◄───────────────────────────  │              │
│          │                                                       │              │
│          └───────────────────────────────────────────────────────┘              │
│                                                                                  │
└─────────────────────────────────────────────────────────────────────────────────┘
```

### Data Flow Separation

| Data Type | Transport | Coordinator Involvement |
|-----------|-----------|------------------------|
| Job metadata | REST/WebSocket | Full access |
| SDP offers/answers | WebSocket | Pass-through only |
| ICE candidates | WebSocket | Pass-through only |
| Encrypted prompts | WebRTC DataChannel | **None** |
| Progress events | WebRTC DataChannel | **None** |
| Encrypted images | WebRTC DataChannel | **None** |

---

## 2. Signaling Protocol

The Coordinator acts as a **signaling server** for WebRTC connection establishment. It never sees the actual data being exchanged.

### 2.1 Signaling Message Types

```typescript
// Coordinator → Worker (via existing WebSocket)
interface SignalingMessage {
  type: 'webrtc_signal';
  job_id: string;
  signal: RTCSignal;
}

type RTCSignal =
  | { type: 'offer'; sdp: string; developer_id: string }
  | { type: 'answer'; sdp: string }
  | { type: 'ice_candidate'; candidate: RTCIceCandidateInit }
  | { type: 'ice_complete' };

// Developer → Coordinator (via REST or WebSocket)
interface DeveloperSignal {
  job_id: string;
  signal: RTCSignal;
}
```

### 2.2 Connection Establishment Flow

```
 DEVELOPER                    COORDINATOR                      WORKER
     │                            │                               │
     │  ① Submit Job              │                               │
     │  POST /v1/jobs             │                               │
     │  { ..., webrtc: true }     │                               │
     │───────────────────────────►│                               │
     │                            │                               │
     │  ② Job Queued              │  ③ Match & Assign Job         │
     │◄───────────────────────────│  WS: job_assigned             │
     │  { job_id, worker_pubkey } │─────────────────────────────► │
     │                            │                               │
     │                            │  ④ Worker Ready               │
     │                            │◄─────────────────────────────│
     │                            │  { job_id, ready: true }      │
     │                            │                               │
     │  ⑤ Create Offer            │                               │
     │  (Developer is initiator)  │                               │
     │                            │                               │
     │  ⑥ Send SDP Offer          │                               │
     │  POST /v1/jobs/{id}/signal │                               │
     │  { type: 'offer', sdp }    │                               │
     │───────────────────────────►│  ⑦ Forward Offer              │
     │                            │  WS: webrtc_signal            │
     │                            │─────────────────────────────► │
     │                            │                               │
     │                            │  ⑧ Create Answer              │
     │                            │◄─────────────────────────────│
     │                            │  { type: 'answer', sdp }      │
     │  ⑨ Receive Answer          │                               │
     │◄───────────────────────────│                               │
     │  (via polling or WS)       │                               │
     │                            │                               │
     │  ⑩ Exchange ICE Candidates │                               │
     │◄────────────────────────────────────────────────────────► │
     │  (multiple round-trips via Coordinator)                    │
     │                            │                               │
     │  ⑪ DataChannel Open!       │                               │
     │◄═══════════════════════════════════════════════════════► │
     │                            │                               │
     │  ⑫ Direct E2E Communication│                               │
     │  (Coordinator not involved)│                               │
     │                            │                               │
```

### 2.3 Developer Signaling Options

Developers can receive signaling messages via:

1. **WebSocket Connection** (Recommended for SDK)
   - Establish WS connection to `/v1/developer/ws`
   - Receive signals in real-time
   - Lower latency

2. **REST Polling** (Simpler integration)
   - Poll `GET /v1/jobs/{id}/signals`
   - Receive accumulated signals
   - Higher latency but simpler

3. **Server-Sent Events** (Middle ground)
   - Subscribe to `GET /v1/jobs/{id}/signals/stream`
   - One-way real-time without full WebSocket
   - Good for serverless environments

---

## 3. WebRTC Configuration

### 3.1 ICE Server Configuration

```typescript
const ICE_SERVERS: RTCIceServer[] = [
  // Public STUN servers (free, for NAT traversal discovery)
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },

  // GPU Hive TURN server (for symmetric NAT / firewall traversal)
  {
    urls: 'turn:turn.gpuhive.io:3478',
    username: 'gpuhive',
    credential: '<dynamic_credential>',  // Short-lived, per-job
  },
  {
    urls: 'turns:turn.gpuhive.io:5349',  // TLS variant
    username: 'gpuhive',
    credential: '<dynamic_credential>',
  },
];
```

### 3.2 TURN Credential Strategy

TURN credentials should be short-lived and job-specific:

```typescript
// Coordinator generates credentials when job is assigned
interface TurnCredentials {
  username: string;      // Format: "job_{job_id}_{timestamp}"
  credential: string;    // HMAC-SHA1(username, turn_secret)
  ttl: number;           // 3600 seconds (1 hour)
  urls: string[];
}

// Credential generation (Coordinator side)
function generateTurnCredentials(jobId: string, turnSecret: string): TurnCredentials {
  const timestamp = Math.floor(Date.now() / 1000) + 3600;  // Valid for 1 hour
  const username = `${timestamp}:job_${jobId}`;
  const credential = hmacSha1(turnSecret, username).toString('base64');

  return {
    username,
    credential,
    ttl: 3600,
    urls: ['turn:turn.gpuhive.io:3478', 'turns:turn.gpuhive.io:5349'],
  };
}
```

### 3.3 DataChannel Configuration

```typescript
const DATA_CHANNEL_CONFIG: RTCDataChannelInit = {
  ordered: true,           // Guaranteed order for image chunks
  maxRetransmits: 10,      // Reliability for packet loss
  // Note: Don't use maxPacketLifeTime with maxRetransmits
};

// Channel naming convention
const CHANNELS = {
  CONTROL: 'control',      // JSON messages (progress, metadata)
  DATA: 'data',            // Binary data (encrypted images)
};
```

---

## 4. DataChannel Protocol

### 4.1 Message Format

All messages on the DataChannel use a binary envelope:

```
┌─────────────────────────────────────────────────────────────┐
│                     MESSAGE ENVELOPE                         │
├─────────────────────────────────────────────────────────────┤
│  Byte 0     │  Message Type (1 byte)                        │
│  Byte 1-4   │  Sequence Number (4 bytes, big-endian)        │
│  Byte 5-8   │  Payload Length (4 bytes, big-endian)         │
│  Byte 9-N   │  Payload (variable)                           │
└─────────────────────────────────────────────────────────────┘
```

### 4.2 Message Types

```typescript
enum MessageType {
  // Control messages (JSON payload)
  HANDSHAKE = 0x01,
  HANDSHAKE_ACK = 0x02,
  PROGRESS = 0x03,
  ERROR = 0x04,
  COMPLETE = 0x05,
  ABORT = 0x06,

  // Data messages (binary payload)
  PROMPT_CHUNK = 0x10,
  PROMPT_END = 0x11,
  IMAGE_CHUNK = 0x20,
  IMAGE_END = 0x21,
}
```

### 4.3 Handshake Protocol

Before data transfer, both parties must complete a handshake to establish encryption keys:

```
DEVELOPER                                              WORKER
    │                                                     │
    │  HANDSHAKE                                          │
    │  {                                                  │
    │    version: "1.0",                                  │
    │    job_id: "job_123",                               │
    │    developer_pubkey: "base64...",                   │
    │    supported_ciphers: ["xchacha20-poly1305"]        │
    │  }                                                  │
    │────────────────────────────────────────────────────►│
    │                                                     │
    │  HANDSHAKE_ACK                                      │
    │  {                                                  │
    │    version: "1.0",                                  │
    │    job_id: "job_123",                               │
    │    worker_pubkey: "base64...",                      │
    │    selected_cipher: "xchacha20-poly1305",           │
    │    ready: true                                      │
    │  }                                                  │
    │◄────────────────────────────────────────────────────│
    │                                                     │
    │  [Both derive shared_secret via X25519]             │
    │                                                     │
```

### 4.4 Prompt Transfer

Encrypted prompt is sent in chunks (max 16KB each):

```
DEVELOPER                                              WORKER
    │                                                     │
    │  PROMPT_CHUNK (seq=0)                               │
    │  { encrypted_data: [0..16383] }                     │
    │────────────────────────────────────────────────────►│
    │                                                     │
    │  PROMPT_CHUNK (seq=1)                               │
    │  { encrypted_data: [16384..32767] }                 │
    │────────────────────────────────────────────────────►│
    │                                                     │
    │  PROMPT_END (seq=2)                                 │
    │  {                                                  │
    │    total_chunks: 2,                                 │
    │    nonce: "base64...",                              │
    │    hash: "sha256..."                                │
    │  }                                                  │
    │────────────────────────────────────────────────────►│
    │                                                     │
```

### 4.5 Progress Updates

Worker streams progress in real-time:

```typescript
interface ProgressMessage {
  type: 'progress';
  stage: 'loading' | 'generating' | 'decoding';
  current_step?: number;
  total_steps?: number;
  eta_seconds?: number;
  message?: string;
}

// Example progress sequence
{ type: 'progress', stage: 'loading', message: 'Loading model weights...' }
{ type: 'progress', stage: 'generating', current_step: 1, total_steps: 20 }
{ type: 'progress', stage: 'generating', current_step: 2, total_steps: 20 }
// ... steps 3-19 ...
{ type: 'progress', stage: 'generating', current_step: 20, total_steps: 20 }
{ type: 'progress', stage: 'decoding', message: 'Converting to PNG...' }
```

### 4.6 Image Transfer

Encrypted image sent in chunks with flow control:

```
WORKER                                                DEVELOPER
    │                                                     │
    │  IMAGE_CHUNK (seq=0)                                │
    │  { chunk_index: 0, data: [0..65535] }               │
    │────────────────────────────────────────────────────►│
    │                                                     │
    │  IMAGE_CHUNK (seq=1)                                │
    │  { chunk_index: 1, data: [65536..131071] }          │
    │────────────────────────────────────────────────────►│
    │                                                     │
    │  ... (more chunks, ~64KB each) ...                  │
    │                                                     │
    │  IMAGE_END (seq=N)                                  │
    │  {                                                  │
    │    total_size: 2458624,                             │
    │    total_chunks: 38,                                │
    │    nonce: "base64...",                              │
    │    hash: "sha256...",                               │
    │    generation_time_ms: 4523,                        │
    │    seed_used: 42                                    │
    │  }                                                  │
    │────────────────────────────────────────────────────►│
    │                                                     │
    │  COMPLETE                                           │
    │  { status: 'received', hash_verified: true }        │
    │◄────────────────────────────────────────────────────│
    │                                                     │
```

### 4.7 Error Handling

```typescript
interface ErrorMessage {
  type: 'error';
  code: ErrorCode;
  message: string;
  recoverable: boolean;
}

enum ErrorCode {
  HANDSHAKE_FAILED = 1001,
  DECRYPTION_FAILED = 1002,
  HASH_MISMATCH = 1003,
  INFERENCE_FAILED = 2001,
  MODEL_NOT_FOUND = 2002,
  OUT_OF_MEMORY = 2003,
  TIMEOUT = 3001,
  CONNECTION_LOST = 3002,
}
```

---

## 5. Security Model

### 5.1 Encryption Layers

```
┌─────────────────────────────────────────────────────────────┐
│                     ENCRYPTION LAYERS                        │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Layer 1: WebRTC DTLS (Transport Security)                   │
│  ─────────────────────────────────────────                   │
│  • Automatic with WebRTC                                     │
│  • Encrypts all DataChannel traffic                          │
│  • Protects against network-level attacks                    │
│                                                              │
│  Layer 2: Application-Level E2E Encryption                   │
│  ─────────────────────────────────────────                   │
│  • X25519 key exchange (per-job ephemeral keys)              │
│  • XChaCha20-Poly1305 for prompt/image encryption            │
│  • Protects against compromised TURN servers                 │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### 5.2 Key Exchange Flow

```typescript
// Developer side
const developerKeyPair = generateX25519KeyPair();
const developerPubKey = developerKeyPair.publicKey;

// Worker side (after receiving developer pubkey)
const workerKeyPair = generateX25519KeyPair();
const workerPubKey = workerKeyPair.publicKey;

// Both sides derive same shared secret
const sharedSecret = x25519(
  developerKeyPair.privateKey,  // or workerKeyPair.privateKey
  workerPubKey                   // or developerPubKey
);

// Derive encryption key
const encryptionKey = hkdf(
  sharedSecret,
  'gpu-hive-p2p-v1',  // context
  32                   // key length
);
```

### 5.3 Encryption Format

```typescript
interface EncryptedPayload {
  nonce: Uint8Array;      // 24 bytes (XChaCha20)
  ciphertext: Uint8Array; // Encrypted data
  tag: Uint8Array;        // 16 bytes (Poly1305 MAC)
}

function encrypt(plaintext: Uint8Array, key: Uint8Array): EncryptedPayload {
  const nonce = randomBytes(24);
  const { ciphertext, tag } = xchacha20poly1305.seal(plaintext, nonce, key);
  return { nonce, ciphertext, tag };
}

function decrypt(payload: EncryptedPayload, key: Uint8Array): Uint8Array {
  return xchacha20poly1305.open(payload.ciphertext, payload.nonce, payload.tag, key);
}
```

### 5.4 Trust Model

| Trust Assumption | Protection |
|-----------------|------------|
| TURN server could intercept | E2E encryption (TURN sees ciphertext only) |
| Coordinator could log signals | SDP doesn't contain sensitive data |
| Network adversary | DTLS + E2E encryption |
| Worker executes correctly | Hash verification of results |

---

## 6. NAT Traversal Strategy

### 6.1 ICE Candidate Gathering

```
┌─────────────────────────────────────────────────────────────┐
│                     ICE GATHERING PHASES                     │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Phase 1: Host Candidates (immediate)                        │
│  • Local IP addresses                                        │
│  • Works for same-network peers                              │
│                                                              │
│  Phase 2: Server Reflexive (via STUN, ~100ms)                │
│  • Public IP:port from STUN response                         │
│  • Works for most home NATs                                  │
│                                                              │
│  Phase 3: Relay Candidates (via TURN, ~200ms)                │
│  • TURN server allocated address                             │
│  • Fallback for symmetric NAT / firewalls                    │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### 6.2 Candidate Prioritization

```typescript
// ICE candidate priority (higher = preferred)
const CANDIDATE_PRIORITIES = {
  host: 126,      // Direct connection (best)
  srflx: 100,     // STUN-discovered (good)
  prflx: 110,     // Peer reflexive (good)
  relay: 0,       // TURN relay (fallback)
};
```

### 6.3 Connection Timeout Strategy

```typescript
const CONNECTION_TIMEOUTS = {
  GATHERING_TIMEOUT: 5000,      // Max time to gather candidates
  CONNECTION_TIMEOUT: 15000,    // Max time to establish connection
  RETRY_DELAY: 2000,            // Delay before retry
  MAX_RETRIES: 3,               // Maximum connection attempts
};
```

### 6.4 TURN Server Infrastructure

Recommended TURN deployment:

```yaml
# coturn configuration
listening-port=3478
tls-listening-port=5349
realm=gpuhive.io
server-name=turn.gpuhive.io

# Use shared secret for temporary credentials
use-auth-secret
static-auth-secret=<your_secret>

# Limit relay ports
min-port=49152
max-port=65535

# Rate limiting
total-quota=100
user-quota=12
max-bps=1000000  # 1 Mbps per user

# Geographic deployment
# Deploy TURN servers in: US-East, US-West, EU-West, Asia-Pacific
```

---

## 7. Tauri UI Integration

### 7.1 WebRTC Module for Rust/Tauri

```rust
// src-tauri/src/services/webrtc_client.rs

use webrtc::peer_connection::RTCPeerConnection;
use webrtc::data_channel::RTCDataChannel;

pub struct WebRTCClient {
    peer_connection: RTCPeerConnection,
    data_channel: Option<RTCDataChannel>,
    encryption_key: Option<[u8; 32]>,
}

impl WebRTCClient {
    pub async fn new(ice_servers: Vec<RTCIceServer>) -> Result<Self, WebRTCError>;

    pub async fn create_offer(&self) -> Result<RTCSessionDescription, WebRTCError>;

    pub async fn set_remote_answer(&self, answer: RTCSessionDescription) -> Result<(), WebRTCError>;

    pub async fn add_ice_candidate(&self, candidate: RTCIceCandidate) -> Result<(), WebRTCError>;

    pub async fn send_prompt(&self, encrypted_prompt: &[u8]) -> Result<(), WebRTCError>;

    pub fn on_progress<F>(&self, callback: F) where F: Fn(ProgressMessage) + Send + 'static;

    pub fn on_image_chunk<F>(&self, callback: F) where F: Fn(&[u8], usize) + Send + 'static;
}
```

### 7.2 React Integration

```typescript
// src/hooks/useP2PConnection.ts

import { listen, emit } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';

export interface P2PConnectionState {
  status: 'disconnected' | 'connecting' | 'connected' | 'failed';
  connectionType: 'direct' | 'stun' | 'turn' | null;
  latency: number | null;
}

export function useP2PConnection(jobId: string) {
  const [state, setState] = useState<P2PConnectionState>({
    status: 'disconnected',
    connectionType: null,
    latency: null,
  });
  const [progress, setProgress] = useState<ProgressMessage | null>(null);
  const [imageChunks, setImageChunks] = useState<Uint8Array[]>([]);

  useEffect(() => {
    // Listen for P2P events from Tauri backend
    const unlistenProgress = listen<ProgressMessage>('p2p:progress', (event) => {
      setProgress(event.payload);
    });

    const unlistenImageChunk = listen<{ chunk: number[]; index: number }>('p2p:image_chunk', (event) => {
      setImageChunks(prev => {
        const newChunks = [...prev];
        newChunks[event.payload.index] = new Uint8Array(event.payload.chunk);
        return newChunks;
      });
    });

    const unlistenState = listen<P2PConnectionState>('p2p:state', (event) => {
      setState(event.payload);
    });

    return () => {
      unlistenProgress.then(f => f());
      unlistenImageChunk.then(f => f());
      unlistenState.then(f => f());
    };
  }, [jobId]);

  const connect = useCallback(async () => {
    setState(prev => ({ ...prev, status: 'connecting' }));
    await invoke('p2p_connect', { jobId });
  }, [jobId]);

  const disconnect = useCallback(async () => {
    await invoke('p2p_disconnect', { jobId });
    setState({ status: 'disconnected', connectionType: null, latency: null });
  }, [jobId]);

  return {
    state,
    progress,
    imageChunks,
    connect,
    disconnect,
  };
}
```

### 7.3 Real-time Progress Component

```tsx
// src/components/P2PProgressDisplay.tsx

interface P2PProgressDisplayProps {
  jobId: string;
  onComplete: (imageData: Uint8Array) => void;
}

export function P2PProgressDisplay({ jobId, onComplete }: P2PProgressDisplayProps) {
  const { state, progress, imageChunks } = useP2PConnection(jobId);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Assemble image from chunks when complete
  useEffect(() => {
    if (progress?.stage === 'complete' && imageChunks.length > 0) {
      const totalSize = imageChunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const imageData = new Uint8Array(totalSize);
      let offset = 0;
      for (const chunk of imageChunks) {
        imageData.set(chunk, offset);
        offset += chunk.length;
      }

      // Create preview URL
      const blob = new Blob([imageData], { type: 'image/png' });
      setPreviewUrl(URL.createObjectURL(blob));

      onComplete(imageData);
    }
  }, [progress, imageChunks, onComplete]);

  return (
    <div className="p2p-progress">
      {/* Connection Status */}
      <div className="connection-status">
        <span className={`status-indicator ${state.status}`} />
        <span>{state.status}</span>
        {state.connectionType && (
          <span className="connection-type">via {state.connectionType}</span>
        )}
        {state.latency && (
          <span className="latency">{state.latency}ms</span>
        )}
      </div>

      {/* Progress Bar */}
      {progress && (
        <div className="progress-section">
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{ width: `${calculateProgress(progress)}%` }}
            />
          </div>
          <span className="progress-label">
            {formatProgressMessage(progress)}
          </span>
        </div>
      )}

      {/* Image Preview */}
      {previewUrl && (
        <div className="image-preview">
          <img src={previewUrl} alt="Generated" />
        </div>
      )}
    </div>
  );
}

function calculateProgress(progress: ProgressMessage): number {
  switch (progress.stage) {
    case 'loading': return 10;
    case 'generating':
      return 10 + (progress.current_step! / progress.total_steps!) * 80;
    case 'decoding': return 95;
    case 'complete': return 100;
    default: return 0;
  }
}
```

### 7.4 Worker Side: Receiving Jobs via P2P

```tsx
// src/components/dashboard/P2PJobReceiver.tsx

export function P2PJobReceiver() {
  const [activeJob, setActiveJob] = useState<Job | null>(null);
  const { state, progress } = useP2PConnection(activeJob?.id ?? '');

  // Listen for new job assignments
  useEffect(() => {
    const unlisten = listen<JobAssignment>('job:assigned', async (event) => {
      setActiveJob(event.payload.job);

      // Initiate P2P connection (worker is responder)
      await invoke('p2p_accept_connection', {
        jobId: event.payload.job.id,
        developerPubkey: event.payload.developer_pubkey,
      });
    });

    return () => { unlisten.then(f => f()); };
  }, []);

  if (!activeJob) {
    return <div className="waiting">Waiting for jobs...</div>;
  }

  return (
    <div className="active-job">
      <h3>Processing Job: {activeJob.id}</h3>
      <P2PProgressDisplay jobId={activeJob.id} onComplete={handleComplete} />
    </div>
  );
}
```

---

## 8. API Changes

### 8.1 New Coordinator Endpoints

```yaml
# Signaling endpoints
POST /v1/jobs/{job_id}/signal:
  description: Send WebRTC signal to worker
  body:
    type: object
    properties:
      signal:
        oneOf:
          - type: object  # SDP offer
            properties:
              type: { enum: [offer] }
              sdp: { type: string }
          - type: object  # ICE candidate
            properties:
              type: { enum: [ice_candidate] }
              candidate: { type: object }

GET /v1/jobs/{job_id}/signals:
  description: Get pending signals from worker
  response:
    type: array
    items:
      $ref: '#/components/schemas/RTCSignal'

GET /v1/jobs/{job_id}/signals/stream:
  description: SSE stream of signals
  response:
    type: text/event-stream

GET /v1/turn-credentials:
  description: Get TURN server credentials
  response:
    type: object
    properties:
      urls: { type: array, items: { type: string } }
      username: { type: string }
      credential: { type: string }
      ttl: { type: integer }
```

### 8.2 Updated Job Submission

```yaml
POST /v1/jobs:
  body:
    type: object
    properties:
      model: { type: string }
      width: { type: integer }
      height: { type: integer }
      steps: { type: integer }
      developer_pubkey: { type: string }
      # NEW: P2P configuration
      connection_mode:
        type: string
        enum: [p2p, relay, auto]
        default: auto
        description: |
          - p2p: Require WebRTC DataChannel
          - relay: Use legacy HTTP relay
          - auto: Try P2P, fallback to relay
```

### 8.3 WebSocket Message Updates

```typescript
// New messages for worker WebSocket
interface WorkerWebSocketMessage {
  type:
    | 'job_assigned'      // Existing
    | 'webrtc_signal'     // NEW: Incoming signal from developer
    | 'webrtc_ice'        // NEW: ICE candidate from developer
    | 'turn_credentials'; // NEW: TURN credentials for job

  payload: JobAssignment | RTCSignal | RTCIceCandidate | TurnCredentials;
}

// Worker sends these new messages
interface WorkerOutboundMessage {
  type:
    | 'job_accepted'      // Existing
    | 'webrtc_answer'     // NEW: SDP answer
    | 'webrtc_ice'        // NEW: ICE candidate
    | 'p2p_connected'     // NEW: DataChannel established
    | 'p2p_failed';       // NEW: P2P failed, need relay fallback

  payload: any;
}
```

---

## 9. Fallback Strategy

### 9.1 Graceful Degradation

```
┌─────────────────────────────────────────────────────────────┐
│                     FALLBACK HIERARCHY                       │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Priority 1: Direct P2P (host candidates)                    │
│  ↓ timeout 5s                                                │
│                                                              │
│  Priority 2: STUN-assisted P2P (server reflexive)            │
│  ↓ timeout 5s                                                │
│                                                              │
│  Priority 3: TURN relay                                      │
│  ↓ timeout 5s                                                │
│                                                              │
│  Priority 4: Legacy HTTP relay (via Coordinator)             │
│  ↓ failure                                                   │
│                                                              │
│  Final: Job failed - refund developer                        │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### 9.2 Fallback Detection

```typescript
// Worker-side fallback logic
async function establishConnection(job: Job): Promise<Connection> {
  const p2pClient = new WebRTCClient(await getTurnCredentials());

  try {
    // Attempt P2P connection
    const connection = await p2pClient.connect(job.developerPubkey, {
      timeout: 15000,
      iceGatheringTimeout: 5000,
    });

    // Report connection type to coordinator
    await reportConnectionType(job.id, connection.type);

    return connection;

  } catch (error) {
    console.warn('P2P connection failed, falling back to HTTP relay', error);

    // Notify coordinator to enable relay mode
    await notifyP2PFailed(job.id);

    // Use legacy HTTP-based transfer
    return new HTTPRelayConnection(job.payloadUrl, job.resultUrl);
  }
}
```

---

## 10. Implementation Phases

### Phase 1: Foundation (2-3 weeks)

**Coordinator Changes:**
- [ ] Add signaling endpoints (`/signal`, `/signals`, `/signals/stream`)
- [ ] Implement TURN credential generation
- [ ] Add WebSocket message types for WebRTC signals
- [ ] Update job submission to support `connection_mode`

**Infrastructure:**
- [ ] Deploy TURN server (coturn) in primary region
- [ ] Configure STUN server access
- [ ] Set up monitoring for TURN usage

### Phase 2: Worker Implementation (2-3 weeks)

**Tauri Backend:**
- [ ] Add `webrtc-rs` dependency to Cargo.toml
- [ ] Implement `WebRTCClient` service
- [ ] Implement DataChannel message protocol
- [ ] Add P2P Tauri commands (`p2p_connect`, `p2p_accept_connection`, etc.)
- [ ] Integrate with existing inference engine

**Tauri Frontend:**
- [ ] Create `useP2PConnection` hook
- [ ] Create `P2PProgressDisplay` component
- [ ] Update job execution flow to use P2P
- [ ] Add connection status indicators

### Phase 3: Developer SDK (1-2 weeks)

**Python SDK:**
- [ ] Add `aiortc` dependency for WebRTC
- [ ] Implement P2P connection in `GPUHiveClient`
- [ ] Add automatic fallback to HTTP
- [ ] Update documentation

**JavaScript SDK:**
- [ ] Use native browser WebRTC APIs
- [ ] Implement signaling client
- [ ] Add P2P connection handling
- [ ] Update documentation

### Phase 4: Hardening (1-2 weeks)

- [ ] Add comprehensive error handling
- [ ] Implement connection retry logic
- [ ] Add metrics and monitoring
- [ ] Load testing with concurrent P2P connections
- [ ] Geographic TURN server deployment (multi-region)

### Phase 5: Migration (1 week)

- [ ] Feature flag for P2P (`p2p_enabled`)
- [ ] Gradual rollout (10% → 50% → 100%)
- [ ] Monitor fallback rates
- [ ] Deprecate HTTP relay endpoints

---

## 11. Monitoring and Metrics

### 11.1 Key Metrics

```typescript
const P2P_METRICS = {
  // Connection success
  'p2p.connection.success': Counter,
  'p2p.connection.failed': Counter,
  'p2p.connection.type': Histogram,  // Labels: host, srflx, relay

  // Latency
  'p2p.connection.latency_ms': Histogram,
  'p2p.ice.gathering_time_ms': Histogram,

  // Data transfer
  'p2p.transfer.bytes_sent': Counter,
  'p2p.transfer.bytes_received': Counter,
  'p2p.transfer.throughput_mbps': Gauge,

  // Errors
  'p2p.error.ice_failed': Counter,
  'p2p.error.dtls_failed': Counter,
  'p2p.error.datachannel_failed': Counter,

  // Fallback
  'p2p.fallback.to_turn': Counter,
  'p2p.fallback.to_http': Counter,
};
```

### 11.2 Health Checks

```typescript
// Coordinator health endpoint
GET /health/p2p
{
  "stun_servers": [
    { "url": "stun:stun.l.google.com:19302", "status": "healthy", "latency_ms": 23 }
  ],
  "turn_servers": [
    { "url": "turn:turn.gpuhive.io:3478", "status": "healthy", "latency_ms": 45, "active_allocations": 127 }
  ],
  "p2p_success_rate_24h": 0.94,
  "fallback_rate_24h": 0.06
}
```

---

## 12. Security Considerations

### 12.1 Threat Model

| Threat | Mitigation |
|--------|------------|
| TURN server compromise | E2E encryption (TURN only sees ciphertext) |
| SDP interception | SDP doesn't contain sensitive data; ICE credentials are short-lived |
| DoS via P2P | Rate limiting on signaling; TURN quota per user |
| Replay attacks | Ephemeral keys per job; nonces in encryption |
| Worker impersonation | Job-specific auth token; coordinator verifies worker identity |

### 12.2 Credential Rotation

```typescript
// TURN credentials expire and rotate
const TURN_CREDENTIAL_TTL = 3600;  // 1 hour

// If job takes longer, coordinator can issue new credentials
async function refreshTurnCredentials(jobId: string): Promise<TurnCredentials> {
  return await invoke('refresh_turn_credentials', { jobId });
}
```

---

## 13. Testing Strategy

### 13.1 Unit Tests

- DataChannel message serialization/deserialization
- Encryption/decryption round-trip
- Progress calculation
- Fallback logic

### 13.2 Integration Tests

- Full P2P connection in test environment
- Signaling flow with mock coordinator
- TURN relay fallback
- Error recovery

### 13.3 E2E Tests

- Developer SDK → Coordinator → Worker (real network)
- Cross-NAT scenarios
- High-latency scenarios
- Packet loss scenarios

### 13.4 Load Tests

- Concurrent P2P connections (target: 1000 simultaneous)
- TURN server capacity
- Coordinator signaling throughput

---

## Appendix A: Dependencies

### Rust (Tauri Backend)

```toml
[dependencies]
webrtc = "0.9"                    # WebRTC implementation
tokio = { version = "1", features = ["full"] }
chacha20poly1305 = "0.10"         # Encryption
x25519-dalek = "2"                # Key exchange
sha2 = "0.10"                     # Hashing
hkdf = "0.12"                     # Key derivation
```

### TypeScript (Frontend)

```json
{
  "dependencies": {
    "@tauri-apps/api": "^2.0.0"
  }
}
```

### Python (Developer SDK)

```txt
aiortc>=1.6.0        # WebRTC for Python
cryptography>=41.0   # Encryption
```

---

## Appendix B: Message Schema Reference

```typescript
// Complete message type definitions
namespace P2PProtocol {
  export const VERSION = '1.0';

  export interface Envelope {
    type: MessageType;
    sequence: number;
    payload: Uint8Array;
  }

  export enum MessageType {
    HANDSHAKE = 0x01,
    HANDSHAKE_ACK = 0x02,
    PROGRESS = 0x03,
    ERROR = 0x04,
    COMPLETE = 0x05,
    ABORT = 0x06,
    PROMPT_CHUNK = 0x10,
    PROMPT_END = 0x11,
    IMAGE_CHUNK = 0x20,
    IMAGE_END = 0x21,
  }

  export interface HandshakePayload {
    version: string;
    job_id: string;
    pubkey: string;
    supported_ciphers: string[];
  }

  export interface ProgressPayload {
    stage: 'loading' | 'generating' | 'decoding';
    current_step?: number;
    total_steps?: number;
    eta_seconds?: number;
    message?: string;
  }

  export interface ImageEndPayload {
    total_size: number;
    total_chunks: number;
    nonce: string;
    hash: string;
    generation_time_ms: number;
    seed_used: number;
  }
}
```

---

*Document Version: 1.0*
*Created: January 2025*
*Status: Design Phase*
