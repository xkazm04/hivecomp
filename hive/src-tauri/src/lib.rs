pub mod character;
pub mod commands;
pub mod crypto;
pub mod errors;
pub mod events;
pub mod jobs;
pub mod models;
pub mod network;
pub mod path_safety;
pub mod services;
pub mod state;
pub mod tracing_setup;

#[cfg(test)]
pub mod test_utils;

use state::AppState;
use tracing::error;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Initialize enhanced tracing with environment variable configuration
    tracing_setup::init_tracing();

    // Initialize application state with proper error handling
    let app_state = match AppState::try_new() {
        Ok(state) => state,
        Err(e) => {
            error!("Failed to initialize application state: {}", e.message);
            // On Windows, show a message box before panicking
            #[cfg(target_os = "windows")]
            {
                use std::ptr::null_mut;
                use std::ffi::CString;

                // Try to show a message box (best effort)
                if let (Ok(title), Ok(message)) = (
                    CString::new("GPU Hive - Initialization Error"),
                    CString::new(format!(
                        "{}\n\nRecovery suggestions:\n\
                        - Check if you have write permissions to the application data directory\n\
                        - Ensure you have sufficient disk space\n\
                        - Try running the application as administrator\n\
                        - Check if antivirus software is blocking file creation",
                        e.message
                    ))
                ) {
                    unsafe {
                        #[link(name = "user32")]
                        extern "system" {
                            fn MessageBoxA(hwnd: *mut std::ffi::c_void, text: *const i8, caption: *const i8, type_: u32) -> i32;
                        }
                        MessageBoxA(null_mut(), message.as_ptr(), title.as_ptr(), 0x10); // MB_ICONERROR
                    }
                }
            }
            panic!(
                "Failed to initialize application state: {}\n\nRecovery suggestions:\n\
                - Check if you have write permissions to the application data directory\n\
                - Ensure you have sufficient disk space\n\
                - Try running the application as administrator\n\
                - Check if antivirus software is blocking file creation",
                e.message
            );
        }
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            // GPU commands
            commands::detect_gpus,
            commands::get_gpu_info,
            commands::get_gpu_stats,
            commands::fetch_gpu_stats,
            commands::assess_gpu_capabilities,
            commands::start_gpu_monitoring,
            commands::stop_gpu_monitoring,
            commands::is_gpu_monitoring_active,
            // Worker commands
            commands::get_worker_state,
            commands::start_worker,
            commands::pause_worker,
            commands::resume_worker,
            commands::enable_gaming_mode,
            commands::disable_gaming_mode,
            commands::check_gaming_mode_expiration,
            commands::update_schedule,
            commands::update_constraints,
            commands::set_worker_mode,
            commands::cancel_current_job,
            // Model commands
            commands::get_available_models,
            commands::get_installed_models,
            commands::download_model,
            commands::cancel_model_download,
            commands::remove_model,
            commands::set_model_enabled,
            commands::get_model_download_progress,
            commands::check_model_exists,
            commands::check_models_exist,
            commands::check_dependency_exists,
            commands::verify_model_checksum,
            commands::get_model_hash,
            commands::get_partial_downloads,
            commands::get_partial_download_info,
            commands::cleanup_partial_downloads,
            // Settings commands
            commands::get_config,
            commands::save_config,
            commands::is_first_run,
            commands::select_gpu,
            commands::reset_config,
            commands::get_app_data_dir,
            commands::get_models_dir,
            // Stats commands
            commands::get_earnings,
            commands::get_job_stats,
            commands::get_activity_log,
            commands::get_daily_earnings,
            commands::clear_activity_log,
            // Onboarding commands
            commands::run_benchmark,
            commands::complete_onboarding,
            commands::get_earnings_estimate,
            commands::skip_benchmark,
            // Inference commands
            commands::run_test_generation,
            commands::get_sd_binary_path,
            commands::check_sd_binary_installed,
            // Engine commands
            commands::check_engine_installed,
            commands::get_engine_download_info,
            commands::download_engine,
            commands::remove_engine,
            // Network commands
            commands::register_worker,
            commands::connect_to_network,
            commands::disconnect_from_network,
            commands::get_network_status,
            commands::is_worker_registered,
            commands::update_worker_status,
            commands::get_coordinator_url,
            // Earnings commands
            commands::get_earnings_summary,
            commands::request_payout,
            commands::get_earnings_history,
            // Pricing commands
            commands::get_worker_pricing,
            commands::get_network_pricing_stats,
            commands::get_price_predictions,
            commands::get_hourly_forecast,
            commands::estimate_budget,
            commands::get_earnings_projection,
            commands::get_pricing_alerts,
            commands::mark_alert_read,
            commands::clear_pricing_alerts,
            // Network health commands
            commands::get_network_health_metrics,
            commands::ping_coordinator,
            commands::run_network_diagnostics,
            commands::run_speed_test,
            commands::start_network_health_monitoring,
            commands::record_network_reconnect,
            commands::get_connection_quality_color,
            // Benchmark commands
            commands::run_performance_benchmark,
            commands::get_optimization_tips,
            commands::get_network_benchmark_comparison,
            commands::get_benchmark_history,
            // Debug/tracing commands
            commands::get_command_history,
            commands::get_command_stats,
            commands::clear_command_history,
            commands::get_log_level,
            commands::is_json_logging_enabled,
            // Job queue commands
            commands::get_queue_stats,
            commands::get_model_queues,
            commands::get_visible_jobs,
            commands::get_priority_settings,
            commands::update_priority_settings,
            commands::set_work_mode,
            commands::update_pricing_floor,
            commands::update_model_preference,
            commands::get_queue_depth_analysis,
            commands::accept_queue_job,
            commands::get_job_details,
            commands::get_worker_job_history,
            commands::get_worker_queue_status,
            // Reputation commands
            commands::get_reputation_summary,
            commands::get_public_profile,
            commands::get_achievements,
            commands::get_recent_feedback,
            commands::get_profile_share_url,
            commands::set_featured_achievements,
            commands::get_featured_achievements,
            // Constraint enforcement commands
            commands::get_constraint_violation_status,
            commands::start_constraint_monitoring,
            commands::stop_constraint_monitoring,
            commands::check_constraints,
            commands::force_clear_constraint_violation,
            commands::can_accept_jobs,
            commands::update_constraint_enforcement_config,
            commands::get_constraint_enforcement_config,
            commands::is_constraint_monitoring_active,
            // Marketplace commands
            commands::get_marketplace_models,
            commands::get_marketplace_model,
            commands::upload_marketplace_model,
            commands::update_model_pricing,
            commands::update_model_access,
            commands::get_model_analytics,
            commands::create_ab_test,
            commands::get_ab_tests,
            commands::end_ab_test,
            commands::rate_model,
            commands::download_marketplace_model,
            commands::set_marketplace_model_enabled,
            commands::get_my_models,
            commands::get_model_versions,
            commands::upload_model_version,
            commands::check_model_updates,
            // Worker market stats commands
            commands::get_detailed_market_stats,
            commands::get_pricing_suggestion,
            // Opportunity and market intelligence commands
            commands::get_opportunity_alerts,
            commands::dismiss_opportunity_alert,
            commands::act_on_opportunity_alert,
            commands::clear_opportunity_alerts,
            commands::get_market_intelligence,
            commands::get_model_demands,
            commands::get_regional_pricing,
            commands::get_earning_windows,
            commands::get_heat_map_data,
            commands::detect_gaming_activity,
            commands::update_smart_scheduler_config,
            commands::schedule_worker_resume,
            commands::cancel_scheduled_resume,
            // Pool commands
            commands::get_pool_listings,
            commands::get_pool,
            commands::create_pool,
            commands::update_pool,
            commands::delete_pool,
            commands::get_my_pools,
            commands::get_pool_members,
            commands::join_pool,
            commands::leave_pool,
            commands::remove_pool_member,
            commands::update_member_role,
            commands::send_pool_invitation,
            commands::get_my_pool_invitations,
            commands::accept_pool_invitation,
            commands::decline_pool_invitation,
            commands::get_pool_join_requests,
            commands::approve_join_request,
            commands::reject_join_request,
            commands::get_pool_stats,
            commands::get_pool_activity,
            commands::get_pool_earnings_history,
            commands::get_member_pool_earnings,
            // Character commands
            commands::list_characters,
            commands::get_character,
            commands::create_character,
            commands::update_character,
            commands::delete_character,
            commands::get_character_dna,
            commands::add_character_references,
            commands::remove_character_reference,
            commands::get_character_status,
            // P2P commands
            commands::p2p_get_status,
            commands::p2p_is_available,
            commands::p2p_connect,
            commands::p2p_disconnect,
            commands::p2p_send_prompt,
            commands::p2p_abort,
            commands::p2p_get_config,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
