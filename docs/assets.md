# 插画素材

## 微绘本与场景

内置 `image_gen` 生成了 [31 张水彩原稿](../assets/source/books/)。[完整提示词](../assets/source/books/prompts.json) 按绘本 ID 记录，每张原画含四幅插图，按左上、右上、左下、右下排列。其中 30 张对应 120 页故事，`scenes.png` 对应农场、厨房、客厅和四季窗台。描述动物数量时以最终画面为准，《牧场的大门》的口令用于开门，不用于按图数动物。

运行 `node scripts/build-book-art.mjs` 使用支持 libwebp 的 FFmpeg 裁去分格接缝，按 16:10 居中裁切并以压缩级别 6 输出 WebP。L1–L2 为 752 × 470、质量 73，L3–L4 为 640 × 400、质量 58，场景背景为 752 × 470、质量 80。在命令末尾追加绘本 ID 可仅处理选中的书。可用 `HANS_FFMPEG` 指定可执行文件路径。120 页约 6.61 MiB，保存在 `public/assets/books/`，4 张背景保存在 `public/assets/game/`。插图说明、每页两个互动点的百分比坐标与反馈类型见 [books.json](../src/data/books.json)。更换原画后需重新检查点位。

[场景素材](../assets/source/scenes/)包括三张 4 × 4 透明水彩图集和一张 3 × 3 跟读图集。运行 `node scripts/build-scene-art.mjs` 按 [网格及提示词](../assets/source/scenes/prompts.json) 顺序切出 57 张带透明通道的 WebP，保存在 `public/assets/game/pieces/`，合计约 0.59 MiB。跟读素材和鱼为 224 × 224，其他为 160 × 160。五个场景的物件和目标用接地阴影和柔光指示位置，水壶同时加载空壶和满壶。花、风、水、鸟、火、鱼六种跟读动画复用这些贴片。

## 花园与识字插画

原画用内置 `image_gen` 生成。新增 PNG 保存在 [assets/source/garden](../assets/source/garden/)，[prompts.json](../assets/source/garden/prompts.json) 记录生成提示词、图集顺序和单字替换项。原稿不随应用打包。

- 沿用下表 3 张主题封面。另有 7 张新封面、1 张备用相册封面和首页背景，产物在 `public/assets/garden/`。新封面为 752 × 470，背景为 1536 × 1024。
- 11 张 6 × 4 图集提供 264 个素材位。原图集中「饺」偏圆，裁剪脚本改用单独绘制的月牙形饺子。产物为 256 × 256 暖白底 WebP，位于 `public/assets/pictures/`，共约 2.59 MiB。
- 300 字通过 `CharacterPicture` 共用图示。259 个字使用整张水彩插画，10 个数字按数量摆放苹果，31 个比较、方位和颜色字用 SVG 组合水彩道具、线条和色块。保留课程数据中的旧图标字段供兼容，界面不再使用它。94 个配对字都没有答案文字。扩大评分范围前应重新审核图义和歧义。

使用支持 libwebp 的 FFmpeg 重新裁剪，随后检查尺寸、文件引用与独立性。

```sh
HANS_FFMPEG=/path/to/ffmpeg node scripts/build-garden-art.mjs
npm test -- scripts/garden-art.test.js src/components/CharacterPicture.test.tsx
```

## 小兔与字形故事

`src/media/RabbitCompanion.tsx` 使用 `public/assets/garden/rabbit.webp` 的 3 列 2 行透明水彩图集。以绘本《月亮下水了》首图为参考生成，依次为静候、走路、开心、思考、浇水和招手。首页以设备本地时间 7 点和 18 点切换日间与傍晚光影。

衣橱和花园共用 [RabbitDoll](../src/game/wardrobe/RabbitDoll.tsx) 的 2D 分层角色。六个基础姿势切换原画，各姿势内的动作由关节驱动。头饰跟随头部，手持物与握爪一起跟随手腕和手臂，领口在下巴和前爪后方。暂停或减少动态效果时保留静态穿戴。

- 更换角色原画时，在 [rig.ts](../src/game/wardrobe/rig.ts) 校准挂点和裁切轮廓。关节与 SVG 路径用整张原稿的像素坐标，躯干的 CSS 轮廓用当前单帧的百分比。
- 添加配饰时，在 [equipment.ts](../src/game/wardrobe/equipment.ts) 为目录中的 ID 配置挂点和衣片。`crop` 相对图集单格左上角，`draw` 相对挂点。需要独立旋转的部件单独取样，例如风车叶片。
- 运行 `node scripts/wardrobe.smoke.mjs` 检查六个姿势中帽子、衣领和握柄相对关节的位置，另看截图复核帽檐、爪心和衣袖的遮挡。

衣橱和礼物共用 4 × 4 的 `wardrobe.webp`，其中 14 件配饰按 [garden.ts](../src/domain/garden.ts) 中的 `tile` 定位，末两格是礼盒和信封。秘密花园使用 `meadow.webp` 作背景，3 × 4 的 `landmarks.webp` 依次提供 10 处地标、锦鲤与小鸟。运行 `node scripts/build-garden-art.mjs --companions-only` 可从原稿按原尺寸重新编码这四张 WebP。首页衣架、脚印奖品和地标使用每格 192 像素的 `wardrobe-small.webp` 和 `landmarks-small.webp`，可用 `--thumbnails-only` 单独生成。角色穿戴和花园内部仍使用原尺寸图集。

`src/activities/MorphIntro/morphData.ts` 保存 40 个字的教学轮廓。26 个采用象形示意，另 14 个用轮廓联想帮助记忆。图形是教学简画，未经逐字古文字摹本考证。故事文案取自 `src/data/guides.json`。从轮廓到规范字，组件按弧长采样轮廓和笔画中轴线，在同一坐标系插值，最后使用本地笔画文件的完整轮廓。笔画文件不可用时退回系统字体。

## 沿用的主题画

| 场景 | 原稿                      | 网页素材                  |
| ---- | ------------------------- | ------------------------- |
| 公园 | assets/source/park.png    | public/assets/park.jpg    |
| 动物 | assets/source/animals.png | public/assets/animals.jpg |
| 镜子 | assets/source/body.png    | public/assets/body.jpg    |

## 最终提示词

### 公园

Use case: illustration-story. Create ONE wide landscape illustration for a Chinese preschool literacy website. No UI, no text, no letters, no symbols, no typography. Beautiful handcrafted gouache and colored-pencil children's picture-book illustration on warm ivory paper with visible subtle grain. Scene: a friendly woodland park, winding cream walking path, rounded sage-green and muted emerald trees, low rolling green mountains in background, a little turquoise stream to the right with stepping stones, soft yellow sun and small white clouds. Main character: an original small warm beige rabbit with long ears wearing sage green overalls and a small mustard backpack, happily exploring near the path, with a little ochre bird. Carefully composed panoramic 3:2 scene, main rabbit and details in lower-right, upper-left and left third mostly quiet pale cream sky/ground so it can blend into a website's cream background; balanced and sophisticated, charming but restrained, artful textured organic shapes, inviting safe daylight. Palette: cream #faf7ef, dark forest green #294e3d, sage #94ad78, butter yellow #eaca79, muted turquoise #88b9ad. Avoid neon, photorealism, 3D, hard black outlines, emoji, watermarks, busy tiny details. Output as landscape high quality illustration.

### 动物

Three small adorable animals on a grassy meadow: a cream woolly sheep, a chestnut pony, and a little yellow bird perched on the sheep. Tiny wildflowers and a muted sage shrub. Warm buttery pale yellow background. Animals grouped center and lower right. Charming handcrafted gouache and colored-pencil children picture book illustration with visible paper grain, restrained shapes, no black outlines. Soft sage-green, cream, muted ochre and warm brown palette. Horizontal 3:2 composition. No text, no letters, no UI, no watermark. Original character art for a preschool Chinese literacy website topic thumbnail.

### 镜子

An original adorable small cream rabbit wearing sage-green overalls sitting in front of an oval wooden standing mirror, waving one paw and smiling at its own reflection. Focus on the gentle rabbit and recognizable reflection. Pale warm peach background with a tiny green potted plant. Charming handcrafted gouache and colored-pencil children picture book illustration with visible paper grain, restrained shapes, no black outlines. Soft sage-green, cream, muted ochre and warm peach palette. Horizontal 3:2 composition. No text, no letters, no UI, no watermark. Original character art for a preschool Chinese literacy website topic thumbnail.


## 公园互动背景

`assets/source/park-world.png` 为内置 ImageGen 生成的源图，`public/assets/game/park-world.jpg` 为 JPEG 发布图。以已有公园图作风格参考，生成无角色、无文字、无工具的横向环境，左侧留水池，右侧留空花坛，中下方为角色与物件活动的沙路。程序兔子、水壶、木头和花在引擎中独立绘制；该背景不是 Spine 动画。

提示词：

> Use case: illustration-story. Asset type: full-bleed background for a children's 2D educational game, horizontal 16:10 landscape. Create one standalone environment using the original park image only as a hand-painted gouache and colored-pencil style reference. Muted sage and forest green, warm ivory paper, turquoise water, butter-yellow sunlight. Open creamy sky and distant hills in the upper half, trees on the far edges. Broad pale sandy footpath below; a reachable small pond on the left at x22% y65%, an empty garden patch on the right at x73% y65%, and a low wooden fence in the background. Keep the central lower path spacious. No characters, animals, tools, task flowers, signs, labels, letters, numbers, UI or text.
