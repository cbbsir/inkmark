use std::env;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use url::Url;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct LocalPlantUmlCommand {
    pub program: String,
    pub args: Vec<String>,
}

pub(crate) fn missing_local_plantuml_message() -> String {
    "未检测到本地 PlantUML 可执行程序。请在终端运行 `brew install plantuml` 安装，或在「设置 → 图表与 PlantUML」中指定自定义路径（支持可执行文件或 plantuml.jar），或切换为服务器渲染模式。".to_string()
}

pub(crate) fn validate_server_url(raw_url: &str) -> Result<String, String> {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() {
        return Err(
            "PlantUML 服务器地址为空。请在「设置 → 图表与 PlantUML」中填写以 http:// 或 https:// 开头的服务器地址（例如 https://www.plantuml.com/plantuml/svg/）。"
                .to_string(),
        );
    }

    if trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("PlantUML 服务器地址包含非法空白或控制字符。".to_string());
    }

    let parsed = Url::parse(trimmed)
        .map_err(|_| format!("PlantUML 服务器地址格式无效，请使用 http:// 或 https:// 开头: {trimmed}"))?;

    match parsed.scheme() {
        "http" | "https" => {}
        scheme => {
            return Err(format!(
                "PlantUML 服务器地址仅支持 http:// 或 https:// 协议（当前为 {scheme}://）"
            ));
        }
    }

    if parsed.host_str().is_none() {
        return Err(format!("PlantUML 服务器地址缺少有效主机名: {trimmed}"));
    }

    Ok(trimmed.to_string())
}

pub(crate) fn encode_plantuml_hex(source: &str) -> String {
    let mut out = String::with_capacity(2 + source.len() * 2);
    out.push_str("~h");
    for byte in source.as_bytes() {
        use std::fmt::Write as _;
        let _ = write!(&mut out, "{byte:02x}");
    }
    out
}

pub(crate) fn build_hex_get_url(server_url: &str, source: &str) -> String {
    let base = server_url.trim_end_matches('/');
    let encoded = encode_plantuml_hex(source);
    if base.ends_with("/plantuml") {
        format!("{base}/svg/{encoded}")
    } else {
        format!("{base}/{encoded}")
    }
}

pub(crate) fn extract_svg_fragment(raw: &str) -> Result<String, String> {
    let start = raw
        .find("<svg")
        .ok_or_else(|| "PlantUML 未返回有效的 SVG 内容。".to_string())?;
    let end = raw
        .rfind("</svg>")
        .ok_or_else(|| "PlantUML 返回的 SVG 内容不完整。".to_string())?;
    if end < start {
        return Err("PlantUML 返回的 SVG 标签顺序异常。".to_string());
    }
    Ok(raw[start..end + "</svg>".len()].to_string())
}

fn find_plantuml_in_paths(extra_candidates: &[&str]) -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    let bin_name = "plantuml.exe";
    #[cfg(not(target_os = "windows"))]
    let bin_name = "plantuml";

    if let Some(path_env) = env::var_os("PATH") {
        for dir in env::split_paths(&path_env) {
            let candidate = dir.join(bin_name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    for candidate in extra_candidates {
        let p = Path::new(candidate);
        if p.is_file() {
            return Some(p.to_path_buf());
        }
    }

    None
}

pub(crate) fn resolve_local_plantuml_command_with_candidates(
    custom_path: &str,
    extra_candidates: &[&str],
) -> Result<LocalPlantUmlCommand, String> {
    let trimmed = custom_path.trim();
    if !trimmed.is_empty() {
        let is_jar = trimmed.to_ascii_lowercase().ends_with(".jar");
        let looks_like_path = is_jar || trimmed.contains('/') || trimmed.contains('\\');
        if looks_like_path && !Path::new(trimmed).is_file() {
            return Err(format!("指定的 PlantUML 路径不存在: {trimmed}"));
        }

        if is_jar {
            return Ok(LocalPlantUmlCommand {
                program: "java".to_string(),
                args: vec![
                    "-jar".to_string(),
                    trimmed.to_string(),
                    "-tsvg".to_string(),
                    "-pipe".to_string(),
                    "-charset".to_string(),
                    "UTF-8".to_string(),
                ],
            });
        }

        return Ok(LocalPlantUmlCommand {
            program: trimmed.to_string(),
            args: vec![
                "-tsvg".to_string(),
                "-pipe".to_string(),
                "-charset".to_string(),
                "UTF-8".to_string(),
            ],
        });
    }

    let found = find_plantuml_in_paths(extra_candidates)
        .ok_or_else(missing_local_plantuml_message)?;

    Ok(LocalPlantUmlCommand {
        program: found.to_string_lossy().into_owned(),
        args: vec![
            "-tsvg".to_string(),
            "-pipe".to_string(),
            "-charset".to_string(),
            "UTF-8".to_string(),
        ],
    })
}

fn augmented_path_env() -> String {
    let current = env::var("PATH").unwrap_or_default();
    let extras = ["/opt/homebrew/bin", "/usr/local/bin"];
    let mut parts: Vec<String> = if current.is_empty() {
        Vec::new()
    } else {
        current.split(':').map(|s| s.to_string()).collect()
    };
    for extra in extras {
        if !parts.iter().any(|p| p == extra) {
            parts.push(extra.to_string());
        }
    }
    parts.join(":")
}

fn render_plantuml_local(source: &str, custom_path: &str) -> Result<String, String> {
    let resolved = resolve_local_plantuml_command_with_candidates(
        custom_path,
        &["/opt/homebrew/bin/plantuml", "/usr/local/bin/plantuml"],
    )?;

    let mut cmd = Command::new(&resolved.program);
    cmd.args(&resolved.args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(not(target_os = "windows"))]
    {
        cmd.env("PATH", augmented_path_env());
    }

    let mut child = cmd.spawn().map_err(|err| {
        if resolved.program == "java" {
            format!("无法启动 Java 运行 PlantUML JAR（请确认已安装 JDK/JRE）: {err}")
        } else {
            format!(
                "无法启动本地 PlantUML（{}）: {err}。可尝试运行 `brew install plantuml` 或在设置中检查路径。",
                resolved.program
            )
        }
    })?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(source.as_bytes())
            .map_err(|e| format!("向 PlantUML 写入源码失败: {e}"))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("等待 PlantUML 进程输出失败: {e}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();

    if !output.status.success() {
        if !stderr.is_empty() {
            return Err(format!("PlantUML 渲染错误: {stderr}"));
        }
        if let Ok(svg) = extract_svg_fragment(&stdout) {
            return Ok(svg);
        }
        return Err(format!(
            "PlantUML 进程异常退出（code: {:?}）",
            output.status.code()
        ));
    }

    extract_svg_fragment(&stdout)
}

fn run_curl_post(url: &str, source: &str) -> Result<String, String> {
    let mut child = Command::new("curl")
        .args([
            "-fsS",
            "--max-time",
            "15",
            "-X",
            "POST",
            "-H",
            "Content-Type: text/plain; charset=utf-8",
            "-H",
            "Accept: image/svg+xml",
            "--data-binary",
            "@-",
            "--",
            url,
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("无法调用系统 curl 请求 PlantUML 服务器: {e}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(source.as_bytes())
            .map_err(|e| format!("写入 curl 请求体失败: {e}"))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("等待 curl 响应失败: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            format!("请求 PlantUML 服务器失败（HTTP/网络错误，code: {:?}）", output.status.code())
        } else {
            stderr
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    extract_svg_fragment(&stdout)
}

fn run_curl_get_hex(server_url: &str, source: &str) -> Result<String, String> {
    let get_url = build_hex_get_url(server_url, source);
    let output = Command::new("curl")
        .args([
            "-fsS",
            "--max-time",
            "15",
            "-H",
            "Accept: image/svg+xml",
            "--",
            &get_url,
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("无法调用系统 curl 请求 PlantUML 服务器: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            format!("PlantUML 服务器请求失败（code: {:?}）", output.status.code())
        } else {
            stderr
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    extract_svg_fragment(&stdout)
}

fn render_plantuml_server(source: &str, server_url: &str) -> Result<String, String> {
    let valid_url = validate_server_url(server_url)?;

    match run_curl_post(&valid_url, source) {
        Ok(svg) => Ok(svg),
        Err(post_err) => match run_curl_get_hex(&valid_url, source) {
            Ok(svg) => Ok(svg),
            Err(get_err) => Err(format!(
                "无法从 PlantUML 服务器 ({valid_url}) 渲染图表：{get_err}（POST 尝试: {post_err}）"
            )),
        },
    }
}

pub(crate) fn render_plantuml_sync(
    source: &str,
    mode: &str,
    custom_path: &str,
    server_url: &str,
) -> Result<String, String> {
    if source.trim().is_empty() {
        return Err("PlantUML 图表源码为空。".to_string());
    }

    match mode.trim() {
        "" | "local" => render_plantuml_local(source, custom_path),
        "server" => render_plantuml_server(source, server_url),
        other => Err(format!("不支持的 PlantUML 渲染模式: {other}")),
    }
}

#[tauri::command]
pub async fn render_plantuml(
    source: String,
    mode: String,
    custom_path: String,
    server_url: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        render_plantuml_sync(&source, &mode, &custom_path, &server_url)
    })
    .await
    .map_err(|e| format!("PlantUML 渲染任务执行失败: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn validate_server_url_accepts_http_and_https() {
        assert_eq!(
            validate_server_url("https://www.plantuml.com/plantuml/svg/").unwrap(),
            "https://www.plantuml.com/plantuml/svg/"
        );
        assert_eq!(
            validate_server_url("  http://localhost:8080/svg  ").unwrap(),
            "http://localhost:8080/svg"
        );
    }

    #[test]
    fn validate_server_url_rejects_empty_and_unsafe_schemes() {
        assert!(validate_server_url("").is_err());
        assert!(validate_server_url("   ").is_err());
        assert!(validate_server_url("file:///etc/passwd").is_err());
        assert!(validate_server_url("javascript:alert(1)").is_err());
        assert!(validate_server_url("ftp://example.com/svg").is_err());
        assert!(validate_server_url("https://example.com/svg --config").is_err());
    }

    #[test]
    fn resolve_local_jar_and_binary_paths() {
        let dir = tempdir().unwrap();
        let jar = dir.path().join("plantuml.jar");
        let bin = dir.path().join("plantuml");
        fs::write(&jar, b"fake jar").unwrap();
        fs::write(&bin, b"fake bin").unwrap();

        let jar_cmd = resolve_local_plantuml_command_with_candidates(jar.to_str().unwrap(), &[])
            .expect("jar should resolve");
        assert_eq!(jar_cmd.program, "java");
        assert_eq!(jar_cmd.args[0], "-jar");
        assert_eq!(jar_cmd.args[1], jar.to_str().unwrap());
        assert!(jar_cmd.args.contains(&"-tsvg".to_string()));
        assert!(jar_cmd.args.contains(&"-pipe".to_string()));

        let bin_cmd = resolve_local_plantuml_command_with_candidates(bin.to_str().unwrap(), &[])
            .expect("binary should resolve");
        assert_eq!(bin_cmd.program, bin.to_str().unwrap());
        assert!(bin_cmd.args.contains(&"-tsvg".to_string()));
        assert!(bin_cmd.args.contains(&"-pipe".to_string()));
    }

    #[test]
    fn resolve_missing_custom_path_returns_error() {
        let err = resolve_local_plantuml_command_with_candidates(
            "/nonexistent/path/to/plantuml.jar",
            &[],
        )
        .unwrap_err();
        assert!(err.contains("不存在"));
    }

    #[test]
    fn missing_local_message_guides_homebrew_install() {
        let msg = missing_local_plantuml_message();
        assert!(msg.contains("brew install plantuml"));
    }

    #[test]
    fn extract_svg_fragment_strips_xml_header() {
        let raw = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg width=\"100\"><g/></svg>\n";
        assert_eq!(extract_svg_fragment(raw).unwrap(), "<svg width=\"100\"><g/></svg>");
        assert!(extract_svg_fragment("plain text error").is_err());
    }

    #[test]
    fn hex_encoding_and_url_building() {
        assert_eq!(encode_plantuml_hex("AB"), "~h4142");
        assert_eq!(
            build_hex_get_url("https://www.plantuml.com/plantuml/svg/", "AB"),
            "https://www.plantuml.com/plantuml/svg/~h4142"
        );
        assert_eq!(
            build_hex_get_url("https://www.plantuml.com/plantuml", "AB"),
            "https://www.plantuml.com/plantuml/svg/~h4142"
        );
    }

    #[test]
    fn render_plantuml_sync_rejects_empty_source_and_unknown_mode() {
        assert!(render_plantuml_sync("   ", "local", "", "").is_err());
        assert!(render_plantuml_sync("@startuml\nA->B\n@enduml", "invalid", "", "").is_err());
    }
}
