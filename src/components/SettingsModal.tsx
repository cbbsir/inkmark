import React, { useEffect } from "react";
import { FolderOpen, RefreshCw, X } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { BUILTIN_THEMES } from "../lib/markdown";
import { getThemesFolderPath, openInSystemFileManager } from "../lib/tauri";

interface ToggleSwitchProps {
  id: string;
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  id,
  checked,
  label,
  onChange,
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    className={`inkmark-switch ${checked ? "is-checked" : ""}`}
    onClick={() => onChange(!checked)}
  >
    <span className="inkmark-switch-thumb" />
  </button>
);

export const SettingsModal: React.FC = () => {
  const open = useAppStore((s) => s.settingsOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setTheme = useAppStore((s) => s.setTheme);
  const customThemes = useAppStore((s) => s.customThemes);
  const refreshCustomThemes = useAppStore((s) => s.refreshCustomThemes);
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSettingsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setSettingsOpen]);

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

  const fontSizePct = ((settings.fontSize - 13) / (22 - 13)) * 100;
  const maxWidthPct = ((settings.maxWidth - 640) / (1200 - 640)) * 100;
  const plantumlMode = settings.plantumlMode ?? "local";
  const plantumlPath = settings.plantumlPath ?? "";
  const plantumlServerUrl = settings.plantumlServerUrl ?? "";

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
            aria-label="关闭设置"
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
              <label htmlFor="font-size-range">正文字号</label>
              <div className="inkmark-slider-wrap">
                <input
                  id="font-size-range"
                  type="range"
                  className="inkmark-slider"
                  min={13}
                  max={22}
                  value={settings.fontSize}
                  style={{ "--slider-pct": `${fontSizePct}%` } as React.CSSProperties}
                  onChange={(e) =>
                    void updateSettings({ fontSize: Number(e.target.value) })
                  }
                />
                <span className="inkmark-slider-value">{settings.fontSize}px</span>
              </div>
            </div>

            <div className="inkmark-setting-row">
              <label htmlFor="max-width-range">阅读栏最大宽度</label>
              <div className="inkmark-slider-wrap">
                <input
                  id="max-width-range"
                  type="range"
                  className="inkmark-slider"
                  min={640}
                  max={1200}
                  step={20}
                  value={settings.maxWidth}
                  style={{ "--slider-pct": `${maxWidthPct}%` } as React.CSSProperties}
                  onChange={(e) =>
                    void updateSettings({ maxWidth: Number(e.target.value) })
                  }
                />
                <span className="inkmark-slider-value">{settings.maxWidth}px</span>
              </div>
            </div>
          </section>

          <section className="inkmark-setting-group">
            <h4>保存与图片资源</h4>
            <div className="inkmark-setting-row">
              <label htmlFor="autosave-toggle">防抖自动保存</label>
              <ToggleSwitch
                id="autosave-toggle"
                label="防抖自动保存"
                checked={settings.autoSave}
                onChange={(checked) => void updateSettings({ autoSave: checked })}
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
            <h4>图表与 PlantUML</h4>
            <div className="inkmark-setting-row">
              <div className="inkmark-setting-label-col">
                <label htmlFor="plantuml-mode">PlantUML 渲染模式</label>
                <span className="inkmark-setting-hint">
                  本地模式调用系统 CLI 离线渲染，服务器模式通过远程服务生成 SVG
                </span>
              </div>
              <div
                id="plantuml-mode"
                className="inkmark-segmented"
                role="radiogroup"
                aria-label="PlantUML 渲染模式"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={plantumlMode === "local"}
                  className={plantumlMode === "local" ? "is-active" : ""}
                  onClick={() => void updateSettings({ plantumlMode: "local" })}
                >
                  本地 CLI
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={plantumlMode === "server"}
                  className={plantumlMode === "server" ? "is-active" : ""}
                  onClick={() => void updateSettings({ plantumlMode: "server" })}
                >
                  服务器
                </button>
              </div>
            </div>

            <div className="inkmark-setting-row is-stacked">
              <div className="inkmark-setting-label-col">
                <label htmlFor="plantuml-path">本地 PlantUML 可执行路径</label>
                <span className="inkmark-setting-hint">
                  留空将自动从 PATH / Homebrew 检测 plantuml 命令
                </span>
              </div>
              <input
                id="plantuml-path"
                type="text"
                className="inkmark-setting-input"
                placeholder="例如：/opt/homebrew/bin/plantuml 或 plantuml"
                value={plantumlPath}
                onChange={(e) =>
                  void updateSettings({ plantumlPath: e.target.value })
                }
              />
            </div>

            <div className="inkmark-setting-row is-stacked">
              <div className="inkmark-setting-label-col">
                <label htmlFor="plantuml-server-url">PlantUML 服务器地址</label>
                <span className="inkmark-setting-hint">
                  支持自建 PlantUML Server 或官方服务地址（服务器模式下生效）
                </span>
              </div>
              <input
                id="plantuml-server-url"
                type="url"
                className="inkmark-setting-input"
                placeholder="https://www.plantuml.com/plantuml"
                value={plantumlServerUrl}
                onChange={(e) =>
                  void updateSettings({ plantumlServerUrl: e.target.value })
                }
              />
            </div>
          </section>

          <section className="inkmark-setting-group">
            <h4>写作辅助模式</h4>
            <div className="inkmark-setting-row">
              <label htmlFor="focus-toggle">专注模式（淡化非当前段落）</label>
              <ToggleSwitch
                id="focus-toggle"
                label="专注模式"
                checked={settings.focusMode}
                onChange={(checked) => void updateSettings({ focusMode: checked })}
              />
            </div>
            <div className="inkmark-setting-row">
              <label htmlFor="typewriter-toggle">打字机模式（光标保持垂直居中）</label>
              <ToggleSwitch
                id="typewriter-toggle"
                label="打字机模式"
                checked={settings.typewriterMode}
                onChange={(checked) => void updateSettings({ typewriterMode: checked })}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
