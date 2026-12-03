#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
// The binary is named "Downwrite" to match the app (see Cargo.toml).
#![allow(non_snake_case)]
fn main() { downwrite_lib::run() }
