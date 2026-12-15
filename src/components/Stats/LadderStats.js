import React, { useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { createColumnHelper } from "@tanstack/react-table";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import { useTranslation } from "react-i18next";
import { useStorageState } from "react-use-storage-state";
import DataTable, { STATS_TABLE_PROPS } from "../shared/DataTable";
import CopyDeepLinkButton from "./CopyDeepLinkButton";
import { useStore } from "../../stores";
import { formatUserDisplayName } from "../Bots/botUtils";
import { ladderDetailPathActive } from "../../lib/ladderRoutes";
import { formatSummaryCount } from "../../lib/summaryDisplay";

const LADDER_SECTIONS = [
  { id: "summary", nameKey: "stats.ladders.sections.summary" },
  { id: "boards", nameKey: "stats.ladders.sections.boards" },
  { id: "dominance", nameKey: "stats.ladders.sections.dominance" },
  { id: "streaks", nameKey: "stats.ladders.sections.streaks" },
  { id: "tenure", nameKey: "stats.ladders.sections.tenure" },
  { id: "upset", nameKey: "stats.ladders.sections.upset" },
  { id: "leapfrog", nameKey: "stats.ladders.sections.leapfrog" },
  { id: "volatility", nameKey: "stats.ladders.sections.volatility" },
  { id: "activity", nameKey: "stats.ladders.sections.activity" },
  { id: "multi", nameKey: "stats.ladders.sections.multi", siteOnly: true },
];

function LadderSectionHeading({ sectionId, children }) {
  return (
    <div className="stats-section-heading">
      <h3 className="subtitle">{children}</h3>
      <CopyDeepLinkButton hash={`#ladder-${sectionId}`} pathname="/stats/ladders" />
    </div>
  );
}

function LadderSectionIntro({ introKey }) {
  const { t } = useTranslation();
  return (
    <div className="stats-module-explanation content is-size-7">
      <ReactMarkdown rehypePlugins={[rehypeRaw]}>{t(introKey)}</ReactMarkdown>
    </div>
  );
}

function LadderStats({ nav }) {
  const { t } = useTranslation();
  const summary = useStore((state) => state.summary);
  const globalMe = useStore((state) => state.globalMe);
  const userNames = useStore((state) => state.users);
  const ladderStats = summary?.ladderStats;
  const [scope, setScope] = useStorageState("stats-ladders-scope", "site");

  const boards = useMemo(
    () =>
      [...(ladderStats?.ladders ?? [])].sort(
        (a, b) => b.settledGameCount - a.settledGameCount
      ),
    [ladderStats]
  );

  const boardById = useMemo(() => {
    const map = new Map();
    for (const board of ladderStats?.ladders ?? []) {
      map.set(board.ladderId, board);
    }
    return map;
  }, [ladderStats]);

  const scopeBoard = scope !== "site" ? boardById.get(scope) : undefined;
  const isSiteScope = scope === "site" || scopeBoard === undefined;

  const activeBoards = useMemo(
    () => isSiteScope ? boards : boards.filter((b) => b.ladderId === scope),
    [boards, isSiteScope, scope]
  );

  const leaderboards = useMemo(() => {
    if (ladderStats === undefined) {
      return null;
    }
    if (isSiteScope) {
      return ladderStats.site;
    }
    return ladderStats.byLadder?.[scope] ?? null;
  }, [isSiteScope, ladderStats, scope]);

  const resolvePlayerLink = useCallback(
    (userId) => {
      const displayName = formatUserDisplayName(
        userNames.find((u) => u.id === userId) ?? { id: userId, name: "UNKNOWN" },
        userNames
      );
      if (globalMe !== null && globalMe.id === userId) {
        return (
          <Link to={`/player/${userId}`}>
            <span className="bolder highlight">{displayName}</span>
          </Link>
        );
      }
      return <Link to={`/player/${userId}`}>{displayName}</Link>;
    },
    [globalMe, userNames]
  );

  const formatBoardLabel = useCallback(
    (ladderId) => {
      const board = boardById.get(ladderId);
      return board?.displayName ?? ladderId;
    },
    [boardById]
  );

  const columnHelper = createColumnHelper();

  const playerColumn = useMemo(
    () =>
      columnHelper.accessor("user", {
        header: t("tables.player"),
        cell: (props) => resolvePlayerLink(props.getValue()),
      }),
    [columnHelper, resolvePlayerLink, t]
  );

  const boardColumn = useMemo(
    () =>
      columnHelper.accessor("ladderId", {
        id: "ladderBoard",
        header: t("stats.ladders.columns.board"),
        cell: (props) => {
          const ladderId = props.getValue();
          if (ladderId === undefined || ladderId === "") {
            return "—";
          }
          return (
            <Link to={ladderDetailPathActive(ladderId)}>
              {formatBoardLabel(ladderId)}
            </Link>
          );
        },
      }),
    [columnHelper, formatBoardLabel, t]
  );

  const boardActivityColumns = useMemo(
    () => [
      columnHelper.accessor("displayName", {
        header: t("stats.ladders.columns.board"),
        cell: (props) => (
          <Link to={ladderDetailPathActive(props.row.original.ladderId)}>
            {props.getValue()}
          </Link>
        ),
      }),
      columnHelper.accessor("activeMemberCount", {
        header: t("stats.ladders.columns.activeMembers"),
      }),
      columnHelper.accessor("settledGameCount", {
        header: t("stats.ladders.columns.settledGames"),
      }),
      columnHelper.accessor("settledGamesLast90d", {
        header: t("stats.ladders.columns.settledGames90d"),
      }),
      columnHelper.accessor("upsetRate", {
        header: t("stats.ladders.columns.upsetRate"),
        cell: (props) =>
          props.getValue().toLocaleString(undefined, {
            style: "percent",
            minimumFractionDigits: 0,
            maximumFractionDigits: 1,
          }),
      }),
      columnHelper.accessor("leapfrogGameShare", {
        header: t("stats.ladders.columns.leapfrogShare"),
        cell: (props) =>
          props.getValue().toLocaleString(undefined, {
            style: "percent",
            minimumFractionDigits: 0,
            maximumFractionDigits: 1,
          }),
      }),
    ],
    [columnHelper, t]
  );

  const siteDominanceRows = useMemo(() => {
    if (!isSiteScope || leaderboards === null) {
      return [];
    }
    const normalizedByUser = new Map(
      (leaderboards.dominanceNormalized ?? []).map((row) => [
        row.user,
        row.value,
      ])
    );
    return (leaderboards.dominanceRaw ?? []).map((row) => ({
      user: row.user,
      raw: row.value,
      normalized: normalizedByUser.get(row.user) ?? 0,
      boardCount: row.boardCount,
    }));
  }, [isSiteScope, leaderboards]);

  const dominanceSiteColumns = useMemo(
    () => [
      playerColumn,
      columnHelper.accessor("raw", {
        header: t("stats.ladders.columns.dominanceRaw"),
      }),
      columnHelper.accessor("normalized", {
        header: t("stats.ladders.columns.dominanceNormalized"),
        cell: (props) => props.getValue().toFixed(2),
      }),
      columnHelper.accessor("boardCount", {
        header: t("stats.ladders.columns.boardCount"),
      }),
    ],
    [columnHelper, playerColumn, t]
  );

  const dominanceBoardColumns = useMemo(
    () => [
      playerColumn,
      columnHelper.accessor("rank", {
        header: t("tables.rank"),
      }),
      columnHelper.accessor("raw", {
        header: t("stats.ladders.columns.dominanceRaw"),
      }),
      columnHelper.accessor("normalized", {
        header: t("stats.ladders.columns.dominanceNormalized"),
        cell: (props) => props.getValue().toFixed(2),
      }),
    ],
    [columnHelper, playerColumn, t]
  );

  const streakColumns = useMemo(
    () =>
      isSiteScope
        ? [
            playerColumn,
            columnHelper.accessor("current", {
              header: t("stats.ladders.columns.currentStreak"),
            }),
            columnHelper.accessor("maxEver", {
              header: t("stats.ladders.columns.maxStreak"),
            }),
            boardColumn,
          ]
        : [
            playerColumn,
            columnHelper.accessor("current", {
              header: t("stats.ladders.columns.currentStreak"),
            }),
            columnHelper.accessor("maxEver", {
              header: t("stats.ladders.columns.maxStreak"),
            }),
          ],
    [boardColumn, columnHelper, isSiteScope, playerColumn, t]
  );

  const tenureColumns = useMemo(
    () =>
      isSiteScope
        ? [
            playerColumn,
            columnHelper.accessor("value", {
              header: t("stats.ladders.columns.days"),
            }),
            boardColumn,
          ]
        : [
            playerColumn,
            columnHelper.accessor("value", {
              header: t("stats.ladders.columns.days"),
            }),
          ],
    [boardColumn, columnHelper, isSiteScope, playerColumn, t]
  );

  const upsetColumns = useMemo(
    () => [
      playerColumn,
      columnHelper.accessor("upsetWins", {
        header: t("stats.ladders.columns.upsetWins"),
      }),
      columnHelper.accessor("winsAsWinner", {
        header: t("tables.wins"),
      }),
      columnHelper.accessor("upsetWinRate", {
        header: t("stats.ladders.columns.upsetWinRate"),
        cell: (props) =>
          props.getValue().toLocaleString(undefined, {
            style: "percent",
            minimumFractionDigits: 0,
            maximumFractionDigits: 1,
          }),
      }),
    ],
    [columnHelper, playerColumn, t]
  );

  const leapfrogColumns = useMemo(
    () => [
      playerColumn,
      columnHelper.accessor("ranksGained", {
        header: t("stats.ladders.columns.ranksGained"),
      }),
      columnHelper.accessor("leapfrogWins", {
        header: t("stats.ladders.columns.leapfrogWins"),
      }),
    ],
    [columnHelper, playerColumn, t]
  );

  const volatilityColumns = useMemo(
    () => [
      playerColumn,
      columnHelper.accessor("volatility", {
        header: t("stats.ladders.columns.volatility"),
      }),
      columnHelper.accessor("decisiveGames", {
        header: t("stats.ladders.columns.decisiveGames"),
      }),
    ],
    [columnHelper, playerColumn, t]
  );

  const activityColumns = useMemo(
    () => [
      playerColumn,
      columnHelper.accessor("settledGamesAllTime", {
        header: t("stats.ladders.columns.settledGamesAllTime"),
      }),
      columnHelper.accessor("settledGamesLast90d", {
        header: t("stats.ladders.columns.settledGames90d"),
      }),
    ],
    [columnHelper, playerColumn, t]
  );

  const multiLadderColumns = useMemo(
    () => [
      playerColumn,
      columnHelper.accessor("activeLadderCount", {
        header: t("stats.ladders.columns.activeLadderCount"),
      }),
      columnHelper.accessor("settledGamesAllTime", {
        header: t("stats.ladders.columns.settledGamesAllTime"),
      }),
    ],
    [columnHelper, playerColumn, t]
  );

  if (ladderStats === undefined) {
    return null;
  }

  const showSubNav = nav === undefined;
  const visibleSections = LADDER_SECTIONS.filter(
    (section) => !section.siteOnly || isSiteScope
  );

  const asOfLabel =
    ladderStats.dumpExportAsOf !== undefined
      ? t("stats.ladders.summary.asOf", {
          date: new Date(ladderStats.dumpExportAsOf).toLocaleString(),
        })
      : null;

  return (
    <>
      {showSubNav ? (
        <nav
          className="stats-site-subnav"
          aria-label={t("stats.ladders.subnavLabel")}
        >
          <ul>
            {visibleSections.map(({ id, nameKey }) => (
              <li key={id}>
                <a href={`#ladder-${id}`}>{t(nameKey)}</a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <div className="field ladder-stats-scope">
        <label className="label is-size-7" htmlFor="ladder-stats-scope-select">
          {t("stats.ladders.scopeLabel")}
        </label>
        <div className="control">
          <div className="select is-small">
            <select
              id="ladder-stats-scope-select"
              value={isSiteScope ? "site" : scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="site">{t("stats.ladders.scopeSite")}</option>
              {boards.map((board) => (
                <option key={board.ladderId} value={board.ladderId}>
                  {board.displayName}
                </option>
              ))}
            </select>
          </div>
        </div>
        {!isSiteScope && scopeBoard !== undefined ? (
          <p className="help">{scopeBoard.displayName}</p>
        ) : (
          <p className="help">{t("stats.ladders.scopeSiteHelp")}</p>
        )}
      </div>

      <section id="ladder-summary" className="stats-site-section">
        <LadderSectionHeading sectionId="summary">
          {t("stats.ladders.sections.summary")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.summary" />
        <div className="content">
          <p>
            {t("stats.ladders.summary.activeLadders", {
              count: formatSummaryCount(ladderStats.activeLadderCount),
            })}
            <br />
            {t("stats.ladders.summary.uniqueParticipants", {
              count: formatSummaryCount(ladderStats.uniqueActiveParticipantCount),
            })}
          </p>
          {asOfLabel !== null ? <p className="is-size-7">{asOfLabel}</p> : null}
        </div>
      </section>

      <section id="ladder-boards" className="stats-site-section">
        <LadderSectionHeading sectionId="boards">
          {t("stats.ladders.sections.boards")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.boards" />
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={activeBoards}
          columns={boardActivityColumns}
          sort={[{ id: "settledGameCount", desc: true }]}
        />
      </section>

      <section id="ladder-dominance" className="stats-site-section">
        <LadderSectionHeading sectionId="dominance">
          {t("stats.ladders.sections.dominance")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.dominance" />
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={isSiteScope ? siteDominanceRows : leaderboards?.dominance ?? []}
          columns={isSiteScope ? dominanceSiteColumns : dominanceBoardColumns}
          sort={[{ id: "raw", desc: true }]}
        />
      </section>

      <section id="ladder-streaks" className="stats-site-section">
        <LadderSectionHeading sectionId="streaks">
          {t("stats.ladders.sections.streaks")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.streaks" />
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={leaderboards?.currentStreak ?? []}
          columns={streakColumns}
          sort={[{ id: "current", desc: true }]}
        />
      </section>

      <section id="ladder-tenure" className="stats-site-section">
        <LadderSectionHeading sectionId="tenure">
          {t("stats.ladders.sections.tenure")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.tenure" />
        <h4 className="title is-6">{t("stats.ladders.membershipTenureTitle")}</h4>
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={leaderboards?.membershipTenureDays ?? []}
          columns={tenureColumns}
          sort={[{ id: "value", desc: true }]}
        />
        <h4 className="title is-6 topPad">{t("stats.ladders.rankTenureTitle")}</h4>
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={leaderboards?.rankTenureDays ?? []}
          columns={tenureColumns}
          sort={[{ id: "value", desc: true }]}
        />
      </section>

      <section id="ladder-upset" className="stats-site-section">
        <LadderSectionHeading sectionId="upset">
          {t("stats.ladders.sections.upset")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.upset" />
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={leaderboards?.upsetLeaders ?? []}
          columns={upsetColumns}
          sort={[{ id: "upsetWins", desc: true }]}
        />
      </section>

      <section id="ladder-leapfrog" className="stats-site-section">
        <LadderSectionHeading sectionId="leapfrog">
          {t("stats.ladders.sections.leapfrog")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.leapfrog" />
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={leaderboards?.leapfrog ?? []}
          columns={leapfrogColumns}
          sort={[{ id: "ranksGained", desc: true }]}
        />
      </section>

      <section id="ladder-volatility" className="stats-site-section">
        <LadderSectionHeading sectionId="volatility">
          {t("stats.ladders.sections.volatility")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.volatility" />
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={leaderboards?.rankVolatility ?? []}
          columns={volatilityColumns}
          sort={[{ id: "volatility", desc: true }]}
        />
      </section>

      <section id="ladder-activity" className="stats-site-section">
        <LadderSectionHeading sectionId="activity">
          {t("stats.ladders.sections.activity")}
        </LadderSectionHeading>
        <LadderSectionIntro introKey="stats.ladders.intros.activity" />
        <DataTable
          {...STATS_TABLE_PROPS}
          nav={nav}
          data={leaderboards?.ladderActivity ?? []}
          columns={activityColumns}
          sort={[{ id: "settledGamesAllTime", desc: true }]}
        />
      </section>

      {isSiteScope ? (
        <section id="ladder-multi" className="stats-site-section">
          <LadderSectionHeading sectionId="multi">
            {t("stats.ladders.sections.multi")}
          </LadderSectionHeading>
          <LadderSectionIntro introKey="stats.ladders.intros.multi" />
          <DataTable
            {...STATS_TABLE_PROPS}
            nav={nav}
            data={leaderboards?.multiLadder ?? []}
            columns={multiLadderColumns}
            sort={[{ id: "activeLadderCount", desc: true }]}
          />
        </section>
      ) : null}
    </>
  );
}

export default LadderStats;