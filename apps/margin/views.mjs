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
// Repeat the folding page motif from the cloth binding at small sizes.
const fan = `<svg class="fan" aria-hidden="true" viewBox="0 0 60 38" fill="none" stroke="currentColor" stroke-width="1.1">${Array.from({ length: 9 }, (_, n) => `<path transform="rotate(${(n - 4) * 17} 30 33)" d="M30 33 Q19 19 30 4 Q41 19 30 33Z"/>`).join("")}</svg>`;
function page(title, content, scripts = false) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Margin</title><link rel="stylesheet" href="/screen.css">${scripts ? '<script defer src="/passkeys.js"></script><script defer src="/login.js"></script>' : ""}</head><body>${content}</body></html>`;
}

export function loginView(enabled) {
  return page(
    "Sign in",
    `<main class="landing">
  <section class="entry"><span class="ribbon" aria-hidden="true">${fan}</span>
    ${brand}
    <div class="choice">
      <div id="personal">
        <h1>Sign in to Margin</h1>
        <p>Use your passkey, or let a paired agent sign in as itself.</p>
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
    <div class="foot">Each account has its own reading list.</div>
  </section>
  <div class="art" aria-hidden="true">
    <div class="book"><div class="cover"><div class="edition">Margin Editions</div><div class="cover-title">The Art<br>of Reading</div>
     <div class="pages">${Array.from({ length: 15 }, (_, i) => '<i class="leaf n' + i + '"></i>').join("")}</div>
     <div class="imprint">${brand}</div>
    </div></div>
  </div>
 </main>`,
    true,
  );
}
function bookRow(book, filter) {
  const finished = Boolean(book.finished);
  const cloth = book.id % 4;
  return `<li>
   <span class="binding cloth-${cloth}" aria-hidden="true">${fan}</span>
   <div class="book-info"><strong id="book-${book.id}">${escape(book.title)}</strong><small>${finished ? "Finished" : "To read"}</small></div>
   <form action="/books/status" method="post">
    <input type="hidden" name="id" value="${book.id}">
    <input type="hidden" name="filter" value="${filter}">
    <button class="text" name="finished" value="${finished ? "no" : "yes"}" aria-describedby="book-${book.id}">${finished ? "Mark unread" : "Mark finished"}</button>
   </form></li>`;
}

function relationship(human, { link, offer, linkError }) {
  const start = '<form method="post" action="/account-link">';
  const legend = link
    ? "Linked on Margin"
    : human
      ? "Link an agent"
      : "Link a personal account";
  let action;
  if (link)
    action = `${start}<input type="hidden" name="link" value="${escape(link)}"><button class="text" name="action" value="unlink">Unlink accounts</button></form>`;
  else if (offer)
    action = `<p>Give this one-time code only to the agent you want to link. It expires in two minutes or when you sign out.</p><code aria-label="Link code">${escape(offer)}</code>${start}<button class="text" name="action" value="cancel">Cancel link</button></form>`;
  else if (human)
    action = `${start}<button class="text" name="action" value="offer">Create link code</button></form>`;
  else
    action = `${start}<label for="linkcode">Personal link code</label><input id="linkcode" name="code" required autocomplete="off" spellcheck="false" maxlength="64">${linkError ? '<p role="alert">Code unavailable. Ask the account holder for a new code.</p>' : ""}<button class="text" name="action" value="accept">Link these accounts</button></form>`;
  return `<details class="relationship" ${link || offer || linkError ? "open" : ""}>
 <summary>${legend}</summary>
 <p>Only Margin records this connection. Your books, permissions and sign-ins stay separate. Either account can unlink.</p>
 ${action}</details>`;
}
export function shelfView(account, books, options = {}) {
  const { error = "", filter } = options;
  const human = account.kind === "human";
  const unread = books.filter((b) => !b.finished).length;
  const current = filter === "finished" || filter === "unread" ? filter : "all";
  const visible = books.filter(
    (book) =>
      current === "all" || Boolean(book.finished) === (current === "finished"),
  );
  const tabs = [
    ["all", "All", books.length],
    ["unread", "To read", unread],
    ["finished", "Finished", books.length - unread],
  ];
  const empty =
    current === "all"
      ? "Add your first book above."
      : current === "finished"
        ? "Books you mark as finished will appear here."
        : "Nothing left to read. Add a book above.";
  return page(
    "Reading list",
    `
 <header class="bar">${brand}
 <form action="/logout" method="post"><button class="text">Sign out</button></form></header>
 <main class="shelf" ${human ? 'data-personal-session="active"' : 'data-agent-session="active"'}>
   <div class="shelf-head">
    <h1>Reading list</h1>
    <p class="who"><span>${human ? "Personal" : "Agent"}</span> ${escape(account.name)}</p>
   </div>
   <form class="add" method="post" action="/books">
    <label for="title">Book title</label>
    <div><input id="title" name="title" autocomplete="off" maxlength="120" placeholder="What would you like to read?" required>
    <button class="primary">Add book</button></div>
    ${error ? '<p role="alert">' + escape(error) + "</p>" : ""}
   </form>
   <nav class="filters" aria-label="Filter books">
     ${tabs.map(([id, label, total]) => `<a href="/workspace${id === "all" ? "" : "?filter=" + id}" ${current === id ? 'aria-current="page"' : ""}>${label} <span>${total}</span></a>`).join("")}
   </nav>
   ${visible.length ? `<ul>${visible.map((book) => bookRow(book, current)).join("")}</ul>` : `<p class="empty">${empty}</p>`}
   ${relationship(human, options)}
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
