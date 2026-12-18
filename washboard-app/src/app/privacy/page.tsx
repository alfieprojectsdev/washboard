import Link from "next/link";

export const metadata = { title: "Privacy · Washboard" };

// Modelled on patas's privacy notice. Keep it in step with what the code
// actually stores: migrations in src/lib/migrations/, src/lib/feedback.ts
// (FEEDBACK_DAYS), src/lib/auth/rate-limit.ts and GoatCounterAnalytics.tsx.
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

const h2 = "mt-8 text-lg font-semibold text-gray-900";
const list = "mt-2 list-disc space-y-2 pl-5";

export default function Privacy() {
  return (
    // Light page like the rest of the app (globals.css darkens <body> in dark mode).
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-2xl px-4 py-10 text-gray-800">
        <h1 className="text-2xl font-bold text-gray-900">Privacy notice</h1>
        <p className="mt-2 text-sm text-gray-700">
          Washboard is the queue a car wash uses to book cars in. This page says
          what it stores about customers and staff, for how long, and who else
          sees it.
        </p>

        <h2 className={h2}>If you book a wash</h2>
        <ul className={list}>
          <li>
            Washboard stores your plate number, car make and model, and anything
            you choose to add: your name, a Messenger handle, a preferred
            arrival time and notes. Staff at that car wash see it on their
            queue.
          </li>
          <li>
            Your booking link works once and stops working after 24 hours. The
            same link, kept in the address of your &ldquo;You&rsquo;re in the
            queue&rdquo; page, is what lets that page show your position; nobody
            else can look up your booking without it.
          </li>
          <li>
            Bookings are kept as the car wash&rsquo;s record of past washes.
            There is no automatic deletion yet; ask the car wash to have yours
            removed.
          </li>
          <li>
            Washboard never messages you by itself. If you leave a Messenger
            handle, a staff member may open a chat with you in Messenger, which
            is Facebook&rsquo;s service and covered by Facebook&rsquo;s own
            privacy policy.
          </li>
          <li>Customers get no cookies and no account.</li>
        </ul>

        <h2 className={h2}>If you work at the car wash</h2>
        <ul className={list}>
          <li>
            Your account holds your username, name, role, an email address if
            you gave one, and your password in scrambled (bcrypt-hashed) form,
            which can&rsquo;t be turned back into the password. Washboard also
            records when you last logged in.
          </li>
          <li>
            Logging in sets one cookie that keeps you signed in for up to 24
            hours. Logging out ends it. A password reset, or the owner removing
            your access, signs you out on every device.
          </li>
          <li>
            Washboard records who cancelled a booking and who last opened or
            closed the shop. If your access is removed, your account is switched
            off rather than deleted, so your name stays on bookings you handled.
          </li>
        </ul>

        <h2 className={h2}>Everyone</h2>
        <ul className={list}>
          <li>
            To stop people guessing passwords or flooding forms, Washboard
            counts attempts from each IP address for the length of the limit (15
            minutes to an hour). Those counts, with the IP address, are deleted
            within an hour of the last attempt, the next time anyone uses a
            limited form.
          </li>
          <li>
            If you send feedback, Washboard stores your message, the contact you
            chose to leave (if any), the page you were on (with any booking link
            removed), your browser type and, for staff, which account sent it.
            Feedback is deleted after 180 days. The car wash&rsquo;s platform
            admins can read it, including any contact you left, and it may also
            be forwarded to the developer&rsquo;s private Discord channel.
          </li>
        </ul>

        <h2 className={h2}>Who else sees it</h2>
        <ul className={list}>
          <li>
            Bookings are seen by the staff of the branch you booked at, and by
            the car wash&rsquo;s platform admins, who manage every branch. During
            development, Washboard&rsquo;s developer is a platform admin.
          </li>
          <li>
            The app runs on Vercel and its database on Neon. Both store the data
            above on Washboard&rsquo;s behalf, and Vercel keeps standard request
            logs (page addresses and IP addresses) for a limited time.
          </li>
          <li>
            Page views may be counted with GoatCounter, which uses no cookies.
            It receives the page address, with booking links replaced by{" "}
            <code>[link]</code>, plus the previous page&rsquo;s address, your
            browser type, screen size and IP address. It never receives booking
            details.
          </li>
          <li>Nothing is sold or shared for advertising.</li>
        </ul>

        <h2 className={h2}>Questions or deletion</h2>
        <p className="mt-2">
          {CONTACT ? (
            <>
              Email{" "}
              <a className="text-blue-700 underline" href={`mailto:${CONTACT}`}>
                {CONTACT}
              </a>{" "}
              to ask what&rsquo;s stored about you or to have it deleted.
            </>
          ) : (
            "Ask the car wash staff, who can pass the request to the developer."
          )}
        </p>

        <p className="mt-10 text-sm">
          <Link href="/" className="text-blue-700 underline">
            Back to Washboard
          </Link>
        </p>
      </main>
    </div>
  );
}
