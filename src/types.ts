export interface FileData {
  path: string;
  content: string;
  modifiedMs: number;
}

export interface FileTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children?: FileTreeNode[] | null;
}

export interface SavedImageResult {
  relativePath: string;
  absolutePath: string;
}

export interface SearchMatch {
  path: string;
  fileName: string;
  lineNumber: number;
  lineText: string;
  matchStart: number;
  matchEnd: number;
}

export interface AppSettings {
  theme: string;
  autoSave: boolean;
  autoSaveDelayMs: number;
  imageAssetStrategy: "assets" | "filename_assets";
  fontSize: number;
  maxWidth: number;
  focusMode: boolean;
  typewriterMode: boolean;
  recentFiles: string[];
  recentFolders: string[];
  plantumlMode: "local" | "server";
  plantumlPath: string;
  plantumlServerUrl: string;
}

export interface OutlineItem {
  id: string;
  level: number;
  text: string;
  line: number;
  headingIndex: number;
}

export interface WordStats {
  words: number;
  cjkChars: number;
  latinWords: number;
  characters: number;
  lines: number;
  readingMinutes: number;
}

export type EditorMode = "wysiwyg" | "source";
export type SidebarView = "files" | "outline" | "search";

export interface ExternalConflict {
  diskContent: string;
  kind: "modified" | "removed";
}

export interface DocumentTab {
  id: string;
  path: string | null;
  title: string;
  content: string;
  savedContent: string;
  dirty: boolean;
  modifiedMs: number;
  externalConflict: ExternalConflict | null;
  /** Incremented whenever external reload / programmatic load replaces editor content */
  revision: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "github",
  autoSave: true,
  autoSaveDelayMs: 1500,
  imageAssetStrategy: "assets",
  fontSize: 16,
  maxWidth: 860,
  focusMode: false,
  typewriterMode: false,
  recentFiles: [],
  recentFolders: [],
  plantumlMode: "local",
  plantumlPath: "",
  plantumlServerUrl: "",
};
