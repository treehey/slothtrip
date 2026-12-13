import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, expect, it, afterEach } from "vitest";
import { App } from "./App.js";
describe("SlothTrip entry", () => {
  afterEach(cleanup);
  it("presents an interactive demo, three import paths and the storage boundary", async () => {
    render(<App />);
    expect(await screen.findByText("SlothTrip Studio")).toBeInTheDocument();
    expect(screen.getByText("TripSpec 1.1.0", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /打开示例/ })).toBeEnabled();
    expect(screen.getByRole("link", { name: /互动 Demo/ })).toHaveAttribute("href", "./?demo=1");
    expect(screen.getByRole("button", { name: /导入已有行程/ })).toBeEnabled();
    expect(screen.getByText(/仅在内存中/)).toBeVisible();
  });
  it("allows leaving the two-step guide and manually copying without clipboard permissions", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /和 AI 一起规划/ }));
    fireEvent.click(screen.getByText("复制商讨提示词"));
    expect(await screen.findByText(/浏览器未允许复制/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/方案已定/));
    expect(screen.getByText(/回到同一个 AI 对话/)).toBeVisible();
    fireEvent.click(screen.getByText("导入生成结果"));
    expect(screen.getByLabelText("选择行程文件")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("关闭"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
