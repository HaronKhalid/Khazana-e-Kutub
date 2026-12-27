import { Shell } from "../components/Shell";
import { issueUrl } from "../lib/report";
import { Steps, useContributeStrings } from "./ContributeShared";

const DMCA = "https://docs.github.com/en/site-policy/content-removal-policies/dmca-takedown-policy";

export function ContributeTakedown() {
  const { lang, t } = useContributeStrings();
  return (
    <Shell current="contribute">
      <div class="contribute takedown">
        <div class="contribute-head">
          <h1>{t("takedownTitle")}</h1>
          <p>{t("takedownIntro")}</p>
        </div>
        <section aria-labelledby="takedown-heading">
          <h2 id="takedown-heading">{t("takedownSteps")}</h2>
          <Steps lang={lang} t={t} steps={[["take1", "take1Text"], ["take2", "take2Text"], ["take3", "take3Text"]]} />
          <p class="callout">{t("publicWarning")}</p>
          <a class="button primary send" href={issueUrl("rights-complaint.yml", {})} rel="noreferrer">{t("complain")}</a>
          <p class="note">{t("dmca")}</p>
          <p class="contribute-links">
            <a href={DMCA} rel="noreferrer">{t("dmcaLink")}</a>
            <a href={`${import.meta.env.BASE_URL.replace(/\/?$/, "/")}contribute/`}>{t("back")}</a>
          </p>
        </section>
      </div>
    </Shell>
  );
}
