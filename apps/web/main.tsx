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
function Table({ g }: { g: Game }) {
  const highlight = highlightFor(g);
  return (
    <section className="table-stage" aria-label="六人牌桌">
      {/* 花生形牌桌轮廓：objectBoundingBox 保证任意尺寸等比缩放 */}
      <svg className="shape-defs" width="0" height="0" aria-hidden="true">
        <defs>
          <clipPath id="table-shape" clipPathUnits="objectBoundingBox">
            <path d="M0.0060,0.4494 L0.0171,0.3466 L0.0282,0.2935 L0.0393,0.2488 L0.0504,0.2139 L0.0615,0.1857 L0.0726,0.1592 L0.0837,0.1360 L0.0948,0.1194 L0.1059,0.1012 L0.1170,0.0846 L0.1281,0.0697 L0.1392,0.0580 L0.1503,0.0464 L0.1614,0.0381 L0.1725,0.0299 L0.1836,0.0232 L0.1947,0.0166 L0.2058,0.0133 L0.2169,0.0100 L0.2280,0.0050 L0.2391,0.0020 L0.2502,0.0020 L0.2613,0.0020 L0.2724,0.0020 L0.2835,0.0020 L0.2946,0.0020 L0.3057,0.0020 L0.3168,0.0020 L0.3279,0.0050 L0.3390,0.0066 L0.3501,0.0100 L0.3612,0.0133 L0.3723,0.0182 L0.3834,0.0265 L0.3945,0.0365 L0.4056,0.0448 L0.4167,0.0514 L0.4278,0.0580 L0.4389,0.0630 L0.4500,0.0663 L0.4611,0.0713 L0.4722,0.0746 L0.4833,0.0763 L0.4944,0.0763 L0.5056,0.0763 L0.5167,0.0746 L0.5278,0.0730 L0.5389,0.0697 L0.5500,0.0663 L0.5611,0.0614 L0.5722,0.0564 L0.5833,0.0498 L0.5944,0.0431 L0.6055,0.0348 L0.6166,0.0249 L0.6277,0.0182 L0.6388,0.0133 L0.6499,0.0100 L0.6610,0.0083 L0.6721,0.0050 L0.6832,0.0033 L0.6943,0.0020 L0.7054,0.0020 L0.7165,0.0020 L0.7276,0.0020 L0.7387,0.0020 L0.7498,0.0020 L0.7609,0.0033 L0.7720,0.0066 L0.7831,0.0100 L0.7942,0.0133 L0.8053,0.0182 L0.8164,0.0232 L0.8275,0.0299 L0.8386,0.0381 L0.8497,0.0481 L0.8608,0.0597 L0.8719,0.0713 L0.8830,0.0862 L0.8941,0.1012 L0.9052,0.1194 L0.9163,0.1376 L0.9274,0.1609 L0.9385,0.1891 L0.9496,0.2172 L0.9607,0.2504 L0.9718,0.2935 L0.9829,0.3499 L0.9940,0.4677 C1.0000,0.4760 1.0000,0.5240 0.9940,0.5323 L0.9829,0.6501 L0.9718,0.7065 L0.9607,0.7496 L0.9496,0.7828 L0.9385,0.8109 L0.9274,0.8391 L0.9163,0.8624 L0.9052,0.8806 L0.8941,0.8988 L0.8830,0.9138 L0.8719,0.9287 L0.8608,0.9403 L0.8497,0.9519 L0.8386,0.9619 L0.8275,0.9701 L0.8164,0.9768 L0.8053,0.9818 L0.7942,0.9867 L0.7831,0.9900 L0.7720,0.9934 L0.7609,0.9967 L0.7498,0.9980 L0.7387,0.9980 L0.7276,0.9980 L0.7165,0.9980 L0.7054,0.9980 L0.6943,0.9980 L0.6832,0.9967 L0.6721,0.9950 L0.6610,0.9917 L0.6499,0.9900 L0.6388,0.9867 L0.6277,0.9818 L0.6166,0.9751 L0.6055,0.9652 L0.5944,0.9569 L0.5833,0.9502 L0.5722,0.9436 L0.5611,0.9386 L0.5500,0.9337 L0.5389,0.9303 L0.5278,0.9270 L0.5167,0.9254 L0.5056,0.9237 L0.4944,0.9237 L0.4833,0.9237 L0.4722,0.9254 L0.4611,0.9287 L0.4500,0.9337 L0.4389,0.9370 L0.4278,0.9420 L0.4167,0.9486 L0.4056,0.9552 L0.3945,0.9635 L0.3834,0.9735 L0.3723,0.9818 L0.3612,0.9867 L0.3501,0.9900 L0.3390,0.9934 L0.3279,0.9950 L0.3168,0.9980 L0.3057,0.9980 L0.2946,0.9980 L0.2835,0.9980 L0.2724,0.9980 L0.2613,0.9980 L0.2502,0.9980 L0.2391,0.9980 L0.2280,0.9950 L0.2169,0.9900 L0.2058,0.9867 L0.1947,0.9834 L0.1836,0.9768 L0.1725,0.9701 L0.1614,0.9619 L0.1503,0.9536 L0.1392,0.9420 L0.1281,0.9303 L0.1170,0.9154 L0.1059,0.8988 L0.0948,0.8806 L0.0837,0.8640 L0.0726,0.8408 L0.0615,0.8143 L0.0504,0.7861 L0.0393,0.7512 L0.0282,0.7065 L0.0171,0.6534 L0.0060,0.5506 C0.0000,0.5240 0.0000,0.4760 0.0060,0.4494 Z" />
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
