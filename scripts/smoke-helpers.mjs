export async function answerParentQuestion(page) {
  const prompt = await page.locator('label[for="parent-code"]').innerText();
  const [, left, sign, right] = prompt.match(/(\d+)\s*([+−])\s*(\d+)/);
  const answer =
    sign === "+" ? Number(left) + Number(right) : Number(left) - Number(right);
  await page.locator("#parent-code").fill(String(answer));
}

// 等到真实的存档写入，避免依赖截图或动画耗时。
export async function waitForSave(page, path, expected) {
  await page.waitForFunction(
    ({ path, expected }) => {
      const snapshot = JSON.parse(
        localStorage.getItem("little-hanzi-garden:v3"),
      );
      const value = path
        .split(".")
        .reduce((item, key) => item?.[key], snapshot);
      return expected === undefined ? value !== undefined : value === expected;
    },
    { path, expected },
  );
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
export async function setupGarden(
  page,
  { steady = false, trace = false } = {},
) {
  await waitForSave(page, "settings.setupDone", true);
  if (!steady && !trace) return;
  await openParents(page);
  if (steady) await page.getByRole("button", { name: /稳步认字/ }).click();
  if (trace) await page.getByRole("switch", { name: "萤火虫描红" }).click();
  await button(page, "设置好了，继续陪伴").click();
  if (steady) await waitForSave(page, "settings.pace", "steady");
  if (trace) await waitForSave(page, "settings.enableStroke", true);
}
export async function openParents(page) {
  await button(page, "家长专区").click();
  await answerParentQuestion(page);
  await button(page, "进入家长专区").click();
}
export async function toggleSound(page) {
  await openParents(page);
  await page.getByRole("switch", { name: "播放普通话读音" }).click();
  await button(page, "设置好了，继续陪伴").click();
}
export async function exitActivity(page, label = "返回花园") {
  await button(page, label).click();
  await button(page, "回花园").click();
  await button(page, "小小汉字园首页").waitFor();
}
