import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "NFL · agent/zero",
};

export default function NflPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">NFL</h1>
    </main>
  );
}
