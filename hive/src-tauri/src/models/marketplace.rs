use serde::{Deserialize, Serialize};
use specta::Type;

/// Access control for marketplace models
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ModelAccessType {
    /// Anyone can use the model
    Public,
    /// Only authorized users can use the model
    Private,
    /// Pay per use model
    PayPerUse,
}

/// Category of fine-tuned model
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ModelCategory {
    /// Product photography and e-commerce
    ProductPhotography,
    /// Anime and manga style
    Anime,
    /// Architectural visualization
    Architecture,
    /// Portrait and face generation
    Portrait,
    /// Landscape and nature
    Landscape,
    /// Abstract and artistic
    Abstract,
    /// Logo and branding
    Logo,
    /// 3D rendering style
    Render3d,
    /// Photorealistic images
    Photorealistic,
    /// Fantasy and sci-fi
    Fantasy,
    /// Other/custom category
    Other,
}

impl std::fmt::Display for ModelCategory {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ModelCategory::ProductPhotography => write!(f, "Product Photography"),
            ModelCategory::Anime => write!(f, "Anime"),
            ModelCategory::Architecture => write!(f, "Architecture"),
            ModelCategory::Portrait => write!(f, "Portrait"),
            ModelCategory::Landscape => write!(f, "Landscape"),
            ModelCategory::Abstract => write!(f, "Abstract"),
            ModelCategory::Logo => write!(f, "Logo & Branding"),
            ModelCategory::Render3d => write!(f, "3D Rendering"),
            ModelCategory::Photorealistic => write!(f, "Photorealistic"),
            ModelCategory::Fantasy => write!(f, "Fantasy & Sci-Fi"),
            ModelCategory::Other => write!(f, "Other"),
        }
    }
}

/// Pricing model for marketplace models
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ModelPricing {
    /// Price per generation in credits (1 credit = $0.0001)
    pub price_per_generation: u32,
    /// Revenue share percentage for the model creator (0-100)
    pub creator_revenue_share: u8,
    /// Revenue share percentage for workers (0-100)
    pub worker_revenue_share: u8,
    /// Platform fee percentage (0-100)
    pub platform_fee: u8,
    /// Minimum price allowed
    pub min_price: u32,
    /// Maximum price allowed
    pub max_price: u32,
}

impl Default for ModelPricing {
    fn default() -> Self {
        Self {
            price_per_generation: 100, // 1 cent default
            creator_revenue_share: 70,
            worker_revenue_share: 20,
            platform_fee: 10,
            min_price: 10,    // 0.1 cent min
            max_price: 10000, // $1 max
        }
    }
}

/// Statistics for a marketplace model
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ModelStats {
    /// Total number of generations
    pub total_generations: u64,
    /// Total revenue generated in credits
    pub total_revenue: u64,
    /// Average rating (0-5)
    pub average_rating: f32,
    /// Number of ratings
    pub rating_count: u32,
    /// Number of unique users
    pub unique_users: u32,
    /// Number of workers hosting this model
    pub active_workers: u32,
    /// Average generation time in milliseconds
    pub avg_generation_time_ms: u32,
    /// Success rate percentage (0-100)
    pub success_rate: f32,
}

impl Default for ModelStats {
    fn default() -> Self {
        Self {
            total_generations: 0,
            total_revenue: 0,
            average_rating: 0.0,
            rating_count: 0,
            unique_users: 0,
            active_workers: 0,
            avg_generation_time_ms: 0,
            success_rate: 100.0,
        }
    }
}

/// A/B test variant for model comparison
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AbTestVariant {
    /// Variant identifier (A, B, C, etc.)
    pub variant_id: String,
    /// Model version being tested
    pub model_version: String,
    /// Traffic percentage allocated to this variant (0-100)
    pub traffic_percentage: u8,
    /// Number of generations for this variant
    pub generations: u64,
    /// Conversion rate (user satisfaction metric)
    pub conversion_rate: f32,
    /// Average latency for this variant
    pub avg_latency_ms: u32,
}

/// A/B test configuration
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AbTest {
    /// Unique test ID
    pub id: String,
    /// Test name
    pub name: String,
    /// Model ID being tested
    pub model_id: String,
    /// Test variants
    pub variants: Vec<AbTestVariant>,
    /// Test start time (Unix ms)
    pub started_at: i64,
    /// Test end time (Unix ms), None if still running
    pub ended_at: Option<i64>,
    /// Whether the test is currently active
    pub is_active: bool,
    /// Winning variant ID (set after test concludes)
    pub winner_variant_id: Option<String>,
}

/// Model update/version info
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ModelVersion {
    /// Version identifier
    pub version: String,
    /// Release notes
    pub release_notes: String,
    /// File size in bytes
    pub size_bytes: u64,
    /// SHA256 checksum
    pub checksum: String,
    /// Download URL
    pub download_url: String,
    /// Release timestamp (Unix ms)
    pub released_at: i64,
    /// Whether this is the latest version
    pub is_latest: bool,
}

/// Fine-tuned model listing in the marketplace
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct MarketplaceModel {
    /// Unique model ID
    pub id: String,
    /// Display name
    pub name: String,
    /// Detailed description
    pub description: String,
    /// Short tagline
    pub tagline: String,
    /// Model category
    pub category: ModelCategory,
    /// Tags for search/filtering
    pub tags: Vec<String>,
    /// Base model type (SD 1.5, SDXL, Flux)
    pub base_model: String,
    /// Current version
    pub version: String,
    /// All available versions
    pub versions: Vec<ModelVersion>,
    /// File size in bytes
    pub size_bytes: u64,
    /// Minimum VRAM required in MB
    pub min_vram_mb: u32,
    /// Recommended VRAM in MB
    pub recommended_vram_mb: u32,
    /// SHA256 checksum
    pub checksum: String,
    /// Download URL
    pub download_url: String,
    /// Preview/sample images URLs
    pub preview_images: Vec<String>,
    /// Creator/developer info
    pub creator: ModelCreator,
    /// Pricing configuration
    pub pricing: ModelPricing,
    /// Access control type
    pub access_type: ModelAccessType,
    /// Allowed user IDs (for private models)
    pub allowed_users: Vec<String>,
    /// Statistics
    pub stats: ModelStats,
    /// Whether the current worker has this model installed
    pub is_installed: bool,
    /// Whether the model is enabled for serving
    pub is_enabled: bool,
    /// Creation timestamp (Unix ms)
    pub created_at: i64,
    /// Last update timestamp (Unix ms)
    pub updated_at: i64,
    /// Whether auto-updates are enabled
    pub auto_update_enabled: bool,
}

/// Model creator/developer info
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ModelCreator {
    /// Creator ID
    pub id: String,
    /// Display name
    pub name: String,
    /// Profile image URL
    pub avatar_url: Option<String>,
    /// Verified creator status
    pub is_verified: bool,
    /// Total models published
    pub total_models: u32,
    /// Total revenue earned
    pub total_revenue: u64,
    /// Average rating across all models
    pub average_rating: f32,
}

/// Request to upload a new model
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct UploadModelRequest {
    /// Model name
    pub name: String,
    /// Description
    pub description: String,
    /// Short tagline
    pub tagline: String,
    /// Category
    pub category: ModelCategory,
    /// Tags
    pub tags: Vec<String>,
    /// Base model type
    pub base_model: String,
    /// Version string
    pub version: String,
    /// Minimum VRAM required
    pub min_vram_mb: u32,
    /// Recommended VRAM
    pub recommended_vram_mb: u32,
    /// Preview image paths (local)
    pub preview_image_paths: Vec<String>,
    /// Initial pricing
    pub pricing: ModelPricing,
    /// Access type
    pub access_type: ModelAccessType,
    /// Allowed users (for private models)
    pub allowed_users: Vec<String>,
    /// Enable auto-updates
    pub auto_update_enabled: bool,
}

/// Response from model upload
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct UploadModelResponse {
    /// Assigned model ID
    pub model_id: String,
    /// Upload URL for the model file
    pub upload_url: String,
    /// Upload URLs for preview images
    pub preview_upload_urls: Vec<String>,
    /// Expiry time for upload URLs (Unix ms)
    pub expires_at: i64,
}

/// Model analytics data point
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AnalyticsDataPoint {
    /// Timestamp (Unix ms)
    pub timestamp: i64,
    /// Number of generations
    pub generations: u64,
    /// Revenue in credits
    pub revenue: u64,
    /// Unique users
    pub unique_users: u32,
    /// Average latency
    pub avg_latency_ms: u32,
    /// Error count
    pub errors: u32,
}

/// Model analytics response
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ModelAnalytics {
    /// Model ID
    pub model_id: String,
    /// Time range start (Unix ms)
    pub start_time: i64,
    /// Time range end (Unix ms)
    pub end_time: i64,
    /// Granularity (hourly, daily, weekly)
    pub granularity: String,
    /// Data points
    pub data_points: Vec<AnalyticsDataPoint>,
    /// Summary statistics
    pub summary: ModelStats,
    /// Top performing regions
    pub top_regions: Vec<RegionStats>,
    /// User retention rate
    pub retention_rate: f32,
}

/// Regional statistics
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct RegionStats {
    /// Region name
    pub region: String,
    /// Number of generations
    pub generations: u64,
    /// Percentage of total
    pub percentage: f32,
}

/// Marketplace filters
#[derive(Debug, Clone, Default, Serialize, Deserialize, Type)]
pub struct MarketplaceFilters {
    /// Search query
    pub query: Option<String>,
    /// Filter by category
    pub category: Option<ModelCategory>,
    /// Filter by tags
    pub tags: Option<Vec<String>>,
    /// Filter by base model
    pub base_model: Option<String>,
    /// Filter by access type
    pub access_type: Option<ModelAccessType>,
    /// Filter by minimum rating
    pub min_rating: Option<f32>,
    /// Filter by maximum price
    pub max_price: Option<u32>,
    /// Filter by maximum VRAM requirement
    pub max_vram_mb: Option<u32>,
    /// Only show installed models
    pub only_installed: Option<bool>,
    /// Only show models from verified creators
    pub only_verified_creators: Option<bool>,
}

/// Sort options for marketplace
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum MarketplaceSortBy {
    /// Most popular (by generations)
    Popular,
    /// Highest rated
    Rating,
    /// Newest first
    Newest,
    /// Lowest price
    PriceLow,
    /// Highest price
    PriceHigh,
    /// Most revenue
    Revenue,
}

impl Default for MarketplaceSortBy {
    fn default() -> Self {
        Self::Popular
    }
}

/// Marketplace listing response
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct MarketplaceListResponse {
    /// Models matching the query
    pub models: Vec<MarketplaceModel>,
    /// Total count (for pagination)
    pub total: u32,
    /// Current page
    pub page: u32,
    /// Page size
    pub page_size: u32,
    /// Whether there are more results
    pub has_more: bool,
}

/// Model rating submission
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct ModelRating {
    /// Model ID
    pub model_id: String,
    /// Rating (1-5)
    pub rating: u8,
    /// Optional review text
    pub review: Option<String>,
    /// Timestamp (Unix ms)
    pub created_at: i64,
}

/// Model download status for workers
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct MarketplaceModelDownload {
    /// Model ID
    pub model_id: String,
    /// Model name
    pub model_name: String,
    /// Current status
    pub status: MarketplaceDownloadStatus,
    /// Download progress (0-100)
    pub progress: f32,
    /// Downloaded bytes
    pub downloaded_bytes: u64,
    /// Total bytes
    pub total_bytes: u64,
    /// Download speed in bytes/sec
    pub speed_bps: u64,
    /// ETA in seconds
    pub eta_seconds: Option<u32>,
    /// Error message if failed
    pub error: Option<String>,
}

/// Download status for marketplace models
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum MarketplaceDownloadStatus {
    /// Queued for download
    Queued,
    /// Currently downloading
    Downloading,
    /// Verifying checksum
    Verifying,
    /// Download complete
    Complete,
    /// Download failed
    Failed,
    /// Download cancelled
    Cancelled,
}
