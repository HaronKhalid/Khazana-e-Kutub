import { useRef, useState } from "preact/hooks";
import { Shell } from "../components/Shell";
import { REPOSITORY, issueUrl } from "../lib/report";
import { Steps, useContributeStrings } from "./ContributeShared";

export function Contribute() {
  const { lang, t } = useContributeStrings();
  const [book, setBook] = useState("");
  const [author, setAuthor] = useState("");
  const [source, setSource] = useState("");
  const [missing, setMissing] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);

  // There is no backend, and the security policy forbids submitting forms:
  // the words are carried to GitHub in the address of a new issue.
  function send(event: Event) {
    event.preventDefault();
    const name = book.trim();
    if (!name) {
      setMissing(true);
      nameField.current?.focus();
      return;
    }
    location.assign(
      issueUrl("suggest-a-book.yml", {
        title: `Book suggestion: ${name}`,
        book: name,
        author: author.trim(),
        source: source.trim(),
      }),
    );
  }

  return (
    <Shell current="contribute">
      <div class="contribute">
        <div class="contribute-head">
          <h1>{t("pageTitle")}</h1>
          <p>{t("intro")}</p>
        </div>
        <div class="contribute-columns">
          <section aria-labelledby="suggest-heading">
            <h2 id="suggest-heading">{t("suggest")}</h2>
            <form onSubmit={send} noValidate>
              <label for="suggest-book">{t("bookName")}</label>
              <input
                id="suggest-book"
                ref={nameField}
                dir="auto"
                maxLength={150}
                required
                autoComplete="off"
                aria-invalid={missing}
                aria-describedby={missing ? "suggest-error" : undefined}
                value={book}
                onInput={(e) => {
                  setBook(e.currentTarget.value);
                  setMissing(false);
                }}
              />
              {missing && <p id="suggest-error" class="field-error" role="alert">{t("needName")}</p>}
              <label for="suggest-author">{t("author")}</label>
              <input id="suggest-author" dir="auto" maxLength={100} autoComplete="off" value={author}
                onInput={(e) => setAuthor(e.currentTarget.value)} />
              <label for="suggest-source">{t("source")}</label>
              <input id="suggest-source" dir="auto" maxLength={500} autoComplete="off" inputMode="url" value={source}
                onInput={(e) => setSource(e.currentTarget.value)} />
              <button type="submit" class="primary send">{t("send")}</button>
              <p class="note">{t("sendNote")}</p>
            </form>
          </section>
          <div>
            <section aria-labelledby="allowed-heading">
              <h2 id="allowed-heading">{t("allowed")}</h2>
              <ul class="checks">
                {(["allowedExpired", "allowedPermission", "allowedLicence"] as const).map((key) => (
                  <li>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    <span>{t(key)}</span>
                  </li>
                ))}
              </ul>
              <p class="callout">{t("modern")}</p>
            </section>
            <section aria-labelledby="yourself-heading">
              <h2 id="yourself-heading">{t("yourself")}</h2>
              <Steps lang={lang} t={t} steps={[["step1", "step1Text"], ["step2", "step2Text"], ["step3", "step3Text"], ["step4", "step4Text"]]} />
              <p class="contribute-links">
                <a href={`${REPOSITORY}/blob/main/CONTRIBUTING.md`} rel="noreferrer">{t("guide")}</a>
                <a href={`${import.meta.env.BASE_URL.replace(/\/?$/, "/")}takedown/`}>{t("takedownLink")}</a>
              </p>
            </section>
          </div>
        </div>
      </div>
    </Shell>
  );
}
