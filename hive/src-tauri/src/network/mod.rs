pub mod client;
pub mod datachannel;
pub mod http;
pub mod messages;
pub mod recovery;
pub mod webrtc;
pub mod webrtc_manager;
pub mod websocket;

pub use client::{ClientConnectionStatus, ConnectionInfo, NetworkClient, PayloadFetchError};
pub use datachannel::{DataChannelIncoming, DataChannelMessage, DataChannelOutgoing};
pub use http::{HttpClient, HttpError};
pub use messages::*;
pub use webrtc::{
    default_ice_servers, IceServerConfig, SignalingIncoming, SignalingOutgoing, WebRTCConnection,
    WebRTCError, WebRTCState,
};
pub use webrtc_manager::{maybe_create_webrtc, WebRTCManager};
pub use recovery::{
    BufferedJobResult, BufferedJobStatus, BufferOverflowEvent, ConnectionHealthTracker, InFlightJob,
    JobDeclinedPoorConnectionEvent, JobProcessingStage, JobRecoveryManager, ReconnectionConfig,
    ReconnectionState, RecoveryState, BUFFER_OVERFLOW_EVENT, JOB_DECLINED_POOR_CONNECTION_EVENT,
    POOR_CONNECTION_LATENCY_THRESHOLD_MS,
};
pub use websocket::{ConnectionEvent, HeartbeatState, WebSocketClient};
