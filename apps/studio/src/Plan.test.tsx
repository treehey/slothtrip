import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { describe, expect, it, afterEach } from "vitest";
import { App } from "./App.js";
describe("Plan", () => {
  afterEach(cleanup);
  it("keeps user edits and reliability independent, and switches the selected day", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "打开示例行程" }));
    fireEvent.click(await screen.findByText(/确认导入/));
    const card = await screen.findByRole("button", { name: /^古龙峡漂流/ });
    expect(card).toHaveTextContent("待预约");
    expect(screen.getByText(/打车 · 40 分钟/)).toHaveTextContent("估算");
    fireEvent.click(card);
    expect(screen.getByLabelText("开始时间")).toHaveValue("09:30");
    fireEvent.change(screen.getByLabelText("预约状态"), { target: { value: "booked" } });
    expect(card).toHaveTextContent("已预约");
    expect(screen.getByLabelText("保护状态")).toHaveValue("prefer_keep");
    expect(screen.getByText("已预约 · 已确认", { exact: false })).toBeInTheDocument();
    expect(screen.getAllByLabelText("付款状态").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText("上一站"));
    expect(screen.getByLabelText("项目名称")).toHaveValue("抵达清远站");
    fireEvent.click(screen.getByLabelText("下一站"));
    expect(screen.getByLabelText("项目名称")).toHaveValue("古龙峡漂流");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByLabelText("项目名称")).toBeNull();
    fireEvent.click(within(screen.getByRole("navigation")).getByText("第 2 天"));
    expect(within(screen.getByLabelText("当天安排")).getByText("早餐与自由安排")).toBeVisible();
    expect(within(screen.getByLabelText("路线图")).getByText("早餐与自由安排")).toBeVisible();
    expect(screen.queryByLabelText("项目名称")).toBeNull();
    fireEvent.click(screen.getByText("编辑预算"));
    fireEvent.change(screen.getByLabelText(/目标预算/), { target: { value: "1600" } });
    fireEvent.click(screen.getByText("更新预算"));
    expect(await screen.findByText(/1,600/)).toBeInTheDocument();

    // 验证「AI 调整路线」单弹窗闭环、快捷胶囊、抗废话清理、变更对比与同名细节继承
    fireEvent.click(await screen.findByRole("button", { name: "AI 调整路线" }));
    const paceChip = screen.getByRole("button", { name: /每天节奏放慢一点/ });
    fireEvent.click(paceChip);
    expect(screen.getByLabelText("想再改什么？")).toHaveValue("每天节奏放慢一点");
    fireEvent.click(screen.getByRole("button", { name: "粘贴新版路线" }));
    const outlineBox = screen.getByLabelText("每日路线");
    fireEvent.change(outlineBox, {
      target: {
        value:
          "好的，按要求精简如下：\n标题：清远慢游\n第1天：古龙峡漂流 → 顺路新茶园\n祝玩得开心！"
      }
    });
    fireEvent.click(screen.getByRole("button", { name: "仅保留路线行" }));
    expect(outlineBox).toHaveValue("标题：清远慢游\n第1天：古龙峡漂流 → 顺路新茶园");
    fireEvent.click(screen.getByLabelText("显示全球底图"));
    fireEvent.click(screen.getByRole("button", { name: "预览路线" }));
    expect(await screen.findByText("本次调整对比")).toBeInTheDocument();
    expect(screen.getByText(/新增 1 站：顺路新茶园/)).toBeInTheDocument();
    expect(screen.getByText(/已沿用 1 站的已有时间、预约或费用设置/)).toBeInTheDocument();
    expect(screen.getByText(/注意：原行程中的/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /确认导入/ }));
    expect(await screen.findByText(/1,600/)).toBeInTheDocument();
    const keptStop = await screen.findByRole("button", { name: /^古龙峡漂流/ });
    expect(keptStop).toHaveTextContent("已预约");
    fireEvent.click(keptStop);
    expect(screen.getByLabelText("开始时间")).toHaveValue("09:30");
  }, 15000);
});
