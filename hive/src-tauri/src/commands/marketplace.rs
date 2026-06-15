use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;
use tracing::instrument;

use crate::network::messages::{DetailedMarketStats, PricingSuggestion};
use crate::state::AppState;
use crate::models::{
    AbTest, MarketplaceFilters, MarketplaceListResponse, MarketplaceModel, MarketplaceModelDownload,
    MarketplaceSortBy, ModelAnalytics, ModelCategory, ModelCreator, ModelPricing, ModelRating,
    ModelStats, ModelVersion, UploadModelRequest, UploadModelResponse, ModelAccessType,
    MarketplaceDownloadStatus,
};

/// Get marketplace models with filtering and pagination
#[tauri::command]
#[instrument(skip(filters), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_marketplace_models(
    filters: Option<MarketplaceFilters>,
    sort_by: Option<MarketplaceSortBy>,
    page: Option<u32>,
    page_size: Option<u32>,
) -> Result<MarketplaceListResponse, String> {
    tracing::info!("Fetching marketplace models with filters: {:?}", filters);

    let _filters = filters.unwrap_or_default();
    let _sort_by = sort_by.unwrap_or_default();
    let page = page.unwrap_or(1);
    let page_size = page_size.unwrap_or(20);

    // Mock data for development
    let mock_models = generate_mock_marketplace_models();

    let total = mock_models.len() as u32;
    let start = ((page - 1) * page_size) as usize;
    let end = (start + page_size as usize).min(mock_models.len());
    let models = if start < mock_models.len() {
        mock_models[start..end].to_vec()
    } else {
        vec![]
    };

    Ok(MarketplaceListResponse {
        models,
        total,
        page,
        page_size,
        has_more: end < mock_models.len(),
    })
}

/// Get a single marketplace model by ID
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_marketplace_model(model_id: String) -> Result<MarketplaceModel, String> {
    tracing::info!("Fetching marketplace model: {}", model_id);

    let mock_models = generate_mock_marketplace_models();
    mock_models
        .into_iter()
        .find(|m| m.id == model_id)
        .ok_or_else(|| format!("Model not found: {}", model_id))
}

/// Upload a new model to the marketplace
#[tauri::command]
#[instrument(skip(request), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn upload_marketplace_model(
    request: UploadModelRequest,
) -> Result<UploadModelResponse, String> {
    tracing::info!("Uploading new model: {}", request.name);

    // Generate a unique model ID
    let model_id = uuid::Uuid::new_v4().to_string();

    // Generate upload URLs (mock)
    let upload_url = format!("https://storage.gpuhive.io/models/{}/upload", model_id);
    let preview_upload_urls: Vec<String> = request
        .preview_image_paths
        .iter()
        .enumerate()
        .map(|(i, _)| format!("https://storage.gpuhive.io/models/{}/preview_{}", model_id, i))
        .collect();

    // URLs expire in 1 hour
    let expires_at = chrono::Utc::now().timestamp_millis() + 3600000;

    Ok(UploadModelResponse {
        model_id,
        upload_url,
        preview_upload_urls,
        expires_at,
    })
}

// Server-enforced bounds for model pricing. Client-supplied `min_price` / `max_price`
// fields on ModelPricing are UX hints only and MUST NOT be used to validate the price —
// otherwise a malicious creator can bypass them by widening their own bounds.
const PRICE_PER_GENERATION_MIN: u32 = 10; // 0.1 cent
const PRICE_PER_GENERATION_MAX: u32 = 10_000; // $1.00

/// Update model pricing
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_model_pricing(
    model_id: String,
    pricing: ModelPricing,
) -> Result<(), String> {
    tracing::info!("Updating pricing for model: {} - price: {} credits", model_id, pricing.price_per_generation);

    if pricing.price_per_generation < PRICE_PER_GENERATION_MIN {
        return Err(format!("Price must be at least {} credits", PRICE_PER_GENERATION_MIN));
    }
    if pricing.price_per_generation > PRICE_PER_GENERATION_MAX {
        return Err(format!("Price cannot exceed {} credits", PRICE_PER_GENERATION_MAX));
    }

    // Each share is u8 (no negatives), but must be individually <= 100 — otherwise the u8
    // sum can wrap mod 256 (e.g., 200 + 100 + 56 = 100) and bypass the totals check.
    if pricing.creator_revenue_share > 100
        || pricing.worker_revenue_share > 100
        || pricing.platform_fee > 100
    {
        return Err("Each revenue share must be between 0 and 100".to_string());
    }
    let total_share: u32 = pricing.creator_revenue_share as u32
        + pricing.worker_revenue_share as u32
        + pricing.platform_fee as u32;
    if total_share != 100 {
        return Err("Revenue shares must sum to 100%".to_string());
    }

    // In production, this would update the database
    Ok(())
}

/// Update model access control
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_model_access(
    model_id: String,
    access_type: ModelAccessType,
    allowed_users: Option<Vec<String>>,
) -> Result<(), String> {
    tracing::info!("Updating access for model: {} - type: {:?}", model_id, access_type);

    // Validate that private models have allowed users
    if access_type == ModelAccessType::Private && allowed_users.as_ref().map_or(true, |u| u.is_empty()) {
        return Err("Private models must have at least one allowed user".to_string());
    }

    Ok(())
}

/// Get model analytics
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_model_analytics(
    model_id: String,
    start_time: Option<i64>,
    end_time: Option<i64>,
    granularity: Option<String>,
) -> Result<ModelAnalytics, String> {
    tracing::info!("Fetching analytics for model: {}", model_id);

    let now = chrono::Utc::now().timestamp_millis();
    let start = start_time.unwrap_or(now - 7 * 24 * 60 * 60 * 1000); // Default: last 7 days
    let end = end_time.unwrap_or(now);
    let granularity = granularity.unwrap_or_else(|| "daily".to_string());

    // Generate mock analytics data
    let mut data_points = vec![];
    let interval = match granularity.as_str() {
        "hourly" => 60 * 60 * 1000,
        "weekly" => 7 * 24 * 60 * 60 * 1000,
        _ => 24 * 60 * 60 * 1000, // daily
    };

    let mut current = start;
    while current < end {
        data_points.push(crate::models::AnalyticsDataPoint {
            timestamp: current,
            generations: (rand::random::<u64>() % 1000) + 100,
            revenue: (rand::random::<u64>() % 50000) + 5000,
            unique_users: (rand::random::<u32>() % 50) + 10,
            avg_latency_ms: (rand::random::<u32>() % 2000) + 500,
            errors: rand::random::<u32>() % 10,
        });
        current += interval;
    }

    Ok(ModelAnalytics {
        model_id,
        start_time: start,
        end_time: end,
        granularity,
        data_points,
        summary: ModelStats {
            total_generations: 15420,
            total_revenue: 1542000,
            average_rating: 4.7,
            rating_count: 234,
            unique_users: 1250,
            active_workers: 45,
            avg_generation_time_ms: 850,
            success_rate: 98.5,
        },
        top_regions: vec![
            crate::models::RegionStats {
                region: "North America".to_string(),
                generations: 6500,
                percentage: 42.1,
            },
            crate::models::RegionStats {
                region: "Europe".to_string(),
                generations: 4800,
                percentage: 31.1,
            },
            crate::models::RegionStats {
                region: "Asia Pacific".to_string(),
                generations: 4120,
                percentage: 26.8,
            },
        ],
        retention_rate: 72.5,
    })
}

/// Create an A/B test for a model
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn create_ab_test(
    model_id: String,
    name: String,
    variants: Vec<crate::models::AbTestVariant>,
) -> Result<AbTest, String> {
    tracing::info!("Creating A/B test for model: {} - name: {}", model_id, name);

    if variants.is_empty() {
        return Err("A/B test must have at least one variant".to_string());
    }

    for variant in &variants {
        if variant.traffic_percentage < 1 || variant.traffic_percentage > 100 {
            return Err(format!(
                "Variant '{}' traffic_percentage must be between 1 and 100 (got {})",
                variant.variant_id, variant.traffic_percentage
            ));
        }
    }

    // Sum into u32 to avoid u8 overflow (e.g., 4 variants × 64% = 256 wraps to 0)
    let total_traffic: u32 = variants.iter().map(|v| v.traffic_percentage as u32).sum();
    if total_traffic != 100 {
        return Err("Traffic percentages must sum to 100%".to_string());
    }

    let test_id = uuid::Uuid::new_v4().to_string();

    Ok(AbTest {
        id: test_id,
        name,
        model_id,
        variants,
        started_at: chrono::Utc::now().timestamp_millis(),
        ended_at: None,
        is_active: true,
        winner_variant_id: None,
    })
}

/// Get A/B tests for a model
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_ab_tests(model_id: String) -> Result<Vec<AbTest>, String> {
    tracing::info!("Fetching A/B tests for model: {}", model_id);

    // Mock data
    Ok(vec![
        AbTest {
            id: "test-001".to_string(),
            name: "Prompt Enhancement Test".to_string(),
            model_id: model_id.clone(),
            variants: vec![
                crate::models::AbTestVariant {
                    variant_id: "A".to_string(),
                    model_version: "1.0.0".to_string(),
                    traffic_percentage: 50,
                    generations: 5230,
                    conversion_rate: 0.78,
                    avg_latency_ms: 820,
                },
                crate::models::AbTestVariant {
                    variant_id: "B".to_string(),
                    model_version: "1.1.0-beta".to_string(),
                    traffic_percentage: 50,
                    generations: 5180,
                    conversion_rate: 0.82,
                    avg_latency_ms: 790,
                },
            ],
            started_at: chrono::Utc::now().timestamp_millis() - 3 * 24 * 60 * 60 * 1000,
            ended_at: None,
            is_active: true,
            winner_variant_id: None,
        },
    ])
}

/// End an A/B test and declare a winner
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn end_ab_test(
    test_id: String,
    winner_variant_id: String,
) -> Result<AbTest, String> {
    tracing::info!("Ending A/B test: {} - winner: {}", test_id, winner_variant_id);

    // In production, this would update the database and apply the winner
    Ok(AbTest {
        id: test_id,
        name: "Completed Test".to_string(),
        model_id: "model-001".to_string(),
        variants: vec![],
        started_at: chrono::Utc::now().timestamp_millis() - 7 * 24 * 60 * 60 * 1000,
        ended_at: Some(chrono::Utc::now().timestamp_millis()),
        is_active: false,
        winner_variant_id: Some(winner_variant_id),
    })
}

/// Rate a marketplace model
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn rate_model(
    model_id: String,
    rating: u8,
    review: Option<String>,
) -> Result<ModelRating, String> {
    tracing::info!("Rating model: {} - rating: {}", model_id, rating);

    if rating < 1 || rating > 5 {
        return Err("Rating must be between 1 and 5".to_string());
    }

    Ok(ModelRating {
        model_id,
        rating,
        review,
        created_at: chrono::Utc::now().timestamp_millis(),
    })
}

/// Download a marketplace model (for workers)
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn download_marketplace_model(
    model_id: String,
) -> Result<MarketplaceModelDownload, String> {
    tracing::info!("Starting download for marketplace model: {}", model_id);

    // In production, this would initiate the actual download
    // For now, return a mock status
    Ok(MarketplaceModelDownload {
        model_id: model_id.clone(),
        model_name: "Mock Model".to_string(),
        status: MarketplaceDownloadStatus::Queued,
        progress: 0.0,
        downloaded_bytes: 0,
        total_bytes: 2_500_000_000, // 2.5GB
        speed_bps: 0,
        eta_seconds: None,
        error: None,
    })
}

/// Enable/disable a marketplace model for serving
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn set_marketplace_model_enabled(
    model_id: String,
    enabled: bool,
) -> Result<(), String> {
    tracing::info!("Setting marketplace model {} enabled: {}", model_id, enabled);
    Ok(())
}

/// Get models created by the current user
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_my_models() -> Result<Vec<MarketplaceModel>, String> {
    tracing::info!("Fetching user's models");

    // Return mock models owned by the user
    let all_models = generate_mock_marketplace_models();
    Ok(all_models.into_iter().take(3).collect())
}

/// Get model versions
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_model_versions(model_id: String) -> Result<Vec<ModelVersion>, String> {
    tracing::info!("Fetching versions for model: {}", model_id);

    Ok(vec![
        ModelVersion {
            version: "1.2.0".to_string(),
            release_notes: "Improved quality and reduced generation time".to_string(),
            size_bytes: 2_500_000_000,
            checksum: "abc123def456".to_string(),
            download_url: format!("https://storage.gpuhive.io/models/{}/v1.2.0", model_id),
            released_at: chrono::Utc::now().timestamp_millis(),
            is_latest: true,
        },
        ModelVersion {
            version: "1.1.0".to_string(),
            release_notes: "Added support for higher resolutions".to_string(),
            size_bytes: 2_400_000_000,
            checksum: "def456ghi789".to_string(),
            download_url: format!("https://storage.gpuhive.io/models/{}/v1.1.0", model_id),
            released_at: chrono::Utc::now().timestamp_millis() - 30 * 24 * 60 * 60 * 1000,
            is_latest: false,
        },
        ModelVersion {
            version: "1.0.0".to_string(),
            release_notes: "Initial release".to_string(),
            size_bytes: 2_300_000_000,
            checksum: "ghi789jkl012".to_string(),
            download_url: format!("https://storage.gpuhive.io/models/{}/v1.0.0", model_id),
            released_at: chrono::Utc::now().timestamp_millis() - 60 * 24 * 60 * 60 * 1000,
            is_latest: false,
        },
    ])
}

/// Upload a new model version
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn upload_model_version(
    model_id: String,
    version: String,
    release_notes: String,
) -> Result<String, String> {
    tracing::info!("Uploading new version {} for model: {}", version, model_id);

    // Return upload URL
    Ok(format!("https://storage.gpuhive.io/models/{}/v{}/upload", model_id, version))
}

/// Check for model updates
#[tauri::command]
#[instrument(fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn check_model_updates(
    installed_models: Vec<(String, String)>, // (model_id, current_version)
) -> Result<Vec<(String, ModelVersion)>, String> {
    tracing::info!("Checking for updates for {} models", installed_models.len());

    // Mock: return one update available
    if !installed_models.is_empty() {
        let (model_id, _) = &installed_models[0];
        Ok(vec![(
            model_id.clone(),
            ModelVersion {
                version: "1.2.1".to_string(),
                release_notes: "Bug fixes and performance improvements".to_string(),
                size_bytes: 2_500_000_000,
                checksum: "new123hash456".to_string(),
                download_url: format!("https://storage.gpuhive.io/models/{}/v1.2.1", model_id),
                released_at: chrono::Utc::now().timestamp_millis(),
                is_latest: true,
            },
        )])
    } else {
        Ok(vec![])
    }
}

// Helper function to generate mock marketplace models
fn generate_mock_marketplace_models() -> Vec<MarketplaceModel> {
    let now = chrono::Utc::now().timestamp_millis();

    vec![
        MarketplaceModel {
            id: "model-prod-photo-001".to_string(),
            name: "ProductShot Pro".to_string(),
            description: "Professional product photography model trained on 50,000+ e-commerce images. Perfect for creating clean, studio-quality product shots with customizable backgrounds.".to_string(),
            tagline: "Studio-quality product photos in seconds".to_string(),
            category: ModelCategory::ProductPhotography,
            tags: vec!["e-commerce".to_string(), "product".to_string(), "studio".to_string(), "professional".to_string()],
            base_model: "SDXL".to_string(),
            version: "1.2.0".to_string(),
            versions: vec![],
            size_bytes: 2_800_000_000,
            min_vram_mb: 8192,
            recommended_vram_mb: 12288,
            checksum: "abc123".to_string(),
            download_url: "https://storage.gpuhive.io/models/model-prod-photo-001".to_string(),
            preview_images: vec![
                "https://images.gpuhive.io/previews/prod-photo-1.jpg".to_string(),
                "https://images.gpuhive.io/previews/prod-photo-2.jpg".to_string(),
            ],
            creator: ModelCreator {
                id: "creator-001".to_string(),
                name: "AI Studios".to_string(),
                avatar_url: Some("https://avatars.gpuhive.io/ai-studios.png".to_string()),
                is_verified: true,
                total_models: 12,
                total_revenue: 5_000_000,
                average_rating: 4.8,
            },
            pricing: ModelPricing {
                price_per_generation: 150,
                creator_revenue_share: 70,
                worker_revenue_share: 20,
                platform_fee: 10,
                min_price: 50,
                max_price: 500,
            },
            access_type: ModelAccessType::Public,
            allowed_users: vec![],
            stats: ModelStats {
                total_generations: 125_000,
                total_revenue: 18_750_000,
                average_rating: 4.8,
                rating_count: 892,
                unique_users: 3_450,
                active_workers: 67,
                avg_generation_time_ms: 720,
                success_rate: 99.2,
            },
            is_installed: false,
            is_enabled: false,
            created_at: now - 90 * 24 * 60 * 60 * 1000,
            updated_at: now - 7 * 24 * 60 * 60 * 1000,
            auto_update_enabled: true,
        },
        MarketplaceModel {
            id: "model-anime-master-002".to_string(),
            name: "AnimeMaster XL".to_string(),
            description: "High-quality anime and manga style image generation. Supports various anime art styles from classic to modern, with excellent character consistency.".to_string(),
            tagline: "Create stunning anime art instantly".to_string(),
            category: ModelCategory::Anime,
            tags: vec!["anime".to_string(), "manga".to_string(), "character".to_string(), "illustration".to_string()],
            base_model: "SDXL".to_string(),
            version: "2.1.0".to_string(),
            versions: vec![],
            size_bytes: 3_200_000_000,
            min_vram_mb: 8192,
            recommended_vram_mb: 16384,
            checksum: "def456".to_string(),
            download_url: "https://storage.gpuhive.io/models/model-anime-master-002".to_string(),
            preview_images: vec![
                "https://images.gpuhive.io/previews/anime-1.jpg".to_string(),
                "https://images.gpuhive.io/previews/anime-2.jpg".to_string(),
            ],
            creator: ModelCreator {
                id: "creator-002".to_string(),
                name: "OtakuLabs".to_string(),
                avatar_url: Some("https://avatars.gpuhive.io/otakulabs.png".to_string()),
                is_verified: true,
                total_models: 8,
                total_revenue: 8_500_000,
                average_rating: 4.9,
            },
            pricing: ModelPricing {
                price_per_generation: 120,
                creator_revenue_share: 65,
                worker_revenue_share: 25,
                platform_fee: 10,
                min_price: 50,
                max_price: 500,
            },
            access_type: ModelAccessType::Public,
            allowed_users: vec![],
            stats: ModelStats {
                total_generations: 450_000,
                total_revenue: 54_000_000,
                average_rating: 4.9,
                rating_count: 2_340,
                unique_users: 12_500,
                active_workers: 134,
                avg_generation_time_ms: 850,
                success_rate: 99.5,
            },
            is_installed: true,
            is_enabled: true,
            created_at: now - 180 * 24 * 60 * 60 * 1000,
            updated_at: now - 14 * 24 * 60 * 60 * 1000,
            auto_update_enabled: true,
        },
        MarketplaceModel {
            id: "model-arch-viz-003".to_string(),
            name: "ArchViz Pro".to_string(),
            description: "Architectural visualization model for creating photorealistic renders of buildings, interiors, and landscapes. Trained on professional architectural photography.".to_string(),
            tagline: "Architectural renders made easy".to_string(),
            category: ModelCategory::Architecture,
            tags: vec!["architecture".to_string(), "interior".to_string(), "visualization".to_string(), "real-estate".to_string()],
            base_model: "SDXL".to_string(),
            version: "1.5.0".to_string(),
            versions: vec![],
            size_bytes: 2_600_000_000,
            min_vram_mb: 10240,
            recommended_vram_mb: 16384,
            checksum: "ghi789".to_string(),
            download_url: "https://storage.gpuhive.io/models/model-arch-viz-003".to_string(),
            preview_images: vec![
                "https://images.gpuhive.io/previews/arch-1.jpg".to_string(),
                "https://images.gpuhive.io/previews/arch-2.jpg".to_string(),
            ],
            creator: ModelCreator {
                id: "creator-003".to_string(),
                name: "DesignAI Co".to_string(),
                avatar_url: None,
                is_verified: false,
                total_models: 3,
                total_revenue: 1_200_000,
                average_rating: 4.5,
            },
            pricing: ModelPricing {
                price_per_generation: 200,
                creator_revenue_share: 70,
                worker_revenue_share: 20,
                platform_fee: 10,
                min_price: 100,
                max_price: 1000,
            },
            access_type: ModelAccessType::PayPerUse,
            allowed_users: vec![],
            stats: ModelStats {
                total_generations: 35_000,
                total_revenue: 7_000_000,
                average_rating: 4.5,
                rating_count: 156,
                unique_users: 890,
                active_workers: 23,
                avg_generation_time_ms: 1200,
                success_rate: 97.8,
            },
            is_installed: false,
            is_enabled: false,
            created_at: now - 45 * 24 * 60 * 60 * 1000,
            updated_at: now - 3 * 24 * 60 * 60 * 1000,
            auto_update_enabled: false,
        },
        MarketplaceModel {
            id: "model-portrait-004".to_string(),
            name: "PortraitPerfect".to_string(),
            description: "Professional portrait and headshot generation. Creates natural-looking portraits with excellent lighting and composition. Great for profile pictures and professional headshots.".to_string(),
            tagline: "Perfect portraits every time".to_string(),
            category: ModelCategory::Portrait,
            tags: vec!["portrait".to_string(), "headshot".to_string(), "face".to_string(), "professional".to_string()],
            base_model: "SD 1.5".to_string(),
            version: "3.0.0".to_string(),
            versions: vec![],
            size_bytes: 1_800_000_000,
            min_vram_mb: 4096,
            recommended_vram_mb: 8192,
            checksum: "jkl012".to_string(),
            download_url: "https://storage.gpuhive.io/models/model-portrait-004".to_string(),
            preview_images: vec![
                "https://images.gpuhive.io/previews/portrait-1.jpg".to_string(),
            ],
            creator: ModelCreator {
                id: "creator-004".to_string(),
                name: "PhotoGen AI".to_string(),
                avatar_url: Some("https://avatars.gpuhive.io/photogen.png".to_string()),
                is_verified: true,
                total_models: 5,
                total_revenue: 3_200_000,
                average_rating: 4.6,
            },
            pricing: ModelPricing {
                price_per_generation: 80,
                creator_revenue_share: 60,
                worker_revenue_share: 30,
                platform_fee: 10,
                min_price: 30,
                max_price: 300,
            },
            access_type: ModelAccessType::Public,
            allowed_users: vec![],
            stats: ModelStats {
                total_generations: 280_000,
                total_revenue: 22_400_000,
                average_rating: 4.6,
                rating_count: 1_890,
                unique_users: 8_900,
                active_workers: 89,
                avg_generation_time_ms: 450,
                success_rate: 99.1,
            },
            is_installed: false,
            is_enabled: false,
            created_at: now - 120 * 24 * 60 * 60 * 1000,
            updated_at: now - 21 * 24 * 60 * 60 * 1000,
            auto_update_enabled: true,
        },
        MarketplaceModel {
            id: "model-logo-005".to_string(),
            name: "LogoCraft".to_string(),
            description: "AI-powered logo and brand identity generator. Creates professional logos, icons, and brand elements with consistent style and quality.".to_string(),
            tagline: "Professional logos in minutes".to_string(),
            category: ModelCategory::Logo,
            tags: vec!["logo".to_string(), "branding".to_string(), "icon".to_string(), "design".to_string()],
            base_model: "SDXL".to_string(),
            version: "1.0.0".to_string(),
            versions: vec![],
            size_bytes: 2_100_000_000,
            min_vram_mb: 6144,
            recommended_vram_mb: 8192,
            checksum: "mno345".to_string(),
            download_url: "https://storage.gpuhive.io/models/model-logo-005".to_string(),
            preview_images: vec![
                "https://images.gpuhive.io/previews/logo-1.jpg".to_string(),
                "https://images.gpuhive.io/previews/logo-2.jpg".to_string(),
            ],
            creator: ModelCreator {
                id: "creator-005".to_string(),
                name: "BrandBot".to_string(),
                avatar_url: None,
                is_verified: false,
                total_models: 2,
                total_revenue: 450_000,
                average_rating: 4.3,
            },
            pricing: ModelPricing {
                price_per_generation: 250,
                creator_revenue_share: 75,
                worker_revenue_share: 15,
                platform_fee: 10,
                min_price: 100,
                max_price: 1000,
            },
            access_type: ModelAccessType::Private,
            allowed_users: vec!["user-001".to_string(), "user-002".to_string()],
            stats: ModelStats {
                total_generations: 12_000,
                total_revenue: 3_000_000,
                average_rating: 4.3,
                rating_count: 67,
                unique_users: 234,
                active_workers: 12,
                avg_generation_time_ms: 680,
                success_rate: 96.5,
            },
            is_installed: false,
            is_enabled: false,
            created_at: now - 30 * 24 * 60 * 60 * 1000,
            updated_at: now - 5 * 24 * 60 * 60 * 1000,
            auto_update_enabled: false,
        },
        MarketplaceModel {
            id: "model-fantasy-006".to_string(),
            name: "DreamscapeXL".to_string(),
            description: "Epic fantasy and sci-fi image generation. Perfect for game concept art, book covers, and creative projects requiring otherworldly imagery.".to_string(),
            tagline: "Bring your fantasy worlds to life".to_string(),
            category: ModelCategory::Fantasy,
            tags: vec!["fantasy".to_string(), "sci-fi".to_string(), "concept-art".to_string(), "game".to_string()],
            base_model: "SDXL".to_string(),
            version: "2.0.0".to_string(),
            versions: vec![],
            size_bytes: 3_500_000_000,
            min_vram_mb: 12288,
            recommended_vram_mb: 24576,
            checksum: "pqr678".to_string(),
            download_url: "https://storage.gpuhive.io/models/model-fantasy-006".to_string(),
            preview_images: vec![
                "https://images.gpuhive.io/previews/fantasy-1.jpg".to_string(),
                "https://images.gpuhive.io/previews/fantasy-2.jpg".to_string(),
                "https://images.gpuhive.io/previews/fantasy-3.jpg".to_string(),
            ],
            creator: ModelCreator {
                id: "creator-006".to_string(),
                name: "DreamForge Studios".to_string(),
                avatar_url: Some("https://avatars.gpuhive.io/dreamforge.png".to_string()),
                is_verified: true,
                total_models: 15,
                total_revenue: 12_000_000,
                average_rating: 4.9,
            },
            pricing: ModelPricing {
                price_per_generation: 180,
                creator_revenue_share: 68,
                worker_revenue_share: 22,
                platform_fee: 10,
                min_price: 80,
                max_price: 600,
            },
            access_type: ModelAccessType::Public,
            allowed_users: vec![],
            stats: ModelStats {
                total_generations: 320_000,
                total_revenue: 57_600_000,
                average_rating: 4.9,
                rating_count: 3_456,
                unique_users: 15_600,
                active_workers: 156,
                avg_generation_time_ms: 1100,
                success_rate: 98.9,
            },
            is_installed: true,
            is_enabled: false,
            created_at: now - 150 * 24 * 60 * 60 * 1000,
            updated_at: now - 10 * 24 * 60 * 60 * 1000,
            auto_update_enabled: true,
        },
    ]
}

// =============================================================================
// Worker Market Data Commands
// =============================================================================

/// Detailed market stats response for frontend
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketStatsResult {
    pub total_workers: u32,
    pub online_workers: u32,
    pub available_workers: u32,
    pub average_price: f64,
    pub average_reputation: f64,
    pub demand_level: String,
    pub jobs_completed_24h: u32,
    pub total_earnings_24h: f64,
    pub active_jobs: u32,
    pub models_available: std::collections::HashMap<String, u32>,
}

/// Pricing suggestion result for frontend
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PricingSuggestionResult {
    pub current_price: i32,
    pub suggested_price: i32,
    pub market_average: f64,
    pub demand_level: String,
    pub model: String,
    pub reasoning: String,
}

/// Get detailed market statistics from the coordinator
#[tauri::command]
pub async fn get_detailed_market_stats(
    state: State<'_, AppState>,
) -> Result<MarketStatsResult, String> {
    tracing::info!("Fetching detailed market stats");

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated".to_string());
    }

    match http_guard.get_detailed_market_stats().await {
        Ok(stats) => {
            tracing::info!("Fetched market stats: {} online workers, {} active jobs", stats.online_workers, stats.active_jobs);
            Ok(MarketStatsResult {
                total_workers: stats.total_workers,
                online_workers: stats.online_workers,
                available_workers: stats.available_workers,
                average_price: stats.average_price,
                average_reputation: stats.average_reputation,
                demand_level: stats.demand_level,
                jobs_completed_24h: stats.jobs_completed_24h,
                total_earnings_24h: stats.total_earnings_24h,
                active_jobs: stats.active_jobs,
                models_available: stats.models_available,
            })
        }
        Err(e) => {
            tracing::error!("Failed to fetch market stats: {}", e);
            Err(format!("Failed to fetch market stats: {}", e))
        }
    }
}

/// Get pricing suggestion for a specific model
#[tauri::command]
pub async fn get_pricing_suggestion(
    model: String,
    state: State<'_, AppState>,
) -> Result<PricingSuggestionResult, String> {
    tracing::info!("Fetching pricing suggestion for model: {}", model);

    let network_client = state.network_client.lock().await;
    let http = network_client.get_http_client();
    let http_guard = http.lock().await;

    if !http_guard.has_auth_token() {
        return Err("Worker not authenticated".to_string());
    }

    match http_guard.get_pricing_suggestion(&model).await {
        Ok(suggestion) => {
            tracing::info!(
                "Got pricing suggestion: current={}, suggested={}, demand={}",
                suggestion.current_price,
                suggestion.suggested_price,
                suggestion.demand_level
            );
            Ok(PricingSuggestionResult {
                current_price: suggestion.current_price,
                suggested_price: suggestion.suggested_price,
                market_average: suggestion.market_average,
                demand_level: suggestion.demand_level,
                model: suggestion.model,
                reasoning: suggestion.reasoning,
            })
        }
        Err(e) => {
            tracing::error!("Failed to get pricing suggestion: {}", e);
            Err(format!("Failed to get pricing suggestion: {}", e))
        }
    }
}
