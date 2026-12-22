import { Link } from "react-router-dom";
import { gameinfo } from "@abstractplay/gameslib";
import { Trans } from "react-i18next";
import i18n from "i18next";
import { getGameDisplayName } from "./gameOptions";
import { expandVariants } from "./expandVariants";
import { isSoloOnlyGame } from "./soloPlay";
import {
  tournamentDetailPathActive,
  tournamentDetailPathArchived,
} from "./tournamentRoutes";
import { ladderDetailPathActive } from "./ladderRoutes";
import {
  formatLadderPoints,
  formatLadderPointsDelta,
} from "./formatLadderPoints";
import { canonicalGamePlayPath } from "./gamePlayLinks";

function notificationGameLink(body, cbit) {
  return canonicalGamePlayPath(
    {
      metaGame: body.metaGame,
      id: body.gameId,
      playMode: body.playMode,
    },
    { cbit },
  );
}

function metaGameLabel(metaGame) {
  return getGameDisplayName(metaGame);
}

function variantsLabel(metaGame, variants) {
  if (!variants?.length || gameinfo.get(metaGame) === undefined) {
    return "";
  }
  try {
    const names = expandVariants(metaGame, variants);
    return names.length > 0 ? names.join(", ") : "";
  } catch {
    return "";
  }
}

function variantsSuffix(metaGame, variants) {
  const label = variantsLabel(metaGame, variants);
  return label ? ` (${label})` : "";
}

function ratingWithRd(rating, rd) {
  const rounded = Math.round(rating);
  if (rd === undefined || rd === null || rd === "") {
    return `${rounded}`;
  }
  return `${rounded} (${Math.round(rd)})`;
}

function challengeNotificationMessage(i18nKey, metaGame, values) {
  return (
    <Trans
      i18nKey={i18nKey}
      values={{ ...values, metaGame: metaGameLabel(metaGame) }}
      components={{
        gameLink: <Link to={`/games/${metaGame}`} />,
      }}
    />
  );
}

function gameEndScoresSuffix(body) {
  if (!Array.isArray(body.scores) || body.scores.length === 0) {
    return null;
  }
  return (
    <>
      {" "}
      <Trans
        i18nKey="me.notifications.message.gameEnd_scores"
        values={{ scores: body.scores.map(String).join(", ") }}
      />
    </>
  );
}

function gameEndNotificationMessage(body) {
  const metaGame = metaGameLabel(body.metaGame);
  const gameLinkTo = notificationGameLink(body, 1);
  const hasOpponent = body.opponentId && body.opponentName;
  const soloEnded =
    !hasOpponent &&
    (isSoloOnlyGame(body.metaGame) || body.numPlayers === 1);

  if (soloEnded) {
    return (
      <>
        <Trans
          i18nKey="me.notifications.message.gameEnd_solo"
          values={{ metaGame }}
          components={{
            gameLink: <Link to={gameLinkTo} />,
          }}
        />
        {variantsSuffix(body.metaGame, body.variants)}
        {gameEndScoresSuffix(body)}
      </>
    );
  }

  const i18nKey = hasOpponent
    ? `me.notifications.message.gameEnd_${body.result}_vsOpponent`
    : "me.notifications.message.gameEnd";
  const transComponents = {
    gameLink: <Link to={gameLinkTo} />,
    ...(hasOpponent
      ? { opponentLink: <Link to={`/player/${body.opponentId}`} /> }
      : {}),
  };

  return (
    <>
      <Trans
        i18nKey={i18nKey}
        context={hasOpponent ? undefined : body.result}
        values={{
          metaGame,
          ...(hasOpponent ? { opponentName: body.opponentName } : {}),
        }}
        components={transComponents}
      />
      {variantsSuffix(body.metaGame, body.variants)}
      {gameEndScoresSuffix(body)}
    </>
  );
}

export function NotificationMessage({ body }) {
  const metaGame = metaGameLabel(body.metaGame);

  switch (body.type) {
    case "gameStart":
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.gameStart"
            values={{ opponentName: body.opponentName, metaGame }}
            components={{
              gameLink: <Link to={notificationGameLink(body, 0)} />,
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    case "gameEnd":
      return gameEndNotificationMessage(body);
    case "ratingChange":
      return (
        <Trans
          i18nKey="me.notifications.message.ratingChange"
          values={{
            metaGame,
            variantsInline: variantsSuffix(body.metaGame, body.variants),
            delta: body.delta > 0 ? `+${body.delta}` : `${body.delta}`,
            oldRatingDisplay: ratingWithRd(body.oldRating, body.oldRd),
            newRatingDisplay: ratingWithRd(body.newRating, body.newRd),
          }}
          components={{
            gameLink: <Link to={`/ratings/${body.metaGame}`} />,
          }}
        />
      );
    case "challengeIssued":
      return (
        <>
          {challengeNotificationMessage(
            "me.notifications.message.challengeIssued",
            body.metaGame,
            { challengerName: body.challengerName }
          )}
          {body.ladderId ? (
            <>
              {" "}
              <Link to={ladderDetailPathActive(body.ladderId)}>
                ({i18n.t("Ladder.badge")})
              </Link>
            </>
          ) : null}
        </>
      );
    case "challengeDeclined":
      return challengeNotificationMessage(
        "me.notifications.message.challengeDeclined",
        body.metaGame,
        { declinerName: body.declinerName }
      );
    case "challengeRevoked":
      return challengeNotificationMessage(
        "me.notifications.message.challengeRevoked",
        body.metaGame,
        { revokerName: body.revokerName }
      );
    case "challengeSlotOpened":
      return challengeNotificationMessage(
        "me.notifications.message.challengeSlotOpened",
        body.metaGame,
        {
          participantName: body.participantName,
          count: body.openSlots,
        }
      );
    case "challengeParticipantLeft":
      return challengeNotificationMessage(
        "me.notifications.message.challengeParticipantLeft",
        body.metaGame,
        { participantName: body.participantName }
      );
    case "eventInvitation":
      return (
        <Trans
          i18nKey="me.notifications.message.eventInvitation"
          values={{
            organizerName: body.organizerName,
            eventName: body.eventName,
          }}
          components={{
            eventLink: <Link to={`/event/${body.eventId}`} />,
          }}
        />
      );
    case "ladderInvitation":
      return (
        <Trans
          i18nKey="me.notifications.message.ladderInvitation"
          values={{
            inviterName: body.inviterName,
            displayName: body.displayName ?? body.metaGame,
          }}
          components={{
            ladderLink: <Link to={ladderDetailPathActive(body.ladderId)} />,
          }}
        />
      );
    case "tournamentInvitation":
      return (
        <Trans
          i18nKey="me.notifications.message.tournamentInvitation"
          values={{
            inviterName: body.inviterName,
            metaGame: getGameDisplayName(body.metaGame),
            number: body.number,
          }}
          components={{
            tournamentLink: (
              <Link to={tournamentDetailPathActive(body.tournamentId)} />
            ),
          }}
        />
      );
    case "eventEnd": {
      const winnerNames = body.winnerNames ?? [];
      const winnerList = winnerNames.join(", ");
      let i18nKey = "me.notifications.message.eventEnd";
      if (winnerNames.length === 1) {
        i18nKey = "me.notifications.message.eventEnd_withWinner";
      } else if (winnerNames.length > 1) {
        i18nKey = "me.notifications.message.eventEnd_withWinners";
      }
      return (
        <Trans
          i18nKey={i18nKey}
          values={{
            eventName: body.eventName,
            winnerName: winnerNames[0],
            winnerNames: winnerList,
          }}
          components={{
            eventLink: <Link to={`/event/${body.eventId}`} />,
          }}
        />
      );
    }
    case "tournamentStart":
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.tournamentStart"
            values={{ number: body.number, metaGame }}
            components={{
              tournamentLink: (
                <Link
                  to={tournamentDetailPathActive(body.tournamentId)}
                />
              ),
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    case "tournamentEnd":
      return (
        <>
          <Trans
            i18nKey={
              body.winnerName
                ? "me.notifications.message.tournamentEnd_withWinner"
                : "me.notifications.message.tournamentEnd"
            }
            values={{
              number: body.number,
              metaGame,
              winnerName: body.winnerName,
            }}
            components={{
              tournamentLink: (
                <Link
                  to={tournamentDetailPathArchived(
                    body.tournamentId,
                    body.metaGame
                  )}
                />
              ),
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    case "completedGameChat":
      return (
        <>
          <Trans
            i18nKey={
              body.backfill
                ? "me.notifications.message.completedGameChat_backfill"
                : "me.notifications.message.completedGameChat"
            }
            values={{ commenterName: body.commenterName, metaGame }}
            components={{
              gameLink: <Link to={notificationGameLink(body, 1)} />,
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    case "tournamentChat":
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.tournamentChat"
            values={{ commenterName: body.commenterName, metaGame }}
            components={{
              tournamentLink: (
                <Link to={tournamentDetailPathActive(body.tournamentId)} />
              ),
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    case "ladderChat":
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.ladderChat"
            values={{
              commenterName: body.commenterName,
              metaGame: body.displayName ?? metaGame,
            }}
            components={{
              ladderLink: (
                <Link to={ladderDetailPathActive(body.ladderId)} />
              ),
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    case "ladderDecay":
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.ladderDecay"
            values={{
              metaGame: body.displayName ?? metaGame,
              pointsLost: formatLadderPoints(Math.abs(body.delta ?? 0)),
              pointsAfter: formatLadderPoints(body.pointsAfter ?? 0),
            }}
            components={{
              ladderLink: (
                <Link to={ladderDetailPathActive(body.ladderId)} />
              ),
            }}
          />
        </>
      );
    case "ladderPointsChange": {
      const delta = body.delta ?? 0;
      const ladderLabel = body.displayName ?? metaGame;
      const pointsAfter = formatLadderPoints(body.pointsAfter ?? 0);
      if (delta < 0) {
        return (
          <>
            <Trans
              i18nKey="me.notifications.message.ladderPointsLoss"
              values={{
                metaGame: ladderLabel,
                pointsLost: formatLadderPoints(Math.abs(delta)),
                pointsAfter,
              }}
              components={{
                ladderLink: (
                  <Link to={ladderDetailPathActive(body.ladderId)} />
                ),
                gameLink: (
                  <Link to={notificationGameLink(body, 1)} />
                ),
              }}
            />
            {variantsSuffix(body.metaGame, body.variants)}
          </>
        );
      }
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.ladderPointsGain"
            values={{
              metaGame: ladderLabel,
              delta: formatLadderPointsDelta(delta),
              pointsAfter,
            }}
            components={{
              ladderLink: (
                <Link to={ladderDetailPathActive(body.ladderId)} />
              ),
              gameLink: (
                <Link to={notificationGameLink(body, 1)} />
              ),
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    }
    case "ladderRankChange": {
      const ladderLabel = body.displayName ?? metaGame;
      const improved = (body.rankAfter ?? 0) < (body.rankBefore ?? 0);
      return (
        <>
          <Trans
            i18nKey={
              improved
                ? "me.notifications.message.ladderRankUp"
                : "me.notifications.message.ladderRankDown"
            }
            values={{
              metaGame: ladderLabel,
              rankBefore: body.rankBefore,
              rankAfter: body.rankAfter,
            }}
            components={{
              ladderLink: (
                <Link to={ladderDetailPathActive(body.ladderId)} />
              ),
              gameLink: body.gameId ? (
                <Link to={notificationGameLink(body, 1)} />
              ) : (
                <span />
              ),
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    }
    case "ladderBoot":
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.ladderBoot"
            values={{
              metaGame: body.displayName ?? metaGame,
              reasonSuffix: body.reason
                ? i18n.t("me.notifications.message.ladderBootReasonSuffix", {
                    reason: body.reason,
                  })
                : "",
            }}
            components={{
              ladderLink: (
                <Link to={ladderDetailPathActive(body.ladderId)} />
              ),
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    case "ladderJoin":
      return (
        <Trans
          i18nKey="me.notifications.message.ladderJoin"
          values={{ displayName: body.displayName ?? metaGame }}
          components={{
            ladderLink: <Link to={ladderDetailPathActive(body.ladderId)} />,
          }}
        />
      );
    case "ladderLeave":
      return (
        <Trans
          i18nKey="me.notifications.message.ladderLeave"
          values={{ displayName: body.displayName ?? metaGame }}
          components={{
            ladderLink: <Link to={ladderDetailPathActive(body.ladderId)} />,
          }}
        />
      );
    case "ladderActive":
      return (
        <Trans
          i18nKey="me.notifications.message.ladderActive"
          values={{ displayName: body.displayName ?? metaGame }}
          components={{
            ladderLink: <Link to={ladderDetailPathActive(body.ladderId)} />,
          }}
        />
      );
    case "botMoveFailed":
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.botMoveFailed"
            values={{
              botName: body.botName,
              metaGame,
              detailSuffix: body.detail ? ` (${body.detail})` : "",
            }}
            components={{
              gameLink: <Link to={notificationGameLink(body, 0)} />,
            }}
          />
          {variantsSuffix(body.metaGame, body.variants)}
        </>
      );
    case "botOwnerPing":
      return (
        <>
          <Trans
            i18nKey="me.notifications.message.botOwnerPing"
            values={{
              botName: body.botName,
              message: body.message,
              gameSuffix:
                body.gameId && body.metaGame
                  ? ` (${metaGameLabel(body.metaGame)})`
                  : "",
            }}
          />
          {body.gameId && body.metaGame ? (
            <>
              {" "}
              <Link to={notificationGameLink(body, 0)}>
                {i18n.t("me.notifications.viewGame", { defaultValue: "View game" })}
              </Link>
            </>
          ) : null}
        </>
      );
    case "feedbackReply":
      return (
        <Trans
          i18nKey="me.notifications.message.feedbackReply"
          values={{
            title: body.title,
            preview: body.commentPreview ? ` ${body.commentPreview}` : "",
          }}
          components={{
            feedbackLink: <Link to={`/feedback/${body.postId}`} />,
          }}
        />
      );
    case "feedbackStatus":
      return (
        <Trans
          i18nKey="me.notifications.message.feedbackStatus"
          values={{
            title: body.title,
            status: i18n.t(`feedback.status.${body.status}`, { defaultValue: body.status }),
          }}
          components={{
            feedbackLink: <Link to={`/feedback/${body.postId}`} />,
          }}
        />
      );
    case "feedbackDeleted":
      return (
        <Trans
          i18nKey="me.notifications.message.feedbackDeleted"
          values={{ title: body.title, reason: body.reason ?? "" }}
          components={{
            wishlistLink: <Link to="/wishlist" />,
          }}
        />
      );
    case "feedbackReviewRequested":
      return (
        <Trans
          i18nKey="me.notifications.message.feedbackReviewRequested"
          values={{ title: body.title }}
          components={{
            feedbackLink: <Link to={`/feedback/${body.postId}`} />,
          }}
        />
      );
    case "feedbackNew":
      return (
        <Trans
          i18nKey="me.notifications.message.feedbackNew"
          values={{
            title: body.title,
            kindLabel: i18n.t(`me.notifications.message.feedbackNewKind_${body.kind}`, {
              defaultValue: body.kind,
            }),
          }}
          components={{
            feedbackLink: <Link to={`/feedback/${body.postId}`} />,
          }}
        />
      );
    default:
      return "";
  }
}
