# SlothTrip Studio 高保真交互原型

这是一个纯前端、本地运行的产品设计原型，用于替代受额度限制的 Figma MCP 工作流。

## 页面

- `?view=import`：导入页
- `?view=planner`：核心编排工作区
- `?view=diff`：AI 新旧版本对比

## 本地运行

直接双击 `index.html`，或在目录中运行：

```bash
python -m http.server 8080
```

然后打开 `http://localhost:8080`。

## 设计方向

- iOS App 感
- 高留白、轻边框、柔和阴影
- 地图、时间线和图形状态优先
- 少文字、强直接操作
- 响应式适配电脑和手机

## 导入 Figma

后续可使用 Figma 插件（如 HTML to Design / html.to.design）导入本地页面，或将截图作为视觉参考重新组件化。
