import React, { useContext, useMemo } from "react";
import { Link } from "react-router-dom";
import { createColumnHelper } from "@tanstack/react-table";
import { LadderContext } from "../Player";
import DataTable, { PROFILE_TABLE_PROPS } from "../shared/DataTable";
import { useTranslation } from "react-i18next";
import { ladderDetailPathActive } from "../../lib/ladderRoutes";
import { formatLadderPoints } from "../../lib/formatLadderPoints";
import { isOgsLadderMembership } from "../../lib/ladderRankMode";

function Ladders() {
  const [ladders] = useContext(LadderContext);
  const { t } = useTranslation();

  const data = useMemo(
    () =>
      (ladders ?? []).map((row) => ({
        ladderId: row.ladderId,
        displayName: row.displayName,
        rank: row.rank,
        points: row.points,
        rankMode: row.rankMode,
      })),
    [ladders]
  );

  const showPointsColumn = useMemo(
    () => data.some((row) => !isOgsLadderMembership(row)),
    [data]
  );

  const columnHelper = createColumnHelper();
  const columns = useMemo(
    () => {
      const cols = [
        columnHelper.accessor("displayName", {
          header: t("Ladder.name"),
          cell: (props) => (
            <Link to={ladderDetailPathActive(props.row.original.ladderId)}>
              {props.getValue()}
            </Link>
          ),
        }),
        columnHelper.accessor("rank", {
          header: t("Ladder.rank"),
          cell: (props) => {
            const rank = props.getValue();
            return rank !== undefined && rank !== null
              ? t("Ladder.rankStanding", { rank })
              : "—";
          },
        }),
      ];
      if (showPointsColumn) {
        cols.push(
          columnHelper.accessor("points", {
            header: t("Ladder.points"),
            cell: (props) =>
              isOgsLadderMembership(props.row.original)
                ? "—"
                : formatLadderPoints(props.getValue()),
          })
        );
      }
      return cols;
    },
    [columnHelper, t, showPointsColumn]
  );

  if (!data.length) {
    return null;
  }

  return <DataTable {...PROFILE_TABLE_PROPS} data={data} columns={columns} />;
}

export default Ladders;
