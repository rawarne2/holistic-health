import type { Metadata } from "next";
import { Blank, LegalPage, List, Section } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Privacy policy (draft) | Holistic Health",
  description: "What Holistic Health keeps, where it goes, and how to delete it.",
  robots: { index: false },
};

// This says what the code does. A change to what is stored or sent, or to where, changes this page too, and the consent
// text in apps/mobile/src/lib/ai-consent.ts.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" written="December 30, 2026">
      <Section title="In short">
        <List>
          <li>We keep what you log so the app can show it back to you.</li>
          <li>Photos and text go to an AI only after you allow AI features. You can turn them off at any time.</li>
          <li>We do not sell your data. Your health data is never used for advertising. The app has no ads and no tracking.</li>
          <li>You can delete your entries in the app, and ask us to delete your account.</li>
        </List>
      </Section>

      <Section title="Who we are">
        <p>
          Holistic Health is made by <Blank>company or owner name</Blank>, <Blank>postal address</Blank>. Write to us at{" "}
          <Blank>contact email</Blank>.
        </p>
      </Section>

      <Section title="What we keep">
        <List>
          <li>Your email address, and your password in a scrambled form that we cannot read.</li>
          <li>Meals, foods and portions you log or add, with their times, and the ones you mark as favorites.</li>
          <li>Workouts, sets and exercises you log or add, and your weekly plan.</li>
          <li>Runs you log: when, how far and how long, and effort, heart rate, climb and notes if you add them.</li>
          <li>Body weights you log, with their days.</li>
          <li>
            If you set daily targets: your sex, birth date, height, weight, activity, goal and pace, and the targets worked
            out from them. Also what you decided about suggested changes to them.
          </li>
          <li>The check-in questions the app asked you, and your answers.</li>
          <li>
            Your chat with the coach. A message that got a fixed safety reply is marked with the reason, such as pain, illness
            or a worry about eating. Clearing the chat deletes this too.
          </li>
          <li>
            If you tell the coach something that sounds like a worry about eating, the time of it, so the app stays quiet
            about food and weight for 24 hours. This time stays when you clear the chat, and goes when your account is
            deleted.
          </li>
          <li>
            When the AI reads a meal or workout: the text you typed, whether there was a photo, what the AI answered, and
            what you saved. We do not keep the photo of the meal or workout.
          </li>
          <li>The photo of a nutrition label, when you save the food. Only your account can open it in the app.</li>
          <li>Your settings, such as units, check-ins, and when you allowed AI features.</li>
          <li>For each AI request: its kind, the model, its size and its cost. Not what you wrote.</li>
          <li>
            The time of each barcode lookup that had to ask Open Food Facts, to limit how many one person can make. Not which
            barcode it was.
          </li>
        </List>
        <p>
          Your phone also keeps your sign-in (encrypted), a meal or workout you have not finished, copies of label photos it
          has shown, and copies of photos you took or chose in the app, until the phone clears them. A file you make with
          Export my data is on your phone while that screen is open, and is removed when you leave it. If you close the app
          there, it is removed the next time the app opens. The app does not ask for your location, contacts, microphone or
          Apple Health.
        </p>
      </Section>

      <Section title="Where it goes">
        <List>
          <li>
            <strong>Supabase</strong> runs our database, sign-in and photo storage. Everything listed above is kept there, in{" "}
            <Blank>country or region of the Supabase project</Blank>. People who run the app can reach it there, to keep it
            working.
          </li>
          <li>
            <strong>Google (Gemini)</strong> reads the photos and text you ask the app to read: meals, workouts and nutrition
            labels, and changes you describe to an item. To pick the right food it also gets the names and numbers of foods
            that may match. We do not send your name, email or the rest of your log with them. We use Google&apos;s free
            service for now. Its terms let Google use what is sent to improve its products, and people may read it for that.
            So please leave names, faces and other personal details out of photos and text.{" "}
            <Blank>before launch: move to Google&apos;s paid service, whose terms differ, or another provider, and update this</Blank>
          </li>
          <li>
            <strong>The coach</strong> runs on a computer that belongs to the owner of this app, not at an AI company. It gets
            your messages and a summary of your food, workouts, runs (with heart rate), targets, plan and check-in answers. It is
            not given your body details, unless you write them. <Blank>before launch: name the company that will run the coach, and ask everyone again</Blank>
          </li>
          <li>
            <strong>Open Food Facts</strong> gets the number of a barcode you scan when we do not know it yet. It is asked by
            our server, so it does not learn who scanned it.
          </li>
          <li>
            Requests to the AI pass through our own server. <Blank>company that hosts the server, and how long its logs are kept</Blank>
          </li>
        </List>
        <p>
          We share your data with nobody else, unless the law makes us. <Blank>lawyer: legal requests, sale of the business, transfers between countries</Blank>
        </p>
      </Section>

      <Section title="Your choice about AI">
        <p>
          The app asks before it first sends anything to an AI. To change your answer, open Profile, then AI features. With AI
          features off you can still log food and workouts by hand. Turning them off does not delete what was kept before.
        </p>
      </Section>

      <Section title="How long we keep it, and how to delete it">
        <List>
          <li>
            We keep your data for as long as you have an account. Only the times of barcode lookups go sooner: once they are 24
            hours old, the next such lookup by anyone removes them.
          </li>
          <li>
            You can delete single meals, workouts, runs and body weights, and foods you added with their label photos, and clear the
            chat with the coach, in the app.
          </li>
          <li>
            To have your account and everything in it deleted, write to <Blank>contact email</Blank>. It cannot be brought back.
          </li>
          <li>
            Copies in backups and sign-in logs go after <Blank>how long Supabase keeps backups and logs on our plan</Blank>.
          </li>
          <li>
            Product facts we saved from Open Food Facts stay, because everyone uses them. They hold nothing about you or who
            looked them up. The same goes for the barcodes it did not know, which we remember for about a week.
          </li>
          <li>What was already sent to Google is kept under Google&apos;s own terms. Deleting your account here does not delete it there.</li>
        </List>
      </Section>

      <Section title="Your rights">
        <p>
          You can see and correct your entries in the app. To get a copy of your data, open Profile, then Export my data. The
          file has everything in your account except the pictures of nutrition labels, your password and the times of your
          latest barcode lookups, and it goes only where you send it. If
          you cannot open the app, and want a copy or want your data deleted, write to <Blank>contact email</Blank>.{" "}
          <Blank>lawyer: rights and wording for each place the app is offered, such as state health data laws, the EU and the UK</Blank>
        </p>
      </Section>

      <Section title="Adults only">
        <p>Holistic Health is for people 18 and over. If you think someone younger has an account, write to us and we will delete it.</p>
      </Section>

      <Section title="Not medical advice">
        <p>The app and its AI can be wrong, and nothing in them is medical advice. Talk to a doctor about your health.</p>
      </Section>

      <Section title="Changes">
        <p>
          We will change this page when the app changes. If your data would go to a new AI provider, we will ask for your
          permission again first. <Blank>how people are told about other changes</Blank>
        </p>
      </Section>
    </LegalPage>
  );
}
