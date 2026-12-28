import { useRef, useState } from "react";
import { ArrowRight, House, Users } from "@phosphor-icons/react";
import { Dialog } from "../components/Dialog";
import styles from "./Dialogs.module.css";

function challenge(previous?: string) {
  const subtract = Math.random() < 0.5;
  const a = 40 + Math.floor(Math.random() * 60);
  const b = 10 + Math.floor(Math.random() * (subtract ? a - 19 : 90));
  const symbol = subtract ? "−" : "+";
  // 答错后即使随机结果相同，也换一道题。
  const right =
    previous === `${a} ${symbol} ${b}` ? (b === 10 ? 11 : b - 1) : b;
  return {
    prompt: `${a} ${symbol} ${right}`,
    answer: String(subtract ? a - right : a + right),
  };
}

export function ParentGate({
  onClose,
  onHome,
  onPass,
}: {
  onClose: () => void;
  onHome: () => void;
  onPass: () => void;
}) {
  const [question, setQuestion] = useState(() => challenge());
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <Dialog title="请爸爸妈妈来帮忙" onClose={onClose}>
      <div className={styles.icon}>
        <Users size={42} weight="duotone" />
      </div>
      <p>查看学习记录、调整教学设置或备份花园。</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!value) return;
          if (value === question.answer) return onPass();
          setValue("");
          setError(true);
          setQuestion(challenge(question.prompt));
          input.current?.focus();
        }}
      >
        <label className={styles.label} htmlFor="parent-code">
          请计算 <strong>{question.prompt} = ?</strong>
        </label>
        <input
          id="parent-code"
          ref={input}
          className={styles.input}
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          value={value}
          aria-invalid={error}
          onChange={(event) => {
            setValue(event.target.value.replace(/\D/g, ""));
            setError(false);
          }}
        />
        {error && (
          <p className={styles.error} role="alert">
            答案不对，请试试这道新题。
          </p>
        )}
        <button
          type="submit"
          className="button primary full-width"
          disabled={!value}
        >
          进入家长专区 <ArrowRight size={19} />
        </button>
      </form>
      <button
        className="button secondary full-width gate-home"
        onClick={onHome}
      >
        <House weight="duotone" size={26} /> 回花园
      </button>
    </Dialog>
  );
}
