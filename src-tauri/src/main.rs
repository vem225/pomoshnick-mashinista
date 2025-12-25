// Окончание console в release-сборках на Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    pomoshchnik_mashinista_lib::run()
}
