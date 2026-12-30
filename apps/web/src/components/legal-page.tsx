import type { ReactNode } from "react";

/** A fact only the owner or a lawyer can give. It stands out, so none is published by accident. */
export function Blank({ children }: { children: ReactNode }) {
  return <mark className="rounded bg-amber-200 px-1 text-black">[{children}]</mark>;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-2 pl-6">{children}</ul>;
}

/** The frame of the privacy policy and the terms. Remove the draft notice only after the owner's and a lawyer's review. */
export function LegalPage({ title, written, children }: { title: string; written: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 py-12 leading-7">
      <p role="note" className="rounded-lg border-2 border-amber-500 p-4">
        <strong>Draft, not in force.</strong> The owner of this app and a lawyer must review this page before launch. The
        marked parts are still to be filled in.
      </p>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p>Holistic Health. Draft written {written}.</p>
      </header>
      {children}
    </main>
  );
}
