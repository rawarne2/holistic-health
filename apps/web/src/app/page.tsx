import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Holistic Health",
  description: "An app for logging food and workouts in your own words. In development, not available yet.",
  robots: { index: false },
};

/** One week, used by the plan and by the coach's answer below it, so the two examples agree. */
const WEEK = [
  { day: "Mon", session: "Arms" },
  { day: "Tue", session: null },
  { day: "Wed", session: "Run" },
  { day: "Thu", session: null },
  { day: "Fri", session: "Legs" },
  { day: "Sat", session: null },
  { day: "Sun", session: null },
];

/** What the app does today. Add nothing here that is not built, and no numbers that nobody measured. */
export default function HomePage() {
  return (
    <>
      <header className="bg-accent text-on-accent">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-16 px-6 pt-8 pb-14 sm:gap-24 sm:pb-20">
          <p className="text-lg font-semibold">Holistic Health</p>
          <div className="flex flex-col gap-6">
            <h1 className="max-w-[13ch] text-[clamp(2.75rem,9vw,6.25rem)] leading-[0.98] font-semibold tracking-[-0.035em] text-balance">
              Log food and workouts in your own words.
            </h1>
            <p className="max-w-[46ch] text-lg leading-relaxed sm:text-xl">
              A phone app that keeps your meals, your training and your plan for the week together.
            </p>
            <p className="text-lg font-semibold sm:text-xl">In development, not available yet.</p>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-col gap-20 px-6 py-16 sm:gap-28 sm:py-24">
        <Feature
          title="Food"
          text="Type what you ate, take a photo, scan a barcode or a nutrition label, or search by hand. You check every entry before it is saved. Calories, protein, carbs and fat are estimates."
        >
          <Said>two scrambled eggs and a slice of toast</Said>
          <dl className="w-full divide-y divide-separator rounded-2xl bg-surface px-5">
            <Entry name="Scrambled eggs" amount="2 eggs" />
            <Entry name="Toast" amount="1 slice" />
          </dl>
        </Feature>

        <Feature
          title="Workouts"
          text="Write a workout the way you would in a notebook, or pick exercises from the library and log each set as you go."
        >
          <Said>bench 3x8 at 155</Said>
          <div className="flex w-full flex-col gap-3 rounded-2xl bg-surface p-5">
            <p className="font-semibold">Bench press</p>
            <ul className="grid grid-cols-3 gap-2 text-center">
              {[1, 2, 3].map((set) => (
                <li key={set} className="rounded-lg bg-energy-soft px-2 py-3 text-energy">
                  <span className="block font-semibold">8 reps</span>
                  <span className="block">155 lb</span>
                </li>
              ))}
            </ul>
          </div>
        </Feature>

        <Feature
          title="A plan for the week"
          text="Set what you want to do on each day: a workout, a run, another activity or rest. When a day changes, move the session."
        >
          <ol className="grid w-full grid-cols-7 gap-1 sm:gap-2">
            {WEEK.map(({ day, session }) => (
              <li key={day} className="flex flex-col gap-2 text-center">
                <span className="text-sm text-secondary">{day}</span>
                <span
                  className={`flex h-20 items-center justify-center rounded-lg text-sm font-semibold sm:text-base ${
                    session ? "bg-energy-soft text-energy" : "bg-surface"
                  }`}
                >
                  {session ?? <span className="sr-only">Nothing planned</span>}
                </span>
              </li>
            ))}
          </ol>
        </Feature>

        <Feature
          title="A coach that reads your log"
          text="Ask about your day or your week, and the answer comes from what you logged and planned. The coach is an AI and can be wrong. It works only after you allow AI features."
        >
          <Said>What&apos;s my training this week?</Said>
          <p className="max-w-[34ch] rounded-2xl bg-surface px-5 py-4 leading-relaxed">
            Arms on Monday, a run on Wednesday and legs on Friday.
          </p>
        </Feature>

        <p className="text-secondary">The entries on this page are examples.</p>
      </main>

      <footer className="mt-auto border-t border-separator">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-10 gap-y-4 px-6 py-8">
          <p className="max-w-[60ch] text-secondary">
            For adults 18 and over. Holistic Health gives general information, not medical advice.
          </p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-6">
            <FooterLink href="/privacy">Privacy policy</FooterLink>
            <FooterLink href="/terms">Terms of use</FooterLink>
          </nav>
        </div>
      </footer>
    </>
  );
}

function Feature({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="grid gap-8 md:grid-cols-2 md:gap-16">
      <div className="flex flex-col gap-3">
        <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
        <p className="max-w-[48ch] text-lg leading-relaxed text-secondary">{text}</p>
      </div>
      <div className="flex flex-col items-start gap-3 text-lg">{children}</div>
    </section>
  );
}

/** Words a person types into the app, always in the same blue bubble. */
function Said({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-[30ch] self-end rounded-2xl rounded-br-sm bg-accent px-5 py-3 text-on-accent">{children}</p>
  );
}

function Entry({ name, amount }: { name: string; amount: string }) {
  return (
    <div className="flex justify-between gap-4 py-4">
      <dt className="font-semibold">{name}</dt>
      <dd className="text-secondary">{amount}</dd>
    </div>
  );
}

function FooterLink({ href, children }: { href: "/privacy" | "/terms"; children: ReactNode }) {
  return (
    <Link href={href} className="flex min-h-11 items-center font-semibold text-accent underline underline-offset-4">
      {children}
    </Link>
  );
}
