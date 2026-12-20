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
