import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";

const startup = vi.hoisted(() => ({
  hydrate: vi.fn<() => Promise<void>>(),
  render: vi.fn<(node: ReactNode) => void>(),
}));
vi.mock("react-dom/client", () => ({
  createRoot: () => ({ render: startup.render }),
}));
vi.mock("./domain/store", () => ({ hydrateNativeSnapshot: startup.hydrate }));
vi.mock("./App", () => ({ default: () => <div>花园已启动</div> }));

afterEach(cleanup);
beforeEach(() => {
  vi.resetModules();
  startup.hydrate.mockReset();
  startup.render.mockReset();
  document.body.innerHTML = '<div id="root"></div>';
});

describe("原生记录启动保护", () => {
  it("读取完成前不启动 App，读取失败后允许重试而不渲染空花园", async () => {
    let rejectRead!: (error: Error) => void;
    startup.hydrate.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectRead = reject;
        }),
    );

    await import("./main");
    await waitFor(() => expect(startup.hydrate).toHaveBeenCalledOnce());
    expect(startup.render).not.toHaveBeenCalled();

    rejectRead(new Error("native read failed"));
    await waitFor(() => expect(startup.render).toHaveBeenCalledTimes(1));
    const { rerender } = render(startup.render.mock.calls[0][0]);
    expect(
      screen.getByRole("heading", { name: "暂时没有读到花园记录。" }),
    ).toBeTruthy();
    expect(screen.queryByText("花园已启动")).toBeNull();

    startup.hydrate.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole("button", { name: "重新读取" }));
    await waitFor(() => expect(startup.render).toHaveBeenCalledTimes(2));
    rerender(startup.render.mock.calls[1][0]);
    expect(screen.getByText("花园已启动")).toBeTruthy();
    expect(startup.hydrate).toHaveBeenCalledTimes(2);
  });
});
