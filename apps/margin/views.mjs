const escape = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (path) =>
  `<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const key = icon(
  '<circle cx="8" cy="8" r="5"/><path d="M11.5 11.5 21 21m-4-4 3-3m-6 0 3-3"/>',
);
const agent = icon(
  '<path stroke-width="2.6" d="M2.5 19 11 4q1-2 2 0l8.5 15M7.5 19l4.5-8 4.5 8M3 19h4m10 0h4"/>',
);
const brand = `<div class="brand">${icon('<path d="M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3zM12 6v15M17 4v8l-1-1-1 1V4"/>')}Margin</div>`;
function page(title, content, scripts = false) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Margin</title><link rel="stylesheet" href="/screen.css">${scripts ? '<script defer src="/passkeys.js"></script><script defer src="/login.js"></script>' : ""}</head><body>${content}</body></html>`;
}

export function loginView(enabled) {
  return page(
    "Sign in",
    `<main class="landing">
  <section class="entry">
    ${brand}
    <div class="choice">
      <div id="personal">
        <h1>Sign in to Margin</h1>
        <p>Pick up where you left off in your reading list.</p>
        <button class="primary" id="signin">${key}Sign in with a passkey</button>
        ${enabled ? `<a class="secondary" id="agent" href="/auth/agent/start">${agent}Continue with Agent</a>` : '<p class="note">Agent sign-in requires a registered local provider.</p>'}
        <p class="aside">New to Margin? <button id="new" class="text">Create an account</button></p>
      </div>
      <form id="signup" hidden>
        <h1>Create an account</h1>
        <p>Save a passkey on this device to open your personal reading list.</p>
        <label for="name">Display name</label>
        <input id="name" autocomplete="nickname" required maxlength="48">
        <button class="primary">${key}Create passkey</button>
        <button class="text" type="button" id="back">Back to sign in</button>
      </form>
      <div id="message" role="status" aria-live="polite"></div>
    </div>
    <div class="foot">Personal and agent accounts have separate lists.</div>
  </section>
  <div class="art" aria-hidden="true">
    <div class="book"><div class="cover"><div class="edition">M&thinsp; / &thinsp;01</div><div class="cover-title">The Art<br>of <em>Reading</em></div>
     <div class="pages">${Array.from({ length: 15 }, (_, i) => '<i class="leaf n' + i + '"></i>').join("")}</div>
     <div class="imprint">Margin Editions <span>Vol. I</span></div>
    </div></div>
  </div>
 </main>`,
    true,
  );
}
export function shelfView(account, books, error = "") {
  const human = account.kind === "human";
  const count = books.filter((b) => !b.finished).length;
  return page(
    "Reading list",
    `
 <header class="bar">${brand}
 <form action="/logout" method="post"><button class="text">Sign out</button></form></header>
 <main class="shelf" ${human ? 'data-personal-session="active"' : 'data-agent-session="active"'}>
   <p class="who"><span>${human ? "Personal" : "Agent"}</span> ${escape(account.name)}</p>
   <h1>Reading list</h1>
   <p class="summary">${count} to read · ${books.length - count} finished</p>
   <form class="add" method="post" action="/books">
    <label for="title">Book title</label>
    <div><input id="title" name="title" autocomplete="off" maxlength="120" placeholder="What would you like to read?" required>
    <button class="primary">Add book</button></div>
    ${error ? '<p role="alert">' + escape(error) + "</p>" : ""}
   </form>
   ${
     books.length
       ? `<ul>${books
           .map(
             (b) => `<li>
   <div><strong>${escape(b.title)}</strong><small>${b.finished ? "Finished" : "To read"}</small></div>
   <form action="/books/status" method="post">
    <input type="hidden" name="id" value="${b.id}">
    <button class="text" name="finished" value="${b.finished ? "no" : "yes"}">${b.finished ? "Mark unread" : "Mark finished"}</button>
   </form></li>`,
           )
           .join("")}</ul>`
       : '<p class="empty">Your list is empty. Add a book to get started.</p>'
   }
 </main>`,
  );
}
export function errorView(status) {
  const heading =
    {
      409: "Already signed in",
      503: "Agent sign-in unavailable",
      404: "Book or page unavailable",
    }[status] ?? "Sign in again";
  const copy =
    {
      409: "Sign out before switching accounts.",
      503: "The agent provider could not be reached. Your personal sign-in is still available.",
    }[status] ?? "Return to Margin to continue.";
  return page(
    heading,
    `<main class="shelf">${brand}<h1>${heading}</h1><p>${copy}</p><a class="text" href="/">Return to Margin</a></main>`,
  );
}
