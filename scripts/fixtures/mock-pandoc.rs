/* CR-53 验证夹具：最小 Pandoc 替身（仅用于自动化，不进入产品）。
   行为：
   - `--version` → 打印版本串并以 0 退出（供 pandoc_available 探测）；
   - `-f <fmt> -t markdown --wrap=none <path>` → 读取入参文件，输出确定性的
     Markdown（含中文/表格/公式，验证 RT 无损与 UTF-8），以 0 退出。
   编译：rustc -O mock-pandoc.rs -o mock-pandoc.exe（verify-cr53.mjs 自动完成）。 */
use std::env;
use std::fs;

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.iter().any(|a| a == "--version") {
        println!("mock-pandoc 0.0.1 (CR-53 fixture)");
        return;
    }
    let mut fmt = String::new();
    let mut input = String::new();
    let mut i = 0;
    while i < args.len() {
        if args[i] == "-f" && i + 1 < args.len() {
            fmt = args[i + 1].clone();
            i += 2;
        } else if !args[i].starts_with('-') {
            input = args[i].clone();
            i += 1;
        } else {
            i += 1;
        }
    }
    let raw = fs::read_to_string(&input).unwrap_or_default();
    let first = raw.lines().next().unwrap_or("(空文件)").trim();
    println!("# 导入自 {}", fmt);
    println!();
    println!("> 源文件首行：{}", first);
    println!();
    println!("| 列 A | 列 B |");
    println!("| --- | --- |");
    println!("| 中文 | 表格 |");
    println!();
    println!("行内公式 $E=mc^2$ 与文本。");
}
