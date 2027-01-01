//! Jahresrückblick: Befehle für Übersicht, Auswertung und Teilen.

use std::sync::Arc;

use serde_json::json;
use tauri::{AppHandle, Emitter, State};
use trs_core::trs_api::share::SharedImage;
use trs_core::year_review::report::{AvailableYear, YearReview};

use crate::LauncherState;
use crate::error::CommandResult;

#[tauri::command]
pub async fn year_review_available(launcher: State<'_, LauncherState>) -> CommandResult<Option<AvailableYear>> {
    Ok(launcher.year_review_available().await?)
}

#[tauri::command]
pub async fn year_review(app: AppHandle, launcher: State<'_, LauncherState>, year: i32) -> CommandResult<YearReview> {
    let progress = Arc::new(move |done: usize, total: usize| {
        if let Err(e) = app.emit("year-review-progress", json!({ "done": done, "total": total })) {
            log::debug!("year-review-progress konnte nicht gesendet werden: {e}");
        }
    });
    Ok(launcher.year_review(year, progress).await?)
}

#[tauri::command]
pub async fn year_review_share(launcher: State<'_, LauncherState>, png: Vec<u8>) -> CommandResult<SharedImage> {
    Ok(launcher.share_png(png).await?)
}
