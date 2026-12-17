import { IdentityEditor } from "./identity.tsx";
import { createRoot } from "react-dom/client";
import { useState, useEffect, type FormEvent } from "react";
import { remoteAsk } from "@tasuke/gateway/remote.ts";
import "./app.css";
type Row = Record<string, string>;
type State = Record<string, Row[]>;
const tabs = [
  "Chat",
  "Tasks",
  "Approvals",
  "Memory",
  "Skills",
  "Schedules",
  "Sandboxes",
  "Activity",
  "Settings",
];
const paths = [
  "M4 4h16v12H9l-5 4z",
  "M3 6l2 2 4-5M11 6h10M3 16l2 2 4-5M11 16h10",
  "M12 2l8 4v6q0 6-8 10-8-4-8-10V6zM8 12l3 3 5-6",
  "M5 4h14v17l-7-5-7 5z",
  "M3 4q5-2 9 2 4-4 9-2v15q-5-2-9 2-4-4-9-2zM12 6v15",
  "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4",
  "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10",
  "M2 12h5l3-8 4 16 3-8h5",
  "M4 7h7m4 0h5M4 17h3m4 0h9M15 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
];
function Brand() {
  return (
    <div className="brand">
      <b>助</b>Tasuke
    </div>
  );
}
function Scene() {
  return (
    <svg className="scene" viewBox="0 0 440 135" aria-hidden="true">
      <circle cx="260" cy="60" r="47" fill="#e46a4d" />
      <path
        fill="#c4cdd2"
        d="M0 119L88 80l47 10 84-71 16 5 15 0 48 46 59-12 83 61z"
      />
      <path
        fill="#fffdf6"
        d="M174 57l45-38 16 5h15l31 30-34-15 2 12-22-13-13 19-2-15z"
      />
      <path fill="#657d87" d="M0 130L94 96l61 15 122-44 39 12 55-17 69 65z" />
      <path fill="#263d4d" d="M0 134l94-26 97 15 117-32 81 14 51 29z" />
      <path stroke="#faf9f5" strokeWidth="4" d="M0 129h440" />
    </svg>
  );
}
const date = (n: string) => new Date(Number(n)).toLocaleString();
function App() {
  const [filter, setFilter] = useState(""),
    [category, setCategory] = useState(""),
    [preview, show] = useState<Record<string, string>>({});
  async function inspect(s: Row) {
    const key = s.name + "@" + s.version;
    if (preview[key]) {
      show((old) => ({ ...old, [key]: "" }));
      return;
    }
    try {
      const file = await api(
        "skills/" + encodeURIComponent(s.name) + "/" + s.version,
      );
      show((old) => ({ ...old, [key]: file.body }));
    } catch (e) {
      error(String(e));
    }
  }
  const [token, auth] = useState(""),
    [data, set] = useState<State>(),
    [tab, go] = useState("Chat"),
    [err, error] = useState(""),
    [live, stream] = useState(""),
    [busy, wait] = useState(false),
    [q, search] = useState("");
  async function api(path: string, body?: object) {
    const res = await fetch("/v1/" + path, {
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 409)
      throw Error(
        "File changed on disk. Copy your edits, then reload before saving.",
      );
    if (!res.ok)
      throw Error(
        res.status === 401
          ? "Check your daemon token."
          : "Request failed. Check the input and retry.",
      );
    return res.json();
  }
  useEffect(() => {
    if (!token) return;
    let active = true;
    const load = async () => {
      try {
        const d = await api("state?q=" + encodeURIComponent(q));
        if (active) set(d);
      } catch (e) {
        if (active) {
          error(String(e));
          if (!data) auth("");
        }
      }
    };
    void load();
    const timer = setInterval(load, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [token, q]);
  async function act(type: string, fields: object = {}) {
    error("");
    try {
      await api("control", { ...fields, type });
      set(await api("state?q=" + encodeURIComponent(q)));
      return true;
    } catch (e) {
      error(String(e));
      return false;
    }
  }
  async function ask(text: string, id = crypto.randomUUID() as string) {
    wait(true);
    stream("Waiting for Tasuke…");
    error("");
    try {
      let output = "";
      await remoteAsk(location.origin, token, text, id, (part) => {
        output += part;
        stream(output);
      });
      set(await api("state"));
    } catch (e) {
      error(
        e instanceof Error && e.message.startsWith("Jev routing unavailable")
          ? e.message
          : "Response interrupted. Reconnect to the pending message to retry.",
      );
    } finally {
      wait(false);
      stream("");
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    if (!data) {
      error("");
      auth(fields.token);
      return;
    }
    if (tab === "Chat") {
      form.reset();
      await ask(fields.prompt);
      return;
    }
    const action = (
      {
        Skills: "draft",
        Memory: "remember",
        Tasks: "job",
        Schedules: "schedule",
      } as Record<string, string>
    )[tab];
    if (await act(action, fields)) form.reset();
  }
  if (!data)
    return (
      <main className="login">
        <form onSubmit={submit}>
          <Brand />
          <Scene />
          <h1>Connect to Tasuke</h1>
          <p>Enter your daemon token. It stays in this tab until you reload.</p>
          <input
            name="token"
            aria-label="Daemon token"
            placeholder="Daemon token"
            type="password"
            required
          />
          <button>Connect</button>
          <aside>{err}</aside>
        </form>
      </main>
    );
  const rows = data[tab.toLowerCase()] ?? [];
  return (
    <div className="layout">
      <nav>
        <Brand />
        {tabs.map((name, i) => (
          <button
            key={name}
            className={name === tab ? "selected" : ""}
            onClick={() => {
              go(name);
              error("");
              search("");
            }}
          >
            <svg viewBox="0 0 24 24">
              <path d={paths[i]} />
            </svg>
            {name}
            {i === 2 && data.approvals.length > 0 && (
              <em>{data.approvals.length}</em>
            )}
          </button>
        ))}
        <small>● &nbsp; Private workspace</small>
      </nav>
      <main>
        <header>
          <h1>{tab}</h1>
          <button className="link" onClick={() => location.reload()}>
            Disconnect
          </button>
        </header>
        <section>
          {err && <aside>{err}</aside>}
          {data.approvals.length > 0 && tab !== "Approvals" && (
            <button className="notice" onClick={() => go("Approvals")}>
              Review pending approvals ({data.approvals.length}) →
            </button>
          )}
          {tab === "Chat" && (
            <>
              {!data.messages.length && !busy && (
                <div className="intro">
                  <Scene />
                  <h2>What can I help with?</h2>
                  <p>Ask a question, save a preference or delegate a task.</p>
                </div>
              )}
              {data.messages.map((m) => (
                <div key={m.id}>
                  <p className="user">{m.prompt}</p>
                  {m.answer ? (
                    <p className="response">{m.answer}</p>
                  ) : (
                    !busy && (
                      <button
                        className="link"
                        onClick={() => ask(m.prompt, m.request)}
                      >
                        Reconnect
                      </button>
                    )
                  )}
                </div>
              ))}
              {busy && <p className="response">{live}</p>}
              <form className="compose" onSubmit={submit}>
                <textarea
                  name="prompt"
                  placeholder="Message Tasuke…"
                  required
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      if (!busy) e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                {busy ? (
                  <button type="button" onClick={() => act("abort")}>
                    Stop
                  </button>
                ) : (
                  <button>Send ↑</button>
                )}
              </form>
            </>
          )}
          {["Memory", "Skills", "Tasks", "Schedules"].includes(tab) && (
            <form onSubmit={submit}>
              {tab === "Skills" && (
                <>
                  <input
                    name="name"
                    placeholder="Skill name, e.g. monthly-report"
                    maxLength={64}
                    required
                    pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  />
                  <input
                    name="description"
                    placeholder="When should Tasuke use this skill?"
                    maxLength={1024}
                  />
                  <small>
                    Paste a complete SKILL.md or write the procedure below. A
                    supplied YAML header takes precedence.
                  </small>
                </>
              )}
              <textarea
                name={
                  tab === "Skills"
                    ? "body"
                    : tab === "Memory"
                      ? "content"
                      : "prompt"
                }
                placeholder={
                  tab === "Skills"
                    ? "Markdown procedure"
                    : tab === "Memory"
                      ? "A fact or preference to remember"
                      : "Describe the task"
                }
                required
              />
              <div className="line">
                {(tab === "Tasks" || tab === "Schedules") && (
                  <select name="profile">
                    {Object.keys(data.profiles).map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                )}
                {tab === "Schedules" && (
                  <>
                    <input
                      name="pattern"
                      aria-label="Cron"
                      defaultValue="0 8 * * *"
                      required
                    />
                    <input
                      name="zone"
                      aria-label="Time zone"
                      defaultValue="Asia/Tokyo"
                      required
                    />
                  </>
                )}
                <button>
                  {
                    {
                      Memory: "Remember",
                      Skills: "Save draft",
                      Tasks: "Run task",
                      Schedules: "Schedule",
                    }[tab]
                  }
                </button>
              </div>
            </form>
          )}
          {tab === "Memory" && (
            <>
              <input
                placeholder="Search memory"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              {data.memories.map((m) => (
                <article key={m.id}>
                  <small>
                    {m.source} · {date(m.created)}
                  </small>
                  <p>{m.content}</p>
                  <button
                    className="link"
                    onClick={() => {
                      const content = window.prompt("Edit memory", m.content);
                      if (content?.trim())
                        void act("edit", { id: String(m.id), content });
                    }}
                  >
                    Edit
                  </button>
                  <button
                    className="link"
                    onClick={() => act("forget", { id: String(m.id) })}
                  >
                    Forget
                  </button>
                </article>
              ))}
            </>
          )}
          {tab === "Approvals" &&
            [...data.approvals, ...data.decisions].map((r) => (
              <article key={r.id}>
                <small>
                  {r.status} · {r.actor || date(r.expires)}
                </small>
                <h3>{r.tool}</h3>
                <pre>{r.args}</pre>
                {r.status === "pending" && (
                  <>
                    <button onClick={() => act("approve", { id: r.id })}>
                      Approve once
                    </button>
                    <button
                      className="link"
                      onClick={() => act("deny", { id: r.id })}
                    >
                      Deny
                    </button>
                  </>
                )}
              </article>
            ))}
          {tab === "Tasks" &&
            data.jobs.map((j) => (
              <article key={j.id}>
                <small>
                  {j.profile} · {j.state} · {date(j.created)}
                </small>
                <h3>{j.prompt}</h3>
                <p>{j.result}</p>
                {["running", "queued"].includes(j.state) && (
                  <button onClick={() => act("cancel", { id: j.id })}>
                    Cancel
                  </button>
                )}
              </article>
            ))}
          {tab === "Schedules" &&
            rows.map((j) => (
              <article key={j.id}>
                <small>
                  {j.profile} · {j.zone} · {j.pattern}
                </small>
                <h3>{j.prompt}</h3>
                <p>Next run · {date(j.due)}</p>
                <button
                  className="link"
                  onClick={() => act("unschedule", { id: j.id })}
                >
                  Remove schedule
                </button>
              </article>
            ))}
          {tab === "Skills" && (
            <>
              <div className="line">
                <input
                  type="search"
                  aria-label="Search skills"
                  placeholder="Search skills"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                <select
                  aria-label="Skill category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">All categories</option>
                  {[...new Set(rows.map((s) => s.category))].sort().map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <small>
                {rows.filter((s) => s.status === "active").length} active ·{" "}
                {rows.filter((s) => s.status === "draft").length} drafts
              </small>
              {rows
                .filter(
                  (s) =>
                    (!category || category === s.category) &&
                    [s.name, s.description, s.category, s.status]
                      .join(" ")
                      .toLowerCase()
                      .includes(filter.toLowerCase()),
                )
                .map((s) => {
                  const key = s.name + "@" + s.version;
                  return (
                    <article key={key}>
                      <small>
                        {s.category} · {s.source} · {s.status} · revision{" "}
                        {s.version}
                      </small>
                      <h3>{s.name}</h3>
                      <p>{s.description}</p>
                      <button className="link" onClick={() => inspect(s)}>
                        {preview[key] ? "Hide instructions" : "View SKILL.md"}
                      </button>
                      {preview[key] && (
                        <>
                          <pre>{preview[key]}</pre>
                          {s.status !== "active" && (
                            <button
                              onClick={() =>
                                act("publish", {
                                  id: s.name,
                                  version: s.version,
                                })
                              }
                            >
                              Activate version
                            </button>
                          )}
                        </>
                      )}
                    </article>
                  );
                })}
            </>
          )}
          {tab === "Sandboxes" &&
            rows.map((s) => (
              <article key={s.name}>
                <small>{date(s.updated)}</small>
                <h3>
                  {s.kit} · {s.state}
                </h3>
                <p>{s.name}</p>
                {["cleanup_needed", "check_creation"].includes(s.state) && (
                  <button onClick={() => act("cleanup", { id: s.name })}>
                    Remove sandbox
                  </button>
                )}
              </article>
            ))}
          {tab === "Activity" && (
            <>
              <h3>Final response usage</h3>
              {data.usage.map((u) => (
                <article key={u.model}>
                  {u.model} · {u.input} input · {u.output} output · $
                  {Number(u.cost).toFixed(4)}
                </article>
              ))}
              <h3>Recent Jev decisions</h3>
              {data.routes.map((r) => (
                <article key={r.id}>
                  <small>
                    {date(r.created)} · {r.latency_ms} ms
                  </small>
                  <p>
                    Skill · {r.skill}　 Specialist · {r.specialist}　 Memory
                    lookup · {Number(r.memory) ? "yes" : "no"}
                  </p>
                </article>
              ))}
              <h3>Recent events</h3>
              {data.events.map((r) => (
                <article key={r.id}>
                  <small>{date(r.at)}</small>
                  <p>
                    {r.action} · {r.subject}
                  </p>
                </article>
              ))}
            </>
          )}
          {tab === "Settings" && (
            <>
              <h3>Identity</h3>
              <IdentityEditor file="SOUL.md" api={api} />
              <IdentityEditor file="USER.md" api={api} />
              <h3>Connections</h3>
              <article>Jev · Required for assistant requests</article>
              <p>
                Edit config.json on the server and restart the daemon.
                Environment variables override the file.
              </p>
              {Object.entries(data.integrations).map(([name, on]) => (
                <article key={name}>
                  {name} · {on ? "Configured" : "Disabled"}
                </article>
              ))}
              {data.mcpServers.length > 0 && (
                <>
                  <h3>MCP servers</h3>
                  {data.mcpServers.map(({ name }) => (
                    <article key={name}>{name}</article>
                  ))}
                </>
              )}
              <h3>Agent profiles</h3>
              {Object.entries(data.profiles).map(([name, body]) => (
                <article key={name}>
                  <strong>{name}</strong>
                  <p>{String(body)}</p>
                </article>
              ))}
            </>
          )}
          {tab === "Approvals" && !data.approvals.length && (
            <p>No pending approvals.</p>
          )}
          {tab === "Sandboxes" && !rows.length && (
            <p>
              No sandbox runs yet. Set sandbox.enabled to true on a host with
              Docker Sandboxes.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
