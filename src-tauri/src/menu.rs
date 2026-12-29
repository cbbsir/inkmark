use serde::Serialize;
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{App, Emitter};

#[derive(Debug, Clone, Serialize)]
pub struct MenuActionPayload {
    pub action: String,
}

pub fn setup_native_menu(app: &App) -> tauri::Result<()> {
    // App Submenu (macOS convention)
    let prefs = MenuItemBuilder::with_id("open_settings", "偏好设置...")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;

    let app_submenu = SubmenuBuilder::new(app, "MdEditor")
        .item(&PredefinedMenuItem::about(app, Some("关于 MdEditor"), None)?)
        .separator()
        .item(&prefs)
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;

    // File Submenu
    let new_file = MenuItemBuilder::with_id("file_new", "新建文档")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let open_file = MenuItemBuilder::with_id("file_open", "打开文件...")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let open_folder = MenuItemBuilder::with_id("folder_open", "打开文件夹...")
        .accelerator("CmdOrCtrl+Shift+O")
        .build(app)?;
    let save_file = MenuItemBuilder::with_id("file_save", "保存")
        .accelerator("CmdOrCtrl+S")
        .build(app)?;
    let save_as = MenuItemBuilder::with_id("file_save_as", "另存为...")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let export_pdf = MenuItemBuilder::with_id("export_pdf", "导出 PDF...")
        .accelerator("CmdOrCtrl+P")
        .build(app)?;
    let export_html = MenuItemBuilder::with_id("export_html", "导出独立 HTML...").build(app)?;
    let close_tab = MenuItemBuilder::with_id("tab_close", "关闭标签页")
        .accelerator("CmdOrCtrl+W")
        .build(app)?;

    let file_submenu = SubmenuBuilder::new(app, "文件")
        .item(&new_file)
        .item(&open_file)
        .item(&open_folder)
        .separator()
        .item(&save_file)
        .item(&save_as)
        .separator()
        .item(&export_pdf)
        .item(&export_html)
        .separator()
        .item(&close_tab)
        .build()?;

    // Edit Submenu (Predefined items ensure native WKWebView clipboard/undo reliability)
    let copy_rich_text = MenuItemBuilder::with_id("copy_rich_text", "复制为富文本")
        .accelerator("CmdOrCtrl+Shift+C")
        .build(app)?;
    let find = MenuItemBuilder::with_id("edit_find", "查找")
        .accelerator("CmdOrCtrl+F")
        .build(app)?;
    let replace = MenuItemBuilder::with_id("edit_replace", "查找并替换")
        .accelerator("CmdOrCtrl+Alt+F")
        .build(app)?;
    let global_search = MenuItemBuilder::with_id("edit_global_search", "工作区全局搜索")
        .accelerator("CmdOrCtrl+Shift+F")
        .build(app)?;

    let edit_submenu = SubmenuBuilder::new(app, "编辑")
        .item(&PredefinedMenuItem::undo(app, Some("撤销"))?)
        .item(&PredefinedMenuItem::redo(app, Some("重做"))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some("剪切"))?)
        .item(&PredefinedMenuItem::copy(app, Some("复制"))?)
        .item(&copy_rich_text)
        .item(&PredefinedMenuItem::paste(app, Some("粘贴"))?)
        .item(&PredefinedMenuItem::select_all(app, Some("全选"))?)
        .separator()
        .item(&find)
        .item(&replace)
        .item(&global_search)
        .build()?;

    // Format Submenu
    let h1 = MenuItemBuilder::with_id("fmt_h1", "一级标题")
        .accelerator("CmdOrCtrl+1")
        .build(app)?;
    let h2 = MenuItemBuilder::with_id("fmt_h2", "二级标题")
        .accelerator("CmdOrCtrl+2")
        .build(app)?;
    let h3 = MenuItemBuilder::with_id("fmt_h3", "三级标题")
        .accelerator("CmdOrCtrl+3")
        .build(app)?;
    let bold = MenuItemBuilder::with_id("fmt_bold", "加粗")
        .accelerator("CmdOrCtrl+B")
        .build(app)?;
    let italic = MenuItemBuilder::with_id("fmt_italic", "斜体")
        .accelerator("CmdOrCtrl+I")
        .build(app)?;
    let strike = MenuItemBuilder::with_id("fmt_strike", "删除线")
        .accelerator("Alt+Shift+5")
        .build(app)?;
    let inline_code = MenuItemBuilder::with_id("fmt_code", "行内代码")
        .accelerator("CmdOrCtrl+E")
        .build(app)?;
    let code_block = MenuItemBuilder::with_id("fmt_code_block", "代码块")
        .accelerator("CmdOrCtrl+Alt+C")
        .build(app)?;
    let quote = MenuItemBuilder::with_id("fmt_quote", "引用")
        .accelerator("CmdOrCtrl+Alt+Q")
        .build(app)?;
    let task_list = MenuItemBuilder::with_id("fmt_task_list", "任务列表").build(app)?;
    let insert_table = MenuItemBuilder::with_id("fmt_table", "插入表格")
        .accelerator("CmdOrCtrl+T")
        .build(app)?;

    let format_submenu = SubmenuBuilder::new(app, "格式")
        .item(&h1)
        .item(&h2)
        .item(&h3)
        .separator()
        .item(&bold)
        .item(&italic)
        .item(&strike)
        .item(&inline_code)
        .separator()
        .item(&code_block)
        .item(&quote)
        .item(&task_list)
        .item(&insert_table)
        .build()?;

    // View Submenu
    let toggle_sidebar = MenuItemBuilder::with_id("view_toggle_sidebar", "显示 / 隐藏侧边栏")
        .accelerator("CmdOrCtrl+Shift+L")
        .build(app)?;
    let view_files = MenuItemBuilder::with_id("view_sidebar_files", "文件树视图").build(app)?;
    let view_outline = MenuItemBuilder::with_id("view_sidebar_outline", "文档大纲视图").build(app)?;
    let toggle_source = MenuItemBuilder::with_id("view_toggle_source", "切换源代码模式")
        .accelerator("CmdOrCtrl+/")
        .build(app)?;
    let toggle_focus = MenuItemBuilder::with_id("view_toggle_focus", "专注模式")
        .accelerator("F8")
        .build(app)?;
    let toggle_typewriter = MenuItemBuilder::with_id("view_toggle_typewriter", "打字机模式")
        .accelerator("F9")
        .build(app)?;

    let view_submenu = SubmenuBuilder::new(app, "视图")
        .item(&toggle_sidebar)
        .item(&view_files)
        .item(&view_outline)
        .separator()
        .item(&toggle_source)
        .separator()
        .item(&toggle_focus)
        .item(&toggle_typewriter)
        .build()?;

    // Themes Submenu
    let theme_github = MenuItemBuilder::with_id("theme_github", "GitHub（亮色）").build(app)?;
    let theme_night = MenuItemBuilder::with_id("theme_night", "Night（暗夜）").build(app)?;
    let theme_newsprint = MenuItemBuilder::with_id("theme_newsprint", "Newsprint（护眼米纸）").build(app)?;
    let open_themes_dir =
        MenuItemBuilder::with_id("open_themes_folder", "打开自定义主题目录...").build(app)?;

    let theme_submenu = SubmenuBuilder::new(app, "主题")
        .item(&theme_github)
        .item(&theme_night)
        .item(&theme_newsprint)
        .separator()
        .item(&open_themes_dir)
        .build()?;

    // Window Submenu
    let window_submenu = SubmenuBuilder::new(app, "窗口")
        .minimize()
        .maximize()
        .separator()
        .close_window()
        .build()?;

    let menu = MenuBuilder::new(app)
        .items(&[
            &app_submenu,
            &file_submenu,
            &edit_submenu,
            &format_submenu,
            &view_submenu,
            &theme_submenu,
            &window_submenu,
        ])
        .build()?;

    app.set_menu(menu)?;

    app.on_menu_event(move |app_handle, event| {
        let action = event.id().as_ref().to_string();
        let _ = app_handle.emit("menu-action", MenuActionPayload { action });
    });

    Ok(())
}
