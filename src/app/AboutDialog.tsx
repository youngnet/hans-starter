import { Plant, ShieldCheck } from "@phosphor-icons/react";
import { Dialog } from "../components/Dialog";
import { characters } from "../domain/catalog";
import styles from "./Dialogs.module.css";

export function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="让好奇心，慢慢发芽" onClose={onClose}>
      <div className={styles.icon}>
        <Plant size={46} weight="duotone" />
      </div>
      <p>小小汉字园是一座给 3–6 岁孩子和家长一起探索的识字小花园。</p>
      <p>
        从生活中的 {characters.length}
        个汉字开始，通过图片、读音和小游戏，让汉字变成能看见、能听见的小发现。
      </p>
      <p>
        这里没有排名，也不需要每次都记住。建议家长陪伴，每次一小会儿，玩完就去真实的世界找一找。
      </p>
      <div className={styles.privacy}>
        <ShieldCheck size={22} />
        <p>
          读音使用普通话合成音频。只有点「开始跟读」才会使用麦克风，在本机检测音量，不保存或上传声音。学习记录仅供陪学参考。
        </p>
      </div>
    </Dialog>
  );
}
