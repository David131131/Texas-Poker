import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BIG,
  SMALL,
  BUY_IN,
  apply,
  limits,
  names,
  pot,
  startHand,
  streets,
  type Game,
  type Action,
} from "../../packages/engine/game";
import {
  categoryOf,
  evaluate,
  handNames,
  rankOf,
  rankMarks,
  shuffledDeck,
  suitMarks,
  suitOf,
} from "../../packages/engine/cards";
import { chooseAction } from "../../packages/engine/bot";
import "./style.css";

const portrait = ["hero", "vesper", "silas", "margo", "lucien", "knox"];
const fmt = (n: number) => n.toLocaleString("en-US");
const padded = (n: number) => String(n).padStart(3, "0");
const lines: Record<string, React.ReactNode> = {
  sound: (
    <>
      <path d="m11 5-5 4H3v6h3l5 4z" />
      <path d="M15 8q4 4 0 8m3-11q7 7 0 14" />
    </>
  ),
  mute: (
    <>
      <path d="m11 5-5 4H3v6h3l5 4z" />
      <path d="m16 9 6 6m0-6-6 6" />
    </>
  ),
  book: (
    <>
      <path d="M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zM12 6v14" />
    </>
  ),
  chips: (
    <>
      <ellipse cx="12" cy="6" rx="8" ry="3" />
      <path d="M4 6v4c0 4 16 4 16 0V6M4 11v4c0 4 16 4 16 0v-4M4 16v3c0 4 16 4 16 0v-3" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-2a6 6 0 0 1 12 0v2m1-14a3 3 0 0 1 0 6m2 2c3 1 3 4 3 6" />
    </>
  ),
  history: (
    <>
      <path d="M4 9a8 8 0 1 1 0 6M3 4v5h5m4-2v5l3 2" />
    </>
  ),
  cards: (
    <>
      <path d="m3 6 8-3 4 13-8 3z" />
      <rect x="11" y="6" width="9" height="15" rx="1.5" />
    </>
  ),
  close: <path d="m6 6 12 12m0-12L6 18" />,
  fold: <path d="m5 5 14 14m0-14L5 19" />,
  call: <path d="M20 5v5a4 4 0 0 1-4 4H5m5-5-5 5 5 5" />,
  raise: <path d="m5 15 7-7 7 7M5 20l7-7 7 7" />,
  check: <path d="m4 12 5 5L20 6" />,
};
function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {lines[name]}
    </svg>
  );
}
function Emblem({ small = false }: { small?: boolean }) {
  return (
    <svg
      className={small ? "emblem small" : "emblem"}
      viewBox="0 0 54 54"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="currentColor">
        <path d="m27 2 23 25-23 25L4 27z" />
        <path d="m27 7 18 20-18 20L9 27z" />
        <path d="M2 21h7M0 27h7m-5 6h7m36-12h7m-5 6h7m-9 6h7" />
      </g>
      <path
        fill="currentColor"
        d="M27 14c-3 5-10 10-10 15 0 5 5 8 9 3l-2 7h6l-2-7c4 5 9 2 9-3 0-5-7-10-10-15Z"
      />
    </svg>
  );
}
type CardState = "active" | "dim";

/** 图表式极简牌面：白卡 + 粗体无衬线点数 + 角标花色，10 显示为 T */
function Card({ id, state }: { id: number; state?: CardState }) {
  const suit = suitOf(id);
  // 10 必须写成 "10"（不用 T），两字符需要单独收窄字号
  const rank = rankOf(id) === 10 ? "10" : rankMarks[id % 13];
  return (
    <span
      className={
        "card " +
        (suit === 1 || suit === 3 ? "red " : "") +
        (rank.length > 1 ? "ten " : "") +
        (state ?? "")
      }
      aria-label={rankOf(id) + suitMarks[suit]}
    >
      <b>{rank}</b>
      <i>{suitMarks[suit]}</i>
    </span>
  );
}

/** 从 5~7 张里挑出最强的 5 张，用于成牌高亮 */
function bestFive(cards: number[]): Set<number> {
  if (cards.length <= 5) return new Set(cards);
  let bestScore = -1;
  let best: number[] = cards.slice(0, 5);
  const n = cards.length;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) {
            const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            const score = evaluate(five);
            if (score > bestScore) {
              bestScore = score;
              best = five;
            }
          }
  return new Set(best);
}

/** 本手结束后，标出参与成牌的五张；其余置灰 */
function highlightFor(g: Game): Set<number> | null {
  const me = g.seats[0];
  if (!g.done || g.board.length !== 5 || me.folded || me.hole.length !== 2)
    return null;
  return bestFive([...me.hole, ...g.board]);
}
function HandLabel({ g }: { g: Game }) {
  const hole = g.seats[0].hole;
  if (!hole.length) return <>本手离桌</>;
  if (g.board.length)
    return <>{handNames[categoryOf(evaluate([...hole, ...g.board]))]}</>;
  if (rankOf(hole[0]) === rankOf(hole[1])) return <>口袋对子</>;
  return (
    <>{suitOf(hole[0]) === suitOf(hole[1]) ? "同花起手牌" : "非同花起手牌"}</>
  );
}
function Seat({ g, id }: { g: Game; id: number }) {
  const s = g.seats[id],
    active = !g.done && g.actor === id,
    winner =
      g.done && g.awards.some((a) => !a.refund && a.winners.includes(id));
  const role =
    id === g.button ? "D" : id === g.sb ? "SB" : id === g.bb ? "BB" : "";
  const show = g.done && g.showdown && !s.folded && id !== 0;
  return (
    <div
      className={
        "seat s" +
        id +
        (active ? " active" : "") +
        (s.folded ? " folded" : "") +
        (winner ? " winner" : "")
      }
    >
      <div className="avatar">
        <img src={"/portraits/" + portrait[id] + ".jpg"} alt="" />
        {role && (
          <span
            className={"role " + (role === "D" ? "dealer" : "")}
            title={{ D: "庄位", SB: "小盲", BB: "大盲" }[role]}
          >
            {role}
          </span>
        )}
      </div>
      <div className="nameplate">
        <b>{names[id]}</b>
        <span>
          <i className="coin" />
          {fmt(s.stack)}
        </span>
      </div>
      <div className={"seatnote " + (active ? "lit" : "")}>
        {winner
          ? "赢得底池"
          : active
            ? id
              ? "思考中…"
              : "你的回合"
            : s.last || (id ? "AI 对手" : "玩家")}
      </div>
      {show && (
        <div className="reveal">
          {s.hole.map((c) => (
            <Card id={c} key={c} />
          ))}
        </div>
      )}
    </div>
  );
}
function BetChips({ amount, id }: { amount: number; id: number }) {
  const colors = ["#957953", "#92514a", "#657b6a", "#596d80", "#5d565f"];
  const denominations = [5, 20, 50, 100, 500];
  let value = amount;
  const chips: string[] = [];
  for (let i = denominations.length - 1; i >= 0; i--) {
    const count = Math.floor(value / denominations[i]);
    for (let j = 0; j < Math.min(count, 4); j++) chips.unshift(colors[i]);
    value %= denominations[i];
  }
  if (!chips.length) chips.push(colors[0]);
  return (
    <div
      className={"bet-chips bet" + id}
      aria-label={names[id] + " 本轮已下注 " + amount}
    >
      <div className="chip-stack">
        {chips.slice(-6).map((color, i) => (
          <i key={i} style={{ backgroundColor: color, bottom: i * 2 }} />
        ))}
      </div>
      <span>{fmt(amount)}</span>
    </div>
  );
}
const TABLE_PATH =
  "M0.0000,0.5000 L0.0063,0.3863 L0.0126,0.3403 L0.0189,0.3057 L0.0252,0.2771 L0.0314,0.2526 L0.0377,0.2309 L0.0440,0.2114 L0.0503,0.1937 L0.0566,0.1775 L0.0629,0.1626 L0.0692,0.1488 L0.0755,0.1360 L0.0818,0.1241 L0.0881,0.1130 L0.0943,0.1026 L0.1006,0.0929 L0.1069,0.0839 L0.1132,0.0755 L0.1195,0.0676 L0.1258,0.0602 L0.1321,0.0534 L0.1384,0.0470 L0.1447,0.0412 L0.1509,0.0357 L0.1572,0.0307 L0.1635,0.0261 L0.1698,0.0219 L0.1761,0.0180 L0.1824,0.0146 L0.1887,0.0116 L0.1950,0.0089 L0.2013,0.0066 L0.2075,0.0046 L0.2138,0.0030 L0.2201,0.0017 L0.2264,0.0008 L0.2327,0.0002 L0.2390,0.0000 L0.2453,0.0000 L0.2516,0.0002 L0.2579,0.0005 L0.2642,0.0009 L0.2704,0.0014 L0.2767,0.0020 L0.2830,0.0028 L0.2893,0.0036 L0.2956,0.0046 L0.3019,0.0056 L0.3082,0.0067 L0.3145,0.0079 L0.3208,0.0092 L0.3270,0.0106 L0.3333,0.0120 L0.3396,0.0135 L0.3459,0.0150 L0.3522,0.0165 L0.3585,0.0181 L0.3648,0.0197 L0.3711,0.0213 L0.3774,0.0229 L0.3836,0.0244 L0.3899,0.0260 L0.3962,0.0275 L0.4025,0.0290 L0.4088,0.0305 L0.4151,0.0319 L0.4214,0.0332 L0.4277,0.0345 L0.4340,0.0357 L0.4403,0.0368 L0.4465,0.0378 L0.4528,0.0387 L0.4591,0.0395 L0.4654,0.0402 L0.4717,0.0408 L0.4780,0.0413 L0.4843,0.0416 L0.4906,0.0419 L0.4969,0.0420 L0.5031,0.0420 L0.5094,0.0419 L0.5157,0.0416 L0.5220,0.0413 L0.5283,0.0408 L0.5346,0.0402 L0.5409,0.0395 L0.5472,0.0387 L0.5535,0.0378 L0.5597,0.0368 L0.5660,0.0357 L0.5723,0.0345 L0.5786,0.0332 L0.5849,0.0319 L0.5912,0.0305 L0.5975,0.0290 L0.6038,0.0275 L0.6101,0.0260 L0.6164,0.0244 L0.6226,0.0229 L0.6289,0.0213 L0.6352,0.0197 L0.6415,0.0181 L0.6478,0.0165 L0.6541,0.0150 L0.6604,0.0135 L0.6667,0.0120 L0.6730,0.0106 L0.6792,0.0092 L0.6855,0.0079 L0.6918,0.0067 L0.6981,0.0056 L0.7044,0.0046 L0.7107,0.0036 L0.7170,0.0028 L0.7233,0.0020 L0.7296,0.0014 L0.7358,0.0009 L0.7421,0.0005 L0.7484,0.0002 L0.7547,0.0000 L0.7610,0.0000 L0.7673,0.0002 L0.7736,0.0008 L0.7799,0.0017 L0.7862,0.0030 L0.7925,0.0046 L0.7987,0.0066 L0.8050,0.0089 L0.8113,0.0116 L0.8176,0.0146 L0.8239,0.0180 L0.8302,0.0219 L0.8365,0.0261 L0.8428,0.0307 L0.8491,0.0357 L0.8553,0.0412 L0.8616,0.0470 L0.8679,0.0534 L0.8742,0.0602 L0.8805,0.0676 L0.8868,0.0755 L0.8931,0.0839 L0.8994,0.0929 L0.9057,0.1026 L0.9119,0.1130 L0.9182,0.1241 L0.9245,0.1360 L0.9308,0.1488 L0.9371,0.1626 L0.9434,0.1775 L0.9497,0.1937 L0.9560,0.2114 L0.9623,0.2309 L0.9686,0.2526 L0.9748,0.2771 L0.9811,0.3057 L0.9874,0.3403 L0.9937,0.3863 L1.0000,0.5000 L0.9937,0.6137 L0.9874,0.6597 L0.9811,0.6943 L0.9748,0.7229 L0.9686,0.7474 L0.9623,0.7691 L0.9560,0.7886 L0.9497,0.8063 L0.9434,0.8225 L0.9371,0.8374 L0.9308,0.8512 L0.9245,0.8640 L0.9182,0.8759 L0.9119,0.8870 L0.9057,0.8974 L0.8994,0.9071 L0.8931,0.9161 L0.8868,0.9245 L0.8805,0.9324 L0.8742,0.9398 L0.8679,0.9466 L0.8616,0.9530 L0.8553,0.9588 L0.8491,0.9643 L0.8428,0.9693 L0.8365,0.9739 L0.8302,0.9781 L0.8239,0.9820 L0.8176,0.9854 L0.8113,0.9884 L0.8050,0.9911 L0.7987,0.9934 L0.7925,0.9954 L0.7862,0.9970 L0.7799,0.9983 L0.7736,0.9992 L0.7673,0.9998 L0.7610,1.0000 L0.7547,1.0000 L0.7484,0.9998 L0.7421,0.9995 L0.7358,0.9991 L0.7296,0.9986 L0.7233,0.9980 L0.7170,0.9972 L0.7107,0.9964 L0.7044,0.9954 L0.6981,0.9944 L0.6918,0.9933 L0.6855,0.9921 L0.6792,0.9908 L0.6730,0.9894 L0.6667,0.9880 L0.6604,0.9865 L0.6541,0.9850 L0.6478,0.9835 L0.6415,0.9819 L0.6352,0.9803 L0.6289,0.9787 L0.6226,0.9771 L0.6164,0.9756 L0.6101,0.9740 L0.6038,0.9725 L0.5975,0.9710 L0.5912,0.9695 L0.5849,0.9681 L0.5786,0.9668 L0.5723,0.9655 L0.5660,0.9643 L0.5597,0.9632 L0.5535,0.9622 L0.5472,0.9613 L0.5409,0.9605 L0.5346,0.9598 L0.5283,0.9592 L0.5220,0.9587 L0.5157,0.9584 L0.5094,0.9581 L0.5031,0.9580 L0.4969,0.9580 L0.4906,0.9581 L0.4843,0.9584 L0.4780,0.9587 L0.4717,0.9592 L0.4654,0.9598 L0.4591,0.9605 L0.4528,0.9613 L0.4465,0.9622 L0.4403,0.9632 L0.4340,0.9643 L0.4277,0.9655 L0.4214,0.9668 L0.4151,0.9681 L0.4088,0.9695 L0.4025,0.9710 L0.3962,0.9725 L0.3899,0.9740 L0.3836,0.9756 L0.3774,0.9771 L0.3711,0.9787 L0.3648,0.9803 L0.3585,0.9819 L0.3522,0.9835 L0.3459,0.9850 L0.3396,0.9865 L0.3333,0.9880 L0.3270,0.9894 L0.3208,0.9908 L0.3145,0.9921 L0.3082,0.9933 L0.3019,0.9944 L0.2956,0.9954 L0.2893,0.9964 L0.2830,0.9972 L0.2767,0.9980 L0.2704,0.9986 L0.2642,0.9991 L0.2579,0.9995 L0.2516,0.9998 L0.2453,1.0000 L0.2390,1.0000 L0.2327,0.9998 L0.2264,0.9992 L0.2201,0.9983 L0.2138,0.9970 L0.2075,0.9954 L0.2013,0.9934 L0.1950,0.9911 L0.1887,0.9884 L0.1824,0.9854 L0.1761,0.9820 L0.1698,0.9781 L0.1635,0.9739 L0.1572,0.9693 L0.1509,0.9643 L0.1447,0.9588 L0.1384,0.9530 L0.1321,0.9466 L0.1258,0.9398 L0.1195,0.9324 L0.1132,0.9245 L0.1069,0.9161 L0.1006,0.9071 L0.0943,0.8974 L0.0881,0.8870 L0.0818,0.8759 L0.0755,0.8640 L0.0692,0.8512 L0.0629,0.8374 L0.0566,0.8225 L0.0503,0.8063 L0.0440,0.7886 L0.0377,0.7691 L0.0314,0.7474 L0.0252,0.7229 L0.0189,0.6943 L0.0126,0.6597 L0.0063,0.6137 L0.0000,0.5000 Z";

function Table({ g }: { g: Game }) {
  const highlight = highlightFor(g);
  return (
    <section className="table-stage" aria-label="六人牌桌">
      {/* 花生形牌桌轮廓：objectBoundingBox 保证任意尺寸等比缩放 */}
      <svg className="shape-defs" width="0" height="0" aria-hidden="true">
        <defs>
          <clipPath id="table-shape" clipPathUnits="objectBoundingBox">
            <path d={TABLE_PATH} />
          </clipPath>
        </defs>
      </svg>
      <div className="table-meta">
        <span className="status-dot" />
        {g.done ? "本手结束" : "牌局进行中"}
      </div>
      <span className="stage-serial">HAND Nº {padded(g.hand)}</span>
      <div className="table-rim">
        <div className="felt">
          <div className="inlay" />
          <div className="felt-stripe left" />
          <div className="felt-stripe right" />
        </div>
        {/* 绒面贴着栏杆的暗色内缘：SVG 描边才能沿花生形连续 */}
        <svg
          className="felt-shade"
          viewBox="0 0 1 1"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d={TABLE_PATH}
            fill="none"
            stroke="#140b0c"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <div className="board">
        <div className="felt-brand">
          <span />
          NOIR ROOM
          <span />
        </div>
        <div className="pot">
          <Icon name="chips" size={16} /> 底池 <b>{fmt(pot(g))}</b>
        </div>
        <div className="community">
          {Array.from({ length: 5 }, (_, i) =>
            g.board[i] !== undefined ? (
              <Card
                id={g.board[i]}
                key={g.hand + "-" + i}
                state={
                  highlight
                    ? highlight.has(g.board[i])
                      ? "active"
                      : "dim"
                    : undefined
                }
              />
            ) : (
              <span className="empty-card" key={i}>
                ♢
              </span>
            ),
          )}
        </div>
        <div className="street-label">
          <i />
          {g.done ? "本手结束" : streets[g.street]}
          <i />
        </div>
      </div>
      {!g.done &&
        g.seats.map(
          (s, id) => s.bet > 0 && <BetChips key={id} id={id} amount={s.bet} />,
        )}
      {g.seats.map((_, id) => (
        <Seat key={id} id={id} g={g} />
      ))}
    </section>
  );
}
let audioContext: AudioContext | undefined;
function tone(high = false) {
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state === "suspended")
      void audioContext.resume().catch(() => {});
    const o = audioContext.createOscillator(),
      v = audioContext.createGain(),
      t = audioContext.currentTime;
    o.type = "sine";
    o.frequency.setValueAtTime(high ? 900 : 520, t);
    o.frequency.exponentialRampToValueAtTime(high ? 550 : 240, t + 0.1);
    v.gain.setValueAtTime(0.075, t);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(v);
    v.connect(audioContext.destination);
    o.start(t);
    o.stop(t + 0.13);
  } catch {
    /* Gameplay also works without an audio device. */
  }
}
function App() {
  const [g, setGame] = useState(() => startHand(shuffledDeck()));
  const [sound, setSound] = useState(false),
    [dialog, setDialog] = useState<"rules" | "raise" | null>(null);
  const [amount, setAmount] = useState(""),
    [tab, setTab] = useState<"log" | "seats">("log");
  const modal = useRef<HTMLDialogElement>(null),
    logEnd = useRef<HTMLDivElement>(null);
  const myTurn = !g.done && g.actor === 0,
    legal = !g.done ? limits(g) : null;
  const highlight = highlightFor(g);
  const sessionOver =
    g.done &&
    (g.seats[0].stack === 0 || g.seats.filter((s) => s.stack > 0).length < 2);
  useEffect(() => {
    if (g.done || g.actor === 0 || dialog) return;
    const timer = setTimeout(
      () => {
        const action = chooseAction(g);
        setGame(apply(g, g.actor, action));
        if (sound) tone();
      },
      640 + Math.random() * 450,
    );
    return () => clearTimeout(timer);
  }, [g, sound, dialog]);
  useEffect(() => {
    if (dialog) modal.current?.showModal();
    else modal.current?.close();
  }, [dialog]);
  useEffect(() => {
    if (logEnd.current) logEnd.current.scrollTop = logEnd.current.scrollHeight;
  }, [g.log.length, g.hand, tab]);
  function act(action: Action) {
    if (!myTurn) return;
    setDialog(null);
    setGame(apply(g, 0, action));
    if (sound) tone(true);
  }
  function openRaise() {
    if (legal?.mayRaise) {
      setAmount(String(legal.min));
      setDialog("raise");
    }
  }
  const valid =
    legal &&
    Number.isInteger(Number(amount)) &&
    Number(amount) >= legal.min &&
    Number(amount) <= legal.max;
  const winners = g.done
    ? [...new Set(g.awards.filter((a) => !a.refund).flatMap((a) => a.winners))]
    : [];
  const status = g.done
    ? sessionOver
      ? g.seats[0].stack
        ? "你赢下了整桌"
        : "本场结束"
      : winners.map((i) => names[i]).join("、") + " 赢得底池"
    : myTurn
      ? "轮到你行动"
      : names[g.actor] + " 正在行动";
  return (
    <>
      <header>
        <div className="nav-inner">
          <div className="brand">
            <Emblem />
            <div>
              <strong>NOIR ROOM</strong>
              <small>POKER CLUB</small>
            </div>
          </div>
          <div className="nav-actions">
            <button
              onClick={() => {
                setSound(!sound);
                if (!sound) tone(true);
              }}
              aria-pressed={sound}
              title={sound ? "关闭音效" : "开启音效"}
            >
              <Icon name={sound ? "sound" : "mute"} />
              <span>音效{sound ? "开" : "关"}</span>
            </button>
            <button onClick={() => setDialog("rules")}>
              <Icon name="book" />
              <span>规则</span>
            </button>
          </div>
        </div>
      </header>
      <main>
        <div className="intro">
          <div>
            <div className="eyebrow">
              <i /> NO-LIMIT HOLD’EM
            </div>
            <h1>
              私人牌局<span className="title-suit">♠</span>
            </h1>
          </div>
          <div className="mode">
            <span className="mode-dot" />
            单人模式
            <span className="mode-line" />1 位玩家 · 5 位 AI
          </div>
        </div>
        <div className="workspace">
          <div className="play-column">
            <Table g={g} />
            <section className="action-panel">
              <div className="turn-info" aria-live="polite">
                <div className="turn-mark">{g.done ? "♦" : "♠"}</div>
                <div>
                  <h2>{status}</h2>
                  <p>
                    {g.done
                      ? g.showdown && winners.length === 1
                        ? handNames[
                            categoryOf(
                              evaluate([
                                ...g.seats[winners[0]].hole,
                                ...g.board,
                              ]),
                            )
                          ] +
                          " · 赢得 " +
                          fmt(
                            g.awards
                              .filter((a) => !a.refund)
                              .reduce((n, a) => n + a.size, 0),
                          )
                        : g.showdown
                          ? "摊牌结算完成"
                          : "其余玩家已弃牌"
                      : myTurn
                        ? legal?.call
                          ? "跟注需 " + fmt(legal.call) + " 筹码"
                          : "本轮可以免费过牌"
                        : "等待对手完成本次行动"}
                  </p>
                </div>
              </div>
              {g.done ? (
                <button
                  className="gold next"
                  onClick={() => {
                    setGame(
                      startHand(shuffledDeck(), sessionOver ? undefined : g),
                    );
                    if (sound) tone(true);
                  }}
                >
                  {sessionOver ? "重新开桌" : "下一手"} <span>♦</span>
                </button>
              ) : (
                <div className="actions">
                  <button
                    disabled={!myTurn}
                    onClick={() => act({ type: "fold" })}
                  >
                    <Icon name="fold" />
                    弃牌
                  </button>
                  <button
                    disabled={!myTurn}
                    onClick={() => act({ type: "call" })}
                  >
                    <Icon name={myTurn && !legal?.call ? "check" : "call"} />
                    {myTurn
                      ? legal?.call
                        ? "跟注 " + fmt(legal.call)
                        : "过牌"
                      : "过牌 / 跟注"}
                  </button>
                  <button
                    className="gold"
                    disabled={!myTurn || !legal?.mayRaise}
                    onClick={openRaise}
                  >
                    <Icon name="raise" />
                    {g.target ? "加注" : "下注"}
                  </button>
                </div>
              )}
            </section>
          </div>
          <aside>
            <section className="hand-panel">
              <div className="panel-heading">
                <h2>
                  <Icon name="cards" />
                  你的底牌
                </h2>
                <span>HOLE CARDS</span>
              </div>
              <div className="hand-display">
                <span className="filigree" />{" "}
                <div className="pocket" key={g.hand}>
                  {g.seats[0].hole.map((c) => (
                    <Card
                      key={c}
                      id={c}
                      state={
                        highlight
                          ? highlight.has(c)
                            ? "active"
                            : "dim"
                          : undefined
                      }
                    />
                  ))}
                </div>
                <span className="filigree" />
              </div>
              <div className="hand-caption">
                <span>♦</span>
                <HandLabel g={g} />
                <span>♦</span>
              </div>
            </section>
            <section className="journal">
              <div className="tabs" aria-label="牌桌信息">
                <button
                  aria-pressed={tab === "log"}
                  onClick={() => setTab("log")}
                >
                  <Icon name="history" />
                  牌局记录
                </button>
                <button
                  aria-pressed={tab === "seats"}
                  onClick={() => setTab("seats")}
                >
                  <Icon name="people" />
                  座位
                </button>
              </div>
              {tab === "log" ? (
                <div ref={logEnd} className="log-scroll">
                  <div className="log-title">
                    <i />第 {padded(g.hand)} 手 · 翻牌前
                  </div>
                  {g.log.map((e, i) =>
                    e.who === null ? (
                      <div className="log-title" key={i}>
                        <i />
                        {e.text}
                      </div>
                    ) : (
                      <div className="log-row" key={i}>
                        <b>{names[e.who]}</b>
                        <span>{e.text}</span>
                      </div>
                    ),
                  )}
                  {g.done &&
                    g.showdown &&
                    g.awards.map((a, i) => (
                      <div className="log-row" key={"a" + i}>
                        <b>
                          {a.refund ? "退回" : i ? "边池" : "主池"}{" "}
                          {fmt(a.size)}
                        </b>
                        <span>{a.winners.map((w) => names[w]).join("、")}</span>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="log-scroll">
                  {g.seats.map((s, i) => (
                    <div className="log-row" key={i}>
                      <b>{names[i]}</b>
                      <span>
                        {s.stack === 0 && !s.hole.length
                          ? "离桌"
                          : fmt(s.stack) + " 筹码"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
        <footer>
          <span>
            <span className="online" />
            本地牌桌已连接
          </span>
          <span>
            盲注{" "}
            <b>
              {SMALL} / {BIG}
            </b>
            <i />
            六人桌
            <i />
            虚拟筹码
          </span>
        </footer>
      </main>
      <dialog
        ref={modal}
        onCancel={() => setDialog(null)}
        onClick={(e) => {
          if (e.target === modal.current) setDialog(null);
        }}
      >
        <div className="modal-inner">
          <div className="modal-head">
            <h2>
              {dialog === "raise"
                ? g.target
                  ? "加注至"
                  : "下注金额"
                : "牌桌规则"}
            </h2>
            <button aria-label="关闭" onClick={() => setDialog(null)}>
              <Icon name="close" />
            </button>
          </div>
          {dialog === "rules" ? (
            <div className="rules">
              <p>
                你和 5 位 AI 各带 {fmt(BUY_IN)} 虚拟筹码入座。小盲 {SMALL}，大盲{" "}
                {BIG}，庄位每手轮换。
              </p>
              <h3>如何赢下底池</h3>
              <p>
                用两张底牌和五张公共牌中的任意五张组成最强牌型。也可以下注让其他人全部弃牌，直接赢下底池。
              </p>
              <h3>轮到你时</h3>
              <p>
                无人下注时可以过牌。面对下注，你可以跟注、加注或弃牌。加注金额表示本轮累计下注的目标。全下时系统自动划分边池。
              </p>
              <h3>牌型从强到弱</h3>
              <p>
                同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌。同牌力平分底池。
              </p>
            </div>
          ) : dialog === "raise" && legal ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (valid) act({ type: "raise", to: Number(amount) });
              }}
            >
              <label htmlFor="amount">本轮累计投入的筹码</label>
              <input
                autoFocus
                id="amount"
                type="number"
                min={legal.min}
                max={legal.max}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <input
                aria-label="调整下注金额"
                type="range"
                min={legal.min}
                max={legal.max}
                value={Number(amount) || legal.min}
                onChange={(e) => setAmount(e.target.value)}
              />
              <div className="presets">
                {[
                  ["最小", legal.min],
                  ["半池", g.target + Math.round((pot(g) + legal.call) / 2)],
                  ["满池", g.target + pot(g) + legal.call],
                  ["全下", legal.max],
                ].map(([label, value]) => (
                  <button
                    type="button"
                    key={label}
                    onClick={() =>
                      setAmount(
                        String(
                          Math.min(
                            legal.max,
                            Math.max(legal.min, Number(value)),
                          ),
                        ),
                      )
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p>
                可选范围 {fmt(legal.min)} – {fmt(legal.max)}
              </p>
              <button className="gold confirm" disabled={!valid}>
                确认{g.target ? "加注" : "下注"}{" "}
                {valid ? fmt(Number(amount)) : ""}
              </button>
            </form>
          ) : null}
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
