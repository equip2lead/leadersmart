# Operational notes

Things that are true about the deployed system but are not visible from the
code alone. Short-lived entries; delete them once they stop being true.

## Before the first real customer

- [ ] **Contact form email needs Resend env vars in Vercel.**
      There is no support mailbox, by design. Every "Contact / Support" link
      (landing header + footer, /suspended, Settings → Transfer ownership)
      goes to the /contact form, which stores the message in
      `contact_messages` (read it in /platform → Messages) and emails the
      operator via Resend from `noreply@mail.leadersmart.app` with Reply-To
      set to the visitor.

      Needs `RESEND_API_KEY`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL` in
      Vercel (Production + Preview). Without them messages are still stored
      and the visitor still sees success; the server logs a warning.
