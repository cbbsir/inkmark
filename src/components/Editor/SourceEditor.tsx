import React, { useEffect, useImperativeHandle, useRef } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import {
  defaultHighlightStyle,
  syntaxHighlighting,
  bracketMatching,
} from "@codemirror/language";
import { oneDark } from "@codemirror/theme-one-dark";
import {
  SearchQuery,
  setSearchQuery,
  findNext,
  findPrevious,
  replaceNext,
  replaceAll as cmReplaceAll,
  search,
} from "@codemirror/search";

export interface SourceEditorHandle {
  focus: () => void;
  jumpToLine: (lineNumber: number) => void;
  setSearch: (query: string, replaceWith: string, caseSensitive: boolean) => { count: number };
  findNext: () => void;
  findPrev: () => void;
  replaceCurrent: () => void;
  replaceAll: () => void;
  clearSearch: () => void;
}

interface SourceEditorProps {
  value: string;
  revision: number;
  dark: boolean;
  fontSize: number;
  onChange: (value: string) => void;
}

export const SourceEditor = React.forwardRef<SourceEditorHandle, SourceEditorProps>(
  ({ value, revision, dark, fontSize, onChange }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const themeCompartment = useRef(new Compartment());
    const fontCompartment = useRef(new Compartment());
    const onChangeRef = useRef(onChange);
    const suppressChangeRef = useRef(false);

    onChangeRef.current = onChange;

    useEffect(() => {
      if (!containerRef.current) return;

      const state = EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          history(),
          bracketMatching(),
          search({ top: true }),
          EditorView.lineWrapping,
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          themeCompartment.current.of(dark ? oneDark : []),
          fontCompartment.current.of(
            EditorView.theme({
              "&": { fontSize: `${fontSize}px`, height: "100%" },
              ".cm-scroller": {
                fontFamily: "var(--font-mono)",
                lineHeight: "1.7",
                padding: "24px 0 40vh 0",
              },
              ".cm-content": {
                maxWidth: "var(--editor-max-width, 860px)",
                margin: "0 auto",
                padding: "0 32px",
              },
              ".cm-gutters": {
                backgroundColor: "transparent",
                borderRight: "1px solid var(--border-subtle)",
                color: "var(--text-muted)",
              },
            })
          ),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !suppressChangeRef.current) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: containerRef.current,
      });
      viewRef.current = view;

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // Re-create only on mount; external value updates handled below
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync document when switching tabs or reloading from disk
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (current !== value) {
        suppressChangeRef.current = true;
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
        });
        suppressChangeRef.current = false;
      }
    }, [value, revision]);

    // Sync dark theme dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: themeCompartment.current.reconfigure(dark ? oneDark : []),
      });
    }, [dark]);

    // Sync font size dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: fontCompartment.current.reconfigure(
          EditorView.theme({
            "&": { fontSize: `${fontSize}px`, height: "100%" },
            ".cm-scroller": {
              fontFamily: "var(--font-mono)",
              lineHeight: "1.7",
              padding: "24px 0 40vh 0",
            },
            ".cm-content": {
              maxWidth: "var(--editor-max-width, 860px)",
              margin: "0 auto",
              padding: "0 32px",
            },
            ".cm-gutters": {
              backgroundColor: "transparent",
              borderRight: "1px solid var(--border-subtle)",
              color: "var(--text-muted)",
            },
          })
        ),
      });
    }, [fontSize]);

    useImperativeHandle(ref, () => ({
      focus: () => viewRef.current?.focus(),
      jumpToLine: (lineNumber: number) => {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const line = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: "center" }),
        });
        view.focus();
      },
      setSearch: (query: string, replaceWith: string, caseSensitive: boolean) => {
        const view = viewRef.current;
        if (!view) return { count: 0 };
        const sq = new SearchQuery({
          search: query,
          replace: replaceWith,
          caseSensitive,
        });
        view.dispatch({ effects: setSearchQuery.of(sq) });
        if (!query) return { count: 0 };
        let count = 0;
        const cursor = sq.getCursor(view.state.doc);
        while (!cursor.next().done) {
          count += 1;
          if (count > 5000) break;
        }
        return { count };
      },
      findNext: () => {
        if (viewRef.current) findNext(viewRef.current);
      },
      findPrev: () => {
        if (viewRef.current) findPrevious(viewRef.current);
      },
      replaceCurrent: () => {
        if (viewRef.current) replaceNext(viewRef.current);
      },
      replaceAll: () => {
        if (viewRef.current) cmReplaceAll(viewRef.current);
      },
      clearSearch: () => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({
          effects: setSearchQuery.of(new SearchQuery({ search: "" })),
        });
      },
    }));

    return <div ref={containerRef} className="inkmark-source-editor" />;
  }
);

SourceEditor.displayName = "SourceEditor";
