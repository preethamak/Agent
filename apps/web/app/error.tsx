"use client";
export default function Failure({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl px-6 py-24">
      <h1 className="text-xl font-semibold">Workspace unavailable</h1>
      <p className="my-3">
        We couldn’t load the agent registry. Check the database connection and
        try again.
      </p>
      <button
        className="rounded-md bg-black px-4 py-2 text-white"
        onClick={reset}
      >
        Try again
      </button>
    </main>
  );
}
