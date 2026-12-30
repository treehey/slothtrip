import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, expect, it, afterEach } from "vitest";
import { App } from "./App.js";
describe("SlothTrip entry", () => {
  afterEach(cleanup);
  it("presents the unified AI guidebook entry, demo and two secondary start paths", async () => {
    render(<App />);
    expect(await screen.findByText("SlothTrip Studio")).toBeInTheDocument();
    expect(screen.getByText("TripSpec 1.1.0", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /整理我的攻略/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /粘贴 AI 回复/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /打开示例/ })).toBeEnabled();
    expect(screen.getByRole("link", { name: /互动 Demo/ })).toHaveAttribute("href", "./?demo=1");
    expect(screen.getByRole("button", { name: /导入已有行程/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /和 AI 一起规划/ })).toBeNull();
    expect(screen.getByText(/仅在内存中/)).toBeVisible();
  });
  it("supports scratch discussion in the guidebook and advanced JSON prompts in import without clipboard permissions", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /整理我的攻略/ }));
    fireEvent.click(screen.getByRole("button", { name: "从零商量" }));
    fireEvent.click(screen.getByText("复制商讨提示词"));
    expect(await screen.findByText(/手动复制这段商讨提示词/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("方案已定，复制整理要求"));
    expect(await screen.findByText(/手动复制这段内容发给 AI/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("关闭"));
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /导入已有行程/ }));
    expect(screen.getByLabelText("选择行程文件")).toBeInTheDocument();
    fireEvent.click(screen.getByText(/用 AI 生成完整 TripSpec JSON/));
    fireEvent.click(screen.getByText("复制商讨提示词"));
    expect(await screen.findByText(/浏览器未允许复制/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/方案已定/));
    expect(screen.getByText(/回到同一个 AI 对话/)).toBeVisible();
    fireEvent.click(screen.getByLabelText("关闭"));
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /整理我的攻略/ }));
    fireEvent.click(screen.getByRole("button", { name: "文字攻略" }));
    fireEvent.click(screen.getByRole("button", { name: "填入示例攻略" }));
    expect(screen.getByLabelText("攻略原文")).toHaveValue(
      "在杜甫草堂慢慢看，去宽窄巷子走走，还想在人民公园喝茶。\n另一天想去文殊院，再逛春熙路和太古里。"
    );
    expect(screen.getByText(/字$/)).toBeInTheDocument();
  });
});
