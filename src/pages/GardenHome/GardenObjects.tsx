import { GardenArt } from "../../media/GardenArt";

export function Mailbox({ unread }: { unread: boolean }) {
  return (
    <svg viewBox="0 0 120 130" aria-hidden="true">
      <g
        stroke="#774531"
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path fill="#e1a359" d="M49 68h17v55H49z" />
        <path fill="#c67735" d="M49 80h17v12l-17-4z" />
        <path fill="#ce5039" d="M11 76V48q0-25 24-25h48q25 0 25 27v26z" />
        <path fill="#ed7952" d="M11 76V48q0-25 24-25t24 25v28z" />
        <path fill="#804434" d="M18 68V49q0-18 17-18t17 18v19z" />
        <path fill="#fff3cd" d="M7 53l41 6-4 27-41-6z" />
        <path fill="none" d="M7 53l18 18 23-12" />
        <path fill="#fbc44f" d="M78 55V10h29v17H84v28z" />
        <circle cx="81" cy="55" r="6" fill="#ffdd83" />
        <path fill="none" stroke="#ffc28b" d="M53 30h18" />
      </g>
      {unread && (
        <circle
          cx="99"
          cy="21"
          r="12"
          fill="#ed3d31"
          stroke="#fff2d7"
          strokeWidth="4"
        />
      )}
    </svg>
  );
}
export function AppleBasket() {
  return (
    <svg viewBox="0 0 120 108" aria-hidden="true">
      <path
        d="M20 76C22-10 98-10 100 76"
        fill="none"
        stroke="#a76434"
        strokeWidth="10"
      />
      {[11, 58, 35].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i === 2 ? 31 : 21})`}>
          <path
            d="M23 10Q-4-2 2 25Q9 50 23 44Q37 50 44 25Q49-1 23 10"
            fill={i === 2 ? "#ff8060" : "#e94330"}
            stroke="#932f20"
            strokeWidth="2"
          />
          <path d="M23 11Q22-6 40 1Q40 8 23 11" fill="#648134" />
          <circle cx="13" cy="17" r="4" fill="#ffce9a" />
        </g>
      ))}
      <path
        d="M8 57H112L99 97Q60 105 21 97Z"
        fill="#f4bc65"
        stroke="#965228"
        strokeWidth="4"
      />
      <path
        d="M15 72H105M19 86H101M35 59L41 98M60 59V99M84 59L79 98"
        fill="none"
        stroke="#c88442"
        strokeWidth="4"
      />
    </svg>
  );
}
export function HatStand() {
  return (
    <span className="hat-stand">
      <svg viewBox="0 0 100 120" aria-hidden="true">
        <path
          d="M50 28V106M16 42Q20 59 50 59Q77 59 85 39M18 112Q50 92 82 112"
          stroke="#864124"
          strokeWidth="13"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M48 28V102M15 42Q20 56 50 56Q77 56 83 39M18 110Q50 90 82 110"
          stroke="#efb068"
          strokeWidth="7"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
      <GardenArt tile={0} />
      <GardenArt tile={7} />
    </span>
  );
}
export function SleepingRabbit({ night }: { night: boolean }) {
  return (
    <svg viewBox="0 0 290 244" aria-hidden="true" className="sleeping-rabbit">
      <path
        d="M36 106L144 25L254 106V218H36Z"
        fill="#b8794b"
        stroke="#744833"
        strokeWidth="6"
      />
      <path
        d="M19 112L144 16L272 112"
        stroke="#833f30"
        strokeWidth="34"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M19 106L144 10L272 106"
        stroke="#df7955"
        strokeWidth="24"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M62 217V145a83 82 0 0 1 166 0v72Z" fill="#623d3c" />
      <g
        className="sleep-breath"
        stroke="#885333"
        strokeWidth="4"
        strokeLinejoin="round"
      >
        <rect x="49" y="163" width="193" height="57" rx="27" fill="#f7d69c" />
        <path
          d="M110 136C22 80 90 57 129 117C98 25 167 37 154 122"
          fill="#fff4dc"
        />
        <path
          d="M111 120Q55 72 115 112M140 109Q122 44 145 101"
          fill="none"
          stroke="#f4a993"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <ellipse cx="143" cy="147" rx="64" ry="48" fill="#fff5e4" />
        <path
          d="M104 145q9 11 18 0m41 0q9 11 18 0m-43 10q4 7 9 0"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="100" cy="158" r="8" fill="#ffb19a" stroke="none" />
        <circle cx="186" cy="158" r="8" fill="#ffb19a" stroke="none" />
        <path
          d="M31 227q5-64 72-51q47 13 92-1q56-12 65 53Z"
          fill={night ? "#8097bf" : "#91b595"}
        />
        <ellipse cx="109" cy="177" rx="17" ry="11" fill="#fff5e4" />
        <ellipse cx="179" cy="177" rx="17" ry="11" fill="#fff5e4" />
      </g>
      <g fill="#ffe29b" fontSize="28">
        <text x="70" y="216">
          ✦
        </text>
        <text x="143" y="214">
          ✧
        </text>
        <text x="205" y="211">
          ✦
        </text>
      </g>
      <path
        d="M199 108h14l-14 14h14m9-45h21l-21 21h21"
        stroke="#fff2ab"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

export function PawPrint() {
  return (
    <svg
      aria-hidden="true"
      width="23"
      height="23"
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <circle cx="4" cy="10" r="2.5" />
      <ellipse cx="9" cy="5" rx="2.5" ry="3.5" />
      <ellipse cx="15.5" cy="5" rx="2.5" ry="3.5" />
      <circle cx="20" cy="10" r="2.5" />
      <path d="M5 16Q12 4 19 16Q22 23 15 21Q12 20 9 21Q2 23 5 16" />
    </svg>
  );
}
export function GardenStar() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        d="M12 2l3 6 7 1-5 5 1.2 7L12 18l-6.2 3L7 14 2 9l7-1z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
