//! Tauri commands for character management.
//!
//! These commands allow the frontend to manage characters through the coordinator API.
//! Characters are used for consistent identity generation with IP-Adapter-FaceID.

use serde::{Deserialize, Serialize};
use tauri::State;
use tracing::{info, instrument};

use crate::state::AppState;

/// Character summary for list view
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CharacterSummary {
    pub id: String,
    pub name: String,
    pub reference_count: u32,
    pub status: String,
    pub created_at: String,
    pub updated_at: String,
}

/// Full character details
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CharacterDetails {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub reference_count: u32,
    pub status: String,
    pub quality_score: Option<f32>,
    pub created_at: String,
    pub updated_at: String,
    pub references: Vec<CharacterReference>,
}

/// Character reference image
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CharacterReference {
    pub id: String,
    pub image_url: String,
    pub is_primary: bool,
    pub quality_score: Option<f32>,
    pub created_at: String,
}

/// Character DNA for inference
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CharacterDNA {
    pub character_id: String,
    pub version: String,
    pub face_embedding: String,
    pub style_embedding: Option<String>,
}

/// Response from list characters
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ListCharactersResponse {
    pub characters: Vec<CharacterSummary>,
    pub total: u32,
    pub has_more: bool,
}

/// List all characters for the current developer
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn list_characters(
    limit: Option<u32>,
    offset: Option<u32>,
    state: State<'_, AppState>,
) -> Result<ListCharactersResponse, String> {
    let network = state.network_client.lock().await;
    let http = network.get_http_client();

    let limit = limit.unwrap_or(20);
    let offset = offset.unwrap_or(0);

    let url = format!("/v1/characters?limit={}&offset={}", limit, offset);

    let response = http
        .lock()
        .await
        .get_json::<ListCharactersResponse>(&url)
        .await
        .map_err(|e| format!("Failed to list characters: {:?}", e))?;

    info!(
        "Listed {} characters (total: {})",
        response.characters.len(),
        response.total
    );

    Ok(response)
}

/// Get character details by ID
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_character(
    character_id: String,
    state: State<'_, AppState>,
) -> Result<CharacterDetails, String> {
    let network = state.network_client.lock().await;
    let http = network.get_http_client();

    let url = format!("/v1/characters/{}", character_id);

    let response = http
        .lock()
        .await
        .get_json::<CharacterDetails>(&url)
        .await
        .map_err(|e| format!("Failed to get character: {:?}", e))?;

    info!("Got character details: {} ({})", response.name, response.id);

    Ok(response)
}

/// Create a new character from reference images
///
/// # Arguments
/// * `name` - Character name
/// * `description` - Optional description
/// * `image_paths` - Paths to reference images on disk
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn create_character(
    name: String,
    description: Option<String>,
    image_paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<CharacterDetails, String> {
    if image_paths.is_empty() {
        return Err("At least one reference image is required".to_string());
    }

    let network = state.network_client.lock().await;
    let http = network.get_http_client();

    // Read images and encode as base64
    let mut images_base64 = Vec::new();
    for path in &image_paths {
        let image_data = tokio::fs::read(path)
            .await
            .map_err(|e| format!("Failed to read image {}: {}", path, e))?;
        let base64_data = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &image_data);
        images_base64.push(base64_data);
    }

    #[derive(Serialize)]
    struct CreateRequest {
        name: String,
        description: Option<String>,
        reference_images: Vec<String>,
    }

    let request = CreateRequest {
        name: name.clone(),
        description,
        reference_images: images_base64,
    };

    let response = http
        .lock()
        .await
        .post_json::<CreateRequest, CharacterDetails>("/v1/characters", &request)
        .await
        .map_err(|e| format!("Failed to create character: {:?}", e))?;

    info!(
        "Created character: {} ({}) with {} references",
        response.name,
        response.id,
        image_paths.len()
    );

    Ok(response)
}

/// Update character metadata
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn update_character(
    character_id: String,
    name: Option<String>,
    description: Option<String>,
    state: State<'_, AppState>,
) -> Result<CharacterDetails, String> {
    let network = state.network_client.lock().await;
    let http = network.get_http_client();

    #[derive(Serialize)]
    struct UpdateRequest {
        #[serde(skip_serializing_if = "Option::is_none")]
        name: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        description: Option<String>,
    }

    let request = UpdateRequest { name, description };
    let url = format!("/v1/characters/{}", character_id);

    let response = http
        .lock()
        .await
        .patch_json::<UpdateRequest, CharacterDetails>(&url, &request)
        .await
        .map_err(|e| format!("Failed to update character: {:?}", e))?;

    info!("Updated character: {} ({})", response.name, response.id);

    Ok(response)
}

/// Delete a character
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn delete_character(
    character_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let network = state.network_client.lock().await;
    let http = network.get_http_client();

    let url = format!("/v1/characters/{}", character_id);

    http.lock()
        .await
        .delete(&url)
        .await
        .map_err(|e| format!("Failed to delete character: {:?}", e))?;

    info!("Deleted character: {}", character_id);

    Ok(())
}

/// Get character DNA (embeddings) for inference
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_character_dna(
    character_id: String,
    state: State<'_, AppState>,
) -> Result<CharacterDNA, String> {
    let network = state.network_client.lock().await;
    let http = network.get_http_client();

    let url = format!("/v1/characters/{}/dna", character_id);

    let response = http
        .lock()
        .await
        .get_json::<CharacterDNA>(&url)
        .await
        .map_err(|e| format!("Failed to get character DNA: {:?}", e))?;

    info!(
        "Got DNA for character: {} (version: {})",
        response.character_id, response.version
    );

    Ok(response)
}

/// Add reference images to an existing character
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn add_character_references(
    character_id: String,
    image_paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<Vec<CharacterReference>, String> {
    if image_paths.is_empty() {
        return Err("At least one reference image is required".to_string());
    }

    let network = state.network_client.lock().await;
    let http = network.get_http_client();

    // Read images and encode as base64
    let mut images_base64 = Vec::new();
    for path in &image_paths {
        let image_data = tokio::fs::read(path)
            .await
            .map_err(|e| format!("Failed to read image {}: {}", path, e))?;
        let base64_data = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &image_data);
        images_base64.push(base64_data);
    }

    #[derive(Serialize)]
    struct AddReferencesRequest {
        images: Vec<String>,
    }

    #[derive(Deserialize)]
    struct AddReferencesResponse {
        references: Vec<CharacterReference>,
    }

    let request = AddReferencesRequest {
        images: images_base64,
    };
    let url = format!("/v1/characters/{}/references", character_id);

    let response = http
        .lock()
        .await
        .post_json::<AddReferencesRequest, AddReferencesResponse>(&url, &request)
        .await
        .map_err(|e| format!("Failed to add references: {:?}", e))?;

    info!(
        "Added {} references to character {}",
        response.references.len(),
        character_id
    );

    Ok(response.references)
}

/// Remove a reference image from a character
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn remove_character_reference(
    character_id: String,
    reference_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let network = state.network_client.lock().await;
    let http = network.get_http_client();

    let url = format!(
        "/v1/characters/{}/references/{}",
        character_id, reference_id
    );

    http.lock()
        .await
        .delete(&url)
        .await
        .map_err(|e| format!("Failed to remove reference: {:?}", e))?;

    info!(
        "Removed reference {} from character {}",
        reference_id, character_id
    );

    Ok(())
}

/// Check character extraction status
#[tauri::command]
#[instrument(skip(state), fields(request_id = %uuid::Uuid::new_v4().to_string()[..8]))]
pub async fn get_character_status(
    character_id: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let details = get_character(character_id, state).await?;
    Ok(details.status)
}
