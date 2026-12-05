import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import PropTypes from "prop-types";

export default function OpenChallengesMatchBanner({
  metaGame,
  gameDisplayName,
  metaGameCount,
  variantCount,
  onDismiss,
}) {
  const { t } = useTranslation();

  if (!metaGame || metaGameCount <= 0) {
    return null;
  }

  return (
    <div
      className="notification is-info is-light new-challenge-open-banner"
      role="status"
      data-testid="new-challenge-open-banner"
    >
      <button
        type="button"
        className="delete"
        aria-label={t("newChallenge.openChallengesDismiss")}
        onClick={onDismiss}
      />
      <p>
        {t("newChallenge.openChallengesBannerMeta", {
          count: metaGameCount,
          gameName: gameDisplayName,
        })}
      </p>
      <p>
        {t("newChallenge.openChallengesBannerVariant", {
          count: variantCount,
        })}
      </p>
      <p>
        <Link to={`/challenges/${metaGame}`}>
          {t("newChallenge.openChallengesLink")}
        </Link>
      </p>
    </div>
  );
}

OpenChallengesMatchBanner.propTypes = {
  metaGame: PropTypes.string.isRequired,
  gameDisplayName: PropTypes.string.isRequired,
  metaGameCount: PropTypes.number.isRequired,
  variantCount: PropTypes.number.isRequired,
  onDismiss: PropTypes.func.isRequired,
};