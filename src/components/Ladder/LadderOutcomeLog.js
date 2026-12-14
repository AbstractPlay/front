import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import LocalizedTimeAgo from "../LocalizedTimeAgo";

const columnHelper = createColumnHelper();

function formatPlayers(outcome, drawLabel) {
  if (!outcome.snapshotComplete) {
    return outcome.gameId?.slice(0, 8) ?? "—";
  }
  if (outcome.outcome === "draw") {
    const a = outcome.playerNames?.[0] ?? outcome.playerIds?.[0];
    const b = outcome.playerNames?.[1] ?? outcome.playerIds?.[1];
    return `${a} vs ${b} — ${drawLabel}`;
  }
  const winnerIndex =
    outcome.winnerSeat === 2 ? 1 : outcome.winnerSeat === 1 ? 0 : undefined;
  if (winnerIndex === undefined) {
    return outcome.gameId?.slice(0, 8) ?? "—";
  }
  const loserIndex = winnerIndex === 0 ? 1 : 0;
  const winner =
    outcome.playerNames?.[winnerIndex] ?? outcome.playerIds?.[winnerIndex];
  const loser =
    outcome.playerNames?.[loserIndex] ?? outcome.playerIds?.[loserIndex];
  return `${winner} def. ${loser}`;
}

function LadderOutcomeLog({ outcomes, metaGame, windowDays }) {
  const { t } = useTranslation();

  const data = useMemo(() => outcomes ?? [], [outcomes]);

  const columns = useMemo(() => {
    const cols = [
      columnHelper.accessor("settledAt", {
        header: t("Ladder.activity.settled"),
        cell: (props) => (
          <LocalizedTimeAgo date={props.getValue()} timeStyle="twitter-now" />
        ),
      }),
      columnHelper.display({
        id: "result",
        header: t("Ladder.activity.result"),
        cell: ({ row }) => {
          const o = row.original;
          if (!o.snapshotComplete) {
            return (
              <span className="help">
                {t("Ladder.activity.snapshotPending")}
              </span>
            );
          }
          const summary = formatPlayers(o, t("Draw"));
          const upset = o.upset ? ` (${t("Ladder.activity.upset")})` : "";
          return (
            <Link to={`/move/${metaGame}/0/${o.gameId}`}>
              {summary}
              {upset}
            </Link>
          );
        },
      }),
      columnHelper.display({
        id: "ranks",
        header: t("Ladder.activity.rankChanges"),
        cell: ({ row }) => {
          const o = row.original;
          if (!o.snapshotComplete || o.outcome !== "win") {
            return "—";
          }
          if (
            o.winnerRankBefore === undefined ||
            o.winnerRankAfter === undefined
          ) {
            return "—";
          }
          const winnerLine = t("Ladder.activity.rankShift", {
            before: o.winnerRankBefore,
            after: o.winnerRankAfter,
          });
          const loserMoved =
            o.loserRankBefore !== undefined &&
            o.loserRankAfter !== undefined &&
            o.loserRankBefore !== o.loserRankAfter;
          if (!loserMoved) {
            return winnerLine;
          }
          const loserLine = t("Ladder.activity.loserRankShift", {
            before: o.loserRankBefore,
            after: o.loserRankAfter,
          });
          return (
            <span className="ladder-outcome-ranks">
              <span>{winnerLine}</span>
              <br />
              <span className="help is-size-7">{loserLine}</span>
            </span>
          );
        },
      }),
    ];
    return cols;
  }, [t, metaGame]);

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!data.length) {
    return (
      <p className="help">
        {t("Ladder.activity.emptyOutcomes", { days: windowDays ?? 30 })}
      </p>
    );
  }

  return (
    <div className="table-container">
      <table className="table apTable is-fullwidth">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th key={header.id}>
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default LadderOutcomeLog;