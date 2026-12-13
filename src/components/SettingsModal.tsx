import React from "react";
import { FolderOpen, RefreshCw, X } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { BUILTIN_THEMES } from "../lib/markdown";
import { getThemesFolderPath, openInSystemFileManager } from "../lib/tauri";

export const SettingsModal: React.FC = () => {
  const open = useAppStore((s) => s.settingsOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setTheme = useAppStore((s) => s.setTheme);
  const customThemes = useAppStore((s) => s.customThemes);
  const refreshCustomThemes = useAppStore((s) => s.refreshCustomThemes);
  const showToast = useAppStore((s) => s.showToast);

  if (!open) return null;

  const handleOpenThemesDir = async () => {
    try {
      const folder = await getThemesFolderPath();
      if (folder) {
        await openInSystemFileManager(folder);
      } else {
        showToast("当前在浏览器预览模式，无法打开本地主题目录", "info");
      }
    } catch (err) {
      showToast(`打开主题目录失败: ${String(err)}`, "error");
    }
  };

  return (
    <div
      className="inkmark-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="偏好设置"
      onClick={() => setSettingsOpen(false)}
    >
      <div className="inkmark-modal is-settings" onClick={(e) => e.stopPropagation()}>
        <div className="inkmark-modal-header">
          <h3>偏好设置</h3>
          <button
            type="button"
            className="inkmark-icon-btn"
            onClick={() => setSettingsOpen(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="inkmark-settings-body">
          <section className="inkmark-setting-group">
            <h4>外观与主题</h4>
            <div className="inkmark-setting-row">
              <label htmlFor="theme-select">当前主题</label>
              <div className="inkmark-setting-inline">
                <select
                  id="theme-select"
                  value={settings.theme}
                  onChange={(e) => void setTheme(e.target.value)}
                >
                  {BUILTIN_THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                  {customThemes.map((c) => (
                    <option key={c} value={c}>
                      {c} (自定义 CSS)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="inkmark-btn-ghost"
                  title="打开自定义 CSS 主题文件夹"
                  onClick={() => void handleOpenThemesDir()}
                >
                  <FolderOpen size={14} /> 主题目录
                </button>
                <button
                  type="button"
                  className="inkmark-icon-btn"
                  title="重新扫描自定义主题"
                  onClick={() => void refreshCustomThemes()}
                >
                  <RefreshCw size={14} />
                </button>
              </div>
            </div>

            <div className="inkmark-setting-row">
              <label htmlFor="font-size-range">正文字号 ({settings.fontSize}px)</label>
              <input
                id="font-size-range"
                type="range"
                min={13}
                max={22}
                value={settings.fontSize}
                onChange={(e) => void updateSettings({ fontSize: Number(e.target.value) })}
              />
            </div>

            <div className="inkmark-setting-row">
              <label htmlFor="max-width-range">阅读栏最大宽度 ({settings.maxWidth}px)</label>
              <input
                id="max-width-range"
                type="range"
                min={640}
                max={1200}
                step={20}
                value={settings.maxWidth}
                onChange={(e) => void updateSettings({ maxWidth: Number(e.target.value) })}
              />
            </div>
          </section>

          <section className="inkmark-setting-group">
            <h4>保存与图片资源</h4>
            <div className="inkmark-setting-row">
              <label htmlFor="autosave-toggle">防抖自动保存</label>
              <input
                id="autosave-toggle"
                type="checkbox"
                checked={settings.autoSave}
                onChange={(e) => void updateSettings({ autoSave: e.target.checked })}
              />
            </div>

            <div className="inkmark-setting-row">
              <label htmlFor="autosave-delay">自动保存延迟 (毫秒)</label>
              <select
                id="autosave-delay"
                value={settings.autoSaveDelayMs}
                disabled={!settings.autoSave}
                onChange={(e) =>
                  void updateSettings({ autoSaveDelayMs: Number(e.target.value) })
                }
              >
                <option value={800}>800ms</option>
                <option value={1500}>1500ms（推荐）</option>
                <option value={3000}>3000ms</option>
              </select>
            </div>

            <div className="inkmark-setting-row">
              <label htmlFor="image-strategy">粘贴/拖入图片归档目录</label>
              <select
                id="image-strategy"
                value={settings.imageAssetStrategy}
                onChange={(e) =>
                  void updateSettings({
                    imageAssetStrategy: e.target.value as "assets" | "filename_assets",
                  })
                }
              >
                <option value="assets">./assets/（同级共享目录）</option>
                <option value="filename_assets">./&lt;文档名&gt;.assets/（按文档隔离）</option>
              </select>
            </div>
          </section>

          <section className="inkmark-setting-group">
            <h4>写作辅助模式</h4>
            <div className="inkmark-setting-row">
              <label htmlFor="focus-toggle">专注模式（淡化非当前段落）</label>
              <input
                id="focus-toggle"
                type="checkbox"
                checked={settings.focusMode}
                onChange={(e) => void updateSettings({ focusMode: e.target.checked })}
              />
            </div>
            <div className="inkmark-setting-row">
              <label htmlFor="typewriter-toggle">打字机模式（光标保持垂直居中）</label>
              <input
                id="typewriter-toggle"
                type="checkbox"
                checked={settings.typewriterMode}
                onChange={(e) => void updateSettings({ typewriterMode: e.target.checked })}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
