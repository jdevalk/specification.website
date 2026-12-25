// Keep the native disclosure usable without script. When tabbing out,
// uncover the next focused control without moving focus back to the menu.
(function () {
  var menu = document.querySelector(".mobile-menu");
  if (!menu) return;

  document.addEventListener("focusin", function (event) {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !menu.open) return;
    menu.open = false;
    menu.querySelector("summary").focus();
  });
})();
