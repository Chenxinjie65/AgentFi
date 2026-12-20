import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  RotateCcw,
  ArrowUpRight,
  CodeXml,
  Telescope,
  Settings2,
  Pause,
  Play,
  Send,
  Activity,
  Check,
  X,
  Copy,
  Wallet,
  ArrowRight,
  CircleAlert,
  ChevronRight,
  Plus,
  Minus,
  ShieldCheck,
} from "lucide-react";
import { snapshot, action, deploy, fmt, units, explain } from "./chain.mjs";
import "./style.css";
import { connect } from "./wallet.mjs";
import { personalVault } from "./chain.mjs";

const names = ["编程助手", "研究助手"],
  services = ["API 服务商", "数据服务商"];
const short = (x) => x.slice(0, 6) + "…" + x.slice(-4);
const key = "agentfi.vault." + (import.meta.env.VITE_SESSION || "build");

const labels = {
  allocate: "追加预算",
  reclaim: "回收预算",
  deposit: "存入资金",
  withdraw: "提取资金",
  configure: "额度设置",
  reset: "重新部署",
  set_allowed: "收款权限",
};
function Art() {
  return (
    <svg className="art" viewBox="0 0 400 220" aria-hidden="true">
      <defs>
        <pattern id="grid" width="96" height="48" patternUnits="userSpaceOnUse">
          <path
            d="M0 24 48 0 96 24 48 48Z"
            stroke="#929cff"
            strokeOpacity=".24"
            fill="none"
          />
        </pattern>
        <linearGradient id="surface" x2="1" y2=".4">
          <stop stopColor="#aacfff" />
          <stop offset=".52" stopColor="#5865ff" />
          <stop offset="1" stopColor="#9b72ff" />
        </linearGradient>
        <linearGradient id="edge">
          <stop stopColor="#2144da" />
          <stop offset=".48" stopColor="#75deff" />
          <stop offset=".51" stopColor="#465bfb" />
          <stop offset="1" stopColor="#6422cb" />
        </linearGradient>
        <filter id="glow">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      <rect width="400" height="220" fill="url(#grid)" />
      {[64, 32, 0].map((n) => (
        <g key={n} transform={"translate(0 " + n + ")"}>
          <path
            d="M102 75 205 22 308 75 205 132Z"
            fill="#526dff"
            filter="url(#glow)"
          />
          <path
            d="M102 71V84Q102 89 110 93L194 135Q205 140 216 135L300 93Q308 89 308 84V71Z"
            fill="url(#edge)"
            stroke="#a1bdff"
          />
          <path
            d="M110 63 194 21Q205 16 216 21L300 63Q316 71 300 79L216 121Q205 126 194 121L110 79Q94 71 110 63Z"
            fill={n ? "#333ac4" : "url(#surface)"}
            stroke="#caedff"
            strokeWidth="1.7"
          />
        </g>
      ))}
      <path
        d="M158 71 205 47 252 71 205 95Z"
        fill="none"
        stroke="#fff"
        strokeWidth="6"
      />
      <path d="M185 71 205 61 225 71 205 81Z" fill="#fff" />
      {[
        [61, 50],
        [318, 141],
        [80, 147],
        [347, 59],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="3" fill="#a8f3ff" />
      ))}
    </svg>
  );
}
function entry(log, ids) {
  const { agent, recipient, amount, enabled, added, permitted, deposited } =
    log.args;
  const name = names[ids.indexOf(agent) - 1] || "负责人";
  const to = services[ids.indexOf(recipient) - 3] || "服务商";
  const text = {
    Paid: name + " → " + to,
    Funding: deposited ? "金库存入" : "金库提取",
    Budget: name + (added ? " · 追加预算" : " · 回收预算"),
    Configured: name + " · 额度设置",
    Status: name + (enabled ? " · 恢复支付" : " · 暂停支付"),
    Permission: name + (permitted ? " · 授权" : " · 取消授权") + to,
  };
  return {
    title: text[log.eventName],
    amount,
    detail: "#" + log.blockNumber,
    hash: log.transactionHash,
    block: log.blockNumber,
  };
}
function Modal({ close, children }) {
  const el = useRef();
  useEffect(() => {
    el.current.showModal();
  }, []);
  return (
    <dialog
      ref={el}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <button
        type="button"
        className="icon close"
        aria-label="关闭"
        onClick={close}
      >
        <X />
      </button>
      {children}
    </dialog>
  );
}
function App() {
  const [wallet, setWallet] = useState(null);
  const [disconnected, notify] = useState("");
  useEffect(() => {
    if (!wallet) return;
    const stop = () => {
      setWallet(null);
      notify("钱包账户或网络已变化，已返回演示金库，请重新连接。");
    };
    const events = ["accountsChanged", "chainChanged", "disconnect"];
    events.forEach((e) => wallet.provider.on(e, stop));
    return () => events.forEach((e) => wallet.provider.removeListener(e, stop));
  }, [wallet]);
  return (
    <Dashboard
      key={wallet?.account || "demo"}
      wallet={wallet}
      change={(w) => {
        notify("");
        setWallet(w);
      }}
      disconnected={disconnected}
    />
  );
}
function Dashboard({ wallet, change, disconnected }) {
  const [step, progress] = useState("");
  const initial =
    wallet?.address || localStorage.getItem(key) || import.meta.env.VITE_VAULT;
  async function link(intent) {
    lock(true);
    tell(null);
    try {
      const w = await connect();
      const storageKey = key + "." + w.account;
      const address = await personalVault(w, localStorage.getItem(storageKey));
      localStorage.setItem(storageKey, address);
      change({ ...w, address, intent });
    } catch (e) {
      tell({ bad: true, text: explain(e) });
    } finally {
      lock(false);
    }
  }

  const [s, set] = useState(null),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [note, tell] = useState(null);
  const [i, pick] = useState(0),
    [to, target] = useState(0),
    [amt, amount] = useState("10"),
    [modal, show] = useState(
      wallet?.intent ? { fn: wallet.intent, j: 0 } : null,
    );
  const [rejected, record] = useState([]),
    [history, tab] = useState(false);
  const addr = useRef(initial),
    seq = useRef(0);
  async function refresh() {
    const id = ++seq.current;
    try {
      if (!addr.current) addr.current = await deploy();
      const data = await snapshot(addr.current, wallet?.account);
      if (seq.current === id) {
        set(data);
        fail("");
        if (!wallet) localStorage.setItem(key, addr.current);
      }
    } catch (e) {
      if (seq.current === id)
        fail("无法读取金库，请检查 Anvil 连接或重新部署。");
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (addr.current) refresh();
    }, 4000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!note || modal) return;
    const timer = setTimeout(() => tell(null), 4500);
    return () => clearTimeout(timer);
  }, [note, modal]);
  async function run(fn, j, args = []) {
    if (busy) return;
    lock(true);
    tell(null);
    try {
      if (fn === "reset") {
        addr.current = await deploy();
        record([]);
        pick(0);
        target(0);
        amount("10");
        tab(false);
      } else {
        const who = fn === "spend" ? s.agents[j].who : s.ids[0];
        await action(
          s.address,
          who,
          fn,
          args,
          fn === "spend" ? null : wallet,
          wallet && fn !== "spend" ? progress : undefined,
        );
      }
      show(null);
      tell({
        text:
          fn === "spend"
            ? "付款成功 · " + fmt(args[1]) + " USDC"
            : (labels[fn] || "支付状态") + "已更新",
      });
    } catch (e) {
      const text = explain(e);
      tell({ bad: true, text });
      if (s)
        record((old) =>
          [
            {
              title:
                fn === "spend"
                  ? names[j] + " → " + services[to]
                  : labels[fn] || "状态变更",
              bad: true,
              detail: text,
              block: s.blockNumber,
            },
            ...old,
          ].slice(0, 50),
        );
    } finally {
      progress("");
      await refresh();
      lock(false);
    }
  }
  const open = (fn, j = 0) => {
    tell(null);
    show({ fn, j });
  };
  const close = () => {
    if (!busy) {
      show(null);
      tell(null);
    }
  };
  const notice = note && (
    <div role="status" className={"notice " + (note.bad ? "bad" : "")}>
      {note.bad ? <CircleAlert /> : <Check />}
      {note.text}
    </div>
  );
  if (!s)
    return (
      <main>
        <h1>AgentFi</h1>
        {error || "正在连接本地金库…"}
        {error && (
          <button
            disabled={busy}
            onClick={() => (wallet ? change(null) : run("reset"))}
          >
            {wallet ? "返回演示" : "重新部署"}
          </button>
        )}
        {notice}
      </main>
    );
  const a = s.agents[i],
    max =
      a.enabled && a.allowed[to]
        ? [a.left, a.budget, a.cap].reduce((m, n) => (m < n ? m : n))
        : 0n;
  const rows = [
    ...rejected,
    ...s.logs
      .slice()
      .reverse()
      .map((l) => entry(l, s.ids)),
  ].sort((a, b) => Number(b.block - a.block));
  const { fn, j } = modal || {},
    current = s.agents[j];
  function submit(ev) {
    ev.preventDefault();
    const data = new FormData(ev.currentTarget);
    try {
      if (fn === "reset") return run(fn);
      if (fn === "configure")
        return run(fn, j, [
          current.who,
          units(data.get("cap")),
          units(data.get("daily")),
        ]);
      if (fn === "set_allowed")
        return run(fn, j, [
          current.who,
          s.ids[+data.get("vendor") + 3],
          data.get("decision") === "yes",
        ]);
      const n = units(data.get("number"));
      if (fn === "deposit") return run(fn, j, [n]);
      return run(fn, j, fn === "withdraw" ? [n] : [current.who, n]);
    } catch (e) {
      tell({ bad: true, text: explain(e) });
    }
  }
  function send(ev) {
    ev.preventDefault();
    try {
      run("spend", i, [s.ids[to + 3], units(amt)]);
    } catch (e) {
      tell({ bad: true, text: explain(e) });
    }
  }
  return (
    <>
      <header>
        <div className="wrap bar">
          <strong className="logo">
            <span>
              <Layers />
            </span>
            AgentFi
          </strong>
          <nav>
            {["金库概览", "活动记录"].map((n, k) => (
              <button
                key={n}
                className={history === !!k ? "active" : ""}
                onClick={() => tab(!!k)}
              >
                {n}
              </button>
            ))}
          </nav>
          <span className={"network " + (error ? "bad" : "")}>
            <i />
            {error ? "连接中断" : "Anvil 本地链"}
          </span>
          {!wallet && (
            <button
              className="outline"
              disabled={busy}
              onClick={() => open("reset")}
            >
              <RotateCcw />
              重新部署
            </button>
          )}
          <button
            className="wallet"
            title={wallet?.account || "MetaMask"}
            disabled={busy}
            onClick={() => (wallet ? change(null) : link())}
          >
            <Wallet />
            {wallet ? "断开钱包" : busy ? "处理中…" : "连接钱包"}
          </button>
        </div>
      </header>
      <main className="wrap">
        {disconnected && <p className="bad">{disconnected}</p>}
        {error && <p className="bad">{error} 数据可能已过期。</p>}
        <div className="heading">
          <h1>{history ? "活动记录" : "金库概览"}</h1>
          <button
            className="copy"
            title={s.address}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(s.address);
                tell({ text: "合约地址已复制" });
              } catch {
                tell({ text: s.address });
              }
            }}
          >
            合约 {short(s.address)} <Copy />
          </button>
        </div>
        <div className="mode">
          {wallet ? (
            <>
              <b>MetaMask · {short(wallet.account)}</b>
              <span>
                钱包余额{" "}
                <strong data-testid="wallet">{fmt(s.walletBalance)}</strong>{" "}
                测试 USDC
              </span>
              <button
                title={s.token}
                onClick={() =>
                  navigator.clipboard
                    .writeText(s.token)
                    .then(() => tell({ text: "代币地址已复制" }))
                    .catch(() => tell({ text: s.token }))
                }
              >
                代币 {short(s.token)} <Copy />
              </button>
            </>
          ) : (
            <>
              <b>演示金库 · 测试 USDC</b>
              <span>连接 MetaMask 进入个人金库，存取需钱包签名。</span>
            </>
          )}
        </div>
        {!history && (
          <>
            <section className="hero">
              <Art />
              <div className="balance">
                <div>
                  <Wallet />
                  金库总余额
                </div>
                <strong data-testid="balance">{fmt(s.balance)}</strong> USDC
              </div>
              <div className="funds">
                <button
                  disabled={busy}
                  onClick={() => (wallet ? open("deposit") : link("deposit"))}
                >
                  <Plus />
                  存入
                </button>
                <button
                  disabled={busy}
                  onClick={() => (wallet ? open("withdraw") : link("withdraw"))}
                >
                  <ArrowUpRight />
                  提取
                </button>
              </div>
              <div className="metrics">
                {[
                  ["已分配", s.reserved],
                  ["未分配", s.available],
                  ["累计支付", s.paid],
                ].map(([n, v]) => (
                  <div key={n}>
                    {n}
                    <b>
                      {fmt(v)} <small>USDC</small>
                    </b>
                  </div>
                ))}
              </div>
            </section>
            <div className="layout">
              <section>
                <h2>
                  助手管理 <small>02</small>
                </h2>
                <div className="cards">
                  {s.agents.map((x, k) => (
                    <article key={k}>
                      <div className="agent">
                        <span className={"avatar a" + k}>
                          {k ? <Telescope /> : <CodeXml />}
                        </span>
                        <div>
                          <h3>{names[k]}</h3>
                          <code title={x.who}>{short(x.who)}</code>
                        </div>
                        <span className={x.enabled ? "pill" : "pill off"}>
                          <i />
                          {x.enabled ? "运行中" : "已暂停"}
                        </span>
                      </div>
                      <div className="budget">
                        剩余任务预算
                        <strong data-testid={"budget" + k}>
                          {fmt(x.budget)} <small>USDC</small>
                        </strong>
                      </div>
                      <div className="line">
                        今日已用 · 余 {fmt(x.left)}
                        <b>
                          {fmt(x.spent)} / {fmt(x.daily)} USDC
                        </b>
                      </div>
                      <progress
                        className={"p" + k}
                        max="100"
                        value={Number((x.spent * 100n) / x.daily)}
                      />
                      <div className="line">
                        单笔上限 <b>{fmt(x.cap)} USDC</b>
                      </div>
                      <button
                        className="line permission"
                        disabled={busy}
                        onClick={() => open("set_allowed", k)}
                      >
                        授权收款方{" "}
                        <b>
                          {services
                            .filter((_, idx) => x.allowed[idx])
                            .join("、") || "暂无"}{" "}
                          <ChevronRight />
                        </b>
                      </button>
                      <div className="buttons">
                        <button
                          disabled={busy}
                          onClick={() => open("allocate", k)}
                        >
                          <Plus />
                          追加
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => open("reclaim", k)}
                        >
                          <Minus />
                          回收
                        </button>
                        <button
                          disabled={busy}
                          onClick={() =>
                            run("set_enabled", k, [x.who, !x.enabled])
                          }
                        >
                          {x.enabled ? <Pause /> : <Play />}
                          {x.enabled ? "暂停" : "恢复"}
                        </button>
                        <button
                          disabled={busy}
                          aria-label={names[k] + "额度设置"}
                          onClick={() => open("configure", k)}
                        >
                          <Settings2 />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
              <section>
                <h2>
                  支付请求 <span className="tag">模拟 Agent</span>
                </h2>
                <form className="pay" onSubmit={send}>
                  <fieldset disabled={busy}>
                    <div className="switch">
                      {names.map((n, k) => (
                        <button
                          key={k}
                          type="button"
                          className={k === i ? "selected" : ""}
                          onClick={() => {
                            pick(k);
                            target(k);
                            tell(null);
                          }}
                        >
                          {k ? <Telescope /> : <CodeXml />}
                          {n}
                        </button>
                      ))}
                    </div>
                    <label>
                      收款方
                      <select
                        value={to}
                        onChange={(e) => {
                          target(+e.target.value);
                          tell(null);
                        }}
                      >
                        {services.map((n, k) => (
                          <option key={k} value={k}>
                            {n} · {short(s.ids[k + 3])}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      支付金额
                      <div className="input">
                        <input
                          required
                          inputMode="decimal"
                          aria-label="支付金额"
                          value={amt}
                          onChange={(e) => {
                            amount(e.target.value);
                            tell(null);
                          }}
                        />
                        <span>USDC</span>
                      </div>
                    </label>
                    <div className="line limit">
                      当前最多可付 {fmt(max)} USDC{" "}
                      <div>
                        {[1, 10, 21].map((n) => (
                          <button
                            type="button"
                            key={n}
                            onClick={() => {
                              amount(String(n));
                              tell(null);
                            }}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button className="primary">
                      <Send />
                      {busy ? "正在确认…" : "提交支付"}
                    </button>
                  </fieldset>
                </form>
              </section>
            </div>
          </>
        )}
        {note && !modal && (
          <div className="toast" onClick={() => tell(null)}>
            {notice}
            <X />
          </div>
        )}
        <h2>
          <Activity />
          最近活动
          {!history && (
            <button className="more" onClick={() => tab(true)}>
              查看全部 <ArrowRight />
            </button>
          )}
        </h2>
        <section className="logs">
          {rows.slice(0, history ? undefined : 5).map((r, k) => (
            <div className="log" key={k}>
              <span className={r.bad ? "bad" : "good"}>
                {r.bad ? <X /> : <Check />}
                {r.bad ? "未完成" : "已确认"}
              </span>
              <b>{r.title}</b>
              <small title={r.hash}>
                {r.detail} {r.hash && short(r.hash)}
              </small>
              <strong>{r.amount ? fmt(r.amount) + " USDC" : "—"}</strong>
            </div>
          ))}
        </section>
        <footer>
          <ShieldCheck /> 本地模拟环境 · 仅使用测试资金{" "}
          <span>区块 #{String(s.blockNumber)}</span>
        </footer>
      </main>
      {modal && (
        <Modal close={close}>
          <form onSubmit={submit}>
            <fieldset disabled={busy}>
              <h2>{labels[fn]}</h2>
              <p>
                负责人 {short(s.ids[0])} ·{" "}
                {["deposit", "withdraw", "reset"].includes(fn)
                  ? "金库"
                  : names[j]}
              </p>
              {wallet && (
                <p>
                  {fn === "deposit"
                    ? "钱包可用 " +
                      fmt(s.walletBalance) +
                      " USDC。授权不足时先确认本次金额授权，再签署存款交易。"
                    : fn === "withdraw"
                      ? "可提取 " + fmt(s.available) + " USDC 至当前钱包。"
                      : "此操作由 MetaMask 签名。"}
                </p>
              )}
              {fn === "reset" ? (
                <p>
                  将切换到新的金库，重新初始化 100 USDC
                  和两名助手。旧合约仍保留在当前本地链上。
                </p>
              ) : fn === "configure" ? (
                <>
                  <label>
                    单笔上限（USDC）
                    <input
                      name="cap"
                      required
                      defaultValue={fmt(current.cap)}
                    />
                  </label>
                  <label>
                    每日限额（USDC）
                    <input
                      name="daily"
                      required
                      defaultValue={fmt(current.daily)}
                    />
                  </label>
                </>
              ) : fn === "set_allowed" ? (
                <>
                  <label>
                    收款方
                    <select name="vendor">
                      {services.map((n, k) => (
                        <option key={k} value={k}>
                          {n} · {current.allowed[k] ? "已授权" : "未授权"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    操作
                    <select name="decision">
                      <option value="yes">允许支付</option>
                      <option value="no">取消授权</option>
                    </select>
                  </label>
                </>
              ) : (
                <label>
                  金额（USDC）
                  <input
                    required
                    autoFocus
                    name="number"
                    inputMode="decimal"
                    defaultValue={fn === "reclaim" ? fmt(current.budget) : ""}
                  />
                </label>
              )}
              {notice}
              <button className="primary">
                {busy ? step || "正在确认…" : "确认" + labels[fn]}
              </button>
            </fieldset>
          </form>
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
