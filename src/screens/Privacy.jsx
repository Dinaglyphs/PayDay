import React from 'react'

// Shown on the privacy page. Must be filled in before PayDay is opened to other people.
export const CONTACT_EMAIL = ''

const Part = ({ title, children }) => <section className="stack s8"><h2 className="strong">{title}</h2>{children}</section>

export default function Privacy() {
  return (
    <div className="stack s20">
      <p className="mute small">Last updated 11 December 2026</p>
      <p>PayDay is run by Opeyemi Daniel Abatan, trading as Dinaglyphs, in the UK. This page says what it keeps about you, and how to get it back or erase it.</p>
      <Part title="What PayDay keeps">
        <p>Your email address and a scrambled version of your password, so you can sign in. The income, bills, debts and past paydays you type in. Your settings, such as currency.</p>
        <p>It never connects to your bank, and never asks for your bank details or National Insurance number.</p>
      </Part>
      <Part title="Payslips">
        <p>Payslips you add stay in the browser you added them from. They aren't sent to PayDay. A few early users uploaded payslips before this changed, and can download or delete those files on the Payslips screen.</p>
      </Part>
      <Part title="Why, and who else handles it">
        <p>Your details are used only to run PayDay for you. They aren't sold or used for adverts, and there are no tracking cookies. The app stores your sign-in in your browser so you stay signed in.</p>
        <p>Two companies run most of the technology: Supabase keeps the database, in Ireland, and Vercel delivers the app to your browser. A third, Cloudflare, checks that whoever signs in is a person and not a bot. Like most web services, they log technical details such as your IP address. They may handle some of that outside the UK.</p>
        <p>Opeyemi looks after the database, so can technically open it, and would only do so to fix a problem or if the law required it.</p>
      </Part>
      <Part title="How long it's kept">
        <p>Until you delete it. Settings, then Delete account, erases your account and everything in it. Payslips on other devices go when you clear that browser.</p>
      </Part>
      <Part title="Your rights">
        <p>You can see, correct, download or erase your data in the app at any time. Settings, then Download everything, gives you a copy.</p>
        {CONTACT_EMAIL && <p>For anything else, write to <a className="acc" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>}
        <p>If you're unhappy with how your data is handled, you can complain to the Information Commissioner's Office at ico.org.uk.</p>
      </Part>
      <Part title="Not financial advice">
        <p>PayDay does sums with the amounts you type. Check anything important with your bank or lender.</p>
      </Part>
    </div>
  )
}
