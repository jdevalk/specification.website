// The checklist: keeps ticks between visits, shows progress, filters by status
// and copies the open items as Markdown.
//
// Ticks live in localStorage as a JSON array of page slugs, which are unique
// across the spec and survive a page moving to another category. Slugs we do
// not recognise are kept: they may belong to a newer copy of the page. If
// storage is blocked or full, ticks still work until the page is left, and the
// note under the controls says so.
(function () {
  var STORAGE_KEY = "checklist-done";

  var tools = document.getElementById("checklist-tools");
  var list = document.getElementById("checklist-items");
  if (!tools || !list) return;

  var statusSelect = document.getElementById("checklist-status");
  var openOnly = document.getElementById("checklist-open-only");
  var progress = document.getElementById("checklist-progress");
  var message = document.getElementById("checklist-message");
  var fallback = document.getElementById("checklist-fallback");
  var markdownField = document.getElementById("checklist-markdown");
  var sections = Array.from(list.querySelectorAll("section"));
  var items = Array.from(list.querySelectorAll("li[data-slug]")).map(
    function (row) {
      return {
        row: row,
        slug: row.dataset.slug,
        status: row.dataset.status,
        box: row.querySelector("input"),
      };
    },
  );

  var done = new Set();
  var canStore = true;

  function storageFailed() {
    canStore = false;
    document.getElementById("checklist-note").textContent =
      "Your browser is not letting this page save ticks. They will be lost when you leave or reload it.";
  }

  // Take over what is stored, which another tab may have changed. Once a write
  // has failed, memory is the better copy.
  function load() {
    if (!canStore) return;
    var raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch {
      storageFailed();
      return;
    }
    var slugs = [];
    try {
      slugs = JSON.parse(raw);
    } catch {
      /* Not ours or damaged: start empty. */
    }
    done = new Set(Array.isArray(slugs) ? slugs : []);
  }

  function save() {
    if (!canStore) return;
    try {
      if (done.size) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(done)));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      storageFailed();
    }
  }

  function inStatus(item) {
    return !statusSelect.value || item.status === statusSelect.value;
  }

  // Assigning the same text again would make screen readers repeat it.
  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function showProgress() {
    var scope = items.filter(inStatus);
    var count = scope.filter(function (item) {
      return done.has(item.slug);
    }).length;
    var status = statusSelect.value ? statusSelect.value + " " : "";
    var text = count + " of " + scope.length + " " + status + "items done.";
    if (openOnly.checked) {
      text +=
        count === scope.length ? " Nothing left." : " Showing open items.";
    }
    setText(progress, text);
  }

  function showTicks() {
    items.forEach(function (item) {
      item.box.checked = done.has(item.slug);
    });
    showProgress();
  }

  // Runs when a filter changes, not on every tick. An item ticked while only
  // open items are shown stays put until then, so focus is not lost and a
  // mistaken tick can be undone.
  function applyFilter() {
    items.forEach(function (item) {
      item.row.hidden =
        !inStatus(item) || (openOnly.checked && done.has(item.slug));
    });
    sections.forEach(function (section) {
      section.hidden = !section.querySelector("li:not([hidden])");
      var jump = document.querySelector(
        '.checklist-jumps a[href="#' + section.querySelector("h2").id + '"]',
      );
      if (jump) jump.hidden = section.hidden;
    });
    showProgress();
  }

  function sync() {
    load();
    showTicks();
  }

  // Empty first, so the same message twice in a row is announced twice.
  function announce(text) {
    message.textContent = "";
    setTimeout(function () {
      message.textContent = text;
    }, 50);
  }

  // Same format and escaping as src/pages/checklist.md.ts.
  function escapeTitle(text) {
    return text.replace(/[\\[\]<>]/g, "\\$&");
  }

  function escapeProse(text) {
    return text.replace(/[<>]/g, "\\$&");
  }

  function text(node) {
    return node.textContent.trim().replace(/\s+/g, " ");
  }

  function toMarkdown(open) {
    var base = document.querySelector('link[rel="canonical"]').href;
    var lines = ["# The Website Specification — open items", ""];
    sections.forEach(function (section) {
      var rows = open.filter(function (item) {
        return section.contains(item.row);
      });
      if (!rows.length) return;
      lines.push("## " + text(section.querySelector("h2")), "");
      rows.forEach(function (item) {
        var link = item.row.querySelector("a");
        var url = new URL(link.getAttribute("href"), base).href;
        var label = item.status.charAt(0).toUpperCase() + item.status.slice(1);
        lines.push(
          "- [ ] [" + escapeTitle(text(link)) + "](" + url + ") — " + label,
          "  " + escapeProse(text(item.row.querySelector("p"))),
        );
      });
      lines.push("");
    });
    return lines.join("\n");
  }

  async function copyOpen() {
    var open = items.filter(function (item) {
      return inStatus(item) && !done.has(item.slug);
    });
    if (!open.length) {
      announce("No open items to copy.");
      return;
    }
    var markdown = toMarkdown(open);
    try {
      await navigator.clipboard.writeText(markdown);
      fallback.hidden = true;
      announce(
        "Copied " + open.length + (open.length === 1 ? " item." : " items."),
      );
    } catch {
      message.textContent = "";
      markdownField.value = markdown;
      fallback.hidden = false;
      markdownField.focus();
      markdownField.select();
    }
  }

  function clearTicks() {
    load();
    if (!done.size) {
      announce("There are no ticks to clear.");
      return;
    }
    if (!confirm("Clear all ticks? This cannot be undone.")) return;
    done.clear();
    save();
    showTicks();
    applyFilter();
    announce("All ticks cleared.");
  }

  list.addEventListener("change", function (event) {
    var row = event.target.closest("li[data-slug]");
    if (!row) return;
    load();
    if (event.target.checked) done.add(row.dataset.slug);
    else done.delete(row.dataset.slug);
    save();
    showTicks();
  });
  statusSelect.addEventListener("change", applyFilter);
  openOnly.addEventListener("change", applyFilter);
  document.getElementById("checklist-copy").addEventListener("click", copyOpen);
  document
    .getElementById("checklist-clear")
    .addEventListener("click", clearTicks);

  // Pick up ticks made in another tab, and overrule the browser putting old
  // form state back on reload or when returning through history.
  addEventListener("storage", sync);
  addEventListener("pageshow", sync);
  document.addEventListener("visibilitychange", sync);

  sync();
  tools.dataset.ready = "";
})();
