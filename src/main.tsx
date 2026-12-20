import { StrictMode } from "react";
import type { Root } from "react-dom/client";
import "./styles.css";

const container = document.getElementById("root")!;
let root: Root | undefined;

async function start() {
  try {
    const [{ createRoot }, { default: App }, { hydrateNativeSnapshot }] =
      await Promise.all([
        import("react-dom/client"),
        import("./App"),
        import("./domain/store"),
        // 字库供存档校验和所有页面共用，独立预加载以便更新故事时复用缓存。
        import("./data/content"),
      ]);
    root ??= createRoot(container);
    await hydrateNativeSnapshot();
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  } catch {
    if (!root) {
      const retry = document.createElement("button");
      retry.className = "button primary";
      retry.textContent = "加载失败，点这里重试";
      retry.onclick = () => window.location.reload();
      container.replaceChildren(retry);
      return;
    }
    root.render(
      <main className="startup-error">
        <h1>暂时没有读到花园记录。</h1>
        <p>请重试一次，原有记录会留着。</p>
        <button className="button primary" onClick={() => void start()}>
          重新读取
        </button>
      </main>,
    );
  }
}
void start();
