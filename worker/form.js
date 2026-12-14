// Keep submission pages free of visitor data, including search terms and session codes.
export function form() {
  return `<div class="contribute">
    <a href="/wrecks" id="return-link">← Search the catalog</a>
    <h1 id="form-title">Contribute</h1>
    <noscript>Turn on JavaScript to add a source or start a search.</noscript>
    <div id="form-intro"></div>
    <form id="contribution" method="post" autocomplete="off" hidden>
      <fieldset id="sheet"></fieldset>
    </form>
    <div id="review" hidden tabindex="-1"></div>
    <div id="form-error" role="alert" tabindex="-1"></div>
    <div id="form-result" hidden tabindex="-1"></div>
    <p class="footer-links"><a href="/#log">My log</a> · <a href="/#privacy">Privacy</a> · <a href="/#credit">How points work</a></p>
  </div>`
}
