fn main() {
    // tauri::generate_context! embeds the app icons at compile time; rebuild when they change.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
