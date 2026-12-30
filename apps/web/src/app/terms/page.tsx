import type { Metadata } from "next";
import Link from "next/link";
import { Blank, LegalPage, List, Section } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Terms of use (draft) | Holistic Health",
  description: "What to expect from Holistic Health, and what it asks of you.",
  robots: { index: false },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" written="December 30, 2026">
      <Section title="The agreement">
        <p>
          These terms are between you and <Blank>company or owner name</Blank>, who makes Holistic Health. By using the app you
          agree to them. The{" "}
          <Link href="/privacy" className="underline">
            privacy policy
          </Link>{" "}
          says what happens to your data.
        </p>
      </Section>

      <Section title="Who can use it">
        <p>You must be 18 or over.</p>
      </Section>

      <Section title="Not medical advice">
        <List>
          <li>Holistic Health helps you log food and workouts and gives general information. It does not diagnose or treat anything.</li>
          <li>
            Talk to a doctor before you change how you eat or train, above all if you are pregnant, have a health condition,
            take medicine, or have or had an eating disorder.
          </li>
          <li>Stop exercising and get help if you feel pain, faint or short of breath.</li>
          <li>In an emergency, call your local emergency number. The app and its coach cannot call for help.</li>
        </List>
      </Section>

      <Section title="The numbers and the AI can be wrong">
        <List>
          <li>Calories, nutrients and daily targets are estimates.</li>
          <li>The AI can misread a photo or a label, and the coach can make mistakes. Check what matters to you.</li>
          <li>Do not rely on the app for allergies. Read the label on the package.</li>
          <li>Food data comes from the USDA and from Open Food Facts, whose entries are written by volunteers.</li>
        </List>
      </Section>

      <Section title="Your account and your entries">
        <List>
          <li>Keep your password to yourself. Tell us if you think someone else uses your account.</li>
          <li>What you log and write stays yours. We use it only to run the app for you, as the privacy policy says.</li>
          <li>Send only photos you have the right to use, and no photos of other people without their permission.</li>
          <li>Do not use the app to break the law, to get at other people&apos;s data, or to overload or copy the service.</li>
        </List>
      </Section>

      <Section title="Stopping">
        <p>
          You can stop at any time. To have your account deleted, write to <Blank>contact email</Blank>. It cannot be undone. We may close an
          account that breaks these terms. <Blank>lawyer: notice before closing an account</Blank>
        </p>
      </Section>

      <Section title="Changes to the app and to these terms">
        <p>
          The app may change, have faults, or be unavailable at times. We may change these terms.{" "}
          <Blank>how people are told, and how long before</Blank>
        </p>
      </Section>

      <Section title="Legal">
        <p>
          <Blank>lawyer: warranty and limits on liability, the law that applies, disputes, and the terms Apple asks for in App Store apps</Blank>
        </p>
        <p>
          <Blank>if the app will cost money: price, renewal and refunds</Blank>
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Write to <Blank>contact email</Blank>.
        </p>
      </Section>
    </LegalPage>
  );
}
