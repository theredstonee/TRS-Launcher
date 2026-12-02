//! Weihnachten 2026: Adventskalender, Geschenke-Suche, Wichteln.

use tauri::State;
use trs_core::trs_api::christmas::{ChristmasReward, ChristmasState, DoorOpened, GiftFound, Presents};

use crate::LauncherState;
use crate::error::CommandResult;

#[tauri::command]
pub async fn christmas_state(launcher: State<'_, LauncherState>) -> CommandResult<ChristmasState> {
    Ok(launcher.christmas_state().await?)
}

#[tauri::command]
pub async fn christmas_open_door(launcher: State<'_, LauncherState>, door: u8) -> CommandResult<DoorOpened> {
    Ok(launcher.christmas_open_door(door).await?)
}

#[tauri::command]
pub async fn christmas_find_gift(launcher: State<'_, LauncherState>, id: String) -> CommandResult<GiftFound> {
    Ok(launcher.christmas_find_gift(&id).await?)
}

#[tauri::command]
pub async fn christmas_presents(launcher: State<'_, LauncherState>) -> CommandResult<Presents> {
    Ok(launcher.christmas_presents().await?)
}

#[tauri::command]
pub async fn christmas_send_present(launcher: State<'_, LauncherState>, to: String, kind: String, item: String, paper: String) -> CommandResult<()> {
    Ok(launcher.christmas_send_present(&to, &kind, &item, &paper).await?)
}

#[tauri::command]
pub async fn christmas_unwrap_present(launcher: State<'_, LauncherState>, id: String) -> CommandResult<Option<ChristmasReward>> {
    Ok(launcher.christmas_unwrap_present(&id).await?)
}
