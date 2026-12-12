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
    fireEvent.click(within(screen.getByRole("navigation")).getByText("第 2 天"));
    expect(within(screen.getByLabelText("当天安排")).getByText("早餐与自由安排")).toBeVisible();
    expect(within(screen.getByLabelText("路线图")).getByText("早餐与自由安排")).toBeVisible();
    expect(screen.queryByLabelText("项目名称")).toBeNull();
    fireEvent.click(screen.getByText("编辑预算"));
    fireEvent.change(screen.getByLabelText(/目标预算/), { target: { value: "1600" } });
    fireEvent.click(screen.getByText("更新预算"));
    expect(await screen.findByText(/1,600/)).toBeInTheDocument();
  });
});
