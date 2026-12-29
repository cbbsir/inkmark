import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";
import { Sidebar } from "./Sidebar";
import { useAppStore } from "../store/useAppStore";

describe("Sidebar", () => {
  beforeEach(() => {
    useAppStore.setState({
      sidebarOpen: true,
      sidebarView: "outline",
      workspacePath: "/demo",
      fileTree: [
        {
          name: "指南",
          path: "/demo/指南",
          isDir: true,
          children: [
            {
              name: "快捷键清单.md",
              path: "/demo/指南/快捷键清单.md",
              isDir: false,
            },
          ],
        },
        { name: "欢迎使用.md", path: "/demo/欢迎使用.md", isDir: false },
        { name: "开发笔记.md", path: "/demo/开发笔记.md", isDir: false },
      ],
      expandedDirs: { "/demo/指南": true },
      confirmDialog: null,
    });
  });

  it("collapses and re-expands without violating React hooks order", () => {
    const { container } = render(<Sidebar />);
    expect(container.querySelector(".inkmark-sidebar")).not.toBeNull();

    act(() => {
      useAppStore.getState().toggleSidebar();
    });
    expect(container.querySelector(".inkmark-sidebar")).toBeNull();

    act(() => {
      useAppStore.getState().toggleSidebar();
    });
    expect(container.querySelector(".inkmark-sidebar")).not.toBeNull();
  });

  it("creates a file inline without calling window.prompt", async () => {
    const promptSpy = vi.spyOn(window, "prompt");
    const createSpy = vi.fn().mockResolvedValue(undefined);
    useAppStore.setState({
      sidebarView: "files",
      createWorkspaceFile: createSpy,
    });

    const { getByTitle, getByLabelText } = render(<Sidebar />);
    fireEvent.click(getByTitle("新建 Markdown 文件"));

    const input = getByLabelText("新建 Markdown 文件名") as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(promptSpy).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "新日志.md" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(createSpy).toHaveBeenCalledWith("/demo", "新日志.md");
    promptSpy.mockRestore();
  });

  it("filters workspace files with compact file filter input", () => {
    useAppStore.setState({ sidebarView: "files" });
    const { getByLabelText, queryByText } = render(<Sidebar />);

    const filterInput = getByLabelText("筛选工作区文件");
    fireEvent.change(filterInput, { target: { value: "快捷键" } });

    expect(queryByText("快捷键清单.md")).not.toBeNull();
    expect(queryByText("开发笔记.md")).toBeNull();
  });

  it("opens ConfirmModal instead of window.confirm when deleting an item", () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    useAppStore.setState({ sidebarView: "files" });

    const { getByText } = render(<Sidebar />);
    const item = getByText("开发笔记.md");
    fireEvent.contextMenu(item);
    fireEvent.click(getByText("删除"));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(useAppStore.getState().confirmDialog).not.toBeNull();
    expect(useAppStore.getState().confirmDialog?.title).toBe("删除文件");
    confirmSpy.mockRestore();
  });
});
