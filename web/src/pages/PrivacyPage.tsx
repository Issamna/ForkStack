import { Link } from "react-router-dom";
import LandingHeader from "../components/LandingHeader";

/** Public. States only what the code and infrastructure do. */
export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-paper">
      <LandingHeader />
      <main className="mx-auto max-w-[720px] px-5 pb-16 pt-8 sm:px-10">
        <Link to="/" className="text-[13px] font-medium text-muted hover:text-primary">
          &larr; Back to ForkStack
        </Link>
        <h1 className="mt-4 font-serif text-[38px] font-semibold leading-tight text-primary">
          Privacy
        </h1>
        <p className="mt-3 text-[15px] leading-[1.65] text-textgray">
          ForkStack is a personal project. This page says what it stores and who
          can see it.
        </p>

        <Section title="What is stored">
          <p>
            Your recipes, including photos you upload, your meal plans and your
            shopping lists. They are stored in Amazon Web Services (DynamoDB
            and S3) in the US (us-east-1), and kept until you delete them.
            Meal plans and shopping lists are removed automatically a year
            after the week they belong to starts.
          </p>
          <p>
            Some preferences, such as the day the week starts on, are kept in
            your browser only.
          </p>
        </Section>

        <Section title="Sign-in">
          <p>
            Sign-in is handled by Clerk. Clerk holds your email address and
            your sign-in details. ForkStack does not store a password.
          </p>
        </Section>

        <Section title="Public and private recipes">
          <p>
            A recipe set to Public can be seen by anyone, including people
            without an account, and search engines may list it. Its owner is
            not shown. People with an account can save it to their list. If
            they edit it, they get their own copy.
          </p>
          <p>
            A new recipe starts as Private. A private recipe can be seen only
            by you.
          </p>
        </Section>

        <Section title="Ads, analytics and cookies">
          <p>
            There are no ads, no analytics and no tracking cookies. Clerk sets
            the cookies needed to keep you signed in.
          </p>
        </Section>

        <Section title="Report a problem">
          <p>
            Report a problem, on the Account page, sends your message to the
            project&apos;s private issue tracker on GitHub. The report
            includes your sign-in user id, not your name or email address.
          </p>
        </Section>

        <Section title="Deleting your data">
          <p>
            Delete everything, on the Account page, removes your recipes, your
            photos, your meal plans and your shopping lists, and the list of
            public recipes you saved. It does not delete your sign-in
            account. To remove everything, use Delete everything first, then
            sign in again and delete your sign-in account from the account
            settings under Profile &amp; sign-in. If you delete the sign-in
            account first, your recipes stay stored and you can no longer
            delete them yourself.
          </p>
          <p>
            You can also ask for your data to be deleted through Report a
            problem, and it will be.
          </p>
          <p>
            AWS keeps point-in-time backups of the database for up to 35 days,
            so deleted data can remain in those backups for that long.
          </p>
        </Section>
      </main>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2 className="font-serif text-[22px] font-semibold text-primary">
        {title}
      </h2>
      <div className="mt-2 space-y-3 text-[15px] leading-[1.65] text-textgray">
        {children}
      </div>
    </section>
  );
}
