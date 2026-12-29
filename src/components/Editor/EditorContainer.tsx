import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useAppStore } from "../../store/useAppStore";
import { MilkdownEditor, type FormatAction, type MilkdownEditorHandle } from "./MilkdownEditor";
import { SourceEditor, type SourceEditorHandle } from "./SourceEditor";
import { FindReplaceBar } from "../FindReplaceBar";
import { saveImageAsset } from "../../lib/tauri";
import { SelectionToolbar } from "./SelectionToolbar";
import { SlashMenu, type SlashCommandExecution } from "./SlashMenu";
import {
  ImageLightbox,
  IMAGE_LIGHTBOX_EVENT,
  type ImageLightboxDetail,
} from "./ImageLightbox";
import "../../styles/editor-ux.css";

export interface EditorContainerHandle {
  execFormat: (action: FormatAction) => void;
  getProseElement: () => HTMLElement | null;
}

export const EditorContainer = React.forwardRef<EditorContainerHandle>((_, ref) => {
  const tabs = useAppStore((s) => s.tabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const editorMode = useAppStore((s) => s.editorMode);
  const settings = useAppStore((s) => s.settings);
  const updateTabContent = useAppStore((s) => s.updateTabContent);
  const saveTab = useAppStore((s) => s.saveTab);
  const showToast = useAppStore((s) => s.showToast);

  const findBarOpen = useAppStore((s) => s.findBarOpen);
  const findReplaceExpanded = useAppStore((s) => s.findReplaceExpanded);
  const closeFindBar = useAppStore((s) => s.closeFindBar);

  const pendingJumpHeadingIndex = useAppStore((s) => s.pendingJumpHeadingIndex);
  const pendingJumpLine = useAppStore((s) => s.pendingJumpLine);
  const clearPendingJump = useAppStore((s) => s.clearPendingJump);
  const setActiveHeadingIndex = useAppStore((s) => s.setActiveHeadingIndex);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const proseRef = useRef<HTMLDivElement | null>(null);
  const wysiwygRef = useRef<MilkdownEditorHandle | null>(null);
  const sourceRef = useRef<SourceEditorHandle | null>(null);

  const [matchCount, setMatchCount] = useState(0);
  const [currentMatchIdx, setCurrentMatchIdx] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<ImageLightboxDetail | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Listen for custom DOM event dispatched by image NodeView to open Lightbox
  useEffect(() => {
    const handleOpenLightbox = (ev: Event) => {
      const customEv = ev as CustomEvent<ImageLightboxDetail>;
      if (customEv.detail?.src) {
        setLightboxImage(customEv.detail);
      }
    };
    window.addEventListener(IMAGE_LIGHTBOX_EVENT, handleOpenLightbox);
    return () => window.removeEventListener(IMAGE_LIGHTBOX_EVENT, handleOpenLightbox);
  }, []);

  const isDarkTheme = settings.theme === "night";

  // Debounced auto-save when dirty and file has a disk path
  useEffect(() => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    if (!settings.autoSave || !activeTab || !activeTab.dirty || !activeTab.path) {
      return;
    }
    autoSaveTimerRef.current = setTimeout(() => {
      void saveTab(activeTab.id);
    }, settings.autoSaveDelayMs);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [
    activeTab?.id,
    activeTab?.content,
    activeTab?.dirty,
    activeTab?.path,
    settings.autoSave,
    settings.autoSaveDelayMs,
    saveTab,
  ]);

  // Execute pending heading jump from Outline
  useEffect(() => {
    if (pendingJumpHeadingIndex === null) return;
    if (editorMode === "wysiwyg") {
      wysiwygRef.current?.jumpToHeading(pendingJumpHeadingIndex);
    }
    clearPendingJump();
  }, [pendingJumpHeadingIndex, editorMode, clearPendingJump]);

  // Execute pending line jump from Global Search
  useEffect(() => {
    if (pendingJumpLine === null) return;
    if (editorMode === "source") {
      sourceRef.current?.jumpToLine(pendingJumpLine);
    } else if (scrollRef.current && activeTab) {
      const totalLines = Math.max(1, activeTab.content.split("\n").length);
      const ratio = (pendingJumpLine - 1) / totalLines;
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight * ratio,
        behavior: "smooth",
      });
    }
    clearPendingJump();
  }, [pendingJumpLine, editorMode, activeTab, clearPendingJump]);

  const handleImageFile = useCallback(
    async (file: File) => {
      if (!activeTab) return;
      let targetDocPath = activeTab.path;

      // Prompt save first if untitled so relative assets have a real folder
      if (!targetDocPath) {
        showToast("请先保存当前文档，以便将图片归档至同级相对目录", "info");
        const saved = await saveTab(activeTab.id);
        if (!saved) return;
        const refreshed = useAppStore.getState().tabs.find((t) => t.id === activeTab.id);
        targetDocPath = refreshed?.path ?? null;
        if (!targetDocPath) return;
      }

      try {
        const buffer = await file.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buffer));
        const ext = file.type.split("/")[1] || "png";
        const rawName = file.name && file.name !== "image.png" ? file.name : `screenshot.${ext}`;
        const saved = await saveImageAsset(
          targetDocPath,
          rawName,
          bytes,
          settings.imageAssetStrategy
        );
        wysiwygRef.current?.insertImage(saved.relativePath, rawName.replace(/\.[^.]+$/, ""));
        showToast(`图片已归档至 ${saved.relativePath}`, "success");
      } catch (err) {
        showToast(`图片保存失败: ${String(err)}`, "error");
      }
    },
    [activeTab, saveTab, settings.imageAssetStrategy, showToast]
  );

  const handleQueryChange = useCallback(
    (query: string, replaceWith: string, caseSensitive: boolean) => {
      if (editorMode === "wysiwyg") {
        const res = wysiwygRef.current?.setSearch(query, caseSensitive);
        setMatchCount(res?.count ?? 0);
        setCurrentMatchIdx(res?.activeIndex ?? 0);
      } else {
        const res = sourceRef.current?.setSearch(query, replaceWith, caseSensitive);
        setMatchCount(res?.count ?? 0);
        setCurrentMatchIdx(0);
      }
    },
    [editorMode]
  );

  const handleCloseFind = useCallback(() => {
    wysiwygRef.current?.clearSearch();
    sourceRef.current?.clearSearch();
    setMatchCount(0);
    setCurrentMatchIdx(0);
    closeFindBar();
  }, [closeFindBar]);

  const handleSelectionFormat = useCallback((action: FormatAction) => {
    wysiwygRef.current?.execFormat(action);
  }, []);

  const handleSlashExecute = useCallback((exec: SlashCommandExecution) => {
    const editor = wysiwygRef.current;
    if (!editor) return;
    editor.removeTrailingSlash();
    if (exec.kind === "format") {
      editor.execFormat(exec.action);
    } else if (exec.kind === "codeBlock") {
      editor.insertCodeBlock(exec.language, exec.code);
    }
    editor.focus();
  }, []);

  useImperativeHandle(ref, () => ({
    execFormat: (action: FormatAction) => {
      if (editorMode === "wysiwyg") {
        wysiwygRef.current?.execFormat(action);
      }
    },
    getProseElement: () => wysiwygRef.current?.getProseElement() ?? null,
  }));

  if (!activeTab) return null;

  return (
    <div className="inkmark-editor-host">
      <FindReplaceBar
        open={findBarOpen}
        initialReplaceExpanded={findReplaceExpanded}
        matchCount={matchCount}
        currentIndex={currentMatchIdx}
        onQueryChange={handleQueryChange}
        onFindNext={() => {
          if (editorMode === "wysiwyg") {
            const res = wysiwygRef.current?.findNext();
            if (res) {
              setMatchCount(res.count);
              setCurrentMatchIdx(res.activeIndex);
            }
          } else {
            sourceRef.current?.findNext();
          }
        }}
        onFindPrev={() => {
          if (editorMode === "wysiwyg") {
            const res = wysiwygRef.current?.findPrev();
            if (res) {
              setMatchCount(res.count);
              setCurrentMatchIdx(res.activeIndex);
            }
          } else {
            sourceRef.current?.findPrev();
          }
        }}
        onReplaceCurrent={(replaceWith) => {
          if (editorMode === "wysiwyg") {
            const res = wysiwygRef.current?.replaceCurrent(replaceWith);
            if (res) {
              setMatchCount(res.count);
              setCurrentMatchIdx(res.activeIndex);
            }
          } else {
            sourceRef.current?.replaceCurrent();
          }
        }}
        onReplaceAll={(replaceWith) => {
          if (editorMode === "wysiwyg") {
            wysiwygRef.current?.replaceAll(replaceWith);
            setMatchCount(0);
            setCurrentMatchIdx(0);
          } else {
            sourceRef.current?.replaceAll();
            setMatchCount(0);
          }
        }}
        onClose={handleCloseFind}
      />

      {editorMode === "wysiwyg" ? (
        <div
          ref={scrollRef}
          className={`inkmark-editor-scroll ${
            settings.focusMode ? "is-focus-mode" : ""
          } ${settings.typewriterMode ? "is-typewriter-mode" : ""}`}
        >
          <div
            ref={proseRef}
            className="inkmark-prose"
            style={
              {
                "--editor-font-size": `${settings.fontSize}px`,
                "--editor-max-width": `${settings.maxWidth}px`,
              } as React.CSSProperties
            }
          >
            <MilkdownEditor
              key={activeTab.id}
              ref={wysiwygRef}
              value={activeTab.content}
              revision={activeTab.revision}
              docPath={activeTab.path}
              dark={isDarkTheme}
              typewriterMode={settings.typewriterMode}
              onChange={(md) => updateTabContent(activeTab.id, md, true)}
              onImageFile={handleImageFile}
              onCodeCopied={() => showToast("已复制代码块", "success")}
              onActiveHeadingChange={setActiveHeadingIndex}
              scrollContainerRef={scrollRef}
            />
          </div>
        </div>
      ) : (
        <div
          className="inkmark-source-scroll"
          style={
            {
              "--editor-max-width": `${settings.maxWidth}px`,
            } as React.CSSProperties
          }
        >
          <SourceEditor
            key={activeTab.id}
            ref={sourceRef}
            value={activeTab.content}
            revision={activeTab.revision}
            dark={isDarkTheme}
            fontSize={settings.fontSize}
            onChange={(md) => updateTabContent(activeTab.id, md, true)}
          />
        </div>
      )}

      <SelectionToolbar
        enabled={editorMode === "wysiwyg"}
        proseContainerRef={proseRef}
        scrollContainerRef={scrollRef}
        onFormat={handleSelectionFormat}
      />

      <SlashMenu
        enabled={editorMode === "wysiwyg"}
        proseContainerRef={proseRef}
        scrollContainerRef={scrollRef}
        onExecuteCommand={handleSlashExecute}
      />

      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
});

EditorContainer.displayName = "EditorContainer";
