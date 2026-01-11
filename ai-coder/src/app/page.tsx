"use client";

import clsx from "clsx";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import type { Components } from "react-markdown";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Role = "user" | "assistant" | "system";

type ChatMessage = {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
};

type AgentResponse = {
  message: {
    role: Role;
    content: string;
  };
};

const DEFAULT_SYSTEM_PROMPT = [
  "You are ArcForge, an elite autonomous software engineer.",
  "You write production-ready code, reason through problems step-by-step,",
  "and explain decisions clearly when asked.",
  "Prefer practical solutions that ship fast.",
  "Always return well-structured answers with code fenced in language-tagged blocks.",
].join(" ");

const DEFAULT_WELCOME: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Hey! I'm ArcForge, your personal AI coding teammate. Paste a spec, ask for help, or describe what you want and I'll build it with detailed explanations and code-ready output.",
  createdAt: Date.now(),
};

const USE_CASE_PRESETS: { id: string; title: string; prompt: string }[] = [
  {
    id: "feature",
    title: "Ship a Feature",
    prompt:
      "I need you to implement a new feature. Describe architecture, provide file diff summaries, and share ready-to-run code with next steps.",
  },
  {
    id: "debug",
    title: "Debug an Issue",
    prompt:
      "Help me debug this issue. Ask for the minimum context you need, form hypotheses, and give tactical fixes in code.",
  },
  {
    id: "review",
    title: "Review My Code",
    prompt:
      "Review this code. Find correctness bugs, performance issues, missed edge cases, and suggest improvements with examples.",
  },
  {
    id: "docs",
    title: "Explain This",
    prompt:
      "Break down how this code works, why it was structured this way, and highlight trade-offs or alternatives.",
  },
];

const markdownComponents: Components = {
  pre({ children }) {
    return (
      <div className="not-prose mb-3 overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60">
        <pre className="overflow-x-auto p-4 text-sm leading-relaxed">
          {children}
        </pre>
      </div>
    );
  },
  code({ className, children, ...props }) {
    const isBlock =
      typeof className === "string" && className.includes("language-");
    if (isBlock) {
      return (
        <code className={clsx("text-[0.9rem]", className)} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className={clsx(
          "rounded-md bg-slate-800 px-1.5 py-0.5 text-[0.85rem]",
          className,
        )}
        {...props}
      >
        {children}
      </code>
    );
  },
};

function createMessage(role: Role, content: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: Date.now(),
  };
}

function useLocalState(key: string, initialValue: string) {
  const [value, setValue] = useState(() => {
    if (typeof window === "undefined") {
      return initialValue;
    }
    const stored = window.localStorage.getItem(key);
    return stored ?? initialValue;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, value);
  }, [key, value]);

  return [value, setValue] as const;
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([DEFAULT_WELCOME]);
  const [input, setInput] = useState("");
  const [apiKey, setApiKey] = useLocalState("arcforge:openai-key", "");
  const [systemPrompt, setSystemPrompt] = useLocalState(
    "arcforge:system-prompt",
    DEFAULT_SYSTEM_PROMPT,
  );
  const [temperatureRaw, setTemperatureRaw] = useLocalState(
    "arcforge:temperature",
    "0.4",
  );
  const [model, setModel] = useLocalState("arcforge:model", "gpt-4o-mini");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messageEndRef = useRef<HTMLDivElement | null>(null);

  const temperature = useMemo(() => {
    const parsed = Number(temperatureRaw);
    if (Number.isNaN(parsed)) return 0.4;
    return Math.min(1.2, Math.max(0, parsed));
  }, [temperatureRaw]);

  useEffect(() => {
    if (!messageEndRef.current) return;
    messageEndRef.current.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isLoading]);

  const handleSend = useCallback(async () => {
    if (!input.trim() || isLoading) return;
    if (!apiKey.trim()) {
      setError("Add your OpenAI API key to connect with ArcForge.");
      return;
    }

    const userMessage = createMessage("user", input.trim());
    const nextMessages = [...messages, userMessage];

    setMessages(nextMessages);
    setInput("");
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          model,
          temperature,
          systemPrompt,
          messages: nextMessages.map(({ role, content }) => ({
            role,
            content,
          })),
        }),
      });

      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        throw new Error(
          problem?.error ?? `Request failed with status ${response.status}`,
        );
      }

      const data = (await response.json()) as AgentResponse;

      setMessages((prev) => [
        ...prev,
        createMessage(
          data.message.role,
          data.message.content ?? "I couldn't find anything to say there.",
        ),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setMessages((prev) => [
        ...prev,
        createMessage(
          "assistant",
          "I hit an error while thinking. Double-check your API key or try again in a moment.",
        ),
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [apiKey, input, isLoading, messages, model, systemPrompt, temperature]);

  const handlePreset = useCallback(
    (presetPrompt: string) => {
      setInput((current) =>
        current ? `${current}\n\n${presetPrompt}` : presetPrompt,
      );
    },
    [setInput],
  );

  const clearConversation = useCallback(() => {
    setMessages([DEFAULT_WELCOME]);
    setError(null);
    setInput("");
  }, []);

  const canSend = input.trim().length > 0 && !!apiKey.trim();

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-white/10 bg-slate-950/40 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              ArcForge — Personal AI Coder
            </h1>
            <p className="text-sm text-slate-400">
              Drop in a feature request, bug, or idea. ArcForge drafts runnable
              code, explains trade-offs, and outlines next steps instantly.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              className="rounded-full border border-white/20 px-4 py-2 text-sm font-medium text-slate-100 transition hover:border-white/40 hover:bg-white/10"
              onClick={clearConversation}
            >
              New session
            </button>
            {isLoading && (
              <span className="text-xs text-emerald-400">Thinking…</span>
            )}
          </div>
        </div>
      </header>

      <main className="grid flex-1 gap-6 px-4 py-6 sm:px-6 md:grid-cols-[minmax(0,2fr),minmax(320px,1fr)]">
        <section className="flex min-h-[60vh] flex-col rounded-3xl border border-white/10 bg-slate-950/70 shadow-lg shadow-slate-950/40">
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-8">
            {messages.map((message) => (
              <article
                key={message.id}
                className={clsx(
                  "rounded-2xl border border-white/5 px-5 py-4 text-sm shadow-sm shadow-black/30",
                  message.role === "user"
                    ? "ml-auto max-w-[80%] bg-emerald-500/10 text-emerald-100"
                    : "mr-auto max-w-[85%] bg-slate-900 text-slate-100",
                )}
              >
                <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wide text-white/60">
                  <span>
                    {message.role === "user" ? "You" : "ArcForge"}
                  </span>
                  <span className="h-px flex-1 bg-white/10" />
                </div>
                <div className="prose prose-invert max-w-none text-[0.95rem]">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    rehypePlugins={[rehypeHighlight]}
                    components={markdownComponents}
                  >
                    {message.content}
                  </ReactMarkdown>
                </div>
              </article>
            ))}
            <div ref={messageEndRef} />
          </div>
          <div className="border-t border-white/10 bg-slate-950/80 p-6">
            {error && (
              <p className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </p>
            )}
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-400">
              Your prompt
            </label>
            <textarea
              className="h-32 w-full resize-y rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-slate-100 shadow-inner shadow-black/40 outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20"
              placeholder="Describe what you need. Include goals, constraints, stack, and acceptance criteria."
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs text-slate-500">
                ArcForge responds with production-grade code, explanations, and next
                steps.
              </span>
              <button
                className={clsx(
                  "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
                  canSend
                    ? "bg-emerald-500 text-emerald-950 hover:bg-emerald-400 focus-visible:outline-emerald-400"
                    : "bg-slate-800 text-slate-500",
                )}
                disabled={!canSend || isLoading}
                onClick={handleSend}
              >
                {isLoading ? "Crafting…" : "Ask ArcForge"}
              </button>
            </div>
          </div>
        </section>

        <aside className="flex flex-col gap-6 rounded-3xl border border-white/10 bg-slate-950/60 p-6 shadow-xl shadow-black/30">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
              Connection
            </h2>
            <div className="mt-3 space-y-4">
              <div>
                <label className="mb-1 block text-xs text-slate-500">
                  OpenAI API key (never stored on servers)
                </label>
                <input
                  className="w-full rounded-2xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 shadow-inner shadow-black/40 outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20"
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder="sk-..."
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">
                    Model
                  </label>
                  <select
                    className="w-full rounded-2xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20"
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                  >
                    <option value="gpt-4o-mini">gpt-4o-mini (fast)</option>
                    <option value="gpt-4o">gpt-4o (high quality)</option>
                    <option value="o3-mini">o3-mini (reasoning)</option>
                    <option value="gpt-4.1-mini">gpt-4.1-mini</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">
                    Creativity (temperature)
                  </label>
                  <input
                    className="w-full rounded-2xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20"
                    value={temperatureRaw}
                    onChange={(event) => setTemperatureRaw(event.target.value)}
                    type="number"
                    step="0.1"
                    min="0"
                    max="1.2"
                  />
                </div>
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
              System behaviour
            </h2>
            <textarea
              className="mt-3 h-40 w-full resize-y rounded-2xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-slate-100 shadow-inner shadow-black/40 outline-none transition focus:border-emerald-400/60 focus:ring-2 focus:ring-emerald-400/20"
              value={systemPrompt}
              onChange={(event) => setSystemPrompt(event.target.value)}
            />
            <p className="mt-2 text-xs text-slate-500">
              Tune ArcForge&apos;s style. Describe architecture, depth, tone, or
              guardrails you want enforced.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
              Jump start a workflow
            </h2>
            <div className="mt-3 grid gap-3">
              {USE_CASE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  className="rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-3 text-left text-sm text-slate-200 transition hover:border-emerald-400/40 hover:bg-emerald-500/10"
                  onClick={() => handlePreset(preset.prompt)}
                >
                  <span className="block text-sm font-semibold text-slate-100">
                    {preset.title}
                  </span>
                  <span className="mt-1 block text-xs text-slate-400">
                    {preset.prompt}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 text-xs text-slate-400">
            <p className="font-semibold text-slate-200">Pro tips</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Drop code or stack traces directly — ArcForge keeps context.</li>
              <li>
                Ask for deliverables like PR summaries, file diffs, or tests to keep
                output actionable.
              </li>
              <li>
                Combine presets with your prompt to go faster on repetitive workflows.
              </li>
            </ul>
          </div>
        </aside>
      </main>
    </div>
  );
}
