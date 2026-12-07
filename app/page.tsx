const features = [
  {
    title: "Autonomous",
    body: "Give it a goal and it plans, acts, and checks its own work without hand-holding.",
  },
  {
    title: "Tool-native",
    body: "Calls APIs, runs code, and reads files — whatever the task needs.",
  },
  {
    title: "Transparent",
    body: "Every step is logged so you can see exactly what it did and why.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-6">
        <span className="font-mono text-lg font-semibold tracking-tight">
          agent<span className="text-emerald-500">/</span>zero
        </span>
        <nav className="flex gap-6 text-sm text-zinc-600 dark:text-zinc-400">
          <a href="#features" className="hover:text-foreground">
            Features
          </a>
          <a
            href="https://github.com/vinaymannem/agent-zero"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground"
          >
            GitHub
          </a>
        </nav>
      </header>

      <main className="flex flex-1 flex-col">
        <section className="mx-auto flex w-full max-w-5xl flex-col items-start gap-8 px-6 py-24 sm:py-32">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            Early preview
          </span>
          <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
            An AI agent that starts from zero and gets things done.
          </h1>
          <p className="max-w-xl text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            Agent Zero turns plain-language goals into finished work — planning,
            using tools, and reporting back along the way.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <a
              href="#features"
              className="flex h-12 items-center justify-center rounded-full bg-foreground px-6 font-medium text-background transition-opacity hover:opacity-85"
            >
              Get started
            </a>
            <a
              href="https://github.com/vinaymannem/agent-zero"
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-12 items-center justify-center rounded-full border border-black/10 px-6 font-medium transition-colors hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/5"
            >
              View on GitHub
            </a>
          </div>
        </section>

        <section
          id="features"
          className="border-t border-black/5 bg-white dark:border-white/10 dark:bg-zinc-950"
        >
          <div className="mx-auto grid w-full max-w-5xl gap-6 px-6 py-20 sm:grid-cols-3">
            {features.map((f) => (
              <div
                key={f.title}
                className="rounded-2xl border border-black/5 p-6 dark:border-white/10"
              >
                <h2 className="mb-2 text-lg font-semibold">{f.title}</h2>
                <p className="text-sm leading-6 text-zinc-600 dark:text-zinc-400">
                  {f.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-6 py-8 text-sm text-zinc-500">
        © 2026 Agent Zero
      </footer>
    </div>
  );
}
