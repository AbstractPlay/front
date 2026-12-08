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
import BotAwareName from "../Bots/BotAwareName";
import { useStore } from "../../stores";

const columnHelper = createColumnHelper();

function formatRankChanges(t, rankChanges) {
  if (!Array.isArray(rankChanges) || rankChanges.length === 0) {
    return null;
  }
  return rankChanges
    .filter((c) => c.rankBefore !== c.rankAfter)
    .map((c) =>
      t("Ladder.activity.membershipRankLine", {
        before: c.rankBefore,
        after: c.rankAfter,
      }),
    )
    .join("; ");
}

function LadderMembershipLog({ events, metaGame, windowDays }) {
  const { t } = useTranslation();
  const allUsers = useStore((state) => state.users);

  const data = useMemo(() => events ?? [], [events]);

  const columns = useMemo(
    () => [
      columnHelper.accessor("at", {
        header: t("Ladder.activity.membershipWhen"),
        cell: (props) => (
          <LocalizedTimeAgo date={props.getValue()} timeStyle="twitter-now" />
        ),
      }),
      columnHelper.display({
        id: "event",
        header: t("Ladder.activity.membershipEvent"),
        cell: ({ row }) => {
          const e = row.original;
          const nameNode = (
            <BotAwareName id={e.subjectUserid} users={allUsers} link />
          );
          const rankLines = formatRankChanges(t, e.rankChanges);
          const gameLink =
            e.gameId && metaGame ? (
              <>
                {" "}
                <Link to={`/move/${metaGame}/0/${e.gameId}`}>
                  {t("Ladder.activity.game")}
                </Link>
              </>
            ) : null;
          const reason =
            e.reason && e.kind === "boot"
              ? t("Ladder.activity.membershipBootReason", { reason: e.reason })
              : null;
          return (
            <span>
              {t(`Ladder.activity.membershipKind.${e.kind}`, {
                count: e.activeMemberCountAtEvent,
              })}
              {": "}
              {nameNode}
              {gameLink}
              {reason ? <> — {reason}</> : null}
              {rankLines ? (
                <span className="help block">{rankLines}</span>
              ) : null}
            </span>
          );
        },
      }),
    ],
    [t, allUsers, metaGame],
  );

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!data.length) {
    return (
      <p className="help">
        {t("Ladder.activity.noMembershipEvents", { days: windowDays ?? 30 })}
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

export default LadderMembershipLog;