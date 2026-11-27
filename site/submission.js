const automaticHosts = new Set([
  "www.brastemp.com.br",
  "brastemp.com.br",
  "www.consul.com.br",
  "consul.com.br",
  "loja.electrolux.com.br",
  "loja.panasonic.com.br",
]);

const invalidLink = "Informe o link HTTPS público de uma página de produto, sem credenciais nem porta personalizada.";
const unsupportedPage = "Para esta loja, cole o endereço da página do produto. O caminho precisa terminar em /p e o nome no endereço pode conter letras, números e hífens.";
const categoryLabel = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,()&+’'®°ºª/–-]*$/u;

function readProductLink(value) {
  const text = value.trim();
  let url;
  try { url = new URL(text); } catch { return { error: invalidLink }; }
  if (!/^https:\/\//i.test(text) || /[\s\\]/u.test(text) || url.username || url.password || url.port ||
      !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(url.hostname) || /\.(?:example|internal|invalid|local|localhost|test)$/i.test(url.hostname)) {
    return { error: invalidLink };
  }
  const automatic = automaticHosts.has(url.hostname);
  if (automatic && !/^\/[a-z0-9][a-z0-9-]{0,199}\/p\/?$/i.test(url.pathname)) return { error: unsupportedPage };
  url.hash = "";
  if (automatic) url.search = "";
  return { url, automatic };
}

export function bindProductSubmission() {
  const open = document.getElementById("submission-open");
  const dialog = document.getElementById("submission");
  const form = document.getElementById("submission-form");
  const urlInput = document.getElementById("submission-url");
  const categoryInput = document.getElementById("submission-category");
  const feedback = document.getElementById("submission-feedback");

  function showFeedback(message, invalid = false) {
    feedback.textContent = message;
    feedback.hidden = !message;
    feedback.classList.toggle("error-text", invalid);
    if (invalid) urlInput.setAttribute("aria-invalid", "true");
    else urlInput.removeAttribute("aria-invalid");
  }

  function checkLink() {
    const result = readProductLink(urlInput.value);
    if (result.error) showFeedback(result.error, true);
    else showFeedback(result.automatic
      ? "Página de uma loja compatível com a coleta automática."
      : "Esta loja será encaminhada para análise manual.");
    return result;
  }

  function syncSubmissionRoute() {
    if (location.hash === "#adicionar" && !dialog.open) dialog.showModal();
    else if (location.hash !== "#adicionar" && dialog.open) dialog.close();
  }

  open.addEventListener("click", () => dialog.showModal());
  document.getElementById("submission-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (location.hash === "#adicionar") {
      history.replaceState(history.state, "", "#radar");
      open.focus({ preventScroll: true });
    }
  });
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  urlInput.addEventListener("blur", () => {
    if (urlInput.value.trim()) checkLink();
  });
  urlInput.addEventListener("input", () => showFeedback(""));
  categoryInput.addEventListener("input", () => categoryInput.setCustomValidity(""));
  form.addEventListener("submit", event => {
    const { url, automatic } = checkLink();
    if (!url) {
      event.preventDefault();
      urlInput.focus();
      return;
    }
    const category = categoryInput.value.normalize("NFC").trim().replace(/ +/g, " ");
    if (category && (category.length > 60 || !categoryLabel.test(category))) {
      event.preventDefault();
      categoryInput.setCustomValidity("Use até 60 caracteres em texto simples para a categoria.");
      categoryInput.reportValidity();
      return;
    }
    const lines = ["URL: " + url.href];
    if (category) lines.push("Categoria: " + category);
    document.getElementById("submission-issue-title").value = automatic ? "[Adicionar produto]" : "[Sugerir produto]";
    document.getElementById("submission-body").value = lines.join("\n");
  });
  open.hidden = false;
  window.addEventListener("hashchange", syncSubmissionRoute);
  syncSubmissionRoute();
}
